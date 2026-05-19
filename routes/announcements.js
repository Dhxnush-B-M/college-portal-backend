const express = require('express');
const { body, validationResult } = require('express-validator');
const Announcement = require('../models/Announcement');
const User = require('../models/User');
const { protect, adminOnly } = require('../middleware/auth');
const { sendAnnouncementNotifications } = require('../utils/notificationService');

const router = express.Router();

// GET /api/announcements — All active announcements (students & admin)
router.get('/', protect, async (req, res) => {
  try {
    const { category, priority, page = 1, limit = 20 } = req.query;
    const filter = { isActive: true };

    if (category) filter.category = category;
    if (priority) filter.priority = priority;

    // Filter by target audience for students
    if (req.user.role === 'student') {
      filter.$or = [
        { targetAudience: 'all' },
        { targetAudience: 'department', targetDepartment: req.user.department },
        { targetAudience: 'year', targetYear: req.user.year }
      ];
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const total = await Announcement.countDocuments(filter);
    const announcements = await Announcement.find(filter)
      .populate('postedBy', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    res.json({
      success: true,
      total,
      page: parseInt(page),
      pages: Math.ceil(total / parseInt(limit)),
      announcements
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/announcements/:id
router.get('/:id', protect, async (req, res) => {
  try {
    const announcement = await Announcement.findById(req.params.id)
      .populate('postedBy', 'name email');

    if (!announcement) {
      return res.status(404).json({ success: false, message: 'Announcement not found' });
    }

    // Increment views
    await Announcement.findByIdAndUpdate(req.params.id, { $inc: { views: 1 } });

    res.json({ success: true, announcement });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/announcements — Admin creates announcement + triggers notifications
router.post('/', protect, adminOnly, [
  body('title').trim().notEmpty().withMessage('Title is required'),
  body('content').trim().notEmpty().withMessage('Content is required'),
  body('category').isIn(['general', 'exam', 'event', 'holiday', 'fee', 'placement', 'urgent'])
    .withMessage('Invalid category'),
  body('priority').isIn(['low', 'medium', 'high', 'urgent']).withMessage('Invalid priority')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });

    const announcement = await Announcement.create({
      ...req.body,
      postedBy: req.user._id
    });

    // Build student query based on target audience
    const studentFilter = { role: 'student', isActive: true };
    if (announcement.targetAudience === 'department' && announcement.targetDepartment) {
      studentFilter.department = announcement.targetDepartment;
    } else if (announcement.targetAudience === 'year' && announcement.targetYear) {
      studentFilter.year = announcement.targetYear;
    }

    const students = await User.find(studentFilter);

    // Send notifications asynchronously (don't block the response)
    sendAnnouncementNotifications(announcement, students)
      .then(async (results) => {
        console.log('📣 Notifications sent:', results);
        await Announcement.findByIdAndUpdate(announcement._id, {
          notificationsSent: {
            email: results.email > 0,
            sms: results.sms > 0,
            whatsapp: results.whatsapp > 0
          }
        });
      })
      .catch(err => console.error('Notification error:', err));

    res.status(201).json({
      success: true,
      message: 'Announcement posted. Notifications are being sent.',
      announcement: await announcement.populate('postedBy', 'name email')
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PUT /api/announcements/:id — Admin updates
router.put('/:id', protect, adminOnly, async (req, res) => {
  try {
    const announcement = await Announcement.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true, runValidators: true }
    ).populate('postedBy', 'name email');

    if (!announcement) {
      return res.status(404).json({ success: false, message: 'Announcement not found' });
    }

    res.json({ success: true, announcement });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE /api/announcements/:id — Admin soft-deletes
router.delete('/:id', protect, adminOnly, async (req, res) => {
  try {
    await Announcement.findByIdAndUpdate(req.params.id, { isActive: false });
    res.json({ success: true, message: 'Announcement removed' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/announcements/stats/overview — Admin dashboard stats
router.get('/stats/overview', protect, adminOnly, async (req, res) => {
  try {
    const [totalAnnouncements, byCategory, recentViews] = await Promise.all([
      Announcement.countDocuments({ isActive: true }),
      Announcement.aggregate([
        { $match: { isActive: true } },
        { $group: { _id: '$category', count: { $sum: 1 } } }
      ]),
      Announcement.aggregate([
        { $match: { isActive: true } },
        { $group: { _id: null, totalViews: { $sum: '$views' } } }
      ])
    ]);

    res.json({
      success: true,
      stats: {
        totalAnnouncements,
        byCategory,
        totalViews: recentViews[0]?.totalViews || 0
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;

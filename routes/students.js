const express = require('express');
const { body, validationResult } = require('express-validator');
const User = require('../models/User');
const { protect, adminOnly } = require('../middleware/auth');

const router = express.Router();

// GET /api/students — Admin gets all students
router.get('/', protect, adminOnly, async (req, res) => {
  try {
    const { department, year, search, page = 1, limit = 20 } = req.query;
    const filter = { role: 'student' };

    if (department) filter.department = department;
    if (year) filter.year = parseInt(year);
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { studentId: { $regex: search, $options: 'i' } }
      ];
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const total = await User.countDocuments(filter);
    const students = await User.find(filter)
      .select('-password')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    res.json({ success: true, total, students });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/students — Admin adds a student
router.post('/', protect, adminOnly, [
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('email').isEmail().withMessage('Valid email required'),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
  body('studentId').notEmpty().withMessage('Student ID required'),
  body('department').notEmpty().withMessage('Department required'),
  body('year').isInt({ min: 1, max: 6 }).withMessage('Year must be 1-6')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });

    const existing = await User.findOne({
      $or: [{ email: req.body.email }, { studentId: req.body.studentId }]
    });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Student with this email or ID already exists' });
    }

    const student = await User.create({ ...req.body, role: 'student' });

    res.status(201).json({
      success: true,
      message: 'Student added successfully',
      student: {
        id: student._id,
        name: student.name,
        email: student.email,
        studentId: student.studentId,
        department: student.department,
        year: student.year,
        phone: student.phone
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PUT /api/students/:id — Admin updates a student
router.put('/:id', protect, adminOnly, async (req, res) => {
  try {
    const { password, role, ...updateData } = req.body; // prevent role escalation

    const student = await User.findOneAndUpdate(
      { _id: req.params.id, role: 'student' },
      updateData,
      { new: true, runValidators: true }
    ).select('-password');

    if (!student) return res.status(404).json({ success: false, message: 'Student not found' });

    res.json({ success: true, student });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PATCH /api/students/:id/toggle — Activate/Deactivate student
router.patch('/:id/toggle', protect, adminOnly, async (req, res) => {
  try {
    const student = await User.findOne({ _id: req.params.id, role: 'student' });
    if (!student) return res.status(404).json({ success: false, message: 'Student not found' });

    student.isActive = !student.isActive;
    await student.save({ validateBeforeSave: false });

    res.json({
      success: true,
      message: `Student ${student.isActive ? 'activated' : 'deactivated'}`,
      isActive: student.isActive
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE /api/students/:id — Admin removes a student
router.delete('/:id', protect, adminOnly, async (req, res) => {
  try {
    await User.findOneAndDelete({ _id: req.params.id, role: 'student' });
    res.json({ success: true, message: 'Student removed' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/students/stats — Summary for dashboard
router.get('/stats/summary', protect, adminOnly, async (req, res) => {
  try {
    const [total, active, byDepartment, byYear] = await Promise.all([
      User.countDocuments({ role: 'student' }),
      User.countDocuments({ role: 'student', isActive: true }),
      User.aggregate([
        { $match: { role: 'student' } },
        { $group: { _id: '$department', count: { $sum: 1 } } },
        { $sort: { count: -1 } }
      ]),
      User.aggregate([
        { $match: { role: 'student' } },
        { $group: { _id: '$year', count: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ])
    ]);

    res.json({ success: true, stats: { total, active, byDepartment, byYear } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;

const mongoose = require('mongoose');

const announcementSchema = new mongoose.Schema({
  title: {
    type: String,
    required: [true, 'Title is required'],
    trim: true
  },
  content: {
    type: String,
    required: [true, 'Content is required']
  },
  category: {
    type: String,
    enum: ['general', 'exam', 'event', 'holiday', 'fee', 'placement', 'urgent'],
    default: 'general'
  },
  priority: {
    type: String,
    enum: ['low', 'medium', 'high', 'urgent'],
    default: 'medium'
  },
  targetAudience: {
    type: String,
    enum: ['all', 'department', 'year'],
    default: 'all'
  },
  targetDepartment: String,
  targetYear: Number,
  attachments: [{
    name: String,
    url: String,
    type: String
  }],
  postedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  notificationsSent: {
    email: { type: Boolean, default: false },
    sms: { type: Boolean, default: false },
    whatsapp: { type: Boolean, default: false }
  },
  views: {
    type: Number,
    default: 0
  },
  isActive: {
    type: Boolean,
    default: true
  },
  expiresAt: Date
}, {
  timestamps: true
});

// Index for efficient querying
announcementSchema.index({ createdAt: -1 });
announcementSchema.index({ category: 1 });
announcementSchema.index({ priority: 1 });

module.exports = mongoose.model('Announcement', announcementSchema);

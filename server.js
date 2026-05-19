const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
require('dotenv').config();

const authRoutes = require('./routes/auth');
const announcementRoutes = require('./routes/announcements');
const studentRoutes = require('./routes/students');
const notificationRoutes = require('./routes/notifications');

const app = express();

// Allow ALL origins - fixes live-server random port CORS issue
app.use(cors());
app.options('*', cors());

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/api/auth', authRoutes);
app.use('/api/announcements', announcementRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/notifications', notificationRoutes);

app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'College Portal API Running' });
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal Server Error'
  });
});

mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/college_portal')
  .then(() => {
    console.log('MongoDB Connected');
    const PORT = process.env.PORT || 8080;
    app.listen(PORT, () => console.log('Server running on port ' + PORT));
  })
  .catch(err => {
    console.error('MongoDB error:', err.message);
    process.exit(1);
  });

module.exports = app;

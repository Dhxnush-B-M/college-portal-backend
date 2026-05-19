const nodemailer = require('nodemailer');
const Notification = require('../models/Notification');

// ─── Email Transporter ────────────────────────────────────────────────────────
const createEmailTransporter = () => {
  return nodemailer.createTransport({
    host: process.env.EMAIL_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.EMAIL_PORT) || 587,
    secure: false,
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS
    }
  });
};

// ─── Twilio Client ────────────────────────────────────────────────────────────
const getTwilioClient = () => {
  if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN) {
    console.warn('⚠️  Twilio credentials not configured');
    return null;
  }
  const twilio = require('twilio');
  return twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
};

// ─── Send Email ───────────────────────────────────────────────────────────────
const sendEmail = async (to, subject, html, notification) => {
  try {
    if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
      console.warn('⚠️  Email credentials not configured, skipping email');
      return false;
    }

    const transporter = createEmailTransporter();
    await transporter.sendMail({
      from: process.env.EMAIL_FROM || `College Portal <${process.env.EMAIL_USER}>`,
      to,
      subject,
      html
    });

    if (notification) {
      await Notification.findByIdAndUpdate(notification._id, {
        status: 'sent',
        sentAt: new Date()
      });
    }

    console.log(`✅ Email sent to ${to}`);
    return true;
  } catch (err) {
    console.error(`❌ Email failed to ${to}:`, err.message);
    if (notification) {
      await Notification.findByIdAndUpdate(notification._id, {
        status: 'failed',
        error: err.message
      });
    }
    return false;
  }
};

// ─── Send SMS ─────────────────────────────────────────────────────────────────
const sendSMS = async (to, message, notification) => {
  try {
    const client = getTwilioClient();
    if (!client) return false;

    await client.messages.create({
      body: message,
      from: process.env.TWILIO_PHONE_NUMBER,
      to
    });

    if (notification) {
      await Notification.findByIdAndUpdate(notification._id, {
        status: 'sent',
        sentAt: new Date()
      });
    }

    console.log(`✅ SMS sent to ${to}`);
    return true;
  } catch (err) {
    console.error(`❌ SMS failed to ${to}:`, err.message);
    if (notification) {
      await Notification.findByIdAndUpdate(notification._id, {
        status: 'failed',
        error: err.message
      });
    }
    return false;
  }
};

// ─── Send WhatsApp ────────────────────────────────────────────────────────────
const sendWhatsApp = async (to, message, notification) => {
  try {
    const client = getTwilioClient();
    if (!client) return false;

    await client.messages.create({
      body: message,
      from: process.env.TWILIO_WHATSAPP_NUMBER || 'whatsapp:+14155238886',
      to: `whatsapp:${to}`
    });

    if (notification) {
      await Notification.findByIdAndUpdate(notification._id, {
        status: 'sent',
        sentAt: new Date()
      });
    }

    console.log(`✅ WhatsApp sent to ${to}`);
    return true;
  } catch (err) {
    console.error(`❌ WhatsApp failed to ${to}:`, err.message);
    if (notification) {
      await Notification.findByIdAndUpdate(notification._id, {
        status: 'failed',
        error: err.message
      });
    }
    return false;
  }
};

// ─── Build Email HTML Template ────────────────────────────────────────────────
const buildEmailTemplate = (announcement) => {
  const categoryColors = {
    urgent: '#dc2626',
    exam: '#7c3aed',
    event: '#0891b2',
    holiday: '#16a34a',
    fee: '#d97706',
    placement: '#2563eb',
    general: '#475569'
  };

  const color = categoryColors[announcement.category] || categoryColors.general;

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="margin:0;padding:0;background:#f1f5f9;font-family:'Segoe UI',Arial,sans-serif;">
      <div style="max-width:600px;margin:40px auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
        <div style="background:${color};padding:32px 40px;">
          <h1 style="color:#fff;margin:0;font-size:22px;font-weight:700;">🎓 College Portal</h1>
          <p style="color:rgba(255,255,255,0.85);margin:6px 0 0;font-size:14px;">New Announcement</p>
        </div>
        <div style="padding:36px 40px;">
          <span style="background:${color}15;color:${color};padding:4px 12px;border-radius:20px;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;">${announcement.category}</span>
          <h2 style="color:#0f172a;margin:16px 0 12px;font-size:24px;line-height:1.3;">${announcement.title}</h2>
          <p style="color:#475569;line-height:1.7;margin:0 0 28px;">${announcement.content}</p>
          <a href="${process.env.STUDENT_APP_URL || 'http://localhost:3001'}" style="background:${color};color:#fff;padding:14px 28px;border-radius:8px;text-decoration:none;font-weight:600;font-size:15px;">View on Portal →</a>
        </div>
        <div style="padding:20px 40px;background:#f8fafc;border-top:1px solid #e2e8f0;">
          <p style="margin:0;color:#94a3b8;font-size:13px;">This is an automated message from your college portal. Please do not reply.</p>
        </div>
      </div>
    </body>
    </html>
  `;
};

// ─── Main: Send All Notifications for an Announcement ────────────────────────
const sendAnnouncementNotifications = async (announcement, students) => {
  const results = { email: 0, sms: 0, whatsapp: 0, inApp: 0 };

  for (const student of students) {
    const { notifications: prefs } = student;
    const msgText = `📢 ${announcement.title}\n\n${announcement.content.substring(0, 200)}${announcement.content.length > 200 ? '...' : ''}\n\nView more on the College Portal.`;

    // In-App Notification (always created in DB)
    if (prefs?.inApp !== false) {
      await Notification.create({
        recipient: student._id,
        announcement: announcement._id,
        title: announcement.title,
        message: announcement.content.substring(0, 300),
        type: 'announcement',
        channel: 'inApp',
        status: 'sent',
        sentAt: new Date()
      });
      results.inApp++;
    }

    // Email
    if (prefs?.email !== false && student.email) {
      const notif = await Notification.create({
        recipient: student._id,
        announcement: announcement._id,
        title: announcement.title,
        message: announcement.content.substring(0, 300),
        type: 'announcement',
        channel: 'email',
        status: 'pending'
      });
      const sent = await sendEmail(
        student.email,
        `[College Portal] ${announcement.title}`,
        buildEmailTemplate(announcement),
        notif
      );
      if (sent) results.email++;
    }

    // SMS
    if (prefs?.sms !== false && student.phone) {
      const notif = await Notification.create({
        recipient: student._id,
        announcement: announcement._id,
        title: announcement.title,
        message: msgText,
        type: 'announcement',
        channel: 'sms',
        status: 'pending'
      });
      const sent = await sendSMS(student.phone, msgText, notif);
      if (sent) results.sms++;
    }

    // WhatsApp
    if (prefs?.whatsapp !== false && (student.whatsapp || student.phone)) {
      const notif = await Notification.create({
        recipient: student._id,
        announcement: announcement._id,
        title: announcement.title,
        message: msgText,
        type: 'announcement',
        channel: 'whatsapp',
        status: 'pending'
      });
      const sent = await sendWhatsApp(student.whatsapp || student.phone, msgText, notif);
      if (sent) results.whatsapp++;
    }
  }

  return results;
};

module.exports = {
  sendEmail,
  sendSMS,
  sendWhatsApp,
  sendAnnouncementNotifications
};

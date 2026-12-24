const express = require('express');
const { db, messaging } = require('../config/firebase');

const router = express.Router();

// Approve or Reject Dealer
router.post('/dealer-status', async (req, res) => {
  try {
    const { userId, status } = req.body; // status: "approved" | "rejected"
    if (!userId || !['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Invalid userId or status' });
    }

    const userRef = db.collection('users').doc(userId);
    await userRef.update({
      dealerStatus: status,
      updatedAt: new Date().toISOString(),
    });

    const userSnap = await userRef.get();
    const userData = userSnap.data();

    if (userData?.fcmToken) {
      try {
        await messaging.send({
          token: userData.fcmToken,
          notification: {
            title: status === 'approved' ? 'Dealer Account Approved ✅' : 'Dealer Application Update',
            body:
              status === 'approved'
                ? 'You can now log in and view wholesale prices!'
                : 'Your dealer request was not approved.',
          },
        });
      } catch (fcmErr) {
        console.warn('FCM send skipped:', fcmErr.message);
      }
    }

    res.json({ success: true, userId, status });
  } catch (err) {
    console.error('Dealer status error:', err);
    res.status(500).json({ error: 'Failed to update dealer status' });
  }
});

// Send generic FCM Push Notification
router.post('/send-push', async (req, res) => {
  try {
    const { fcmToken, title, body } = req.body;
    if (!fcmToken || !title || !body) {
      return res.status(400).json({ error: 'fcmToken, title, and body are required' });
    }

    const response = await messaging.send({
      token: fcmToken,
      notification: { title, body },
    });

    res.json({ success: true, messageId: response });
  } catch (err) {
    console.error('FCM error:', err);
    res.status(500).json({ error: 'Failed to send push notification' });
  }
});

module.exports = router;
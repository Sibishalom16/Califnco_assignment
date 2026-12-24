const express = require('express');
const crypto = require('crypto');
const Razorpay = require('razorpay');
const { db, messaging } = require('../config/firebase');

const router = express.Router();

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

// 1. Create Razorpay Order
router.post('/create-order', async (req, res) => {
  try {
    const { amount, currency = 'INR', receipt } = req.body;
    if (!amount) {
      return res.status(400).json({ error: 'Amount is required' });
    }

    const options = {
      amount: Math.round(Number(amount) * 100), // paise
      currency,
      receipt: receipt || `rcpt_${Date.now()}`,
    };

    const order = await razorpay.orders.create(options);
    res.json({
      success: true,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: process.env.RAZORPAY_KEY_ID,
    });
  } catch (err) {
    console.error('Razorpay create-order error:', err);
    res.status(500).json({ error: 'Failed to create Razorpay order' });
  }
});

// 2. Verify Payment & Save Order to Firestore
router.post('/verify-payment', async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      orderDetails, // { userId, userName, userEmail, role, items, totalAmount, address, fcmToken }
    } = req.body;

    const sign = `${razorpay_order_id}|${razorpay_payment_id}`;
    const expectedSign = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(sign)
      .digest('hex');

    if (razorpay_signature !== expectedSign) {
      return res.status(400).json({ success: false, error: 'Invalid payment signature' });
    }

    const orderId = `ORD_${Date.now()}`;
    const orderDoc = {
      orderId,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      userId: orderDetails?.userId || 'guest',
      userName: orderDetails?.userName || 'Customer',
      userEmail: orderDetails?.userEmail || '',
      role: orderDetails?.role || 'Customer',
      items: orderDetails?.items || [],
      totalAmount: orderDetails?.totalAmount || 0,
      address: orderDetails?.address || {},
      status: 'Confirmed',
      paymentStatus: 'Paid',
      createdAt: new Date().toISOString(),
    };

    await db.collection('orders').doc(orderId).set(orderDoc);

    // Send FCM Push Notification if token exists
    if (orderDetails?.fcmToken) {
      try {
        await messaging.send({
          token: orderDetails.fcmToken,
          notification: {
            title: 'Order Confirmed! 🎉',
            body: `Your Califnco order ${orderId} of ₹${orderDoc.totalAmount} is confirmed.`,
          },
        });
      } catch (fcmErr) {
        console.warn('FCM send skipped:', fcmErr.message);
      }
    }

    res.json({ success: true, orderId, order: orderDoc });
  } catch (err) {
    console.error('Verify payment error:', err);
    res.status(500).json({ error: 'Payment verification failed' });
  }
});

module.exports = router;
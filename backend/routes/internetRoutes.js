
const express = require('express');
const router = express.Router();

const {
  verifySmileCustomer,
  getInternetSubscriptionPlans,
  purchaseInternetSubscription,
} = require('../controllers/internetController');

const {
  requeryInternetPayment,
} = require('../controllers/internetRequeryController');

const authMiddleware = require('../middleware/authMiddleware');
const transactionPinMiddleware = require('../middleware/transactionPinMiddleware');

// Smile customer verification
router.post(
  '/smile/verify',
  authMiddleware,
  verifySmileCustomer
);

// Smile and Spectranet subscription plans
router.get(
  '/plans/:provider',
  authMiddleware,
  getInternetSubscriptionPlans
);

// Internet subscription purchase
router.post(
  '/pay',
  authMiddleware,
  transactionPinMiddleware,
  purchaseInternetSubscription
);

// Requery pending Internet payment
router.post(
  '/requery/:reference',
  authMiddleware,
  requeryInternetPayment
);

module.exports = router;

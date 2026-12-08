const express = require('express');
const router = express.Router();
const adminSubscriptionController = require('../controllers/adminSubscriptionControllers');
const { verify, verifyAdmin } = require('../auth');

// Plans
router.get('/plans', verify, verifyAdmin, adminSubscriptionController.getAllPlans);
router.post('/plans', verify, verifyAdmin, adminSubscriptionController.createPlan);
router.patch('/plans/:id', verify, verifyAdmin, adminSubscriptionController.updatePlan);
router.delete('/plans/:id', verify, verifyAdmin, adminSubscriptionController.deletePlan);

// User Subscriptions
router.get('/subscriptions', verify, verifyAdmin, adminSubscriptionController.getAllUserSubscriptions);
router.patch('/subscriptions/:id/status', verify, verifyAdmin, adminSubscriptionController.updateUserSubscriptionStatus);
router.delete('/subscriptions/:id', verify, verifyAdmin, adminSubscriptionController.deleteUserSubscription);

module.exports = router;
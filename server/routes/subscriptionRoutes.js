const express = require('express');
const router = express.Router();
const subscriptionController = require('../controllers/subscriptionControllers');
const { verify } = require("../auth");

// Public
router.get("/", subscriptionController.getAllPlans);
router.get("/:id", subscriptionController.getPlan);

// Registered User
router.get("/subscriptions/me", verify, subscriptionController.getUserSubscription);
router.post("/subscriptions", verify, subscriptionController.subscribeUser);

module.exports = router;
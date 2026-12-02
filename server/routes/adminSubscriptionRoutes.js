const express = require('express');
const router = express.Router();
const adminSubscriptionController = require('../controllers/adminSubscriptionControllers');
const { verify, verifyAdmin } = require("../auth");

router.get("/", verify, verifyAdmin, adminSubscriptionController.getAllPlans);
router.post("/", verify, verifyAdmin, adminSubscriptionController.createPlan);
router.patch("/:id", verify, verifyAdmin, adminSubscriptionController.updatePlan);
router.delete("/:id", verify, verifyAdmin, adminSubscriptionController.deletePlan);

module.exports = router;
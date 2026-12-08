const express = require('express');
const router = express.Router();
const userController = require('../controllers/userControllers');
const { verify, verifyAdmin } = require("../auth");

// Public authentication routes
router.post("/register", userController.registerUser);
router.post("/login", userController.loginUser);

// Public password recovery routes (no JWT required because the user is logged out)
router.post("/forgot-password", userController.forgotPassword);
router.post("/reset-password", userController.resetPassword);

// Protected user routes (JWT required)
router.get("/details", verify, userController.getProfile);
router.patch("/details", verify, userController.updateProfile);
router.put("/change-password", verify, userController.changePassword);

router.get("/all", verify, verifyAdmin, userController.getAllUsers);

module.exports = router;
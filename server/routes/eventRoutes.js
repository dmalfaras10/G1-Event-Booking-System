const express = require("express");
const router = express.Router();
const eventController = require("../controllers/eventControllers");

router.get("/", eventController.getPublicEvents);
router.get("/:id", eventController.getPublicEventById);

module.exports = router;
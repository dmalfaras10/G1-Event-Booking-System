const express = require("express");
const router = express.Router();
const adminEventController = require("../controllers/adminEventControllers");
const { verify, verifyAdmin } = require("../auth");

// Every admin event route requires a valid JWT belonging to an admin account
router.use(verify, verifyAdmin);

// Event CRUD
router.get("/", adminEventController.getEvents);
router.post("/", adminEventController.createEvent);
router.get("/:id", adminEventController.getEvent);
router.put("/:id", adminEventController.updateEvent);
router.patch("/:id", adminEventController.updateEvent);
router.delete("/:id", adminEventController.deleteEvent);

// Ticket tiers nested under an event
router.post("/:eventId/tickets", adminEventController.addTicket);
router.put("/:eventId/tickets/:ticketId", adminEventController.updateTicket);
router.patch("/:eventId/tickets/:ticketId", adminEventController.updateTicket);
router.delete("/:eventId/tickets/:ticketId", adminEventController.deleteTicket);

// Seats nested under a ticket tier
router.get("/:eventId/tickets/:ticketId/seats", adminEventController.getSeats);
router.post("/:eventId/tickets/:ticketId/seats", adminEventController.addSeats);
router.put("/:eventId/tickets/:ticketId/seats", adminEventController.updateSeatsStatus);
router.patch("/:eventId/tickets/:ticketId/seats/:seatCode", adminEventController.updateSeat);
router.delete("/:eventId/tickets/:ticketId/seats/:seatCode", adminEventController.deleteSeat);

module.exports = router;
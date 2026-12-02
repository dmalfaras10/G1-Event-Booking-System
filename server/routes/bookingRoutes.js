const express = require("express");
const bookingController = require("../controllers/bookingControllers");
const { verify, verifyAdmin } = require("../auth");

const router = express.Router();

// Public / Seat Map Availability
router.get("/events/:eventId/seats", bookingController.getEventSeats);

// Admin Booking Management (AdminUserBookings.vue)
router.get(
  "/admin/all",
  verify,
  verifyAdmin,
  bookingController.getAllBookingsAdmin,
);
router.patch(
  "/admin/:id/status",
  verify,
  verifyAdmin,
  bookingController.updateBookingStatusAdmin,
);

// Registered User Booking & Ticket Endpoints
router.post("/", verify, bookingController.createBooking);
router.get("/", verify, bookingController.getMyBookings);
router.get("/:id", verify, bookingController.getBookingById);
router.get("/:id/tickets", verify, bookingController.getBookingTickets);
router.patch("/:id/confirm", verify, bookingController.confirmBooking);
router.patch("/:id/cancel", verify, bookingController.cancelBooking);
router.delete("/:id", verify, bookingController.releaseBookingHold);

module.exports = router;

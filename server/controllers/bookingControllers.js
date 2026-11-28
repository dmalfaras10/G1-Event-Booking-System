const crypto = require("crypto");
const Booking = require("../models/Booking");
const Seat = require("../models/Seat");
const Ticket = require("../models/Ticket");

const MAX_SEATS_PER_ORDER = 6;
const HOLD_DURATION_MINUTES = 10;

// Helper: Generate readable booking reference (e.g., GONE-8492A)
const generateBookingRef = () => {
  return `GONE-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
};

// Helper: Generate unique e-ticket code (e.g., G1-A1B2-001)
const generateTicketCode = (index) => {
  const randomPart = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `G1-${randomPart}-${String(index + 1).padStart(3, "0")}`;
};

// Helper: Release expired seat holds & cancel expired pending bookings for an event
const releaseExpiredHolds = async (eventId = null) => {
  const now = new Date();
  const seatFilter = { seatStatus: "hold", expiresAt: { $lte: now } };
  const bookingFilter = { bookingStatus: "pending", expiresAt: { $lte: now } };

  if (eventId) {
    seatFilter.event_id = eventId;
    bookingFilter.event_id = eventId;
  }

  await Promise.all([
    Seat.updateMany(seatFilter, {
      $set: { seatStatus: "available", lockedBy: null, expiresAt: null },
    }),
    Booking.updateMany(bookingFilter, {
      $set: { bookingStatus: "cancelled", expiresAt: null },
    }),
  ]);
};

// =========================================================================
// 1. GET SEATS FOR AN EVENT (Seat Selection Map)
//    GET /bookings/events/:eventId/seats
// =========================================================================
module.exports.getEventSeats = async (req, res) => {
  try {
    const { eventId } = req.params;
    await releaseExpiredHolds(eventId);

    const seats = await Seat.find({ event_id: eventId, isActive: true }).sort({
      seatSection: 1,
      seatRow: 1,
      seatNumber: 1,
    });

    return res.status(200).json({ seats });
  } catch (error) {
    console.error("Error fetching event seats:", error);
    return res.status(500).json({
      message: "Failed to retrieve event seats",
      error: error.message,
    });
  }
};

// =========================================================================
// 2. CREATE BOOKING & LOCK SELECTED SEATS (Temporary Hold)
//    POST /bookings
//    Body: { event_id, ticketType_id, ticketType, ticketPrice, seat_ids: [] }
// =========================================================================
module.exports.createBooking = async (req, res) => {
  try {
    const userId = req.user.id;
    const { event_id, ticketType_id, ticketType, ticketPrice, seat_ids } =
      req.body;

    if (!event_id || !ticketType_id || !ticketType || ticketPrice == null) {
      return res.status(400).json({
        message:
          "event_id, ticketType_id, ticketType, and ticketPrice are required.",
      });
    }

    if (!Array.isArray(seat_ids) || seat_ids.length === 0) {
      return res
        .status(400)
        .json({ message: "Please select at least one seat." });
    }

    if (seat_ids.length > MAX_SEATS_PER_ORDER) {
      return res.status(400).json({
        message: `You can only reserve up to ${MAX_SEATS_PER_ORDER} seats per order.`,
      });
    }

    if (Number(ticketPrice) < 0) {
      return res
        .status(400)
        .json({ message: "Ticket price cannot be negative." });
    }

    // Deduplicate requested seat IDs
    const uniqueSeatIds = [...new Set(seat_ids.map(String))];

    // Clear any stale holds first
    await releaseExpiredHolds(event_id);

    // Verify all seats exist for this event and belong to the chosen tier
    const seatDocs = await Seat.find({
      _id: { $in: uniqueSeatIds },
      event_id,
      ticketType_id,
      isActive: true,
    });

    if (seatDocs.length !== uniqueSeatIds.length) {
      return res.status(404).json({
        message:
          "One or more selected seats do not exist for this event or ticket tier.",
      });
    }

    // Concurrency-safe seat lock
    const now = new Date();
    const holdExpiresAt = new Date(
      now.getTime() + HOLD_DURATION_MINUTES * 60 * 1000,
    );

    const lockResult = await Seat.updateMany(
      {
        _id: { $in: uniqueSeatIds },
        event_id,
        isActive: true,
        $or: [
          { seatStatus: "available" },
          { seatStatus: "hold", expiresAt: { $lte: now } },
          { seatStatus: "hold", lockedBy: userId },
        ],
      },
      {
        $set: {
          seatStatus: "hold",
          lockedBy: userId,
          expiresAt: holdExpiresAt,
        },
      },
    );

    // Roll back partial lock if another user grabbed a seat simultaneously
    if (lockResult.matchedCount !== uniqueSeatIds.length) {
      await Seat.updateMany(
        {
          _id: { $in: uniqueSeatIds },
          lockedBy: userId,
          expiresAt: holdExpiresAt,
        },
        { $set: { seatStatus: "available", lockedBy: null, expiresAt: null } },
      );
      return res.status(409).json({
        message:
          "One or more selected seats are already booked or held by another user.",
      });
    }

    const quantity = uniqueSeatIds.length;
    const unitPrice = Number(ticketPrice);
    const totalAmount = unitPrice * quantity;
    const seatCodes = seatDocs.map((s) => s.seatCode);
    const seatSection = seatDocs[0]?.seatSection || "";

    const newBooking = new Booking({
      user_id: userId,
      event_id,
      items: [
        {
          ticketType_id,
          ticketType,
          seatSection,
          ticketQuantity: quantity,
          ticketPrice: unitPrice,
          seat_ids: uniqueSeatIds,
          seatCodes,
        },
      ],
      bookingStatus: "pending",
      expiresAt: holdExpiresAt,
      totalAmount,
      bookingRef: generateBookingRef(),
    });

    const savedBooking = await newBooking.save();

    return res.status(201).json({
      message: "Seats locked and pending booking created.",
      booking: savedBooking,
    });
  } catch (error) {
    console.error("Error creating booking:", error);
    return res
      .status(500)
      .json({ message: "Failed to create booking", error: error.message });
  }
};

// =========================================================================
// 3. CONFIRM BOOKING & GENERATE DIGITAL E-TICKETS (After Checkout Payment)
//    PATCH /bookings/:id/confirm
// =========================================================================
module.exports.confirmBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const booking = await Booking.findById(id);
    if (!booking) {
      return res.status(404).json({ message: "Booking not found." });
    }

    if (String(booking.user_id) !== String(userId) && !req.user.isAdmin) {
      return res
        .status(403)
        .json({ message: "Access denied. You do not own this booking." });
    }

    if (booking.bookingStatus === "confirmed") {
      const existingTickets = await Ticket.find({ booking_id: booking._id });
      return res.status(200).json({
        message: "Booking is already confirmed.",
        booking,
        tickets: existingTickets,
      });
    }

    if (booking.bookingStatus !== "pending") {
      return res.status(400).json({
        message: `Cannot confirm a booking with status "${booking.bookingStatus}".`,
      });
    }

    // Check if the seat hold timer has expired
    if (booking.expiresAt && new Date() > booking.expiresAt) {
      await releaseExpiredHolds(booking.event_id);
      return res.status(410).json({
        message:
          "Your seat hold timer has expired. Please select your seats again.",
      });
    }

    // Mark all seats in this booking as sold
    const allSeatIds = booking.items.flatMap((item) => item.seat_ids);
    await Seat.updateMany(
      { _id: { $in: allSeatIds }, lockedBy: booking.user_id },
      { $set: { seatStatus: "sold", expiresAt: null } },
    );

    // Update booking to confirmed
    booking.bookingStatus = "confirmed";
    booking.expiresAt = null;
    await booking.save();

    // Generate individual Ticket documents (1 per seat)
    const ticketsToInsert = [];
    let ticketCounter = 0;

    for (const item of booking.items) {
      for (let i = 0; i < item.seat_ids.length; i++) {
        ticketsToInsert.push({
          booking_id: booking._id,
          user_id: booking.user_id,
          event_id: booking.event_id,
          ticketType_id: item.ticketType_id,
          ticketType: item.ticketType,
          seat_id: item.seat_ids[i],
          seatCode: item.seatCodes[i] || "",
          ticketCode: generateTicketCode(ticketCounter++),
          ticketStatus: "valid",
        });
      }
    }

    const issuedTickets = await Ticket.insertMany(ticketsToInsert);

    return res.status(200).json({
      message: "Booking confirmed and digital e-tickets issued.",
      booking,
      tickets: issuedTickets,
    });
  } catch (error) {
    console.error("Error confirming booking:", error);
    return res
      .status(500)
      .json({ message: "Failed to confirm booking", error: error.message });
  }
};

// =========================================================================
// 4. GET AUTHENTICATED USER'S BOOKINGS (My Tickets / Booking History)
//    GET /bookings
// =========================================================================
module.exports.getMyBookings = async (req, res) => {
  try {
    await releaseExpiredHolds();

    const bookings = await Booking.find({ user_id: req.user.id })
      .populate(
        "event_id",
        "eventName name venueName address eventStartDateTime date eventImage image",
      )
      .sort({ createdAt: -1 });

    // Attach issued tickets to each booking
    const bookingIds = bookings.map((b) => b._id);
    const tickets = await Ticket.find({ booking_id: { $in: bookingIds } });

    const ticketsByBooking = tickets.reduce((acc, ticket) => {
      const key = String(ticket.booking_id);
      if (!acc[key]) acc[key] = [];
      acc[key].push(ticket);
      return acc;
    }, {});

    const result = bookings.map((b) => ({
      ...b.toObject(),
      tickets: ticketsByBooking[String(b._id)] || [],
    }));

    return res.status(200).json({ bookings: result });
  } catch (error) {
    console.error("Error fetching user bookings:", error);
    return res
      .status(500)
      .json({ message: "Failed to fetch bookings", error: error.message });
  }
};

// =========================================================================
// 5. GET SINGLE BOOKING & ITS E-TICKETS
//    GET /bookings/:id
// =========================================================================
module.exports.getBookingById = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id)
      .populate("event_id")
      .populate("user_id", "firstName lastName email mobileNo");

    if (!booking) {
      return res.status(404).json({ message: "Booking not found." });
    }

    const ownerId = booking.user_id?._id || booking.user_id;
    if (String(ownerId) !== String(req.user.id) && !req.user.isAdmin) {
      return res
        .status(403)
        .json({ message: "Access denied. You do not own this booking." });
    }

    const tickets = await Ticket.find({ booking_id: booking._id });

    return res.status(200).json({ booking, tickets });
  } catch (error) {
    console.error("Error fetching booking details:", error);
    return res
      .status(500)
      .json({ message: "Failed to fetch booking", error: error.message });
  }
};

// =========================================================================
// 6. GET E-TICKETS FOR A SPECIFIC BOOKING
//    GET /bookings/:id/tickets
// =========================================================================
module.exports.getBookingTickets = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ message: "Booking not found." });
    }

    if (String(booking.user_id) !== String(req.user.id) && !req.user.isAdmin) {
      return res.status(403).json({ message: "Access denied." });
    }

    const tickets = await Ticket.find({ booking_id: booking._id }).populate(
      "event_id",
      "eventName name venueName eventStartDateTime date",
    );

    return res.status(200).json({ bookingRef: booking.bookingRef, tickets });
  } catch (error) {
    console.error("Error fetching tickets:", error);
    return res
      .status(500)
      .json({ message: "Failed to fetch tickets", error: error.message });
  }
};

// =========================================================================
// 7. CANCEL BOOKING & RELEASE SEATS (User or Admin)
//    PATCH /bookings/:id/cancel
// =========================================================================
module.exports.cancelBooking = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ message: "Booking not found." });
    }

    if (String(booking.user_id) !== String(req.user.id) && !req.user.isAdmin) {
      return res.status(403).json({ message: "Access denied." });
    }

    if (booking.bookingStatus === "cancelled") {
      return res.status(400).json({ message: "Booking is already cancelled." });
    }

    const allSeatIds = booking.items.flatMap((item) => item.seat_ids);

    // Release seats back to available inventory & invalidate tickets
    await Promise.all([
      Seat.updateMany(
        { _id: { $in: allSeatIds } },
        { $set: { seatStatus: "available", lockedBy: null, expiresAt: null } },
      ),
      Ticket.updateMany(
        { booking_id: booking._id },
        { $set: { ticketStatus: "cancelled" } },
      ),
    ]);

    booking.bookingStatus = "cancelled";
    booking.expiresAt = null;
    await booking.save();

    return res.status(200).json({
      message: "Booking cancelled and seats released.",
      booking,
    });
  } catch (error) {
    console.error("Error cancelling booking:", error);
    return res
      .status(500)
      .json({ message: "Failed to cancel booking", error: error.message });
  }
};

// =========================================================================
// 8. VOLUNTARILY RELEASE / DELETE PENDING SEAT HOLD
//    DELETE /bookings/:id
// =========================================================================
module.exports.releaseBookingHold = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ message: "Booking not found." });
    }

    if (String(booking.user_id) !== String(req.user.id) && !req.user.isAdmin) {
      return res.status(403).json({ message: "Access denied." });
    }

    if (booking.bookingStatus !== "pending" && !req.user.isAdmin) {
      return res.status(400).json({
        message:
          "Only pending seat holds can be deleted directly. Use cancel for confirmed bookings.",
      });
    }

    const allSeatIds = booking.items.flatMap((item) => item.seat_ids);

    await Promise.all([
      Seat.updateMany(
        { _id: { $in: allSeatIds } },
        { $set: { seatStatus: "available", lockedBy: null, expiresAt: null } },
      ),
      Ticket.deleteMany({ booking_id: booking._id }),
      Booking.findByIdAndDelete(booking._id),
    ]);

    return res.status(200).json({
      message: "Booking removed and associated seats released.",
    });
  } catch (error) {
    console.error("Error deleting booking:", error);
    return res
      .status(500)
      .json({ message: "Failed to remove booking", error: error.message });
  }
};

// =========================================================================
// 9. ADMIN: GET ALL USER BOOKINGS (For AdminUserBookings.vue)
//    GET /bookings/admin/all
// =========================================================================
module.exports.getAllBookingsAdmin = async (req, res) => {
  try {
    await releaseExpiredHolds();

    const { status } = req.query;
    const filter = {};
    if (status) {
      filter.bookingStatus = status.toLowerCase();
    }

    const bookings = await Booking.find(filter)
      .populate("user_id", "firstName lastName email mobileNo")
      .populate("event_id", "eventName name eventStartDateTime date venueName")
      .sort({ createdAt: -1 });

    return res.status(200).json({ bookings });
  } catch (error) {
    console.error("Error fetching all bookings:", error);
    return res
      .status(500)
      .json({ message: "Failed to fetch all bookings", error: error.message });
  }
};

// =========================================================================
// 10. ADMIN: OVERRIDE / UPDATE BOOKING STATUS (For AdminUserBookings.vue)
//     PATCH /bookings/admin/:id/status
//     Body: { bookingStatus: "pending" | "confirmed" | "cancelled" | "refunded" }
// =========================================================================
module.exports.updateBookingStatusAdmin = async (req, res) => {
  try {
    const { bookingStatus } = req.body;
    const allowed = ["pending", "confirmed", "cancelled", "refunded"];

    if (!bookingStatus || !allowed.includes(bookingStatus.toLowerCase())) {
      return res.status(400).json({
        message: `Invalid status. Allowed values: ${allowed.join(", ")}`,
      });
    }

    const nextStatus = bookingStatus.toLowerCase();
    const booking = await Booking.findById(req.params.id);

    if (!booking) {
      return res.status(404).json({ message: "Booking not found." });
    }

    const allSeatIds = booking.items.flatMap((item) => item.seat_ids);

    // Keep Seats and Tickets synchronized with admin override
    if (nextStatus === "cancelled" || nextStatus === "refunded") {
      await Promise.all([
        Seat.updateMany(
          { _id: { $in: allSeatIds } },
          {
            $set: { seatStatus: "available", lockedBy: null, expiresAt: null },
          },
        ),
        Ticket.updateMany(
          { booking_id: booking._id },
          { $set: { ticketStatus: "cancelled" } },
        ),
      ]);
      booking.expiresAt = null;
    } else if (nextStatus === "confirmed") {
      await Promise.all([
        Seat.updateMany(
          { _id: { $in: allSeatIds } },
          {
            $set: {
              seatStatus: "sold",
              lockedBy: booking.user_id,
              expiresAt: null,
            },
          },
        ),
        Ticket.updateMany(
          { booking_id: booking._id },
          { $set: { ticketStatus: "valid" } },
        ),
      ]);
      booking.expiresAt = null;
    }

    booking.bookingStatus = nextStatus;
    await booking.save();

    return res.status(200).json({
      message: `Booking status updated to "${nextStatus}".`,
      booking,
    });
  } catch (error) {
    console.error("Error updating booking status:", error);
    return res.status(500).json({
      message: "Failed to update booking status",
      error: error.message,
    });
  }
};

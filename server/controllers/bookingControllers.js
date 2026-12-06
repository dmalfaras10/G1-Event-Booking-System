const crypto = require("crypto");
const mongoose = require("mongoose");
const Event = require("../models/Event");
const Booking = require("../models/Booking");
const Ticket = require("../models/Ticket");
const { errorHandler } = require("../auth");

const MAX_SEATS_PER_ORDER = 6;
const HOLD_DURATION_MINUTES = 10;

// Helpers (aligned with adminEventControllers.js conventions)
const bodyOf = (req) => req.body || {};
const hasValidId = (value) => mongoose.isObjectIdOrHexString(value);

const generateBookingRef = () => {
  return `GONE-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
};

const generateTicketCode = (index) => {
  const randomPart = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `G1-${randomPart}-${String(index + 1).padStart(3, "0")}`;
};

// Release timed checkout holds whose expiresAt has passed (leaves manual admin holds intact)
const releaseExpiredHolds = async (eventId = null) => {
  const now = new Date();
  const eventFilter = {
    "tickets.seats": {
      $elemMatch: { status: "hold", expiresAt: { $lte: now } },
    },
  };
  const bookingFilter = { bookingStatus: "pending", expiresAt: { $lte: now } };

  if (eventId) {
    eventFilter._id = new mongoose.Types.ObjectId(eventId);
    bookingFilter.event_id = new mongoose.Types.ObjectId(eventId);
  }

  await Promise.all([
    Event.updateMany(
      eventFilter,
      {
        $set: {
          "tickets.$[].seats.$[seat].status": "available",
          "tickets.$[].seats.$[seat].lockedBy": null,
          "tickets.$[].seats.$[seat].expiresAt": null,
        },
      },
      {
        arrayFilters: [
          { "seat.status": "hold", "seat.expiresAt": { $lte: now } },
        ],
      },
    ),
    Booking.updateMany(bookingFilter, {
      $set: { bookingStatus: "cancelled", expiresAt: null },
    }),
  ]);
};

// Update embedded seat statuses inside Event for every item in a booking
const updateEventSeats = async (eventId, items, seatUpdate) => {
  const eventObjId = new mongoose.Types.ObjectId(eventId);

  await Promise.all(
    items.map((item) =>
      Event.updateOne(
        { _id: eventObjId },
        {
          $set: {
            "tickets.$[tier].seats.$[seat].status": seatUpdate.status,
            "tickets.$[tier].seats.$[seat].lockedBy": seatUpdate.lockedBy,
            "tickets.$[tier].seats.$[seat].expiresAt": seatUpdate.expiresAt,
          },
        },
        {
          arrayFilters: [
            { "tier._id": new mongoose.Types.ObjectId(item.ticketType_id) },
            { "seat.code": { $in: item.seatCodes } },
          ],
        },
      ),
    ),
  );
};

// =========================================================================
// 1. GET LIVE TIERS & SEATS FOR AN EVENT (SeatSelection.vue)
//    GET /bookings/events/:eventId/seats
// =========================================================================
module.exports.getEventSeats = async (req, res) => {
  try {
    const { eventId } = req.params;
    if (!hasValidId(eventId)) {
      return res
        .status(400)
        .send({ success: false, message: "Invalid event id." });
    }

    await releaseExpiredHolds(eventId);

    const event = await Event.findById(eventId).select(
      "name artist date status venueName address venueCapacity tickets",
    );

    if (!event) {
      return res
        .status(404)
        .send({ success: false, message: "Event not found." });
    }

    return res.status(200).send({
      success: true,
      message: "Event seats retrieved successfully.",
      event,
      tickets: event.tickets,
    });
  } catch (error) {
    return errorHandler(error, req, res);
  }
};

// =========================================================================
// 2. CREATE BOOKING & ATOMICALLY LOCK SELECTED SEATS (10-min Hold)
//    POST /bookings
//    Body: { event_id, ticketType_id, seatCodes: ["A-1", "A-2"] }
// =========================================================================
module.exports.createBooking = async (req, res) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const { event_id, ticketType_id, seatCodes } = bodyOf(req);

    if (!hasValidId(event_id) || !hasValidId(ticketType_id)) {
      return res.status(400).send({
        success: false,
        message: "Valid event_id and ticketType_id are required.",
      });
    }

    if (!Array.isArray(seatCodes) || seatCodes.length === 0) {
      return res.status(400).send({
        success: false,
        message: "Please select at least one seat.",
      });
    }

    const uniqueSeatCodes = [
      ...new Set(
        seatCodes.map((c) => String(c).trim().toUpperCase()).filter(Boolean),
      ),
    ];

    if (uniqueSeatCodes.length === 0) {
      return res.status(400).send({
        success: false,
        message: "Please provide valid seat codes.",
      });
    }

    if (uniqueSeatCodes.length > MAX_SEATS_PER_ORDER) {
      return res.status(400).send({
        success: false,
        message: `You can only reserve up to ${MAX_SEATS_PER_ORDER} seats per order.`,
      });
    }

    await releaseExpiredHolds(event_id);

    // Fetch authoritative event & ticket tier data from MongoDB
    const event = await Event.findById(event_id);
    if (!event) {
      return res
        .status(404)
        .send({ success: false, message: "Event not found." });
    }

    if (!["Upcoming", "Live"].includes(event.status)) {
      return res.status(400).send({
        success: false,
        message: `Bookings are closed because this event is ${event.status}.`,
      });
    }

    const tier = event.tickets.id(ticketType_id);
    if (!tier) {
      return res
        .status(404)
        .send({ success: false, message: "Ticket tier not found." });
    }

    // Confirm all requested seat codes exist inside this tier
    const tierSeatMap = new Map(
      tier.seats.map((s) => [s.code.toUpperCase(), s]),
    );
    const missingCodes = uniqueSeatCodes.filter(
      (code) => !tierSeatMap.has(code),
    );

    if (missingCodes.length > 0) {
      return res.status(404).send({
        success: false,
        message: `Seat(s) not found in ${tier.ticketType}: ${missingCodes.join(", ")}`,
      });
    }

    // Concurrency-safe atomic lock: succeeds only if ALL requested seats are free
    const now = new Date();
    const holdExpiresAt = new Date(
      now.getTime() + HOLD_DURATION_MINUTES * 60 * 1000,
    );
    const tierObjId = new mongoose.Types.ObjectId(ticketType_id);

    const lockedEvent = await Event.findOneAndUpdate(
      {
        _id: event._id,
        status: { $in: ["Upcoming", "Live"] },
        tickets: {
          $elemMatch: {
            _id: tierObjId,
            $and: uniqueSeatCodes.map((code) => ({
              seats: {
                $elemMatch: {
                  code,
                  $or: [
                    { status: "available" },
                    { status: "hold", expiresAt: { $lte: now } },
                    { status: "hold", lockedBy: userId },
                  ],
                },
              },
            })),
          },
        },
      },
      {
        $set: {
          "tickets.$[tier].seats.$[seat].status": "hold",
          "tickets.$[tier].seats.$[seat].lockedBy": userId,
          "tickets.$[tier].seats.$[seat].expiresAt": holdExpiresAt,
        },
      },
      {
        arrayFilters: [
          { "tier._id": tierObjId },
          { "seat.code": { $in: uniqueSeatCodes } },
        ],
        returnDocument: "after",
      },
    );

    if (!lockedEvent) {
      return res.status(409).send({
        success: false,
        message:
          "One or more selected seats are already booked, blocked, or held by another user.",
      });
    }

    // Calculate totals strictly from the Event document's tier price
    const quantity = uniqueSeatCodes.length;
    const unitPrice = Number(tier.price);
    const totalAmount = unitPrice * quantity;

    // Section lives on each seat now, so read it from the first booked seat
    const firstSeat = tierSeatMap.get(uniqueSeatCodes[0]);

    const newBooking = new Booking({
      user_id: userId,
      event_id: event._id,
      items: [
        {
          ticketType_id: tier._id,
          ticketType: tier.ticketType,
          seatSection: firstSeat ? firstSeat.seatSection : "",
          ticketQuantity: quantity,
          ticketPrice: unitPrice,
          seatCodes: uniqueSeatCodes,
        },
      ],
      bookingStatus: "pending",
      expiresAt: holdExpiresAt,
      totalAmount,
      bookingRef: generateBookingRef(),
    });

    const savedBooking = await newBooking.save();

    return res.status(201).send({
      success: true,
      message: "Seats locked and pending booking created.",
      booking: savedBooking,
    });
  } catch (error) {
    return errorHandler(error, req, res);
  }
};

// =========================================================================
// 3. CONFIRM BOOKING & ISSUE DIGITAL E-TICKETS (After Checkout Payment)
//    PATCH /bookings/:id/confirm
// =========================================================================
module.exports.confirmBooking = async (req, res) => {
  try {
    const { id } = req.params;
    if (!hasValidId(id)) {
      return res
        .status(400)
        .send({ success: false, message: "Invalid booking id." });
    }

    const booking = await Booking.findById(id);
    if (!booking) {
      return res
        .status(404)
        .send({ success: false, message: "Booking not found." });
    }

    if (String(booking.user_id) !== String(req.user.id) && !req.user.isAdmin) {
      return res.status(403).send({
        success: false,
        message: "Access denied. You do not own this booking.",
      });
    }

    if (booking.bookingStatus === "confirmed") {
      const existingTickets = await Ticket.find({ booking_id: booking._id });
      return res.status(200).send({
        success: true,
        message: "Booking is already confirmed.",
        booking,
        tickets: existingTickets,
      });
    }

    if (booking.bookingStatus !== "pending") {
      return res.status(400).send({
        success: false,
        message: `Cannot confirm a booking with status "${booking.bookingStatus}".`,
      });
    }

    if (booking.expiresAt && new Date() > booking.expiresAt) {
      await releaseExpiredHolds(booking.event_id);
      return res.status(410).send({
        success: false,
        message:
          "Your seat hold timer has expired. Please select your seats again.",
      });
    }

    // Mark embedded seats as sold inside Event
    await updateEventSeats(booking.event_id, booking.items, {
      status: "sold",
      lockedBy: booking.user_id,
      expiresAt: null,
    });

    booking.bookingStatus = "confirmed";
    booking.expiresAt = null;
    await booking.save();

    // Generate 1 Ticket document per seat
    const ticketsToInsert = [];
    let counter = 0;

    for (const item of booking.items) {
      for (const seatCode of item.seatCodes) {
        ticketsToInsert.push({
          booking_id: booking._id,
          user_id: booking.user_id,
          event_id: booking.event_id,
          ticketType_id: item.ticketType_id,
          ticketType: item.ticketType,
          seatSection: item.seatSection,
          seatCode,
          ticketCode: generateTicketCode(counter++),
          ticketStatus: "valid",
        });
      }
    }

    const issuedTickets = await Ticket.insertMany(ticketsToInsert);

    return res.status(200).send({
      success: true,
      message: "Booking confirmed and digital e-tickets issued.",
      booking,
      tickets: issuedTickets,
    });
  } catch (error) {
    return errorHandler(error, req, res);
  }
};

// =========================================================================
// 4. GET AUTHENTICATED USER'S BOOKINGS (MyTicket.vue)
//    GET /bookings
// =========================================================================
module.exports.getMyBookings = async (req, res) => {
  try {
    await releaseExpiredHolds();

    const bookings = await Booking.find({ user_id: req.user.id })
      .populate("event_id", "name artist date venueName address image status")
      .sort({ createdAt: -1 });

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

    return res.status(200).send({
      success: true,
      message: "Bookings retrieved successfully.",
      bookings: result,
    });
  } catch (error) {
    return errorHandler(error, req, res);
  }
};

// =========================================================================
// 5. GET SINGLE BOOKING & ITS E-TICKETS
//    GET /bookings/:id
// =========================================================================
module.exports.getBookingById = async (req, res) => {
  try {
    if (!hasValidId(req.params.id)) {
      return res
        .status(400)
        .send({ success: false, message: "Invalid booking id." });
    }

    const booking = await Booking.findById(req.params.id)
      .populate("event_id", "name artist date venueName address image status")
      .populate("user_id", "firstName lastName email mobileNo");

    if (!booking) {
      return res
        .status(404)
        .send({ success: false, message: "Booking not found." });
    }

    const ownerId = booking.user_id?._id || booking.user_id;
    if (String(ownerId) !== String(req.user.id) && !req.user.isAdmin) {
      return res.status(403).send({
        success: false,
        message: "Access denied. You do not own this booking.",
      });
    }

    const tickets = await Ticket.find({ booking_id: booking._id });

    return res.status(200).send({
      success: true,
      message: "Booking retrieved successfully.",
      booking,
      tickets,
    });
  } catch (error) {
    return errorHandler(error, req, res);
  }
};

// =========================================================================
// 6. GET E-TICKETS FOR A BOOKING
//    GET /bookings/:id/tickets
// =========================================================================
module.exports.getBookingTickets = async (req, res) => {
  try {
    if (!hasValidId(req.params.id)) {
      return res
        .status(400)
        .send({ success: false, message: "Invalid booking id." });
    }

    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res
        .status(404)
        .send({ success: false, message: "Booking not found." });
    }

    if (String(booking.user_id) !== String(req.user.id) && !req.user.isAdmin) {
      return res
        .status(403)
        .send({ success: false, message: "Access denied." });
    }

    const tickets = await Ticket.find({ booking_id: booking._id }).populate(
      "event_id",
      "name artist date venueName address",
    );

    return res.status(200).send({
      success: true,
      message: "Tickets retrieved successfully.",
      bookingRef: booking.bookingRef,
      tickets,
    });
  } catch (error) {
    return errorHandler(error, req, res);
  }
};

// =========================================================================
// 7. CANCEL BOOKING & RELEASE SEATS BACK TO EVENT
//    PATCH /bookings/:id/cancel
// =========================================================================
module.exports.cancelBooking = async (req, res) => {
  try {
    if (!hasValidId(req.params.id)) {
      return res
        .status(400)
        .send({ success: false, message: "Invalid booking id." });
    }

    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res
        .status(404)
        .send({ success: false, message: "Booking not found." });
    }

    if (String(booking.user_id) !== String(req.user.id) && !req.user.isAdmin) {
      return res
        .status(403)
        .send({ success: false, message: "Access denied." });
    }

    if (booking.bookingStatus === "cancelled") {
      return res
        .status(400)
        .send({ success: false, message: "Booking is already cancelled." });
    }

    await Promise.all([
      updateEventSeats(booking.event_id, booking.items, {
        status: "available",
        lockedBy: null,
        expiresAt: null,
      }),
      Ticket.updateMany(
        { booking_id: booking._id },
        { $set: { ticketStatus: "cancelled" } },
      ),
    ]);

    booking.bookingStatus = "cancelled";
    booking.expiresAt = null;
    await booking.save();

    return res.status(200).send({
      success: true,
      message: "Booking cancelled and seats released.",
      booking,
    });
  } catch (error) {
    return errorHandler(error, req, res);
  }
};

// =========================================================================
// 8. DELETE / RELEASE PENDING HOLD (OR ADMIN DELETE)
//    DELETE /bookings/:id
// =========================================================================
module.exports.releaseBookingHold = async (req, res) => {
  try {
    if (!hasValidId(req.params.id)) {
      return res
        .status(400)
        .send({ success: false, message: "Invalid booking id." });
    }

    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res
        .status(404)
        .send({ success: false, message: "Booking not found." });
    }

    if (String(booking.user_id) !== String(req.user.id) && !req.user.isAdmin) {
      return res
        .status(403)
        .send({ success: false, message: "Access denied." });
    }

    if (booking.bookingStatus !== "pending" && !req.user.isAdmin) {
      return res.status(400).send({
        success: false,
        message:
          "Only pending seat holds can be deleted directly. Use cancel for confirmed bookings.",
      });
    }

    await Promise.all([
      updateEventSeats(booking.event_id, booking.items, {
        status: "available",
        lockedBy: null,
        expiresAt: null,
      }),
      Ticket.deleteMany({ booking_id: booking._id }),
      Booking.findByIdAndDelete(booking._id),
    ]);

    return res.status(200).send({
      success: true,
      message: "Booking removed and associated seats released.",
    });
  } catch (error) {
    return errorHandler(error, req, res);
  }
};

// =========================================================================
// 9. ADMIN: GET ALL BOOKINGS (AdminUserBookings.vue)
//    GET /bookings/admin/all
// =========================================================================
module.exports.getAllBookingsAdmin = async (req, res) => {
  try {
    await releaseExpiredHolds();

    const filter = {};
    if (req.query.status) {
      filter.bookingStatus = String(req.query.status).toLowerCase();
    }

    const bookings = await Booking.find(filter)
      .populate("user_id", "firstName lastName email mobileNo")
      .populate("event_id", "name artist date venueName address status")
      .sort({ createdAt: -1 });

    return res.status(200).send({
      success: true,
      message: "All bookings retrieved successfully.",
      bookings,
    });
  } catch (error) {
    return errorHandler(error, req, res);
  }
};

// =========================================================================
// 10. ADMIN: OVERRIDE BOOKING STATUS (AdminUserBookings.vue)
//     PATCH /bookings/admin/:id/status
// =========================================================================
module.exports.updateBookingStatusAdmin = async (req, res) => {
  try {
    if (!hasValidId(req.params.id)) {
      return res
        .status(400)
        .send({ success: false, message: "Invalid booking id." });
    }

    const { bookingStatus } = bodyOf(req);
    const allowed = ["pending", "confirmed", "cancelled", "refunded"];

    if (
      !bookingStatus ||
      !allowed.includes(String(bookingStatus).toLowerCase())
    ) {
      return res.status(400).send({
        success: false,
        message: `Invalid status. Allowed values: ${allowed.join(", ")}.`,
      });
    }

    const nextStatus = String(bookingStatus).toLowerCase();
    const booking = await Booking.findById(req.params.id);

    if (!booking) {
      return res
        .status(404)
        .send({ success: false, message: "Booking not found." });
    }

    if (nextStatus === "cancelled" || nextStatus === "refunded") {
      await Promise.all([
        updateEventSeats(booking.event_id, booking.items, {
          status: "available",
          lockedBy: null,
          expiresAt: null,
        }),
        Ticket.updateMany(
          { booking_id: booking._id },
          { $set: { ticketStatus: "cancelled" } },
        ),
      ]);
      booking.expiresAt = null;
    } else if (nextStatus === "confirmed") {
      await updateEventSeats(booking.event_id, booking.items, {
        status: "sold",
        lockedBy: booking.user_id,
        expiresAt: null,
      });

    const existingTickets = await Ticket.countDocuments({ booking_id: booking._id });

    if (existingTickets > 0) {
      await Ticket.updateMany(
        { booking_id: booking._id },
        { $set: { ticketStatus: "valid" } }
      );
    } else {
      const ticketsToInsert = [];
      let counter = 0;
      for (const item of booking.items) {
        for (const seatCode of item.seatCodes) {
          ticketsToInsert.push({
            booking_id: booking._id,
            user_id: booking.user_id,
            event_id: booking.event_id,
            ticketType_id: item.ticketType_id,
            ticketType: item.ticketType,
            seatSection: item.seatSection,
            seatCode,
            ticketCode: generateTicketCode(counter++),
            ticketStatus: "valid",
          });
        }
      }
      if (ticketsToInsert.length > 0) {
        await Ticket.insertMany(ticketsToInsert);
      }
    }

    booking.expiresAt = null;
  }

    booking.bookingStatus = nextStatus;
    await booking.save();

    return res.status(200).send({
      success: true,
      message: `Booking status updated to "${nextStatus}".`,
      booking,
    });
  } catch (error) {
    return errorHandler(error, req, res);
  }
};

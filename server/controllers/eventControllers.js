const mongoose = require("mongoose");
const Event = require("../models/Event");
const Booking = require("../models/Booking");
const { errorHandler } = require("../auth");

const hasValidId = (value) => mongoose.isObjectIdOrHexString(value);
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Clear timed checkout holds whose expiresAt has elapsed (keeps manual admin holds intact)
const releaseExpiredHolds = async (eventId = null) => {
  const now = new Date();
  const eventFilter = {
    "tickets.seats": {
      $elemMatch: { status: "hold", expiresAt: { $lte: now } },
    },
  };
  const bookingFilter = { bookingStatus: "pending", expiresAt: { $lte: now } };

  if (eventId) {
    const objId = new mongoose.Types.ObjectId(eventId);
    eventFilter._id = objId;
    bookingFilter.event_id = objId;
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
        arrayFilters: [{ "seat.status": "hold", "seat.expiresAt": { $lte: now } }],
      },
    ),
    Booking.updateMany(bookingFilter, {
      $set: { bookingStatus: "cancelled", expiresAt: null },
    }),
  ]);
};

// GET /events — public event listings (supports optional search, category, status, from, to)
module.exports.getPublicEvents = async (req, res) => {
  try {
    await releaseExpiredHolds();

    const filter = {};

    if (req.query.search) {
      const search = escapeRegex(String(req.query.search).trim());
      filter.$or = [
        { name: { $regex: search, $options: "i" } },
        { artist: { $regex: search, $options: "i" } },
        { venueName: { $regex: search, $options: "i" } },
        { address: { $regex: search, $options: "i" } },
        { category: { $regex: search, $options: "i" } },
      ];
    }

    if (req.query.category) {
      filter.category = req.query.category;
    }

    if (req.query.status) {
      filter.status = req.query.status;
    }

    if (req.query.from || req.query.to) {
      filter.date = {};
      if (req.query.from) filter.date.$gte = new Date(req.query.from);
      if (req.query.to) filter.date.$lte = new Date(req.query.to);
    }

    const events = await Event.find(filter).sort({ date: 1, createdAt: -1 });

    return res.status(200).send({
      success: true,
      message: "Events retrieved successfully.",
      events,
    });
  } catch (error) {
    return errorHandler(error, req, res);
  }
};

// GET /events/:id — public single event details including live ticket tiers & seats
module.exports.getPublicEventById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!hasValidId(id)) {
      return res.status(400).send({
        success: false,
        message: "Invalid event id.",
      });
    }

    await releaseExpiredHolds(id);

    const event = await Event.findById(id);

    if (!event) {
      return res.status(404).send({
        success: false,
        message: "Event not found.",
      });
    }

    return res.status(200).send({
      success: true,
      message: "Event retrieved successfully.",
      event,
    });
  } catch (error) {
    return errorHandler(error, req, res);
  }
};

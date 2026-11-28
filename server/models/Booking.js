const mongoose = require("mongoose");

const bookingItemSchema = new mongoose.Schema(
  {
    ticketType_id: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, "Ticket tier ID is required"],
    },
    ticketType: {
      type: String,
      required: [true, "Ticket tier name is required"],
      trim: true,
    },
    seatSection: {
      type: String,
      trim: true,
      default: "",
    },
    ticketQuantity: {
      type: Number,
      required: [true, "Ticket quantity is required"],
      min: [1, "At least 1 ticket is required"],
      max: [6, "Maximum 6 seats per patron order"],
    },
    ticketPrice: {
      type: Number,
      required: [true, "Unit ticket price is required"],
      min: [0, "Ticket price cannot be negative"],
    },
    seat_ids: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Seat",
      },
    ],
    // Snapshot of seat labels (e.g. ["A-1", "A-2"]) for quick UI display
    seatCodes: [
      {
        type: String,
        trim: true,
      },
    ],
  },
  { _id: false },
);

const bookingSchema = new mongoose.Schema(
  {
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Customer User ID is required"],
      index: true,
    },
    event_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event",
      required: [true, "Event ID is required"],
      index: true,
    },
    items: {
      type: [bookingItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: "Booking must include at least one ticket item",
      },
    },
    bookingStatus: {
      type: String,
      enum: ["pending", "confirmed", "cancelled", "refunded"],
      default: "pending",
    },
    expiresAt: {
      type: Date,
      default: null,
    },
    totalAmount: {
      type: Number,
      required: [true, "Total amount is required"],
      min: [0, "Total amount cannot be negative"],
    },
    bookingRef: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Booking", bookingSchema);

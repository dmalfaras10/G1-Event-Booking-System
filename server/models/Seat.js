const mongoose = require("mongoose");

const seatSchema = new mongoose.Schema(
  {
    event_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event",
      required: [true, "Event ID is required"],
      index: true,
    },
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
      required: [true, "Seat section is required"],
      trim: true,
    },
    seatRow: {
      type: String,
      required: [true, "Seat row is required"],
      trim: true,
      uppercase: true,
    },
    seatNumber: {
      type: Number,
      required: [true, "Seat number is required"],
      min: 1,
    },
    seatCode: {
      type: String,
      required: [true, "Seat code is required"],
      trim: true,
    },
    seatStatus: {
      type: String,
      enum: ["available", "hold", "sold", "blocked"],
      default: "available",
    },
    expiresAt: {
      type: Date,
      default: null,
    },
    lockedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true },
);

// Prevent duplicate seat codes within the same event
seatSchema.index({ event_id: 1, seatCode: 1 }, { unique: true });

module.exports = mongoose.model("Seat", seatSchema);

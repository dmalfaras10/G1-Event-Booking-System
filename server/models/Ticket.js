const mongoose = require("mongoose");

const ticketSchema = new mongoose.Schema(
  {
    booking_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      required: [true, "Booking ID is required"],
      index: true,
    },
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "User ID is required"],
      index: true,
    },
    event_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event",
      required: [true, "Event ID is required"],
    },
    ticketType_id: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, "Ticket tier ID is required"],
    },
    ticketType: {
      type: String,
      required: true,
      trim: true,
    },
    seat_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Seat",
      default: null,
    },
    seatCode: {
      type: String,
      trim: true,
      default: "",
    },
    ticketCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    ticketStatus: {
      type: String,
      enum: ["valid", "used", "cancelled"],
      default: "valid",
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Ticket", ticketSchema);

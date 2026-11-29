const mongoose = require("mongoose");

// Seat subdocument. Embedded inside a ticket tier so the admin seat map and the
// booking flow read one source of truth. `_id` is disabled because the seat
// `code` (e.g. "A-1") is the stable public identifier used by the frontend.
const seatSchema = new mongoose.Schema(
    {
        seatRow: {
            type: String,
            required: [true, "Seat row is required."],
            trim: true,
            uppercase: true
        },
        seatNumber: {
            type: Number,
            required: [true, "Seat number is required."],
            min: [1, "Seat number must be at least 1."]
        },
        code: {
            type: String,
            required: [true, "Seat code is required."],
            trim: true
        },
        status: {
            type: String,
            enum: ["available", "hold", "sold", "blocked"],
            default: "available"
        }
    },
    { _id: false }
);

// Ticket tier subdocument. Each tier owns its own seat map.
const ticketSchema = new mongoose.Schema(
    {
        ticketType: {
            type: String,
            required: [true, "Ticket type is required."],
            trim: true
        },
        ticketDescription: {
            type: String,
            default: "",
            trim: true
        },
        ticketPerks: {
            type: [String],
            default: []
        },
        price: {
            type: Number,
            required: [true, "Price is required."],
            min: [0, "Price cannot be negative."]
        },
        seatSection: {
            type: String,
            required: [true, "Seat section is required."],
            trim: true
        },
        seatRow: {
            type: String,
            required: [true, "Seat row is required."],
            trim: true,
            uppercase: true
        },
        quantity: {
            type: Number,
            required: [true, "Quantity is required."],
            min: [0, "Quantity cannot be negative."]
        },
        seats: {
            type: [seatSchema],
            default: []
        }
    },
    { timestamps: true, toJSON: { virtuals: true } }
);

const eventSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: [true, "Event name is required."],
            trim: true
        },
        artist: {
            type: String,
            required: [true, "Artist is required."],
            trim: true
        },
        artistDescription: {
            type: String,
            default: "",
            trim: true
        },
        category: {
            type: String,
            required: [true, "Category is required."],
            trim: true
        },
        description: {
            type: String,
            default: "",
            trim: true
        },
        // Stored as a data URL (base64) produced by the admin image uploader.
        image: {
            type: String,
            default: ""
        },
        date: {
            type: Date,
            required: [true, "Event date is required."]
        },
        status: {
            type: String,
            enum: ["Upcoming", "Live", "Completed", "Cancelled"],
            default: "Upcoming"
        },
        venueName: {
            type: String,
            required: [true, "Venue name is required."],
            trim: true
        },
        address: {
            type: String,
            required: [true, "Venue address is required."],
            trim: true
        },
        venueCapacity: {
            type: Number,
            required: [true, "Venue capacity is required."],
            min: [1, "Venue capacity must be at least 1."]
        },
        tickets: {
            type: [ticketSchema],
            default: []
        },
        // Admin who owns/last created the event
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User"
        }
    },
    { timestamps: true, toJSON: { virtuals: true } }
);

module.exports = mongoose.model("Event", eventSchema);
module.exports.seatSchema = seatSchema;
module.exports.ticketSchema = ticketSchema;
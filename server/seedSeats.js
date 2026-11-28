require("dotenv").config();
const mongoose = require("mongoose");
const Seat = require("./models/Seat");

// Replace with your actual MongoDB connection env variable name if different
const MONGO_URI = process.env.MONGODB_URI;

// Fixed valid 24-char hex ObjectIds so Postman URLs stay consistent across re-seeds
const MOCK_IDS = {
  event1: new mongoose.Types.ObjectId("673000000000000000000001"), // Neon Noir Symphony
  event1_vipTier: new mongoose.Types.ObjectId("673000000000000000000101"),
  event1_gaTier: new mongoose.Types.ObjectId("673000000000000000000102"),

  event2: new mongoose.Types.ObjectId("673000000000000000000002"), // Solitary Harmonics
  event2_orchTier: new mongoose.Types.ObjectId("673000000000000000000201"),
};

// Mirrors buildSeats() from Event-Booking-System/src/data/mockEvents.js
const buildSeatDocs = ({
  event_id,
  ticketType_id,
  ticketType,
  seatSection,
  seatRow,
  count,
  soldIndices = [],
  holdIndices = [],
}) => {
  // Future expiry so seeded holds aren't immediately cleared by releaseExpiredHolds()
  const futureHoldExpiry = new Date(Date.now() + 30 * 60 * 1000);

  return Array.from({ length: count }, (_, i) => {
    const seatNumber = i + 1;
    let seatStatus = "available";
    let expiresAt = null;

    if (soldIndices.includes(seatNumber)) {
      seatStatus = "sold";
    } else if (holdIndices.includes(seatNumber)) {
      seatStatus = "hold";
      expiresAt = futureHoldExpiry;
    }

    return {
      event_id,
      ticketType_id,
      ticketType,
      seatSection,
      seatRow,
      seatNumber,
      seatCode: `${seatRow}-${seatNumber}`,
      seatStatus,
      expiresAt,
      lockedBy: null,
      isActive: true,
    };
  });
};

const seedSeats = async () => {
  try {
    await mongoose.connect(MONGO_URI);
    console.log("Connected to MongoDB.");

    // Clear existing seats for these seeded events before inserting fresh copies
    await Seat.deleteMany({
      event_id: { $in: [MOCK_IDS.event1, MOCK_IDS.event2] },
    });

    const seatsToInsert = [
      // Event 1: Neon Noir Symphony — Sky-Deck VIP (20 seats, Row A)
      ...buildSeatDocs({
        event_id: MOCK_IDS.event1,
        ticketType_id: MOCK_IDS.event1_vipTier,
        ticketType: "Sky-Deck VIP",
        seatSection: "VIP Deck",
        seatRow: "A",
        count: 20,
        soldIndices: [1, 2, 3],
        holdIndices: [4, 5],
      }),
      // Event 1: Neon Noir Symphony — General Admission (50 seats, Row B)
      ...buildSeatDocs({
        event_id: MOCK_IDS.event1,
        ticketType_id: MOCK_IDS.event1_gaTier,
        ticketType: "General Admission",
        seatSection: "Poolside GA",
        seatRow: "B",
        count: 50,
        soldIndices: [1, 2, 6, 7, 8, 9, 10],
        holdIndices: [11, 12, 13],
      }),
      // Event 2: Solitary Harmonics — Orchestra Center (40 seats, Row C)
      ...buildSeatDocs({
        event_id: MOCK_IDS.event2,
        ticketType_id: MOCK_IDS.event2_orchTier,
        ticketType: "Orchestra Center",
        seatSection: "Orchestra",
        seatRow: "C",
        count: 40,
        soldIndices: [1, 2, 10, 11],
        holdIndices: [5, 6],
      }),
    ];

    const insertedSeats = await Seat.insertMany(seatsToInsert);
    console.log(`Seeded ${insertedSeats.length} seats successfully.\n`);

    // Grab two available VIP seats (A-6 and A-7) for a ready-to-paste Postman body
    const sampleAvailable = insertedSeats.filter(
      (s) =>
        String(s.event_id) === String(MOCK_IDS.event1) &&
        s.seatRow === "A" &&
        s.seatStatus === "available",
    );

    const samplePayload = {
      event_id: MOCK_IDS.event1,
      ticketType_id: MOCK_IDS.event1_vipTier,
      ticketType: "Sky-Deck VIP",
      ticketPrice: 4800,
      seat_ids: [sampleAvailable[0]._id, sampleAvailable[1]._id],
    };

    console.log("========================================");
    console.log("POSTMAN QUICK TEST REFERENCE");
    console.log("========================================");
    console.log(
      `1. GET Event 1 Seats:\n   GET /bookings/events/${MOCK_IDS.event1}/seats\n`,
    );
    console.log("2. POST Create Booking (JSON Body):");
    console.log(JSON.stringify(samplePayload, null, 2));
    console.log("========================================\n");
  } catch (error) {
    console.error("Seeding failed:", error);
  } finally {
    await mongoose.disconnect();
    console.log("Disconnected from MongoDB.");
  }
};

seedSeats();

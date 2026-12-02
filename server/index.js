const express = require("express");
const mongoose = require("mongoose");
// Load variables from .env into process.env before reading env vars or requiring modules that use them
require("dotenv").config();
const userRoutes = require("./routes/userRoutes");
const adminEventRoutes = require("./routes/adminEventRoutes");
const bookingRoutes = require("./routes/bookingRoutes");
const cors = require("cors");

// Initialize Express application
const app = express();
const port = process.env.PORT || 3000;
const mongoUri = process.env.MONGODB_URI;

// Fail fast on startup if the MongoDB connection string is missing
if (!mongoUri) {
  throw new Error("Missing MONGODB_URI environment variable");
}

// Connect to MongoDB and attach connection event listeners
mongoose.connect(mongoUri);
let db = mongoose.connection;
db.on("error", console.error.bind(console, "Connection Error!"));
db.once("open", () => console.log("We're connected to the cloud database!"));

// Enable Cross-Origin Resource Sharing for frontend requests
app.use(cors());
// Parse incoming JSON request bodies into req.body
app.use(express.json());
// Parse URL-encoded form payloads (e.g., HTML forms) into req.body
app.use(express.urlencoded({ extended: true }));

// Mount user authentication and profile routes under /users
app.use("/users", userRoutes);
//Booking routes
app.use("/bookings", bookingRoutes);
// Mount admin event/ticket/seat management routes under /admin/events
app.use("/admin/events", adminEventRoutes);

// Start listening only when this file is run directly (not when imported by tests)
if (require.main === module) {
  app.listen(port, () => {
    console.log(`API is now online on port ${port}`);
  });
}

// Export app and mongoose for testing or external runners
module.exports = { app, mongoose };

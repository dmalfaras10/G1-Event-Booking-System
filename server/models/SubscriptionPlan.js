const mongoose = require("mongoose");

const subscriptionPlanSchema = new mongoose.Schema({
  userId: {
    type: String,
    required: [true, "User Id is required"],
  },
  subscriptionType: {
    type: String,
    required: [true, "Subscription Type is required"],
  },
  subscriptionPrice: {
    type: Number,
    required: [true, "Subscription Price is required"],
  },
  subscriptionPerks: {
    type: String,
    required: [true, "Subscription Perks is required"],
  },
  subscriptionStatus: {
    type: String,
    default: "Active",
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model("SubscriptionPlan", subscriptionPlanSchema);

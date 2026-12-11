const mongoose = require("mongoose");

const userSubscriptionSchema = new mongoose.Schema({
  userId: {
    type: String,
    required: [true, "User Id is required"],
  },
  subscriptionPlanId: {
    type: String,
    required: [true, "Subscription Plan Id is required"],
  },
  startDate: {
    type: Date,
    default: Date.now,
  },
  endDate: {
    type: Date,
    default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  },
});

module.exports = mongoose.model("UserSubscription", userSubscriptionSchema);

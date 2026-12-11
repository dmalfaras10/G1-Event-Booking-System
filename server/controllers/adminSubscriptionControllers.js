const SubscriptionPlan = require("../models/SubscriptionPlan");
const UserSubscription = require("../models/UserSubscription");
const { errorHandler } = require("../auth");

const ALLOWED_SUB_STATUSES = ["Active", "Cancelled", "Expired"];

module.exports.getAllPlans = (req, res) => {
  return SubscriptionPlan.find({})
    .then((plans) => {
      if (!plans) {
        return res.status(404).send({ message: "No plans found" });
      }
      return res.status(200).send(plans);
    })
    .catch((err) => errorHandler(err, req, res));
};

module.exports.createPlan = (req, res) => {
  const { subscriptionType, subscriptionPrice, subscriptionPerks, subscriptionStatus } = req.body;
  const { id } = req.user;

  const newPlan = new SubscriptionPlan({
    userId: id,
    subscriptionType,
    subscriptionPrice,
    subscriptionPerks,
    ...(subscriptionStatus ? { subscriptionStatus } : {}),
  });

  return newPlan
    .save()
    .then((result) => res.status(201).send({ message: "Plan successfully created!", result }))
    .catch((err) => errorHandler(err, req, res));
};

module.exports.updatePlan = (req, res) => {
  const { id } = req.params;
  const allowedUpdates = ["subscriptionType", "subscriptionPrice", "subscriptionPerks", "subscriptionStatus"];

  const updates = {};
  for (const field of allowedUpdates) {
    if (req.body[field] !== undefined) {
      updates[field] = req.body[field];
    }
  }
  updates.updatedAt = Date.now();

  return SubscriptionPlan.findByIdAndUpdate(id, updates, { returnDocument: "after" })
    .then((plan) => {
      if (!plan) {
        return res.status(404).send({ message: "Plan not found!" });
      }
      return res.status(200).send({ message: "Plan updated successfully!", plan });
    })
    .catch((err) => errorHandler(err, req, res));
};

module.exports.deletePlan = (req, res) => {
  const { id } = req.params;

  return SubscriptionPlan.findByIdAndDelete(id)
    .then((plan) => {
      if (!plan) {
        return res.status(404).send({ message: "Plan not found!" });
      }
      return res.status(200).send({ message: "Plan successfully deleted!" });
    })
    .catch((err) => errorHandler(err, req, res));
};

module.exports.getAllUserSubscriptions = (req, res) => {
  return UserSubscription.find({})
    .sort({ startDate: -1 })
    .then((subscriptions) => res.status(200).send(subscriptions))
    .catch((err) => errorHandler(err, req, res));
};

module.exports.updateUserSubscriptionStatus = (req, res) => {
  const { id } = req.params;
  const { subscriptionStatus } = req.body;

  if (!ALLOWED_SUB_STATUSES.includes(subscriptionStatus)) {
    return res.status(400).send({
      message: `Invalid status. Allowed values: ${ALLOWED_SUB_STATUSES.join(", ")}`,
    });
  }

  const updates = { subscriptionStatus };
  if (subscriptionStatus === "Expired") {
    updates.endDate = new Date();
  }

  return UserSubscription.findByIdAndUpdate(id, updates, { returnDocument: "after" })
    .then((subscription) => {
      if (!subscription) {
        return res.status(404).send({ message: "User subscription not found!" });
      }
      return res.status(200).send({
        message: "Subscription status updated!",
        subscription,
      });
    })
    .catch((err) => errorHandler(err, req, res));
};

module.exports.deleteUserSubscription = (req, res) => {
  const { id } = req.params;

  return UserSubscription.findByIdAndDelete(id)
    .then((subscription) => {
      if (!subscription) {
        return res.status(404).send({ message: "User subscription not found!" });
      }
      return res.status(200).send({ message: "User subscription deleted!" });
    })
    .catch((err) => errorHandler(err, req, res));
};

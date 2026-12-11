const SubscriptionPlan = require("../models/SubscriptionPlan");
const UserSubscription = require("../models/UserSubscription");
const { errorHandler } = require("../auth");

module.exports.getAllPlans = (req, res) => {
  return SubscriptionPlan.find({ subscriptionStatus: "Active" })
    .then((plans) => {
      if (!plans) {
        return res.status(404).send({ message: "No active plans found!" });
      }

      return res.status(200).send(plans);
    })
    .catch((err) => errorHandler(err, req, res));
};

module.exports.getPlan = (req, res) => {
  const { id } = req.params;
  return SubscriptionPlan.findById(id)
    .then((plan) => {
      if (!plan) {
        return res.status(404).send({ message: "Plan not found!" });
      }

      return res.status(200).send(plan);
    })
    .catch((err) => errorHandler(err, req, res));
};

module.exports.getUserSubscription = (req, res) => {
  const { id } = req.user;
  return UserSubscription.find({ userId: id })
    .then((sub) => {
      return res.status(200).send(sub);
    })
    .catch((err) => errorHandler(err, req, res));
};

module.exports.subscribeUser = (req, res) => {
  const { subscriptionPlanId } = req.body;

  if (!subscriptionPlanId) {
    return res.status(400).send({ message: "subscriptionPlanId is required!" });
  }

  return SubscriptionPlan.findById(subscriptionPlanId)
    .then((plan) => {
      if (!plan) {
        return res.status(404).send({ message: "Plan not found!" });
      }

      if (plan.subscriptionStatus !== "Active") {
        return res.status(400).send({ message: "Plan currently unavailable!" });
      }

      const { id } = req.user;

      return UserSubscription.findOne({
        userId: id,
        subscriptionPlanId,
      }).then((existingSub) => {
        if (existingSub) {
          return res.status(409).send({ message: "You have an active subscription!" });
        }

        const startDate = new Date();
        const endDate = new Date(startDate.getTime() + 30 * 24 * 60 * 60 * 1000);

        const newSub = new UserSubscription({
          userId: id,
          subscriptionPlanId,
          startDate,
          endDate,
        });

        return newSub
          .save()
          .then((result) => res.status(201).send({ message: "Subscription created successfully!", result }));
      });
    })
    .catch((err) => errorHandler(err, req, res));
};

const SubscriptionPlan = require('../models/SubscriptionPlan');
const { errorHandler } = require('../auth');

module.exports.getAllPlans = (req, res) => {
	return SubscriptionPlan.find({})
	.then(plans => {
		if(!plans) {
			return res.status(404).send({ message: "No plans found" });
		}

		return res.status(200).send( plans );
	})
	.catch(err => errorHandler(err, req, res));
}

module.exports.createPlan = (req, res) => {
	const {
		subscriptionType,
		subscriptionPrice,
		subscriptionPerks
	} = req.body;
	const { id } = req.user;

	const newPlan = new SubscriptionPlan({
		userId: id,
		subscriptionType,
		subscriptionPrice,
		subscriptionPerks
	});

	return newPlan.save()
	.then(result => { return res.status(201).send({ message:"Plan successfully created!", result }) })
	.catch(err => errorHandler(err, req, res));
}

module.exports.updatePlan = (req, res) => {
	const { id } = req.params;
	const allowedUpdates = [
		'subscriptionType',
		'subscriptionPrice',
		'subscriptionPerks'
	];

	const updates = {};
	for (const field of allowedUpdates) {
		if (req.body[field] !== undefined) {
			updates[field] = req.body[field];
		}
	}
	updates.updatedAt = Date.now();

	return SubscriptionPlan.findByIdAndUpdate(id, updates)
	.then(plan => {
		if(!plan) {
			return res.status(401).send({ message: "Plan not found!" });
		}

		return res.status(200).send({ message: "Plan successfully updated successfully!", plan});
	})
	.catch(err => errorHandler(err, req, res));
}

module.exports.deletePlan = (req, res) => {
	const { id } = req.params;

	return SubscriptionPlan.findByIdAndDelete(id)
	.then(plan => {
		if(!plan) {
			return res.status(401).send({ message: "Plan not found!" });
		}

		return res.status(200).send({ message: "Plan successfully deleted!" });
	})
	.catch(err => errorHandler(err, req, res));
}
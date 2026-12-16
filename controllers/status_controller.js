const Status = require("../models/status");
const User = require("../models/user");
const Comment = require("../models/comment");

let statusController = {};

// Adds status that has been posted by the user
statusController.addStatus = async (req, res, next) => {
    try {
        const {content, file_id} = req.body.data ?? {};
        // await, so a failed save reaches the error handler instead of crashing the server
        await Status.create({content, file_id, user_id: req.user._id});
        res.status(200).json({message: "Status Updated"});
    } catch (error) {
        next(error);
    }
};
// Returns all statuses of all users based on the date they were posted
statusController.getAllStatuses = async (req, res, next) => {
    try {
        const statuses = await Status.find({}).sort({created: -1}).lean();
        const users = await User.find({_id: {$in: statuses.map(s => s.user_id)}}).lean();
        const byId = new Map(users.map(u => [String(u._id), u]));
        res.send(statuses.map(status => {
            const user = byId.get(String(status.user_id)) || {};
            return {first_name: user.first_name, user_name: user.user_name, profile_picture: user.profile_picture, status};
        }));
    } catch (error) {
        next(error);
    }
};
// Returns only the statuses of the logged in user
statusController.getUserStatuses = async (req, res, next) => {
    try {
        let userId = req.user._id;
        let statuses = {};
        statuses = await Status.find({user_id: userId}).sort({created: "desc"});
        res.send(statuses);
    } catch (error) {
        next(error);
    }
};

// Deletes status based on the status id
statusController.deleteStatus = async (req, res, next) => {
    try {
        const statusId = req.body._id;
        // Users can only delete their own statuses, admins can delete any
        const filter = {_id: statusId};
        if (!req.user.is_admin) filter.user_id = req.user._id;

        const result = await Status.deleteOne(filter);
        if (result.deletedCount === 0) {
            return res.status(404).send({message: "Status not found"});
        }
        // Remove the comments that belonged to the deleted status
        await Comment.deleteMany({status_id: String(statusId)});
        res.send({message: "Status Deleted Successfully"});
    } catch (error) {
        next(error);
    }
};
// Likes a status by adding the user id of the user that liked the status to the array liked_by
statusController.likeStatus = async (req, res, next) => {
    try {
        let user_id = req.user._id;
        let status_id = req.body.status_id;

        await Status.updateOne({_id: status_id}, {$addToSet: {liked_by: user_id}});

        res.send({message: "Status Liked Successfully"});
    } catch (error) {
        next(error)
    }
}

// disliked status by removing the user id from the array liked_by
statusController.dislikeStatus = async (req, res, next) => {
    try {
        let user_id = req.user._id;
        let status_id = req.body.status_id;

        await Status.updateOne({_id: status_id}, {$pull: {liked_by: user_id}});

        res.send({message: "Status Disliked Successfully"});
    } catch (error) {
        next(error)
    }
}

module.exports = statusController;

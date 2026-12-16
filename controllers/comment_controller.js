const Comment = require("../models/comment");
const Status = require("../models/status");
const User = require("../models/user");

let commentController = {};

// Adds comment to the user
commentController.addComment = async (req, res, next) => {
    try {
        const {status_id, content} = req.body;

        if (!(await Status.exists({_id: status_id}))) {
            return res.status(404).send({message: "Status not found"});
        }

        await Comment.create({user_id: req.user._id, status_id, content});
        res.send({message: "Comment Added Successfully"});
    } catch (error) {
        next(error);
    }
};
// Deletes comment
commentController.deleteComment = async (req, res, next) => {
    try {
        // Users can only delete their own comments, admins can delete any
        const filter = {_id: req.body.comment_id};
        if (!req.user.is_admin) filter.user_id = req.user._id;

        const result = await Comment.deleteOne(filter);
        if (result.deletedCount === 0) {
            return res.status(404).send({message: "Comment not found"});
        }
        res.send({message: "Comment Deleted Successfully"});
    } catch (error) {
        next(error);
    }
};
// Returns all comments of a certain status based on status id
commentController.getStatusComments = async (req, res, next) => {
    try {
        const { status_id } = req.params;
        const comments = await Comment.find({status_id}).sort({created: 1}).lean();
        const users = await User.find({_id: {$in: comments.map(c => c.user_id)}}).lean();
        const byId = new Map(users.map(u => [String(u._id), u]));
        res.send(comments.map(comment => {
            const user = byId.get(String(comment.user_id)) || {};
            return {first_name: user.first_name, last_name: user.last_name, user_name: user.user_name, profile_picture: user.profile_picture, comment};
        }));
    } catch (error) {
        next(error);
    }
};
module.exports = commentController;
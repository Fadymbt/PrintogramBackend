const Comment = require("../models/comment");
const Status = require("../models/status");
const User = require("../models/user");

let commentController = {};

// Adds comment to the user
commentController.addComment = async (req, res, next) => {
    try {
        let user_id = req.user._id;
        let status_id = req.body.status_id;
        let content = req.body.content;

        const newComment = new Comment({
            user_id: user_id,
            status_id: status_id,
            content: content
        })

        await newComment.save();
        res.send({message: "Comment Added Successfully"})
    } catch (error) {
        next(error);
    }
}

// Deletes comment
commentController.deleteComment = async (req, res, next) => {
    try {
        const comment_id = req.body.comment_id;

        await Comment.deleteOne({_id: comment_id});
        res.send({message: "Comment Deleted Successfully"});
    } catch (error) {
        next(error)
    }
}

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
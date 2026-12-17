const User = require("../models/user");
const Status = require("../models/status");
const Comment = require("../models/comment");
const jwt = require("jsonwebtoken");
const bcrypt = require('bcrypt');
const { PICTURE_DIR, pictureUrl, removeFile } = require('../config/uploads');

let userController = {};

// Adds new user to the database,
//only admin can add a new user
userController.register = async (req, res, next) => {
    const {first_name, last_name, user_name, email, password, user_type} = req.body;
    const newUser = new User({
        first_name,
        last_name,
        user_name,
        email,
        password,
        is_admin: user_type === 'Admin'
    });

    try {
        const user = await newUser.save();
        return res.send({user});
    } catch (error) {
        if (error.code === 11000) {
            const err = new Error("User already exists");
            err.status = 409;
            return next(err);
        }
        next(error);
    }
};
// Logs into the website by generating a new token and sends it in the header
// also checks if the encrypted password matches the on in the database
// based on an encryption secret stored in the environments file
userController.login = async (req, res, next) => {
    try {
        const {user_name, password} = req.body;
        // String() stops query operators like {"$ne": null} being passed as a user name
        const user = await User.findOne({user_name: String(user_name)});
        const matched = user && await bcrypt.compare(String(password ?? ''), user.password);

        // Same answer for an unknown user and a wrong password, so nobody can probe which user names exist
        if (!matched) {
            return res.status(401).send({message: "Incorrect username or password"});
        }

        const token = jwt.sign({_id: user._id}, process.env.SECRET_KEY, {
            expiresIn: process.env.EXPIRES_IN
        });
        // user.toJSON() strips the password hash before it is sent
        res.send({token, user});
    } catch (error) {
        next(error);
    }
};
// Returns all users for admin user data management
userController.getUsers = async (req, res, next) => {
    try {
        const users = {};
        const allUsers = await User.find(users);
        res.send(allUsers);
    } catch (error) {
        next(error);
    }
};

// Deletes user, only for admin use
userController.deleteUser = async (req, res, next) => {
    try {
        const userId = req.body._id;
        await User.deleteOne({_id: userId});
        await Status.deleteMany({user_id: userId});
        await Comment.deleteMany({user_id: userId});
        res.send({message: "User Deleted Successfully"});
    } catch (error) {
        next(error);
    }
};
// Updates the password in the database, encrypts, and saves it
userController.changePassword = async (req, res, next) => {
    try {
        const {old_password, new_password} = req.body;
        // Always the logged-in user, never a user name taken from the request body
        const user = await User.findById(req.user._id);
        const matched = await bcrypt.compare(String(old_password ?? ''), user.password);
        if (!matched) {
            return res.status(401).send({message: "Incorrect password"});
        }

        user.password = new_password;
        await user.save(); // the pre-save hook in models/user.js hashes it
        res.send({message: "Password Updated Successfully"});
    } catch (error) {
        next(error);
    }
};
// Saves a new profile picture (stored on disk by the upload middleware in the route)
// and removes the previous one
userController.updateUserProfilePicture = async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).send({message: "No picture uploaded"});
        }
        const profilePicURL = pictureUrl(req.file.filename);
        const previous = await User.findByIdAndUpdate(req.user._id, {$set: {profile_picture: profilePicURL}});
        const oldUrl = previous?.profile_picture ?? '';
        if (oldUrl.startsWith(pictureUrl(''))) {
            await removeFile(PICTURE_DIR, oldUrl.slice(pictureUrl('').length));
        }
        res.send({profile_picture: profilePicURL});
    } catch (error) {
        await removeFile(PICTURE_DIR, req.file?.filename);
        next(error);
    }
}

// Updates user first name
userController.updateUserFirstName = async (req, res, next) => {
    try {
        let user_id = req.body.user_id;
        let first_name = req.body.first_name;
        await User.updateOne({_id: user_id}, {$set: {first_name: first_name}}, {runValidators: true});
        res.send("First Name Updated Successfully");
    } catch (error) {
        next(error);
    }
}

// Updates user last name
userController.updateUserLastName = async (req, res, next) => {
    try {
        let user_id = req.body.user_id;
        let last_name = req.body.last_name;
        await User.updateOne({_id: user_id}, {$set: {last_name: last_name}}, {runValidators: true});
        res.send("Last Name Updated Successfully");
    } catch (error) {
        next(error);
    }
}

// Updates user email
userController.updateUserEmail = async (req, res, next) => {
    try {
        let user_id = req.body.user_id;
        let email = req.body.email;
        await User.updateOne({_id: user_id}, {$set: {email: email}}, {runValidators: true});
        res.send("Email Updated Successfully");
    } catch (error) {
        next(error);
    }
}

// Changes users access to admin and vice versa
userController.updateUserAccessRights = async (req, res, next) => {
    try {
        let user_id = req.body.user_id;
        let is_admin = req.body.is_admin;
        await User.updateOne({_id: user_id}, {$set: {is_admin: is_admin}});
        res.send("Access Rights Updated Successfully");
    } catch (error) {
        next(error);
    }
}

module.exports = userController;

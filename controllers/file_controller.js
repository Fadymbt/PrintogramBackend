const File = require("../models/file");
const Status = require("../models/status");

let fileController = {};

// Files are uploaded by the frontend to Firebase Storage. Only accept download links from there,
// so the server can never be made to fetch an arbitrary URL (server-side request forgery)
const ALLOWED_FILE_HOST = 'firebasestorage.googleapis.com';
const isAllowedFileUrl = (value) => {
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && url.hostname === ALLOWED_FILE_HOST;
    } catch {
        return false;
    }
};

// Adds the file information to the database,
// the file itself it uploaded directly from the frontend to firebase storage
fileController.saveDownloadURL = async (req, res, next) => {
    try {
        const {file_name, original_name, download_url} = req.body;
        if (!isAllowedFileUrl(download_url)) {
            return res.status(400).send({message: "Invalid download URL"});
        }

        // The owner is always the logged-in user, never an id sent in the request body
        await File.create({file_name, original_name, download_url, user_id: req.user._id});
        res.send({message: "Upload Successful"});
    } catch (error) {
        next(error);
    }
};
// Removes file information from the database
fileController.deleteFile = async (req, res, next) => {
    try {
        const fileId = req.body.file?._id;
        // Users can only delete their own files, admins can delete any
        const filter = {_id: fileId};
        if (!req.user.is_admin) filter.user_id = req.user._id;

        const result = await File.deleteOne(filter);
        if (result.deletedCount === 0) {
            return res.status(404).send({message: "File not found"});
        }
        await Status.deleteMany({file_id: String(fileId)});
        res.send({message: "File Deleted Successfully"});
    } catch (error) {
        next(error);
    }
};
// Returns all files for a specific user based on user id from the header
fileController.getFiles = async (req, res, next) => {
    try {
        const files = await File.find({user_id: req.user._id}).sort({created: "desc"});
        res.send(files);
    } catch (error) {
        next(error);
    }
};
// This function will return a gcode file as a string instead of a file
fileController.getFileAsString = async (req, res, next) => {
    try {
        const file = await File.findById(req.body._id);
        if (!file) {
            return res.status(404).send({message: "File not found"});
        }
        if (!isAllowedFileUrl(file.download_url)) {
            return res.status(400).send({message: "Invalid download URL"});
        }

        const response = await fetch(file.download_url);
        if (!response.ok) throw new Error(`Download failed: ${response.status}`);
        const text = (await response.text()).replaceAll("'", "");
        res.send({data: text});
    } catch (error) {
        next(error);
    }
};
module.exports = fileController;

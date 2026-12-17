const fs = require('node:fs');
const path = require('node:path');
const File = require("../models/file");
const Status = require("../models/status");
const { GCODE_DIR, gcodeUrl, removeFile } = require('../config/uploads');

let fileController = {};

// Stores an uploaded G-code file (saved to disk by the upload middleware in the route)
// and records it for the logged-in user
fileController.upload = async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).send({message: "No file uploaded"});
        }
        const file = await File.create({
            file_name: req.file.filename,
            original_name: req.file.originalname,
            download_url: gcodeUrl(req.file.filename),
            user_id: req.user._id,
        });
        res.status(201).send(file);
    } catch (error) {
        await removeFile(GCODE_DIR, req.file?.filename);
        next(error);
    }
};
// Removes a file from disk and the database
fileController.deleteFile = async (req, res, next) => {
    try {
        const fileId = req.body.file?._id;
        // Users can only delete their own files, admins can delete any
        const filter = {_id: fileId};
        if (!req.user.is_admin) filter.user_id = req.user._id;

        const file = await File.findOneAndDelete(filter);
        if (!file) {
            return res.status(404).send({message: "File not found"});
        }
        await removeFile(GCODE_DIR, file.file_name);
        await Status.deleteMany({file_id: String(fileId)});
        res.send({message: "File Deleted Successfully"});
    } catch (error) {
        next(error);
    }
};
// Returns all files for the logged-in user
fileController.getFiles = async (req, res, next) => {
    try {
        const files = await File.find({user_id: req.user._id}).sort({created: "desc"});
        res.send(files);
    } catch (error) {
        next(error);
    }
};
// Returns a G-code file's contents as a string, for the 3D preview
fileController.getFileAsString = async (req, res, next) => {
    try {
        const file = await File.findById(req.body._id);
        if (!file) {
            return res.status(404).send({message: "File not found"});
        }
        // basename() keeps the read inside the upload folder whatever is stored in the database
        const filePath = path.join(GCODE_DIR, path.basename(file.file_name));
        const text = (await fs.promises.readFile(filePath, 'utf8')).replaceAll("'", "");
        res.send({data: text});
    } catch (error) {
        if (error.code === 'ENOENT') {
            return res.status(404).send({message: "File not found"});
        }
        next(error);
    }
};
module.exports = fileController;

const File = require("../models/file");
const Status = require("../models/status");

let fileController = {};

// Adds the file information to the database,
// the file itself it uploaded directly from the frontend to firebase storage
fileController.saveDownloadURL = (req, res, next) => {
    try {
        let user_id = req.body._id;
        let file_name = req.body.file_name;
        let original_name = req.body.original_name;
        let download_url = req.body.download_url;

        const newFile = new File({
            file_name: file_name,
            original_name: original_name,
            download_url: download_url,
            user_id: user_id
        });

        newFile.save();
        res.send({ message: "Upload Successful"});
    }
    catch (error) {
        next(error);
    }
};

// Removes file information from the database
fileController.deleteFile = async (req, res, next) => {
    try {
        const fileId = req.body.file._id;
        await Status.deleteMany({file_id: fileId});
        await File.deleteOne({_id: fileId});
        res.send({message: "File Deleted Successfully"});
    } catch (error) {
        next(error);
    }
};

// Returns all files for a specific user based on user id from the header
fileController.getFiles = async (req, res, next) => {
    try {
        const files = {};
        const allFiles = await File.find(files).where("user_id").equals(req.user._id).sort({created: "desc"});
        res.send(allFiles);
    } catch (error) {
        next(error);
    }
};

// This function will return a gcode file as a string instead of a file
fileController.getFileAsString = async (req, res, next) => {
    try {
        const file = await File.findById(req.body._id);
        if (!file) return res.status(404).send({message: 'File not found'});
        const response = await fetch(file.download_url);
        if (!response.ok) throw new Error(`Download failed: ${response.status}`);
        const text = (await response.text()).replaceAll("'", "");
        res.send({data: text});
    } catch (error) {
        next(error);
    }
};
module.exports = fileController;

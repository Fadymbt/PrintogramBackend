const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const multer = require('multer');

// Uploaded files live on disk. In Docker this folder is a named volume (see docker-compose.yml).
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads'));
const GCODE_DIR = path.join(UPLOAD_DIR, 'gcode');
const PICTURE_DIR = path.join(UPLOAD_DIR, 'profile-pictures');
for (const dir of [GCODE_DIR, PICTURE_DIR]) fs.mkdirSync(dir, { recursive: true });

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

// Files get a random name, so links can't be guessed and user-supplied names never reach the disk
const storageIn = (dir) => multer.diskStorage({
    destination: dir,
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase()),
});

const gcodeUpload = multer({
    storage: storageIn(GCODE_DIR),
    limits: { fileSize: 50 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (path.extname(file.originalname).toLowerCase() === '.gcode') return cb(null, true);
        cb(badRequest('Only .gcode files can be uploaded'));
    },
}).single('file');

const PICTURE_TYPES = ['image/png', 'image/jpeg'];
const pictureUpload = multer({
    storage: storageIn(PICTURE_DIR),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        if (PICTURE_TYPES.includes(file.mimetype) && ['.png', '.jpg', '.jpeg'].includes(ext)) return cb(null, true);
        cb(badRequest('Profile pictures must be .png, .jpg or .jpeg'));
    },
}).single('picture');

// Public URL path of a stored file, served by express.static in app.js
const gcodeUrl = (fileName) => `/uploads/gcode/${fileName}`;
const pictureUrl = (fileName) => `/uploads/profile-pictures/${fileName}`;

// Removes a stored file. A file that is already gone is not an error.
async function removeFile(dir, fileName) {
    if (!fileName || path.basename(fileName) !== fileName) return;
    await fs.promises.rm(path.join(dir, fileName), { force: true });
}

module.exports = {
    UPLOAD_DIR, GCODE_DIR, PICTURE_DIR,
    gcodeUpload, pictureUpload,
    gcodeUrl, pictureUrl, removeFile,
};

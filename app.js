require('dotenv').config({ quiet: true });
const express = require('express');
const morgan = require('morgan');
const cors = require('cors');
const passport = require('passport');
const app = express();

const homeRoutes = require('./routes/home_route');
const userRoutes = require('./routes/user_route');
const fileRoutes = require('./routes/file_route');
const statusRoutes = require('./routes/status_route');
const commentRoutes = require('./routes/comment_route');
const printerRoutes = require('./routes/printer_route');

// Cross-Origin middleware to help with cross platform requests
app.use(cors({origin :true, credentials: true}));

// logging HTTP requests
if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
}

// Parse request bodies
app.use(express.json());
app.use(express.urlencoded({extended: true}));

// Serve uploaded G-code files and profile pictures (stored under random, unguessable names)
const { UPLOAD_DIR } = require('./config/uploads');
app.use('/uploads', express.static(UPLOAD_DIR, { index: false }));

// Passport middleware for authentication
app.use(passport.initialize());

// Config Passport middleware for authentication
require('./config/passport')(passport);

// Routes setup
app.use('/', homeRoutes);
app.use('/user', userRoutes);
app.use('/file', fileRoutes);
app.use('/status', statusRoutes);
app.use('/comment', commentRoutes);
app.use('/printer', printerRoutes);

// Error handling
app.use((req, res, next) => { //404 Not Found
    const err = new Error('Not Found');
    err.status = 404;
    next(err);
});

app.use((err, req, res, next) => {
    let status = err.status || 500;
    let message = err.message || 'Error processing your request';
    // Bad input (missing fields, malformed ids) is the client's mistake, not a server error
    if (err.name === 'ValidationError' || err.name === 'CastError') status = 400;
    // A unique value (user name, email, printer name...) that is already taken
    if (err.code === 11000) {
        status = 409;
        message = 'Already exists';
    }
    // Upload problems from multer: too large, wrong field name...
    if (err.name === 'MulterError') {
        status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    }

    res.status(status).send({message});
});

module.exports = app;

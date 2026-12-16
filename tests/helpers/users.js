const jwt = require('jsonwebtoken');
const User = require('../../models/user');

let counter = 0;

// Creates a user in the test database and returns it with a valid login token
async function createUser({ isAdmin = false, password = 'password123' } = {}) {
    counter += 1;
    const user = await new User({
        first_name: 'Test',
        last_name: `User${counter}`,
        user_name: `user${counter}`,
        email: `user${counter}@example.com`,
        password,
        is_admin: isAdmin,
    }).save();

    const token = jwt.sign({ _id: user._id }, process.env.SECRET_KEY, {
        expiresIn: process.env.EXPIRES_IN,
    });

    return { user, token, password };
}

// Header value for authenticated requests
const auth = (token) => `Bearer ${token}`;

module.exports = { createUser, auth };

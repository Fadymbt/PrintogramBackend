// Creates the first admin user so you can log in on a fresh database.
// Usage: docker compose exec api node seed.js <user_name> <email> <password>
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/user');

async function main() {
    const [user_name, email, password] = process.argv.slice(2);
    if (!user_name || !email || !password) {
        console.error('Usage: node seed.js <user_name> <email> <password>');
        process.exit(1);
    }
    await mongoose.connect(process.env.MONGO_DB_URL);
    const existing = await User.findOne({ $or: [{ user_name }, { email }] });
    if (existing) {
        console.log(`User "${existing.user_name}" already exists, nothing to do.`);
    } else {
        await new User({ first_name: 'Admin', last_name: 'User', user_name, email, password, is_admin: true }).save();
        console.log(`Admin "${user_name}" created.`);
    }
    await mongoose.disconnect();
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});

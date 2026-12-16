const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
 
let mongoServer;
 
// Start a throwaway MongoDB in memory and connect Mongoose to it
async function connect() {
    mongoServer = await MongoMemoryServer.create();
    // Fail after 10 seconds with a real error instead of hanging
    await mongoose.connect(mongoServer.getUri(), { serverSelectionTimeoutMS: 10000 });
}
 
// Empty every collection so each test starts from a clean database
async function clear() {
    if (!mongoose.connection.db) return;
    const collections = await mongoose.connection.db.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
}
 
// Disconnect and shut the in-memory database down
async function close() {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
}
 
module.exports = { connect, clear, close };
 

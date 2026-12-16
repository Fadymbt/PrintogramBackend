const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../app');
const db = require('./helpers/db');
 
before(db.connect);
afterEach(db.clear);
after(db.close);
 
describe('smoke test', () => {
    it('answers on the home route', async () => {
        const res = await request(app).get('/');
        assert.equal(res.status, 200);
    });
 
    it('rejects protected routes without a token', async () => {
        const res = await request(app).get('/status/getAllStatuses');
        assert.equal(res.status, 401);
    });
});
 

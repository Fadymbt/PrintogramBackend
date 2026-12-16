const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../app');
const db = require('./helpers/db');
const { createUser, auth } = require('./helpers/users');
const Status = require('../models/status');
const Comment = require('../models/comment');

before(db.connect);
afterEach(db.clear);
after(db.close);

const post = (path, token, body) => request(app).post(path).set('Authorization', auth(token)).send(body);
const get = (path, token) => request(app).get(path).set('Authorization', auth(token));

describe('GET /status/getAllStatuses', () => {
    it('answers with an empty list when there are no statuses', async () => {
        const { token } = await createUser();

        const res = await get('/status/getAllStatuses', token);

        assert.equal(res.status, 200);
        assert.deepEqual(res.body, []);
    });

    it('returns every status newest first, with the author', async () => {
        const { user: alice, token } = await createUser();
        const { user: bob } = await createUser();
        await Status.create([
            { content: 'older', user_id: String(alice._id), created: new Date('2026-01-01') },
            { content: 'newer', user_id: String(bob._id), created: new Date('2026-02-01') },
        ]);

        const res = await get('/status/getAllStatuses', token);

        assert.equal(res.status, 200);
        assert.deepEqual(res.body.map((s) => s.status.content), ['newer', 'older']);
        assert.equal(res.body[0].user_name, bob.user_name);
        assert.equal(res.body[1].user_name, alice.user_name);
    });
});

describe('POST /status/addStatus', () => {
    it('saves the status for the logged-in user', async () => {
        const { user, token } = await createUser();

        const res = await post('/status/addStatus', token, { data: { content: 'Hello lab' } });

        assert.equal(res.status, 200);
        const mine = await get('/status/getUserStatuses', token);
        assert.equal(mine.body.length, 1);
        assert.equal(mine.body[0].content, 'Hello lab');
        assert.equal(mine.body[0].user_id, String(user._id));
    });

    it('rejects a status without content', async () => {
        const { token } = await createUser();

        const res = await post('/status/addStatus', token, { data: {} });

        assert.equal(res.status, 400);
        assert.equal(await Status.countDocuments(), 0);
    });
});

describe('liking statuses', () => {
    it('counts a like from the same user only once', async () => {
        const { user, token } = await createUser();
        const status = await Status.create({ content: 'hi', user_id: String(user._id) });

        await post('/status/likeStatus', token, { status_id: status._id });
        await post('/status/likeStatus', token, { status_id: status._id });

        const saved = await Status.findById(status._id);
        assert.deepEqual([...saved.liked_by], [String(user._id)]);
    });

    it('removes the like on dislike', async () => {
        const { user, token } = await createUser();
        const status = await Status.create({ content: 'hi', user_id: String(user._id) });

        await post('/status/likeStatus', token, { status_id: status._id });
        await post('/status/dislikeStatus', token, { status_id: status._id });

        const saved = await Status.findById(status._id);
        assert.deepEqual([...saved.liked_by], []);
    });

    it('answers 400 for an invalid status id', async () => {
        const { token } = await createUser();

        const res = await post('/status/likeStatus', token, { status_id: 'not-an-id' });

        assert.equal(res.status, 400);
    });
});

describe('POST /status/deleteStatus', () => {
    it('lets the author delete their status and its comments', async () => {
        const { user, token } = await createUser();
        const status = await Status.create({ content: 'bye', user_id: String(user._id) });
        await Comment.create({ content: 'c', user_id: String(user._id), status_id: String(status._id) });

        const res = await post('/status/deleteStatus', token, { _id: status._id });

        assert.equal(res.status, 200);
        assert.equal(await Status.countDocuments(), 0);
        assert.equal(await Comment.countDocuments(), 0);
    });

    it("does not let a user delete someone else's status", async () => {
        const { user: author } = await createUser();
        const { token: otherToken } = await createUser();
        const status = await Status.create({ content: 'mine', user_id: String(author._id) });

        const res = await post('/status/deleteStatus', otherToken, { _id: status._id });

        assert.equal(res.status, 404);
        assert.equal(await Status.countDocuments(), 1);
    });

    it('lets an admin delete any status', async () => {
        const { user: author } = await createUser();
        const { token: adminToken } = await createUser({ isAdmin: true });
        const status = await Status.create({ content: 'spam', user_id: String(author._id) });

        const res = await post('/status/deleteStatus', adminToken, { _id: status._id });

        assert.equal(res.status, 200);
        assert.equal(await Status.countDocuments(), 0);
    });
});

describe('comments', () => {
    it('adds comments and returns them oldest first, with the author', async () => {
        const { user, token } = await createUser();
        const status = await Status.create({ content: 'post', user_id: String(user._id) });

        await post('/comment/addComment', token, { status_id: status._id, content: 'first' });
        await new Promise((resolve) => setTimeout(resolve, 10)); // make sure the timestamps differ
        await post('/comment/addComment', token, { status_id: status._id, content: 'second' });

        const res = await get(`/comment/getStatusComments/${status._id}`, token);
        assert.equal(res.status, 200);
        assert.deepEqual(res.body.map((c) => c.comment.content), ['first', 'second']);
        assert.equal(res.body[0].user_name, user.user_name);
    });

    it('answers 404 when commenting on a status that does not exist', async () => {
        const { token } = await createUser();

        const res = await post('/comment/addComment', token, {
            status_id: new mongoose.Types.ObjectId(),
            content: 'hello?',
        });

        assert.equal(res.status, 404);
        assert.equal(await Comment.countDocuments(), 0);
    });

    it("does not let a user delete someone else's comment", async () => {
        const { user: author } = await createUser();
        const { token: otherToken } = await createUser();
        const comment = await Comment.create({ content: 'c', user_id: String(author._id), status_id: 'x' });

        const res = await post('/comment/deleteComment', otherToken, { comment_id: comment._id });

        assert.equal(res.status, 404);
        assert.equal(await Comment.countDocuments(), 1);
    });

    it('lets the author delete their comment', async () => {
        const { user, token } = await createUser();
        const comment = await Comment.create({ content: 'c', user_id: String(user._id), status_id: 'x' });

        const res = await post('/comment/deleteComment', token, { comment_id: comment._id });

        assert.equal(res.status, 200);
        assert.equal(await Comment.countDocuments(), 0);
    });
});

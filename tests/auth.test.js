const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../app');
const db = require('./helpers/db');
const { createUser, auth } = require('./helpers/users');
const User = require('../models/user');
const Status = require('../models/status');
const Comment = require('../models/comment');

before(db.connect);
afterEach(db.clear);
after(db.close);

const login = (user_name, password) =>
    request(app).post('/user/login').send({ user_name, password });

describe('POST /user/login', () => {
    it('returns a token and the user, without the password hash', async () => {
        const { user, password } = await createUser();

        const res = await login(user.user_name, password);

        assert.equal(res.status, 200);
        assert.ok(res.body.token);
        assert.equal(res.body.user.user_name, user.user_name);
        assert.equal(res.body.user.password, undefined);
    });

    it('rejects a wrong password', async () => {
        const { user } = await createUser();

        const res = await login(user.user_name, 'wrong-password');

        assert.equal(res.status, 401);
        assert.equal(res.body.token, undefined);
    });

    it('gives the same answer for an unknown user as for a wrong password', async () => {
        const { user } = await createUser();

        const unknown = await login('nobody', 'whatever');
        const wrong = await login(user.user_name, 'wrong-password');

        assert.equal(unknown.status, 401);
        assert.deepEqual(unknown.body, wrong.body);
    });

    it('rejects a query operator as the user name', async () => {
        await createUser();

        const res = await login({ $ne: null }, 'whatever');

        assert.equal(res.status, 401);
    });
});

describe('protected routes', () => {
    it('reject requests without a token', async () => {
        const res = await request(app).get('/status/getUserStatuses');
        assert.equal(res.status, 401);
    });

    it('reject a token signed with another secret', async () => {
        const { user } = await createUser();
        const forged = jwt.sign({ _id: user._id }, 'not-the-real-secret');

        const res = await request(app).get('/status/getUserStatuses').set('Authorization', auth(forged));

        assert.equal(res.status, 401);
    });

    it('reject an expired token', async () => {
        const { user } = await createUser();
        const expired = jwt.sign(
            { _id: user._id, exp: Math.floor(Date.now() / 1000) - 60 },
            process.env.SECRET_KEY,
        );

        const res = await request(app).get('/status/getUserStatuses').set('Authorization', auth(expired));

        assert.equal(res.status, 401);
    });

    it('accept a valid token', async () => {
        const { token } = await createUser();

        const res = await request(app).get('/status/getUserStatuses').set('Authorization', auth(token));

        assert.equal(res.status, 200);
    });
});

describe('admin-only routes', () => {
    it('reject a normal user', async () => {
        const { token } = await createUser();

        const res = await request(app).get('/user/getUsers').set('Authorization', auth(token));

        assert.equal(res.status, 401);
    });

    it('allow an admin, and never return password hashes', async () => {
        const { token } = await createUser({ isAdmin: true });
        await createUser();

        const res = await request(app).get('/user/getUsers').set('Authorization', auth(token));

        assert.equal(res.status, 200);
        assert.equal(res.body.length, 2);
        for (const user of res.body) assert.equal(user.password, undefined);
    });
});

describe('POST /user/register', () => {
    const newUser = {
        first_name: 'Ada',
        last_name: 'Lovelace',
        user_name: 'ada',
        email: 'ada@example.com',
        password: 'analytical-engine',
        user_type: 'User',
    };

    it('lets an admin create a user and stores the password hashed', async () => {
        const { token } = await createUser({ isAdmin: true });

        const res = await request(app).post('/user/register').set('Authorization', auth(token)).send(newUser);

        assert.equal(res.status, 200);
        const saved = await User.findOne({ user_name: 'ada' });
        assert.notEqual(saved.password, newUser.password);
        assert.match(saved.password, /^\$2[aby]\$/);
        assert.equal(saved.is_admin, false);
    });

    it('returns 409 for a duplicate user name', async () => {
        const { token } = await createUser({ isAdmin: true });
        await request(app).post('/user/register').set('Authorization', auth(token)).send(newUser);

        const res = await request(app).post('/user/register').set('Authorization', auth(token)).send(newUser);

        assert.equal(res.status, 409);
    });
});

describe('PUT /user/changePassword', () => {
    it('changes the password of the logged-in user', async () => {
        const { user, token, password } = await createUser();

        const res = await request(app)
            .put('/user/changePassword')
            .set('Authorization', auth(token))
            .send({ old_password: password, new_password: 'brand-new-password' });

        assert.equal(res.status, 200);
        assert.equal((await login(user.user_name, 'brand-new-password')).status, 200);
        assert.equal((await login(user.user_name, password)).status, 401);
    });

    it('rejects a wrong old password and keeps the old one', async () => {
        const { user, token, password } = await createUser();

        const res = await request(app)
            .put('/user/changePassword')
            .set('Authorization', auth(token))
            .send({ old_password: 'wrong-password', new_password: 'brand-new-password' });

        assert.equal(res.status, 401);
        assert.equal((await login(user.user_name, password)).status, 200);
    });

    it("cannot change another user's password", async () => {
        const { token } = await createUser();
        const { user: victim, password: victimPassword } = await createUser();

        await request(app)
            .put('/user/changePassword')
            .set('Authorization', auth(token))
            .send({ user_name: victim.user_name, old_password: victimPassword, new_password: 'hijacked' });

        assert.equal((await login(victim.user_name, victimPassword)).status, 200);
    });
});

describe('POST /user/deleteUser', () => {
    it('removes the user with all their statuses and comments', async () => {
        const { token } = await createUser({ isAdmin: true });
        const { user } = await createUser();
        const id = String(user._id);
        await Status.create([{ content: 'one', user_id: id }, { content: 'two', user_id: id }]);
        await Comment.create([
            { content: 'a', user_id: id, status_id: 'x' },
            { content: 'b', user_id: id, status_id: 'y' },
        ]);

        const res = await request(app).post('/user/deleteUser').set('Authorization', auth(token)).send({ _id: id });

        assert.equal(res.status, 200);
        assert.equal(await User.countDocuments({ _id: id }), 0);
        assert.equal(await Status.countDocuments({ user_id: id }), 0);
        assert.equal(await Comment.countDocuments({ user_id: id }), 0);
    });
});

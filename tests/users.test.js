const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../app');
const db = require('./helpers/db');
const { createUser, auth } = require('./helpers/users');
const User = require('../models/user');

before(db.connect);
afterEach(db.clear);
after(db.close);

const put = (path, token, body) => request(app).put(path).set('Authorization', auth(token)).send(body);

describe('admin user management', () => {
    it('updates first name, last name and email', async () => {
        const { token } = await createUser({ isAdmin: true });
        const { user } = await createUser();
        const user_id = String(user._id);

        await put('/user/updateUserFirstName', token, { user_id, first_name: 'Grace' });
        await put('/user/updateUserLastName', token, { user_id, last_name: 'Hopper' });
        const res = await put('/user/updateUserEmail', token, { user_id, email: 'grace@example.com' });

        assert.equal(res.status, 200);
        const saved = await User.findById(user_id);
        assert.equal(saved.first_name, 'Grace');
        assert.equal(saved.last_name, 'Hopper');
        assert.equal(saved.email, 'grace@example.com');
    });

    it('rejects an invalid email', async () => {
        const { token } = await createUser({ isAdmin: true });
        const { user } = await createUser();

        const res = await put('/user/updateUserEmail', token, { user_id: String(user._id), email: 'not-an-email' });

        assert.equal(res.status, 400);
        assert.equal((await User.findById(user._id)).email, user.email);
    });

    it('rejects an email another user already has', async () => {
        await User.init(); // make sure the unique index on email exists
        const { token } = await createUser({ isAdmin: true });
        const { user } = await createUser();
        const { user: other } = await createUser();

        const res = await put('/user/updateUserEmail', token, { user_id: String(user._id), email: other.email });

        assert.equal(res.status, 409);
    });

    it('rejects an empty first name', async () => {
        const { token } = await createUser({ isAdmin: true });
        const { user } = await createUser();

        const res = await put('/user/updateUserFirstName', token, { user_id: String(user._id), first_name: '' });

        assert.equal(res.status, 400);
    });

    it('grants and revokes admin rights', async () => {
        const { token } = await createUser({ isAdmin: true });
        const { user } = await createUser();

        await put('/user/updateUserAccessRights', token, { user_id: String(user._id), is_admin: true });
        assert.equal((await User.findById(user._id)).is_admin, true);

        await put('/user/updateUserAccessRights', token, { user_id: String(user._id), is_admin: false });
        assert.equal((await User.findById(user._id)).is_admin, false);
    });

    it('is not available to normal users', async () => {
        const { token } = await createUser();
        const { user } = await createUser();

        const res = await put('/user/updateUserAccessRights', token, { user_id: String(user._id), is_admin: true });

        assert.equal(res.status, 401);
        assert.equal((await User.findById(user._id)).is_admin, false);
    });
});

describe('PUT /user/updateUserProfilePicture', () => {
    it("sets the logged-in user's profile picture", async () => {
        const { user, token } = await createUser();

        const res = await put('/user/updateUserProfilePicture', token, { profile_picture: 'https://example.com/me.png' });

        assert.equal(res.status, 200);
        assert.equal((await User.findById(user._id)).profile_picture, 'https://example.com/me.png');
    });
});

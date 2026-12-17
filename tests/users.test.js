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
    const uploadPicture = (token, name, type = 'image/png') =>
        request(app)
            .put('/user/updateUserProfilePicture')
            .set('Authorization', auth(token))
            .attach('picture', Buffer.from('fake image'), { filename: name, contentType: type });

    it("stores the picture and sets it as the logged-in user's profile picture", async () => {
        const { user, token } = await createUser();

        const res = await uploadPicture(token, 'me.png');

        assert.equal(res.status, 200);
        assert.match(res.body.profile_picture, /^\/uploads\/profile-pictures\/[0-9a-f-]{36}\.png$/);
        assert.equal((await User.findById(user._id)).profile_picture, res.body.profile_picture);
        assert.equal((await request(app).get(res.body.profile_picture)).status, 200);
    });

    it('removes the previous picture when a new one is uploaded', async () => {
        const { token } = await createUser();
        const first = await uploadPicture(token, 'one.png');

        await uploadPicture(token, 'two.jpg', 'image/jpeg');

        assert.equal((await request(app).get(first.body.profile_picture)).status, 404);
    });

    it('rejects files that are not images', async () => {
        const { user, token } = await createUser();

        const res = await uploadPicture(token, 'me.svg', 'image/svg+xml');

        assert.equal(res.status, 400);
        assert.equal((await User.findById(user._id)).profile_picture, undefined);
    });
});

const { describe, it, before, after, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../app');
const db = require('./helpers/db');
const { createUser, auth } = require('./helpers/users');
const File = require('../models/file');
const Status = require('../models/status');

before(db.connect);
afterEach(async () => {
    mock.restoreAll();
    await db.clear();
});
after(db.close);

const post = (path, token, body) => request(app).post(path).set('Authorization', auth(token)).send(body);
const get = (path, token) => request(app).get(path).set('Authorization', auth(token));

let counter = 0;
const firebaseUrl = () => `https://firebasestorage.googleapis.com/v0/b/printogram/o/file${++counter}.gcode`;

// A file record owned by the given user
const createFile = (user, download_url = firebaseUrl()) =>
    File.create({
        file_name: `file${++counter}.gcode`,
        original_name: 'benchy.gcode',
        download_url,
        user_id: String(user._id),
    });

describe('POST /file/saveDownloadURL', () => {
    it('saves the file for the logged-in user, ignoring any user id in the body', async () => {
        const { user, token } = await createUser();
        const { user: other } = await createUser();

        const res = await post('/file/saveDownloadURL', token, {
            _id: String(other._id),
            file_name: 'abc.gcode',
            original_name: 'benchy.gcode',
            download_url: firebaseUrl(),
        });

        assert.equal(res.status, 200);
        const saved = await File.findOne({ file_name: 'abc.gcode' });
        assert.equal(saved.user_id, String(user._id));
    });

    it('rejects download links that are not Firebase Storage', async () => {
        const { token } = await createUser();

        for (const download_url of ['http://169.254.169.254/latest/meta-data', 'https://evil.example.com/x', 'not a url']) {
            const res = await post('/file/saveDownloadURL', token, {
                file_name: 'x.gcode',
                original_name: 'x.gcode',
                download_url,
            });
            assert.equal(res.status, 400, download_url);
        }
        assert.equal(await File.countDocuments(), 0);
    });

    it('answers 400 when required fields are missing', async () => {
        const { token } = await createUser();

        const res = await post('/file/saveDownloadURL', token, { download_url: firebaseUrl() });

        assert.equal(res.status, 400);
    });
});

describe('GET /file/getFiles', () => {
    it("returns only the logged-in user's files", async () => {
        const { user, token } = await createUser();
        const { user: other } = await createUser();
        await createFile(user);
        await createFile(other);

        const res = await get('/file/getFiles', token);

        assert.equal(res.status, 200);
        assert.equal(res.body.length, 1);
        assert.equal(res.body[0].user_id, String(user._id));
    });
});

describe('POST /file/deleteFile', () => {
    it('lets the owner delete a file and the statuses that used it', async () => {
        const { user, token } = await createUser();
        const file = await createFile(user);
        await Status.create({ content: 'look', user_id: String(user._id), file_id: String(file._id) });

        const res = await post('/file/deleteFile', token, { file: { _id: file._id } });

        assert.equal(res.status, 200);
        assert.equal(await File.countDocuments(), 0);
        assert.equal(await Status.countDocuments(), 0);
    });

    it("does not let a user delete someone else's file", async () => {
        const { user: owner } = await createUser();
        const { token: otherToken } = await createUser();
        const file = await createFile(owner);

        const res = await post('/file/deleteFile', otherToken, { file: { _id: file._id } });

        assert.equal(res.status, 404);
        assert.equal(await File.countDocuments(), 1);
    });
});

describe('POST /file/getFileAsString', () => {
    it('returns the G-code text of a stored file', async () => {
        const { user, token } = await createUser();
        const file = await createFile(user);
        const fetchMock = mock.method(globalThis, 'fetch', async () => new Response("G28\nG1 X10 ; 'home'\n"));

        const res = await post('/file/getFileAsString', token, { _id: file._id });

        assert.equal(res.status, 200);
        assert.equal(res.body.data, 'G28\nG1 X10 ; home\n');
        assert.equal(fetchMock.mock.calls[0].arguments[0], file.download_url);
    });

    it('never fetches a stored link that is not Firebase Storage', async () => {
        const { user, token } = await createUser();
        const file = await createFile(user, 'http://localhost:27017/');
        const fetchMock = mock.method(globalThis, 'fetch', async () => new Response('secret'));

        const res = await post('/file/getFileAsString', token, { _id: file._id });

        assert.equal(res.status, 400);
        assert.equal(fetchMock.mock.callCount(), 0);
    });

    it('answers 404 for a file that does not exist', async () => {
        const { token } = await createUser();

        const res = await post('/file/getFileAsString', token, { _id: '000000000000000000000000' });

        assert.equal(res.status, 404);
    });
});

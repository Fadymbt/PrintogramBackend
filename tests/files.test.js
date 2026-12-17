const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const request = require('supertest');
const app = require('../app');
const db = require('./helpers/db');
const { createUser, auth } = require('./helpers/users');
const File = require('../models/file');
const Status = require('../models/status');
const { GCODE_DIR, gcodeUrl } = require('../config/uploads');

before(db.connect);
afterEach(db.clear);
after(db.close);

const post = (path, token, body) => request(app).post(path).set('Authorization', auth(token)).send(body);
const get = (path, token) => request(app).get(path).set('Authorization', auth(token));
const upload = (token, content, name) =>
    request(app).post('/file/upload').set('Authorization', auth(token)).attach('file', Buffer.from(content), name);

let counter = 0;

// A file owned by the given user, stored on disk like a real upload
const createFile = async (user, content = 'G28\n') => {
    const file_name = `file${++counter}.gcode`;
    await fs.promises.writeFile(path.join(GCODE_DIR, file_name), content);
    return File.create({
        file_name,
        original_name: 'benchy.gcode',
        download_url: gcodeUrl(file_name),
        user_id: String(user._id),
    });
};

describe('POST /file/upload', () => {
    it('stores the file on disk and records it for the logged-in user', async () => {
        const { user, token } = await createUser();

        const res = await upload(token, 'G28\nG1 X10\n', 'Benchy.gcode');

        assert.equal(res.status, 201);
        assert.equal(res.body.original_name, 'Benchy.gcode');
        assert.equal(res.body.user_id, String(user._id));
        assert.match(res.body.file_name, /^[0-9a-f-]{36}\.gcode$/);
        const saved = await fs.promises.readFile(path.join(GCODE_DIR, res.body.file_name), 'utf8');
        assert.equal(saved, 'G28\nG1 X10\n');
    });

    it('serves the uploaded file at its download URL', async () => {
        const { token } = await createUser();
        const { body } = await upload(token, 'G28\n', 'a.gcode');

        const res = await request(app)
            .get(body.download_url)
            .buffer(true)
            .parse((stream, done) => {
                const chunks = [];
                stream.on('data', (chunk) => chunks.push(chunk));
                stream.on('end', () => done(null, Buffer.concat(chunks)));
            });

        assert.equal(res.status, 200);
        assert.equal(res.body.toString(), 'G28\n');
    });

    it('rejects files that are not G-code', async () => {
        const { token } = await createUser();

        const res = await upload(token, '<script>', 'evil.html');

        assert.equal(res.status, 400);
        assert.equal(await File.countDocuments(), 0);
    });

    it('answers 400 when no file is sent', async () => {
        const { token } = await createUser();

        const res = await post('/file/upload', token, {});

        assert.equal(res.status, 400);
    });

    it('requires a login', async () => {
        const res = await request(app).post('/file/upload').attach('file', Buffer.from('G28'), 'a.gcode');

        assert.equal(res.status, 401);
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
    it('lets the owner delete a file, its stored copy and the statuses that used it', async () => {
        const { user, token } = await createUser();
        const file = await createFile(user);
        await Status.create({ content: 'look', user_id: String(user._id), file_id: String(file._id) });

        const res = await post('/file/deleteFile', token, { file: { _id: file._id } });

        assert.equal(res.status, 200);
        assert.equal(await File.countDocuments(), 0);
        assert.equal(await Status.countDocuments(), 0);
        assert.equal(fs.existsSync(path.join(GCODE_DIR, file.file_name)), false);
    });

    it("does not let a user delete someone else's file", async () => {
        const { user: owner } = await createUser();
        const { token: otherToken } = await createUser();
        const file = await createFile(owner);

        const res = await post('/file/deleteFile', otherToken, { file: { _id: file._id } });

        assert.equal(res.status, 404);
        assert.equal(await File.countDocuments(), 1);
        assert.equal(fs.existsSync(path.join(GCODE_DIR, file.file_name)), true);
    });
});

describe('POST /file/getFileAsString', () => {
    it('returns the G-code text of a stored file', async () => {
        const { user, token } = await createUser();
        const file = await createFile(user, "G28\nG1 X10 ; 'home'\n");

        const res = await post('/file/getFileAsString', token, { _id: file._id });

        assert.equal(res.status, 200);
        assert.equal(res.body.data, 'G28\nG1 X10 ; home\n');
    });

    it('never reads outside the upload folder, whatever name is stored', async () => {
        const { user, token } = await createUser();
        const file = await File.create({
            file_name: '../../../etc/passwd',
            original_name: 'x.gcode',
            download_url: '/uploads/gcode/x',
            user_id: String(user._id),
        });

        const res = await post('/file/getFileAsString', token, { _id: file._id });

        assert.equal(res.status, 404);
    });

    it('answers 404 for a file that does not exist', async () => {
        const { token } = await createUser();

        const res = await post('/file/getFileAsString', token, { _id: '000000000000000000000000' });

        assert.equal(res.status, 404);
    });
});

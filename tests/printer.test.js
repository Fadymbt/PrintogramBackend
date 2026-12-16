const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../app');
const db = require('./helpers/db');
const { createUser, auth } = require('./helpers/users');
const Printer = require('../models/printer');
const Print = require('../models/print');

before(db.connect);
afterEach(db.clear);
after(db.close);

const post = (path, token, body) => request(app).post(path).set('Authorization', auth(token)).send(body);
const get = (path, token) => request(app).get(path).set('Authorization', auth(token));

// A printer the given users are allowed to use
const createPrinter = (name, users = []) =>
    Printer.create({ name, access_user_id: users.map((u) => String(u._id)) });

describe('managing printers (admin)', () => {
    it('lets an admin add a printer', async () => {
        const { token } = await createUser({ isAdmin: true });

        const res = await post('/printer/addPrinter', token, { printer_name: 'Prusa MK4' });

        assert.equal(res.status, 200);
        assert.equal(await Printer.countDocuments({ name: 'Prusa MK4' }), 1);
    });

    it('returns 409 for a duplicate printer name', async () => {
        await Printer.init(); // make sure the unique index on name exists
        const { token } = await createUser({ isAdmin: true });
        await createPrinter('Prusa MK4');

        const res = await post('/printer/addPrinter', token, { printer_name: 'Prusa MK4' });

        assert.equal(res.status, 409);
    });

    it('does not let a normal user add a printer', async () => {
        const { token } = await createUser();

        const res = await post('/printer/addPrinter', token, { printer_name: 'Sneaky' });

        assert.equal(res.status, 401);
        assert.equal(await Printer.countDocuments(), 0);
    });

    it('returns a single printer, or 404 if it does not exist', async () => {
        const { token } = await createUser({ isAdmin: true });
        const printer = await createPrinter('Ender 3');

        const found = await get(`/printer/getPrinter/${printer._id}`, token);
        const missing = await get(`/printer/getPrinter/${new mongoose.Types.ObjectId()}`, token);

        assert.equal(found.status, 200);
        assert.equal(found.body.name, 'Ender 3');
        assert.equal(missing.status, 404);
    });
});

describe('printer access', () => {
    it('grants access once, even if granted twice, and can revoke it', async () => {
        const { token: adminToken } = await createUser({ isAdmin: true });
        const { user, token } = await createUser();
        const printer = await createPrinter('Ender 3');
        const body = { printer_id: printer._id, user_id: String(user._id) };

        await post('/printer/addUserToPrinter', adminToken, body);
        await post('/printer/addUserToPrinter', adminToken, body);

        const mine = await get('/printer/getUserPrinters', token);
        assert.deepEqual(mine.body.map((p) => p.name), ['Ender 3']);
        assert.deepEqual((await Printer.findById(printer._id)).access_user_id.length, 1);

        await post('/printer/removeUserFromPrinter', adminToken, body);

        const after = await get('/printer/getUserPrinters', token);
        assert.deepEqual(after.body, []);
    });

    it('lists only the printers a user cannot use', async () => {
        const { token: adminToken } = await createUser({ isAdmin: true });
        const { user } = await createUser();
        const { user: someoneElse } = await createUser();
        await createPrinter('Allowed', [user]);
        await createPrinter('Shared', [user, someoneElse]);
        await createPrinter('Not allowed', [someoneElse]);
        await createPrinter('Nobody');

        const res = await get(`/printer/getOtherUserOtherPrinters/${user._id}`, adminToken);

        assert.equal(res.status, 200);
        assert.deepEqual(res.body.map((p) => p.name).sort(), ['Nobody', 'Not allowed']);
    });

    it('lets a user with access change the printer status', async () => {
        const { user, token } = await createUser();
        const printer = await createPrinter('Ender 3', [user]);

        const res = await post('/printer/changePrinterStatus', token, { printer_id: printer._id, status: 'printing' });

        assert.equal(res.status, 200);
        assert.equal((await Printer.findById(printer._id)).status, 'printing');
    });

    it('does not let a user without access change the printer status', async () => {
        const { token } = await createUser();
        const printer = await createPrinter('Ender 3');

        const res = await post('/printer/changePrinterStatus', token, { printer_id: printer._id, status: 'printing' });

        assert.equal(res.status, 403);
        assert.equal((await Printer.findById(printer._id)).status, 'idle');
    });
});

describe('print queue', () => {
    it('starts the first print on a free printer and queues the next one', async () => {
        const { user, token } = await createUser();
        const printer = await createPrinter('Ender 3', [user]);

        await post('/printer/addPrint', token, { printer_id: printer._id, file_name: 'first.gcode' });
        await post('/printer/addPrint', token, { printer_id: printer._id, file_name: 'second.gcode' });

        const first = await Print.findOne({ file_name: 'first.gcode' });
        const second = await Print.findOne({ file_name: 'second.gcode' });
        assert.equal(first.active, true);
        assert.ok(first.print_start_time);
        assert.equal(second.active, false);
        assert.equal(second.print_start_time, undefined);

        const saved = await Printer.findById(printer._id);
        assert.deepEqual([...saved.printing_queue], [String(first._id), String(second._id)]);
    });

    it('starts a print straight away on a free printer, even if another printer is busy', async () => {
        const { user, token } = await createUser();
        const busy = await createPrinter('Busy', [user]);
        const free = await createPrinter('Free', [user]);

        await post('/printer/addPrint', token, { printer_id: busy._id, file_name: 'busy.gcode' });
        await post('/printer/addPrint', token, { printer_id: free._id, file_name: 'free.gcode' });

        const print = await Print.findOne({ file_name: 'free.gcode' });
        assert.equal(print.active, true);
    });

    it('does not let a user print on a printer they cannot use', async () => {
        const { token } = await createUser();
        const printer = await createPrinter('Locked');

        const res = await post('/printer/addPrint', token, { printer_id: printer._id, file_name: 'x.gcode' });

        assert.equal(res.status, 403);
        assert.equal(await Print.countDocuments(), 0);
    });

    it('ending a print moves it to finished and starts the next one', async () => {
        const { user, token } = await createUser();
        const printer = await createPrinter('Ender 3', [user]);
        await post('/printer/addPrint', token, { printer_id: printer._id, file_name: 'first.gcode' });
        await post('/printer/addPrint', token, { printer_id: printer._id, file_name: 'second.gcode' });
        const first = await Print.findOne({ file_name: 'first.gcode' });

        const res = await post('/printer/endPrint', token, { print_id: first._id });

        assert.equal(res.status, 200);
        const saved = await Printer.findById(printer._id);
        const second = await Print.findOne({ file_name: 'second.gcode' });
        assert.deepEqual([...saved.printing_queue], [String(second._id)]);
        assert.deepEqual([...saved.finished_prints], [String(first._id)]);
        assert.equal((await Print.findById(first._id)).active, false);
        assert.equal(second.active, true);
        assert.equal(second.print_end_time - second.print_start_time, second.duration);
    });

    it('answers 404 when ending a print that does not exist', async () => {
        const { token } = await createUser();

        const res = await post('/printer/endPrint', token, { print_id: new mongoose.Types.ObjectId() });

        assert.equal(res.status, 404);
    });

    it('lists the prints of a printer without creating new ones', async () => {
        const { user, token } = await createUser();
        const printer = await createPrinter('Ender 3', [user]);
        await post('/printer/addPrint', token, { printer_id: printer._id, file_name: 'a.gcode' });

        const res = await get(`/printer/getPrints/${printer._id}`, token);

        assert.equal(res.status, 200);
        assert.deepEqual(res.body.map((p) => p.file_name), ['a.gcode']);
        assert.equal(await Print.countDocuments(), 1);
    });

    it('lists only your own prints', async () => {
        const { user, token } = await createUser();
        const { user: other, token: otherToken } = await createUser();
        const printer = await createPrinter('Ender 3', [user, other]);
        await post('/printer/addPrint', token, { printer_id: printer._id, file_name: 'mine.gcode' });
        await post('/printer/addPrint', otherToken, { printer_id: printer._id, file_name: 'theirs.gcode' });

        const res = await get('/printer/getUserPrints', token);

        assert.deepEqual(res.body.map((p) => p.file_name), ['mine.gcode']);
    });
});

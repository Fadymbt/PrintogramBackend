const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('./helpers/db');
const Printer = require('../models/printer');
const { ensureDefaultPrinters, DEFAULT_PRINTER_COUNT } = require('../config/default_printers');

before(db.connect);
afterEach(db.clear);
after(db.close);

describe('default printers', () => {
    it('creates the default printers on an empty database', async () => {
        await ensureDefaultPrinters();

        const names = (await Printer.find().sort({ name: 1 })).map((p) => p.name);
        assert.equal(names.length, DEFAULT_PRINTER_COUNT);
        assert.equal(names[0], 'Printer 1');
    });

    it('does nothing when printers already exist', async () => {
        await Printer.create({ name: 'My printer' });

        assert.equal(await ensureDefaultPrinters(), 0);
        assert.equal(await Printer.countDocuments(), 1);
    });

    it('never creates duplicates when run twice', async () => {
        await ensureDefaultPrinters();
        await ensureDefaultPrinters();

        assert.equal(await Printer.countDocuments(), DEFAULT_PRINTER_COUNT);
    });
});

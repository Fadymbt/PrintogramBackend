const Printer = require('../models/printer');

const DEFAULT_PRINTER_COUNT = 5;

// Gives a fresh database some printers to test with.
// Runs only when there are no printers at all, so printers you delete stay deleted.
async function ensureDefaultPrinters() {
    if (await Printer.countDocuments() > 0) return 0;

    const names = Array.from({ length: DEFAULT_PRINTER_COUNT }, (_, i) => `Printer ${i + 1}`);
    // Upsert by name, so two servers starting at the same time can't create duplicates
    const result = await Printer.bulkWrite(names.map((name) => ({
        updateOne: { filter: { name }, update: { $setOnInsert: { name } }, upsert: true },
    })));
    console.log(`Created ${result.upsertedCount} default printers`);
    return result.upsertedCount;
}

module.exports = { ensureDefaultPrinters, DEFAULT_PRINTER_COUNT };

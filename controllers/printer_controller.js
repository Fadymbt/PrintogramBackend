const Printer = require("../models/printer");
const Status = require("../models/status");
const Print = require("../models/print");

let printerController = {};

// True when the user is an admin or has been given access to the printer
const canUse = (printer, user) => user.is_admin || printer.access_user_id.includes(String(user._id));

// Admin can use this to add printer if they get a new printer
printerController.addPrinter = async (req, res, next) => {
    try {
        await Printer.create({name: req.body.printer_name});
        res.send("Printer Added Successfully");
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).send({message: "A printer with this name already exists"});
        }
        next(error);
    }
};
// Deletes a printer from the database
printerController.deletePrinter = async (req, res, next) => {
    try {
        let printer_id = req.body.printer_id;
        await Printer.deleteOne({_id: printer_id});
        res.send("Printer Deleted Successfully");
    } catch (error) {
        next(error)
    }
}

// Returns all available printers
printerController.getPrinters = async (req, res, next) => {
    try {
        let allPrinters = await Printer.find({});

        res.send(allPrinters)
    } catch (error) {
        next(error)
    }
}

// Returns a specific printer using the printer id
printerController.getPrinter = async (req, res, next) => {
    try {
        const printer = await Printer.findById(req.params.printer_id);
        if (!printer) {
            return res.status(404).send({message: "Printer not found"});
        }
        res.send(printer);
    } catch (error) {
        next(error);
    }
};
// Returns all the printers of the logged in user using the user id from the header
printerController.getUserPrinters = async  (req, res, next) => {
    try {
        let user_id = req.user._id;
        let user_printers = await Printer.find({access_user_id: {$in: [user_id]}});
        res.send(user_printers)
    } catch (error) {
        next(error);
    }
}

// Returns the printers of a specific user chosen by the admin using the user id
printerController.getOtherUserPrinters = async (req, res, next) => {
    try {
        const { user_id } = req.params;
        let user_printers = await Printer.find({access_user_id: {$in: [user_id]}})
        res.send(user_printers);
    } catch (error) {
        next(error);
    }
}

// Returns the printers that a certain user cannot access for the admin view
printerController.getOtherUserOtherPrinters = async (req, res, next) => {
    try {
        const { user_id } = req.params;
        // $ne on an array field matches printers where no entry equals user_id
        const otherPrinters = await Printer.find({access_user_id: {$ne: user_id}});
        res.send(otherPrinters);
    } catch (error) {
        next(error);
    }
};
// Gives user access to a printer which is also defined by the admin
printerController.addUserToPrinter = async (req, res, next) => {
    try {
        let user_id = req.body.user_id;
        let printer_id = req.body.printer_id;

        await Printer.updateOne({_id: printer_id}, {$addToSet: {access_user_id: user_id}});

        res.send("User Access Updated Successfully");
    } catch (error) {
        next(error)
    }
}

// Removes user access from printer
printerController.removeUserFromPrinter = async (req, res, next) => {
    try {
        let user_id = req.body.user_id;
        let printer_id = req.body.printer_id;

        await Printer.updateOne({_id: printer_id}, {$pull: {access_user_id: user_id}});

        res.send("User Access Updated Successfully");
    } catch (error) {
        next(error);
    }
}

// Changes printer status based if it's being used or not for simulation purposes
printerController.changePrinterStatus = async (req, res, next) => {
    try {
        const {printer_id, status} = req.body;
        const printer = await Printer.findById(printer_id);
        if (!printer) {
            return res.status(404).send({message: "Printer not found"});
        }
        if (!canUse(printer, req.user)) {
            return res.status(403).send({message: "You do not have access to this printer"});
        }

        await Printer.updateOne({_id: printer_id}, {$set: {status}});
        res.send("Printer Status Changed Successfully");
    } catch (error) {
        next(error);
    }
};
// Adds print to the printer and starts simulating a print with a random duration between 2 and 10 hours
printerController.addPrint = async (req, res, next) => {
    try {
        const {printer_id, file_name} = req.body;
        const printer = await Printer.findById(printer_id);
        if (!printer) {
            return res.status(404).send({message: "Printer not found"});
        }
        if (!canUse(printer, req.user)) {
            return res.status(403).send({message: "You do not have access to this printer"});
        }

        // Simulated print time: a random duration between 2 and 10 hours, in milliseconds
        const duration = Math.floor(Math.random() * (36000000 - 7200000 + 1)) + 7200000;
        // The print starts straight away only if this printer has nothing queued
        const startsNow = printer.printing_queue.length === 0;
        const now = Date.now();

        const print = await Print.create({
            user_id: req.user._id,
            file_name,
            printer_id,
            duration,
            ...(startsNow && {active: true, print_start_time: now, print_end_time: now + duration})
        });
        await Printer.updateOne({_id: printer_id}, {$push: {printing_queue: String(print._id)}});

        res.send("Print Added Successfully");
    } catch (error) {
        next(error);
    }
};
// Ends print simulation by adding print to the finished_prints queue in the database
printerController.endPrint = async (req, res, next) => {
    try {
        const print = await Print.findById(req.body.print_id);
        if (!print) {
            return res.status(404).send({message: "Print not found"});
        }
        if (print.user_id !== String(req.user._id) && !req.user.is_admin) {
            return res.status(403).send({message: "You can only end your own prints"});
        }

        await Print.updateOne({_id: print._id}, {$set: {active: false}});
        const printer = await Printer.findByIdAndUpdate(
            print.printer_id,
            {$pull: {printing_queue: String(print._id)}, $addToSet: {finished_prints: String(print._id)}},
            {returnDocument: 'after'}
        );

        // Start the next print in this printer's queue, if there is one
        const nextId = printer?.printing_queue[0];
        if (nextId) {
            const nextPrint = await Print.findById(nextId);
            const now = Date.now();
            await Print.updateOne(
                {_id: nextId},
                {$set: {active: true, print_start_time: now, print_end_time: now + nextPrint.duration}}
            );
        }

        res.send("Print ended successfully");
    } catch (error) {
        next(error);
    }
};
// returns all the prints in all printer queues
printerController.getAllPrints = async (req, res, next) => {
    try {
        let all_prints = await Print.find({});
        res.send(all_prints);
    } catch (error) {
        next(error);
    }
}

// Returns all prints for a specific printer
printerController.getPrinterPrints = async (req, res, next) => {
    try {
        const { printer_id } = req.params;
        let printerPrints = await Print.find({printer_id: printer_id});
        res.send(printerPrints);
    } catch (error) {
        next(error);
    }
}

// Returns all prints of a specific user (logged in user)
printerController.getUserPrints = async (req, res, next) => {
    try {
        let user_id = req.user._id;
        let userPrints = await Print.find({user_id: user_id});
        res.send(userPrints);
    } catch (error) {
        next(error);
    }
}
module.exports = printerController;
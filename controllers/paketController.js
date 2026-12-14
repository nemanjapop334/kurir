const Paket = require('../models/paket');
const mongoose = require('mongoose');
const { normalize, kreirajPaket } = require('../services/paketService');
const { getPdfClientViewData } = require('../lib/pdfClient');

const paket_index = async (req, res) => {
    try {
        const info = req.flash('info')[0] || null;
        const klijent = req.user.username;

        const paket = await Paket.find({ klijent: klijent }).sort({ createdAt: -1 });
        res.render('unospaketa', {
            pakets: paket,
            title: 'Moje pošiljke',
            userRole: req.user.role,
            info,
            klijent,
            ...getPdfClientViewData(req.user),
        });
    } catch (err) {
        req.log.error('parcel_operation_failed', { errorName: err.name, errorCode: err.code || null });
        res.status(500).send("Internal Server Error");
    };
};
const paket_admin = async (req, res) => {
    try {
        const paket = await Paket.find();
        res.render('adminlista', { pakets: paket, title: 'Lista pošiljaka', userRole: req.user.role, info: req.flash('info')[0] || null });
    } catch (err) {
        req.log.error('parcel_operation_failed', { errorName: err.name, errorCode: err.code || null });
        res.status(500).send("Internal Server Error");
    }
};


const paket_create_post = async (req, res) => {
    try {
        const paket = await kreirajPaket(req.user, normalize(req.body));
        req.auditEvent = 'parcel_created';
        req.auditAction = 'parcel_create';
        req.auditActionResult = 'success';
        req.auditSource = 'manual';
        req.auditParcelCount = 1;
        req.auditParcelIds = [String(paket._id)];
        res.redirect(303, '/paket');
    } catch (err) {
        if (err.status || err.name === 'ValidationError') {
            req.flash('info', err.message);
            return res.redirect(303, '/paket');
        }
        req.log.error('parcel_operation_failed', { errorName: err.name, errorCode: err.code || null });
        res.status(500).send("Internal Server Error");
    }
};

const paket_delete = async (req, res) => {
    try {
        const id = req.params.id;
        if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: 'Neispravan ID pošiljke.' });
        const filter = { _id: id };
        if (req.user.role !== 'admin') {
            if (req.user.role !== 'klijent') return res.status(403).json({ message: 'Nemate pristup brisanju pošiljke.' });
            filter.$or = [{ klijentId: req.user._id }, { klijentId: { $exists: false }, klijent: req.user.username }];
        }
        const paket = await Paket.findOneAndDelete(filter);
        if (!paket) return res.status(404).json({ message: 'Pošiljka nije pronađena ili nemate pristup.' });
        req.auditEvent = 'parcel_deleted';
        req.auditAction = 'parcel_delete';
        req.auditActionResult = 'success';
        req.auditSource = 'manual';
        req.auditParcelId = String(paket._id);
        res.json({ redirect: req.user.role === 'admin' ? '/paket/admin' : '/paket' });
    } catch (err) {
        req.log.error('parcel_operation_failed', { errorName: err.name, errorCode: err.code || null });
        res.status(500).send("Internal Server Error");
    }
};

module.exports = {
    paket_index,
    paket_create_post,
    paket_delete,
    paket_admin,
};

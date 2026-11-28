const Paket = require('../models/paket');
const { normalize, kreirajPaket } = require('../services/paketService');
const parcelEditToken = require('../lib/parcelEditToken');
const { getPdfClientViewData } = require('../lib/pdfClient');

const paket_index = async (req, res) => {
    try {
        const info = req.flash('info')[0] || null;
        if (!req.session.excelCsrfToken) req.session.excelCsrfToken = require('crypto').randomBytes(32).toString('hex');
        const klijent = req.user.username;

        const paket = await Paket.find({ klijent: klijent }).sort({ createdAt: -1 });
        res.render('unospaketa', {
            pakets: paket,
            parcelEditToken: parcelEditToken(req),
            title: `${klijent} UNOS PAKETA`,
            userRole: req.user.role,
            info,
            klijent,
            excelCsrfToken: req.session.excelCsrfToken,
            ...getPdfClientViewData(req.user),
        });
    } catch (err) {
        console.error(err);
        res.status(500).send("Internal Server Error");
    };
};
const paket_admin = async (req, res) => {
    try {
        const paket = await Paket.find();
        res.render('adminlista', { pakets: paket, parcelEditToken: parcelEditToken(req), title: 'Lista pošiljaka', userRole: req.user.role, info: req.flash('info')[0] || null });
    } catch (err) {
        console.error(err);
        res.status(500).send("Internal Server Error");
    }
};


const paket_create_post = async (req, res) => {
    try {
        await kreirajPaket(req.user, normalize(req.body));
        res.redirect(303, '/paket');
    } catch (err) {
        if (err.status || err.name === 'ValidationError') {
            req.flash('info', err.message);
            return res.redirect(303, '/paket');
        }
        console.error(err);
        res.status(500).send("Internal Server Error");
    }
};

const paket_delete = async (req, res) => {
    try {
        const id = req.params.id;
        const paket = await Paket.findByIdAndDelete(id);
        res.json({ redirect: '/paket/admin' });
    } catch (err) {
        console.error(err);
        res.status(500).send("Internal Server Error");
    }
};

const paket_delete_all = async (req, res) => {
    try {
        const paket = await Paket.deleteMany({});
        console.log(`Deleted ${paket.deletedCount} documents from the "pakets" collection.`);
        res.redirect('/paket/admin');
    } catch (err) {
        console.error('Error deleting data from the "pakets" collection:', error);
        res.status(500).send('An error occurred while deleting data from the "pakets" collection.');
    }
}
module.exports = {
    paket_index,
    paket_create_post,
    paket_delete,
    paket_admin,
    paket_delete_all,
};
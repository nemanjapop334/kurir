const mongoose = require('mongoose');
const Paket = require('../models/paket');
const User = require('../models/user');
const { normalize } = require('../services/paketService');
module.exports = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Neispravan ID pošiljke.' });
        const data = normalize(req.body);
        const version = req.body.version;
        if (typeof version !== 'string' || !Number.isFinite(Date.parse(version))) return res.status(400).json({ message: 'Osvežite stranicu pre izmene pošiljke.' });
        const filter = { _id: req.params.id };
        if (req.user.role !== 'admin') {
            if (req.user.role !== 'klijent') return res.status(403).json({ message: 'Nemate pristup izmeni pošiljke.' });
            filter.$or = [{ klijentId: req.user._id }, { klijentId: { $exists: false }, klijent: req.user.username }];
        }
        const paket = await Paket.findOne(filter);
        if (!paket) return res.status(404).json({ message: 'Pošiljka nije pronađena ili nemate pristup.' });
        let ptt = paket.ptt;
        if (data.grad !== paket.grad) {
            const owner = req.user.role === 'admin'
                ? await (paket.klijentId ? User.findById(paket.klijentId) : User.findOne({ username: paket.klijent }))
                : req.user;
            ptt = owner && owner[`ptt${data.grad}`];
            if (typeof ptt !== 'number' || !Number.isFinite(ptt) || ptt < 0) return res.status(422).json({ message: 'Klijentu nije podešena poštarina za izabrani grad.' });
        }
        const result = await Paket.findOneAndUpdate(
            { ...filter, updatedAt: new Date(version) },
            { $set: { grad: data.grad, cena: data.cena, adresa: data.adresa, telefon: data.telefon, napomena: data.napomena, ptt } },
            { new: true, runValidators: true }
        );
        if (!result) return res.status(409).json({ message: 'Pošiljka je u međuvremenu izmenjena ili obrisana. Osvežite stranicu.' });
        req.auditEvent = 'parcel_updated';
        req.auditAction = 'parcel_update';
        req.auditActionResult = 'success';
        req.auditSource = 'manual';
        req.auditParcelId = String(result._id);
        return res.json({ message: 'Izmene su sačuvane.' });
    } catch (error) {
        const status = error.status || (error.name === 'ValidationError' ? 400 : 500);
        if (status >= 500) req.log.error('parcel_edit_failed', { errorName: error.name, errorCode: error.code || null });
        return res.status(status).json({ message: status >= 500 ? 'Izmene nisu sačuvane. Pokušajte ponovo.' : error.message });
    }
};

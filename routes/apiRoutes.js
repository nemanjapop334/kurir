const router = require('express').Router();
const mongoose = require('mongoose');
const auth = require('../middleware/apiAuth');
const limit = require('../middleware/apiRateLimit');
const time = require('../middleware/timeRestrictedAccessMiddleware').timeRestrictedAccsess;
const { normalize, kreirajPaket } = require('../services/paketService');
const { hashKey } = require('../lib/apiKey');
const ApiUnos = require('../models/apiUnos');
const Paket = require('../models/paket');
router.use((req, res, next) => { req.isApi = true; res.set('Cache-Control', 'no-store'); next(); });
router.post('/paketi', auth, limit, time, async (req, res, next) => {
    try {
        if (!req.is('application/json')) return res.status(415).json({ error: 'UNSUPPORTED_MEDIA_TYPE', message: 'Koristite Content-Type: application/json.' });
        const data = normalize(req.body, true);
        const payloadHash = hashKey(JSON.stringify(data));
        const filter = { klijent: req.user._id, externalId: data.externalId };
        let receipt;
        let reserved = false;
        try {
            receipt = await ApiUnos.create({ ...filter, payloadHash, paketId: new mongoose.Types.ObjectId() });
            reserved = true;
        } catch (err) {
            if (err.code !== 11000) throw err;
            receipt = await ApiUnos.findOne(filter);
        }
        if (!reserved) {
            if (receipt.payloadHash !== payloadHash) return res.status(409).json({ error: 'EXTERNAL_ID_CONFLICT', message: 'externalId je već iskorišćen za drugačije podatke.' });
            if (receipt.completed) return res.status(200).json(receipt.odgovor);
            // Recover a successful insert whose response was interrupted.
            const existing = await Paket.findById(receipt.paketId);
            if (existing) {
                const odgovor = { id: String(existing._id), externalId: data.externalId, status: 'kreiran', ptt: existing.ptt };
                await ApiUnos.updateOne({ _id: receipt._id }, { $set: { completed: true, odgovor } });
                return res.status(200).json(odgovor);
            }
            return res.status(409).json({ error: 'REQUEST_PENDING', message: 'Zahtev je u obradi ili zahteva proveru administratora. Ponovite kasnije sa istim externalId.' });
        }
        let paket;
        try { paket = await kreirajPaket(req.user, data, { api: true, id: receipt.paketId }); }
        catch (err) {
            // Only release reservations for deterministic validation failures.
            if (err.status || err.name === 'ValidationError') await ApiUnos.deleteOne({ _id: receipt._id });
            throw err;
        }
        const odgovor = { id: String(paket._id), externalId: data.externalId, status: 'kreiran', ptt: paket.ptt };
        await ApiUnos.updateOne({ _id: receipt._id }, { $set: { completed: true, odgovor } });
        req.auditEvent = 'parcel_created';
        req.auditAction = 'parcel_create';
        req.auditActionResult = 'success';
        req.auditSource = 'api';
        req.auditParcelCount = 1;
        req.auditParcelIds = [String(paket._id)];
        return res.status(201).json(odgovor);
    } catch (err) { next(err); }
});
router.use((req, res) => {
    res.locals.logEvent = 'api_route_not_found';
    res.status(404).json({ error: 'NOT_FOUND', message: 'API ruta ne postoji.' });
});
router.use((err, req, res, next) => {
    const status = err.status || (err.name === 'ValidationError' ? 400 : 500);
    if (status >= 500) req.log.error('api_request_failed', { errorName: err.name, errorCode: err.code || null });
    res.status(status).json({ error: err.code && typeof err.code === 'string' ? err.code : 'REQUEST_FAILED', message: status >= 500 ? 'Interna greška servera.' : err.message });
});
module.exports = router;

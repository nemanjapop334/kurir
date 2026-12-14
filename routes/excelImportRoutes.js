const express = require('express');
const mongoose = require('mongoose');
const isAuth = require('../middleware/authMiddleware').isAuth;
const time = require('../middleware/timeRestrictedAccessMiddleware').timeRestrictedAccsess;
const { parseExcel, createTemplate } = require('../services/excelImportService');
const { paketPodaci } = require('../services/paketService');
const Import = require('../models/excelImport');
const Paket = require('../models/paket');
const connection = require('../lib/dbconnection');
const router = express.Router();
router.use(isAuth, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.user.role !== 'klijent') return res.status(403).json({ message: 'Uvoz je dostupan klijentima.' });
    next();
});
router.get('/sablon', async (req, res, next) => {
    try {
        const buffer = await createTemplate();
        res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.set('Content-Disposition', 'attachment; filename="Sablon-paketi.xlsx"');
        res.send(Buffer.from(buffer));
    } catch (error) { next(error); }
});
router.use((req, res, next) => {
    // Use JSON errors from the same time restriction as the API and manual form.
    req.isApi = true;
    next();
}, time);
router.post('/pregled', express.raw({ type: 'application/octet-stream', limit: '1mb' }), async (req, res, next) => {
    try {
        if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ message: 'Izaberite .xlsx ili .xls fajl.' });
        const parsed = await parseExcel(req.body, req.user);
        if (parsed.errors.length) return res.status(400).json({ message: 'Ispravite navedene redove i ponovo pošaljite fajl. Nijedan paket nije unet.', errors: parsed.errors });
        const batch = await Import.create({ klijent: req.user._id, rows: parsed.rows, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) });
        res.json({ importId: String(batch._id), ...parsed });
    } catch (error) { next(error); }
});
router.post('/:id/potvrdi', async (req, res, next) => {
    let session;
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Neispravan uvoz.' });
        session = await connection.startSession();
        let count;
        let parcelIds = [];
        await session.withTransaction(async () => {
            const batch = await Import.findOne({ _id: req.params.id, klijent: req.user._id, expiresAt: { $gt: new Date() } }).session(session);
            if (!batch) throw Object.assign(new Error('Pregled je istekao. Ponovo izaberite fajl.'), { status: 404 });
            if (batch.completed) { count = batch.count; return; }
            const documents = batch.rows.map(row => paketPodaci(req.user, row, { izvor: 'excel' }));
            const inserted = await Paket.insertMany(documents, { session });
            count = documents.length;
            parcelIds = inserted.map(paket => String(paket._id));
            await Import.updateOne({ _id: batch._id }, { $set: { completed: true, count, rows: [] } }, { session });
        });
        if (parcelIds.length) {
            req.auditEvent = 'parcels_imported_excel';
            req.auditAction = 'parcel_import';
            req.auditActionResult = 'success';
            req.auditSource = 'excel';
            req.auditParcelCount = parcelIds.length;
            req.auditParcelIds = parcelIds;
            req.auditImportId = req.params.id;
        }
        res.json({ count, message: `Uspešno je uneto ${count} paketa.` });
    } catch (error) { next(error); }
    finally { if (session) await session.endSession(); }
});
router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.status || 500;
    if (status >= 500) req.log.error('excel_import_failed', { errorName: error.name, errorCode: error.code || null });
    res.status(status).json({ message: error.type === 'entity.too.large' ? 'Fajl je prevelik. Maksimum je 1 MB.' : status >= 500 ? 'Uvoz nije završen. Pokušajte ponovo sa istim pregledom ili kontaktirajte administratora.' : error.message });
});
module.exports = router;

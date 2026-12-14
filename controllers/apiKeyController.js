const crypto = require('crypto');
const mongoose = require('mongoose');
const ApiKljuc = require('../models/apiKljuc');
const User = require('../models/user');
const { generateKey, hashKey } = require('../lib/apiKey');
const generationNonce = (req, res, next) => {
    const actual = typeof req.body.generationNonce === 'string' ? req.body.generationNonce : '';
    const expected = req.session.apiKeyNonce;
    if (!expected || Buffer.byteLength(actual) !== Buffer.byteLength(expected) || !crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected))) return res.status(403).send('Neispravan zahtev. Osvežite stranicu.');
    next();
};
const generate = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).send('Neispravan ID.');
        const user = await User.findById(req.params.id);
        if (!user || user.role !== 'klijent') return res.status(404).send('Klijent nije pronađen.');
        const key = generateKey();
        await ApiKljuc.create({ klijent: user._id, keyHash: hashKey(key), keyPrefix: key.slice(0, 14) });
        // Invalidate the submitted generation nonce so refreshing cannot generate another key.
        req.session.apiKeyNonce = crypto.randomBytes(32).toString('hex');
        // No flash/session storage of the plaintext key.
        await require('./userController').renderRegisterPage(res, req, { generatedApiKey: key, generatedFor: user.username });
    } catch (err) {
        req.log.error('api_key_generation_failed', { errorName: err.name, errorCode: err.code || null });
        res.status(500).send('Generisanje ključa nije uspelo.');
    }
};
const revoke = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(req.params.keyId)) return res.status(400).send('Neispravan ID.');
        await ApiKljuc.updateOne({ _id: req.params.keyId, klijent: req.params.id, revokedAt: null }, { $set: { revokedAt: new Date() } });
        res.redirect(303, '/user/register');
    } catch (err) { res.status(500).send('Opoziv ključa nije uspeo.'); }
};
module.exports = { generationNonce, generate, revoke };

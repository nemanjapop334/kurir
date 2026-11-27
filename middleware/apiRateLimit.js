// Atomic MongoDB counter shared by all Node workers. Windows expire via TTL.
const mongoose = require('mongoose');
const connection = require('../lib/dbconnection');
const schema = new mongoose.Schema({ _id: String, count: Number, expiresAt: Date });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const Counter = connection.model('ApiRateCounter', schema);
module.exports = async (req, res, next) => {
    const now = Date.now();
    const window = Math.floor(now / 60000);
    try {
        const filter = { _id: `${req.user._id}:${window}` };
        const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((window + 2) * 60000) } };
        let counter;
        try { counter = await Counter.findOneAndUpdate(filter, update, { upsert: true, new: true }); }
        catch (err) {
            if (err.code !== 11000) throw err;
            counter = await Counter.findOneAndUpdate(filter, { $inc: { count: 1 } }, { new: true });
        }
        res.set('X-RateLimit-Limit', '60');
        res.set('X-RateLimit-Remaining', String(Math.max(0, 60 - counter.count)));
        if (counter.count > 60) {
            res.set('Retry-After', String(Math.ceil(((window + 1) * 60000 - now) / 1000)));
            return res.status(429).json({ error: 'RATE_LIMITED', message: 'Dozvoljeno je 60 zahteva u minuti po klijentu.' });
        }
        next();
    } catch (err) { next(err); }
};

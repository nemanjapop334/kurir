const crypto = require('crypto');
const Counter = require('../models/loginAttempt');
const WINDOW_MS = 15 * 60 * 1000;
// Reserve before checking the password so concurrent requests cannot bypass limits.
async function reserve(id, limit, expiresAt) {
    const filter = { _id: id, count: { $lt: limit } };
    const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt } };
    try { return await Counter.findOneAndUpdate(filter, update, { upsert: true, new: true }); }
    catch (error) {
        if (error.code !== 11000) throw error;
        return Counter.findOneAndUpdate(filter, { $inc: { count: 1 } }, { new: true });
    }
}
async function release(ids) {
    if (!ids.length) return;
    await Counter.updateMany({ _id: { $in: ids }, count: { $gt: 0 } }, { $inc: { count: -1 } });
}
async function acquire(username, ip, now = Date.now()) {
    const bucket = Math.floor(now / WINDOW_MS);
    const end = (bucket + 1) * WINDOW_MS;
    const digest = value => crypto.createHash('sha256').update(value).digest('hex');
    const entries = [
        { id: `ip:${digest(ip)}:${bucket}`, limit: 30 },
        { id: `account:${digest(username.trim().toLowerCase())}:${bucket}`, limit: 5 },
    ];
    const reserved = [];
    try {
        for (const entry of entries) {
            if (!await reserve(entry.id, entry.limit, new Date(end + WINDOW_MS))) {
                await release(reserved);
                return { allowed: false, retryAfter: Math.max(1, Math.ceil((end - now) / 1000)) };
            }
            reserved.push(entry.id);
        }
    } catch (error) { await release(reserved); throw error; }
    return { allowed: true, release: () => release(reserved) };
}
module.exports = { acquire, WINDOW_MS };

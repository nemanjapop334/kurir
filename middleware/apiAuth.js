const ApiKljuc = require('../models/apiKljuc');
const User = require('../models/user');
const { hashKey } = require('../lib/apiKey');
module.exports = async (req, res, next) => {
    const match = /^Bearer (kurir_[a-f0-9]{64})$/i.exec(req.get('authorization') || '');
    if (!match) return res.status(401).json({ error: 'INVALID_API_KEY', message: 'Potreban je važeći Bearer API ključ.' });
    try {
        const key = await ApiKljuc.findOne({ keyHash: hashKey(match[1]), revokedAt: null });
        const user = key && await User.findById(key.klijent);
        if (!user || user.role !== 'klijent') return res.status(401).json({ error: 'INVALID_API_KEY', message: 'API ključ nije važeći.' });
        req.user = user;
        req.apiKey = key;
        // Limit metadata writes to once per minute per key.
        await ApiKljuc.updateOne({ _id: key._id, $or: [{ lastUsedAt: { $lt: new Date(Date.now() - 60000) } }, { lastUsedAt: null }] }, { $set: { lastUsedAt: new Date() } });
        next();
    } catch (err) { next(err); }
};

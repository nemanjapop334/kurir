const crypto = require('crypto');
module.exports = (req, res, next) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: 'Sesija je istekla. Prijavite se ponovo.' });
    const actual = Buffer.from(req.get('X-CSRF-Token') || '');
    const expected = Buffer.from(req.session.parcelEditToken || '');
    if (!expected.length || actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return res.status(403).json({ message: 'Neispravan zahtev. Osvežite stranicu.' });
    req.isApi = true; // Return a JSON error from the shared time restriction.
    next();
};

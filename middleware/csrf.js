const crypto = require('crypto');
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
function attach(req, res, next) {
    if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
    res.locals.csrfToken = req.session.csrfToken;
    // Forms and their session-bound tokens must not be cached.
    res.set('Cache-Control', 'no-store');
    next();
}
function protect(req, res, next) {
    if (SAFE_METHODS.has(req.method)) return next();
    const supplied = req.get('X-CSRF-Token') || (req.body && req.body.csrfToken);
    const stored = req.session && req.session.csrfToken;
    if (typeof supplied === 'string' && typeof stored === 'string') {
        const actual = Buffer.from(supplied), expected = Buffer.from(stored);
        if (expected.length && actual.length === expected.length && crypto.timingSafeEqual(actual, expected)) return next();
    }
    const message = 'Bezbednosna provera nije uspela. Osvežite stranicu i pokušajte ponovo.';
    if (req.get('X-CSRF-Token') || req.is('application/json') || req.is('application/octet-stream')) {
        return res.status(403).json({ error: 'INVALID_CSRF_TOKEN', message });
    }
    return res.status(403).render('csrfError', { title: 'Osvežite stranicu', message });
}
module.exports = { attach, protect };

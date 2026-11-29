const { protect } = require('./csrf');
module.exports = (req, res, next) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: 'Sesija je istekla. Prijavite se ponovo.' });
    req.isApi = true; // Return a JSON error from the shared time restriction.
    protect(req, res, next);
};

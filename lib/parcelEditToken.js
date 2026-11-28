const crypto = require('crypto');
module.exports = function parcelEditToken(req) {
    if (!req.session.parcelEditToken) req.session.parcelEditToken = crypto.randomBytes(32).toString('hex');
    return req.session.parcelEditToken;
};

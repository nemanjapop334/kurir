const crypto = require('crypto');
const hashKey = key => crypto.createHash('sha256').update(key).digest('hex');
const generateKey = () => 'kurir_' + crypto.randomBytes(32).toString('hex');
module.exports = { hashKey, generateKey };

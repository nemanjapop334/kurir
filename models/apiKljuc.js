const mongoose = require('mongoose');
const connection = require('../lib/dbconnection');
const schema = new mongoose.Schema({
    klijent: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    naziv: { type: String, default: 'Integracija' },
    keyHash: { type: String, required: true, unique: true, select: false },
    keyPrefix: { type: String, required: true },
    revokedAt: { type: Date, default: null },
    lastUsedAt: Date,
}, { timestamps: true });
module.exports = connection.model('ApiKljuc', schema);

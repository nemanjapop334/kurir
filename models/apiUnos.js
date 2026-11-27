const mongoose = require('mongoose');
const connection = require('../lib/dbconnection');
// Separate from daily-deleted packages: keep idempotency across cleanup and key rotation.
const schema = new mongoose.Schema({
    klijent: { type: mongoose.Schema.Types.ObjectId, required: true },
    externalId: { type: String, required: true },
    payloadHash: { type: String, required: true },
    paketId: { type: mongoose.Schema.Types.ObjectId, required: true },
    odgovor: mongoose.Schema.Types.Mixed,
    completed: { type: Boolean, default: false },
}, { timestamps: true });
schema.index({ klijent: 1, externalId: 1 }, { unique: true });
// Expire receipts 14 days after creation; retries do not extend retention.
schema.index({ createdAt: 1 }, { expireAfterSeconds: 14 * 24 * 60 * 60 });
module.exports = connection.model('ApiUnos', schema);

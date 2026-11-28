const mongoose = require('mongoose');
const connection = require('../lib/dbconnection');
const schema = new mongoose.Schema({
    klijent: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    rows: { type: [mongoose.Schema.Types.Mixed], required: true },
    completed: { type: Boolean, default: false },
    count: Number,
    expiresAt: { type: Date, required: true },
}, { timestamps: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
module.exports = connection.model('ExcelImport', schema);

const mongoose = require('mongoose');
const Schema = mongoose.Schema;
const connection = require('../lib/dbconnection');
const currentDate = require('../lib/currentDate');


const paketSchema = new Schema({
    klijentId: { type: Schema.Types.ObjectId, index: true },
    externalId: { type: String, trim: true },
    izvor: { type: String, enum: ['forma', 'api', 'excel'], default: 'forma' },
    klijent: {
        type: String,
        index: true,
        required: true
    },
    grad: String,
    cena: {
        type: Number,
        required: true
    },
    ptt: Number,
    adresa: {
        type: String,
        required: true
    },
    telefon: {
        type: String,
        required: true
    },
    datum: {
        type: Date,
        index: true,
        default: currentDate,
    },
    napomena: String,
}, { timestamps: true });


paketSchema.index({ klijentId: 1, externalId: 1 }, { unique: true, partialFilterExpression: { externalId: { $type: 'string' }, klijentId: { $type: 'objectId' } } });

const Paket = connection.model('Paket', paketSchema);
module.exports = Paket;
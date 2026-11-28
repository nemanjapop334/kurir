const Paket = require('../models/paket');
function validationError(message) {
    return Object.assign(new Error(message), { status: 400, code: 'INVALID_INPUT' });
}
function normalize(body, api = false) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw validationError('Očekivan je objekat sa podacima paketa.');
    const text = (field, max, required = true) => {
        const value = body[field];
        if (value === undefined && !required) return '';
        if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) {
            throw validationError(`Neispravno polje: ${field}.`);
        }
        return value.trim();
    };
    const grad = text('grad', 2);
    if (!['BG', 'NS'].includes(grad)) throw validationError('Grad mora biti BG ili NS.');
    const raw = body.cena;
    if ((typeof raw !== 'number' && typeof raw !== 'string') || String(raw).trim() === '' || !Number.isFinite(Number(raw))) {
        throw validationError('Cena mora biti broj.');
    }
    if (api && Number(raw) < 0) {
        throw validationError('Cena mora biti pozitivan broj.');
    }
    const data = { grad, adresa: text('adresa', 500), telefon: text('telefon', 50), cena: Number(raw), napomena: text('napomena', 2000, false) };
    if (api) data.externalId = text('externalId', 200);
    return data;
}
function paketPodaci(user, data, options = {}) {
    const ptt = user[`ptt${data.grad}`];
    if (typeof ptt !== 'number' || !Number.isFinite(ptt) || ptt < 0) {
        throw Object.assign(new Error('Poštarina za izabrani grad nije podešena.'), { status: 422, code: 'POSTAGE_NOT_CONFIGURED' });
    }
    return {
        ...(options.id ? { _id: options.id } : {}),
        klijent: user.username, klijentId: user._id,
        grad: data.grad, adresa: data.adresa, telefon: data.telefon,
        cena: data.cena, napomena: data.napomena, ptt,
        ...(options.api ? { externalId: data.externalId, izvor: 'api' } : { izvor: options.izvor || 'forma' }),
    };
}
async function kreirajPaket(user, data, options = {}) {
    return Paket.create(paketPodaci(user, data, options));
}
module.exports = { normalize, kreirajPaket, paketPodaci };

// No real database, credentials, initialization scripts or daily cleanup are loaded.
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const express = require('express');
function load(file, mocks, globals = {}) {
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
        module, exports: module.exports, require: name => Object.prototype.hasOwnProperty.call(mocks, name) ? mocks[name] : require(name),
        console, Buffer, Date, ...globals,
    }, { filename: file });
    return module.exports;
}
(async () => {
    let inserted;
    const service = load('services/paketService.js', { '../models/paket': { create: async data => { inserted = data; return data; } } });
    const data = { externalId: 'ORDER-1', grad: 'BG', adresa: 'Ulica 1', telefon: '061234', cena: 120, napomena: '' };
    const user = { _id: 'client1', username: 'test', role: 'klijent', pttBG: 300 };
    assert.throws(() => service.normalize({ ...data, grad: 'Beograd' }, true));
    assert.throws(() => service.normalize({ ...data, cena: '' }, true));
    assert.throws(() => service.normalize({ ...data, cena: {} }, true));
    assert.strictEqual(service.normalize({ ...data, cena: '-100' }).cena, -100);
    assert.throws(() => service.normalize({ ...data, cena: -100 }, true));
    assert.strictEqual(service.normalize({ ...data, cena: 0 }, true).cena, 0);
    assert.throws(() => service.normalize({ ...data, externalId: '' }, true));
    await service.kreirajPaket(user, service.normalize({ ...data, klijent: 'other', ptt: 0 }, true), { api: true });
    assert.strictEqual(inserted.klijent, 'test');
    assert.strictEqual(inserted.ptt, 300);
    await assert.rejects(() => service.kreirajPaket({ ...user, pttBG: null }, data));

    const time = load('middleware/timeRestrictedAccessMiddleware.js', {}, {
        Date: class extends Date { getHours() { return 12; } getMinutes() { return 0; } getDay() { return 1; } },
    }).timeRestrictedAccsess;
    let status;
    time({ user, isApi: true }, { status(n) { status = n; return this; }, json(body) { assert.strictEqual(body.error, 'INPUT_CLOSED'); } }, () => assert.fail('Should block'));
    assert.strictEqual(status, 403);
    let redirected;
    time({ user, flash() {} }, { redirect(url) { redirected = url; } }, () => assert.fail('Should block form'));
    assert.strictEqual(redirected, '/paket');

    const receipts = new Map();
    let creates = 0;
    const ApiUnos = {
        async create(record) { const key = record.externalId; if (receipts.has(key)) throw { code: 11000 }; const result = { ...record, _id: key }; receipts.set(key, result); return result; },
        async findOne(filter) { return receipts.get(filter.externalId); },
        async updateOne(filter, update) { Object.assign(receipts.get(filter._id), update.$set); },
    };
    let id = 0;
    const router = load('routes/apiRoutes.js', {
        express, mongoose: { Types: { ObjectId: function () { return { toString: () => String(++id) }; } } },
        '../middleware/apiAuth': (req, res, next) => { req.user = user; next(); },
        '../middleware/apiRateLimit': (req, res, next) => next(),
        '../middleware/timeRestrictedAccessMiddleware': { timeRestrictedAccsess: (req, res, next) => next() },
        '../services/paketService': { normalize: service.normalize, kreirajPaket: async () => { creates++; return { _id: 'package1', ptt: 300 }; } },
        '../lib/apiKey': require('../lib/apiKey'), '../models/apiUnos': ApiUnos,
        '../models/paket': { findById: async () => null },
    });
    const app = express(); app.use(express.json()); app.use('/api/v1', router);
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    try {
        const send = body => fetch(`http://127.0.0.1:${server.address().port}/api/v1/paketi`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        let response = await send(data); assert.strictEqual(response.status, 201);
        response = await send(data); assert.strictEqual(response.status, 200); assert.strictEqual((await response.json()).id, 'package1');
        assert.strictEqual(creates, 1);
        response = await send({ ...data, cena: 999 }); assert.strictEqual(response.status, 409);
        response = await send({ ...data, externalId: '' }); assert.strictEqual(response.status, 400);
        // Receipt survives package deletion: replay returns the original result.
        response = await send(data); assert.strictEqual(response.status, 200); assert.strictEqual(creates, 1);
        receipts.set('PENDING', { _id: 'PENDING', payloadHash: require('../lib/apiKey').hashKey(JSON.stringify(service.normalize({ ...data, externalId: 'PENDING' }, true))), completed: false });
        response = await send({ ...data, externalId: 'PENDING' }); assert.strictEqual(response.status, 409);
    } finally { await new Promise(resolve => server.close(resolve)); }

    let count = 0;
    const rate = load('middleware/apiRateLimit.js', {
        mongoose: { Schema: class { index() {} } },
        '../lib/dbconnection': { model: () => ({ findOneAndUpdate: async () => ({ count: ++count }) }) },
    });
    const response = { set() {}, status(n) { status = n; return this; }, json(body) { assert.strictEqual(body.error, 'RATE_LIMITED'); } };
    let passed = 0;
    for (let i = 0; i < 61; i++) await rate({ user }, response, err => { if (err) throw err; passed++; });
    assert.strictEqual(passed, 60); assert.strictEqual(status, 429);

    const auth = load('middleware/apiAuth.js', {
        '../models/apiKljuc': { findOne: async () => null }, '../models/user': {}, '../lib/apiKey': require('../lib/apiKey'),
    });
    await auth({ get: () => 'Bearer wrong' }, { status(n) { assert.strictEqual(n, 401); return this; }, json() {} }, () => assert.fail('Invalid key accepted'));
    console.log('API checks passed: validation, server pricing, time restriction, idempotency, conflict, rate limit, invalid key.');
})().catch(err => { console.error(err); process.exitCode = 1; });

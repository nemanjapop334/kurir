const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
function load(file, mocks, extras = {}) {
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), { module, Buffer, console, require: name => mocks[name] || require(name), ...extras });
    return module.exports;
}
(async () => {
    const counters = new Map();
    const Counter = {
        async findOneAndUpdate(filter, update, options = {}) {
            const current = counters.get(filter._id);
            if (current && current.count < filter.count.$lt) { current.count++; return { ...current }; }
            if (!current && options.upsert) {
                const item = { count: 1, expiresAt: update.$setOnInsert.expiresAt }; counters.set(filter._id, item); return { ...item };
            }
            if (options.upsert) throw { code: 11000 };
            return null;
        },
        async updateMany(filter) { for (const id of filter._id.$in) { const entry = counters.get(id); if (entry && entry.count > 0) entry.count--; } },
    };
    const limiter = load('services/loginLimitService.js', { '../models/loginAttempt': Counter });
    const now = 1800000;
    for (let i = 0; i < 5; i++) assert((await limiter.acquire('shop', '1.2.3.4', now)).allowed);
    assert.strictEqual((await limiter.acquire('shop', 'different-ip', now)).allowed, false);
    assert((await limiter.acquire('other-shop', '1.2.3.4', now)).allowed);
    assert((await limiter.acquire('shop', '1.2.3.4', now + limiter.WINDOW_MS)).allowed);
    counters.clear();
    for (let i = 0; i < 30; i++) assert((await limiter.acquire(`user${i}`, 'same-ip', now)).allowed);
    assert.strictEqual((await limiter.acquire('new-user', 'same-ip', now)).allowed, false);
    assert((await limiter.acquire('new-user', 'other-ip', now)).allowed);
    counters.clear();
    for (let i = 0; i < 40; i++) { const ticket = await limiter.acquire('success', 'ip', now); assert(ticket.allowed); await ticket.release(); }
    const parallel = await Promise.all(Array.from({ length: 10 }, () => limiter.acquire('parallel', 'ip', now)));
    assert.strictEqual(parallel.filter(ticket => ticket.allowed).length, 5);
    assert([...counters.keys()].every(key => !key.includes('parallel') && !key.includes('success')));

    let allowed = true, user = false, authenticated = 0, released = 0, next = 0, status, target, retry;
    const middleware = load('middleware/loginAuth.js', {
        passport: { authenticate: (name, callback) => () => { authenticated++; callback(null, user); } },
        '../services/loginLimitService': { acquire: async () => ({ allowed, retryAfter: 120, release: async () => { released++; } }) },
    }, { console: { error() {}, info() {} } });
    const req = { body: { username: 'test', password: 'secret' }, ip: 'real-client', socket: {}, flash() {}, logIn(user, callback) { callback(); } };
    const res = { set(name, value) { retry = value; }, status(value) { status = value; return this; }, render() {}, redirect(code, url) { target = url; } };
    const settle = () => new Promise(resolve => setImmediate(resolve));
    await middleware(req, res, () => { next++; }); await settle();
    assert.strictEqual(target, '/user/login'); assert.strictEqual(released, 0);
    user = { _id: 'user1', role: 'klijent' };
    await middleware(req, res, () => { next++; }); await settle();
    assert.strictEqual(next, 1); assert.strictEqual(released, 1);
    allowed = false;
    await middleware(req, res, () => { next++; });
    assert.strictEqual(status, 429); assert.strictEqual(retry, '120'); assert.strictEqual(authenticated, 2);
    console.log('Login checks passed: per-account and per-IP limits, expiry, successes, concurrent requests, hashed keys and login responses.');
})().catch(error => { console.error(error); process.exitCode = 1; });

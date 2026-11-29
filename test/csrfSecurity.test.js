const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { attach, protect } = require('../middleware/csrf');
(async () => {
    const session = {};
    const res = { locals: {}, set() {} };
    attach({ session }, res, () => {});
    const token = session.csrfToken;
    assert.strictEqual(token.length, 64);
    attach({ session }, res, () => {});
    assert.strictEqual(session.csrfToken, token);
    assert.strictEqual(res.locals.csrfToken, token);
    for (const method of ['POST','PATCH','DELETE']) {
        for (const mode of ['header','form']) {
            let passed = false;
            protect({ method, session, get: () => mode === 'header' ? token : undefined, body: mode === 'form' ? { csrfToken: token } : {} }, {}, () => { passed = true; });
            assert(passed);
        }
        for (const supplied of [undefined,'wrong','ž'.repeat(64),{bad:'value'}]) {
            let status;
            protect({ method, session, body: { csrfToken: supplied }, get: () => undefined, is: () => 'application/json' }, { status(n) { status = n; return this; }, json(body) { assert.strictEqual(body.error,'INVALID_CSRF_TOKEN'); } }, () => assert.fail('Forged request accepted'));
            assert.strictEqual(status,403);
        }
    }
    let passed = false;
    protect({method:'GET'}, {}, () => { passed = true; });assert(passed);
    // Token from a different session must fail.
    protect({method:'POST',session:{csrfToken:'different'},get:()=>token,is:()=>true},{status(n){assert.strictEqual(n,403);return this;},json(){}},()=>assert.fail('Cross-session token accepted'));

    const apiSource = fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
    assert(apiSource.indexOf("app.use('/api/v1'") < apiSource.indexOf('app.use(csrf.attach)'));
    assert(apiSource.includes("app.use('/user', csrf.protect, userRoutes)"));
    assert(apiSource.includes("app.use('/paket', csrf.protect, paketRoutes)"));
    const routes = fs.readFileSync(path.join(__dirname,'../routes/userRoutes.js'),'utf8');
    assert(routes.includes("router.post('/logout'"));assert(!routes.includes("router.get('/logout'"));
    assert(!fs.readFileSync(path.join(__dirname,'../routes/paketRoutes.js'),'utf8').includes('/deleteall'));
    assert(!fs.readFileSync(path.join(__dirname,'../views/adminlista.ejs'),'utf8').includes('confirmDelete'));

    // Exercise first-match routing: /logout must never be consumed by /:id.
    const routeModule = { exports: {} };
    const noop = (req, res, next) => next();
    const userController = new Proxy({}, { get: () => noop });
    vm.runInNewContext(routes, {
        module: routeModule,
        require(name) {
            if (name === 'express') return require('express');
            if (name === '../middleware/authMiddleware') return { isAuth: noop, isAdmin: noop };
            if (name === '../controllers/userController') return userController;
            if (name === '../middleware/loginAuth') return noop;
            if (name === '../controllers/apiKeyController') return { generationNonce: noop, generate: noop, revoke: noop };
            throw Error(name);
        }
    });
    const firstMatch = routeModule.exports.stack.find(layer => layer.route && layer.route.methods.post && layer.match('/logout'));
    assert.strictEqual(firstMatch.route.path, '/logout');
    let loggedOut = false, destroyed = false, cleared = false, redirected = false;
    firstMatch.route.dispatch({ method: 'POST', logout() { loggedOut = true; }, session: { destroy(callback) { destroyed = true; callback(); } } }, {
        clearCookie(name) { assert.strictEqual(name, 'connect.sid'); cleared = true; },
        redirect(status, target) { assert.strictEqual(status, 303); assert.strictEqual(target, '/user/login'); redirected = true; }
    }, error => { if (error) throw error; });
    assert(loggedOut && destroyed && cleared && redirected);

    let schedule, callback, deletes = 0;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../scripts/deleteAllPakets.js'),'utf8'), {
        console: { log() {}, error(error) { throw error; } },
        require(name) {
            if (name==='node-cron') return {schedule(expression,handler){schedule=expression;callback=handler;}};
            if (name==='../models/paket') return {deleteMany:async filter=>{assert.strictEqual(Object.keys(filter).length,0);deletes++;return {deletedCount:3};}};
            throw Error(name);
        }
    });
    assert.strictEqual(schedule,'0 13 * * 1-5');
    callback();await new Promise(resolve=>setImmediate(resolve));assert.strictEqual(deletes,1);
    console.log('CSRF checks passed: session token, form/header writes, forged requests, API separation, POST logout and independent scheduled cleanup.');
})().catch(error=>{console.error(error);process.exitCode=1;});

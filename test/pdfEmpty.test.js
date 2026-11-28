const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
(async () => {
    for (const name of ['pdfPrinter.js', 'pdfPrinter2.js', 'pdfPrinter3.js', 'pdfPrinter4.js']) {
        for (const role of (name === 'pdfPrinter.js' ? ['klijent', 'admin'] : ['klijent'])) {
            let redirect, flashes = 0, documents = 0, responses = 0;
            const mod = { exports: {} };
            vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../lib', name), 'utf8'), {
                module: mod, __dirname: path.join(__dirname, '../lib'), console,
                require(name) {
                    if (name === 'pdfkit') return class { constructor() { documents++; throw Error('Empty data must not create a PDF'); } };
                    if (name === 'path') return path;
                    if (name === './currentDate') return () => new Date();
                    if (name === '../models/paket') return { find: () => ({ exec: async () => [] }) };
                    if (name === './pdfClient') return { ensurePdfAccess: () => true };
                    throw Error(name);
                }
            });
            await mod.exports({ user: { role, username: 'test' }, flash(type, message) { assert.strictEqual(type, 'info'); assert(message.includes('štampu')); flashes++; } }, {
                redirect(url) { redirect = url; responses++; /* Express redirect returns undefined. */ },
                status() { throw Error('Must not send another response after redirect'); }
            });
            assert.strictEqual(redirect, role === 'admin' ? '/paket/admin' : '/paket');
            assert.strictEqual(flashes, 1); assert.strictEqual(responses, 1); assert.strictEqual(documents, 0);
        }
    }
    console.log('Empty PDF checks passed for all four formats and administrator.');
})().catch(err => { console.error(err); process.exitCode = 1; });

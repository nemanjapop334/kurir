const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const { PDF_FORMATS, getPdfClientType, getPdfDownloadPath, ensurePdfAccess } = require('../lib/pdfClient');
(async () => {
    assert.strictEqual(getPdfClientType({}), 'pdf1');
    for (const { value } of PDF_FORMATS) {
        const user = { role: 'klijent', adresnicaFormat: value };
        const path = value === 'pdf1' ? '/paket/downloadpdf' : `/paket/download${value}`;
        assert.strictEqual(getPdfDownloadPath(user), path);
        assert(ensurePdfAccess({ user }, {}, value));
        let redirect;
        assert.strictEqual(ensurePdfAccess({ user }, { redirect(url) { redirect = url; } }, value === 'pdf1' ? 'pdf2' : 'pdf1'), false);
        assert.strictEqual(redirect, path);
    }
    let status;
    assert.strictEqual(ensurePdfAccess({ user: { role: 'admin' } }, { status(n) { status = n; return this; }, send() {} }, 'pdf3'), false);
    assert.strictEqual(status, 403);
    const users = [
        { username: 'custom', role: 'klijent' }, { username: 'fourTotal', role: 'klijent' },
        { username: 'fourDetail', role: 'klijent' }, { username: 'special', role: 'klijent' },
        { username: 'new', role: 'klijent' }, { username: 'saved', role: 'klijent', adresnicaFormat: 'pdf4' },
    ];
    const User = { async updateMany(filter, update) {
        for (const user of users) {
            if (user.adresnicaFormat !== undefined) continue;
            if (filter.role && filter.role !== user.role) continue;
            if (filter.username && !filter.username.$in.includes(user.username)) continue;
            user.adresnicaFormat = update.$set.adresnicaFormat;
        }
    } };
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(require('path').join(__dirname, '../scripts/migratePdfFormats.js'), 'utf8'), {
        module, require: () => User,
        process: { env: { PDF4_CLIENTS: 'fourTotal', PDF5_CLIENTS: 'fourDetail', SPECIAL_CLIENTS: 'special' } },
    });
    await module.exports();
    assert.deepStrictEqual(users.map(u => u.adresnicaFormat), ['pdf1', 'pdf3', 'pdf4', 'pdf2', 'pdf1', 'pdf4']);
    await module.exports();
    assert.deepStrictEqual(users.map(u => u.adresnicaFormat), ['pdf1', 'pdf3', 'pdf4', 'pdf2', 'pdf1', 'pdf4']);
    const ejs = require('ejs');
    const html = await ejs.renderFile(require('path').join(__dirname, '../views/register.ejs'), {
        users: [{ _id: 'client', username: 'Test', role: 'klijent', adresnicaFormat: 'pdf3' }],
        apiKeys: [], apiCsrfToken: 'test', generatedApiKey: null, generatedFor: null,
        title: 'Korisnici', userRole: 'admin', editingUser: { id: 'client', username: 'Test', role: 'klijent', adresnicaFormat: 'pdf3' }, error: null, editError: null, pdfFormats: PDF_FORMATS,
    });
    assert(html.includes('data-adresnica-format="pdf3"'));
    assert(html.includes('PDF 4 — 4 po strani — cena i poštarina odvojeno'));
    for (const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) new vm.Script(match[1]);
    console.log('PDF checks passed: formats, access, migration, saved choices and dashboard rendering.');
})().catch(err => { console.error(err); process.exitCode = 1; });

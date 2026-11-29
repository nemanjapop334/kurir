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
    const ejs = require('ejs');
    const html = await ejs.renderFile(require('path').join(__dirname, '../views/register.ejs'), {
        users: [{ _id: 'client', username: 'Test', role: 'klijent', adresnicaFormat: 'pdf3' }],
        apiKeys: [], csrfToken: 'test', apiKeyNonce: 'nonce', generatedApiKey: null, generatedFor: null,
        title: 'Korisnici', userRole: 'admin', editingUser: { id: 'client', username: 'Test', role: 'klijent', adresnicaFormat: 'pdf3' }, error: null, editError: null, pdfFormats: PDF_FORMATS,
    });
    assert(html.includes('data-adresnica-format="pdf3"'));
    assert(html.includes('PDF 4 — 4 po strani — cena i poštarina odvojeno'));
    for (const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) new vm.Script(match[1]);
    console.log('PDF checks passed: formats, access, saved choices and dashboard rendering.');
})().catch(err => { console.error(err); process.exitCode = 1; });

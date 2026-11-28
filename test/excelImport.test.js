const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ExcelJS = require('exceljs');
function load(file, mocks) {
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), { module, Buffer, console, require: name => mocks[name] || require(name) });
    return module.exports;
}
(async () => {
    const shared = load('services/paketService.js', { '../models/paket': {} });
    const service = load('services/excelImportService.js', { exceljs: ExcelJS, './paketService': shared });
    const user = { _id: 'client', username: 'shop', pttBG: 300, pttNS: 350 };
    const make = async (rows, headers = ['Grad','Cena','Adresa - ime i prezime','Telefon','Napomena']) => {
        const book = new ExcelJS.Workbook(); const sheet = book.addWorksheet('Paketi');
        sheet.addRow(headers); rows.forEach(row => sheet.addRow(row));
        return book.xlsx.writeBuffer();
    };
    let parsed = await service.parseExcel(await make([['bg', 0, 'Test 1', '061234567'], [], ['NS', 200, 'Test 2', '+38162123456', 'Pozvati']]), user);
    assert.strictEqual(parsed.rows.length, 2);
    assert.strictEqual(parsed.rows[0].telefon, '061234567');
    assert.strictEqual(parsed.rows[0].grad, 'BG');
    assert.strictEqual(parsed.rows[0].cena, 0);
    assert.strictEqual(parsed.rows[0].napomena, '');
    assert.strictEqual(parsed.rows[1].row, 4);
    parsed = await service.parseExcel(await make([
        ['PA', 20, 'Test', '06123'],
        ['BG', 20, '', '06123'], ['BG', 20, 'Test', 6123],
        ['BG', { formula: '1+1', result: 2 }, 'Test', '06123'],
    ]), user);
    assert.strictEqual(parsed.errors.length, 4);
    assert.strictEqual(parsed.rows.length, 0);
    parsed = await service.parseExcel(await make([['BG', 100, 'Test', '06123']], ['Grad','Cena','Adresa - ime i prezime','Telefon']), user);
    assert.strictEqual(parsed.rows.length, 1);
    parsed = await service.parseExcel(await make([['BG', 100, 'Test', '06123']]), { ...user, pttBG: undefined });
    assert.strictEqual(parsed.errors.length, 1);
    await assert.rejects(() => service.parseExcel(awaitBuffer(), user));
    function awaitBuffer() { return Buffer.from('not excel'); }
    await assert.rejects(() => service.parseExcel(makeBadBuffer(), user));
    function makeBadBuffer() { return Buffer.alloc(0); }
    const tooMany = Array.from({ length: 501 }, () => ['BG',100,'Test','06123']);
    await assert.rejects(() => make(tooMany).then(buffer => service.parseExcel(buffer, user)), /500/);
    for (const bookType of ['biff8', 'xlsx']) {
        const XLSX = require('xlsx');
        const book = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
            ['Grad', 'Cena', 'Adresa - ime i prezime', 'Telefon', 'Napomena'],
            ['BG', -150, 'Test 1', '061234567', 'Negativna cena'],
        ]), 'Paketi');
        const buffer = XLSX.write(book, { type: 'buffer', bookType });
        const imported = await service.parseExcel(buffer, user);
        assert.strictEqual(imported.errors.length, 0);
        assert.strictEqual(imported.rows[0].cena, -150);
        assert.strictEqual(imported.rows[0].telefon, '061234567');
    }
    const template = await service.createTemplate();
    const templateBook = new ExcelJS.Workbook(); await templateBook.xlsx.load(template);
    assert.strictEqual(templateBook.worksheets[0].getCell('D2').numFmt, '@');
    await assert.rejects(() => service.parseExcel(template, user), /nema pakete/);
    const data = shared.paketPodaci(user, { grad:'BG', adresa:'Test', telefon:'061', cena:100, napomena:'' }, { izvor: 'excel' });
    assert.strictEqual(data.klijent, 'shop'); assert.strictEqual(data.ptt, 300); assert.strictEqual(data.izvor, 'excel');
    console.log('Excel checks passed: columns, optional note, phone preservation, zero, invalid rows, formulas, postage, row limit and template.');
})().catch(error => { console.error(error); process.exitCode = 1; });

(async () => {
    let completed = false, inserts = 0, transactionRuns = 0, ended = 0;
    const batch = { _id: 'batch', rows: [{ grad: 'BG', cena: 10, adresa: 'Test', telefon: '061', napomena: '' }], count: 1 };
    const session = { async withTransaction(callback) { transactionRuns++; await callback(); }, async endSession() { ended++; } };
    const shared = load('services/paketService.js', { '../models/paket': {} });
    const router = load('routes/excelImportRoutes.js', {
        express: require('express'), mongoose: { isValidObjectId: () => true },
        '../middleware/authMiddleware': { isAuth() {} },
        '../middleware/timeRestrictedAccessMiddleware': { timeRestrictedAccsess() {} },
        '../services/excelImportService': {}, '../services/paketService': shared,
        '../models/excelImport': {
            findOne(filter) { assert.strictEqual(filter.klijent, 'client'); return { session: async () => ({ ...batch, completed }) }; },
            async updateOne(filter, update, options) { assert.strictEqual(options.session, session); completed = update.$set.completed; },
        },
        '../models/paket': { async insertMany(data, options) { inserts++; assert.strictEqual(options.session, session); assert.strictEqual(data[0].ptt, 300); } },
        '../lib/dbconnection': { startSession: async () => session },
    });
    const route = router.stack.find(layer => layer.route && layer.route.path === '/:id/potvrdi');
    const handler = route.route.stack[0].handle;
    for (let attempt = 0; attempt < 2; attempt++) {
        await handler({ params: { id: 'batch' }, user: { _id: 'client', username: 'shop', pttBG: 300 } }, { json(body) { assert.strictEqual(body.count, 1); } }, error => { throw error; });
    }
    assert.strictEqual(inserts, 1); assert.strictEqual(transactionRuns, 2); assert.strictEqual(ended, 2);
    console.log('Excel confirmation checks passed: transaction, client ownership, server postage and repeated confirmation.');
})().catch(error => { console.error(error); process.exitCode = 1; });

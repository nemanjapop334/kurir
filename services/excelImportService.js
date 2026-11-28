const ExcelJS = require('exceljs');
const styleExcelHeader = require('../lib/styleExcelHeader');
const XLSX = require('xlsx');
const { normalize, paketPodaci } = require('./paketService');
const HEADERS = ['Grad', 'Cena', 'Adresa - ime i prezime', 'Telefon', 'Napomena'];
const MAX_ROWS = 500;
function fail(message) { return Object.assign(new Error(message), { status: 400 }); }
function headerKey(value) {
    return String(value || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[–—]/g, '-').replace(/\s+/g, ' ');
}
function cellValue(cell, field) {
    const value = cell.value;
    if (value === null || value === undefined) return '';
    if (typeof value === 'string') return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) {
        if (field === 'cena') return value;
        if (field === 'telefon') throw fail('Telefon mora biti tekst da se sačuva početna nula. Formatirajte kolonu kao Text i ponovo unesite broj.');
    }
    throw fail(`Polje ${field} mora biti obična vrednost, bez formula, datuma ili linkova.`);
}
async function parseExcel(buffer, user) {
    const workbook = new ExcelJS.Workbook();
    const legacy = buffer.subarray(0, 8).equals(Buffer.from('d0cf11e0a1b11ae1', 'hex'));
    try {
        if (legacy) {
            const source = XLSX.read(buffer, { type: 'buffer', cellDates: true, cellFormula: true });
            const name = source.SheetNames[0];
            if (!name) throw fail('Excel nema radni list.');
            const original = source.Sheets[name];
            const range = original['!ref'] && XLSX.utils.decode_range(original['!ref']);
            if (range && range.e.r > MAX_ROWS) throw fail(`Dozvoljeno je najviše ${MAX_ROWS} redova ispod zaglavlja.`);
            const sheet = workbook.addWorksheet('Uvoz');
            sheet.name = name;
            for (const address of Object.keys(original).filter(key => !key.startsWith('!'))) {
                const position = XLSX.utils.decode_cell(address);
                if (position.r > MAX_ROWS) throw fail(`Dozvoljeno je najviše ${MAX_ROWS} redova ispod zaglavlja.`);
                const cell = original[address];
                if (position.c > 4) {
                    if (cell.v !== undefined && cell.v !== '') throw fail('Podaci su dozvoljeni samo u kolonama A–E.');
                    continue;
                }
                sheet.getCell(position.r + 1, position.c + 1).value = cell.f ? { formula: cell.f } : cell.l ? { text: String(cell.v || ''), hyperlink: cell.l.Target } : cell.v;
            }
        } else {
            await workbook.xlsx.load(buffer);
        }
    } catch (error) {
        if (error.status) throw error;
        throw fail('Fajl nije ispravan .xlsx ili .xls dokument. Koristite ponuđeni šablon.');
    }
    const sheet = workbook.worksheets[0];
    if (!sheet) throw fail('Excel nema radni list.');
    if (sheet.rowCount > MAX_ROWS + 1) throw fail(`Dozvoljeno je najviše ${MAX_ROWS} redova ispod zaglavlja. Uklonite suvišne redove i formatiranje.`);
    const expected = HEADERS.slice(0, 4).map(headerKey);
    if (expected.some((name, i) => headerKey(sheet.getRow(1).getCell(i + 1).value) !== name) ||
        (sheet.getRow(1).getCell(5).value && headerKey(sheet.getRow(1).getCell(5).value) !== headerKey(HEADERS[4]))) {
        throw fail('Prvi red mora biti: Grad, Cena, Adresa - ime i prezime, Telefon, Napomena. Preuzmite šablon.');
    }
    const rows = [], errors = [];
    const fields = ['grad', 'cena', 'adresa', 'telefon', 'napomena'];
    for (let index = 2; index <= sheet.rowCount; index++) {
        const row = sheet.getRow(index);
        if (!row.values.some(value => value !== null && value !== undefined && String(value).trim() !== '')) continue;
        try {
            if (row.values.some((value, column) => column > 5 && value !== null && value !== undefined && String(value).trim() !== '')) throw fail('Podaci su dozvoljeni samo u kolonama A–E.');
            const body = {};
            fields.forEach((field, column) => { body[field] = cellValue(row.getCell(column + 1), field); });
            body.grad = body.grad.toUpperCase();
            const data = normalize(body, false);
            paketPodaci(user, data, { izvor: 'excel' }); // Also validate client postage before preview.
            rows.push({ row: index, ...data });
        } catch (error) { errors.push({ row: index, message: error.message }); }
    }
    if (!rows.length && !errors.length) throw fail('Fajl nema pakete za uvoz.');
    return { rows, errors, sheetName: sheet.name };
}
async function createTemplate() {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Paketi');
    sheet.columns = HEADERS.map((header, i) => ({ header, key: String(i) }));
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    sheet.getRow(1).font = { bold: true, color: { argb: 'FF354B68' } };
    styleExcelHeader(sheet);
    sheet.getRow(1).eachCell(cell => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F5FC' } }; });
    sheet.getColumn(4).numFmt = '@';
    for (let row = 2; row <= MAX_ROWS + 1; row++) {
        sheet.getCell(row, 1).dataValidation = { type: 'list', allowBlank: false, formulae: ['"BG,NS"'], showErrorMessage: true, error: 'Izaberite BG ili NS.' };
    }
    return workbook.xlsx.writeBuffer();
}
module.exports = { parseExcel, createTemplate, MAX_ROWS };

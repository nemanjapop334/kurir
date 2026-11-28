// Widths are based on header text, with room for bold lettering and cell padding.
module.exports = function styleExcelHeader(sheet) {
    sheet.columns.forEach(column => {
        const title = Array.isArray(column.header) ? column.header.join(' ') : String(column.header || '');
        column.width = Math.max(8, Math.ceil(Array.from(title).length * 1.15) + 4);
    });
    const header = sheet.getRow(1);
    header.height = 28;
    header.eachCell(cell => {
        cell.font = { ...cell.font, bold: true };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });
};

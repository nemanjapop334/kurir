const PDF_FORMATS = [
    { value: 'pdf1', label: 'PDF 1 — 6 po strani — cena i poštarina odvojeno' },
    { value: 'pdf2', label: 'PDF 2 — 6 po strani — samo ukupna cena' },
    { value: 'pdf3', label: 'PDF 3 — 4 po strani — samo ukupna cena' },
    { value: 'pdf4', label: 'PDF 4 — 4 po strani — cena i poštarina odvojeno' },
];
function getPdfClientType(user) {
    return PDF_FORMATS.some(format => format.value === user?.adresnicaFormat) ? user.adresnicaFormat : 'pdf1';
}
function getPdfDownloadPath(user) {
    const type = getPdfClientType(user);
    return type === 'pdf1' ? '/paket/downloadpdf' : `/paket/download${type}`;
}
function getPdfClientViewData(user) {
    return { pdfClientType: getPdfClientType(user), pdfDownloadPath: getPdfDownloadPath(user) };
}
function ensurePdfAccess(req, res, requiredType) {
    if (req.user.role === 'admin') {
        if (requiredType === 'pdf1') return true;
        res.status(403).send('Unauthorized');
        return false;
    }
    if (req.user.role !== 'klijent') {
        res.status(403).send('Unauthorized');
        return false;
    }
    if (getPdfClientType(req.user) !== requiredType) {
        res.redirect(getPdfDownloadPath(req.user));
        return false;
    }
    return true;
}
module.exports = { PDF_FORMATS, getPdfClientType, getPdfDownloadPath, getPdfClientViewData, ensurePdfAccess };

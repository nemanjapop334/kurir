// Idempotent migration of legacy environment assignments. Never overwrite dashboard choices.
module.exports = async function migratePdfFormats() {
    const User = require('../models/user');
    const list = value => (value || '').split(',').map(name => name.trim()).filter(Boolean);
    const assignments = [
        [list(process.env.PDF4_CLIENTS), 'pdf3'],
        [list(process.env.PDF5_CLIENTS), 'pdf4'],
        [list(process.env.SPECIAL_CLIENTS), 'pdf2'],
    ];
    for (const [names, format] of assignments) {
        if (names.length) await User.updateMany(
            { adresnicaFormat: { $exists: false }, role: 'klijent', username: { $in: names } },
            { $set: { adresnicaFormat: format } }
        );
    }
    await User.updateMany({ adresnicaFormat: { $exists: false } }, { $set: { adresnicaFormat: 'pdf1' } });
};

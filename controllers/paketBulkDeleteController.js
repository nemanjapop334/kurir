const mongoose = require('mongoose');
const Paket = require('../models/paket');
module.exports = async (req, res) => {
    try {
        const ids = req.body && req.body.ids;
        if (!Array.isArray(ids) || !ids.length || ids.length > 500 || ids.some(id => typeof id !== 'string' || !mongoose.isValidObjectId(id))) {
            return res.status(400).json({ message: 'Označite od 1 do 500 pošiljaka.' });
        }
        const filter = { _id: { $in: [...new Set(ids)] } };
        if (req.user.role !== 'admin') {
            if (req.user.role !== 'klijent') return res.status(403).json({ message: 'Nemate pristup brisanju pošiljaka.' });
            filter.$or = [{ klijentId: req.user._id }, { klijentId: { $exists: false }, klijent: req.user.username }];
        }
        const result = await Paket.deleteMany(filter);
        return res.json({ deletedCount: result.deletedCount, message: `Obrisano pošiljaka: ${result.deletedCount}.` });
    } catch (error) {
        console.error('Bulk parcel deletion failed:', error.name);
        return res.status(500).json({ message: 'Brisanje nije završeno. Osvežite listu pre ponovnog pokušaja.' });
    }
};

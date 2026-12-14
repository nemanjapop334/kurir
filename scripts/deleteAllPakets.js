const cron = require('node-cron');
const Paket = require('../models/paket');
const logger = require('../lib/logger');

const deleteAllPakets = async () => {
    try {
        const result = await Paket.deleteMany({});
        logger.info('scheduled_parcel_cleanup_completed', { deletedCount: result.deletedCount });
    } catch (err) {
        logger.error('scheduled_parcel_cleanup_failed', { errorName: err.name, errorCode: err.code || null });
    }
};

cron.schedule('0 13 * * 1-5', () => {
    logger.info('scheduled_parcel_cleanup_started', { schedule: 'weekdays_at_13_00' });
    deleteAllPakets();
});

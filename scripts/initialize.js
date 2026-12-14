const User = require('../models/user');
const genPassword = require('../lib/passwordUtils').genPassword;
require('dotenv').config();
const logger = require('../lib/logger');


User.findOne({ role: 'admin' }, (err, admin) => {
    logger.info('admin_lookup_started');
    if (err) {
        logger.error('admin_lookup_failed', { errorName: err.name, errorCode: err.code || null });
    }
    if (!admin) {
        logger.info('admin_creation_started');
        const saltHash = genPassword(process.env.ADMIN_PASSWORD);
        const salt = saltHash.salt;
        const hash = saltHash.hash;

        // Create the default admin user
        const adminUser = new User({
            username: process.env.ADMIN_USERNAME,
            hash: hash,
            salt: salt,
            role: 'admin',
            ptt: null,
        });
        adminUser.save((err) => {
            if (err) {
                logger.error('admin_creation_failed', { errorName: err.name, errorCode: err.code || null });
            } else {
                logger.info('admin_created', { role: 'admin' });
            }
        });
    } else {
        logger.info('admin_found', { role: admin.role });
    }
});

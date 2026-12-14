require('dotenv').config();
const express = require('express');
const morgan = require('morgan');
const logger = require('./lib/logger');
const mongoose = require('mongoose');
const session = require('express-session');
var passport = require('passport');
var crypto = require('crypto');
const flash = require('express-flash');
var paketRoutes = require('./routes/paketRoutes');
var userRoutes = require('./routes/userRoutes');
const connection = require('./lib/dbconnection');

const MongoStore = require('connect-mongo')(session);
require('./scripts/initialize');
require('./scripts/deleteAllPakets');

// express app
const app = express();
app.locals.stylesVersion = crypto.createHash('sha256')
    .update(require('fs').readFileSync(require('path').join(__dirname, 'public/styles.css')))
    .digest('hex').slice(0, 12);

// Caddy runs on the same server and forwards the original HTTPS protocol.
app.set('trust proxy', 'loopback');

//connect to the DB and listen on port 3000
connection.then(async () => {
    // Do not accept API traffic until uniqueness constraints exist.
    await Promise.all([require('./models/apiKljuc').init(), require('./models/apiUnos').init(), require('./models/paket').init(), require('./models/excelImport').init(), require('./models/loginAttempt').init()]);
    app.listen(process.env.port, process.env.ipAddress, () => {
        logger.info('server_listening', { ipAddress: process.env.ipAddress, port: process.env.port });
    });
})
    .catch(err => { logger.error('startup_failed', { errorName: err.name, errorCode: err.code || null }); });

//register view engine
app.set('view engine', 'ejs');

//middleware
// Log before parsers and routes so completed API requests, static files,
// parser errors, and unmatched paths all pass through the request logger.
app.use((req, res, next) => {
    req.requestId = crypto.randomBytes(8).toString('hex');
    req.logPath = req.originalUrl.split('?')[0];
    req.log = logger.child({ requestId: req.requestId });
    res.setHeader('X-Request-Id', req.requestId);
    next();
});

const cleanLogValue = (value, maxLength) => String(value || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .slice(0, maxLength);

const getSafeReferer = req => {
    const referer = req.get('referer');
    if (!referer) return undefined;

    try {
        const parsed = new URL(referer);
        return cleanLogValue(`${parsed.origin}${parsed.pathname}`, 300);
    } catch (_) {
        return undefined;
    }
};

app.use(morgan((tokens, req, res) => {
    const status = Number(tokens.status(req, res) || res.statusCode);
    const responseTime = Number(tokens['response-time'](req, res));
    const userId = req.auditUserId || (req.user && (req.user._id || req.user.id));
    const event = res.locals.logEvent || req.auditEvent || 'http_request';
    const level = req.auditActionResult === 'failure'
        ? 'warn'
        : status >= 500 ? 'error'
            : status >= 400 ? 'warn'
                : event !== 'http_request' ? 'info' : 'http';
    const logEntry = {
        level,
        message: event,
        event,
        requestId: req.requestId,
        clientIp: req.ip || req.socket.remoteAddress,
        method: req.method,
        path: cleanLogValue(req.logPath, 300),
        status,
        responseTimeMs: Number.isFinite(responseTime) ? responseTime : null,
        userId: userId ? String(userId) : undefined,
        userRole: req.auditUserRole || (req.user && req.user.role) || undefined,
        action: req.auditAction,
        actionResult: req.auditActionResult,
        loginSuccess: req.loginSuccess,
        source: req.auditSource,
        parcelId: req.auditParcelId,
        parcelCount: req.auditParcelCount,
        parcelIds: req.auditParcelIds,
        requestedParcelIds: req.auditRequestedParcelIds,
        deletedCount: req.auditDeletedCount,
        importId: req.auditImportId,
        referer: getSafeReferer(req)
    };

    return JSON.stringify(logEntry);
}, {
    skip: (req, res) => {
        const isStaticAsset = req.path === '/styles.css'
            || req.path === '/styles2.css'
            || req.path === '/favicon.svg'
            || req.path.startsWith('/public/')
            || req.path.startsWith('/js/');

        return isStaticAsset && res.statusCode < 400;
    },
    stream: {
        write(line) {
            const entry = JSON.parse(line);
            const { level, message, ...metadata } = entry;
            logger.log(level, message, metadata);
        }
    }
}));

app.get('/favicon.ico', (req, res) => res.redirect(302, '/favicon.svg'));
app.use(express.static('public'));
app.use(express.urlencoded({ extended: true }));
app.use('/api/v1', express.json({ limit: '16kb' }), require('./routes/apiRoutes'));
app.use('/api', (err, req, res, next) => {
    if (res.headersSent) return next(err);

    if (err.type === 'entity.too.large') {
        return res.status(413).json({
            error: 'PAYLOAD_TOO_LARGE',
            message: 'Zahtev je prevelik. Maksimalna veličina je 16 KiB.'
        });
    }

    if (err.type === 'entity.parse.failed') {
        return res.status(400).json({
            error: 'INVALID_JSON',
            message: 'Neispravan JSON zahtev.'
        });
    }

    req.log.error('api_body_processing_failed', {
        errorName: err.name,
        errorType: err.type,
        status: err.status
    });
    return res.status(500).json({
        error: 'INTERNAL_ERROR',
        message: 'Interna greška servera.'
    });
});
app.use(express.json());

/**
 * -------------- SESSION SETUP ----------------
 */

const sessionStore = new MongoStore({ mongooseConnection: connection, collection: 'sessions' });

app.use(session({
    secret: process.env.SECRET,
    resave: false,
    saveUninitialized: true,
    store: sessionStore,
    cookie: {
        secure: process.env.SESSION_COOKIE_SECURE === 'true',
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 1000 * 60 * 60 * 24 // Equals 1 day (1 day * 24 hr/1 day * 60 min/1 hr * 60 sec/1 min * 1000 ms / 1 sec)
    }
}));

app.use(flash());

// Need to require the entire Passport config module so app.js knows about it
require('./config/passport');

app.use(passport.initialize());
app.use(passport.session());
const csrf = require('./middleware/csrf');
app.use(csrf.attach);

//routes
app.get('/', (req, res) => {
    res.redirect('/user/login');
});
app.use('/paket', csrf.protect, paketRoutes);
app.use('/user', csrf.protect, userRoutes);

app.use((req, res) => {
    res.locals.logEvent = 'route_not_found';
    res.status(404).render('404', { title: '404' });
});

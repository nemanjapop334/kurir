const express = require('express');
const morgan = require('morgan');
const mongoose = require('mongoose');
const session = require('express-session');
var passport = require('passport');
var crypto = require('crypto');
const flash = require('express-flash');
var paketRoutes = require('./routes/paketRoutes');
var userRoutes = require('./routes/userRoutes');
const connection = require('./lib/dbconnection');

const MongoStore = require('connect-mongo')(session);
require('dotenv').config();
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
    app.listen(process.env.port, process.env.ipAddress, () => { console.log(`Server listening at http://${process.env.ipAddress}:${process.env.port}`); });
})
    .catch(err => { console.error('Startup failed:', err.name, err.code || ''); });

//register view engine
app.set('view engine', 'ejs');

//middleware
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

    console.error('Greška pri obradi API zahteva:', {
        name: err.name,
        type: err.type,
        status: err.status
    });
    return res.status(500).json({
        error: 'INTERNAL_ERROR',
        message: 'Interna greška servera.'
    });
});
app.use(express.json());
morgan.token('safe-path', req => req.path);
app.use(morgan(':method :safe-path :status :response-time ms'));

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
    res.status(404).render('404', { title: '404' });
});

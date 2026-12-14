const passport = require('passport');
const limiter = require('../services/loginLimitService');
module.exports = async (req, res, next) => {
    let reservation;
    const unavailable = error => {
        req.log.error('login_processing_failed', { errorName: error.name || 'Error', errorCode: error.code || null });
        return res.status(503).render('login', { title: 'Prijava na nalog', error: 'Prijava trenutno nije dostupna. Pokušajte ponovo kasnije.' });
    };
    try {
        const username = typeof req.body.username === 'string' ? req.body.username : '';
        reservation = await limiter.acquire(username, req.ip || req.socket.remoteAddress || 'unknown');
        if (!reservation.allowed) {
            res.set('Retry-After', String(reservation.retryAfter));
            return res.status(429).render('login', { title: 'Prijava na nalog', error: `Previše neuspešnih pokušaja prijave. Pokušajte ponovo za ${Math.ceil(reservation.retryAfter / 60)} min.` });
        }
        if (!username || username.length > 200 || typeof req.body.password !== 'string' || !req.body.password || req.body.password.length > 4096) {
            req.flash('error', 'Pogrešno korisničko ime ili šifra!');
            return res.redirect(303, '/user/login');
        }
        passport.authenticate('local', (error, user) => {
            (async () => {
                if (error) { await reservation.release(); return unavailable(error); }
                if (!user) {
                    // Keep both reservations as failed attempts. Never log credentials.
                    req.auditEvent = 'login_failed';
                    req.auditAction = 'login';
                    req.auditActionResult = 'failure';
                    req.loginSuccess = false;
                    req.flash('error', 'Pogrešno korisničko ime ili šifra!');
                    return res.redirect(303, '/user/login');
                }
                await reservation.release(); // Successful authentication does not consume failed-attempt quota.
                req.logIn(user, loginError => {
                    if (loginError) return unavailable(loginError);
                    req.auditEvent = 'login_successful';
                    req.auditAction = 'login';
                    req.auditActionResult = 'success';
                    req.loginSuccess = true;
                    req.auditUserId = String(user._id);
                    req.auditUserRole = user.role;
                    next();
                });
            })().catch(unavailable);
        })(req, res, next);
    } catch (error) { return unavailable(error); }
};

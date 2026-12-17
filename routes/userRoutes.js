const router = require('express').Router();
const isAuth = require('../middleware/authMiddleware').isAuth;
const isAdmin = require('../middleware/authMiddleware').isAdmin;
const userContorller = require('../controllers/userController');

//  * -------------- POST ROUTES ----------------
router.post('/login', require('../middleware/loginAuth'), userContorller.user_login_post);
router.post('/register', isAdmin, userContorller.user_register_post);
router.post('/change-password', isAuth, userContorller.user_change_password_post);
router.post('/add-contact', isAuth, userContorller.user_phone);
const apiKeys = require('../controllers/apiKeyController');
router.post('/:id/api-keys', isAdmin, apiKeys.generationNonce, apiKeys.generate);
router.post('/:id/api-keys/:keyId/revoke', isAdmin, apiKeys.revoke);
router.post('/logout', isAuth, (req, res, next) => {
    req.logout();
    req.session.destroy(error => {
        if (error) return next(error);
        res.clearCookie('connect.sid', { path: '/' });
        res.redirect(303, '/user/login');
    });
});
router.post('/:id', isAdmin, userContorller.user_update_post);

//---------------DELETE ROUTE--------------------
router.delete('/:id', isAdmin, userContorller.user_delete);


//-------------- GET ROUTES ----------------
router.get('/register', isAdmin, userContorller.user_register_get);
router.get('/login', userContorller.user_login_get);
router.get('/change-password', isAuth, userContorller.user_change_password_get);


module.exports = router;

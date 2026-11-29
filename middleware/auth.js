
function requireAuth(req, res, next) {
    if (!req.session || !req.session.userId) {
        return res.status(401).json({
            error: "Please login to continue."
        });
    }

    next();
}

function optionalAuth(req, res, next) {
    if (req.session && req.session.userId) {
        return next();
    }

    next();
}

module.exports = {
    requireAuth,
    optionalAuth
};

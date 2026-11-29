require("dotenv").config();

const express = require("express");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");
const fs = require("fs");

require("./db");

const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/users");
const postRoutes = require("./routes/posts");

const app = express();

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

if (!process.env.SESSION_SECRET ||
    process.env.SESSION_SECRET.length < 32 ||
    process.env.SESSION_SECRET === "replace_with_a_random_secret_at_least_32_characters") {
    throw new Error("SESSION_SECRET must be a private random value of at least 32 characters.");
}

fs.mkdirSync(path.join(__dirname, "database"), { recursive: true });

if (isProduction) {
    app.set("trust proxy", 1);
}

app.disable("x-powered-by");
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'"],
            imgSrc: ["'self'", "https:", "data:"],
            connectSrc: ["'self'"],
            objectSrc: ["'none'"],
            upgradeInsecureRequests: isProduction ? [] : null
        }
    }
}));

app.use(express.json({ limit: "20kb" }));

app.use(session({
    name: "mini_social_session",
    store: new SQLiteStore({
        db: "sessions.db",
        dir: path.join(__dirname, "database"),
        concurrentDB: true
    }),
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: isProduction,
        sameSite: "lax",
        maxAge: 1000 * 60 * 60 * 24
    }
}));

const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-7",
    legacyHeaders: false
});

app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/posts", postRoutes);

app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
});

app.use(express.static(path.join(__dirname, "public")));

app.use((err, req, res, next) => {
    console.error(err);

    if (res.headersSent) return next(err);

    res.status(500).json({
        error: "An unexpected server error occurred."
    });
});

app.use((req, res) => {
    res.status(404).json({ error: "Resource not found." });
});

app.listen(PORT, () => {
    console.log(`Mini Social running at http://localhost:${PORT}`);
});
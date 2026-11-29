const express = require("express");
const bcrypt = require("bcryptjs");
const db = require("../db");

const router = express.Router();

router.post("/register", async (req, res) => {
    try {
        let { username, email, password } = req.body;

        username = String(username || "").trim();
        email = String(email || "").trim().toLowerCase();
        password = String(password || "");

        if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
            return res.status(400).json({
                error: "Username must be 3-20 characters."
            });
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({
                error: "Enter a valid email."
            });
        }

        if (password.length < 8 || password.length > 128) {
            return res.status(400).json({
                error: "Password must be 8-128 characters."
            });
        }

        const hash = await bcrypt.hash(password, 12);

        const createUser = db.transaction(() => {
            const result = db.prepare(`
                INSERT INTO users(username, email, password_hash)
                VALUES (?, ?, ?)
            `).run(username, email, hash);

            db.prepare(`
                INSERT INTO profiles(user_id)
                VALUES (?)
            `).run(result.lastInsertRowid);

            return result.lastInsertRowid;
        });

        const userId = createUser();

        req.session.regenerate(err => {
            if (err) return res.status(500).json({ error: "Session error." });

            req.session.userId = userId;

            req.session.save(err => {
                if (err) return res.status(500).json({ error: "Session error." });

                res.status(201).json({
                    message: "Account created successfully.",
                    user: { id: userId, username }
                });
            });
        });

    } catch (error) {
        if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res.status(409).json({
                error: "Username or email already exists."
            });
        }

        console.error(error);
        res.status(500).json({ error: "Registration failed." });
    }
});

router.post("/login", async (req, res) => {
    try {
        const email = String(req.body.email || "").trim().toLowerCase();
        const password = String(req.body.password || "");

        const user = db.prepare(`
            SELECT id, username, password_hash
            FROM users
            WHERE email = ?
        `).get(email);

        if (!user || !(await bcrypt.compare(password, user.password_hash))) {
            return res.status(401).json({
                error: "Invalid email or password."
            });
        }

        req.session.regenerate(err => {
            if (err) return res.status(500).json({ error: "Session error." });

            req.session.userId = user.id;

            req.session.save(err => {
                if (err) return res.status(500).json({ error: "Session error." });

                res.json({
                    message: "Login successful.",
                    user: {
                        id: user.id,
                        username: user.username
                    }
                });
            });
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: "Login failed." });
    }
});

router.post("/logout", (req, res) => {
    req.session.destroy(err => {
        if (err) {
            return res.status(500).json({ error: "Logout failed." });
        }

        res.clearCookie("connect.sid");
        res.json({ message: "Logged out successfully." });
    });
});

router.get("/me", (req, res) => {
    if (!req.session.userId) {
        return res.json({ user: null });
    }

    const user = db.prepare(`
        SELECT id, username, email
        FROM users
        WHERE id = ?
    `).get(req.session.userId);

    res.json({ user: user || null });
});

module.exports = router;
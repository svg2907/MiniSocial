const express = require("express");
const db = require("../db");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

router.get("/search", requireAuth, (req, res) => {
    const q = String(req.query.q || "").trim().slice(0, 30);

    const users = db.prepare(`
        SELECT
            u.id,
            u.username,
            p.bio,
            EXISTS(
                SELECT 1 FROM followers f
                WHERE f.follower_id = ?
                AND f.following_id = u.id
            ) AS is_following
        FROM users u
        JOIN profiles p ON p.user_id = u.id
        WHERE u.username LIKE ? AND u.id != ?
        ORDER BY u.username
        LIMIT 20
    `).all(req.session.userId, `%${q}%`, req.session.userId);

    res.json({ users });
});

router.get("/:id", requireAuth, (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id < 1) {
        return res.status(400).json({ error: "Invalid user ID." });
    }

    const user = db.prepare(`
        SELECT
            u.id,
            u.username,
            p.bio,
            p.avatar_url,
            (SELECT COUNT(*) FROM followers WHERE following_id = u.id) AS followers,
            (SELECT COUNT(*) FROM followers WHERE follower_id = u.id) AS following,
            EXISTS(
                SELECT 1 FROM followers
                WHERE follower_id = ? AND following_id = u.id
            ) AS is_following
        FROM users u
        JOIN profiles p ON p.user_id = u.id
        WHERE u.id = ?
    `).get(req.session.userId, id);

    if (!user) {
        return res.status(404).json({ error: "User not found." });
    }

    const posts = db.prepare(`
        SELECT
            p.id, p.content, p.image_url, p.created_at,
            (SELECT COUNT(*) FROM likes WHERE post_id = p.id) AS like_count,
            (SELECT COUNT(*) FROM comments WHERE post_id = p.id) AS comment_count
        FROM posts p
        WHERE p.user_id = ?
        ORDER BY p.created_at DESC
    `).all(id);

    res.json({ user, posts });
});

router.patch("/me/profile", requireAuth, (req, res) => {
    const bio = String(req.body.bio || "").trim();

    if (bio.length > 300) {
        return res.status(400).json({
            error: "Bio cannot exceed 300 characters."
        });
    }

    db.prepare(`
        UPDATE profiles SET bio = ? WHERE user_id = ?
    `).run(bio, req.session.userId);

    res.json({ message: "Profile updated.", bio });
});

router.post("/:id/follow", requireAuth, (req, res) => {
    const targetId = Number(req.params.id);
    const userId = req.session.userId;

    if (!Number.isSafeInteger(targetId) || targetId < 1) {
        return res.status(400).json({ error: "Invalid user ID." });
    }

    if (targetId === userId) {
        return res.status(400).json({
            error: "You cannot follow yourself."
        });
    }

    const target = db.prepare(
        "SELECT id FROM users WHERE id = ?"
    ).get(targetId);

    if (!target) {
        return res.status(404).json({ error: "User not found." });
    }

    const existing = db.prepare(`
        SELECT 1 FROM followers
        WHERE follower_id = ? AND following_id = ?
    `).get(userId, targetId);

    if (existing) {
        db.prepare(`
            DELETE FROM followers
            WHERE follower_id = ? AND following_id = ?
        `).run(userId, targetId);

        return res.json({ following: false });
    }

    db.prepare(`
        INSERT INTO followers(follower_id, following_id)
        VALUES (?, ?)
    `).run(userId, targetId);

    res.json({ following: true });
});

module.exports = router;

// GET TOTAL REGISTERED USERS
router.get("/stats", requireAuth, (req, res) => {
    const totalUsers = db.prepare(`
        SELECT COUNT(*) AS total FROM users
    `).get().total;

    const currentUser = db.prepare(`
        SELECT id, username, email
        FROM users
        WHERE id = ?
    `).get(req.session.userId);

    res.json({
        totalUsers,
        currentUser
    });
});
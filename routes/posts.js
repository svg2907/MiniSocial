const express = require("express");
const db = require("../db");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

function validImageUrl(value) {
    if (!value) return true;

    try {
        const url = new URL(value);

        return (
            ["http:", "https:"].includes(url.protocol) &&
            url.hostname.length > 0
        );
    } catch {
        return false;
    }
}

router.get("/feed", requireAuth, (req, res) => {
    const following = req.query.type === "following";
    const userId = req.session.userId;

    const posts = db.prepare(`
        SELECT
            p.id,
            p.user_id,
            p.content,
            p.image_url,
            p.created_at,
            u.username,
            (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
            (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count,
            EXISTS(
                SELECT 1 FROM likes l
                WHERE l.post_id = p.id AND l.user_id = ?
            ) AS liked,
            (p.user_id = ?) AS is_owner
        FROM posts p
        JOIN users u ON u.id = p.user_id
        WHERE (? = 0 OR p.user_id IN (
            SELECT following_id FROM followers WHERE follower_id = ?
        ) OR p.user_id = ?)
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT 100
    `).all(
        userId,
        userId,
        following ? 1 : 0,
        userId,
        userId
    );

    res.json({ posts });
});

router.post("/", requireAuth, (req, res) => {
    const content = String(req.body.content || "").trim();
    const imageUrl = req.body.image_url
        ? String(req.body.image_url).trim()
        : null;

    if (!content || content.length > 2000) {
        return res.status(400).json({
            error: "Post must contain 1-2000 characters."
        });
    }

    if (!validImageUrl(imageUrl)) {
        return res.status(400).json({
            error: "Please provide a valid HTTP or HTTPS image URL."
        });
    }

    const result = db.prepare(`
        INSERT INTO posts(user_id, content, image_url)
        VALUES (?, ?, ?)
    `).run(req.session.userId, content, imageUrl);

    res.status(201).json({
        message: "Post created.",
        id: result.lastInsertRowid
    });
});

router.delete("/:id", requireAuth, (req, res) => {
    const result = db.prepare(`
        DELETE FROM posts
        WHERE id = ? AND user_id = ?
    `).run(Number(req.params.id), req.session.userId);

    if (!result.changes) {
        return res.status(404).json({
            error: "Post not found or unauthorized."
        });
    }

    res.json({ message: "Post deleted." });
});

router.post("/:id/like", requireAuth, (req, res) => {
    const postId = Number(req.params.id);

    const post = db.prepare(
        "SELECT id FROM posts WHERE id = ?"
    ).get(postId);

    if (!post) {
        return res.status(404).json({ error: "Post not found." });
    }

    const userId = req.session.userId;

    const existing = db.prepare(`
        SELECT 1 FROM likes WHERE user_id = ? AND post_id = ?
    `).get(userId, postId);

    if (existing) {
        db.prepare(`
            DELETE FROM likes WHERE user_id = ? AND post_id = ?
        `).run(userId, postId);
    } else {
        db.prepare(`
            INSERT INTO likes(user_id, post_id) VALUES (?, ?)
        `).run(userId, postId);
    }

    const count = db.prepare(`
        SELECT COUNT(*) AS count FROM likes WHERE post_id = ?
    `).get(postId).count;

    res.json({ liked: !existing, like_count: count });
});

router.get("/:id/comments", requireAuth, (req, res) => {
    const postId = Number(req.params.id);

    const comments = db.prepare(`
        SELECT c.id, c.content, c.created_at, u.id AS user_id,
               u.username
        FROM comments c
        JOIN users u ON u.id = c.user_id
        WHERE c.post_id = ?
        ORDER BY c.created_at ASC
        LIMIT 100
    `).all(postId);

    res.json({ comments });
});

router.post("/:id/comments", requireAuth, (req, res) => {
    const postId = Number(req.params.id);
    const content = String(req.body.content || "").trim();

    if (!content || content.length > 500) {
        return res.status(400).json({
            error: "Comment must contain 1-500 characters."
        });
    }

    const post = db.prepare(
        "SELECT id FROM posts WHERE id = ?"
    ).get(postId);

    if (!post) {
        return res.status(404).json({ error: "Post not found." });
    }

    const result = db.prepare(`
        INSERT INTO comments(post_id, user_id, content)
        VALUES (?, ?, ?)
    `).run(postId, req.session.userId, content);

    res.status(201).json({
        message: "Comment added.",
        id: result.lastInsertRowid
    });
});

module.exports = router;
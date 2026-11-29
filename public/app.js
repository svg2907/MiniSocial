const $ = selector => document.querySelector(selector);

let currentUser = null;
let authMode = "login";
let feedMode = "all";

async function api(url, options = {}) {
    const response = await fetch(`/api${url}`, {
        credentials: "same-origin",
        ...options,
        headers: {
            ...(options.body ? { "Content-Type": "application/json" } : {}),
            ...options.headers
        }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.error || "Something went wrong.");
    }

    return data;
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function initials(name) {
    return String(name || "U").charAt(0).toUpperCase();
}

function showMessage(element, message, success = false) {
    element.textContent = message;
    element.style.color = success ? "green" : "red";
}

function showAuth() {
    $("#authView").classList.remove("hidden");
    $("#appView").classList.add("hidden");
    $("#profileView").classList.add("hidden");
    $("#navUser").classList.add("hidden");
}

function showApp() {
    $("#authView").classList.add("hidden");
    $("#appView").classList.remove("hidden");
    $("#profileView").classList.add("hidden");
    $("#navUser").classList.remove("hidden");

    $("#navUsername").textContent = currentUser.username;
    $("#composerAvatar").textContent = initials(currentUser.username);

    loadFeed();
}

async function loadUserStats() {
    try {
        const data = await api("/users/stats");

        $("#totalUsers").textContent = data.totalUsers;
        $("#loggedInUser").textContent =
            data.currentUser.username;

    } catch (error) {
        console.error(error);
    }
}

// AUTHENTICATION

function setAuthMode(mode) {
    authMode = mode;

    document.querySelectorAll(".tab").forEach(tab => {
        tab.classList.toggle("active", tab.dataset.auth === mode);
    });

    const registering = mode === "register";

    $("#usernameLabel").classList.toggle("hidden", !registering);
    $("#username").required = registering;
    $("#authTitle").textContent = registering ? "Create account" : "Welcome back!";
    $("#authSubtitle").textContent = registering
        ? "Join the community today."
        : "Log in to continue your journey.";
    $("#authSubmit").textContent = registering ? "Create Account" : "Login";
}

document.querySelectorAll(".tab").forEach(tab => {
    tab.addEventListener("click", () => setAuthMode(tab.dataset.auth));
});

$("#authForm").addEventListener("submit", async event => {
    event.preventDefault();

    const payload = {
        email: $("#email").value.trim(),
        password: $("#password").value
    };

    if (authMode === "register") {
        payload.username = $("#username").value.trim();
    }

    try {
        const data = await api(`/auth/${authMode}`, {
            method: "POST",
            body: JSON.stringify(payload)
        });

        currentUser = data.user;
        $("#authForm").reset();
        showApp();

    } catch (error) {
        showMessage($("#authMessage"), error.message);
    }
});

// LOGOUT

$("#logoutBtn").addEventListener("click", async () => {
    try {
        await api("/auth/logout", { method: "POST" });
        currentUser = null;
        showAuth();
    } catch (error) {
        alert(error.message);
    }
});

// FEED

async function loadFeed() {
    const feed = $("#feed");
    feed.innerHTML = "Loading posts...";

    try {
        const data = await api(`/posts/feed?type=${feedMode}`);

        feed.innerHTML = "";

        if (!data.posts.length) {
            feed.innerHTML = "<div class='empty'>No posts yet!</div>";
            return;
        }

        data.posts.forEach(post => {
            feed.appendChild(createPostElement(post));
        });

    } catch (error) {
        feed.textContent = error.message;
    }
}

// CREATE POST ELEMENT

function createPostElement(post) {
    const article = document.createElement("article");
    article.className = "post-card";

    article.innerHTML = `
        <div class="post-header">
            <div class="author">
                <div class="avatar">${escapeHTML(initials(post.username))}</div>
                <div>
                    <strong>${escapeHTML(post.username)}</strong>
                    <div class="post-time">${escapeHTML(post.created_at)}</div>
                </div>
            </div>

            ${post.is_owner ? `
                <button class="action-btn" data-delete="${post.id}">Delete</button>
            ` : ""}
        </div>

        <div class="post-content">${escapeHTML(post.content)}</div>

        ${post.image_url ? `
            <img class="post-image"
                 src="${escapeHTML(post.image_url)}"
                 alt="Post image">
        ` : ""}

        <div class="post-actions">
            <button class="action-btn" data-like="${post.id}">
                ${post.liked ? "♥" : "♡"} ${post.like_count} Likes
            </button>

            <button class="action-btn" data-comments="${post.id}">
                Comments (${post.comment_count})
            </button>

            ${!post.is_owner ? `
                <button class="action-btn" data-follow="${post.user_id}">
                    Follow
                </button>
            ` : ""}
        </div>

        <div class="comments hidden" id="comments-${post.id}">
            <div class="comment-list"></div>

            <form class="comment-form">
                <input name="content" placeholder="Write a comment..." required maxlength="500">
                <button class="btn btn-primary">Send</button>
            </form>
        </div>
    `;

    // LIKE

    article.querySelector("[data-like]").addEventListener("click", async event => {
        try {
            const data = await api(`/posts/${post.id}/like`, {
                method: "POST"
            });

            post.liked = data.liked;
            post.like_count = data.like_count;

            event.target.textContent =
                `${data.liked ? "♥" : "♡"} ${data.like_count} Likes`;

        } catch (error) {
            alert(error.message);
        }
    });

    // DELETE

    const deleteButton = article.querySelector("[data-delete]");

    if (deleteButton) {
        deleteButton.addEventListener("click", async () => {
            if (!confirm("Delete this post?")) return;

            try {
                await api(`/posts/${post.id}`, { method: "DELETE" });
                article.remove();
            } catch (error) {
                alert(error.message);
            }
        });
    }

    // COMMENTS

    article.querySelector("[data-comments]").addEventListener("click", async () => {
        const container = article.querySelector(".comments");
        container.classList.toggle("hidden");

        if (!container.classList.contains("hidden")) {
            await loadComments(post.id);
        }
    });

    article.querySelector(".comment-form").addEventListener("submit", async event => {
        event.preventDefault();

        const input = event.target.elements.content;

        try {
            await api(`/posts/${post.id}/comments`, {
                method: "POST",
                body: JSON.stringify({ content: input.value.trim() })
            });

            input.value = "";
            await loadComments(post.id);

        } catch (error) {
            alert(error.message);
        }
    });

    // FOLLOW

    const followButton = article.querySelector("[data-follow]");

    if (followButton) {
        followButton.addEventListener("click", async () => {
            try {
                const data = await api(`/users/${post.user_id}/follow`, {
                    method: "POST"
                });

                followButton.textContent = data.following
                    ? "Following"
                    : "Follow";

            } catch (error) {
                alert(error.message);
            }
        });
    }

    return article;
}

// COMMENTS

async function loadComments(postId) {
    const container = $(`#comments-${postId} .comment-list`);

    try {
        const data = await api(`/posts/${postId}/comments`);

        container.innerHTML = data.comments.map(comment => `
            <div class="comment">
                <strong>${escapeHTML(comment.username)}</strong>
                <p>${escapeHTML(comment.content)}</p>
            </div>
        `).join("") || "<p>No comments yet.</p>";

    } catch (error) {
        container.textContent = error.message;
    }
}

// CREATE POST

$("#postForm").addEventListener("submit", async event => {
    event.preventDefault();

    const content = $("#postContent").value.trim();
    const image_url = $("#postImage").value.trim();

    if (!content) return;

    try {
        await api("/posts", {
            method: "POST",
            body: JSON.stringify({ content, image_url })
        });

        $("#postForm").reset();

        showMessage($("#postMessage"), "Post created successfully!", true);

        feedMode = "all";
        loadFeed();

    } catch (error) {
        showMessage($("#postMessage"), error.message);
    }
});

// NAVIGATION

function updateNavigation(id) {
    document.querySelectorAll(".side-link").forEach(button => {
        button.classList.remove("active");
    });

    $(`#${id}`).classList.add("active");
}

$("#homeBtn").addEventListener("click", () => {
    feedMode = "all";
    $("#feedTitle").textContent = "Home Feed";
    updateNavigation("homeBtn");
    $("#profileView").classList.add("hidden");
    $("#appView").classList.remove("hidden");
    loadFeed();
});

$("#followingBtn").addEventListener("click", () => {
    feedMode = "following";
    $("#feedTitle").textContent = "Following Feed";
    updateNavigation("followingBtn");
    $("#profileView").classList.add("hidden");
    $("#appView").classList.remove("hidden");
    loadFeed();
});

$("#refreshBtn").addEventListener("click", loadFeed);

// PROFILE

async function openProfile(userId) {
    $("#appView").classList.add("hidden");
    $("#profileView").classList.remove("hidden");

    const content = $("#profileContent");
    content.textContent = "Loading profile...";

    try {
        const data = await api(`/users/${userId}`);
        const user = data.user;
        const isMe = user.id === currentUser.id;

        content.innerHTML = `
            <div class="profile-card">
                <div class="profile-top">
                    <div class="avatar profile-avatar">
                        ${escapeHTML(initials(user.username))}
                    </div>
                    <h2>${escapeHTML(user.username)}</h2>
                </div>

                <p>${escapeHTML(user.bio || "No bio added yet.")}</p>

                <div class="profile-stats">
                    <div><strong>${data.posts.length}</strong> Posts</div>
                    <div><strong>${user.followers}</strong> Followers</div>
                    <div><strong>${user.following}</strong> Following</div>
                </div>

                ${isMe ? `
                    <textarea id="bioInput" maxlength="300">${escapeHTML(user.bio || "")}</textarea>
                    <button id="saveBio" class="btn btn-primary">Save Bio</button>
                    <p id="bioMessage"></p>
                ` : `
                    <button id="profileFollow" class="btn btn-primary">
                        ${user.is_following ? "Unfollow" : "Follow"}
                    </button>
                `}
            </div>

            <h2>Posts</h2>
            <div id="profilePosts" class="feed-list"></div>
        `;

        if (isMe) {
            $("#saveBio").addEventListener("click", async () => {
                try {
                    await api("/users/me/profile", {
                        method: "PATCH",
                        body: JSON.stringify({
                            bio: $("#bioInput").value.trim()
                        })
                    });

                    showMessage($("#bioMessage"), "Bio updated!", true);

                } catch (error) {
                    showMessage($("#bioMessage"), error.message);
                }
            });
        } else {
            $("#profileFollow").addEventListener("click", async () => {
                try {
                    await api(`/users/${userId}/follow`, {
                        method: "POST"
                    });

                    openProfile(userId);

                } catch (error) {
                    alert(error.message);
                }
            });
        }

        const postsContainer = $("#profilePosts");

        data.posts.forEach(post => {
            postsContainer.appendChild(createPostElement({
                ...post,
                username: user.username,
                is_owner: isMe
            }));
        });

    } catch (error) {
        content.textContent = error.message;
    }
}

$("#profileBtn").addEventListener("click", () => {
    openProfile(currentUser.id);
});

$("#backBtn").addEventListener("click", () => {
    $("#profileView").classList.add("hidden");
    $("#appView").classList.remove("hidden");
});

// SEARCH USERS

let searchTimer;

$("#searchInput").addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(searchUsers, 300);
});

async function searchUsers() {
    const q = $("#searchInput").value.trim();
    const results = $("#searchResults");

    if (!q) {
        results.innerHTML = "";
        return;
    }

    try {
        const data = await api(`/users/search?q=${encodeURIComponent(q)}`);

        results.innerHTML = "";

        data.users.forEach(user => {
            const row = document.createElement("div");
            row.className = "search-user";

            const name = document.createElement("strong");
            name.textContent = user.username;

            const button = document.createElement("button");
            button.textContent = "View";
            button.className = "btn btn-outline";

            button.addEventListener("click", () => {
                openProfile(user.id);
            });

            row.append(name, button);
            results.appendChild(row);
        });

    } catch (error) {
        results.textContent = error.message;
    }
}

// INITIALIZE

async function initialize() {
    try {
        const data = await api("/auth/me");

        if (data.user) {
            currentUser = data.user;
            showApp();
        } else {
            showAuth();
        }

    } catch {
        showAuth();
    }
}

initialize();
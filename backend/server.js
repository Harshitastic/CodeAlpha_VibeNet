const express = require('express');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./db');
const { authMiddleware, JWT_SECRET } = require('./middleware/auth');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// Serve static frontend files
app.use(express.static(path.join(__dirname, '../frontend')));

// Helper to check optional auth (e.g. for global feed to show if liked by user)
const optionalAuth = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      req.user = { id: decoded.id, username: decoded.username };
    } catch (e) {
      // Ignore token validation error and treat as guest
    }
  }
  next();
};

// ==========================================
// AUTH ROUTES
// ==========================================

// Register
app.post('/api/auth/register', async (req, res) => {
  const { username, password, bio } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  const trimmedUsername = username.trim();
  if (trimmedUsername.length < 3) {
    return res.status(400).json({ error: 'Username must be at least 3 characters long.' });
  }

  try {
    // Check if user already exists
    const existingUser = await db.get('SELECT * FROM users WHERE username = ?', [trimmedUsername]);
    if (existingUser) {
      return res.status(400).json({ error: 'Username is already taken.' });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    // Create Dicebear Initials avatar url
    const avatarUrl = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(trimmedUsername)}&radius=50`;

    // Insert user
    const result = await db.run(
      'INSERT INTO users (username, password_hash, bio, avatar_url) VALUES (?, ?, ?, ?)',
      [trimmedUsername, passwordHash, bio || '', avatarUrl]
    );

    // Issue JWT token
    const token = jwt.sign({ id: result.id, username: trimmedUsername }, JWT_SECRET, { expiresIn: '7d' });

    res.status(201).json({
      message: 'User registered successfully.',
      token,
      user: {
        id: result.id,
        username: trimmedUsername,
        bio: bio || '',
        avatar_url: avatarUrl,
      },
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'An error occurred during registration.' });
  }
});

// Login
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  try {
    // Get user
    const user = await db.get('SELECT * FROM users WHERE username = ?', [username.trim()]);
    if (!user) {
      return res.status(400).json({ error: 'Invalid username or password.' });
    }

    // Compare password
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(400).json({ error: 'Invalid username or password.' });
    }

    // Issue JWT token
    const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '7d' });

    res.json({
      message: 'Logged in successfully.',
      token,
      user: {
        id: user.id,
        username: user.username,
        bio: user.bio,
        avatar_url: user.avatar_url,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'An error occurred during login.' });
  }
});

// Get current user details
app.get('/api/auth/me', authMiddleware, async (req, res) => {
  try {
    const user = await db.get('SELECT id, username, bio, avatar_url, created_at FROM users WHERE id = ?', [req.user.id]);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }
    res.json({ user });
  } catch (error) {
    console.error('Auth check error:', error);
    res.status(500).json({ error: 'Server error check auth.' });
  }
});

// ==========================================
// POST ROUTES
// ==========================================

// Get feed (posts list)
app.get('/api/posts', optionalAuth, async (req, res) => {
  const currentUserId = req.user ? req.user.id : null;
  try {
    const sql = `
      SELECT p.id, p.content, p.image_url, p.created_at, p.user_id,
             u.username, u.avatar_url,
             (SELECT COUNT(*) FROM likes WHERE post_id = p.id) as likes_count,
             (SELECT COUNT(*) FROM comments WHERE post_id = p.id) as comments_count,
             CASE WHEN ? IS NOT NULL THEN
               EXISTS(SELECT 1 FROM likes WHERE post_id = p.id AND user_id = ?)
             ELSE 0 END as has_liked
      FROM posts p
      JOIN users u ON p.user_id = u.id
      ORDER BY p.created_at DESC
    `;
    const posts = await db.all(sql, [currentUserId, currentUserId]);
    res.json({ posts });
  } catch (error) {
    console.error('Fetch feed error:', error);
    res.status(500).json({ error: 'Failed to retrieve posts.' });
  }
});

// Create new post
app.post('/api/posts', authMiddleware, async (req, res) => {
  const { content, image_url } = req.body;

  if (!content || !content.trim()) {
    return res.status(400).json({ error: 'Post content cannot be empty.' });
  }

  try {
    const result = await db.run(
      'INSERT INTO posts (user_id, content, image_url) VALUES (?, ?, ?)',
      [req.user.id, content.trim(), image_url || null]
    );

    // Fetch the inserted post with author info
    const newPost = await db.get(
      `SELECT p.id, p.content, p.image_url, p.created_at, p.user_id,
              u.username, u.avatar_url,
              0 as likes_count, 0 as comments_count, 0 as has_liked
       FROM posts p
       JOIN users u ON p.user_id = u.id
       WHERE p.id = ?`,
      [result.id]
    );

    res.status(201).json({ message: 'Post created.', post: newPost });
  } catch (error) {
    console.error('Create post error:', error);
    res.status(500).json({ error: 'Failed to create post.' });
  }
});

// Delete post
app.delete('/api/posts/:id', authMiddleware, async (req, res) => {
  const postId = req.params.id;

  try {
    const post = await db.get('SELECT * FROM posts WHERE id = ?', [postId]);
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    if (post.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Unauthorized to delete this post.' });
    }

    await db.run('DELETE FROM posts WHERE id = ?', [postId]);
    res.json({ message: 'Post deleted successfully.' });
  } catch (error) {
    console.error('Delete post error:', error);
    res.status(500).json({ error: 'Failed to delete post.' });
  }
});

// ==========================================
// LIKE ROUTES
// ==========================================

// Toggle Like
app.post('/api/posts/:id/like', authMiddleware, async (req, res) => {
  const postId = req.params.id;
  const userId = req.user.id;

  try {
    // Check if post exists
    const post = await db.get('SELECT id FROM posts WHERE id = ?', [postId]);
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    // Check if already liked
    const existingLike = await db.get('SELECT id FROM likes WHERE post_id = ? AND user_id = ?', [postId, userId]);

    let liked = false;
    if (existingLike) {
      // Unlike
      await db.run('DELETE FROM likes WHERE post_id = ? AND user_id = ?', [postId, userId]);
    } else {
      // Like
      await db.run('INSERT INTO likes (post_id, user_id) VALUES (?, ?)', [postId, userId]);
      liked = true;
    }

    // Get current likes count
    const { count } = await db.get('SELECT COUNT(*) as count FROM likes WHERE post_id = ?', [postId]);

    res.json({ liked, likes_count: count });
  } catch (error) {
    console.error('Toggle like error:', error);
    res.status(500).json({ error: 'Failed to process like.' });
  }
});

// ==========================================
// COMMENT ROUTES
// ==========================================

// Get comments for a post
app.get('/api/posts/:id/comments', async (req, res) => {
  const postId = req.params.id;
  try {
    const comments = await db.all(
      `SELECT c.id, c.content, c.created_at, c.user_id,
              u.username, u.avatar_url
       FROM comments c
       JOIN users u ON c.user_id = u.id
       WHERE c.post_id = ?
       ORDER BY c.created_at ASC`,
      [postId]
    );
    res.json({ comments });
  } catch (error) {
    console.error('Fetch comments error:', error);
    res.status(500).json({ error: 'Failed to retrieve comments.' });
  }
});

// Create new comment
app.post('/api/posts/:id/comments', authMiddleware, async (req, res) => {
  const postId = req.params.id;
  const { content } = req.body;

  if (!content || !content.trim()) {
    return res.status(400).json({ error: 'Comment content cannot be empty.' });
  }

  try {
    // Check if post exists
    const post = await db.get('SELECT id FROM posts WHERE id = ?', [postId]);
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const result = await db.run(
      'INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)',
      [postId, req.user.id, content.trim()]
    );

    const newComment = await db.get(
      `SELECT c.id, c.content, c.created_at, c.user_id,
              u.username, u.avatar_url
       FROM comments c
       JOIN users u ON c.user_id = u.id
       WHERE c.id = ?`,
      [result.id]
    );

    res.status(201).json({ message: 'Comment added.', comment: newComment });
  } catch (error) {
    console.error('Create comment error:', error);
    res.status(500).json({ error: 'Failed to add comment.' });
  }
});

// ==========================================
// FOLLOW & PROFILE ROUTES
// ==========================================

// Toggle Follow
app.post('/api/users/:id/follow', authMiddleware, async (req, res) => {
  const targetUserId = parseInt(req.params.id);
  const currentUserId = req.user.id;

  if (targetUserId === currentUserId) {
    return res.status(400).json({ error: 'You cannot follow yourself.' });
  }

  try {
    // Check if target user exists
    const targetUser = await db.get('SELECT id FROM users WHERE id = ?', [targetUserId]);
    if (!targetUser) {
      return res.status(404).json({ error: 'Target user not found.' });
    }

    // Check if already following
    const existingFollow = await db.get(
      'SELECT id FROM follows WHERE follower_id = ? AND following_id = ?',
      [currentUserId, targetUserId]
    );

    let following = false;
    if (existingFollow) {
      // Unfollow
      await db.run('DELETE FROM follows WHERE follower_id = ? AND following_id = ?', [currentUserId, targetUserId]);
    } else {
      // Follow
      await db.run('INSERT INTO follows (follower_id, following_id) VALUES (?, ?)', [currentUserId, targetUserId]);
      following = true;
    }

    // Get current follower counts
    const { followers_count } = await db.get(
      'SELECT COUNT(*) as followers_count FROM follows WHERE following_id = ?',
      [targetUserId]
    );

    res.json({ following, followers_count });
  } catch (error) {
    console.error('Toggle follow error:', error);
    res.status(500).json({ error: 'Failed to process follow request.' });
  }
});

// Get user profile summary
app.get('/api/users/profile/:username', optionalAuth, async (req, res) => {
  const targetUsername = req.params.username;
  const currentUserId = req.user ? req.user.id : null;

  try {
    const profile = await db.get(
      `SELECT u.id, u.username, u.bio, u.avatar_url, u.created_at,
              (SELECT COUNT(*) FROM posts WHERE user_id = u.id) as posts_count,
              (SELECT COUNT(*) FROM follows WHERE following_id = u.id) as followers_count,
              (SELECT COUNT(*) FROM follows WHERE follower_id = u.id) as following_count,
              CASE WHEN ? IS NOT NULL THEN
                EXISTS(SELECT 1 FROM follows WHERE follower_id = ? AND following_id = u.id)
              ELSE 0 END as is_following
       FROM users u
       WHERE u.username = ?`,
      [currentUserId, currentUserId, targetUsername]
    );

    if (!profile) {
      return res.status(404).json({ error: 'User profile not found.' });
    }

    res.json({ profile });
  } catch (error) {
    console.error('Fetch profile error:', error);
    res.status(500).json({ error: 'Failed to retrieve profile.' });
  }
});

// Get posts for a specific user profile
app.get('/api/users/profile/:username/posts', optionalAuth, async (req, res) => {
  const targetUsername = req.params.username;
  const currentUserId = req.user ? req.user.id : null;

  try {
    const sql = `
      SELECT p.id, p.content, p.image_url, p.created_at, p.user_id,
             u.username, u.avatar_url,
             (SELECT COUNT(*) FROM likes WHERE post_id = p.id) as likes_count,
             (SELECT COUNT(*) FROM comments WHERE post_id = p.id) as comments_count,
             CASE WHEN ? IS NOT NULL THEN
               EXISTS(SELECT 1 FROM likes WHERE post_id = p.id AND user_id = ?)
             ELSE 0 END as has_liked
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE u.username = ?
      ORDER BY p.created_at DESC
    `;
    const posts = await db.all(sql, [currentUserId, currentUserId, targetUsername]);
    res.json({ posts });
  } catch (error) {
    console.error('Fetch user posts error:', error);
    res.status(500).json({ error: 'Failed to retrieve user posts.' });
  }
});

// Update profile bio/avatar
app.put('/api/users/profile', authMiddleware, async (req, res) => {
  const { bio, avatar_url } = req.body;

  try {
    const user = await db.get('SELECT avatar_url FROM users WHERE id = ?', [req.user.id]);
    const finalAvatar = avatar_url && avatar_url.trim() ? avatar_url.trim() : user.avatar_url;

    await db.run(
      'UPDATE users SET bio = ?, avatar_url = ? WHERE id = ?',
      [bio || '', finalAvatar, req.user.id]
    );

    const updatedUser = await db.get(
      'SELECT id, username, bio, avatar_url FROM users WHERE id = ?',
      [req.user.id]
    );

    res.json({ message: 'Profile updated successfully.', user: updatedUser });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

// Get follow suggestions (who to follow)
app.get('/api/users/suggestions', authMiddleware, async (req, res) => {
  const currentUserId = req.user.id;
  try {
    const sql = `
      SELECT id, username, avatar_url, bio
      FROM users
      WHERE id != ? AND id NOT IN (SELECT following_id FROM follows WHERE follower_id = ?)
      ORDER BY RANDOM()
      LIMIT 4
    `;
    const suggestions = await db.all(sql, [currentUserId, currentUserId]);
    res.json({ suggestions });
  } catch (error) {
    console.error('Fetch suggestions error:', error);
    res.status(500).json({ error: 'Failed to retrieve follow suggestions.' });
  }
});

// Catch-all to serve index.html for SPA router (hash fallback)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// Initialize database then start server
db.initDatabase().then(() => {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
});

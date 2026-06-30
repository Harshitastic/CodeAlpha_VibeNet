// ==========================================================================
// VIBENET CLIENT APP
// ==========================================================================

const API_BASE = ''; // Relative path since frontend & backend are co-hosted

// App State
let state = {
  token: localStorage.getItem('vibenet_token') || null,
  currentUser: null,
  currentView: 'feed', // 'feed' or 'profile'
  activeProfileUsername: null,
  activePost: null, // Used for post comments modal
};

// DOM Elements
const authView = document.getElementById('auth-view');
const dashboardView = document.getElementById('dashboard-view');
const authForm = document.getElementById('auth-form');
const authUsernameInput = document.getElementById('auth-username');
const authPasswordInput = document.getElementById('auth-password');
const authBioInput = document.getElementById('auth-bio');
const registerFields = document.getElementById('register-fields');
const authToggleLoginBtn = document.getElementById('toggle-login-btn');
const authToggleRegisterBtn = document.getElementById('toggle-register-btn');
const authSubmitBtn = document.getElementById('auth-submit-btn');
const authErrorMsg = document.getElementById('auth-error-msg');

const navFeedBtn = document.getElementById('nav-feed-btn');
const navProfileBtn = document.getElementById('nav-profile-btn');
const navLogoBtn = document.getElementById('nav-logo-btn');
const logoutBtn = document.getElementById('logout-btn');

const sidebarUsername = document.getElementById('sidebar-username');
const sidebarHandle = document.getElementById('sidebar-handle');
const sidebarUserAvatar = document.getElementById('sidebar-user-avatar');
const sidebarPostBtn = document.getElementById('sidebar-post-btn');

const feedPanel = document.getElementById('feed-panel');
const profilePanel = document.getElementById('profile-panel');
const postsFeedContainer = document.getElementById('posts-feed-container');
const profilePostsContainer = document.getElementById('profile-posts-container');

// Post Creator
const postContentInput = document.getElementById('post-content-input');
const submitPostBtn = document.getElementById('submit-post-btn');
const addImageBtn = document.getElementById('add-image-btn');
const imageUrlDrawer = document.getElementById('image-url-drawer');
const postImageUrlInput = document.getElementById('post-image-url-input');
const confirmImageBtn = document.getElementById('confirm-image-btn');
const mediaPreviewContainer = document.getElementById('media-preview-container');
const mediaPreviewImg = document.getElementById('media-preview-img');
const removePreviewBtn = document.getElementById('remove-preview-btn');

// Profile Panel Elements
const profileAvatar = document.getElementById('profile-avatar');
const profileName = document.getElementById('profile-name');
const profileUsernameHandle = document.getElementById('profile-username-handle');
const profileBio = document.getElementById('profile-bio');
const statPostsCount = document.getElementById('stat-posts-count');
const statFollowersCount = document.getElementById('stat-followers-count');
const statFollowingCount = document.getElementById('stat-following-count');
const editProfileBtn = document.getElementById('edit-profile-btn');
const followUserBtn = document.getElementById('follow-user-btn');

// Edit Profile Modal
const editProfileModal = document.getElementById('edit-profile-modal');
const editProfileForm = document.getElementById('edit-profile-form');
const editBioInput = document.getElementById('edit-bio');
const editAvatarUrlInput = document.getElementById('edit-avatar-url');
const closeProfileModalBtn = document.getElementById('close-profile-modal-btn');
const cancelProfileModalBtn = document.getElementById('cancel-profile-modal-btn');

// Post Details Modal (Comments)
const postDetailsModal = document.getElementById('post-details-modal');
const modalPostContainer = document.getElementById('modal-post-container');
const modalCommentsList = document.getElementById('modal-comments-list');
const modalMyAvatar = document.getElementById('modal-my-avatar');
const addCommentForm = document.getElementById('add-comment-form');
const commentInput = document.getElementById('comment-input');
const closePostModalBtn = document.getElementById('close-post-modal-btn');

// Search & Sidebar Suggestions
const searchInput = document.getElementById('search-input');
const suggestionsContainer = document.getElementById('suggestions-container');

// Auth Mode
let authMode = 'login'; // 'login' or 'register'

// ==========================================
// HELPERS
// ==========================================

// API Fetch wrapper with authentication header inclusion
async function apiRequest(endpoint, method = 'GET', body = null) {
  const headers = {
    'Content-Type': 'application/json',
  };
  if (state.token) {
    headers['Authorization'] = `Bearer ${state.token}`;
  }

  const config = { method, headers };
  if (body) {
    config.body = JSON.stringify(body);
  }

  try {
    const response = await fetch(`${API_BASE}${endpoint}`, config);
    const data = await response.json();
    
    if (response.status === 401) {
      // Unauthorized, token might be expired/invalid
      logout();
      return { error: 'Session expired. Please log in again.' };
    }
    
    if (!response.ok) {
      return { error: data.error || 'Something went wrong.' };
    }
    
    return data;
  } catch (error) {
    console.error('Fetch error:', error);
    return { error: 'Network error. Please try again.' };
  }
}

// Convert UTC DB Timestamp to relative time
function formatRelativeTime(dateString) {
  const date = new Date(dateString.replace(' ', 'T') + 'Z'); // Handle SQLite timestamp format
  const now = new Date();
  const diffMs = now - date;
  
  if (isNaN(diffMs)) return 'just now';

  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHr = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHr / 24);

  if (diffSec < 60) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHr < 24) return `${diffHr}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;

  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

// Show/Hide Errors
function showAuthError(msg) {
  authErrorMsg.textContent = msg;
  authErrorMsg.classList.remove('hidden');
}

function hideAuthError() {
  authErrorMsg.classList.add('hidden');
  authErrorMsg.textContent = '';
}

// Toggle Views
function navigateTo(viewName, additionalParam = null) {
  state.currentView = viewName;
  hideAllModals();

  if (viewName === 'feed') {
    navFeedBtn.classList.add('active');
    navProfileBtn.classList.remove('active');
    feedPanel.classList.remove('hidden');
    profilePanel.classList.add('hidden');
    loadFeed();
  } else if (viewName === 'profile') {
    navFeedBtn.classList.remove('active');
    if (additionalParam === state.currentUser.username) {
      navProfileBtn.classList.add('active');
    } else {
      navProfileBtn.classList.remove('active');
    }
    feedPanel.classList.add('hidden');
    profilePanel.classList.remove('hidden');
    state.activeProfileUsername = additionalParam || state.currentUser.username;
    loadUserProfile(state.activeProfileUsername);
  }
}

function hideAllModals() {
  editProfileModal.classList.add('hidden');
  postDetailsModal.classList.add('hidden');
}

// ==========================================
// AUTHENTICATION LOGIC
// ==========================================

function updateAuthMode(mode) {
  authMode = mode;
  hideAuthError();
  if (mode === 'login') {
    authToggleLoginBtn.classList.add('active-tab');
    authToggleRegisterBtn.classList.remove('active-tab');
    registerFields.classList.add('hidden');
    authSubmitBtn.textContent = 'Sign In';
  } else {
    authToggleLoginBtn.classList.remove('active-tab');
    authToggleRegisterBtn.classList.add('active-tab');
    registerFields.classList.remove('hidden');
    authSubmitBtn.textContent = 'Create Account';
  }
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  hideAuthError();

  const username = authUsernameInput.value.trim();
  const password = authPasswordInput.value;
  const bio = authBioInput.value.trim();

  let data;
  if (authMode === 'login') {
    data = await apiRequest('/api/auth/login', 'POST', { username, password });
  } else {
    data = await apiRequest('/api/auth/register', 'POST', { username, password, bio });
  }

  if (data.error) {
    showAuthError(data.error);
    return;
  }

  // Success
  state.token = data.token;
  state.currentUser = data.user;
  localStorage.setItem('vibenet_token', data.token);

  // Clear inputs
  authUsernameInput.value = '';
  authPasswordInput.value = '';
  authBioInput.value = '';

  initializeDashboard();
}

async function verifyAuthToken() {
  if (!state.token) {
    showAuthScreen();
    return;
  }

  const data = await apiRequest('/api/auth/me');
  if (data.error || !data.user) {
    logout();
    return;
  }

  state.currentUser = data.user;
  initializeDashboard();
}

function showAuthScreen() {
  authView.classList.remove('hidden');
  dashboardView.classList.add('hidden');
  updateAuthMode('login');
}

function logout() {
  state.token = null;
  state.currentUser = null;
  localStorage.removeItem('vibenet_token');
  showAuthScreen();
}

function initializeDashboard() {
  authView.classList.add('hidden');
  dashboardView.classList.remove('hidden');
  
  // Set user stats in sidebar
  sidebarUsername.textContent = state.currentUser.username;
  sidebarHandle.textContent = `@${state.currentUser.username}`;
  sidebarUserAvatar.src = state.currentUser.avatar_url;
  
  // Post Creator Setup
  document.getElementById('creator-avatar').src = state.currentUser.avatar_url;
  modalMyAvatar.src = state.currentUser.avatar_url;

  // Navigate to feed by default
  navigateTo('feed');
  loadFollowSuggestions();
}

// ==========================================
// FEED & POST CREATION LOGIC
// ==========================================

async function loadFeed() {
  postsFeedContainer.innerHTML = '<div class="loading-spinner"><div class="spinner"></div></div>';
  
  const data = await apiRequest('/api/posts');
  if (data.error) {
    postsFeedContainer.innerHTML = `<p class="empty-text">${data.error}</p>`;
    return;
  }

  renderPosts(data.posts, postsFeedContainer);
}

function renderPosts(posts, container) {
  if (!posts || posts.length === 0) {
    container.innerHTML = '<p class="empty-text">No posts here yet. Start the conversation!</p>';
    return;
  }

  container.innerHTML = '';
  posts.forEach(post => {
    const postCard = document.createElement('article');
    postCard.className = 'post-card glass';
    postCard.dataset.postId = post.id;

    // Optional post image HTML
    const imageHtml = post.image_url 
      ? `<img src="${post.image_url}" alt="Post Image" class="post-image" onclick="openPostDetails(${post.id})">`
      : '';

    // Delete button (only for current user's posts)
    const deleteBtnHtml = post.user_id === state.currentUser.id
      ? `<button class="btn-icon btn-delete" onclick="handleDeletePost(${post.id})" title="Delete post">
           <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
         </button>`
      : '';

    postCard.innerHTML = `
      <div class="post-header">
        <div class="post-author-info" onclick="navigateTo('profile', '${post.username}')">
          <img src="${post.avatar_url}" alt="${post.username} Avatar" class="avatar-sm">
          <div class="post-author-details">
            <span class="author-name">${post.username}</span>
            <span class="post-time">${formatRelativeTime(post.created_at)}</span>
          </div>
        </div>
        ${deleteBtnHtml}
      </div>
      
      <div class="post-content" onclick="openPostDetails(${post.id})">
        <p>${escapeHTML(post.content)}</p>
      </div>
      
      ${imageHtml}
      
      <div class="post-footer">
        <button class="action-btn like-btn ${post.has_liked ? 'liked' : ''}" onclick="handleLikeToggle(${post.id}, this)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
          <span class="like-count">${post.likes_count}</span>
        </button>
        
        <button class="action-btn comment-btn" onclick="openPostDetails(${post.id})">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          <span class="comment-count">${post.comments_count}</span>
        </button>
      </div>
    `;

    container.appendChild(postCard);
  });
}

// Create new post
async function handleCreatePost() {
  const content = postContentInput.value.trim();
  const image_url = postImageUrlInput.value.trim();

  if (!content) return;

  submitPostBtn.disabled = true;
  submitPostBtn.textContent = 'Posting...';

  const data = await apiRequest('/api/posts', 'POST', { content, image_url: image_url || null });
  
  submitPostBtn.disabled = false;
  submitPostBtn.textContent = 'Post';

  if (data.error) {
    alert(data.error);
    return;
  }

  // Clear creators inputs and previews
  postContentInput.value = '';
  postImageUrlInput.value = '';
  imageUrlDrawer.classList.add('hidden');
  mediaPreviewContainer.classList.add('hidden');
  mediaPreviewImg.src = '';

  // Prepend to Feed or Profile if active
  if (state.currentView === 'feed') {
    loadFeed();
  } else if (state.currentView === 'profile' && state.activeProfileUsername === state.currentUser.username) {
    loadUserProfile(state.currentUser.username);
  }
}

async function handleDeletePost(postId) {
  if (!confirm('Are you sure you want to delete this post?')) return;

  const data = await apiRequest(`/api/posts/${postId}`, 'DELETE');
  if (data.error) {
    alert(data.error);
    return;
  }

  // Refresh current view
  if (state.currentView === 'feed') {
    loadFeed();
  } else {
    loadUserProfile(state.activeProfileUsername);
  }
  
  if (!postDetailsModal.classList.contains('hidden') && state.activePost && state.activePost.id === postId) {
    hideAllModals();
  }
}

// ==========================================
// LIKES & FOLLOW LOGIC
// ==========================================

async function handleLikeToggle(postId, btnEl) {
  // Optimistic UI updates
  const countEl = btnEl.querySelector('.like-count');
  let currentCount = parseInt(countEl.textContent);
  
  if (btnEl.classList.contains('liked')) {
    btnEl.classList.remove('liked');
    countEl.textContent = currentCount - 1;
  } else {
    btnEl.classList.add('liked');
    countEl.textContent = currentCount + 1;
  }

  // Server Request
  const data = await apiRequest(`/api/posts/${postId}/like`, 'POST');
  if (data.error) {
    // Revert UI on error
    if (btnEl.classList.contains('liked')) {
      btnEl.classList.remove('liked');
      countEl.textContent = currentCount - 1;
    } else {
      btnEl.classList.add('liked');
      countEl.textContent = currentCount + 1;
    }
    return;
  }

  // Keep correct value
  countEl.textContent = data.likes_count;
  if (data.liked) {
    btnEl.classList.add('liked');
  } else {
    btnEl.classList.remove('liked');
  }
}

async function handleFollowToggle(targetUserId, btnEl) {
  const isFollowing = btnEl.textContent.trim() === 'Following';
  
  // Optimistic UI updates
  if (isFollowing) {
    btnEl.textContent = 'Follow';
    btnEl.className = 'btn-primary';
  } else {
    btnEl.textContent = 'Following';
    btnEl.className = 'btn-secondary';
  }

  const data = await apiRequest(`/api/users/${targetUserId}/follow`, 'POST');
  if (data.error) {
    // Revert UI on error
    if (isFollowing) {
      btnEl.textContent = 'Following';
      btnEl.className = 'btn-secondary';
    } else {
      btnEl.textContent = 'Follow';
      btnEl.className = 'btn-primary';
    }
    return;
  }

  // Set official result
  if (data.following) {
    btnEl.textContent = 'Following';
    btnEl.className = 'btn-secondary';
  } else {
    btnEl.textContent = 'Follow';
    btnEl.className = 'btn-primary';
  }

  // If we are currently looking at this user's profile view, refresh counts
  if (state.currentView === 'profile' && state.activeProfileUsername) {
    loadUserProfile(state.activeProfileUsername);
  }
  loadFollowSuggestions();
}

// ==========================================
// USER PROFILE LOGIC
// ==========================================

async function loadUserProfile(username) {
  profilePostsContainer.innerHTML = '<div class="loading-spinner"><div class="spinner"></div></div>';
  
  // Get profile detail
  const profileData = await apiRequest(`/api/users/profile/${username}`);
  if (profileData.error) {
    profilePostsContainer.innerHTML = `<p class="empty-text">${profileData.error}</p>`;
    return;
  }

  const p = profileData.profile;
  profileAvatar.src = p.avatar_url;
  profileName.textContent = p.username; // Fallback username
  profileUsernameHandle.textContent = `@${p.username}`;
  profileBio.textContent = p.bio || 'No bio yet. Introduce yourself!';

  statPostsCount.textContent = p.posts_count;
  statFollowersCount.textContent = p.followers_count;
  statFollowingCount.textContent = p.following_count;

  // Render Action buttons
  if (p.id === state.currentUser.id) {
    editProfileBtn.classList.remove('hidden');
    followUserBtn.classList.add('hidden');
  } else {
    editProfileBtn.classList.add('hidden');
    followUserBtn.classList.remove('hidden');
    followUserBtn.textContent = p.is_following ? 'Following' : 'Follow';
    followUserBtn.className = p.is_following ? 'btn-secondary' : 'btn-primary';
    // Bind click
    followUserBtn.onclick = () => handleFollowToggle(p.id, followUserBtn);
  }

  // Load profile posts
  const postsData = await apiRequest(`/api/users/profile/${username}/posts`);
  if (postsData.error) {
    profilePostsContainer.innerHTML = `<p class="empty-text">${postsData.error}</p>`;
    return;
  }

  renderPosts(postsData.posts, profilePostsContainer);
}

// Edit Profile Submit
async function handleEditProfileSubmit(e) {
  e.preventDefault();
  const bio = editBioInput.value.trim();
  const avatar_url = editAvatarUrlInput.value.trim();

  const data = await apiRequest('/api/users/profile', 'PUT', { bio, avatar_url });
  if (data.error) {
    alert(data.error);
    return;
  }

  // Update profile
  state.currentUser = data.user;
  sidebarUserAvatar.src = data.user.avatar_url;
  document.getElementById('creator-avatar').src = data.user.avatar_url;
  modalMyAvatar.src = data.user.avatar_url;

  editProfileModal.classList.add('hidden');
  loadUserProfile(state.currentUser.username);
}

// ==========================================
// COMMENTS & MODAL VIEW LOGIC
// ==========================================

async function openPostDetails(postId) {
  // Fetch detailed comments
  postDetailsModal.classList.remove('hidden');
  modalCommentsList.innerHTML = '<div class="loading-spinner"><div class="spinner"></div></div>';
  modalPostContainer.innerHTML = '';
  commentInput.value = '';

  // Get full posts list to find this post details or fetch individually (we will locate in current views render)
  // Let's query db for single post
  const feedPosts = state.currentView === 'feed' ? postsFeedContainer : profilePostsContainer;
  const originalCard = feedPosts.querySelector(`[data-post-id="${postId}"]`);
  
  if (originalCard) {
    // Clone post card structure inside the modal (minus deleting or clicking event)
    const clonedCard = originalCard.cloneNode(true);
    // Remove onClick attributes to prevent clicking inside modal triggering loops
    clonedCard.removeAttribute('onclick');
    clonedCard.querySelectorAll('[onclick]').forEach(el => el.removeAttribute('onclick'));
    
    // Add event handlers directly
    clonedCard.querySelector('.like-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      handleLikeToggle(postId, clonedCard.querySelector('.like-btn'));
      // Sync like counts in background with feed card if available
      const mainCardLikeBtn = originalCard.querySelector('.like-btn');
      if (mainCardLikeBtn) {
        handleLikeToggle(postId, mainCardLikeBtn);
      }
    });

    clonedCard.querySelector('.comment-btn').style.cursor = 'default';

    modalPostContainer.appendChild(clonedCard);
  } else {
    modalPostContainer.innerHTML = '<p class="empty-text">Post details unavailable.</p>';
  }

  state.activePost = { id: postId };

  const data = await apiRequest(`/api/posts/${postId}/comments`);
  if (data.error) {
    modalCommentsList.innerHTML = `<p class="empty-text">${data.error}</p>`;
    return;
  }

  renderComments(data.comments);
}

function renderComments(comments) {
  if (!comments || comments.length === 0) {
    modalCommentsList.innerHTML = '<p class="empty-text">No comments yet. Write the first response!</p>';
    return;
  }

  modalCommentsList.innerHTML = '';
  comments.forEach(c => {
    const commentCard = document.createElement('div');
    commentCard.className = 'comment-card';
    
    commentCard.innerHTML = `
      <img src="${c.avatar_url}" alt="${c.username} Avatar" class="avatar-sm" onclick="navigateToProfile('${c.username}')">
      <div class="comment-body">
        <div class="comment-author-row">
          <span class="comment-username" onclick="navigateToProfile('${c.username}')">${c.username}</span>
          <span class="comment-time">${formatRelativeTime(c.created_at)}</span>
        </div>
        <p class="comment-text">${escapeHTML(c.content)}</p>
      </div>
    `;
    modalCommentsList.appendChild(commentCard);
  });
}

function navigateToProfile(username) {
  hideAllModals();
  navigateTo('profile', username);
}

async function handleCommentSubmit(e) {
  e.preventDefault();
  if (!state.activePost) return;

  const content = commentInput.value.trim();
  if (!content) return;

  const postId = state.activePost.id;
  const submitBtn = addCommentForm.querySelector('button[type="submit"]');
  submitBtn.disabled = true;

  const data = await apiRequest(`/api/posts/${postId}/comments`, 'POST', { content });
  submitBtn.disabled = false;

  if (data.error) {
    alert(data.error);
    return;
  }

  commentInput.value = '';

  // Append new comment
  const emptyText = modalCommentsList.querySelector('.empty-text');
  if (emptyText) emptyText.remove();

  const commentCard = document.createElement('div');
  commentCard.className = 'comment-card';
  commentCard.innerHTML = `
    <img src="${data.comment.avatar_url}" alt="${data.comment.username} Avatar" class="avatar-sm" onclick="navigateToProfile('${data.comment.username}')">
    <div class="comment-body">
      <div class="comment-author-row">
        <span class="comment-username" onclick="navigateToProfile('${data.comment.username}')">${data.comment.username}</span>
        <span class="comment-time">${formatRelativeTime(data.comment.created_at)}</span>
      </div>
      <p class="comment-text">${escapeHTML(data.comment.content)}</p>
    </div>
  `;
  modalCommentsList.appendChild(commentCard);

  // Scroll to bottom of modal scroll pane
  const scrollPane = document.querySelector('.modal-body-scrollable');
  scrollPane.scrollTop = scrollPane.scrollHeight;

  // Update counts on post list cards in main layout
  const feedCard = document.querySelector(`.posts-feed [data-post-id="${postId}"]`);
  if (feedCard) {
    const commentCountEl = feedCard.querySelector('.comment-count');
    if (commentCountEl) {
      commentCountEl.textContent = parseInt(commentCountEl.textContent) + 1;
    }
  }

  // Update comment counter in details view
  const modalCommentCountEl = modalPostContainer.querySelector('.comment-count');
  if (modalCommentCountEl) {
    modalCommentCountEl.textContent = parseInt(modalCommentCountEl.textContent) + 1;
  }
}

// ==========================================
// SUGGESTIONS & SEARCH LOGIC
// ==========================================

async function loadFollowSuggestions() {
  const data = await apiRequest('/api/users/suggestions');
  if (data.error || !data.suggestions || data.suggestions.length === 0) {
    suggestionsContainer.innerHTML = '<p class="empty-text">No suggestions available.</p>';
    return;
  }

  suggestionsContainer.innerHTML = '';
  data.suggestions.forEach(user => {
    const card = document.createElement('div');
    card.className = 'suggestion-card';
    
    card.innerHTML = `
      <div class="suggestion-user-info" onclick="navigateTo('profile', '${user.username}')">
        <img src="${user.avatar_url}" alt="${user.username} Avatar" class="avatar-sm">
        <div class="suggestion-details">
          <span>${user.username}</span>
          <p>${escapeHTML(user.bio || 'New User')}</p>
        </div>
      </div>
      <button class="btn-primary btn-small" id="suggest-follow-${user.id}">Follow</button>
    `;

    card.querySelector(`#suggest-follow-${user.id}`).addEventListener('click', (e) => {
      e.stopPropagation();
      handleFollowToggle(user.id, e.target);
    });

    suggestionsContainer.appendChild(card);
  });
}

// Setup User Search input
let searchTimeout;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimeout);
  
  const query = searchInput.value.trim();
  if (query.length < 1) return;

  searchTimeout = setTimeout(async () => {
    const data = await apiRequest(`/api/users/profile/${query}`);
    if (!data.error && data.profile) {
      navigateTo('profile', query);
      searchInput.value = '';
    }
  }, 800); // 800ms debounce
});

// Helper: Escape HTML to prevent XSS
function escapeHTML(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ==========================================
// INITIALIZERS & BINDERS
// ==========================================

// Auth toggle tabs
authToggleLoginBtn.addEventListener('click', () => updateAuthMode('login'));
authToggleRegisterBtn.addEventListener('click', () => updateAuthMode('register'));

// Auth form submit
authForm.addEventListener('submit', handleAuthSubmit);

// Navigation tabs
navFeedBtn.addEventListener('click', () => navigateTo('feed'));
navProfileBtn.addEventListener('click', () => navigateTo('profile', state.currentUser.username));
navLogoBtn.addEventListener('click', () => navigateTo('feed'));
logoutBtn.addEventListener('click', logout);

// Post Creator listeners
submitPostBtn.addEventListener('click', handleCreatePost);
addImageBtn.addEventListener('click', () => imageUrlDrawer.classList.toggle('hidden'));
confirmImageBtn.addEventListener('click', () => {
  const url = postImageUrlInput.value.trim();
  if (url) {
    mediaPreviewImg.src = url;
    mediaPreviewContainer.classList.remove('hidden');
    imageUrlDrawer.classList.add('hidden');
  }
});
removePreviewBtn.addEventListener('click', () => {
  postImageUrlInput.value = '';
  mediaPreviewImg.src = '';
  mediaPreviewContainer.classList.add('hidden');
});

// New Post trigger left-sidebar button (Scrolls to top & focuses input in feed)
sidebarPostBtn.addEventListener('click', () => {
  navigateTo('feed');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  postContentInput.focus();
});

// Edit Profile Modals
editProfileBtn.addEventListener('click', () => {
  editProfileModal.classList.remove('hidden');
  editBioInput.value = state.currentUser.bio || '';
  editAvatarUrlInput.value = state.currentUser.avatar_url || '';
});
closeProfileModalBtn.addEventListener('click', () => editProfileModal.classList.add('hidden'));
cancelProfileModalBtn.addEventListener('click', () => editProfileModal.classList.add('hidden'));
editProfileForm.addEventListener('submit', handleEditProfileSubmit);

// Post details Modals
closePostModalBtn.addEventListener('click', () => postDetailsModal.classList.add('hidden'));
addCommentForm.addEventListener('submit', handleCommentSubmit);

// Click outside modal triggers close
window.addEventListener('click', (e) => {
  if (e.target === editProfileModal) editProfileModal.classList.add('hidden');
  if (e.target === postDetailsModal) postDetailsModal.classList.add('hidden');
});

// Expose routing helpers globally so they can be triggered from inline HTML
window.navigateTo = navigateTo;
window.openPostDetails = openPostDetails;
window.handleDeletePost = handleDeletePost;
window.handleLikeToggle = handleLikeToggle;
window.handleFollowToggle = handleFollowToggle;
window.navigateToProfile = navigateToProfile;

// Bootstrap
window.addEventListener('DOMContentLoaded', verifyAuthToken);

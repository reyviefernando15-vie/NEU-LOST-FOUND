// ====== SUPABASE CONFIG: palitan ng galing sa Project Settings > API ======
const SUPABASE_URL = 'https://xuaptwbnghxhbufzyyin.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_7VircjOeBDbtOthPjTgslw_kjhIbtJE';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const toUser = r => ({ id: r.id, fullName: r.full_name, email: r.email, role: r.role, contactNumber: r.contact_number || '' });
const toItem = r => ({ id: r.id, title: r.title, type: r.type, category: r.category, location: r.location, date: r.date,
    dateReported: r.date_reported, description: r.description, contact: r.contact, image: r.image, status: r.status,
    reportedByUserId: r.reported_by_user_id, reportStatus: r.report_status, reviewedByAdminId: r.reviewed_by_admin_id,
    storageStatus: r.storage_status, archivedAt: r.archived_at });
const toClaim = r => ({ claimId: r.claim_id, itemId: r.item_id, claimantUserId: r.claimant_user_id,
    proofDescription: r.proof_description, status: r.status, reviewedByAdminId: r.reviewed_by_admin_id, claimDate: r.claim_date,
    claimantName: r.claimant_name, studentIdNumber: r.student_id_number, claimantContact: r.claimant_contact, idPhotoPath: r.id_photo_path });

let users = [];
let items = [];
let claims = [];
let deletionHistory = [];
let currentUser = null;
let selectedItemId = null;
let adminPanelOpen = false;
let statsResetAt = null;
let activeModalIds = [];
let confirmDialogResolver = null;
const modalReturnFocus = new Map();
const uploadPreviewUrls = new Map();

const ITEM_EXPORT_COLUMNS = [
    'id', 'title', 'type', 'category', 'location', 'date', 'date_reported',
    'description', 'contact', 'status', 'report_status', 'storage_status', 'archived_at'
];
const CLAIM_EXPORT_COLUMNS = [
    'claim_id', 'item_id', 'item_title', 'claimant_name', 'claimant_contact',
    'proof_description', 'status', 'claim_date'
];
const DELETION_EXPORT_COLUMNS = [
    'title', 'item_type', 'category', 'claims_deleted', 'deleted_by_name', 'deleted_at'
];
const MAX_UPLOAD_SIZE = 10 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALL_EXPORT_COLUMNS = [
    'record_type',
    ...new Set([...ITEM_EXPORT_COLUMNS, ...CLAIM_EXPORT_COLUMNS, ...DELETION_EXPORT_COLUMNS])
];

document.addEventListener('DOMContentLoaded', async () => {
    initializeUI();
    document.getElementById('form-date').value = getCurrentLocalDateTime();
    const { data: { session } } = await sb.auth.getSession();
    if (session) await loadProfile(session.user.id);
    updateAccountControls();
    await loadData();
});

function initializeUI() {
    try {
        const savedTheme = localStorage.getItem('neu-lost-found-theme');
        if (savedTheme === 'light' || savedTheme === 'dark') {
            document.documentElement.dataset.theme = savedTheme;
        }
    } catch (error) {
        console.warn('Theme preference could not be loaded:', error);
    }
    updateThemeToggle();

    document.addEventListener('keydown', handleModalKeydown);
    document.addEventListener('click', event => {
        if (event.target.classList.contains('modal-backdrop')) {
            closeTopModal();
        }
        if (event.target.closest('#nav-actions button')) {
            closeMobileMenu();
        }
    });
    window.addEventListener('scroll', () => {
        document.querySelector('.navbar').classList.toggle('is-scrolled', window.scrollY > 4);
    }, { passive: true });

    const noticeDismissed = (() => {
        try {
            return localStorage.getItem('neu-lost-found-notice-dismissed') === 'true';
        } catch (error) {
            console.warn('Notice preference could not be loaded:', error);
            return false;
        }
    })();
    if (noticeDismissed) document.getElementById('report-notice').classList.add('hidden');

}

function toggleTheme() {
    const currentTheme = document.documentElement.dataset.theme ||
        (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.dataset.theme = currentTheme === 'dark' ? 'light' : 'dark';
    try {
        localStorage.setItem('neu-lost-found-theme', document.documentElement.dataset.theme);
    } catch (error) {
        console.warn('Theme preference could not be saved:', error);
    }
    updateThemeToggle();
}

function updateThemeToggle() {
    const button = document.getElementById('theme-toggle');
    if (!button) return;
    const isDark = document.documentElement.dataset.theme === 'dark' ||
        (!document.documentElement.dataset.theme && window.matchMedia('(prefers-color-scheme: dark)').matches);
    button.setAttribute('aria-label', `Switch to ${isDark ? 'light' : 'dark'} mode`);
    button.querySelector('i').className = `fa-solid ${isDark ? 'fa-sun' : 'fa-moon'}`;
}

function toggleMobileMenu() {
    const isOpen = document.getElementById('nav-actions').classList.toggle('is-open');
    const button = document.getElementById('nav-menu-toggle');
    button.setAttribute('aria-expanded', String(isOpen));
    button.setAttribute('aria-label', isOpen ? 'Close navigation menu' : 'Open navigation menu');
    button.querySelector('i').className = `fa-solid ${isOpen ? 'fa-xmark' : 'fa-bars'}`;
}

function closeMobileMenu() {
    const actions = document.getElementById('nav-actions');
    const button = document.getElementById('nav-menu-toggle');
    if (!actions || !button) return;
    actions.classList.remove('is-open');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-label', 'Open navigation menu');
    button.querySelector('i').className = 'fa-solid fa-bars';
}

function dismissReportNotice() {
    document.getElementById('report-notice').classList.add('hidden');
    try {
        localStorage.setItem('neu-lost-found-notice-dismissed', 'true');
    } catch (error) {
        console.warn('Notice preference could not be saved:', error);
    }
}

function togglePasswordVisibility(inputId, button) {
    const input = document.getElementById(inputId);
    const visible = input.type === 'password';
    input.type = visible ? 'text' : 'password';
    button.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    button.setAttribute('aria-pressed', String(visible));
    button.querySelector('i').className = `fa-regular ${visible ? 'fa-eye-slash' : 'fa-eye'}`;
}

function validateNeuEmail() {
    const input = document.getElementById('register-email');
    const error = document.getElementById('register-email-error');
    const value = input.value.trim().toLowerCase();
    const valid = value === '' || /^[^\s@]+@neu\.edu\.ph$/.test(value);
    input.setCustomValidity(valid ? '' : 'Use your @neu.edu.ph email address.');
    error.textContent = valid || value === '' ? '' : 'Please use your official @neu.edu.ph email address.';
    input.setAttribute('aria-invalid', String(!valid));
}

function updatePasswordHint() {
    const password = document.getElementById('register-password').value;
    const hint = document.getElementById('register-password-hint');
    const valid = password.length >= 8;
    hint.textContent = password.length
        ? `${password.length} characters${valid ? ' — looks good.' : ` — ${8 - password.length} more needed.`}`
        : 'Use at least 8 characters.';
    hint.classList.toggle('is-valid', valid);
}

function handleUploadDragOver(event) {
    event.preventDefault();
    event.currentTarget.classList.add('is-dragging');
}

function handleUploadDragLeave(event) {
    if (!event.currentTarget.contains(event.relatedTarget)) {
        event.currentTarget.classList.remove('is-dragging');
    }
}

function handleUploadDrop(event, inputId, previewId) {
    event.preventDefault();
    event.currentTarget.classList.remove('is-dragging');
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    const input = document.getElementById(inputId);
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    if (!input.onchange) previewUpload({ target: input }, previewId);
}

function previewUpload(event, previewId) {
    const input = event.target;
    const file = input.files?.[0];
    const preview = document.getElementById(previewId);
    if (!file) {
        clearUploadPreview(previewId);
        return;
    }
    if (!isAllowedImageFile(file)) {
        input.value = '';
        clearUploadPreview(previewId);
        toast('Choose a JPEG, PNG, or WebP image.', 'error');
        return;
    }
    if (file.size > MAX_UPLOAD_SIZE) {
        input.value = '';
        clearUploadPreview(previewId);
        toast('The photo must be 10 MB or smaller.', 'error');
        return;
    }
    clearUploadPreview(previewId);
    const url = URL.createObjectURL(file);
    uploadPreviewUrls.set(previewId, url);
    preview.querySelector('img').src = url;
    preview.querySelector('.upload-file-name').textContent = file.name;
    preview.querySelector('.upload-file-size').textContent = `${(file.size / (1024 * 1024)).toFixed(2)} MB`;
    preview.classList.remove('hidden');
}

function clearUploadPreview(previewId) {
    const preview = document.getElementById(previewId);
    const url = uploadPreviewUrls.get(previewId);
    if (url) URL.revokeObjectURL(url);
    uploadPreviewUrls.delete(previewId);
    preview.querySelector('img').removeAttribute('src');
    preview.querySelector('.upload-file-name').textContent = '';
    preview.querySelector('.upload-file-size').textContent = '';
    preview.classList.add('hidden');
}

function removeUploadPreview(inputId, previewId) {
    document.getElementById(inputId).value = '';
    clearUploadPreview(previewId);
}

function showAdminTab(name) {
    const tabs = ['reports', 'claims', 'inventory'];
    if (!tabs.includes(name)) return;
    tabs.forEach(tab => {
        const selected = tab === name;
        document.getElementById(`admin-tab-${tab}`).classList.toggle('is-active', selected);
        document.getElementById(`admin-tab-${tab}`).setAttribute('aria-selected', String(selected));
        document.getElementById(`admin-tabpanel-${tab}`).classList.toggle('hidden', !selected);
        document.getElementById(`admin-tabpanel-${tab}`).hidden = !selected;
    });
}

function showModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modalReturnFocus.set(id, document.activeElement);
    modal.classList.remove('hidden');
    if (!activeModalIds.includes(id)) activeModalIds.push(id);
    document.body.classList.add('modal-open');
    const focusable = getModalFocusableElements(modal);
    (focusable[0] || modal.querySelector('[role="dialog"]')).focus();
}

function hideModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.add('hidden');
    activeModalIds = activeModalIds.filter(activeId => activeId !== id);
    document.body.classList.toggle('modal-open', activeModalIds.length > 0);
    const returnFocus = modalReturnFocus.get(id);
    modalReturnFocus.delete(id);
    if (returnFocus?.isConnected && !returnFocus.closest('.modal-backdrop.hidden')) returnFocus.focus();
}

function getModalFocusableElements(modal) {
    return [...modal.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
        .filter(element => !element.closest('.hidden') && element.getAttribute('aria-hidden') !== 'true');
}

function handleModalKeydown(event) {
    const id = activeModalIds[activeModalIds.length - 1];
    if (!id) return;
    if (event.key === 'Escape') {
        event.preventDefault();
        closeTopModal();
        return;
    }
    if (event.key !== 'Tab') return;
    const modal = document.getElementById(id);
    const focusable = getModalFocusableElements(modal);
    if (!focusable.length) {
        event.preventDefault();
        modal.querySelector('[role="dialog"]').focus();
        return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
    }
}

function closeTopModal() {
    const id = activeModalIds[activeModalIds.length - 1];
    if (id === 'confirm-modal') {
        resolveConfirmDialog(false);
    } else if (id === 'report-modal') {
        closeReportModal();
    } else if (id === 'detail-modal') {
        closeDetailModal();
    } else if (id === 'activity-modal') {
        closeActivityModal();
    } else if (id === 'claim-id-lightbox') {
        closeClaimIdLightbox();
    }
}

function confirmDialog(message) {
    if (confirmDialogResolver) resolveConfirmDialog(false);
    document.getElementById('confirm-message').textContent = message;
    showModal('confirm-modal');
    return new Promise(resolve => {
        confirmDialogResolver = resolve;
    });
}

function resolveConfirmDialog(confirmed) {
    if (!confirmDialogResolver) return;
    const resolve = confirmDialogResolver;
    confirmDialogResolver = null;
    hideModal('confirm-modal');
    resolve(Boolean(confirmed));
}

async function loadProfile(userId) {
    const { data, error } = await sb.from('profiles').select('*').eq('id', userId).single();
    if (error) { console.error(error); currentUser = null; return; }
    currentUser = toUser(data);
}

async function loadData() {
    const grid = document.getElementById('items-grid');
    grid.setAttribute('aria-busy', 'true');
    if (items.length === 0 && grid.children.length === 0) renderLoadingSkeletons();
    const [itemsRes, stubsRes, claimsRes, usersRes] = await Promise.all([
        sb.from('items').select('*').order('date_reported', { ascending: false }),
        sb.rpc('pending_claim_item_ids'),
        currentUser ? sb.from('claims').select('*') : { data: [] },
        currentUser ? sb.from('profiles').select('*') : { data: [] }
    ]);
    const failed = [itemsRes, stubsRes, claimsRes, usersRes].find(r => r.error);
    if (failed) {
        console.error(failed.error);
        const grid = document.getElementById('items-grid');
        grid.replaceChildren();
        grid.setAttribute('aria-busy', 'false');
        document.getElementById('items-load-error').classList.remove('hidden');
        toast('Could not load data from Supabase: ' + failed.error.message);
        await loadAdminStats();
        return;
    }
    items = itemsRes.data.map(toItem);
    users = usersRes.data.map(toUser);
    const realClaims = claimsRes.data.map(toClaim);
    // non-admins only see their own claims; stubs just mark items that have a pending claim
    const stubs = stubsRes.data
        .filter(id => !realClaims.some(c => c.itemId === id && c.status === 'Pending'))
        .map(id => ({ claimId: 'pending-' + id, itemId: id, claimantUserId: null, status: 'Pending' }));
    claims = [...realClaims, ...stubs];
    renderItems();
    await loadAdminStats();
    if (adminPanelOpen) renderAdminConsole();
}

async function loadAdminStats() {
    statsResetAt = null;
    if (currentUser?.role === 'admin') {
        const { data } = await sb.from('app_settings').select('value').eq('key', 'stats_reset_at').maybeSingle();
        statsResetAt = data?.value || null;
    }
    updateStatistics();
    updateAdminBadge();
}

async function finishWrite(res) {
    if (res.error) {
        console.error(res.error);
        toast('Database error: ' + res.error.message);
        await loadData();
        return false;
    }
    await loadData();
    return true;
}

function getCurrentLocalDateTime() {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    return now.toISOString().slice(0, 16);
}

function getHttpUrl(value) {
    if (!value) return '';
    try {
        const url = new URL(value);
        return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
    } catch {
        return '';
    }
}

function isAllowedImageFile(file) {
    return Boolean(file && ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase()));
}

function getImageExtension(mimeType) {
    return ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' })[mimeType.toLowerCase()];
}

function formatItemDate(value) {
    if (!value || !value.includes('T')) return value || 'Date not provided';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function formatRelativeDate(value) {
    const timestamp = new Date(value).getTime();
    if (!Number.isFinite(timestamp)) return formatItemDate(value);
    const seconds = (timestamp - Date.now()) / 1000;
    const units = [
        ['year', 31536000],
        ['month', 2592000],
        ['week', 604800],
        ['day', 86400],
        ['hour', 3600],
        ['minute', 60]
    ];
    const [unit, divisor] = units.find(([, size]) => Math.abs(seconds) >= size) || ['minute', 60];
    return new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(Math.round(seconds / divisor), unit);
}

function openAuthModal() {
    showLogin();
    document.getElementById('login-page').classList.remove('hidden');
    document.getElementById('app-shell').classList.add('hidden');
    document.getElementById('login-email').focus();
}

function closeAuthModal() {
    if (currentUser) {
        document.getElementById('login-page').classList.add('hidden');
        document.getElementById('app-shell').classList.remove('hidden');
        document.getElementById('login-password').value = '';
        document.getElementById('register-password').value = '';
    }
}

function showLogin() {
    document.getElementById('auth-title').textContent = 'Welcome back';
    document.getElementById('auth-subtitle').textContent = 'Sign in to your NEU account to continue.';
    document.getElementById('login-form').classList.remove('hidden');
    document.getElementById('register-form').classList.add('hidden');
    document.getElementById('login-email').focus();
}

function showRegistration() {
    document.getElementById('auth-title').textContent = 'Create your account';
    document.getElementById('auth-subtitle').textContent = 'Register with your official NEU email to get started.';
    document.getElementById('login-form').classList.add('hidden');
    document.getElementById('register-form').classList.remove('hidden');
    document.getElementById('register-name').focus();
}

async function withSubmitLoading(event, action) {
    const button = event.submitter;
    if (button) return runButtonAction(button, action);
    await action();
}

async function runButtonAction(button, action) {
    if (button.disabled) return;
    button.disabled = true;
    button.dataset.actionRunning = 'true';
    button.dataset.disabledAfterAction = 'false';
    button.classList.add('is-loading');
    button.setAttribute('aria-busy', 'true');
    try {
        await action();
    } finally {
        button.disabled = button.dataset.disabledAfterAction === 'true';
        delete button.dataset.actionRunning;
        delete button.dataset.disabledAfterAction;
        button.classList.remove('is-loading');
        button.removeAttribute('aria-busy');
    }
}

function setButtonDisabled(button, disabled) {
    if (button.dataset.actionRunning === 'true') {
        button.dataset.disabledAfterAction = String(disabled);
    } else {
        button.disabled = disabled;
    }
}

async function handleRegistration(event) {
    return withSubmitLoading(event, async () => {
        event.preventDefault();
        const form = document.getElementById('register-form');
        if (!form.reportValidity()) return;
        const email = document.getElementById('register-email').value.trim().toLowerCase();
        if (!email.endsWith('@neu.edu.ph')) {
            toast('Registration is limited to an @neu.edu.ph email address.');
            document.getElementById('register-email').focus();
            return;
        }
        const role = document.getElementById('register-role').value;
        if (!['student', 'faculty', 'staff'].includes(role)) {
            toast('Choose student, faculty, or staff as your role.', 'error');
            document.getElementById('register-role').focus();
            return;
        }
        const { data, error } = await sb.auth.signUp({
            email,
            password: document.getElementById('register-password').value,
            options: { data: {
                full_name: document.getElementById('register-name').value.trim(),
                role,
                contact_number: document.getElementById('register-contact').value.trim()
            } }
        });
        if (error) { toast('Registration failed: ' + error.message); return; }
        if (!data.session) {
            toast('Account created. Please confirm your email, then sign in.');
            showLogin();
            document.getElementById('login-email').value = email;
            return;
        }
        await signInUser(data.user);
    });
}

async function handleLogin(event) {
    return withSubmitLoading(event, async () => {
        event.preventDefault();
        const form = document.getElementById('login-form');
        if (!form.reportValidity()) return;
        const { data, error } = await sb.auth.signInWithPassword({
            email: document.getElementById('login-email').value.trim().toLowerCase(),
            password: document.getElementById('login-password').value
        });
        if (error) { toast('Sign in failed: ' + error.message); return; }
        await signInUser(data.user);
    });
}

async function signInUser(authUser) {
    await loadProfile(authUser.id);
    closeAuthModal();
    updateAccountControls();
    await loadData();
}

async function signOut() {
    await sb.auth.signOut();
    currentUser = null;
    users = [];
    adminPanelOpen = false;
    deletionHistory = [];
    document.getElementById('admin-panel').classList.add('hidden');
    document.getElementById('admin-reports').replaceChildren();
    document.getElementById('admin-claims').replaceChildren();
    document.getElementById('admin-inventory').replaceChildren();
    document.getElementById('admin-history').replaceChildren();
    document.getElementById('clear-history-button').disabled = true;
    updateAccountControls();
    await loadData();
}

function updateAccountControls() {
    const signedIn = Boolean(currentUser);
    document.getElementById('skip-to-content').href = signedIn ? '#main-content' : '#login-page';
    document.getElementById('auth-toggle').classList.toggle('hidden', signedIn);
    document.getElementById('signout-button').classList.toggle('hidden', !signedIn);
    document.getElementById('admin-toggle').classList.toggle('hidden', currentUser?.role !== 'admin');

    const label = document.getElementById('account-label');
    label.textContent = signedIn ? currentUser.fullName : '';
    label.classList.toggle('hidden', !signedIn);
    document.getElementById('login-page').classList.toggle('hidden', signedIn);
    document.getElementById('app-shell').classList.toggle('hidden', !signedIn);
    document.getElementById('activity-toggle').classList.toggle('hidden', !currentUser || currentUser.role === 'admin');
    document.getElementById('stats-section').classList.toggle('hidden', currentUser?.role !== 'admin');
    document.getElementById('report-item-button').classList.toggle('hidden', currentUser?.role !== 'admin');
    document.getElementById('report-notice').classList.toggle('hidden', currentUser?.role === 'admin');
    updateAccountIdentity();
}

function updateAccountIdentity() {
    const identity = document.getElementById('account-identity');
    const avatar = document.getElementById('account-avatar');
    const roleBadge = document.getElementById('account-role-badge');
    const signedIn = Boolean(currentUser);
    identity.classList.toggle('hidden', !signedIn);
    roleBadge.classList.toggle('hidden', !signedIn);
    if (!signedIn) {
        avatar.textContent = '';
        roleBadge.textContent = '';
        return;
    }
    const initials = currentUser.fullName.trim().split(/\s+/).filter(Boolean)
        .slice(0, 2).map(part => part.charAt(0)).join('').toUpperCase();
    avatar.textContent = initials || 'NEU';
    roleBadge.textContent = currentUser.role;
}

function requireSignedInUser() {
    if (currentUser) return true;
    toast('Please sign in first.');
    openAuthModal();
    return false;
}

function requireAdmin() {
    return Boolean(currentUser && currentUser.role === 'admin');
}

function renderItems() {
    const grid = document.getElementById('items-grid');
    const noResults = document.getElementById('no-results');
    grid.setAttribute('aria-busy', 'false');
    document.getElementById('items-load-error').classList.add('hidden');
    const searchVal = document.getElementById('search-input').value.trim().toLowerCase();
    const statusVal = document.getElementById('filter-status').value;
    const categoryVal = document.getElementById('filter-category').value;
    grid.replaceChildren();

    const publishedItems = items.filter(item =>
        item.reportStatus === 'Approved' && !['Archived', 'Disposed', 'Cancelled'].includes(item.status)
    );
    const filteredItems = publishedItems.filter(item => {
        const matchesSearch = item.title.toLowerCase().includes(searchVal) ||
            item.description.toLowerCase().includes(searchVal) ||
            item.location.toLowerCase().includes(searchVal);
        const hasPendingClaim = claims.some(claim => claim.itemId === item.id && claim.status === 'Pending');
        const matchesStatus = statusVal === 'All' ||
            (statusVal === 'Under Review' ? hasPendingClaim : item.status === statusVal);
        const matchesCategory = categoryVal === 'All' || item.category === categoryVal;
        return matchesSearch && matchesStatus && matchesCategory;
    });

    const sortOrder = document.getElementById('sort-order').value;
    filteredItems.sort((first, second) => {
        const firstDate = new Date(first.dateReported || first.date).getTime() || 0;
        const secondDate = new Date(second.dateReported || second.date).getTime() || 0;
        return sortOrder === 'oldest' ? firstDate - secondDate : secondDate - firstDate;
    });

    document.getElementById('items-count').textContent =
        `Showing ${filteredItems.length} ${filteredItems.length === 1 ? 'item' : 'items'}`;
    document.getElementById('search-clear').classList.toggle('hidden', searchVal.length === 0);
    updateQuickFilterCounts(publishedItems);

    noResults.classList.toggle('hidden', filteredItems.length > 0);
    filteredItems.forEach(item => {
        const pendingClaim = claims.some(claim => claim.itemId === item.id && claim.status === 'Pending');
        const statusLabel = pendingClaim ? 'Claim Pending' : item.status;
        const statusClass = item.status === 'Lost' ? 'badge-lost' :
            item.status === 'Found' ? 'badge-found' :
            pendingClaim ? 'badge-review' : 'badge-claimed';
        const card = document.createElement('article');
        card.className = 'item-card';
        card.dataset.itemId = item.id;

        const media = document.createElement('div');
        media.className = 'card-media';
        const imageUrl = getHttpUrl(item.image);
        if (imageUrl) {
            const image = document.createElement('img');
            image.src = imageUrl;
            image.alt = `${item.title} photo`;
            image.loading = 'lazy';
            image.decoding = 'async';
            image.className = 'card-img';
            media.appendChild(image);
        } else {
            const placeholder = document.createElement('div');
            placeholder.className = 'card-placeholder';
            placeholder.setAttribute('aria-hidden', 'true');
            const placeholderIcon = document.createElement('i');
            placeholderIcon.className = 'fa-regular fa-image';
            placeholder.appendChild(placeholderIcon);
            media.appendChild(placeholder);
        }
        const badge = document.createElement('span');
        badge.className = `badge ${statusClass}`;
        badge.textContent = statusLabel;
        media.appendChild(badge);
        card.appendChild(media);

        const body = document.createElement('div');
        body.className = 'card-body';
        const top = document.createElement('div');
        top.className = 'card-top';
        const category = document.createElement('span');
        category.className = 'card-category';
        category.textContent = item.category;
        const date = document.createElement('span');
        date.className = 'card-date';
        date.textContent = formatRelativeDate(item.dateReported || item.date);
        date.title = formatItemDate(item.dateReported || item.date);
        top.append(category, date);

        const title = document.createElement('h3');
        title.className = 'card-title';
        title.textContent = item.title;
        const location = document.createElement('p');
        location.className = 'card-location';
        const locationIcon = document.createElement('i');
        locationIcon.className = 'fa-solid fa-location-dot';
        locationIcon.setAttribute('aria-hidden', 'true');
        location.append(locationIcon, document.createTextNode(item.location));
        const description = document.createElement('p');
        description.className = 'card-desc';
        description.textContent = item.description;
        const button = document.createElement('button');
        button.className = 'btn btn-card';
        button.textContent = 'View details';
        button.addEventListener('click', () => openDetailModal(item.id));
        body.append(top, title, location, description, button);
        if (currentUser?.role === 'admin') {
            if (['Lost', 'Found'].includes(item.status)) {
                body.appendChild(createActionButton('Cancel report', 'btn-reject btn-card-admin', () => cancelReport(item.id)));
            }
            body.appendChild(createActionButton('Delete permanently', 'btn-secondary btn-card-admin', () => deleteItem(item.id)));
        }
        card.appendChild(body);
        grid.appendChild(card);
    });
}

function renderLoadingSkeletons() {
    const grid = document.getElementById('items-grid');
    grid.replaceChildren();
    for (let index = 0; index < 3; index += 1) {
        const card = document.createElement('article');
        card.className = 'item-card skeleton-card';
        card.setAttribute('aria-hidden', 'true');
        const image = document.createElement('div');
        image.className = 'skeleton skeleton-image';
        const body = document.createElement('div');
        body.className = 'card-body';
        ['short', 'title', '', ''].forEach(kind => {
            const line = document.createElement('div');
            line.className = `skeleton skeleton-line${kind ? ` ${kind}` : ''}`;
            body.appendChild(line);
        });
        const button = document.createElement('div');
        button.className = 'skeleton skeleton-button';
        body.appendChild(button);
        card.append(image, body);
        grid.appendChild(card);
    }
}

function updateQuickFilterCounts(publishedItems) {
    const counts = {
        All: publishedItems.length,
        Lost: publishedItems.filter(item => item.status === 'Lost').length,
        Found: publishedItems.filter(item => item.status === 'Found').length,
        Claimed: publishedItems.filter(item => item.status === 'Claimed').length
    };
    const ids = { All: 'count-filter-all', Lost: 'count-filter-lost', Found: 'count-filter-found', Claimed: 'count-filter-claimed' };
    const status = document.getElementById('filter-status').value;
    document.querySelectorAll('[data-quick-filter]').forEach(button => {
        const value = button.dataset.quickFilter;
        button.classList.toggle('is-active', status === value);
        button.setAttribute('aria-pressed', String(status === value));
        document.getElementById(ids[value]).textContent = counts[value];
    });
}

function setQuickFilter(status) {
    document.getElementById('filter-status').value = status;
    renderItems();
}

function clearSearch() {
    document.getElementById('search-input').value = '';
    renderItems();
    document.getElementById('search-input').focus();
}

function clearFilters() {
    document.getElementById('search-input').value = '';
    document.getElementById('filter-status').value = 'All';
    document.getElementById('filter-category').value = 'All';
    document.getElementById('sort-order').value = 'newest';
    renderItems();
}

function updateStatistics() {
    const since = statsResetAt ? new Date(statsResetAt).getTime() : 0;
    const counted = items.filter(item => new Date(item.dateReported).getTime() >= since);
    const published = counted.filter(item => item.reportStatus === 'Approved');
    document.getElementById('stat-total').textContent = counted.filter(item => item.reportStatus !== 'Rejected' && item.status !== 'Cancelled').length;
    document.getElementById('stat-lost').textContent = published.filter(item => item.status === 'Lost').length;
    document.getElementById('stat-found').textContent = published.filter(item => item.status === 'Found').length;
    document.getElementById('stat-claimed').textContent = published.filter(item => item.status === 'Claimed').length;
    document.getElementById('stats-since').textContent = statsResetAt
        ? 'Counting reports since ' + new Date(statsResetAt).toLocaleString() : 'Counting all reports (all-time)';
}

function openReportModal() {
    if (!requireAdmin()) { toast('Only admins can report items.'); return; }
    document.getElementById('form-contact').value = currentUser.contactNumber || currentUser.fullName;
    document.getElementById('form-date').value = getCurrentLocalDateTime();
    showModal('report-modal');
}

function closeReportModal() {
    hideModal('report-modal');
    document.getElementById('report-form').reset();
    removeUploadPreview('form-image-file', 'form-image-preview');
}

function openDetailModal(id) {
    selectedItemId = id;
    const item = items.find(entry => entry.id === id && entry.reportStatus === 'Approved');
    if (!item) return;

    document.getElementById('detail-title').textContent = item.title;
    document.getElementById('detail-location').textContent = item.location;
    const detailDate = document.getElementById('detail-date');
    detailDate.textContent = formatRelativeDate(item.date);
    detailDate.title = formatItemDate(item.date);
    document.getElementById('detail-contact').textContent = item.contact;
    document.getElementById('detail-description').textContent = item.description;
    document.getElementById('detail-category').textContent = item.category;
    const detailImage = document.getElementById('detail-img');
    const imageUrl = getHttpUrl(item.image);
    detailImage.classList.toggle('hidden', !imageUrl);
    detailImage.src = imageUrl;
    detailImage.alt = `${item.title} photo`;
    const statusEl = document.getElementById('detail-status');
    statusEl.textContent = item.status;
    statusEl.className = `badge ${item.status === 'Lost' ? 'badge-lost' : item.status === 'Found' ? 'badge-found' : 'badge-claimed'}`;

    const claimSection = document.getElementById('claim-section');
    const claimMessage = document.getElementById('claim-message');
    const pendingClaim = claims.find(claim => claim.itemId === id && claim.status === 'Pending');
    const myClaim = claims.find(claim => claim.itemId === id && claim.claimantUserId === currentUser?.id && claim.status === 'Pending');
    if (currentUser) {
        document.getElementById('claim-name').value = currentUser.fullName;
        document.getElementById('claim-contact').value = currentUser.contactNumber || '';
    }
    if (item.status === 'Claimed' || ['Archived', 'Disposed'].includes(item.status)) {
        claimSection.classList.add('hidden');
        claimMessage.classList.add('hidden');
    } else if (pendingClaim) {
        claimSection.classList.add('hidden');
        claimMessage.textContent = myClaim
            ? 'Your claim is waiting for admin review.'
            : 'A claim for this item is already waiting for admin review.';
        claimMessage.classList.remove('hidden');
    } else {
        claimSection.classList.toggle('hidden', !currentUser || currentUser.role === 'admin');
        claimMessage.classList.toggle('hidden', Boolean(currentUser && currentUser.role !== 'admin'));
        if (!currentUser) claimMessage.textContent = 'Sign in with an NEU demo account to submit a claim.';
        else if (currentUser.role === 'admin') claimMessage.textContent = 'Admin accounts review claims in the admin console.';
    }
    const canClaim = !['Claimed', 'Archived', 'Disposed'].includes(item.status);
    if (!currentUser && canClaim && !pendingClaim) {
        claimMessage.textContent = 'Is this yours? Sign in with your @neu.edu.ph account to claim it. ';
        claimMessage.appendChild(createActionButton('Sign in', 'btn-submit', () => { closeDetailModal(); openAuthModal(); }));
        claimMessage.classList.remove('hidden');
    } else if (currentUser && item.reportedByUserId === currentUser.id && !claimSection.classList.contains('hidden')) {
        claimSection.classList.add('hidden');
        claimMessage.textContent = "You reported this item, so you can't claim it. Track it in My Activity.";
        claimMessage.classList.remove('hidden');
    }
    showModal('detail-modal');
}

function closeDetailModal() {
    hideModal('detail-modal');
    document.getElementById('claim-form').reset();
    removeUploadPreview('claim-id-photo', 'claim-id-preview');
}

function toggleAdminPanel() {
    if (!requireAdmin()) {
        toast('Sign in with an admin account to access the admin console.');
        return;
    }
    adminPanelOpen = !adminPanelOpen;
    document.getElementById('admin-panel').classList.toggle('hidden', !adminPanelOpen);
    if (!adminPanelOpen) {
        document.getElementById('admin-reports').replaceChildren();
        document.getElementById('admin-claims').replaceChildren();
        document.getElementById('admin-inventory').replaceChildren();
        document.getElementById('admin-history').replaceChildren();
        document.getElementById('clear-history-button').disabled = true;
        deletionHistory = [];
        return;
    }
    renderAdminConsole();
    loadDeletionHistory();
    document.getElementById('admin-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderAdminConsole() {
    if (!requireAdmin() || !adminPanelOpen) return;
    renderPendingReports();
    renderPendingClaims();
    renderInventory();
    renderDeletionHistory();
}

function toCsv(rows, columns) {
    const escapeCell = value => {
        let text = value === null || value === undefined ? '' : String(value);
        if (/^[=+\-@]/.test(text)) text = "'" + text;
        return /[\",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    return [
        columns.map(escapeCell).join(','),
        ...rows.map(row => columns.map(column => escapeCell(row[column])).join(','))
    ].join('\r\n');
}

function downloadCsv(filename, text) {
    const blob = new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getFilteredItemsForExport(sourceItems = items) {
    const from = document.getElementById('export-from-date').value;
    const to = document.getElementById('export-to-date').value;
    const status = document.getElementById('export-status').value;
    const fromTime = from ? new Date(`${from}T00:00:00`).getTime() : null;
    const toTime = to ? new Date(`${to}T23:59:59.999`).getTime() : null;

    return sourceItems.filter(item => {
        if (status !== 'All' && item.status !== status) return false;
        if (fromTime === null && toTime === null) return true;
        const reportedAt = new Date(item.dateReported || item.date).getTime();
        if (!Number.isFinite(reportedAt)) return false;
        return (fromTime === null || reportedAt >= fromTime) &&
            (toTime === null || reportedAt <= toTime);
    });
}

function toItemExportRow(item) {
    return {
        id: item.id,
        title: item.title,
        type: item.type,
        category: item.category,
        location: item.location,
        date: item.date,
        date_reported: item.dateReported,
        description: item.description,
        contact: item.contact,
        status: item.status,
        report_status: item.reportStatus,
        storage_status: item.storageStatus,
        archived_at: item.archivedAt
    };
}

async function fetchAllExportRows(table, columns) {
    const rows = [];
    let offset = 0;
    const pageSize = 1000;
    while (true) {
        const { data, error } = await sb.from(table).select(columns).range(offset, offset + pageSize - 1);
        if (error) return { data: null, error };
        const page = data || [];
        rows.push(...page);
        if (page.length < pageSize) return { data: rows, error: null };
        offset += pageSize;
    }
}

function showExportError(name, error) {
    if (name === 'deletion history' && isMissingDeletionHistoryTable(error)) {
        toast('Deletion history is not set up yet. Run supabase/update.sql in Supabase.', 'error');
        return;
    }
    toast(`Could not export ${name}: ${error.message}`, 'error');
}

function exportFilename(name) {
    return `neu-lost-found-${name}-${new Date().toISOString().slice(0, 10)}.csv`;
}

async function exportItems() {
    if (!requireAdmin()) return;
    const result = await fetchAllExportRows(
        'items',
        'id,title,type,category,location,date,date_reported,description,contact,status,report_status,storage_status,archived_at'
    );
    if (result.error) { showExportError('items', result.error); return; }
    const rows = getFilteredItemsForExport(result.data.map(toItem)).map(toItemExportRow);
    if (rows.length === 0) { toast('Nothing to export.'); return; }
    downloadCsv(exportFilename('items'), toCsv(rows, ITEM_EXPORT_COLUMNS));
    toast(`Exported ${rows.length} rows.`);
}

async function exportClaims() {
    if (!requireAdmin()) return;
    const result = await fetchAllExportRows(
        'claims',
        'claim_id,item_id,claimant_name,claimant_contact,proof_description,status,claim_date'
    );
    if (result.error) { showExportError('claims', result.error); return; }
    const itemTitles = new Map(items.map(item => [String(item.id), item.title]));
    const rows = result.data.map(claim => ({
        claim_id: claim.claim_id,
        item_id: claim.item_id,
        item_title: itemTitles.get(String(claim.item_id)) || '',
        claimant_name: claim.claimant_name,
        claimant_contact: claim.claimant_contact,
        proof_description: claim.proof_description,
        status: claim.status,
        claim_date: claim.claim_date
    }));
    if (rows.length === 0) { toast('Nothing to export.'); return; }
    downloadCsv(exportFilename('claims'), toCsv(rows, CLAIM_EXPORT_COLUMNS));
    toast(`Exported ${rows.length} rows.`);
}

async function exportDeletionHistory() {
    if (!requireAdmin()) return;
    const result = await fetchAllExportRows(
        'deletion_history',
        'title,item_type,category,claims_deleted,deleted_by_name,deleted_at'
    );
    if (result.error) { showExportError('deletion history', result.error); return; }
    const rows = result.data.map(row => ({
        title: row.title,
        item_type: row.item_type,
        category: row.category,
        claims_deleted: row.claims_deleted,
        deleted_by_name: row.deleted_by_name,
        deleted_at: row.deleted_at
    }));
    if (rows.length === 0) { toast('Nothing to export.'); return; }
    downloadCsv(exportFilename('deletion-history'), toCsv(rows, DELETION_EXPORT_COLUMNS));
    toast(`Exported ${rows.length} rows.`);
}

async function exportAll() {
    if (!requireAdmin()) return;
    const [itemsResult, claimsResult, historyResult] = await Promise.all([
        fetchAllExportRows(
            'items',
            'id,title,type,category,location,date,date_reported,description,contact,status,report_status,storage_status,archived_at'
        ),
        fetchAllExportRows(
            'claims',
            'claim_id,item_id,claimant_name,claimant_contact,proof_description,status,claim_date'
        ),
        fetchAllExportRows(
            'deletion_history',
            'title,item_type,category,claims_deleted,deleted_by_name,deleted_at'
        )
    ]);
    if (itemsResult.error) { showExportError('items', itemsResult.error); return; }
    if (claimsResult.error) { showExportError('claims', claimsResult.error); return; }
    if (historyResult.error) { showExportError('deletion history', historyResult.error); return; }

    const exportItemRows = itemsResult.data.map(toItem);
    const itemTitles = new Map(exportItemRows.map(item => [String(item.id), item.title]));
    const rows = [
        ...getFilteredItemsForExport(exportItemRows).map(item => ({ record_type: 'item', ...toItemExportRow(item) })),
        ...claimsResult.data.map(claim => ({
            record_type: 'claim',
            claim_id: claim.claim_id,
            item_id: claim.item_id,
            item_title: itemTitles.get(String(claim.item_id)) || '',
            claimant_name: claim.claimant_name,
            claimant_contact: claim.claimant_contact,
            proof_description: claim.proof_description,
            status: claim.status,
            claim_date: claim.claim_date
        })),
        ...historyResult.data.map(row => ({
            record_type: 'deletion history',
            title: row.title,
            item_type: row.item_type,
            category: row.category,
            claims_deleted: row.claims_deleted,
            deleted_by_name: row.deleted_by_name,
            deleted_at: row.deleted_at
        }))
    ];
    if (rows.length === 0) { toast('Nothing to export.'); return; }
    downloadCsv(exportFilename('all-data'), toCsv(rows, ALL_EXPORT_COLUMNS));
    toast(`Exported ${rows.length} rows.`);
}

function createAdminCard(titleText, detailText) {
    const card = document.createElement('article');
    card.className = 'admin-claim-card';
    const title = document.createElement('h4');
    title.textContent = titleText;
    const details = document.createElement('p');
    details.textContent = detailText;
    card.append(title, details);
    return card;
}

function renderPendingReports() {
    const container = document.getElementById('admin-reports');
    container.replaceChildren();
    const pendingReports = items.filter(item => item.reportStatus === 'Pending');
    if (pendingReports.length === 0) {
        container.appendChild(createEmptyMessage('There are no pending item reports.'));
        return;
    }

    pendingReports.forEach(item => {
        const reporter = users.find(user => user.id === item.reportedByUserId);
        const card = createAdminCard(item.title, `${item.type} · ${item.category} · ${item.location} · Reported by ${reporter?.fullName || item.contact} (${reporter?.email || 'unknown email'})`);
        const description = document.createElement('p');
        description.textContent = item.description;
        card.appendChild(description);
        const imageUrl = getHttpUrl(item.image);
        if (imageUrl) {
            const image = document.createElement('img');
            image.src = imageUrl;
            image.alt = `Submitted photo of ${item.title}`;
            image.className = 'admin-item-image';
            card.appendChild(image);
        }
        const actions = document.createElement('div');
        actions.className = 'admin-claim-actions';
        actions.append(
            createActionButton('Approve report', 'btn-approve', () => reviewReport(item.id, 'Approved')),
            createActionButton('Reject report', 'btn-reject', () => reviewReport(item.id, 'Rejected'))
        );
        card.appendChild(actions);
        container.appendChild(card);
    });
}

function renderPendingClaims() {
    const container = document.getElementById('admin-claims');
    container.replaceChildren();
    const pendingClaims = claims.filter(claim => claim.status === 'Pending');
    if (pendingClaims.length === 0) {
        container.appendChild(createEmptyMessage('There are no pending claim requests.'));
        return;
    }

    pendingClaims.forEach(claim => {
        const item = items.find(entry => entry.id === claim.itemId);
        const claimant = users.find(user => user.id === claim.claimantUserId);
        if (!item) return;
        const card = createAdminCard(item.title, `Claimant: ${claimant?.fullName || 'Unknown'} · ${claimant?.email || 'unknown email'} · ${claimant?.contactNumber || 'No contact number'}`);
        const date = document.createElement('p');
        date.textContent = `Claim submitted ${new Date(claim.claimDate).toLocaleString()}`;
        const proofLabel = document.createElement('strong');
        proofLabel.className = 'admin-claim-label';
        proofLabel.textContent = 'Proof of ownership';
        const proof = document.createElement('p');
        proof.className = 'admin-proof';
        proof.textContent = claim.proofDescription;
        const actions = document.createElement('div');
        actions.className = 'admin-claim-actions';
        actions.append(
            createActionButton('Approve claim', 'btn-approve', () => reviewClaim(claim.claimId, 'Approved')),
            createActionButton('Reject claim', 'btn-reject', () => reviewClaim(claim.claimId, 'Rejected'))
        );
        const creds = document.createElement('p');
        creds.textContent = `Name: ${claim.claimantName || '-'} · School ID no.: ${claim.studentIdNumber || '-'} · Contact: ${claim.claimantContact || '-'}`;
        card.append(date, creds);
        if (claim.idPhotoPath) card.appendChild(createActionButton('View school ID photo', 'btn-secondary', () => viewClaimId(claim.idPhotoPath)));
        card.append(proofLabel, proof, actions);
        container.appendChild(card);
    });
}

function renderInventory() {
    const container = document.getElementById('admin-inventory');
    container.replaceChildren();
    const managedItems = items.filter(item => item.reportStatus === 'Approved' && item.type === 'Found');
    if (managedItems.length === 0) {
        container.appendChild(createEmptyMessage('No found items are in the inventory.'));
        return;
    }

    managedItems.forEach(item => {
        const card = createAdminCard(item.title, `${item.status} · ${item.storageStatus || 'Not in storage'} · Reported ${new Date(item.dateReported).toLocaleDateString()}`);
        const actions = document.createElement('div');
        actions.className = 'admin-claim-actions admin-inventory-actions';
        if (!['Claimed', 'Archived', 'Disposed'].includes(item.status)) {
            actions.appendChild(createActionButton(
                item.storageStatus === 'In Storage' ? 'Mark Active Found' : 'Mark In Storage',
                'btn-secondary',
                () => updateStorageStatus(item.id, item.storageStatus === 'In Storage' ? 'Active Found' : 'In Storage')
            ));
        }
        if (item.status === 'Archived') {
            actions.appendChild(createActionButton('Mark Disposed', 'btn-reject', () => setItemStatus(item.id, 'Disposed')));
        } else if (item.status === 'Found' && hasReachedRetention(item)) {
            actions.appendChild(createActionButton('Archive item', 'btn-reject', () => setItemStatus(item.id, 'Archived')));
        } else if (item.status === 'Found') {
            const retentionNote = document.createElement('p');
            retentionNote.className = 'retention-note';
            retentionNote.textContent = `Retention period (${document.getElementById('retention-days').value} days) has not elapsed.`;
            card.appendChild(retentionNote);
        }
        card.appendChild(actions);
        container.appendChild(card);
    });
}

function createActionButton(label, className, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `btn ${className}`;
    button.textContent = label;
    button.addEventListener('click', () => runButtonAction(button, action));
    return button;
}

function createEmptyMessage(message) {
    const empty = document.createElement('p');
    empty.className = 'admin-empty';
    empty.textContent = message;
    return empty;
}

async function reviewReport(itemId, decision) {
    if (!requireAdmin() || !['Approved', 'Rejected'].includes(decision)) return;
    await finishWrite(await sb.from('items')
        .update({ report_status: decision, reviewed_by_admin_id: currentUser.id, reviewed_at: new Date().toISOString() })
        .eq('id', itemId).eq('report_status', 'Pending'));
}

async function reviewClaim(claimId, decision) {
    if (!requireAdmin() || !['Approved', 'Rejected'].includes(decision)) return;
    const claim = claims.find(entry => entry.claimId === claimId && entry.status === 'Pending');
    if (!claim) {
        toast('This pending claim could not be found. Refresh the admin console and try again.');
        renderAdminConsole();
        return;
    }
    const review = { status: decision, reviewed_by_admin_id: currentUser.id, reviewed_at: new Date().toISOString() };
    let res = await sb.from('claims').update(review).eq('claim_id', claimId);
    if (!res.error && decision === 'Approved') {
        res = await sb.from('items').update({ status: 'Claimed' }).eq('id', claim.itemId);
        if (!res.error) {
            res = await sb.from('claims').update({ ...review, status: 'Rejected' })
                .eq('item_id', claim.itemId).eq('status', 'Pending');
        }
    }
    await finishWrite(res);
}

async function updateStorageStatus(itemId, storageStatus) {
    if (!requireAdmin()) return;
    await finishWrite(await sb.from('items')
        .update({ storage_status: storageStatus, storage_updated_at: new Date().toISOString() })
        .eq('id', itemId));
}

async function setItemStatus(itemId, status) {
    if (!requireAdmin()) return;
    const item = items.find(entry => entry.id === itemId);
    if (!item) return;
    if (status === 'Archived' && (item.status !== 'Found' || !hasReachedRetention(item))) {
        toast('This item must be an active found item that has reached its retention period before archiving.');
        return;
    }
    if (status === 'Disposed' && item.status !== 'Archived') {
        toast('Only archived items can be marked disposed.');
        return;
    }
    await finishWrite(await sb.from('items')
        .update({ status, ...(status === 'Archived' ? { archived_at: new Date().toISOString() } : {}) })
        .eq('id', itemId));
}

async function archiveEligibleItems() {
    if (!requireAdmin()) return;
    const retentionDays = Number(document.getElementById('retention-days').value);
    const ids = items
        .filter(item => item.reportStatus === 'Approved' && item.type === 'Found' && item.status === 'Found')
        .filter(item => hasReachedRetention(item, retentionDays))
        .map(item => item.id);
    if (ids.length === 0) {
        toast(`No active found items have reached the ${retentionDays}-day retention period.`);
        return;
    }
    const ok = await finishWrite(await sb.from('items')
        .update({ status: 'Archived', archived_at: new Date().toISOString() }).in('id', ids));
    if (ok) toast(`${ids.length} item(s) archived.`);
}

function hasReachedRetention(item, days = Number(document.getElementById('retention-days').value)) {
    const reportedAt = new Date(item.dateReported || item.date).getTime();
    const threshold = Date.now() - days * 24 * 60 * 60 * 1000;
    return Number.isFinite(reportedAt) && reportedAt <= threshold;
}

async function handleReportSubmit(event) {
    return withSubmitLoading(event, async () => {
        event.preventDefault();
        if (!requireAdmin()) { toast('Only admins can report items.'); return; }
        const form = document.getElementById('report-form');
        if (!form.reportValidity()) return;
        const requiredFields = ['form-title', 'form-category', 'form-date', 'form-location', 'form-description', 'form-contact'];
        const emptyField = requiredFields.map(id => document.getElementById(id)).find(field => !field.value.trim());
        if (emptyField) {
            toast('Please complete all required fields.');
            emptyField.focus();
            return;
        }

        const type = document.getElementById('form-type').value;
        const imageFile = document.getElementById('form-image-file').files[0];
        let image = document.getElementById('form-image').value.trim();
        if (image && !getHttpUrl(image)) {
            toast('Image URL must use http:// or https://.', 'error');
            document.getElementById('form-image').focus();
            return;
        }
        if (imageFile) {
            if (!isAllowedImageFile(imageFile)) {
                toast('Please select a JPEG, PNG, or WebP image file.', 'error');
                return;
            }
            if (imageFile.size > MAX_UPLOAD_SIZE) { toast('The photo must be 10 MB or smaller.', 'error'); return; }
            const photo = await compressImage(imageFile, 1200, 0.8);
            const path = `${currentUser.id}/${Date.now()}.${getImageExtension(photo.type)}`;
            const upload = await sb.storage.from('item-images').upload(path, photo, { contentType: photo.type });
            if (upload.error) {
                console.error(upload.error);
                toast('Photo upload failed: ' + upload.error.message);
                return;
            }
            image = sb.storage.from('item-images').getPublicUrl(path).data.publicUrl;
        }

        const isAdmin = currentUser.role === 'admin';
        const res = await sb.from('items').insert({
            title: document.getElementById('form-title').value.trim(),
            type,
            category: document.getElementById('form-category').value,
            location: document.getElementById('form-location').value.trim(),
            date: new Date(document.getElementById('form-date').value).toISOString(),
            description: document.getElementById('form-description').value.trim(),
            contact: document.getElementById('form-contact').value.trim(),
            image: image || 'https://images.unsplash.com/photo-1584438784894-089d6a62b8fa?auto=format&fit=crop&q=80&w=400',
            status: type,
            reported_by_user_id: currentUser.id,
            report_status: isAdmin ? 'Approved' : 'Pending',
            reviewed_by_admin_id: isAdmin ? currentUser.id : null,
            storage_status: type === 'Found' && isAdmin ? 'In Storage' : 'Not in storage'
        });
        if (!(await finishWrite(res))) return;
        closeReportModal();
        toast(isAdmin ? 'Item entered into the system.' : 'Report submitted! An admin will verify it first. Track it in My Activity.');
    });
}

async function handleClaimSubmit(event) {
    return withSubmitLoading(event, async () => {
        event.preventDefault();
        if (!requireSignedInUser() || currentUser.role === 'admin') return;
        const form = document.getElementById('claim-form');
        if (!form.reportValidity()) return;
        const val = id => document.getElementById(id).value.trim();
        if (!val('claim-name') || !val('claim-student-id') || !val('claim-contact') || !val('claim-proof')) {
            toast('Please complete all required fields.');
            return;
        }
        const idFile = document.getElementById('claim-id-photo').files[0];
        if (!idFile || !isAllowedImageFile(idFile)) {
            toast('Please attach a JPEG, PNG, or WebP photo of your school ID.', 'error');
            return;
        }
        if (idFile.size > MAX_UPLOAD_SIZE) { toast('The ID photo must be 10 MB or smaller.', 'error'); return; }
        const item = items.find(entry => entry.id === selectedItemId && entry.reportStatus === 'Approved');
        if (!item || (item.status !== 'Lost' && item.status !== 'Found')) {
            toast('This item is not currently available for a claim.');
            return;
        }
        if (item.reportedByUserId === currentUser.id) {
            toast('You cannot submit a claim on an item you reported yourself.');
            return;
        }
        const idPhoto = await compressImage(idFile, 1600, 0.85);
        const path = `${currentUser.id}/${Date.now()}.${getImageExtension(idPhoto.type)}`;
        const upload = await sb.storage.from('claim-ids').upload(path, idPhoto, { contentType: idPhoto.type });
        if (upload.error) { console.error(upload.error); toast('ID photo upload failed: ' + upload.error.message); return; }
        const res = await sb.from('claims').insert({
            item_id: item.id,
            claimant_user_id: currentUser.id,
            proof_description: val('claim-proof'),
            claimant_name: val('claim-name'),
            student_id_number: val('claim-student-id'),
            claimant_contact: val('claim-contact'),
            id_photo_path: path
        });
        if (res.error) await sb.storage.from('claim-ids').remove([path]);
        if (res.error && res.error.code === '23505') {
            toast('A claim for this item is already waiting for admin review.');
            await loadData();
            return;
        }
        if (!(await finishWrite(res))) return;
        closeDetailModal();
        toast('Claim submitted! Track it in My Activity.');
    });
}

// ====== FRIENDLY UX LAYER ======
function toast(message, type) {
    type = type || (/fail|error|could not|cannot|not currently|must |limited to|already|complete all|provide proof|valid image|MB or smaller|sign in first/i.test(message) ? 'error' : 'success');
    let box = document.getElementById('toast-box');
    if (!box) {
        box = document.createElement('div');
        box.id = 'toast-box';
        box.setAttribute('role', 'status');
        box.setAttribute('aria-live', 'polite');
        document.body.appendChild(box);
    }
    if ([...box.children].some(el => el.querySelector('.toast-message')?.textContent === message)) return;
    const t = document.createElement('div');
    t.className = 'toast toast-' + type;
    t.setAttribute('role', 'status');
    t.setAttribute('aria-live', 'polite');
    const icon = document.createElement('i');
    icon.className = `fa-solid ${type === 'error' ? 'fa-circle-exclamation' : type === 'info' ? 'fa-circle-info' : 'fa-circle-check'}`;
    icon.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.className = 'toast-message';
    text.textContent = message;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'toast-close';
    close.setAttribute('aria-label', 'Dismiss notification');
    const closeIcon = document.createElement('i');
    closeIcon.className = 'fa-solid fa-xmark';
    closeIcon.setAttribute('aria-hidden', 'true');
    close.appendChild(closeIcon);
    close.addEventListener('click', () => t.remove());
    const progress = document.createElement('span');
    progress.className = 'toast-progress';
    t.append(icon, text, close, progress);
    box.appendChild(t);
    setTimeout(() => t.remove(), 5000);
}

function updateAdminBadge() {
    const badge = document.getElementById('admin-badge');
    const pendingReports = items.filter(i => i.reportStatus === 'Pending').length;
    const pendingClaims = claims.filter(c => c.status === 'Pending' && c.proofDescription !== undefined).length;
    const inventoryCount = items.filter(i => i.reportStatus === 'Approved' && i.type === 'Found').length;
    const n = pendingReports + pendingClaims;
    badge.textContent = n;
    badge.classList.toggle('hidden', currentUser?.role !== 'admin' || n === 0);
    document.getElementById('admin-reports-badge').textContent = pendingReports;
    document.getElementById('admin-claims-badge').textContent = pendingClaims;
    document.getElementById('admin-inventory-badge').textContent = inventoryCount;
}
// My Activity: students see the status of their own reports and claims
async function openActivityModal() {
    if (!requireSignedInUser()) return;
    showModal('activity-modal');
    await loadData();
    renderActivity();
}
function closeActivityModal() { hideModal('activity-modal'); }

function renderActivity() {
    const body = document.getElementById('activity-body');
    body.replaceChildren();
    const section = (title, rows, emptyText) => {
        const h = document.createElement('h4');
        h.textContent = title;
        body.appendChild(h);
        if (!rows.length) { body.appendChild(createEmptyMessage(emptyText)); return; }
        rows.forEach(r => {
            const row = document.createElement('div');
            row.className = 'activity-row';
            const text = document.createElement('div');
            const t = document.createElement('strong');
            t.textContent = r.title;
            const note = document.createElement('p');
            note.className = 'retention-note';
            note.textContent = r.note;
            text.append(t, note);
            const badge = document.createElement('span');
            badge.className = 'badge ' + ({ Pending: 'badge-review', Approved: 'badge-found', Rejected: 'badge-lost' }[r.status] || 'badge-claimed');
            badge.textContent = r.label;
            row.append(text, badge);
            body.appendChild(row);
        });
    };
    const myClaims = claims.filter(c => c.claimantUserId === currentUser.id);
    section('My Claims', myClaims.map(c => ({
        title: items.find(i => i.id === c.itemId)?.title || 'Item', status: c.status,
        label: c.status === 'Pending' ? 'Waiting for review' : c.status,
        note: c.status === 'Approved' ? 'Approved! Please go to the Campus Security desk with a valid ID.' :
            c.status === 'Rejected' ? 'Not approved. You may submit a new claim with more proof.' : 'An admin is reviewing your proof of ownership.'
    })), "You haven't claimed anything yet.");

    const myReports = items.filter(item => item.reportedByUserId === currentUser.id);
    section('My Reports', myReports.map(item => ({
        title: item.title,
        status: item.reportStatus,
        label: item.reportStatus === 'Pending' ? 'Waiting for review' : item.reportStatus,
        note: `${item.type} · ${item.status} · Reported ${formatRelativeDate(item.dateReported || item.date)}`
    })), "You haven't reported anything yet.");
}

// ====== ADMIN-ONLY STATS, STATS RESET, CANCEL REPORTS ======
async function setStatsReset(value) {
    if (!requireAdmin()) return;
    if (value && !(await confirmDialog('Reset the statistics to zero? No reports are deleted. Counting just starts from now.'))) return;
    const res = await sb.from('app_settings').upsert({ key: 'stats_reset_at', value: value || '' });
    if (res.error) { toast('Could not save: ' + res.error.message); return; }
    statsResetAt = value || null;
    updateStatistics();
    toast(value ? 'Statistics reset.' : 'Showing all-time statistics.');
}
const resetStats = () => setStatsReset(new Date().toISOString());
const showAllTimeStats = () => setStatsReset('');

async function cancelReport(itemId) {
    if (!requireAdmin()) return;
    if (!(await confirmDialog('Cancel this report? It will be removed from the public list and any pending claim will be rejected.'))) return;
    let res = await sb.from('items').update({ status: 'Cancelled' }).eq('id', itemId);
    if (!res.error) {
        res = await sb.from('claims')
            .update({ status: 'Rejected', reviewed_by_admin_id: currentUser.id, reviewed_at: new Date().toISOString() })
            .eq('item_id', itemId).eq('status', 'Pending');
    }
    if (await finishWrite(res)) toast('Report cancelled.');
}


// Admin opens the claimant's school ID photo (private bucket, short-lived link)
async function viewClaimId(path) {
    if (!requireAdmin()) return;
    const { data, error } = await sb.storage.from('claim-ids').createSignedUrl(path, 120);
    if (error) { toast('Could not open the ID photo: ' + error.message, 'error'); return; }
    document.getElementById('claim-id-lightbox-image').src = data.signedUrl;
    showModal('claim-id-lightbox');
}

function closeClaimIdLightbox() {
    hideModal('claim-id-lightbox');
    document.getElementById('claim-id-lightbox-image').removeAttribute('src');
}

// Shrink big phone photos before upload (a 5-10 MB photo makes every page load slow)
async function compressImage(file, maxSize, quality) {
    try {
        const bmp = await createImageBitmap(file);
        const scale = Math.min(1, maxSize / Math.max(bmp.width, bmp.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bmp.width * scale);
        canvas.height = Math.round(bmp.height * scale);
        canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
        return blob && blob.size < file.size ? blob : file;
    } catch (error) {
        console.warn('Image compression skipped:', error);
        return file;
    }
}

async function deleteItem(itemId) {
    if (!requireAdmin()) return;
    const item = items.find(i => i.id === itemId);
    if (!item) return;
    if (!(await confirmDialog(`Permanently delete "${item.title}"? Its claims and photos will be deleted too. This cannot be undone.`))) return;
    const itemClaims = claims.filter(claim => claim.itemId === itemId);
    const idPaths = itemClaims.filter(claim => claim.idPhotoPath).map(claim => claim.idPhotoPath);

    const deleted = await sb.from('items').delete().eq('id', itemId).select('id');
    if (deleted.error) {
        toast('Delete failed: ' + deleted.error.message, 'error');
        await loadData();
        return;
    }
    if (!deleted.data || deleted.data.length === 0) {
        toast('Delete failed: the database did not remove the item. Check the admin delete policy in Supabase.', 'error');
        await loadData();
        return;
    }

    const verification = await sb.from('items').select('id').eq('id', itemId).maybeSingle();
    if (verification.error) {
        toast('Delete could not be verified: ' + verification.error.message, 'error');
        await loadData();
        return;
    }
    if (verification.data) {
        toast('Delete could not be verified: the item still exists.', 'error');
        await loadData();
        return;
    }

    let storageWarning = false;
    const marker = '/item-images/';
    const imageAt = (item.image || '').indexOf(marker);
    if (imageAt >= 0) {
        try {
            const imagePath = decodeURIComponent(item.image.slice(imageAt + marker.length));
            const imageRemoval = await sb.storage.from('item-images').remove([imagePath]);
            if (imageRemoval.error) {
                storageWarning = true;
                console.warn('Item photo cleanup failed:', imageRemoval.error);
            }
        } catch (error) {
            storageWarning = true;
            console.warn('Item photo cleanup failed:', error);
        }
    }
    if (idPaths.length > 0) {
        try {
            const idRemoval = await sb.storage.from('claim-ids').remove(idPaths);
            if (idRemoval.error) {
                storageWarning = true;
                console.warn('Claim ID photo cleanup failed:', idRemoval.error);
            }
        } catch (error) {
            storageWarning = true;
            console.warn('Claim ID photo cleanup failed:', error);
        }
    }

    const historyError = await logDeletion(item, itemClaims.length);
    await loadData();
    await loadDeletionHistory();
    toast('Item deleted and verified.', 'success');

    if (historyError) {
        const detail = isMissingDeletionHistoryTable(historyError)
            ? 'The deletion history table is missing. Run supabase/update.sql in Supabase.'
            : 'Deletion history could not be saved: ' + historyError.message;
        toast(detail, 'error');
    }
    if (storageWarning) toast('The item was deleted, but one or more photo files could not be removed.', 'error');
}

async function logDeletion(item, claimCount) {
    const { error } = await sb.from('deletion_history').insert({
        item_id: String(item.id),
        title: item.title,
        item_type: item.type,
        category: item.category,
        claims_deleted: claimCount,
        deleted_by: currentUser.id,
        deleted_by_name: currentUser.fullName
    });
    return error;
}

function isMissingDeletionHistoryTable(error) {
    const message = [error?.code, error?.message, error?.details].filter(Boolean).join(' ').toLowerCase();
    return error?.code === '42P01' || error?.code === 'PGRST205' ||
        (message.includes('deletion_history') && /does not exist|not found|could not find|schema cache/.test(message));
}

async function loadDeletionHistory() {
    if (!requireAdmin()) return false;
    const { data, error } = await sb.from('deletion_history')
        .select('id,item_id,title,item_type,category,claims_deleted,deleted_by_name,deleted_at')
        .order('deleted_at', { ascending: false })
        .limit(100);
    if (error) {
        deletionHistory = [];
        if (adminPanelOpen) renderDeletionHistory(error);
        return false;
    }
    deletionHistory = data || [];
    if (adminPanelOpen) renderDeletionHistory();
    return true;
}

function renderDeletionHistory(error) {
    const container = document.getElementById('admin-history');
    const clearButton = document.getElementById('clear-history-button');
    if (!container || !clearButton) return;

    container.replaceChildren();
    setButtonDisabled(clearButton, Boolean(error) || deletionHistory.length === 0);
    if (error) {
        const message = isMissingDeletionHistoryTable(error)
            ? 'Deletion history is not set up yet. Run supabase/update.sql in Supabase.'
            : 'Could not load deletion history: ' + error.message;
        container.appendChild(createEmptyMessage(message));
        return;
    }
    if (deletionHistory.length === 0) {
        container.appendChild(createEmptyMessage('No deleted items yet.'));
        return;
    }

    deletionHistory.forEach(row => {
        const deletedAt = row.deleted_at ? new Date(row.deleted_at).toLocaleString() : 'Unknown date';
        const details = `${row.item_type || 'Item'} · ${row.category || 'No category'} · ${row.claims_deleted || 0} claim(s) removed · Deleted by ${row.deleted_by_name || 'admin'} on ${deletedAt}`;
        container.appendChild(createAdminCard(row.title || 'Untitled item', details));
    });
}

async function clearDeletionHistory() {
    if (!requireAdmin()) return;
    if (!(await confirmDialog('Clear the deletion history? This does not restore deleted items.'))) return;

    const { data, error } = await sb.from('deletion_history')
        .delete()
        .not('id', 'is', null)
        .select('id');
    if (error) {
        const message = isMissingDeletionHistoryTable(error)
            ? 'Deletion history is not set up yet. Run supabase/update.sql in Supabase.'
            : 'Could not clear deletion history: ' + error.message;
        toast(message, 'error');
        return;
    }
    if (!data || data.length === 0) {
        toast('No history rows were removed. Check the admin delete policy.', 'error');
        await loadDeletionHistory();
        return;
    }
    const verification = await sb.from('deletion_history').select('id').limit(1);
    if (verification.error) {
        toast('Could not verify deletion history was cleared: ' + verification.error.message, 'error');
        return;
    }
    if (verification.data?.length) {
        toast('Could not verify deletion history was cleared: rows still remain.', 'error');
        await loadDeletionHistory();
        return;
    }
    await loadDeletionHistory();
    toast('Deletion history cleared.', 'success');
}
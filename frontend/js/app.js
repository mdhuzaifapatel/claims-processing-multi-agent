/* ============================================================
   Claims AI — Main Application Controller (SPA Router & UI Helpers)
   ============================================================ */

const App = (() => {
    // Current route details
    let currentRoute = '';
    let currentParams = {};

    /**
     * Initializer
     */
    function init() {
        // Start live header time updating
        updateHeaderTime();
        setInterval(updateHeaderTime, 1000);

        // Listen for hash changes
        window.addEventListener('hashchange', handleRouting);

        // Handle initial routing
        handleRouting();

        // Mobile menu toggle
        const mobileMenuBtn = document.getElementById('mobileMenuBtn');
        const sidebar = document.getElementById('sidebar');
        const overlay = document.getElementById('sidebarOverlay');

        if (mobileMenuBtn && sidebar && overlay) {
            const toggleMenu = () => {
                sidebar.classList.toggle('open');
                overlay.classList.toggle('active');
            };

            mobileMenuBtn.addEventListener('click', toggleMenu);
            overlay.addEventListener('click', toggleMenu);

            // Close sidebar on navigation links in mobile mode
            const navLinks = document.querySelectorAll('.sidebar-nav a');
            navLinks.forEach(link => {
                link.addEventListener('click', () => {
                    sidebar.classList.remove('open');
                    overlay.classList.remove('active');
                });
            });
        }

        // Fetch stats to update badges initially
        updateBadges();
        // Update badges every 30 seconds
        setInterval(updateBadges, 30000);

        // Start polling for processing claims every 5 seconds
        setInterval(pollProcessingClaims, 5000);
    }

    /**
     * Update sidebar badge for pending review claims
     */
    async function updateBadges() {
        try {
            const stats = await API.getDashboardStats();
            const reviewCount = stats.needs_review ?? stats.pending_review ?? 0;
            const badge = document.getElementById('reviewBadge');
            if (badge) {
                if (reviewCount > 0) {
                    badge.textContent = reviewCount;
                    badge.style.display = 'inline-flex';
                } else {
                    badge.style.display = 'none';
                }
            }
        } catch (error) {
            console.error('Failed to update badges:', error);
        }
    }

    /**
     * Time display in top header
     */
    function updateHeaderTime() {
        const timeEl = document.getElementById('headerTime');
        if (!timeEl) return;
        const now = new Date();
        timeEl.textContent = now.toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true
        });
    }

    /**
     * Hash Router logic
     */
    function handleRouting() {
        const hash = window.location.hash || '#/dashboard';
        currentRoute = hash;

        // Reset parameters
        currentParams = {};

        // Parse path & params
        // e.g. #/claims/123 -> route: #/claims/:id
        // e.g. #/review/456 -> route: #/review/:id
        let routeKey = hash;
        
        if (hash.startsWith('#/claims/')) {
            const parts = hash.split('/');
            if (parts.length > 2 && parts[2]) {
                routeKey = '#/claims/:id';
                currentParams.id = parts[2];
            }
        } else if (hash.startsWith('#/review/')) {
            const parts = hash.split('/');
            if (parts.length > 2 && parts[2]) {
                routeKey = '#/review/:id';
                currentParams.id = parts[2];
            }
        }

        // Update active class in sidebar nav
        updateActiveNav(routeKey);

        // Clear existing modal overlays if open
        closeModal();

        // Render appropriate page
        renderPage(routeKey);
    }

    /**
     * Highlight current nav link
     */
    function updateActiveNav(routeKey) {
        const links = document.querySelectorAll('#sidebarNav .nav-link');
        links.forEach(link => {
            const href = link.getAttribute('href');
            
            // Map routing paths to nav highlighted buttons
            let isActive = false;
            if (routeKey === '#/dashboard' && href === '#/dashboard') isActive = true;
            else if (routeKey === '#/upload' && href === '#/upload') isActive = true;
            else if (routeKey.startsWith('#/claims') && href === '#/claims') isActive = true;
            else if (routeKey.startsWith('#/review') && href === '#/review') isActive = true;

            if (isActive) {
                link.classList.add('active');
            } else {
                link.classList.remove('active');
            }
        });
    }

    /**
     * Page Router Dispatch
     */
    function renderPage(routeKey) {
        // Show initial loading inside the container
        const content = document.getElementById('contentArea');
        if (!content) return;

        // Page transition class
        content.classList.remove('fade-in');
        
        // Trigger a reflow
        void content.offsetWidth;

        // Render according to matched page
        switch (routeKey) {
            case '#/dashboard':
                if (typeof renderDashboard === 'function') {
                    renderDashboard().then(() => content.classList.add('fade-in'));
                }
                break;
            case '#/upload':
                if (typeof renderUpload === 'function') {
                    renderUpload();
                    content.classList.add('fade-in');
                }
                break;
            case '#/claims':
                if (typeof renderClaims === 'function') {
                    renderClaims().then(() => content.classList.add('fade-in'));
                }
                break;
            case '#/claims/:id':
                if (typeof renderDetail === 'function') {
                    renderDetail(currentParams.id).then(() => content.classList.add('fade-in'));
                }
                break;
            case '#/review':
                if (typeof renderReview === 'function') {
                    renderReview().then(() => content.classList.add('fade-in'));
                }
                break;
            case '#/review/:id':
                if (typeof renderReviewDetail === 'function') {
                    renderReviewDetail(currentParams.id).then(() => content.classList.add('fade-in'));
                }
                break;
            default:
                // Fallback to dashboard
                window.location.hash = '#/dashboard';
                break;
        }
    }

    /**
     * Set Page Header
     */
    function setPageTitle(title, subtitle = '') {
        const titleEl = document.getElementById('pageTitle');
        const subtitleEl = document.getElementById('pageSubtitle');
        if (titleEl) titleEl.textContent = title;
        if (subtitleEl) subtitleEl.textContent = subtitle;
    }

    /**
     * Toast System
     */
    function showToast(type, title, message, duration = 5000) {
        const container = document.getElementById('toastContainer');
        if (!container) return;

        const toast = document.createElement('div');
        toast.className = `toast ${type}`; // type: success, error, info
        
        // Icons for toast
        let iconSvg = '';
        if (type === 'success') {
            iconSvg = `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>`;
        } else if (type === 'error') {
            iconSvg = `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;
        } else {
            iconSvg = `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`;
        }

        toast.innerHTML = `
            ${iconSvg}
            <div class="toast-content">
                <div class="toast-title">${title}</div>
                <div class="toast-message">${message}</div>
            </div>
            <button class="toast-close">&times;</button>
        `;

        // Handle Close button click
        toast.querySelector('.toast-close').addEventListener('click', () => {
            toast.classList.add('fade-out');
            setTimeout(() => toast.remove(), 300);
        });

        container.appendChild(toast);

        // Auto remove
        setTimeout(() => {
            if (toast.parentNode) {
                toast.classList.add('fade-out');
                setTimeout(() => toast.remove(), 300);
            }
        }, duration);
    }

    /**
     * Modal Dialog Box
     */
    let onModalConfirmCallback = null;

    function showModal(title, bodyHtml, onConfirm) {
        const overlay = document.getElementById('modalOverlay');
        const mTitle = document.getElementById('modalTitle');
        const mBody = document.getElementById('modalBody');
        const btnConfirm = document.getElementById('modalConfirm');
        const btnCancel = document.getElementById('modalCancel');
        const btnClose = document.getElementById('modalClose');

        if (!overlay || !mTitle || !mBody || !btnConfirm) return;

        mTitle.textContent = title;
        mBody.innerHTML = bodyHtml;
        onModalConfirmCallback = onConfirm;

        overlay.classList.add('active');

        // Handlers
        const cleanUp = () => {
            overlay.classList.remove('active');
            btnConfirm.removeEventListener('click', confirmClick);
            btnCancel.removeEventListener('click', cleanUp);
            btnClose.removeEventListener('click', cleanUp);
        };

        const confirmClick = () => {
            if (onModalConfirmCallback) onModalConfirmCallback();
            cleanUp();
        };

        btnConfirm.addEventListener('click', confirmClick);
        btnCancel.addEventListener('click', cleanUp);
        btnClose.addEventListener('click', cleanUp);
    }

    function closeModal() {
        const overlay = document.getElementById('modalOverlay');
        if (overlay) overlay.classList.remove('active');
    }

    const processingClaims = new Set();

    function trackProcessingClaim(claimId) {
        if (!claimId) return;
        processingClaims.add(claimId);
        updateBadges();
    }

    function refreshCurrentPage() {
        if (currentRoute) {
            renderPage(currentRoute);
        }
    }

    function truncateId(id) {
        if (id === null || id === undefined || id === '') return '—';
        const strId = String(id);
        if (strId.length <= 12) return strId;
        return strId.substring(0, 8) + '…';
    }

    async function pollProcessingClaims() {
        if (processingClaims.size === 0) return;

        for (const claimId of processingClaims) {
            try {
                const claim = await API.getClaim(claimId);
                const status = claim.status || 'uploaded';
                if (status !== 'processing' && status !== 'uploaded') {
                    processingClaims.delete(claimId);

                    let type = 'info';
                    let title = 'Processing Complete';
                    let message = `Claim ${truncateId(claimId)} has been processed.`;

                    if (status === 'approved') {
                        type = 'success';
                        message = `Claim ${truncateId(claimId)} has been approved.`;
                    } else if (status === 'rejected') {
                        type = 'error';
                        message = `Claim ${truncateId(claimId)} has been rejected.`;
                    } else if (status === 'needs_review') {
                        type = 'info';
                        message = `Claim ${truncateId(claimId)} requires manual review.`;
                    }

                    showToast(type, title, message);
                    updateBadges();
                    refreshCurrentPage();
                }
            } catch (error) {
                console.error(`Error polling claim ${claimId}:`, error);
            }
        }
    }

    // Initialize once document loads
    document.addEventListener('DOMContentLoaded', init);

    return {
        setPageTitle,
        showToast,
        showModal,
        closeModal,
        updateBadges,
        trackProcessingClaim,
        refreshCurrentPage
    };
})();

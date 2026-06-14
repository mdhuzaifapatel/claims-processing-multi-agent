/* ============================================================
   Claims AI — Dashboard Page
   ============================================================ */

async function renderDashboard() {
    const content = document.getElementById('contentArea');
    App.setPageTitle('Dashboard', 'Overview of claims processing');

    // Show skeleton loading
    content.innerHTML = `
        <div class="stats-grid stagger-children">
            ${Array(6).fill('<div class="skeleton skeleton-card"></div>').join('')}
        </div>
        <div class="table-container">
            <div class="table-header">
                <div class="skeleton skeleton-text md" style="width:200px"></div>
            </div>
            <div style="padding: 16px;">
                ${Array(5).fill('<div class="skeleton skeleton-row"></div>').join('')}
            </div>
        </div>
    `;

    try {
        // Fetch stats and recent claims in parallel
        const [stats, claimsData] = await Promise.all([
            API.getDashboardStats(),
            API.getClaims(null, 0, 10),
        ]);

        const claims = Array.isArray(claimsData) ? claimsData : (claimsData.claims || []);

        // Track processing claims
        claims.forEach(c => {
            const status = c.status || 'uploaded';
            if (status === 'processing' || status === 'uploaded') {
                App.trackProcessingClaim(c.claim_id || c.id);
            }
        });

        // Update review badge count
        const reviewCount = stats.needs_review || stats.pending_review || 0;
        const badge = document.getElementById('reviewBadge');
        if (badge) {
            if (reviewCount > 0) {
                badge.textContent = reviewCount;
                badge.style.display = 'inline-flex';
            } else {
                badge.style.display = 'none';
            }
        }

        content.innerHTML = `
            <div class="stats-grid stagger-children">
                ${buildStatCard('Total Claims', stats.total_claims ?? stats.total ?? 0, 'accent-cyan', iconTotal())}
                ${buildStatCard('Approved', stats.approved ?? 0, 'accent-green', iconApproved())}
                ${buildStatCard('Rejected', stats.rejected ?? 0, 'accent-red', iconRejected())}
                ${buildStatCard('Pending Review', stats.needs_review ?? stats.pending_review ?? 0, 'accent-amber', iconPending())}
                ${buildStatCard('Processing', stats.processing ?? 0, 'accent-blue', iconProcessing())}
                ${buildStatCard('Avg. Processing', formatDuration(stats.avg_processing_time), 'accent-purple', iconClock())}
            </div>

            <div class="table-container animate-slide-up">
                <div class="table-header">
                    <h3>Recent Claims</h3>
                    <a href="#/claims" class="btn btn-ghost btn-sm">View All →</a>
                </div>
                ${claims.length > 0 ? buildRecentTable(claims) : buildEmptyTable()}
            </div>
        `;

    } catch (error) {
        content.innerHTML = buildErrorState('Failed to load dashboard', error.message);
        App.showToast('error', 'Error', error.message);
    }
}

function buildStatCard(label, value, accentClass, iconSvg) {
    return `
        <div class="stat-card ${accentClass}">
            <div class="stat-card-header">
                <div class="stat-card-icon">${iconSvg}</div>
            </div>
            <div class="stat-card-value">${value}</div>
            <div class="stat-card-label">${label}</div>
        </div>
    `;
}

function buildRecentTable(claims) {
    const rows = claims.map(claim => {
        const claimId = claim.claim_id || claim.id;
        const claimant = claim.claimant_name || extractClaimantName(claim) || '—';
        const status = claim.status || 'uploaded';
        const confidence = claim.confidence_score != null ? claim.confidence_score : '—';
        const date = claim.created_at ? formatDate(claim.created_at) : '—';

        return `
            <tr class="clickable" onclick="window.location.hash='#/claims/${claimId}'">
                <td>${truncateId(claimId)}</td>
                <td>${escapeHtml(claimant)}</td>
                <td><span class="status-badge ${status.replace(/\s+/g, '_')}">${formatStatus(status)}</span></td>
                <td>${renderConfidenceInline(confidence)}</td>
                <td>${date}</td>
            </tr>
        `;
    }).join('');

    return `
        <div style="overflow-x: auto;">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>Claim #</th>
                        <th>Claimant</th>
                        <th>Status</th>
                        <th>Confidence</th>
                        <th>Submitted</th>
                    </tr>
                </thead>
                <tbody>${rows}</tbody>
            </table>
        </div>
    `;
}

function buildEmptyTable() {
    return `
        <div class="empty-state">
            <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2">
                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
                <polyline points="14 2 14 8 20 8"/>
            </svg>
            <p class="empty-state-title">No claims yet</p>
            <p class="empty-state-text">Upload your first disability claim to get started with AI-powered processing.</p>
            <a href="#/upload" class="btn btn-primary mt-lg">Upload a Claim</a>
        </div>
    `;
}

function buildErrorState(title, message) {
    return `
        <div class="empty-state">
            <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                <circle cx="12" cy="12" r="10"/>
                <line x1="12" y1="8" x2="12" y2="12"/>
                <line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
            <p class="empty-state-title">${title}</p>
            <p class="empty-state-text">${escapeHtml(message)}</p>
            <button class="btn btn-secondary mt-lg" onclick="renderDashboard()">Retry</button>
        </div>
    `;
}

// --- Helpers ---

function formatDate(dateStr) {
    try {
        const d = new Date(dateStr);
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
        return dateStr;
    }
}

function formatDateTime(dateStr) {
    try {
        const d = new Date(dateStr);
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
            ' ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    } catch {
        return dateStr;
    }
}

function formatDuration(seconds) {
    if (seconds == null || seconds === undefined) return '—';
    if (typeof seconds === 'string') return seconds;
    if (seconds < 60) return `${Math.round(seconds)}s`;
    if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
    return `${(seconds / 3600).toFixed(1)}h`;
}

function formatStatus(status) {
    if (!status) return 'Unknown';
    return status.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function truncateId(id) {
    if (id === null || id === undefined || id === '') return '—';
    const strId = String(id);
    if (strId.length <= 12) return strId;
    return strId.substring(0, 8) + '…';
}

function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function extractClaimantName(claim) {
    if (claim.claimant_name) return claim.claimant_name;
    const ed = claim.extracted_data || claim.extractedData;
    if (ed) {
        return ed.claimant_name || ed.name || ed.patient_name || ed.full_name || null;
    }
    return null;
}

function renderConfidenceInline(score) {
    if (score === '—' || score == null) return '<span class="text-muted">—</span>';
    const val = typeof score === 'number' ? score : parseFloat(score);
    if (isNaN(val)) return '<span class="text-muted">—</span>';

    const pct = Math.round(val * 100);
    // High confidence = good (green), low = bad (red)
    let cls = 'high';  // red by default in risk palette
    if (val > 0.7) cls = 'low';    // green — high confidence is good
    else if (val > 0.4) cls = 'medium';

    return `<span class="risk-gauge-label ${cls}">${pct}%</span>`;
}

// --- SVG Icons ---

function iconTotal() {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="var(--accent-cyan)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
        <polyline points="14 2 14 8 20 8"/>
        <line x1="16" y1="13" x2="8" y2="13"/>
        <line x1="16" y1="17" x2="8" y2="17"/>
    </svg>`;
}

function iconApproved() {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="var(--status-approved)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="20 6 9 17 4 12"/>
    </svg>`;
}

function iconRejected() {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="var(--status-rejected)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <line x1="18" y1="6" x2="6" y2="18"/>
        <line x1="6" y1="6" x2="18" y2="18"/>
    </svg>`;
}

function iconPending() {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="var(--status-needs-review)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
        <circle cx="12" cy="12" r="3"/>
    </svg>`;
}

function iconProcessing() {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="var(--status-processing)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="23 4 23 10 17 10"/>
        <path d="M20.49 15a9 9 0 11-2.12-9.36L23 10"/>
    </svg>`;
}

function iconClock() {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="var(--accent-purple)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="10"/>
        <polyline points="12 6 12 12 16 14"/>
    </svg>`;
}

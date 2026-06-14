/* ============================================================
   Claims AI — Claims List Page
   ============================================================ */

let currentSortField = null;
let currentSortDir = 'asc';
let currentFilter = 'all';
let allClaimsCache = [];

async function renderClaims() {
    const content = document.getElementById('contentArea');
    App.setPageTitle('All Claims', 'Browse and manage disability claims');

    currentSortField = null;
    currentSortDir = 'asc';
    currentFilter = 'all';

    content.innerHTML = `
        <div class="animate-fade-in">
            <div class="filter-tabs" id="filterTabs">
                <button class="filter-tab active" data-status="all">All</button>
                <button class="filter-tab" data-status="processing">Processing</button>
                <button class="filter-tab" data-status="approved">Approved</button>
                <button class="filter-tab" data-status="rejected">Rejected</button>
                <button class="filter-tab" data-status="needs_review">Needs Review</button>
                <button class="filter-tab" data-status="uploaded">Uploaded</button>
            </div>

            <div class="table-container" id="claimsTableContainer">
                <div style="padding: 16px;">
                    ${Array(6).fill('<div class="skeleton skeleton-row"></div>').join('')}
                </div>
            </div>
        </div>
    `;

    // Attach filter handlers
    document.getElementById('filterTabs').addEventListener('click', (e) => {
        const tab = e.target.closest('.filter-tab');
        if (!tab) return;

        document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');

        currentFilter = tab.dataset.status;
        renderClaimsTable();
    });

    await fetchAndRenderClaims();
}

async function fetchAndRenderClaims() {
    try {
        const data = await API.getClaims(null, 0, 100);
        allClaimsCache = Array.isArray(data) ? data : (data.claims || []);
        
        // Track processing claims
        allClaimsCache.forEach(c => {
            const status = c.status || 'uploaded';
            if (status === 'processing' || status === 'uploaded') {
                App.trackProcessingClaim(c.claim_id || c.id);
            }
        });

        renderClaimsTable();
    } catch (error) {
        document.getElementById('claimsTableContainer').innerHTML = buildErrorState('Failed to load claims', error.message);
        App.showToast('error', 'Error', error.message);
    }
}

function renderClaimsTable() {
    const container = document.getElementById('claimsTableContainer');
    if (!container) return;

    // Filter
    let filtered = allClaimsCache;
    if (currentFilter !== 'all') {
        filtered = allClaimsCache.filter(c => c.status === currentFilter);
    }

    // Sort
    if (currentSortField) {
        filtered = [...filtered].sort((a, b) => {
            let valA = getSortValue(a, currentSortField);
            let valB = getSortValue(b, currentSortField);

            if (typeof valA === 'string') valA = valA.toLowerCase();
            if (typeof valB === 'string') valB = valB.toLowerCase();

            if (valA < valB) return currentSortDir === 'asc' ? -1 : 1;
            if (valA > valB) return currentSortDir === 'asc' ? 1 : -1;
            return 0;
        });
    }

    if (filtered.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2">
                    <circle cx="11" cy="11" r="8"/>
                    <line x1="21" y1="21" x2="16.65" y2="16.65"/>
                </svg>
                <p class="empty-state-title">No claims found</p>
                <p class="empty-state-text">
                    ${currentFilter !== 'all'
                        ? `No claims with status "${formatStatus(currentFilter)}". Try a different filter.`
                        : 'Upload your first claim to get started.'
                    }
                </p>
                ${currentFilter === 'all' ? '<a href="#/upload" class="btn btn-primary mt-lg">Upload a Claim</a>' : ''}
            </div>
        `;
        return;
    }

    const sortIcon = (field) => {
        if (currentSortField !== field) return '<span class="sort-icon">↕</span>';
        return currentSortDir === 'asc'
            ? '<span class="sort-icon">↑</span>'
            : '<span class="sort-icon">↓</span>';
    };

    const sortClass = (field) => {
        if (currentSortField !== field) return 'sortable';
        return `sortable sort-${currentSortDir}`;
    };

    const rows = filtered.map(claim => {
        const claimId = claim.claim_id || claim.id;
        const claimant = claim.claimant_name || extractClaimantName(claim) || '—';
        const disability = claim.disability_type || extractDisabilityType(claim) || '—';
        const status = claim.status || 'uploaded';
        const confidence = claim.confidence_score;
        const date = claim.created_at ? formatDate(claim.created_at) : '—';

        return `
            <tr class="clickable" onclick="window.location.hash='#/claims/${claimId}'">
                <td>${truncateId(claimId)}</td>
                <td>${escapeHtml(claimant)}</td>
                <td>${escapeHtml(disability)}</td>
                <td><span class="status-badge ${status.replace(/\s+/g, '_')}">${formatStatus(status)}</span></td>
                <td>${renderConfidenceInline(confidence)}</td>
                <td>${date}</td>
                <td>
                    <a href="#/claims/${claimId}" class="btn btn-ghost btn-sm" onclick="event.stopPropagation()">View</a>
                </td>
            </tr>
        `;
    }).join('');

    container.innerHTML = `
        <div style="overflow-x: auto;">
            <table class="data-table" id="claimsDataTable">
                <thead>
                    <tr>
                        <th class="${sortClass('claim_id')}" data-sort="claim_id">Claim # ${sortIcon('claim_id')}</th>
                        <th class="${sortClass('claimant_name')}" data-sort="claimant_name">Claimant ${sortIcon('claimant_name')}</th>
                        <th class="${sortClass('disability_type')}" data-sort="disability_type">Disability Type ${sortIcon('disability_type')}</th>
                        <th class="${sortClass('status')}" data-sort="status">Status ${sortIcon('status')}</th>
                        <th class="${sortClass('confidence_score')}" data-sort="confidence_score">Confidence ${sortIcon('confidence_score')}</th>
                        <th class="${sortClass('created_at')}" data-sort="created_at">Submitted ${sortIcon('created_at')}</th>
                        <th>Actions</th>
                    </tr>
                </thead>
                <tbody>${rows}</tbody>
            </table>
        </div>
    `;

    // Attach sort handlers
    container.querySelectorAll('th.sortable').forEach(th => {
        th.addEventListener('click', () => {
            const field = th.dataset.sort;
            if (currentSortField === field) {
                currentSortDir = currentSortDir === 'asc' ? 'desc' : 'asc';
            } else {
                currentSortField = field;
                currentSortDir = 'asc';
            }
            renderClaimsTable();
        });
    });
}

function getSortValue(claim, field) {
    switch (field) {
        case 'claim_id': return claim.claim_id || claim.id || '';
        case 'claimant_name': return claim.claimant_name || extractClaimantName(claim) || '';
        case 'disability_type': return claim.disability_type || extractDisabilityType(claim) || '';
        case 'status': return claim.status || '';
        case 'confidence_score': return claim.confidence_score ?? -1;
        case 'created_at': return claim.created_at || '';
        default: return '';
    }
}

function extractDisabilityType(claim) {
    const ed = claim.extracted_data || claim.extractedData;
    if (ed) {
        return ed.disability_type || ed.condition || ed.diagnosis || null;
    }
    return null;
}

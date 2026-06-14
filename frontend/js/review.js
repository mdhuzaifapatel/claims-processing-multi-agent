/* ============================================================
   Claims AI — Review Page
   ============================================================ */

async function renderReview() {
    const content = document.getElementById('contentArea');
    App.setPageTitle('Pending Review', 'Claims requiring human review');

    content.innerHTML = `
        <div class="animate-fade-in">
            <div class="loading-screen">
                <div class="spinner"></div>
                <p>Loading claims for review...</p>
            </div>
        </div>
    `;

    try {
        const data = await API.getClaims('needs_review', 0, 50);
        const claims = Array.isArray(data) ? data : (data.claims || []);

        if (claims.length === 0) {
            content.innerHTML = `
                <div class="empty-state animate-fade-in">
                    <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2">
                        <polyline points="20 6 9 17 4 12"/>
                        <circle cx="12" cy="12" r="10" stroke-width="1.2"/>
                    </svg>
                    <p class="empty-state-title">All caught up!</p>
                    <p class="empty-state-text">There are no claims pending human review at this time.</p>
                    <a href="#/dashboard" class="btn btn-secondary mt-lg">Back to Dashboard</a>
                </div>
            `;
            return;
        }

        const cards = claims.map(claim => {
            const claimId = claim.claim_id || claim.id;
            const claimant = claim.claimant_name || extractClaimantName(claim) || '—';
            const disability = claim.disability_type || extractDisabilityType(claim) || '—';
            const confidence = claim.confidence_score;
            const date = claim.created_at ? formatDate(claim.created_at) : '—';

            return `
                <div class="review-card" onclick="window.location.hash='#/review/${claimId}'">
                    <div class="review-card-header">
                        <span class="review-card-id">${truncateId(claimId)}</span>
                        <span class="status-badge needs_review">Needs Review</span>
                    </div>
                    <div class="review-card-body">
                        <div class="review-card-field">
                            <span class="label">Claimant</span>
                            <span class="value">${escapeHtml(claimant)}</span>
                        </div>
                        <div class="review-card-field">
                            <span class="label">Disability</span>
                            <span class="value">${escapeHtml(disability)}</span>
                        </div>
                        <div class="review-card-field">
                            <span class="label">Confidence</span>
                            <span class="value">${renderConfidenceInline(confidence)}</span>
                        </div>
                        <div class="review-card-field">
                            <span class="label">Submitted</span>
                            <span class="value">${date}</span>
                        </div>
                    </div>
                    <div class="flex items-center justify-between">
                        <span class="text-muted" style="font-size:0.78rem;">Click to review</span>
                        <span class="btn btn-ghost btn-sm">Open →</span>
                    </div>
                </div>
            `;
        }).join('');

        content.innerHTML = `
            <div class="animate-fade-in">
                <p class="text-muted mb-lg">${claims.length} claim${claims.length !== 1 ? 's' : ''} awaiting review</p>
                <div class="review-cards-grid stagger-children">${cards}</div>
            </div>
        `;

    } catch (error) {
        content.innerHTML = buildErrorState('Failed to load review queue', error.message);
        App.showToast('error', 'Error', error.message);
    }
}

async function renderReviewDetail(claimId) {
    const content = document.getElementById('contentArea');
    App.setPageTitle('Review Claim', 'Make a decision on this claim');

    content.innerHTML = `
        <div class="page-header-row">
            <button class="btn btn-ghost" onclick="window.location.hash='#/review'">← Back to Review Queue</button>
        </div>
        <div class="loading-screen">
            <div class="spinner"></div>
            <p>Loading claim for review...</p>
        </div>
    `;

    try {
        const claim = await API.getClaim(claimId);
        const displayId = claim.claim_number || claim.claim_id || claim.id || claimId;
        const status = claim.status || 'needs_review';
        const extractedData = claim.extracted_data || claim.extractedData || {};
        const validationResults = claim.validation_results || claim.validationResults || claim.validation || {};
        const confidenceScore = claim.confidence_score;
        const reasoning = claim.decision_reasoning || '';

        App.setPageTitle(`Review: ${truncateId(displayId)}`, 'Make a decision on this claim');

        content.innerHTML = `
            <div class="page-header-row animate-fade-in">
                <button class="btn btn-ghost" onclick="window.location.hash='#/review'">← Back to Review Queue</button>
            </div>

            <div class="claim-header animate-fade-in">
                <h3>Review Claim ${truncateId(displayId)}</h3>
                <span class="status-badge ${status.replace(/\s+/g, '_')}">${formatStatus(status)}</span>
            </div>

            <div class="detail-layout">
                <div class="detail-main animate-slide-up">
                    ${renderExtractedDataSection(extractedData)}
                    ${renderValidationSection(validationResults)}

                    ${confidenceScore != null || reasoning ? `
                        <div class="detail-section">
                            <div class="section-title">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M12 2a10 10 0 100 20 10 10 0 000-20z"/>
                                    <path d="M12 16v-4"/>
                                    <path d="M12 8h.01"/>
                                </svg>
                                AI Recommendation
                            </div>
                            <div class="glass-card">
                                ${confidenceScore != null ? `
                                    <div class="mb-md">
                                        <span style="font-size: 0.82rem; color: var(--text-muted);">Confidence Score</span>
                                        <div class="risk-gauge mt-sm">
                                            <div class="risk-gauge-bar">
                                                <div class="risk-gauge-fill ${confidenceScore > 0.7 ? 'low' : confidenceScore > 0.4 ? 'medium' : 'high'}" style="width: ${Math.round(confidenceScore * 100)}%"></div>
                                            </div>
                                            <span class="risk-gauge-label ${confidenceScore > 0.7 ? 'low' : confidenceScore > 0.4 ? 'medium' : 'high'}">${Math.round(confidenceScore * 100)}%</span>
                                        </div>
                                    </div>
                                ` : ''}
                                ${reasoning ? `
                                    <div>
                                        <span style="font-size: 0.82rem; color: var(--text-muted);">AI Reasoning</span>
                                        <p style="margin-top: 8px; font-size: 0.88rem; color: var(--text-secondary); line-height: 1.7;">${escapeHtml(reasoning)}</p>
                                    </div>
                                ` : ''}
                            </div>
                        </div>
                    ` : ''}
                </div>

                <div class="detail-sidebar animate-slide-up" style="animation-delay: 100ms;">
                    <div class="detail-section">
                        <div class="section-title">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/>
                                <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/>
                            </svg>
                            Your Decision
                        </div>
                        <div class="glass-card">
                            <div class="form-group">
                                <label class="form-label">Reviewer Notes</label>
                                <textarea class="form-textarea" id="reviewNotes" placeholder="Add any notes about your decision..." rows="5"></textarea>
                            </div>

                            <div class="review-actions">
                                <button class="btn btn-success btn-lg" id="approveBtn">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" width="18" height="18">
                                        <polyline points="20 6 9 17 4 12"/>
                                    </svg>
                                    Approve
                                </button>
                                <button class="btn btn-danger btn-lg" id="rejectBtn">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" width="18" height="18">
                                        <line x1="18" y1="6" x2="6" y2="18"/>
                                        <line x1="6" y1="6" x2="18" y2="18"/>
                                    </svg>
                                    Reject
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;

        // Attach handlers
        document.getElementById('approveBtn').addEventListener('click', () => {
            confirmReview(claimId, 'approved');
        });

        document.getElementById('rejectBtn').addEventListener('click', () => {
            confirmReview(claimId, 'rejected');
        });

    } catch (error) {
        content.innerHTML = `
            <div class="page-header-row">
                <button class="btn btn-ghost" onclick="window.location.hash='#/review'">← Back to Review Queue</button>
            </div>
            ${buildErrorState('Failed to load claim for review', error.message)}
        `;
        App.showToast('error', 'Error', error.message);
    }
}

function confirmReview(claimId, decision) {
    const notes = document.getElementById('reviewNotes')?.value || '';
    const actionLabel = decision === 'approved' ? 'Approve' : 'Reject';
    const actionColor = decision === 'approved' ? 'var(--status-approved)' : 'var(--status-rejected)';

    App.showModal(
        `${actionLabel} Claim?`,
        `<p>Are you sure you want to <strong style="color: ${actionColor}">${actionLabel.toLowerCase()}</strong> this claim?</p>
         ${notes ? `<p style="margin-top: 12px; font-size: 0.85rem; color: var(--text-muted);">Your notes: "${escapeHtml(notes)}"</p>` : ''}
         <p style="margin-top: 12px; font-size: 0.82rem; color: var(--text-muted);">This action cannot be undone.</p>`,
        async () => {
            const approveBtn = document.getElementById('approveBtn');
            const rejectBtn = document.getElementById('rejectBtn');

            if (approveBtn) { approveBtn.classList.add('loading'); approveBtn.disabled = true; }
            if (rejectBtn) { rejectBtn.classList.add('loading'); rejectBtn.disabled = true; }

            try {
                await API.submitReview(claimId, decision, notes);
                App.showToast('success', 'Review Submitted', `Claim has been ${decision}.`);
                window.location.hash = '#/claims';
            } catch (error) {
                App.showToast('error', 'Review Failed', error.message);
                if (approveBtn) { approveBtn.classList.remove('loading'); approveBtn.disabled = false; }
                if (rejectBtn) { rejectBtn.classList.remove('loading'); rejectBtn.disabled = false; }
            }
        }
    );
}

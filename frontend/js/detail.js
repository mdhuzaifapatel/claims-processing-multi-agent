/* ============================================================
   Claims AI — Claim Detail Page
   ============================================================ */

async function renderDetail(claimId) {
    const content = document.getElementById('contentArea');
    App.setPageTitle('Claim Details', 'Viewing claim information');

    // Loading state
    content.innerHTML = `
        <div class="page-header-row">
            <button class="btn btn-ghost" onclick="window.location.hash='#/claims'">← Back to Claims</button>
        </div>
        <div class="loading-screen">
            <div class="spinner"></div>
            <p>Loading claim details...</p>
        </div>
    `;

    try {
        // Fetch claim and audit logs in parallel
        let claim, auditLogs = [];
        try {
            [claim, auditLogs] = await Promise.all([
                API.getClaim(claimId),
                API.getAuditLogs(claimId).catch(() => []),
            ]);
        } catch (err) {
            claim = await API.getClaim(claimId);
        }

        if (!Array.isArray(auditLogs)) {
            auditLogs = auditLogs?.logs || auditLogs?.audit_logs || [];
        }

        const status = claim.status || 'uploaded';
        
        // Track processing claim
        if (status === 'processing' || status === 'uploaded') {
            App.trackProcessingClaim(claimId);
        }

        const displayId = claim.claim_number || claim.claim_id || claim.id || claimId;
        const extractedData = claim.extracted_data || claim.extractedData || {};
        const validationResults = claim.validation_results || claim.validationResults || claim.validation || {};
        const decision = {
            decision: claim.decision,
            reasoning: claim.decision_reasoning
        };
        const confidenceScore = claim.confidence_score;

        App.setPageTitle(`Claim ${truncateId(displayId)}`, `Status: ${formatStatus(status)}`);

        content.innerHTML = `
            <div class="page-header-row animate-fade-in">
                <button class="btn btn-ghost" onclick="window.location.hash='#/claims'">← Back to Claims</button>
                ${status === 'needs_review' ? `<a href="#/review/${claimId}" class="btn btn-primary">Go to Review</a>` : ''}
            </div>

            <div class="claim-header animate-fade-in">
                <h3>Claim ${truncateId(displayId)}</h3>
                <span class="status-badge ${status.replace(/\s+/g, '_')}">${formatStatus(status)}</span>
            </div>

            <div class="detail-layout">
                <div class="detail-main animate-slide-up">
                    ${renderExtractedDataSection(extractedData)}
                    ${renderValidationSection(validationResults)}
                    ${renderDecisionSection(decision, confidenceScore, status)}
                </div>
                <div class="detail-sidebar animate-slide-up" style="animation-delay: 100ms;">
                    ${renderAuditTimeline(auditLogs)}
                </div>
            </div>
        `;

    } catch (error) {
        content.innerHTML = `
            <div class="page-header-row">
                <button class="btn btn-ghost" onclick="window.location.hash='#/claims'">← Back to Claims</button>
            </div>
            ${buildErrorState('Failed to load claim', error.message)}
        `;
        App.showToast('error', 'Error', error.message);
    }
}

function renderExtractedDataSection(data) {
    if (typeof data === 'string') {
        try { data = JSON.parse(data); } catch (e) { data = {}; }
    }
    const fields = Object.entries(data);

    if (fields.length === 0) {
        return `
            <div class="detail-section">
                <div class="section-title">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                        <rect x="3" y="3" width="18" height="18" rx="2"/>
                        <line x1="9" y1="9" x2="15" y2="9"/>
                        <line x1="9" y1="13" x2="15" y2="13"/>
                        <line x1="9" y1="17" x2="12" y2="17"/>
                    </svg>
                    Extracted Data
                </div>
                <div class="glass-card">
                    <p class="text-muted">No data extracted yet. The claim may still be processing.</p>
                </div>
            </div>
        `;
    }

    const fieldsHtml = fields.map(([key, value]) => {
        const label = key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        const displayValue = formatFieldValue(value);
        return `
            <div class="data-field">
                <div class="data-field-label">${escapeHtml(label)}</div>
                <div class="data-field-value">${displayValue}</div>
            </div>
        `;
    }).join('');

    return `
        <div class="detail-section">
            <div class="section-title">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="2"/>
                    <line x1="9" y1="9" x2="15" y2="9"/>
                    <line x1="9" y1="13" x2="15" y2="13"/>
                    <line x1="9" y1="17" x2="12" y2="17"/>
                </svg>
                Extracted Data
            </div>
            <div class="glass-card">
                <div class="data-grid">${fieldsHtml}</div>
            </div>
        </div>
    `;
}

function renderValidationSection(validation) {
    if (typeof validation === 'string') {
        try { validation = JSON.parse(validation); } catch (e) { validation = {}; }
    }
    let checks = [];

    if (Array.isArray(validation)) {
        checks = validation;
    } else if (validation && typeof validation === 'object') {
        // Could be { checks: [...] } or { field: true/false }
        if (validation.checks && Array.isArray(validation.checks)) {
            checks = validation.checks;
        } else {
            checks = Object.entries(validation).map(([key, value]) => {
                if (typeof value === 'boolean') {
                    return { name: key, passed: value };
                } else if (typeof value === 'object' && value !== null) {
                    return { name: key, passed: value.passed ?? value.valid ?? true, message: value.message || value.detail };
                }
                return { name: key, passed: true, message: String(value) };
            });
        }
    }

    if (checks.length === 0) {
        return `
            <div class="detail-section">
                <div class="section-title">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M9 11l3 3L22 4"/>
                        <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/>
                    </svg>
                    Validation Results
                </div>
                <div class="glass-card">
                    <p class="text-muted">No validation results available yet.</p>
                </div>
            </div>
        `;
    }

    const checksHtml = checks.map(check => {
        const name = (check.name || check.check || check.rule || 'Check').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        const passed = check.passed ?? check.valid ?? check.is_valid ?? true;
        const passClass = passed ? 'pass' : 'fail';
        const icon = passed ? '✓' : '✕';
        const statusText = passed ? 'Passed' : 'Failed';

        return `
            <div class="validation-item">
                <div class="validation-icon ${passClass}">${icon}</div>
                <span class="validation-name">${escapeHtml(name)}</span>
                <span class="validation-status ${passClass}">${statusText}</span>
            </div>
        `;
    }).join('');

    return `
        <div class="detail-section">
            <div class="section-title">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M9 11l3 3L22 4"/>
                    <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/>
                </svg>
                Validation Results
            </div>
            <div class="glass-card">
                <div class="validation-list">${checksHtml}</div>
            </div>
        </div>
    `;
}

function renderDecisionSection(decision, confidenceScore, status) {
    const decisionText = decision.decision || decision.result || status;
    const reasoning = decision.reasoning || decision.explanation || decision.notes || '';

    const score = confidenceScore != null ? confidenceScore : null;
    // High confidence = good (green), low = bad (red)
    let scoreClass = 'high';  // red by default
    let scorePct = 0;
    if (score != null) {
        scorePct = Math.round(score * 100);
        if (score > 0.7) scoreClass = 'low';      // green — high confidence is good
        else if (score > 0.4) scoreClass = 'medium';
    }

    return `
        <div class="detail-section">
            <div class="section-title">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="12" cy="12" r="10"/>
                    <polyline points="12 6 12 12 16 14"/>
                </svg>
                Decision
            </div>
            <div class="decision-card ${status.replace(/\s+/g, '_')}">
                <div class="flex items-center justify-between gap-md" style="flex-wrap: wrap;">
                    <span class="status-badge ${status.replace(/\s+/g, '_')}" style="font-size: 0.85rem; padding: 6px 16px;">
                        ${formatStatus(decisionText)}
                    </span>
                </div>

                ${score != null ? `
                    <div class="mt-lg">
                        <div class="flex items-center justify-between mb-sm">
                            <span style="font-size: 0.82rem; color: var(--text-muted);">Confidence Score</span>
                        </div>
                        <div class="risk-gauge">
                            <div class="risk-gauge-bar">
                                <div class="risk-gauge-fill ${scoreClass}" style="width: ${scorePct}%"></div>
                            </div>
                            <span class="risk-gauge-label ${scoreClass}">${scorePct}%</span>
                        </div>
                    </div>
                ` : ''}

                ${reasoning ? `<div class="decision-reasoning">${escapeHtml(reasoning)}</div>` : ''}
            </div>
        </div>
    `;
}

function renderAuditTimeline(logs) {
    if (!logs || logs.length === 0) {
        return `
            <div class="detail-section">
                <div class="section-title">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="12" cy="12" r="10"/>
                        <polyline points="12 6 12 12 16 14"/>
                    </svg>
                    Audit Trail
                </div>
                <div class="glass-card">
                    <p class="text-muted">No audit log entries yet.</p>
                </div>
            </div>
        `;
    }

    const timelineItems = logs.map(log => {
        const agent = log.agent_name || log.agent || log.actor || 'System';
        const action = log.action || log.event || 'Action';
        const details = log.details || log.description || log.message || '';
        const timestamp = log.timestamp || log.created_at;
        const timeStr = timestamp ? formatDateTime(timestamp) : '';

        return `
            <div class="timeline-item">
                <div class="timeline-dot"></div>
                <div class="timeline-content">
                    <div class="timeline-header">
                        <span class="timeline-agent">${escapeHtml(agent)}</span>
                        <span class="timeline-time">${timeStr}</span>
                    </div>
                    <div class="timeline-action">${escapeHtml(formatFieldLabel(action))}</div>
                    ${details ? `<div class="timeline-details">${escapeHtml(typeof details === 'object' ? JSON.stringify(details, null, 2) : String(details))}</div>` : ''}
                </div>
            </div>
        `;
    }).join('');

    return `
        <div class="detail-section">
            <div class="section-title">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="12" cy="12" r="10"/>
                    <polyline points="12 6 12 12 16 14"/>
                </svg>
                Audit Trail
            </div>
            <div class="glass-card">
                <div class="timeline">${timelineItems}</div>
            </div>
        </div>
    `;
}

// --- Helpers ---

function formatFieldValue(value) {
    if (value == null) return '<span class="text-muted">—</span>';
    if (typeof value === 'boolean') {
        return value
            ? '<span class="text-success">Yes</span>'
            : '<span class="text-danger">No</span>';
    }
    if (Array.isArray(value)) {
        return value.map(v => escapeHtml(String(v))).join(', ') || '<span class="text-muted">—</span>';
    }
    if (typeof value === 'object') {
        return '<span class="text-muted">' + escapeHtml(JSON.stringify(value)) + '</span>';
    }
    return escapeHtml(String(value));
}

function formatFieldLabel(str) {
    if (!str) return '';
    return str.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

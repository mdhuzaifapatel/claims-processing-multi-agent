/* ============================================================
   Claims AI — API Client
   ============================================================ */

const API = (() => {
    const BASE_URL = 'http://localhost:8000';

    /**
     * Core fetch wrapper with error handling
     */
    async function request(endpoint, options = {}) {
        const url = `${BASE_URL}${endpoint}`;

        const defaultHeaders = {};
        // Don't set Content-Type for FormData (browser will set with boundary)
        if (!(options.body instanceof FormData)) {
            defaultHeaders['Content-Type'] = 'application/json';
        }

        const config = {
            ...options,
            headers: {
                ...defaultHeaders,
                ...options.headers,
            },
        };

        try {
            const response = await fetch(url, config);

            if (!response.ok) {
                let errorMessage = `Request failed (${response.status})`;
                try {
                    const errorBody = await response.json();
                    errorMessage = errorBody.detail || errorBody.message || errorMessage;
                } catch {
                    // If error body isn't JSON, use status text
                    errorMessage = response.statusText || errorMessage;
                }
                throw new Error(errorMessage);
            }

            // Handle 204 No Content
            if (response.status === 204) {
                return null;
            }

            return await response.json();
        } catch (error) {
            if (error.name === 'TypeError' && error.message === 'Failed to fetch') {
                throw new Error('Unable to connect to the server. Please check that the API is running.');
            }
            throw error;
        }
    }

    /**
     * Upload a claim document
     * POST /api/claims/upload
     */
    async function uploadClaim(file) {
        const formData = new FormData();
        formData.append('file', file);

        return request('/api/claims/upload', {
            method: 'POST',
            body: formData,
        });
    }

    /**
     * Get list of claims with optional filters
     * GET /api/claims?status=...&skip=...&limit=...
     */
    async function getClaims(status = null, skip = 0, limit = 50) {
        const params = new URLSearchParams();
        if (status && status !== 'all') {
            params.append('status', status);
        }
        if (skip > 0) {
            params.append('skip', skip.toString());
        }
        if (limit) {
            params.append('limit', limit.toString());
        }

        const query = params.toString();
        return request(`/api/claims${query ? '?' + query : ''}`);
    }

    /**
     * Get a single claim by ID
     * GET /api/claims/{claimId}
     */
    async function getClaim(claimId) {
        return request(`/api/claims/${claimId}`);
    }

    /**
     * Submit a human review decision
     * POST /api/claims/{claimId}/review
     */
    async function submitReview(claimId, decision, notes) {
        return request(`/api/claims/${claimId}/review`, {
            method: 'POST',
            body: JSON.stringify({
                decision,
                notes,
            }),
        });
    }

    /**
     * Get dashboard statistics
     * GET /api/dashboard/stats
     */
    async function getDashboardStats() {
        return request('/api/dashboard/stats');
    }

    /**
     * Get audit logs for a claim
     * GET /api/claims/{claimId}/audit-logs
     */
    async function getAuditLogs(claimId) {
        return request(`/api/claims/${claimId}/audit-logs`);
    }

    // Public API
    return {
        uploadClaim,
        getClaims,
        getClaim,
        submitReview,
        getDashboardStats,
        getAuditLogs,
    };
})();

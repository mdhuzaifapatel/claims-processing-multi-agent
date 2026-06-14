/* ============================================================
   Claims AI — Upload Page
   ============================================================ */

function renderUpload() {
    const content = document.getElementById('contentArea');
    App.setPageTitle('Upload Claim', 'Submit a new disability claim document');

    content.innerHTML = `
        <div class="glass-card animate-slide-up" style="max-width: 640px;">
            <div class="section-title mb-lg">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
                    <polyline points="17 8 12 3 7 8"/>
                    <line x1="12" y1="3" x2="12" y2="15"/>
                </svg>
                Upload Document
            </div>

            <div class="dropzone" id="dropzone">
                <svg class="dropzone-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
                    <polyline points="17 8 12 3 7 8"/>
                    <line x1="12" y1="3" x2="12" y2="15"/>
                </svg>
                <p class="dropzone-text">Drag & drop your file here, or <strong>click to browse</strong></p>
                <p class="dropzone-hint">Accepted: PDF, PNG, JPG, JPEG, TIFF — Max 20MB</p>
                <input type="file" id="fileInput" accept=".pdf,.png,.jpg,.jpeg,.tiff,.tif">
            </div>

            <div id="filePreviewArea"></div>
            <div id="uploadProgressArea"></div>
            <div id="uploadActions" class="mt-lg" style="display:none;">
                <button class="btn btn-primary btn-lg w-full" id="uploadBtn">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18">
                        <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
                        <polyline points="17 8 12 3 7 8"/>
                        <line x1="12" y1="3" x2="12" y2="15"/>
                    </svg>
                    Upload & Process Claim
                </button>
            </div>
        </div>

        <div id="uploadSuccessArea"></div>
    `;

    initUploadHandlers();
}

function initUploadHandlers() {
    const dropzone = document.getElementById('dropzone');
    const fileInput = document.getElementById('fileInput');
    const previewArea = document.getElementById('filePreviewArea');
    const actionsArea = document.getElementById('uploadActions');
    const uploadBtn = document.getElementById('uploadBtn');
    const progressArea = document.getElementById('uploadProgressArea');
    const successArea = document.getElementById('uploadSuccessArea');

    let selectedFile = null;

    const ACCEPTED_TYPES = [
        'application/pdf',
        'image/png',
        'image/jpeg',
        'image/tiff',
    ];

    const ACCEPTED_EXTENSIONS = ['.pdf', '.png', '.jpg', '.jpeg', '.tiff', '.tif'];

    function isValidFile(file) {
        const ext = '.' + file.name.split('.').pop().toLowerCase();
        return ACCEPTED_TYPES.includes(file.type) || ACCEPTED_EXTENSIONS.includes(ext);
    }

    function formatFileSize(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / 1048576).toFixed(1) + ' MB';
    }

    function getFileIcon(name) {
        const ext = name.split('.').pop().toLowerCase();
        if (ext === 'pdf') return '📄';
        if (['png', 'jpg', 'jpeg', 'tiff', 'tif'].includes(ext)) return '🖼️';
        return '📎';
    }

    function showFilePreview(file) {
        selectedFile = file;
        previewArea.innerHTML = `
            <div class="file-preview">
                <div class="file-preview-icon">${getFileIcon(file.name)}</div>
                <div class="file-preview-info">
                    <div class="file-preview-name">${escapeHtml(file.name)}</div>
                    <div class="file-preview-size">${formatFileSize(file.size)}</div>
                </div>
                <button class="file-preview-remove" id="removeFile" title="Remove file">✕</button>
            </div>
        `;
        actionsArea.style.display = 'block';
        successArea.innerHTML = '';

        document.getElementById('removeFile').addEventListener('click', () => {
            selectedFile = null;
            previewArea.innerHTML = '';
            actionsArea.style.display = 'none';
            fileInput.value = '';
        });
    }

    function handleFiles(files) {
        if (files.length === 0) return;
        const file = files[0];

        if (!isValidFile(file)) {
            App.showToast('error', 'Invalid File', 'Please upload a PDF, PNG, JPG, JPEG, or TIFF file.');
            return;
        }

        if (file.size > 20 * 1024 * 1024) {
            App.showToast('error', 'File Too Large', 'Maximum file size is 20MB.');
            return;
        }

        showFilePreview(file);
    }

    // Click to browse
    dropzone.addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', (e) => {
        handleFiles(e.target.files);
    });

    // Drag & drop
    dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropzone.classList.add('drag-over');
    });

    dropzone.addEventListener('dragleave', () => {
        dropzone.classList.remove('drag-over');
    });

    dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('drag-over');
        handleFiles(e.dataTransfer.files);
    });

    // Upload
    uploadBtn.addEventListener('click', async () => {
        if (!selectedFile) return;

        uploadBtn.classList.add('loading');
        uploadBtn.disabled = true;

        // Show simulated progress
        progressArea.innerHTML = `
            <div class="upload-progress">
                <div class="upload-progress-label">
                    <span>Uploading & processing...</span>
                    <span id="progressPct">0%</span>
                </div>
                <div class="progress-bar">
                    <div class="progress-bar-fill" id="progressFill" style="width: 0%"></div>
                </div>
            </div>
        `;

        // Simulate progress
        const progressFill = document.getElementById('progressFill');
        const progressPct = document.getElementById('progressPct');
        let progress = 0;
        const progressInterval = setInterval(() => {
            if (progress < 85) {
                progress += Math.random() * 15;
                progress = Math.min(progress, 85);
                progressFill.style.width = progress + '%';
                progressPct.textContent = Math.round(progress) + '%';
            }
        }, 300);
        try {
            const result = await API.uploadClaim(selectedFile);

            clearInterval(progressInterval);
            progressFill.style.width = '100%';
            progressPct.textContent = '100%';

            const claimId = result.claim_id || result.id;
            if (claimId) {
                App.trackProcessingClaim(claimId);
            }

            setTimeout(() => {
                progressArea.innerHTML = '';
                actionsArea.style.display = 'none';
                previewArea.innerHTML = '';
                dropzone.style.display = 'none';

                successArea.innerHTML = `
                    <div class="glass-card upload-success animate-fade-in" style="max-width: 640px;">
                        <svg class="upload-success-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M22 11.08V12a10 10 0 11-5.93-9.14"/>
                            <polyline points="22 4 12 14.01 9 11.01"/>
                        </svg>
                        <h3>Claim Uploaded Successfully!</h3>
                        <p>Your claim has been submitted and is being processed by our AI agents.</p>
                        ${claimId ? `<p class="text-muted mt-sm">Claim ID: <strong class="text-accent">${truncateId(claimId)}</strong></p>` : ''}
                        <div class="flex gap-md justify-center mt-lg" style="justify-content: center;">
                            ${claimId ? `<a href="#/claims/${claimId}" class="btn btn-primary">View Claim Details</a>` : ''}
                            <button class="btn btn-secondary" onclick="renderUpload()">Upload Another</button>
                        </div>
                    </div>
                `;

                App.showToast('success', 'Upload Complete', 'Claim has been submitted for processing.');
            }, 400);

        } catch (error) {
            clearInterval(progressInterval);
            progressArea.innerHTML = '';
            uploadBtn.classList.remove('loading');
            uploadBtn.disabled = false;
            App.showToast('error', 'Upload Failed', error.message);
        }
    });
}

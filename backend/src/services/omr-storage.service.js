const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const STORAGE_ROOT = process.env.OMR_STORAGE_PATH
    ? path.resolve(process.env.OMR_STORAGE_PATH)
    : path.resolve(__dirname, '../../storage');

const SCANS_DIR = path.join(STORAGE_ROOT, 'omr-scans');
const ARTIFACTS_DIR = path.join(STORAGE_ROOT, 'artifacts');

// Ensure base directories exist
function ensureDirs() {
    if (!fs.existsSync(SCANS_DIR)) {
        fs.mkdirSync(SCANS_DIR, { recursive: true });
    }
    if (!fs.existsSync(ARTIFACTS_DIR)) {
        fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    }
}
ensureDirs();

function getSigningSecret() {
    return process.env.JWT_ACCESS_SECRET || process.env.OMR_SIGNING_SECRET || 'olms-omr-storage-secret-key-default';
}

function computeSha256(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Validate and sanitize relative file paths to prevent directory traversal.
 */
function resolveSafePath(baseDir, relativePath) {
    const sanitized = path.normalize(relativePath).replace(/^(\.\.[\/\\])+/, '');
    const resolved = path.resolve(baseDir, sanitized);
    if (!resolved.startsWith(path.resolve(baseDir) + path.sep) && resolved !== path.resolve(baseDir)) {
        const err = new Error('Access to the requested file path is forbidden.');
        err.code = 'PATH_TRAVERSAL_FORBIDDEN';
        err.status = 403;
        throw err;
    }
    return resolved;
}

/**
 * Save an uploaded scan image file into private storage.
 */
async function saveScanFile(examId, buffer, mimeType = 'image/jpeg') {
    ensureDirs();
    const examDir = path.join(SCANS_DIR, String(examId));
    if (!fs.existsSync(examDir)) {
        fs.mkdirSync(examDir, { recursive: true });
    }

    const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    const fileId = crypto.randomUUID();
    const fileName = `${fileId}.${ext}`;
    const relativePath = path.join('omr-scans', String(examId), fileName).replace(/\\/g, '/');
    const fullPath = path.join(examDir, fileName);

    await fs.promises.writeFile(fullPath, buffer);
    const checksum = computeSha256(buffer);

    return {
        relativePath,
        fullPath,
        filePath: fullPath,
        checksum,
        sizeBytes: buffer.length,
        fileSizeBytes: buffer.length,
        fileName
    };
}

/**
 * Alias for saveScanFile with originalName.
 */
async function saveScanImage(examId, originalName, buffer) {
    ensureDirs();
    const safeName = path.basename(originalName || 'scan.jpg').replace(/[^a-zA-Z0-9._-]/g, '_');
    const examDir = path.join(SCANS_DIR, String(examId));
    if (!fs.existsSync(examDir)) {
        fs.mkdirSync(examDir, { recursive: true });
    }

    const fileId = crypto.randomUUID();
    const fileName = `${fileId}_${safeName}`;
    const fullPath = path.join(examDir, fileName);
    const relativePath = path.join('omr-scans', String(examId), fileName).replace(/\\/g, '/');

    await fs.promises.writeFile(fullPath, buffer);
    const checksum = computeSha256(buffer);

    return {
        relativePath,
        fullPath,
        filePath: fullPath,
        checksum,
        sizeBytes: buffer.length,
        fileSizeBytes: buffer.length,
        fileName
    };
}

/**
 * Read a scan image file buffer.
 */
async function readScanFile(relativePath) {
    const fullPath = resolveSafePath(STORAGE_ROOT, relativePath);
    if (!fs.existsSync(fullPath)) {
        const err = new Error('Scan image file not found.');
        err.code = 'FILE_NOT_FOUND';
        err.status = 404;
        throw err;
    }
    return fs.promises.readFile(fullPath);
}

/**
 * Save a generated PDF artifact file (exam booklet, OMR sheet, answer key).
 */
async function saveArtifactFile(examId, artifactType, buffer, ext = 'pdf') {
    ensureDirs();
    const examDir = path.join(ARTIFACTS_DIR, String(examId));
    if (!fs.existsSync(examDir)) {
        fs.mkdirSync(examDir, { recursive: true });
    }

    const fileId = crypto.randomUUID();
    const fileName = `${artifactType.toLowerCase()}_${fileId}.${ext}`;
    const relativePath = path.join('artifacts', String(examId), fileName).replace(/\\/g, '/');
    const fullPath = path.join(examDir, fileName);

    await fs.promises.writeFile(fullPath, buffer);

    return {
        relativePath,
        fullPath,
        filePath: fullPath,
        sizeBytes: buffer.length,
        fileSizeBytes: buffer.length,
        fileName
    };
}

/**
 * Save print artifact with specific filename.
 */
async function savePrintArtifact(examId, fileName, buffer) {
    ensureDirs();
    const safeName = path.basename(fileName || 'document.pdf');
    const examDir = path.join(ARTIFACTS_DIR, String(examId));
    if (!fs.existsSync(examDir)) {
        fs.mkdirSync(examDir, { recursive: true });
    }

    const fullPath = path.join(examDir, safeName);
    const relativePath = path.join('artifacts', String(examId), safeName).replace(/\\/g, '/');

    await fs.promises.writeFile(fullPath, buffer);

    return {
        relativePath,
        fullPath,
        filePath: fullPath,
        sizeBytes: buffer.length,
        fileSizeBytes: buffer.length,
        fileName: safeName
    };
}

/**
 * List saved print PDF artifacts for an exam.
 */
async function listPrintArtifacts(examId) {
    ensureDirs();
    const examDir = path.join(ARTIFACTS_DIR, String(examId));
    if (!fs.existsSync(examDir)) {
        return [];
    }
    const entries = await fs.promises.readdir(examDir, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
        if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.pdf')) continue;
        const fullPath = path.join(examDir, entry.name);
        const stat = await fs.promises.stat(fullPath);
        files.push({
            fileName: entry.name,
            filePath: fullPath,
            fileSizeBytes: stat.size,
            updatedAtMs: stat.mtimeMs
        });
    }
    files.sort((a, b) => a.fileName.localeCompare(b.fileName));
    return files;
}

/**
 * Resolve path to artifact file.
 */
function resolveArtifactPath(examId, fileName) {
    const safeName = path.basename(fileName);
    return path.join(ARTIFACTS_DIR, String(examId), safeName);
}

/**
 * Create HMAC signed token for downloading files.
 */
function signDownloadToken(payload) {
    const secret = getSigningSecret();
    const exp = payload.exp || (Date.now() + (payload.expires_in_sec ? payload.expires_in_sec * 1000 : 86400 * 1000));
    const tokenData = {
        ...payload,
        exp
    };
    const encoded = Buffer.from(JSON.stringify(tokenData), 'utf8').toString('base64url');
    const hmac = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
    return `${encoded}.${hmac}`;
}

/**
 * Alias for signDownloadToken returning token object with expiresAt.
 */
function generateDownloadToken(payload) {
    const exp = payload.exp || (Date.now() + (payload.expires_in_sec ? payload.expires_in_sec * 1000 : 86400 * 1000));
    const token = signDownloadToken({ ...payload, exp });
    return {
        token,
        expiresAt: new Date(exp).toISOString()
    };
}

/**
 * Verify HMAC signed token.
 */
function verifyDownloadToken(token) {
    if (!token || typeof token !== 'string' || !token.includes('.')) {
        const err = new Error('Invalid download token structure.');
        err.code = 'INVALID_DOWNLOAD_TOKEN';
        err.status = 401;
        throw err;
    }

    const [encoded, hmac] = token.split('.');
    const secret = getSigningSecret();
    const expectedHmac = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');

    const hmacBuf = Buffer.from(hmac);
    const expBuf = Buffer.from(expectedHmac);

    if (hmacBuf.length !== expBuf.length || !crypto.timingSafeEqual(hmacBuf, expBuf)) {
        const err = new Error('Tampered or invalid download token signature.');
        err.code = 'INVALID_DOWNLOAD_TOKEN';
        err.status = 401;
        throw err;
    }

    try {
        const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
        if (!payload || typeof payload.exp !== 'number' || payload.exp <= Date.now()) {
            const err = new Error('Download token expired.');
            err.code = 'DOWNLOAD_TOKEN_EXPIRED';
            err.status = 401;
            throw err;
        }
        return payload;
    } catch (e) {
        if (e.code === 'DOWNLOAD_TOKEN_EXPIRED') throw e;
        const err = new Error('Invalid token payload encoding.');
        err.code = 'INVALID_DOWNLOAD_TOKEN';
        err.status = 401;
        throw err;
    }
}

module.exports = {
    STORAGE_ROOT,
    saveScanFile,
    saveScanImage,
    readScanFile,
    saveArtifactFile,
    savePrintArtifact,
    listPrintArtifacts,
    resolveArtifactPath,
    computeSha256,
    signDownloadToken,
    generateDownloadToken,
    verifyDownloadToken
};

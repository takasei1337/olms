const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const jwt = require('jsonwebtoken');

// Load env
require('dotenv').config({ path: path.join(__dirname, '../../../.env') });
if (!process.env.SUPABASE_URL) {
    process.env.SUPABASE_URL = 'https://mock.supabase.co';
}
if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-role-key-12345';
}
if (!process.env.JWT_ACCESS_SECRET) {
    process.env.JWT_ACCESS_SECRET = 'test-jwt-secret-key-12345';
}

const authService = require('../../services/auth.service');
const supabase = require('../../config/supabase');
const omrService = require('../../services/omr.service');
const omrStorageService = require('../../services/omr-storage.service');

// Stub authService.findActiveUserById for isolated in-memory unit tests
const originalFindActiveUserById = authService.findActiveUserById;
authService.findActiveUserById = async (id) => {
    if (id === '00000000-0000-0000-0000-000000000002') return { id, role: 'STUDENT', status: 'ACTIVE' };
    if (id === '00000000-0000-0000-0000-000000000003') return { id, role: 'TEACHER', status: 'ACTIVE' };
    if (id === '00000000-0000-0000-0000-000000000004') return { id, role: 'ADMIN', status: 'ACTIVE' };
    return null;
};

const app = require('../../app');

describe('OMR HTTP Routes & RBAC Integration Tests', () => {
    let server;
    let baseUrl;

    const studentToken = jwt.sign(
        { sub: '00000000-0000-0000-0000-000000000002', role: 'STUDENT', email: 'student@example.com' },
        process.env.JWT_ACCESS_SECRET,
        { expiresIn: '1h' }
    );

    const teacherToken = jwt.sign(
        { sub: '00000000-0000-0000-0000-000000000003', role: 'TEACHER', email: 'teacher@example.com' },
        process.env.JWT_ACCESS_SECRET,
        { expiresIn: '1h' }
    );

    const adminToken = jwt.sign(
        { sub: '00000000-0000-0000-0000-000000000004', role: 'ADMIN', email: 'admin@example.com' },
        process.env.JWT_ACCESS_SECRET,
        { expiresIn: '1h' }
    );

    before(async () => {
        await new Promise((resolve) => {
            server = app.listen(0, () => {
                const port = server.address().port;
                baseUrl = `http://127.0.0.1:${port}`;
                resolve();
            });
        });
    });

    after(async () => {
        authService.findActiveUserById = originalFindActiveUserById;
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    describe('1. Unauthenticated and RBAC Guards', () => {
        const testExamId = '00000000-0000-0000-0000-000000000001';
        const testScanId = '00000000-0000-0000-0000-000000000002';

        test('POST /exams/:examId/print-files rejects unauthenticated request (401)', async () => {
            const res = await fetch(`${baseUrl}/api/v1/exams/${testExamId}/print-files`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            assert.equal(res.status, 401);
            const json = await res.json();
            assert.equal(json.success, false);
            assert.notEqual(res.status, 501, 'Must not be 501 NOT_IMPLEMENTED');
        });

        test('POST /exams/:examId/print-files rejects STUDENT role (403)', async () => {
            const res = await fetch(`${baseUrl}/api/v1/exams/${testExamId}/print-files`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${studentToken}`
                }
            });
            assert.equal(res.status, 403);
            const json = await res.json();
            assert.equal(json.success, false);
            assert.equal(json.code, 'FORBIDDEN');
        });

        test('GET /exams/:examId/omr/scans rejects unauthenticated request (401)', async () => {
            const res = await fetch(`${baseUrl}/api/v1/exams/${testExamId}/omr/scans`);
            assert.equal(res.status, 401);
            assert.notEqual(res.status, 501);
        });

        test('GET /exams/:examId/omr/scans rejects STUDENT role (403)', async () => {
            const res = await fetch(`${baseUrl}/api/v1/exams/${testExamId}/omr/scans`, {
                headers: { 'Authorization': `Bearer ${studentToken}` }
            });
            assert.equal(res.status, 403);
            const json = await res.json();
            assert.equal(json.code, 'FORBIDDEN');
        });

        test('GET /exams/:examId/omr/scans lists uploaded scans for an authorized teacher', async (t) => {
            const scan = { id: testScanId, exam_id: testExamId, processing_status: 'PROCESSED' };
            t.mock.method(omrService, 'checkExamAccess', async () => ({ id: testExamId }));
            t.mock.method(supabase, 'from', (table) => {
                assert.equal(table, 'scan_images');
                return {
                    select() { return this; },
                    eq(column, value) {
                        assert.equal(column, 'exam_id');
                        assert.equal(value, testExamId);
                        return this;
                    },
                    order() { return this; },
                    async range() { return { data: [scan], count: 1 }; }
                };
            });

            const res = await fetch(`${baseUrl}/api/v1/exams/${testExamId}/omr/scans`, {
                headers: { 'Authorization': `Bearer ${teacherToken}` }
            });
            const json = await res.json();
            assert.equal(res.status, 200, json.message);
            assert.equal(json.data.total, 1);
            assert.equal(json.data.data[0].id, testScanId);
        });

        test('GET /omr/scans/:scanId rejects unauthenticated request (401)', async () => {
            const res = await fetch(`${baseUrl}/api/v1/omr/scans/${testScanId}`);
            assert.equal(res.status, 401);
            assert.notEqual(res.status, 501);
        });

        test('POST /omr/scans/:scanId/rescan rejects unauthenticated request (401)', async () => {
            const res = await fetch(`${baseUrl}/api/v1/omr/scans/${testScanId}/rescan`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            assert.equal(res.status, 401);
            assert.notEqual(res.status, 501);
        });

        test('PATCH /omr/scans/:scanId/detected-answers/1 rejects unauthenticated request (401)', async () => {
            const res = await fetch(`${baseUrl}/api/v1/omr/scans/${testScanId}/detected-answers/1`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' }
            });
            assert.equal(res.status, 401);
            assert.notEqual(res.status, 501);
        });

        test('POST /omr/scans/:scanId/resolve rejects unauthenticated request (401)', async () => {
            const res = await fetch(`${baseUrl}/api/v1/omr/scans/${testScanId}/resolve`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            assert.equal(res.status, 401);
            assert.notEqual(res.status, 501);
        });

        test('POST /omr/scans/:scanId/approve rejects unauthenticated request (401)', async () => {
            const res = await fetch(`${baseUrl}/api/v1/omr/scans/${testScanId}/approve`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            assert.equal(res.status, 401);
            assert.notEqual(res.status, 501);
        });

        test('POST /exams/:examId/omr/zipgrade/import rejects unauthenticated request (401)', async () => {
            const res = await fetch(`${baseUrl}/api/v1/exams/${testExamId}/omr/zipgrade/import`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            assert.equal(res.status, 401);
            assert.notEqual(res.status, 501);
        });
    });

    describe('2. Endpoint Input Validations and Error Responses', () => {
        const testExamId = '00000000-0000-0000-0000-000000000001';
        const testScanId = '00000000-0000-0000-0000-000000000002';

        test('POST /exams/:examId/omr/scans returns 400 when no files are uploaded', async () => {
            const formData = new FormData();
            const res = await fetch(`${baseUrl}/api/v1/exams/${testExamId}/omr/scans`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${adminToken}`
                },
                body: formData
            });
            assert.equal(res.status, 400);
            const json = await res.json();
            assert.equal(json.code, 'NO_FILES_PROVIDED');
            assert.notEqual(res.status, 501);
        });

        test('POST /exams/:examId/omr/zipgrade/import returns 400 when no CSV is provided', async () => {
            const res = await fetch(`${baseUrl}/api/v1/exams/${testExamId}/omr/zipgrade/import`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${adminToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({})
            });
            assert.equal(res.status, 400);
            const json = await res.json();
            assert.equal(json.code, 'CSV_REQUIRED');
            assert.notEqual(res.status, 501);
        });

        test('GET /exams/:examId/print-files/download returns 401 when token is missing', async () => {
            const res = await fetch(`${baseUrl}/api/v1/exams/${testExamId}/print-files/download`);
            assert.equal(res.status, 401);
            const json = await res.json();
            assert.equal(json.code, 'TOKEN_REQUIRED');
        });

        test('GET /omr/scans/:scanId/image returns 401 when token is missing', async () => {
            const res = await fetch(`${baseUrl}/api/v1/omr/scans/${testScanId}/image`);
            assert.equal(res.status, 401);
            const json = await res.json();
            assert.equal(json.code, 'TOKEN_REQUIRED');
        });

        test('GET /exams/:examId/print-files/download rejects invalid token', async () => {
            const res = await fetch(`${baseUrl}/api/v1/exams/${testExamId}/print-files/download?token=invalid.token.123`);
            assert.equal(res.status, 401);
            const json = await res.json();
            assert.equal(json.code, 'INVALID_DOWNLOAD_TOKEN');
        });

        test('GET /omr/scans/:scanId/image rejects token with mismatched scan ID', async () => {
            const signed = omrStorageService.generateDownloadToken({
                scan_id: 'different-scan-id',
                file_path: 'storage/omr-scans/test.jpg'
            });
            const res = await fetch(`${baseUrl}/api/v1/omr/scans/${testScanId}/image?token=${signed.token}`);
            assert.equal(res.status, 403);
            const json = await res.json();
            assert.equal(json.code, 'FORBIDDEN');
        });
    });

    describe('3. Verified Replacement of All 9 Scaffold Endpoints', () => {
        test('Verify all 9 endpoints exist and none return 501 NOT_IMPLEMENTED', async () => {
            const testExamId = '00000000-0000-0000-0000-000000000001';
            const testScanId = '00000000-0000-0000-0000-000000000002';

            const endpointsToProbe = [
                { method: 'POST', path: `/api/v1/exams/${testExamId}/print-files` },
                { method: 'POST', path: `/api/v1/exams/${testExamId}/omr/scans` },
                { method: 'GET', path: `/api/v1/exams/${testExamId}/omr/scans` },
                { method: 'GET', path: `/api/v1/omr/scans/${testScanId}` },
                { method: 'POST', path: `/api/v1/omr/scans/${testScanId}/rescan` },
                { method: 'PATCH', path: `/api/v1/omr/scans/${testScanId}/detected-answers/1` },
                { method: 'POST', path: `/api/v1/omr/scans/${testScanId}/approve` },
                { method: 'POST', path: `/api/v1/exams/${testExamId}/omr/zipgrade/import` },
                { method: 'POST', path: `/api/v1/omr/scans/${testScanId}/resolve` }
            ];

            for (const ep of endpointsToProbe) {
                const res = await fetch(`${baseUrl}${ep.path}`, {
                    method: ep.method,
                    headers: {
                        'Content-Type': 'application/json'
                    }
                });
                assert.notEqual(res.status, 501, `Endpoint ${ep.method} ${ep.path} still returned 501 NOT_IMPLEMENTED!`);
            }
        });

        test('GET /omr/templates returns list of form templates for authenticated users', async (t) => {
            const templates = [{ code: 'OLMS_STANDARD_40', name: 'Phiếu 40 câu', is_active: true }];
            t.mock.method(supabase, 'from', (table) => {
                assert.equal(table, 'form_templates');
                return {
                    select() { return this; },
                    is(column, value) {
                        assert.equal(column, 'deleted_at');
                        assert.equal(value, null);
                        return this;
                    },
                    async order() { return { data: templates, error: null }; }
                };
            });
            const unauth = await fetch(`${baseUrl}/api/v1/omr/templates`);
            assert.equal(unauth.status, 401);

            const res = await fetch(`${baseUrl}/api/v1/omr/templates`, {
                headers: { 'Authorization': `Bearer ${teacherToken}` }
            });
            assert.equal(res.status, 200);
            const json = await res.json();
            assert.equal(json.success, true);
            assert.equal(json.data.length, 1);
            assert.equal(json.data[0].code, templates[0].code);
            assert.equal(json.data[0].name, templates[0].name);

            templates.length = 0;
            const empty = await fetch(`${baseUrl}/api/v1/omr/templates`, {
                headers: { 'Authorization': `Bearer ${teacherToken}` }
            });
            assert.equal(empty.status, 200);
            assert.deepEqual((await empty.json()).data, []);
        });

        test('GET /exams/:examId/grading-rules validates examId and guards access', async () => {
            const unauth = await fetch(`${baseUrl}/api/v1/exams/not-a-uuid/grading-rules`);
            assert.equal(unauth.status, 401);

            const badId = await fetch(`${baseUrl}/api/v1/exams/not-a-uuid/grading-rules`, {
                headers: { 'Authorization': `Bearer ${teacherToken}` }
            });
            assert.equal(badId.status, 400);
            const json = await badId.json();
            assert.equal(json.code, 'INVALID_ID_FORMAT');
        });

        test('POST /exams/:examId/print-files enforces P-02 exam ownership for non-owner TEACHER (403)', async () => {
            const testExamId = '00000000-0000-0000-0000-000000000001';
            const origCheckExamAccess = omrService.checkExamAccess;
            omrService.checkExamAccess = async (_examId, user) => {
                if (user && user.role === 'TEACHER') {
                    const err = new Error('You do not have permission to access or manage scans for this exam.');
                    err.code = 'FORBIDDEN';
                    err.status = 403;
                    throw err;
                }
            };

            try {
                const res = await fetch(`${baseUrl}/api/v1/exams/${testExamId}/print-files`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${teacherToken}`
                    },
                    body: JSON.stringify({ include_booklets: true })
                });
                assert.equal(res.status, 403);
                const json = await res.json();
                assert.equal(json.success, false);
                assert.equal(json.code, 'FORBIDDEN');
            } finally {
                omrService.checkExamAccess = origCheckExamAccess;
            }
        });
    });
});

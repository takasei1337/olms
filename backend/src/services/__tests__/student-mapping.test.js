const test = require('node:test');
const assert = require('node:assert/strict');
const { matchParticipantByCode } = require('../student-mapping.helper');

test('Student Mapping Helper - Strict & Unambiguous Matching', async (t) => {
    const mockParticipants = [
        { id: 'part-1', student_code: '202601' },
        { id: 'part-2', student_code: 'SV2026001' },
        { id: 'part-3', student_code: '0123' },
        { id: 'part-4', student_code: '123' },
        { id: 'part-5', student_code: '005555' },
        { id: 'part-6', student_code: 'DUPLICATE_CODE' },
        { id: 'part-7', student_code: 'duplicate_code' }
    ];

    await t.test('1. Exact Match - Unique Match', () => {
        const res = matchParticipantByCode(mockParticipants, '202601');
        assert.equal(res.matchType, 'EXACT');
        assert.equal(res.matchedParticipant?.id, 'part-1');
        assert.equal(res.associationStatus, 'NEEDS_REVIEW');
    });

    await t.test('2. Exact Match - Case-Insensitive', () => {
        const res = matchParticipantByCode(mockParticipants, 'sv2026001');
        assert.equal(res.matchType, 'EXACT');
        assert.equal(res.matchedParticipant?.id, 'part-2');
        assert.equal(res.associationStatus, 'NEEDS_REVIEW');
    });

    await t.test('3. Alphanumeric Mismatch - 202601 does NOT match SV2026001', () => {
        // Exam only contains alphanumeric student
        const alphaOnly = [{ id: 'part-2', student_code: 'SV2026001' }];
        const res = matchParticipantByCode(alphaOnly, '202601');
        assert.equal(res.matchedParticipant, null);
        assert.equal(res.associationStatus, 'UNMATCHED');
        assert.equal(res.matchType, 'NO_MATCH');
    });

    await t.test('4. Leading Zeros - Unique Match when unambiguous', () => {
        // Observed has leading zeros '005555', matching '005555' or '5555' when unique
        const res = matchParticipantByCode(mockParticipants, '5555');
        assert.equal(res.matchType, 'NUMERIC_LEADING_ZEROS');
        assert.equal(res.matchedParticipant?.id, 'part-5');
        assert.equal(res.associationStatus, 'NEEDS_REVIEW');
    });

    await t.test('5. Leading Zeros Collision - Ambiguous match rejected', () => {
        // Both '0123' (part-3) and '123' (part-4) exist in the exam.
        // Observed code '00123' strips to '123' which matches BOTH.
        const res = matchParticipantByCode(mockParticipants, '00123');
        assert.equal(res.matchedParticipant, null);
        assert.equal(res.associationStatus, 'UNMATCHED');
        assert.equal(res.matchType, 'AMBIGUOUS');
        assert.equal(res.reason, 'COLLISION_MULTIPLE_NUMERIC_MATCHES');
        assert.equal(res.candidateCount, 2);
    });

    await t.test('6. Duplicate exact codes in exam list - Ambiguous collision rejected', () => {
        const res = matchParticipantByCode(mockParticipants, 'duplicate_code');
        assert.equal(res.matchedParticipant, null);
        assert.equal(res.associationStatus, 'UNMATCHED');
        assert.equal(res.matchType, 'AMBIGUOUS');
        assert.equal(res.reason, 'COLLISION_MULTIPLE_EXACT_MATCHES');
        assert.equal(res.candidateCount, 2);
    });

    await t.test('7. Non-existent code returns UNMATCHED', () => {
        const res = matchParticipantByCode(mockParticipants, '999999');
        assert.equal(res.matchedParticipant, null);
        assert.equal(res.associationStatus, 'UNMATCHED');
        assert.equal(res.matchType, 'NO_MATCH');
        assert.equal(res.reason, 'PARTICIPANT_NOT_FOUND');
    });

    await t.test('8. Empty / whitespace code returns UNMATCHED', () => {
        const res = matchParticipantByCode(mockParticipants, '   ');
        assert.equal(res.matchedParticipant, null);
        assert.equal(res.associationStatus, 'UNMATCHED');
        assert.equal(res.matchType, 'EMPTY_CODE');
    });
});

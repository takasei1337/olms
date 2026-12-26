/**
 * Deterministic, unambiguous student code resolution for OMR and ZipGrade within an exam.
 *
 * Rules:
 * 1. Strict exam scope: only matches participants enrolled in the specific exam.
 * 2. Pass 1 - Exact Match (case-insensitive, trimmed):
 *    - If exactly 1 participant matches: UNIQUE MATCH.
 *    - If > 1 participants match: AMBIGUOUS_COLLISION (must NOT auto-link).
 * 3. Pass 2 - Numeric Leading Zero Normalization (ONLY when both observed and candidate are purely numeric):
 *    - Example: '002026' matches '2026' ONLY IF there is exactly 1 participant whose numeric value matches.
 *    - If > 1 participants match (e.g., both '0123' and '123' are in the exam): AMBIGUOUS_LEADING_ZEROS (must NOT auto-link).
 * 4. Alphanumeric / prefix divergence (e.g. '202601' vs 'sv2026001'):
 *    - Strictly NO auto-magic guessing. Returns NO_MATCH / UNMATCHED for manual teacher resolution.
 */

function normalizeText(str) {
    return String(str || '').trim().toLowerCase();
}

function isPureDigits(str) {
    return /^\d+$/.test(str);
}

function stripLeadingZeros(str) {
    return str.replace(/^0+/, '') || '0';
}

/**
 * Match an observed student code against a list of participants in an exam.
 *
 * @param {Array<{id: string, student_code: string, user_id?: string}>} participants
 * @param {string|number} observedCode
 * @returns {{
 *   matchedParticipant: object|null,
 *   associationStatus: 'UNMATCHED' | 'NEEDS_REVIEW',
 *   matchType: 'EXACT' | 'NUMERIC_LEADING_ZEROS' | 'AMBIGUOUS' | 'NO_MATCH' | 'EMPTY_CODE',
 *   reason?: string,
 *   candidateCount: number
 * }}
 */
function matchParticipantByCode(participants, observedCode) {
    if (!Array.isArray(participants) || participants.length === 0) {
        return {
            matchedParticipant: null,
            associationStatus: 'UNMATCHED',
            matchType: 'NO_MATCH',
            reason: 'NO_PARTICIPANTS_IN_EXAM',
            candidateCount: 0
        };
    }

    const raw = String(observedCode || '').trim();
    if (!raw) {
        return {
            matchedParticipant: null,
            associationStatus: 'UNMATCHED',
            matchType: 'EMPTY_CODE',
            reason: 'OBSERVED_CODE_EMPTY',
            candidateCount: 0
        };
    }

    const normObserved = raw.toLowerCase();

    // -------------------------------------------------------------
    // Pass 1: Exact Match (case-insensitive, trimmed)
    // -------------------------------------------------------------
    const exactMatches = participants.filter(p => {
        const pCode = normalizeText(p.student_code);
        return pCode === normObserved;
    });

    if (exactMatches.length === 1) {
        return {
            matchedParticipant: exactMatches[0],
            associationStatus: 'NEEDS_REVIEW', // In contract: recognized and ready for binding
            matchType: 'EXACT',
            candidateCount: 1
        };
    }

    if (exactMatches.length > 1) {
        return {
            matchedParticipant: null,
            associationStatus: 'UNMATCHED',
            matchType: 'AMBIGUOUS',
            reason: 'COLLISION_MULTIPLE_EXACT_MATCHES',
            candidateCount: exactMatches.length
        };
    }

    // -------------------------------------------------------------
    // Pass 2: Pure Numeric Normalization (leading zeros)
    // ONLY allowed if observed code is purely numeric digits
    // -------------------------------------------------------------
    if (isPureDigits(raw)) {
        const numericObserved = stripLeadingZeros(raw);

        const numericMatches = participants.filter(p => {
            const pRaw = String(p.student_code || '').trim();
            if (!isPureDigits(pRaw)) return false;
            return stripLeadingZeros(pRaw) === numericObserved;
        });

        if (numericMatches.length === 1) {
            return {
                matchedParticipant: numericMatches[0],
                associationStatus: 'NEEDS_REVIEW',
                matchType: 'NUMERIC_LEADING_ZEROS',
                candidateCount: 1
            };
        }

        if (numericMatches.length > 1) {
            return {
                matchedParticipant: null,
                associationStatus: 'UNMATCHED',
                matchType: 'AMBIGUOUS',
                reason: 'COLLISION_MULTIPLE_NUMERIC_MATCHES',
                candidateCount: numericMatches.length
            };
        }
    }

    // -------------------------------------------------------------
    // No match found (e.g. 202601 does NOT match sv2026001, or 999999 does not exist)
    // -------------------------------------------------------------
    return {
        matchedParticipant: null,
        associationStatus: 'UNMATCHED',
        matchType: 'NO_MATCH',
        reason: 'PARTICIPANT_NOT_FOUND',
        candidateCount: 0
    };
}

module.exports = {
    matchParticipantByCode,
    normalizeText,
    isPureDigits,
    stripLeadingZeros
};

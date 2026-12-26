const supabase = require('../config/supabase');
const omrEngineService = require('../services/omr-engine.service');

const DEFAULT_OMR_WORKER_INTERVAL_MS = Number(process.env.OMR_WORKER_INTERVAL_MS || 10000);
const DEFAULT_OMR_BATCH_SIZE = Number(process.env.OMR_BATCH_SIZE || 5);
const DEFAULT_OMR_MAX_ATTEMPTS = Number(process.env.OMR_MAX_ATTEMPTS || 3);

let omrSweepRunning = false;

/**
 * Sweep QUEUED or timed-out PROCESSING OMR scans and run recognition.
 */
async function sweepQueuedOmrScans(options = {}) {
    if (omrSweepRunning) {
        return { scanned: 0, processed: 0, failed: 0, busy: true };
    }

    omrSweepRunning = true;
    const summary = { scanned: 0, processed: 0, failed: 0 };

    try {
        const client = options.client || supabase;
        const batchSize = options.batchSize || DEFAULT_OMR_BATCH_SIZE;
        const maxAttempts = options.maxAttempts || DEFAULT_OMR_MAX_ATTEMPTS;

        // Fetch queued scans
        const now = new Date();
        const { data: candidates, error } = await client
            .from('scan_images')
            .select('id, exam_id, file_path, retry_count, image_revision, lease_until, processing_status')
            .or(`processing_status.eq.QUEUED,and(processing_status.eq.PROCESSING,lease_until.lt.${now.toISOString()})`)
            .lt('retry_count', maxAttempts)
            .order('uploaded_at', { ascending: true })
            .limit(batchSize);

        if (error) throw error;

        const scans = candidates || [];
        summary.scanned = scans.length;

        for (const scan of scans) {
            const leaseTime = new Date(Date.now() + 60000).toISOString(); // 1 minute lease

            // Acquire lease
            const { data: acquired, error: acquireErr } = await client
                .from('scan_images')
                .update({
                    processing_status: 'PROCESSING',
                    lease_until: leaseTime,
                    retry_count: (scan.retry_count || 0) + 1,
                    last_attempt_at: new Date().toISOString()
                })
                .eq('id', scan.id)
                .eq('image_revision', scan.image_revision)
                .select('id')
                .maybeSingle();

            if (acquireErr || !acquired) {
                continue; // Skipped if leased or revision updated by another worker
            }

            try {
                const result = await omrEngineService.processScan(scan.file_path);

                // Check student matching
                let autoAssociation = 'UNMATCHED';
                if (result.observed_student_code) {
                    const { data: matchedPart } = await client
                        .from('participants')
                        .select('id')
                        .eq('exam_id', scan.exam_id)
                        .eq('student_code', result.observed_student_code)
                        .is('deleted_at', null)
                        .maybeSingle();

                    if (matchedPart) {
                        autoAssociation = 'NEEDS_REVIEW';
                    }
                }

                await client
                    .from('scan_images')
                    .update({
                        processing_status: 'COMPLETED',
                        association_status: autoAssociation,
                        sharpness_score: result.sharpness_score,
                        observed_student_code: result.observed_student_code,
                        observed_variant_code: result.observed_variant_code,
                        recognition_payload: result.recognition_payload,
                        processed_at: new Date().toISOString(),
                        lease_until: null
                    })
                    .eq('id', scan.id);

                summary.processed++;
            } catch (err) {
                const isFinalFailure = (scan.retry_count + 1) >= maxAttempts;
                await client
                    .from('scan_images')
                    .update({
                        processing_status: isFinalFailure ? 'FAILED' : 'QUEUED',
                        error_code: err.code || 'OMR_PROCESS_ERROR',
                        error_detail: err.message,
                        lease_until: null
                    })
                    .eq('id', scan.id);

                summary.failed++;
            }
        }
    } finally {
        omrSweepRunning = false;
    }

    return summary;
}

/**
 * Start periodic OMR worker loop.
 */
function startOmrWorker() {
    if (process.env.WORKER_ENABLED === 'false' || process.env.OMR_WORKER_ENABLED === 'false') {
        return { stop: () => {} };
    }

    const timer = setInterval(() => {
        sweepQueuedOmrScans().catch(err => {
            console.error('OMR worker error:', err.message);
        });
    }, DEFAULT_OMR_WORKER_INTERVAL_MS);

    timer.unref();

    return {
        stop: () => clearInterval(timer)
    };
}

module.exports = {
    sweepQueuedOmrScans,
    startOmrWorker
};

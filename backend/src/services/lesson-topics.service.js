const crypto = require('node:crypto');
const supabase = require('../config/supabase');

function formatTopic(row, counts = { total_questions: 0, active_questions: 0 }) {
    return {
        id: row.id,
        lesson_id: row.lesson_id,
        code: row.code,
        name: row.name,
        description: row.description ?? null,
        order_no: row.order_no ?? 0,
        created_by: row.created_by ?? null,
        topic_tag: row.code,
        total_questions: counts.total_questions,
        active_questions: counts.active_questions,
        created_at: row.created_at,
        updated_at: row.updated_at
    };
}

async function listTopicsByLesson(lessonId) {
    const [{ data: topicsData, error: tErr }, { data: qData, error: qErr }] = await Promise.all([
        supabase
            .from('lesson_topics')
            .select('id, lesson_id, code, name, description, order_no, created_by, created_at, updated_at')
            .eq('lesson_id', lessonId)
            .is('deleted_at', null)
            .order('order_no', { ascending: true })
            .order('created_at', { ascending: true })
            .order('code', { ascending: true }),
        supabase
            .from('questions')
            .select('topic_tag, status')
            .eq('lesson_id', lessonId)
            .is('deleted_at', null)
    ]);

    if (tErr) throw tErr;
    if (qErr) throw qErr;

    const countsMap = new Map();
    for (const row of qData ?? []) {
        const tag = typeof row.topic_tag === 'string' ? row.topic_tag.trim() : '';
        if (!tag) continue;
        const key = tag.toLowerCase();
        if (!countsMap.has(key)) {
            countsMap.set(key, { total_questions: 0, active_questions: 0 });
        }
        const entry = countsMap.get(key);
        entry.total_questions += 1;
        if (row.status === 'ACTIVE') {
            entry.active_questions += 1;
        }
    }

    return (topicsData ?? []).map((row) => {
        const counts = countsMap.get(row.code.trim().toLowerCase()) || {
            total_questions: 0,
            active_questions: 0
        };
        return formatTopic(row, counts);
    });
}

async function findTopicById(topicId) {
    const { data, error } = await supabase
        .from('lesson_topics')
        .select('id, lesson_id, code, name, description, order_no, created_by, created_at, updated_at')
        .eq('id', topicId)
        .is('deleted_at', null)
        .maybeSingle();

    if (error) throw error;
    return data;
}

async function findTopicByLessonAndCode(lessonId, code) {
    const normalized = typeof code === 'string' ? code.trim().toLowerCase() : '';
    if (!lessonId || !normalized) return null;

    const { data, error } = await supabase
        .from('lesson_topics')
        .select('id, lesson_id, code, name, description, order_no, created_by, created_at, updated_at')
        .eq('lesson_id', lessonId)
        .is('deleted_at', null);

    if (error) throw error;
    return (data ?? []).find((row) => row.code.trim().toLowerCase() === normalized) || null;
}

async function createTopic({ lessonId, code, name, description = null, orderNo = 0, createdBy = null }) {
    const now = new Date().toISOString();
    const { data, error } = await supabase
        .from('lesson_topics')
        .insert({
            id: crypto.randomUUID(),
            lesson_id: lessonId,
            code: code.trim(),
            name: name.trim(),
            description: typeof description === 'string' ? (description.trim() || null) : null,
            order_no: Number.isInteger(orderNo) ? orderNo : 0,
            created_by: createdBy,
            created_at: now,
            updated_at: now
        })
        .select('id, lesson_id, code, name, description, order_no, created_by, created_at, updated_at')
        .single();

    if (error) throw error;
    return formatTopic(data);
}

async function updateTopic(topicId, updates, existingTopic = null) {
    const now = new Date().toISOString();
    const current = existingTopic || (await findTopicById(topicId));
    if (!current) return null;

    const updatePayload = { updated_at: now };
    if (Object.prototype.hasOwnProperty.call(updates, 'code')) {
        updatePayload.code = updates.code.trim();
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'name')) {
        updatePayload.name = updates.name.trim();
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'description')) {
        updatePayload.description =
            typeof updates.description === 'string'
                ? (updates.description.trim() || null)
                : null;
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'order_no')) {
        updatePayload.order_no = updates.order_no;
    }

    const { data, error } = await supabase
        .from('lesson_topics')
        .update(updatePayload)
        .eq('id', topicId)
        .is('deleted_at', null)
        .select('id, lesson_id, code, name, description, order_no, created_by, created_at, updated_at')
        .maybeSingle();

    if (error) throw error;
    if (!data) return null;

    // Keep linked questions' topic_tag synchronized when topic code changes
    if (updatePayload.code && updatePayload.code !== current.code) {
        const { data: affectedQuestions, error: qFetchErr } = await supabase
            .from('questions')
            .select('id, topic_tag')
            .eq('lesson_id', current.lesson_id)
            .is('deleted_at', null);

        if (qFetchErr) throw qFetchErr;

        const oldLower = current.code.trim().toLowerCase();
        const matchingIds = (affectedQuestions ?? [])
            .filter((q) => typeof q.topic_tag === 'string' && q.topic_tag.trim().toLowerCase() === oldLower)
            .map((q) => q.id);

        if (matchingIds.length > 0) {
            const { error: qUpdErr } = await supabase
                .from('questions')
                .update({ topic_tag: updatePayload.code, updated_at: now })
                .in('id', matchingIds);

            if (qUpdErr) throw qUpdErr;
        }
    }

    const enriched = await listTopicsByLesson(data.lesson_id);
    return enriched.find((t) => t.id === data.id) || formatTopic(data);
}

async function countActiveQuestionsByTopic(lessonId, code) {
    const normalized = typeof code === 'string' ? code.trim().toLowerCase() : '';
    if (!lessonId || !normalized) return 0;

    const { data, error } = await supabase
        .from('questions')
        .select('id, topic_tag')
        .eq('lesson_id', lessonId)
        .is('deleted_at', null);

    if (error) throw error;
    return (data ?? []).filter(
        (q) => typeof q.topic_tag === 'string' && q.topic_tag.trim().toLowerCase() === normalized
    ).length;
}

async function softDeleteTopic(topicId, deletedBy) {
    const now = new Date().toISOString();
    const { data, error } = await supabase
        .from('lesson_topics')
        .update({
            deleted_at: now,
            deleted_by: deletedBy,
            updated_at: now
        })
        .eq('id', topicId)
        .is('deleted_at', null)
        .select('id')
        .maybeSingle();

    if (error) throw error;
    return data;
}

module.exports = {
    listTopicsByLesson,
    findTopicById,
    findTopicByLessonAndCode,
    createTopic,
    updateTopic,
    countActiveQuestionsByTopic,
    softDeleteTopic
};

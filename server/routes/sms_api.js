// ============================================================================
// XOGMAAL — MULTI-TENANT SMS ARCHITECTURE API
// Mounted at: /api/sms
// All routes require authenticateToken (applied at mount in server.js)
// Backend enforces strict school_id isolation for non-SuperAdmin users
// ============================================================================

'use strict';

const express = require('express');
const router  = express.Router();
const crypto  = require('crypto');

// ─── DB helper from app.locals ────────────────────────────────────────────────
function db(req) {
    return req.app.locals.db?.query || (() => { throw new Error('DB not available'); });
}

// ─── ID Generators ────────────────────────────────────────────────────────────
function genSmsId()   { return 'SMS-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase(); }
function genBatchId() { return 'SBAT-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase(); }
function genAuditId() { return 'SAUD-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase(); }

// ─── GSM 7-bit vs Unicode Segment Calculator ──────────────────────────────────
function calculateSmsSegments(text) {
    if (!text) return { segments: 0, length: 0, isUnicode: false, charsPerSegment: 160 };
    const gsm7bitRegex = /^[A-Za-z0-9 \r\n@£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,-.\/:;<=>?¡ÄÖÑÜ§àäöñüà]*$/;
    const isUnicode = !gsm7bitRegex.test(text);
    const len = text.length;

    let segments = 1;
    let charsPerSegment = 160;

    if (isUnicode) {
        charsPerSegment = 70;
        if (len > 70) {
            segments = Math.ceil(len / 67);
            charsPerSegment = 67;
        }
    } else {
        charsPerSegment = 160;
        if (len > 160) {
            segments = Math.ceil(len / 153);
            charsPerSegment = 153;
        }
    }

    return { segments, length: len, isUnicode, charsPerSegment };
}

// ─── Tenant Isolation Helper ──────────────────────────────────────────────────
function resolveSchoolId(req) {
    if (req.user.role === 'superadmin') {
        return req.body?.schoolId || req.query?.schoolId || req.user.schoolId || null;
    }
    return req.user.schoolId;
}

// ─── Helper: Get or Init School SMS Credits ───────────────────────────────────
async function getOrCreateSchoolCredits(query, schoolId) {
    let rows = await query('SELECT * FROM school_sms_credits WHERE school_id = ?', [schoolId]);
    if (!rows.length) {
        await query(
            'INSERT INTO school_sms_credits (school_id, monthly_limit, credits_used, credits_remaining, is_enabled, last_reset_month) VALUES (?, 10000, 0, 10000, 1, ?)',
            [schoolId, new Date().toISOString().slice(0, 7)]
        );
        rows = await query('SELECT * FROM school_sms_credits WHERE school_id = ?', [schoolId]);
    }
    const cred = rows[0];
    const usedPct = cred.monthly_limit > 0 ? (cred.credits_used / cred.monthly_limit) * 100 : 0;
    let warningLevel = 'NORMAL';
    if (usedPct >= 100 || cred.credits_remaining <= 0 || cred.is_enabled === 0) {
        warningLevel = 'DISABLED_100';
    } else if (usedPct >= 90) {
        warningLevel = 'CRITICAL_90';
    } else if (usedPct >= 75) {
        warningLevel = 'WARNING_75';
    }
    return { ...cred, usedPct, warningLevel };
}

// ============================================================================
// SCHOOL ADMIN ROUTES (Isolated per school)
function requireSmsStaff(req, res, next) {
    const r = String(req.user?.role || '').toLowerCase();
    if (!['superadmin', 'admin', 'schooladmin', 'accountant', 'finance', 'bursar'].includes(r)) {
        return res.status(403).json({ error: 'Fasax ma lihid. Maamulka iyo xisaabaadka oo keliya ayaa isticmaali kara SMS-ka.' });
    }
    next();
}
router.use('/school', requireSmsStaff);

//
// ============================================================================

// 1. GET /api/sms/school/dashboard — School SMS Dashboard KPIs
router.get('/school/dashboard', async (req, res) => {
    try {
        const query = db(req);
        const schoolId = resolveSchoolId(req);
        if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });

        const cred = await getOrCreateSchoolCredits(query, schoolId);

        const todayStr = new Date().toISOString().slice(0, 10);
        const monthStr = new Date().toISOString().slice(0, 7);

        const [todayR, monthR, failedR, successR] = await Promise.all([
            query('SELECT SUM(credits_used) AS cnt FROM sms_records WHERE school_id = ? AND DATE(sent_at) = ?', [schoolId, todayStr]),
            query('SELECT SUM(credits_used) AS cnt FROM sms_records WHERE school_id = ? AND DATE_FORMAT(sent_at, "%Y-%m") = ?', [schoolId, monthStr]),
            query('SELECT COUNT(*) AS cnt FROM sms_records WHERE school_id = ? AND status = "FAILED"', [schoolId]),
            query('SELECT COUNT(*) AS cnt FROM sms_records WHERE school_id = ? AND status IN ("SENT", "DELIVERED")', [schoolId])
        ]);

        const todaySent = parseInt(todayR[0]?.cnt || 0, 10);
        const thisMonthSent = parseInt(monthR[0]?.cnt || 0, 10);
        const failedSms = parseInt(failedR[0]?.cnt || 0, 10);
        const successSms = parseInt(successR[0]?.cnt || 0, 10);

        res.json({
            schoolId,
            todaySent,
            thisMonthSent,
            creditsUsed: cred.credits_used,
            creditsRemaining: cred.credits_remaining,
            monthlyLimit: cred.monthly_limit,
            isEnabled: cred.is_enabled === 1,
            warningLevel: cred.warningLevel,
            failedSms,
            successSms
        });
    } catch (e) {
        console.error('[sms/school/dashboard]', e);
        res.status(500).json({ error: e.message });
    }
});

// 2. GET /api/sms/school/recipients — Get School Contacts (Parents, Students, Teachers)
router.get('/school/recipients', async (req, res) => {
    try {
        const query = db(req);
        const schoolId = resolveSchoolId(req);
        if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });

        const [students, teachers] = await Promise.all([
            query('SELECT id, full_name AS name, parent_phone, student_phone, class_name, status FROM students WHERE school_id = ? AND status = "Active"', [schoolId]),
            query('SELECT id, full_name AS name, phone, qualification AS position, status FROM teachers WHERE school_id = ? AND status = "Active"', [schoolId])
        ]);

        const parents = students.filter(s => s.parent_phone).map(s => ({
            id: 'PAR-' + s.id,
            studentId: s.id,
            name: 'Wali: ' + s.name,
            phone: s.parent_phone,
            className: s.class_name,
            role: 'Parent'
        }));

        const studentList = students.map(s => ({
            id: s.id,
            name: s.name,
            phone: s.student_phone || s.parent_phone,
            className: s.class_name,
            role: 'Student'
        }));

        const teacherList = teachers.map(t => ({
            id: t.id,
            name: t.name,
            phone: t.phone,
            position: t.position || 'Teacher',
            role: 'Teacher'
        }));

        const classNames = [...new Set(students.map(s => s.class_name).filter(Boolean))].sort();

        res.json({
            parents,
            students: studentList,
            teachers: teacherList,
            classNames,
            totals: {
                parentsCount: parents.length,
                studentsCount: studentList.length,
                teachersCount: teacherList.length
            }
        });
    } catch (e) {
        console.error('[sms/school/recipients]', e);
        res.status(500).json({ error: e.message });
    }
});

// 3. POST /api/sms/school/send — Send SMS (Individual, Bulk, Broadcast)
router.post('/school/send', async (req, res) => {
    try {
        const query = db(req);
        const schoolId = resolveSchoolId(req);
        if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });

        const { recipients, message, messageType = 'INDIVIDUAL', targetGroup = 'ALL' } = req.body;

        if (!message || !message.trim()) {
            return res.status(400).json({ error: 'Farriinta (message) waa waajib.' });
        }
        if (!Array.isArray(recipients) || recipients.length === 0) {
            return res.status(400).json({ error: 'Fadlan dooro ugu yaraan hal qof oo loo diro.' });
        }

        const cred = await getOrCreateSchoolCredits(query, schoolId);
        if (cred.is_enabled === 0) {
            return res.status(403).json({ error: '⚠️ SMS-ka waa la xiray iskuulkan. Fadlan xiriir Super Admin.' });
        }

        const calc = calculateSmsSegments(message);
        const totalCreditsNeeded = recipients.length * calc.segments;

        if (cred.credits_remaining < totalCreditsNeeded) {
            return res.status(400).json({
                error: '⚠️ Credits-kaagu naguma filna! Waxaad u baahan tahay ' + totalCreditsNeeded + ' credits, laakiin waxaad haysataa ' + cred.credits_remaining + ' credits. Xiriir Super Admin.'
            });
        }

        const sender = req.user.username || req.user.id;
        const batchId = genBatchId();
        const results = [];

        await query(
            'UPDATE school_sms_credits SET credits_used = credits_used + ?, credits_remaining = credits_remaining - ? WHERE school_id = ?',
            [totalCreditsNeeded, totalCreditsNeeded, schoolId]
        );

        for (const r of recipients) {
            const smsId = genSmsId();
            const phone = String(r.phone || '').replace(/\s/g, '');
            if (!phone) continue;

            await query(
                'INSERT INTO sms_records (id, school_id, batch_id, recipient_name, recipient_role, phone, message, message_type, segments, credits_used, sender, status, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, "SENT", NOW())',
                [smsId, schoolId, batchId, r.name || 'Recipient', r.role || 'Contact', phone, message, messageType, calc.segments, calc.segments, sender]
            );
            results.push({ id: smsId, phone, name: r.name, status: 'SENT', segments: calc.segments });
        }

        await query(
            'INSERT INTO sms_audit_logs (id, school_id, user_name, user_role, action, recipient_count, credits_used, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, "SUCCESS", NOW())',
            [genAuditId(), schoolId, sender, req.user.role || 'admin', 'Sent ' + messageType + ' SMS to ' + recipients.length + ' recipients (' + targetGroup + ')', recipients.length, totalCreditsNeeded]
        );

        res.json({
            success: true,
            message: '✅ ' + recipients.length + ' SMS waa la diray (' + totalCreditsNeeded + ' credits loo isticmaalay).',
            batchId,
            recipientCount: recipients.length,
            segmentsPerSms: calc.segments,
            creditsUsed: totalCreditsNeeded,
            remainingCredits: cred.credits_remaining - totalCreditsNeeded,
            results
        });
    } catch (e) {
        console.error('[sms/school/send]', e);
        res.status(500).json({ error: e.message });
    }
});

// 4. GET /api/sms/school/history — School Isolated History Logs
router.get('/school/history', async (req, res) => {
    try {
        const query = db(req);
        const schoolId = resolveSchoolId(req);
        if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });

        const { search, status, type, limit = 100 } = req.query;

        let sql = 'SELECT * FROM sms_records WHERE school_id = ?';
        const params = [schoolId];

        if (status) { sql += ' AND status = ?'; params.push(status); }
        if (type)   { sql += ' AND message_type = ?'; params.push(type); }
        if (search) {
            sql += ' AND (phone LIKE ? OR recipient_name LIKE ? OR message LIKE ?)';
            const q = '%' + search + '%';
            params.push(q, q, q);
        }

        sql += ' ORDER BY sent_at DESC LIMIT ?';
        params.push(parseInt(limit, 10));

        const logs = await query(sql, params);
        res.json({ logs });
    } catch (e) {
        console.error('[sms/school/history]', e);
        res.status(500).json({ error: e.message });
    }
});

// 5. GET /api/sms/school/credits — School Credit Status
router.get('/school/credits', async (req, res) => {
    try {
        const query = db(req);
        const schoolId = resolveSchoolId(req);
        if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });

        const cred = await getOrCreateSchoolCredits(query, schoolId);
        res.json({ credits: cred });
    } catch (e) {
        console.error('[sms/school/credits]', e);
        res.status(500).json({ error: e.message });
    }
});

// ============================================================================
// SUPER ADMIN ROUTES (Central Monitoring & Quota Management)
// ============================================================================

function requireSuperAdmin(req, res, next) {
    if (req.user?.role !== 'superadmin') {
        return res.status(403).json({ error: 'Fasax ma lihid. SuperAdmin oo keliya ayaa isticmaali kara.' });
    }
    next();
}

// 6. GET /api/sms/admin/overview — System-Wide SMS Statistics (SuperAdmin Dashboard)
router.get('/admin/overview', requireSuperAdmin, async (req, res) => {
    try {
        const query = db(req);
        const todayStr = new Date().toISOString().slice(0, 10);
        const monthStr = new Date().toISOString().slice(0, 7);

        const [todayR, monthR, totalR, failedR, credR] = await Promise.all([
            query('SELECT SUM(credits_used) AS cnt FROM sms_records WHERE DATE(sent_at) = ?', [todayStr]),
            query('SELECT SUM(credits_used) AS cnt FROM sms_records WHERE DATE_FORMAT(sent_at, "%Y-%m") = ?', [monthStr]),
            query('SELECT SUM(credits_used) AS cnt FROM sms_records'),
            query('SELECT COUNT(*) AS cnt FROM sms_records WHERE status = "FAILED"'),
            query('SELECT SUM(credits_used) AS used, SUM(credits_remaining) AS remaining FROM school_sms_credits')
        ]);

        res.json({
            totalSmsToday: parseInt(todayR[0]?.cnt || 0, 10),
            totalSmsThisMonth: parseInt(monthR[0]?.cnt || 0, 10),
            totalSmsSent: parseInt(totalR[0]?.cnt || 0, 10),
            totalSmsFailed: parseInt(failedR[0]?.cnt || 0, 10),
            totalCreditsUsed: parseInt(credR[0]?.used || 0, 10),
            totalCreditsRemaining: parseInt(credR[0]?.remaining || 0, 10)
        });
    } catch (e) {
        console.error('[sms/admin/overview]', e);
        res.status(500).json({ error: e.message });
    }
});

// 7. GET /api/sms/admin/usage — Per-School SMS Usage Table (SuperAdmin)
router.get('/admin/usage', requireSuperAdmin, async (req, res) => {
    try {
        const query = db(req);
        const schools = await query('SELECT id, name, status FROM schools ORDER BY name');

        const todayStr = new Date().toISOString().slice(0, 10);
        const monthStr = new Date().toISOString().slice(0, 7);

        const [credits, todayLogs, monthLogs] = await Promise.all([
            query('SELECT * FROM school_sms_credits'),
            query('SELECT school_id, SUM(credits_used) AS cnt FROM sms_records WHERE DATE(sent_at) = ? GROUP BY school_id', [todayStr]),
            query('SELECT school_id, SUM(credits_used) AS cnt FROM sms_records WHERE DATE_FORMAT(sent_at, "%Y-%m") = ? GROUP BY school_id', [monthStr])
        ]);

        const credMap = {}; credits.forEach(c => credMap[c.school_id] = c);
        const todayMap = {}; todayLogs.forEach(l => todayMap[l.school_id] = parseInt(l.cnt || 0, 10));
        const monthMap = {}; monthLogs.forEach(l => monthMap[l.school_id] = parseInt(l.cnt || 0, 10));

        const usageList = schools.map(s => {
            const c = credMap[s.id] || { monthly_limit: 10000, credits_used: 0, credits_remaining: 10000, is_enabled: 1 };
            return {
                schoolId: s.id,
                schoolName: s.name,
                schoolStatus: s.status,
                smsToday: todayMap[s.id] || 0,
                smsThisMonth: monthMap[s.id] || 0,
                creditsUsed: c.credits_used,
                creditsRemaining: c.credits_remaining,
                monthlyLimit: c.monthly_limit,
                isEnabled: c.is_enabled === 1
            };
        });

        res.json({ schools: usageList });
    } catch (e) {
        console.error('[sms/admin/usage]', e);
        res.status(500).json({ error: e.message });
    }
});

// 8. GET /api/sms/admin/history — Centralized SMS History for SuperAdmin
router.get('/admin/history', requireSuperAdmin, async (req, res) => {
    try {
        const query = db(req);
        const { schoolId, search, status, type, limit = 200 } = req.query;

        let sql = 'SELECT r.*, s.name AS school_name FROM sms_records r LEFT JOIN schools s ON r.school_id = s.id WHERE 1=1';
        const params = [];

        if (schoolId) { sql += ' AND r.school_id = ?'; params.push(schoolId); }
        if (status)   { sql += ' AND r.status = ?'; params.push(status); }
        if (type)     { sql += ' AND r.message_type = ?'; params.push(type); }
        if (search) {
            sql += ' AND (r.phone LIKE ? OR r.recipient_name LIKE ? OR r.message LIKE ? OR s.name LIKE ?)';
            const q = '%' + search + '%';
            params.push(q, q, q, q);
        }

        sql += ' ORDER BY r.sent_at DESC LIMIT ?';
        params.push(parseInt(limit, 10));

        const logs = await query(sql, params);
        res.json({ logs });
    } catch (e) {
        console.error('[sms/admin/history]', e);
        res.status(500).json({ error: e.message });
    }
});

// 9. POST /api/sms/admin/credits — SuperAdmin Credit Allocation & Quota Control
router.post('/admin/credits', requireSuperAdmin, async (req, res) => {
    try {
        const query = db(req);
        const { schoolId, action, amount, monthlyLimit, isEnabled } = req.body;

        if (!schoolId) return res.status(400).json({ error: 'schoolId is required' });

        let cred = await getOrCreateSchoolCredits(query, schoolId);

        if (action === 'ASSIGN') {
            const limit = parseInt(monthlyLimit || 10000, 10);
            const rem = parseInt(amount || limit, 10);
            await query(
                'UPDATE school_sms_credits SET monthly_limit = ?, credits_remaining = ?, updated_by = ?, updated_at = NOW() WHERE school_id = ?',
                [limit, rem, req.user.username, schoolId]
            );
        } else if (action === 'INCREASE') {
            const add = parseInt(amount || 0, 10);
            await query(
                'UPDATE school_sms_credits SET credits_remaining = credits_remaining + ?, monthly_limit = monthly_limit + ?, updated_by = ?, updated_at = NOW() WHERE school_id = ?',
                [add, add, req.user.username, schoolId]
            );
        } else if (action === 'DECREASE') {
            const sub = parseInt(amount || 0, 10);
            await query(
                'UPDATE school_sms_credits SET credits_remaining = GREATEST(0, credits_remaining - ?), updated_by = ?, updated_at = NOW() WHERE school_id = ?',
                [sub, req.user.username, schoolId]
            );
        } else if (action === 'TOGGLE_STATUS') {
            const enabled = isEnabled ? 1 : 0;
            await query(
                'UPDATE school_sms_credits SET is_enabled = ?, updated_by = ?, updated_at = NOW() WHERE school_id = ?',
                [enabled, req.user.username, schoolId]
            );
        }

        cred = await getOrCreateSchoolCredits(query, schoolId);
        res.json({ success: true, message: '✅ Credit/Quota waa la cusbooneysiiyay.', credits: cred });
    } catch (e) {
        console.error('[sms/admin/credits]', e);
        res.status(500).json({ error: e.message });
    }
});

// 10. GET & POST /api/sms/admin/provider — Provider Settings (SuperAdmin)
router.get('/admin/provider', requireSuperAdmin, async (req, res) => {
    try {
        const query = db(req);
        const rows = await query('SELECT * FROM sms_provider_config LIMIT 1');
        res.json({ provider: rows[0] || null });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.post('/admin/provider', requireSuperAdmin, async (req, res) => {
    try {
        const query = db(req);
        const { providerName, apiUrl, apiKey, senderId, isActive } = req.body;
        await query(
            'INSERT INTO sms_provider_config (id, provider_name, api_url, api_key, sender_id, is_active, updated_at) VALUES ("prov-1", ?, ?, ?, ?, ?, NOW()) ON DUPLICATE KEY UPDATE provider_name=VALUES(provider_name), api_url=VALUES(api_url), api_key=VALUES(api_key), sender_id=VALUES(sender_id), is_active=VALUES(is_active), updated_at=NOW()',
            [providerName || 'Hormuud SMS', apiUrl || '', apiKey || '', senderId || 'XOGMAAL', isActive ? 1 : 0]
        );
        res.json({ success: true, message: '✅ SMS Gateway Provider settings waa la keydiyay.' });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// 11. POST /api/sms/webhook — Gateway Delivery Status Webhook
router.post('/webhook', async (req, res) => {
    try {
        const query = db(req);
        const { providerRef, status, smsId, failureReason } = req.body;
        const s = (status || 'DELIVERED').toUpperCase();

        if (smsId || providerRef) {
            await query(
                'UPDATE sms_records SET status = ?, failure_reason = ?, provider_ref = ? WHERE id = ? OR provider_ref = ?',
                [s, failureReason || null, providerRef || null, smsId || '', providerRef || '']
            );
        }
        res.json({ success: true, message: 'Status updated' });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

module.exports = router;

/**
 * Unified School Data & Two-Way MySQL <-> KV Sync Service
 * Ensures Main System (/api/*) and Mobile Portal (/mobile/*) always read and write
 * the exact same MySQL records and KV projections with zero duplication.
 */

const { query, isDbConnectionError } = require('../config/db');
const {
    getKV,
    setKV,
    parseJSONSafe,
    getSchoolKVArray,
    saveSchoolKVArray,
    getSchoolStudents,
    getSchoolStaff,
    hashPassword
} = require('./authService');

function normalizeAttStatus(val) {
    const v = String(val || '').trim().toLowerCase();
    if (v === 'p' || v === 'present') return 'Present';
    if (v === 'a' || v === 'absent') return 'Absent';
    if (v === 'l' || v === 'late') return 'Late';
    if (v === 'e' || v === 'excused') return 'Excused';
    return val || 'Present';
}

async function ensureSchoolRow(schoolId) {
    const sid = schoolId || 'school_1';
    try {
        const rows = await query(`SELECT id FROM schools WHERE id = ? LIMIT 1`, [sid]);
        if (!rows || rows.length === 0) {
            await query(
                `INSERT IGNORE INTO schools (id, code, name, status) VALUES (?, ?, ?, 'Active')`,
                [sid, sid, sid]
            );
        }
    } catch (_) {}
}

async function ensureExamRow(schoolId, examName) {
    const sid = schoolId || 'school_1';
    const name = String(examName || 'Monthly 1').trim();
    const examId = `${sid}__${name.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    try {
        const existing = await query(`SELECT id FROM exams WHERE id = ? OR (school_id = ? AND name = ?) LIMIT 1`, [examId, sid, name]);
        if (existing && existing.length > 0) return existing[0].id;
        await ensureSchoolRow(sid);
        await query(
            `INSERT IGNORE INTO exams (id, school_id, name, term, status) VALUES (?, ?, ?, ?, 'Active')`,
            [examId, sid, name, name]
        );
        return examId;
    } catch (_) {
        return examId;
    }
}

async function ensureStudentRow(schoolId, studentId, fallbackObj = {}) {
    const sid = schoolId || 'school_1';
    const stId = String(studentId || '').trim();
    if (!stId) return false;
    try {
        const rows = await query(`SELECT id FROM students WHERE id = ? LIMIT 1`, [stId]);
        if (rows && rows.length > 0) return true;
        await ensureSchoolRow(sid);
        const fullName = fallbackObj.name || fallbackObj.full_name || fallbackObj.studentName || `Student ${stId}`;
        const className = fallbackObj.class || fallbackObj.className || fallbackObj.class_name || 'Class 1';
        const gender = ['Female', 'F', 'Dheddig'].includes(String(fallbackObj.gender || fallbackObj.sex || '')) ? 'Female' : 'Male';
        await query(
            `INSERT IGNORE INTO students (id, school_id, roll_no, full_name, class_name, gender, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 'Active', NOW(), NOW())`,
            [stId, sid, String(fallbackObj.rollNo || stId), fullName, className, gender]
        );
        return true;
    } catch (_) {
        return false;
    }
}

/**
 * Infer academic level ('Primary' | 'Secondary') for a class from classesKV or naming conventions.
 */
function inferClassLevel(className, classesKV = []) {
    const cName = String(className || '').trim();
    const cNameL = cName.toLowerCase();
    const match = (classesKV || []).find(c => c && c.name && String(c.name).trim().toLowerCase() === cNameL);
    if (match && match.level) {
        const lv = String(match.level).trim().toLowerCase();
        if (lv.includes('sec')) return 'Secondary';
        if (lv.includes('pri')) return 'Primary';
    }
    if (cNameL.startsWith('form') || cNameL.includes('secondary')) return 'Secondary';
    return 'Primary';
}

/**
 * Determine the exact classes and subject assignments belonging to a teacher
 * (consistent across Main System & Mobile Portal).
 */
async function getTeacherAssignedClasses(schoolId, teacherObj) {
    const sid = schoolId || 'school_1';
    let resolvedTeacher = teacherObj || {};
    let foundInStaff = false;
    const tNameRaw = String((resolvedTeacher && (resolvedTeacher.name || resolvedTeacher.fullName || resolvedTeacher.username)) || '').trim();
    const tIdRaw = String((resolvedTeacher && (resolvedTeacher.numericID || resolvedTeacher.id || resolvedTeacher.teacherID)) || '').trim();

    if (!resolvedTeacher || !Array.isArray(resolvedTeacher.teacherAssignments) || !Array.isArray(resolvedTeacher.classes)) {
        try {
            const staffList = await getSchoolStaff(sid);
            const found = staffList.find(s =>
                (tIdRaw && (String(s.id) === tIdRaw || String(s.teacherID || '') === tIdRaw)) ||
                (tNameRaw && ((s.name && s.name.trim().toLowerCase() === tNameRaw.toLowerCase()) || (s.username && s.username.trim().toLowerCase() === tNameRaw.toLowerCase())))
            );
            if (found) {
                foundInStaff = true;
                resolvedTeacher = {
                    ...found,
                    ...resolvedTeacher,
                    classes: Array.isArray(found.classes) ? found.classes : resolvedTeacher.classes,
                    teacherAssignments: Array.isArray(found.teacherAssignments) ? found.teacherAssignments : resolvedTeacher.teacherAssignments
                };
            }
        } catch (_) {}
    }

    const tName = String((resolvedTeacher && (resolvedTeacher.name || resolvedTeacher.fullName)) || '').trim();
    const tNameL = tName.toLowerCase();
    const classSet = new Set();
    const classSeenLower = new Set();
    const addClass = (rawName) => {
        const clean = String(rawName || '').trim();
        if (!clean) return;
        const low = clean.toLowerCase();
        if (!classSeenLower.has(low)) {
            classSeenLower.add(low);
            classSet.add(clean);
        }
    };

    const classesKV = await getSchoolKVArray(sid, 'classes');
    const teacherAssignments = [];
    if (resolvedTeacher && Array.isArray(resolvedTeacher.classes)) {
        resolvedTeacher.classes.forEach(c => addClass(c));
    }
    if (resolvedTeacher && Array.isArray(resolvedTeacher.teacherAssignments)) {
        resolvedTeacher.teacherAssignments.forEach(a => {
            if (!a || !a.className) return;
            const cName = String(a.className).trim();
            const sName = String(a.subjectName || '').trim();
            addClass(cName);
            teacherAssignments.push({
                id: a.id || null,
                className: cName,
                subjectName: sName,
                sections: Array.isArray(a.sections) ? a.sections : [],
                mode: a.mode || 'specific',
                level: inferClassLevel(cName, classesKV)
            });
        });
    }

    const subjectsKV = await getSchoolKVArray(sid, 'subjects');
    const teacherSubIds = new Set();
    subjectsKV.forEach(s => {
        if (s && s.teacher && tNameL && String(s.teacher).trim().toLowerCase() === tNameL) {
            if (s.id !== undefined) teacherSubIds.add(String(s.id));
            if (s.class) addClass(s.class);
        }
    });

    const ttKV = await getSchoolKVArray(sid, 'timetable');
    const timetableAssignments = [];
    ttKV.forEach(t => {
        if (!t || !t.className) return;
        const matchByTeacher = t.teacher && tNameL && String(t.teacher).trim().toLowerCase() === tNameL;
        const matchBySub = t.subjectId && teacherSubIds.has(String(t.subjectId));
        if (matchByTeacher || matchBySub) {
            const cName = String(t.className).trim();
            const sName = String(t.subject || '').trim();
            addClass(cName);
            if (sName) {
                timetableAssignments.push({
                    className: cName,
                    subjectName: sName,
                    subjectId: t.subjectId ? String(t.subjectId) : '',
                    level: inferClassLevel(cName, classesKV)
                });
            }
        }
    });

    const assignedClasses = Array.from(classSet);
    const assignedClassMeta = assignedClasses.map(cName => ({
        name: cName,
        level: inferClassLevel(cName, classesKV)
    }));

    return {
        assignedClasses,
        assignedClassMeta,
        teacherAssignments,
        timetableAssignments,
        isRestricted: assignedClasses.length > 0 || foundInStaff
    };
}

/**
 * Resolve ONLY the subjects taught by a specific teacher (from subjectsKV, teacherAssignments, and timetable).
 */
async function getTeacherScopedSubjects(schoolId, teacherObj, tAssignPrecomputed = null) {
    const sid = schoolId || 'school_1';
    const tAssign = tAssignPrecomputed || await getTeacherAssignedClasses(sid, teacherObj);
    const classesKV = await getSchoolKVArray(sid, 'classes');
    const subjectsKV = await getSchoolKVArray(sid, 'subjects');
    const tName = String((teacherObj && (teacherObj.name || teacherObj.fullName)) || '').trim();
    const tNameL = tName.toLowerCase();

    const byNameMap = new Map();
    const kvByNameL = new Map();
    subjectsKV.forEach(s => {
        if (!s || !s.name) return;
        kvByNameL.set(String(s.name).trim().toLowerCase(), s);
    });

    const assignedLevelsSet = new Set((tAssign.assignedClassMeta || []).map(c => c.level));

    // 1. Direct subjects in `${sid}_subjects` owned by this teacher
    subjectsKV.forEach(s => {
        if (!s || !s.name) return;
        const ownerL = String(s.teacher || '').trim().toLowerCase();
        if (!tNameL || ownerL !== tNameL) return;
        const cleanName = String(s.name).trim();
        const key = cleanName.toLowerCase();
        byNameMap.set(key, {
            id: String(s.id !== undefined ? s.id : cleanName),
            name: cleanName,
            level: s.level || 'Both',
            teacher: tName
        });
    });

    // 2. Subjects explicitly assigned in `staff.teacherAssignments`
    const hasStructuredAsgn = (tAssign.teacherAssignments || []).length > 0;
    const assignedPairKeys = new Set();
    (tAssign.teacherAssignments || []).forEach(a => {
        if (!a.subjectName) return;
        const cleanName = a.subjectName.trim();
        const key = cleanName.toLowerCase();
        assignedPairKeys.add(key);
        const kvMatch = kvByNameL.get(key);
        const lvl = inferClassLevel(a.className, classesKV);
        if (!byNameMap.has(key)) {
            byNameMap.set(key, {
                id: kvMatch && kvMatch.id !== undefined ? String(kvMatch.id) : cleanName,
                name: kvMatch ? String(kvMatch.name).trim() : cleanName,
                level: lvl,
                teacher: tName
            });
        }
    });

    // 3. Subjects in timetable taught by this teacher
    (tAssign.timetableAssignments || []).forEach(a => {
        if (!a.subjectName) return;
        const cleanName = a.subjectName.trim();
        const key = cleanName.toLowerCase();
        const kvMatch = kvByNameL.get(key);
        const lvl = inferClassLevel(a.className, classesKV);
        if (!byNameMap.has(key)) {
            byNameMap.set(key, {
                id: a.subjectId || (kvMatch && kvMatch.id !== undefined ? String(kvMatch.id) : cleanName),
                name: kvMatch ? String(kvMatch.name).trim() : cleanName,
                level: lvl,
                teacher: tName
            });
        }
    });

    // Note: if teacher has explicit `teacherAssignments` on specific classes/levels, tighten `level: 'Both'`
    // entries that match those assignments so they only advertise levels where the teacher actually teaches classes.
    const scopedList = Array.from(byNameMap.values()).map(s => {
        if (assignedLevelsSet.size === 1 && s.level === 'Both') {
            return { ...s, level: Array.from(assignedLevelsSet)[0] };
        }
        return s;
    });

    // Filter out orphaned `subjectsKV` items if structured `teacherAssignments` exists and says something completely different?
    // Keep both because timetable can have extra classes (like Fasalka 1aad in SCH-HONQ97) while `assignedPairKeys` covers assignments.
    void hasStructuredAsgn;
    void assignedPairKeys;

    return scopedList;
}

/**
 * Mirror Main System KV writes into relational MySQL tables so BOTH portals
 * and direct SQL queries always share the exact same database records.
 */
async function syncKVWriteToSQL(key, value) {
    if (!key) return;
    const parsed = typeof value === 'string' ? parseJSONSafe(value, null) : value;
    if (!Array.isArray(parsed)) return;

    // Extract schoolId prefix from key formats:
    // `${sid}_${suffix}` or `al_awal_${sid}_${suffix}` or `al_awal_${suffix}`
    let sid = 'school_1';
    let suffix = '';
    const suffixes = ['attendance', 'examResults', 'staff', 'feeRecords', 'fees', 'diaries', 'announcements', 'staffAttendance'];
    for (const sf of suffixes) {
        if (key === `al_awal_${sf}`) {
            sid = 'school_1';
            suffix = sf;
            break;
        }
        const mAl = key.match(new RegExp(`^al_awal_(.+)_${sf}$`));
        if (mAl) {
            sid = mAl[1];
            suffix = sf;
            break;
        }
        const mStd = key.match(new RegExp(`^(.+)_${sf}$`));
        if (mStd) {
            sid = mStd[1];
            suffix = sf;
            break;
        }
    }
    if (!suffix) return;

    try {
        if (suffix === 'attendance') {
            const studentsList = await getSchoolStudents(sid);
            const stMap = new Map(studentsList.map(s => [String(s.id), s]));
            // Sync most recent 25 attendance blocks into MySQL attendance
            for (const block of parsed.slice(0, 25)) {
                if (!block || !block.date || !Array.isArray(block.records)) continue;
                const attDate = String(block.date).slice(0, 10);
                const className = block.className || block.class || 'Class 1';
                const teacherName = block.teacherName || 'Teacher';
                for (const rec of block.records) {
                    const stId = String(rec.studentId || rec.studentID || '').trim();
                    if (!stId) continue;
                    await ensureStudentRow(sid, stId, stMap.get(stId) || { className });
                    const stNorm = normalizeAttStatus(rec.status);
                    const existing = await query(
                        `SELECT id FROM attendance WHERE school_id = ? AND student_id = ? AND date = ? LIMIT 1`,
                        [sid, stId, attDate]
                    );
                    if (existing && existing.length > 0) {
                        await query(
                            `UPDATE attendance SET status = ?, class_id = ?, marked_by = ?, remarks = ? WHERE id = ?`,
                            [stNorm, className, teacherName, block.subject || null, existing[0].id]
                        );
                    } else {
                        const attId = `ATT-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
                        await query(
                            `INSERT INTO attendance (id, school_id, student_id, class_id, date, status, remarks, marked_by, created_at)
                             VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
                            [attId, sid, stId, className, attDate, stNorm, block.subject || null, teacherName]
                        );
                    }
                }
            }
        } else if (suffix === 'examResults') {
            const studentsList = await getSchoolStudents(sid);
            const stMap = new Map(studentsList.map(s => [String(s.id), s]));
            for (const r of parsed.slice(-200)) {
                const stId = String(r.studentId || '').trim();
                if (!stId) continue;
                const score = Number(r.score ?? r.marks ?? 0);
                if (isNaN(score)) continue;
                const maxMarks = Number(r.maxMarks || 100);
                const termName = String(r.term || r.examName || r.examType || 'Monthly 1');
                const subjName = String(r.subjectName || r.subject || 'General');
                const subjId = String(r.subjectId || subjName);
                await ensureStudentRow(sid, stId, stMap.get(stId) || { name: r.studentName, class: r.className });
                const examId = await ensureExamRow(sid, termName);
                const existing = await query(
                    `SELECT id FROM marks WHERE school_id = ? AND student_id = ? AND exam_id = ? AND (subject_id = ? OR subject_name = ?) LIMIT 1`,
                    [sid, stId, examId, subjId, subjName]
                );
                if (existing && existing.length > 0) {
                    await query(
                        `UPDATE marks SET marks_obtained = ?, max_marks = ?, grade = ?, subject_name = ? WHERE id = ?`,
                        [score, maxMarks, r.grade || '', subjName, existing[0].id]
                    );
                } else {
                    const markId = `MRK-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
                    await query(
                        `INSERT INTO marks (id, school_id, exam_id, student_id, subject_id, subject_name, marks_obtained, max_marks, grade, created_at)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
                        [markId, sid, examId, stId, subjId, subjName, score, maxMarks, r.grade || '']
                    );
                }
            }
        } else if (suffix === 'staff') {
            await ensureSchoolRow(sid);
            for (const st of parsed) {
                if (!st || !st.name) continue;
                const roleL = String(st.role || 'Teacher').toLowerCase();
                if (roleL.includes('teacher') || roleL.includes('macal') || roleL.includes('ustad')) {
                    const tid = String(st.id || st.teacherID || `TCH-${Date.now()}`);
                    const tCode = String(st.teacherID || tid);
                    const gender = ['Female', 'F', 'Dheddig'].includes(String(st.sex || st.gender || '')) ? 'Female' : 'Male';
                    const salaryNum = parseFloat(st.salary || 0) || 0;
                    const classesJson = JSON.stringify(Array.isArray(st.classes) ? st.classes : []);
                    const subjectsJson = JSON.stringify(Array.isArray(st.teacherAssignments) ? st.teacherAssignments : []);
                    await query(
                        `INSERT INTO teachers (id, school_id, teacher_code, full_name, gender, phone, email, qualification, specialization, classes_json, subjects_json, salary, status, created_at)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
                         ON DUPLICATE KEY UPDATE
                            teacher_code = VALUES(teacher_code), full_name = VALUES(full_name), gender = VALUES(gender),
                            phone = VALUES(phone), email = VALUES(email), qualification = VALUES(qualification),
                            specialization = VALUES(specialization), classes_json = VALUES(classes_json),
                            subjects_json = VALUES(subjects_json), salary = VALUES(salary), status = VALUES(status)`,
                        [tid, sid, tCode, st.name, gender, st.phone || st.contact || null, st.email || null, st.qualification || null, st.specialization || st.subject || null, classesJson, subjectsJson, salaryNum, st.status || 'Active']
                    );
                    if (st.username && st.password) {
                        const pwdHash = hashPassword(st.password);
                        await query(
                            `INSERT INTO users (id, school_id, username, password_hash, role_id, role_name, full_name, email, phone, status)
                             VALUES (?, ?, ?, ?, 3, 'Teacher', ?, ?, ?, ?)
                             ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), full_name = VALUES(full_name), phone = VALUES(phone), email = VALUES(email), status = VALUES(status)`,
                            [`USR-TCH-${tid}`, sid, st.username, pwdHash, st.name, st.email || null, st.phone || st.contact || null, st.status || 'Active']
                        ).catch(() => {});
                    }
                }
            }
        } else if (suffix === 'feeRecords') {
            // Aggregate per-student fees into MySQL fees table
            const byStudent = new Map();
            parsed.forEach(r => {
                const stId = String(r.studentId || '').trim();
                if (!stId) return;
                const prev = byStudent.get(stId) || { total: 0, paid: 0, name: r.studentName || '', className: r.className || '' };
                prev.total += Number(r.amountDue || r.baseFee || 0);
                prev.paid += Number(r.amountPaid || 0);
                byStudent.set(stId, prev);
            });
            for (const [stId, agg] of byStudent.entries()) {
                await ensureStudentRow(sid, stId, { name: agg.name, className: agg.className });
                const due = Math.max(0, agg.total - agg.paid);
                const status = agg.total === 0 ? 'Pending' : (due <= 0 ? 'Paid' : (agg.paid > 0 ? 'Partial' : 'Pending'));
                const existing = await query(`SELECT id FROM fees WHERE school_id = ? AND student_id = ? LIMIT 1`, [sid, stId]);
                if (existing && existing.length > 0) {
                    await query(
                        `UPDATE fees SET total_amount = ?, amount = ?, paid_amount = ?, due_amount = ?, status = ? WHERE id = ?`,
                        [agg.total, agg.total, agg.paid, due, status, existing[0].id]
                    );
                } else {
                    await query(
                        `INSERT INTO fees (id, school_id, student_id, title, amount, total_amount, paid_amount, due_amount, status, created_at)
                         VALUES (?, ?, ?, 'Tuition Fee', ?, ?, ?, ?, ?, NOW())`,
                        [`FEE-${sid}-${stId}`, sid, stId, agg.total, agg.total, agg.paid, due, status]
                    );
                }
            }
        }
    } catch (err) {
        if (!isDbConnectionError(err)) {
            console.error('[schoolSyncService syncKVWriteToSQL]:', err.message);
        }
    }
}

/**
 * Unified Announcements & Notifications across Main System and Mobile Portal.
 */
async function getAnnouncementsForUser(schoolId, role = 'ALL') {
    const sid = schoolId || 'school_1';
    const roleU = String(role || 'ALL').toUpperCase();
    const results = [];
    const seen = new Set();

    const matchesAudience = (aud) => {
        const a = String(aud || 'ALL').toUpperCase();
        if (roleU === 'ADMIN' || roleU === 'SUPERADMIN') return true;
        if (a === 'ALL' || a === '' || a === 'EVERYONE') return true;
        return a.includes(roleU);
    };

    try {
        const annRows = await query(
            `SELECT id, school_id, title, content, target_audience, created_at FROM announcements WHERE school_id IN (?, 'global') ORDER BY created_at DESC LIMIT 50`,
            [sid]
        );
        (annRows || []).forEach(r => {
            if (!matchesAudience(r.target_audience)) return;
            const key = `ann_${r.id}`;
            if (seen.has(key)) return;
            seen.add(key);
            results.push({
                id: String(r.id),
                schoolId: r.school_id,
                title: r.title,
                content: r.content,
                targetAudience: r.target_audience || 'ALL',
                type: 'announcement',
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString()
            });
        });
    } catch (_) {}

    try {
        const notifRows = await query(
            `SELECT id, school_id, title, content, target_role, is_read, created_at FROM notifications WHERE school_id IN (?, 'global') AND title NOT LIKE '%OTP Code%' ORDER BY created_at DESC LIMIT 50`,
            [sid]
        );
        (notifRows || []).forEach(r => {
            if (!matchesAudience(r.target_role)) return;
            const key = `notif_${r.id}`;
            if (seen.has(key)) return;
            seen.add(key);
            results.push({
                id: String(r.id),
                schoolId: r.school_id,
                title: r.title,
                content: r.content,
                targetAudience: r.target_role || 'ALL',
                type: 'notification',
                isRead: !!r.is_read,
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString()
            });
        });
    } catch (_) {}

    const kvAnns = await getSchoolKVArray(sid, 'announcements');
    kvAnns.forEach(a => {
        if (!a || !a.title) return;
        if (!matchesAudience(a.targetAudience || a.target_audience)) return;
        const key = `ann_${a.id}`;
        if (seen.has(key)) return;
        seen.add(key);
        results.push({
            id: String(a.id),
            schoolId: sid,
            title: a.title,
            content: a.content || a.text || '',
            targetAudience: a.targetAudience || 'ALL',
            type: 'announcement',
            createdAt: a.createdAt || a.date || new Date().toISOString()
        });
    });

    const compAnns = await getSchoolKVArray(sid, 'competitionAnnouncements');
    compAnns.forEach(a => {
        if (!a || !a.title) return;
        const key = `comp_${a.id}`;
        if (seen.has(key)) return;
        seen.add(key);
        results.push({
            id: String(a.id),
            schoolId: sid,
            title: a.title,
            content: a.text || a.content || '',
            targetAudience: 'ALL',
            type: 'announcement',
            createdAt: a.date || a.createdAt || new Date().toISOString()
        });
    });

    results.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return results.slice(0, 60);
}

async function createAnnouncement({ schoolId, title, content, targetAudience = 'ALL', createdBy = 'Admin' }) {
    const sid = schoolId || 'school_1';
    const id = `ANN-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const nowIso = new Date().toISOString();
    const aud = String(targetAudience || 'ALL').toUpperCase();

    await ensureSchoolRow(sid);
    try {
        await query(
            `INSERT INTO announcements (id, school_id, title, content, target_audience, created_at) VALUES (?, ?, ?, ?, ?, NOW())`,
            [id, sid, title, content, aud]
        );
    } catch (_) {}

    try {
        await query(
            `INSERT INTO notifications (id, school_id, title, content, target_role, is_read, created_at) VALUES (?, ?, ?, ?, ?, 0, NOW())`,
            [`NOTIF-${id}`, sid, title, content, aud]
        );
    } catch (_) {}

    const kvAnns = await getSchoolKVArray(sid, 'announcements');
    kvAnns.unshift({
        id,
        schoolId: sid,
        title,
        content,
        targetAudience: aud,
        createdBy,
        createdAt: nowIso
    });
    await saveSchoolKVArray(sid, 'announcements', kvAnns.slice(0, 100));

    return { id, schoolId: sid, title, content, targetAudience: aud, createdBy, createdAt: nowIso };
}

async function deleteAnnouncement(schoolId, id) {
    const sid = schoolId || 'school_1';
    try { await query(`DELETE FROM announcements WHERE id = ? AND school_id = ?`, [id, sid]); } catch (_) {}
    try { await query(`DELETE FROM notifications WHERE (id = ? OR id = ?) AND school_id = ?`, [id, `NOTIF-${id}`, sid]); } catch (_) {}
    const kvAnns = await getSchoolKVArray(sid, 'announcements');
    const filtered = kvAnns.filter(a => String(a.id) !== String(id));
    await saveSchoolKVArray(sid, 'announcements', filtered);
    return true;
}

module.exports = {
    normalizeAttStatus,
    ensureSchoolRow,
    ensureExamRow,
    ensureStudentRow,
    inferClassLevel,
    getTeacherAssignedClasses,
    getTeacherScopedSubjects,
    syncKVWriteToSQL,
    getAnnouncementsForUser,
    createAnnouncement,
    deleteAnnouncement
};

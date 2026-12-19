const { query, pool } = require('./config/db');
const fs = require('fs-extra');
const path = require('path');
const crypto = require('crypto');

function hashPassword(password) {
    if (!password) return '';
    return crypto.createHash('sha256').update(String(password)).digest('hex');
}

function parseJSON(raw, fallback = null) {
    if (!raw) return fallback;
    if (typeof raw === 'object') return raw;
    try {
        return JSON.parse(raw);
    } catch (e) {
        return fallback;
    }
}

function sanitizeDate(d) {
    if (!d || typeof d !== 'string') return null;
    const match = d.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (!match) return null;
    let [_, yStr, mStr, dStr] = match;
    let y = parseInt(yStr, 10);
    let m = parseInt(mStr, 10);
    let day = parseInt(dStr, 10);
    if (isNaN(y) || isNaN(m) || isNaN(day)) return null;
    if (m < 1 || m > 12) return null;
    if (day < 1) return null;
    const maxDays = new Date(y, m, 0).getDate();
    if (day > maxDays) day = maxDays;
    return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

async function runDataMigration() {
    // Check if initial seed migration has already been completed (prevents re-inserting user-deleted records on restart)
    try {
        const doneRows = await query('SELECT store_value FROM system_kv_store WHERE store_key = ?', ['sys_initial_migration_v1_done']);
        if (Array.isArray(doneRows) && doneRows.length > 0 && doneRows[0].store_value === 'true') {
            console.log('ℹ️ Initial MySQL migration already completed; skipping seed re-import.');
            return { success: true, skipped: true };
        }
        // Also check if schools or students already exist in MySQL
        const existingSchools = await query('SELECT COUNT(*) as cnt FROM schools');
        const existingStudents = await query('SELECT COUNT(*) as cnt FROM students');
        if ((existingSchools[0]?.cnt > 0) || (existingStudents[0]?.cnt > 0)) {
            await query(
                'INSERT INTO system_kv_store (store_key, store_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE store_value = VALUES(store_value)',
                ['sys_initial_migration_v1_done', 'true']
            );
            console.log('ℹ️ Existing MySQL data detected; skipping initial seed migration to preserve deletions.');
            return { success: true, skipped: true };
        }
    } catch (chkErr) {
        // If DB is unreachable, propagate/return cleanly without crashing
        if (chkErr && (chkErr.code === 'ECONNREFUSED' || chkErr.code === 'ENOTFOUND' || chkErr.code === 'PROTOCOL_CONNECTION_LOST')) {
            console.warn('ℹ️ MySQL unavailable during migration check; skipping seed migration.');
            return { success: false, skipped: true, error: chkErr.message };
        }
    }

    console.log('🚀 Starting Data Migration to MySQL Source of Truth...');
    let migratedCounts = {
        schools: 0,
        users: 0,
        parents: 0,
        students: 0,
        student_parents: 0,
        teachers: 0,
        classes: 0,
        subjects: 0,
        attendance: 0,
        fees: 0,
        payments: 0,
        exams: 0,
        marks: 0,
        payroll: 0,
        finance: 0,
        library: 0,
        settings: 0
    };

    try {
        // Disable foreign key checks for migration session
        await query('SET FOREIGN_KEY_CHECKS = 0');

        // Fetch all KV store rows
        const kvRows = await query('SELECT store_key, store_value FROM system_kv_store');
        const kvMap = {};
        kvRows.forEach(r => { kvMap[r.store_key] = r.store_value; });

        // Read database.json if exists
        const dbFile = path.join(__dirname, '..', 'data', 'database.json');
        let dbJsonStorage = {};
        if (fs.existsSync(dbFile)) {
            try {
                const dbContent = fs.readJsonSync(dbFile);
                if (dbContent && dbContent.storage) {
                    dbJsonStorage = dbContent.storage;
                }
            } catch (e) {
                console.warn('Warning reading database.json during migration:', e.message);
            }
        }

        // Helper to combine KV + database.json
        function getRawData(key) {
            return kvMap[key] || dbJsonStorage[key] || null;
        }

        // --------------------------------------------------------------------
        // 1. MIGRATE SCHOOLS
        // --------------------------------------------------------------------
        const defaultSchools = [
            { id: 'school_1', code: 'SCH-001', name: 'Al Huda Primary & Secondary School', address: 'Mogadishu', phone: '061234567', email: 'alhuda@school.so', status: 'Active' }
        ];

        let schoolsList = [];
        for (const key of ['zaakir_schools', 'sys_schools', 'xogmaal_schools', 'SCH-NP69LG_school']) {
            const parsed = parseJSON(getRawData(key));
            if (Array.isArray(parsed)) {
                schoolsList.push(...parsed);
            } else if (parsed && typeof parsed === 'object' && parsed.id) {
                schoolsList.push(parsed);
            }
        }
        if (schoolsList.length === 0) schoolsList = defaultSchools;

        for (const s of schoolsList) {
            if (!s.id) continue;
            const schId = String(s.id);
            const schCode = String(s.code || s.school_code || schId);
            const schName = String(s.name || s.school_name || 'School ' + schId);
            await query(
                `INSERT INTO schools (id, code, name, address, phone, email, logo_url, status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE name = VALUES(name), phone = VALUES(phone), email = VALUES(email)`,
                [schId, schCode, schName, s.address || null, s.phone || s.contact || null, s.email || null, s.logoUrl || s.logo_url || null, s.status || 'Active']
            );
            migratedCounts.schools++;
        }

        // --------------------------------------------------------------------
        // 2. MIGRATE USERS & ROLES
        // --------------------------------------------------------------------
        // Ensure default roles exist
        await query(`INSERT IGNORE INTO roles (id, name, description) VALUES
            (1, 'SuperAdmin', 'System Super Administrator'),
            (2, 'SchoolAdmin', 'School Administrator'),
            (3, 'Teacher', 'Teaching Staff'),
            (4, 'Student', 'Enrolled Student'),
            (5, 'Parent', 'Student Parent/Guardian')`);

        // Ensure default super & admin users (never hardcode weak production passwords)
        const seedSuperPass = process.env.SUPERADMIN_PASSWORD || crypto.randomBytes(16).toString('hex');
        const seedAdminPass = process.env.DEFAULT_SCHOOL_ADMIN_PASSWORD || crypto.randomBytes(16).toString('hex');
        await query(
            `INSERT INTO users (id, school_id, username, password_hash, role_id, role_name, full_name, phone, status)
             VALUES ('usr_super_1', 'global', ?, ?, 1, 'SuperAdmin', 'Super Administrator', '0610000000', 'Active')
             ON DUPLICATE KEY UPDATE id = id`,
            [process.env.SUPERADMIN_USERNAME || 'super', hashPassword(seedSuperPass)]
        );
        await query(
            `INSERT INTO users (id, school_id, username, password_hash, role_id, role_name, full_name, phone, status)
             VALUES ('usr_admin_1', 'school_1', 'admin', ?, 2, 'SchoolAdmin', 'Main Admin', '061234567', 'Active')
             ON DUPLICATE KEY UPDATE id = id`,
            [hashPassword(seedAdminPass)]
        );

        let userKeys = ['zaakir_users', 'SCH-NP69LG_appUsers', 'dugsi_users', 'zaam_users'];
        for (const k of userKeys) {
            const list = parseJSON(getRawData(k), []);
            if (!Array.isArray(list)) continue;
            for (const u of list) {
                if (!u.username && !u.email) continue;
                const uid = String(u.id || u.user_id || 'usr_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5));
                const uname = String(u.username || u.email || 'user_' + uid);
                const pwd = String(u.password || u.pass || '123456');
                const roleName = String(u.role || u.role_name || 'SchoolAdmin');
                let roleId = 2;
                if (roleName.toLowerCase().includes('super')) roleId = 1;
                else if (roleName.toLowerCase().includes('teacher') || roleName.toLowerCase().includes('staff')) roleId = 3;
                else if (roleName.toLowerCase().includes('parent')) roleId = 5;
                else if (roleName.toLowerCase().includes('student')) roleId = 4;

                await query(
                    `INSERT INTO users (id, school_id, username, password_hash, role_id, role_name, full_name, phone, status)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active')
                     ON DUPLICATE KEY UPDATE full_name = VALUES(full_name)`,
                    [uid, u.schoolId || u.school_id || 'school_1', uname, hashPassword(pwd), roleId, roleName, u.fullName || u.name || uname, u.phone || null]
                );
                migratedCounts.users++;
            }
        }

        // --------------------------------------------------------------------
        // 3. MIGRATE PARENTS
        // --------------------------------------------------------------------
        const parentListKeys = ['dugsi_parents'];
        for (const k of parentListKeys) {
            const list = parseJSON(getRawData(k), []);
            if (!Array.isArray(list)) continue;
            for (const p of list) {
                if (!p.phone && !p.name) continue;
                const pid = String(p.id || 'PAR-' + Date.now() + '-' + Math.floor(Math.random()*1000));
                const pPhone = String(p.phone || '').trim();
                const pName = String(p.name || p.full_name || 'Waalid').trim();
                const schoolId = String(p.school_id || 'school_1');

                // Create user for parent if phone provided
                let userId = p.user_id || null;
                if (pPhone) {
                    const uname = 'parent_' + pPhone.replace(/\D/g, '');
                    userId = 'USR-' + pid;
                    await query(
                        `INSERT INTO users (id, school_id, username, password_hash, role_id, role_name, full_name, phone, status)
                         VALUES (?, ?, ?, ?, 5, 'Parent', ?, ?, 'Active')
                         ON DUPLICATE KEY UPDATE full_name = VALUES(full_name)`,
                        [userId, schoolId, uname, hashPassword(crypto.randomBytes(16).toString('hex')), pName, pPhone]
                    );
                }

                await query(
                    `INSERT INTO parents (id, school_id, user_id, full_name, phone, email, occupation, address, status)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active')
                     ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), phone = VALUES(phone)`,
                    [pid, schoolId, userId, pName, pPhone, p.email || null, p.occupation || null, p.address || null]
                );
                migratedCounts.parents++;
            }
        }

        // --------------------------------------------------------------------
        // 4. MIGRATE STUDENTS & LINK PARENTS
        // --------------------------------------------------------------------
        const studentKeys = [];

        for (const k of studentKeys) {
            const list = parseJSON(getRawData(k), []);
            if (!Array.isArray(list)) continue;

            let schoolIdFromKey = 'school_1';
            if (k.includes('SCH-NP69LG')) schoolIdFromKey = 'SCH-NP69LG';
            else if (k.includes('ZAK-001')) schoolIdFromKey = 'ZAK-001';
            else if (k.includes('MT-001')) schoolIdFromKey = 'MT-001';

            for (const s of list) {
                const sName = (s.full_name || s.name || s.fullName || '').trim();
                if (!sName) continue;

                const sid = String(s.id || s.student_id || s.studentId || `STU-${Date.now()}-${Math.floor(1000 + Math.random()*9000)}`);
                const rollNo = String(s.roll_no || s.rollNo || sid);
                const className = String(s.class_name || s.class || s.className || 'Fasalka 1aad').trim();
                const sectionId = String(s.section_id || s.section || 'A').trim();
                const gender = (s.gender || 'Male').trim() === 'Female' ? 'Female' : 'Male';
                const dob = sanitizeDate(s.dob);
                const phone = s.phone || s.contact || null;
                const email = s.email || null;
                const address = s.address || null;
                const schoolId = String(s.school_id || s.schoolId || schoolIdFromKey);
                const feeAmount = Number(s.fee_amount || s.feeAmount || 150);
                const photoUrl = s.photo_url || s.photo || null;
                const status = s.status === 'Inactive' ? 'Inactive' : (s.status === 'Graduated' ? 'Graduated' : 'Active');

                let parentName = s.parent_name || s.parent_full_name || s.parent || s.fatherName || s.livingWith || null;
                let parentPhone = s.parent_phone || s.parent_phone_num || null;
                let parentId = s.parent_id || s.parentId || null;

                // Auto-create parent if phone provided
                if (!parentId && parentPhone && parentPhone.length >= 4) {
                    const pRows = await query(`SELECT id FROM parents WHERE phone = ? LIMIT 1`, [parentPhone]);
                    if (Array.isArray(pRows) && pRows.length > 0) {
                        parentId = pRows[0].id;
                    } else {
                        parentId = 'PAR-' + Date.now() + '-' + Math.floor(Math.random()*1000);
                        const userId = 'USR-PAR-' + Date.now() + '-' + Math.floor(Math.random()*1000);
                        const username = 'parent_' + parentPhone.replace(/\D/g, '');
                        await query(
                            `INSERT INTO users (id, school_id, username, password_hash, role_id, role_name, full_name, phone, status)
                             VALUES (?, ?, ?, ?, 5, 'Parent', ?, ?, 'Active')
                             ON DUPLICATE KEY UPDATE full_name = VALUES(full_name)`,
                            [userId, schoolId, username, hashPassword(crypto.randomBytes(16).toString('hex')), parentName || `Waalidka (${sName})`, parentPhone]
                        );
                        await query(
                            `INSERT INTO parents (id, school_id, user_id, full_name, phone, status)
                             VALUES (?, ?, ?, ?, ?, 'Active')
                             ON DUPLICATE KEY UPDATE full_name = VALUES(full_name)`,
                            [parentId, schoolId, userId, parentName || `Waalidka (${sName})`, parentPhone]
                        );
                        migratedCounts.parents++;
                    }
                }

                await query(
                    `INSERT INTO students (id, school_id, roll_no, full_name, class_name, section_id, gender, dob, phone, email, address, parent_id, parent_name, parent_phone, fee_amount, status, photo_url)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), class_name = VALUES(class_name), phone = VALUES(phone), parent_id = VALUES(parent_id)`,
                    [sid, schoolId, rollNo, sName, className, sectionId, gender, dob, phone, email, address, parentId, parentName, parentPhone, feeAmount, status, photoUrl]
                );
                migratedCounts.students++;

                if (parentId) {
                    await query(`INSERT IGNORE INTO student_parents (student_id, parent_id, relationship) VALUES (?, ?, 'Parent')`, [sid, parentId]);
                    migratedCounts.student_parents++;
                }

                // Initialize Fee record if fee_amount > 0
                if (feeAmount > 0) {
                    try {
                        await query(
                            `INSERT INTO fees (id, school_id, student_id, title, amount, total_amount, paid_amount, due_amount, academic_year, status)
                             VALUES (?, ?, ?, 'Tuition Fee', ?, ?, 0.00, ?, '2026', 'Pending')
                             ON DUPLICATE KEY UPDATE total_amount = VALUES(total_amount), due_amount = VALUES(due_amount)`,
                            [`FEE-${sid}`, schoolId, sid, feeAmount, feeAmount, feeAmount]
                        );
                        migratedCounts.fees++;
                    } catch(e) {}
                }
            }
        }

        // --------------------------------------------------------------------
        // 5. MIGRATE TEACHERS & STAFF
        // --------------------------------------------------------------------
        const staffKeys = [
            'al_awal_staff', 'SCH-NP69LG_staff', 'ZAK-001_staff', 'al_awal_SCH-NP69LG_staff',
            'al_awal_school_1_staff', 'dugsi_teachers', 'teachers_data', 'sys_master_staff', 'edu_staff'
        ];

        for (const k of staffKeys) {
            const list = parseJSON(getRawData(k), []);
            if (!Array.isArray(list)) continue;
            for (const t of list) {
                const tName = (t.full_name || t.name || t.fullName || '').trim();
                if (!tName) continue;
                const tid = String(t.id || t.teacher_id || `TR-${Date.now()}-${Math.floor(100 + Math.random()*900)}`);
                const schoolId = String(t.school_id || t.schoolId || 'school_1');

                await query(
                    `INSERT INTO teachers (id, school_id, teacher_code, full_name, gender, phone, email, qualification, specialization, salary, status)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), phone = VALUES(phone)`,
                    [tid, schoolId, t.teacher_code || t.code || tid, tName, t.gender || t.sex || 'Male', t.phone || t.contact || null, t.email || null, t.qualification || null, t.specialization || t.subject || null, Number(t.salary || 0), t.status || 'Active']
                );
                migratedCounts.teachers++;
            }
        }

        // --------------------------------------------------------------------
        // 6. MIGRATE CLASSES & SUBJECTS
        // --------------------------------------------------------------------
        const classKeys = ['SCH-NP69LG_classes', 'ZAK-001_classes'];
        for (const k of classKeys) {
            const list = parseJSON(getRawData(k), []);
            if (!Array.isArray(list)) continue;
            for (const c of list) {
                const cName = c.name || c.className || c.class_name;
                if (!cName) continue;
                const cid = String(c.id || 'CLS-' + cName.replace(/\s+/g, '_'));
                const schoolId = String(c.school_id || 'school_1');
                await query(
                    `INSERT INTO classes (id, school_id, name, section, numeric_level)
                     VALUES (?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE name = VALUES(name)`,
                    [cid, schoolId, cName, c.section || 'A', Number(c.numeric_level || 1)]
                );
                migratedCounts.classes++;
            }
        }

        const subjectKeys = ['SCH-NP69LG_subjects', 'ZAK-001_subjects', 'al_awal_subjects', 'dugsi_subjects'];
        for (const k of subjectKeys) {
            const list = parseJSON(getRawData(k), []);
            if (!Array.isArray(list)) continue;
            for (const sub of list) {
                const subName = sub.name || sub.subjectName || sub.title;
                if (!subName) continue;
                const subid = String(sub.id || 'SUB-' + subName.replace(/\s+/g, '_'));
                const schoolId = String(sub.school_id || 'school_1');
                await query(
                    `INSERT INTO subjects (id, school_id, name, code, pass_marks, max_marks)
                     VALUES (?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE name = VALUES(name)`,
                    [subid, schoolId, subName, sub.code || null, Number(sub.pass_marks || 40), Number(sub.max_marks || 100)]
                );
                migratedCounts.subjects++;
            }
        }

        // --------------------------------------------------------------------
        // 7. MIGRATE ATTENDANCE
        // --------------------------------------------------------------------
        const attKeys = ['al_awal_attendance', 'SCH-NP69LG_attendance', 'zaakir_attendance', 'dugsi_attendance', 'al_awal_school_1_attendance'];
        for (const k of attKeys) {
            const list = parseJSON(getRawData(k), []);
            if (!Array.isArray(list)) continue;
            for (const att of list) {
                const studentId = String(att.student_id || att.studentId || att.sId || '');
                if (!studentId) continue;
                const attId = String(att.id || `ATT-${Date.now()}-${Math.floor(Math.random()*10000)}`);
                const attDate = sanitizeDate(att.date) || new Date().toISOString().split('T')[0];
                const status = ['Present', 'Absent', 'Late', 'Excused'].includes(att.status) ? att.status : 'Present';
                const schoolId = String(att.school_id || 'school_1');

                await query(
                    `INSERT INTO attendance (id, school_id, student_id, class_id, date, status, remarks)
                     VALUES (?, ?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE status = VALUES(status)`,
                    [attId, schoolId, studentId, att.class_id || att.class || null, attDate, status, att.remarks || null]
                );
                migratedCounts.attendance++;
            }
        }

        // --------------------------------------------------------------------
        // 8. MIGRATE EXAMS & MARKS
        // --------------------------------------------------------------------
        const examKeys = ['al_awal_examResults', 'SCH-NP69LG_examResults', 'zaakir_exams', 'dugsi_marks', 'teacher_grades'];
        // Ensure default exam exists
        const defaultExamId = 'EXAM-2026-FINAL';
        await query(
            `INSERT INTO exams (id, school_id, name, term, status)
             VALUES (?, 'school_1', 'Final Exam 2026', 'Term 1', 'Completed')
             ON DUPLICATE KEY UPDATE name = VALUES(name)`,
            [defaultExamId]
        );

        for (const k of examKeys) {
            const list = parseJSON(getRawData(k), []);
            if (!Array.isArray(list)) continue;
            for (const m of list) {
                const studentId = String(m.student_id || m.studentId || m.sId || '');
                if (!studentId) continue;
                const markId = String(m.id || `MARK-${Date.now()}-${Math.floor(Math.random()*10000)}`);
                const subName = m.subject_name || m.subject || 'General';
                const obtained = Number(m.marks_obtained || m.score || m.marks || m.final || 0);
                const maxMarks = Number(m.max_marks || m.total || 100);
                let grade = m.grade || 'C';
                if (obtained >= 90) grade = 'A+';
                else if (obtained >= 80) grade = 'A';
                else if (obtained >= 70) grade = 'B';
                else if (obtained >= 60) grade = 'C';
                else if (obtained >= 50) grade = 'D';
                else grade = 'F';

                const schoolId = String(m.school_id || 'school_1');

                await query(
                    `INSERT INTO marks (id, school_id, exam_id, student_id, subject_name, marks_obtained, max_marks, grade, remarks)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE marks_obtained = VALUES(marks_obtained), grade = VALUES(grade)`,
                    [markId, schoolId, defaultExamId, studentId, subName, obtained, maxMarks, grade, m.remarks || null]
                );
                migratedCounts.marks++;
            }
        }

        // --------------------------------------------------------------------
        // 9. MIGRATE LIBRARY BOOKS
        // --------------------------------------------------------------------
        const bookKeys = ['al_awal_books', 'SCH-NP69LG_books'];
        for (const k of bookKeys) {
            const list = parseJSON(getRawData(k), []);
            if (!Array.isArray(list)) continue;
            for (const b of list) {
                const bTitle = b.title || b.name;
                if (!bTitle) continue;
                const bid = String(b.id || `BK-${Date.now()}-${Math.floor(Math.random()*1000)}`);
                const qty = Number(b.quantity || b.qty || 1);
                const schoolId = String(b.school_id || 'school_1');

                await query(
                    `INSERT INTO library_books (id, school_id, title, author, isbn, category, quantity, available_quantity)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE title = VALUES(title), quantity = VALUES(quantity)`,
                    [bid, schoolId, bTitle, b.author || null, b.isbn || null, b.category || null, qty, Number(b.available_quantity || qty)]
                );
                migratedCounts.library++;
            }
        }

        // Mark initial migration complete so deleted records are never resurrected on restart
        try {
            await query(
                'INSERT INTO system_kv_store (store_key, store_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE store_value = VALUES(store_value)',
                ['sys_initial_migration_v1_done', 'true']
            );
        } catch(e) {}

        // Re-enable foreign key checks
        await query('SET FOREIGN_KEY_CHECKS = 1');

        console.log('✅ Data Migration completed successfully!');
        console.log('📊 Migration Summary:', JSON.stringify(migratedCounts, null, 2));
        return { success: true, counts: migratedCounts };

    } catch (err) {
        console.error('❌ Data Migration Error:', err);
        try { await query('SET FOREIGN_KEY_CHECKS = 1'); } catch(e){}
        return { success: false, error: err.message };
    }
}

module.exports = { runDataMigration };

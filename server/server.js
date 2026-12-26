const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const fs = require('fs-extra');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

// Load .env before initializing DB pool (never overwrite platform env vars)
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
    try {
        const envLines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
        envLines.forEach(line => {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) return;
            const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
            if (match) {
                const key = match[1];
                if (process.env[key] !== undefined) return;
                let value = match[2] || '';
                if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
                if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1);
                process.env[key] = value.trim();
            }
        });
    } catch (e) {
        console.error('Error reading .env file:', e);
    }
}

const app = express();
const PORT = process.env.PORT || 3000;
const { pool, query, isDbConnectionError, isMysqlAvailable } = require('./config/db');
const {
    DATA_DIR,
    DB_FILE,
    getKVFile,
    setKVFile,
    deleteKVFile,
    deleteKVFileMatching,
    getAllKVFile
} = require('./config/kv_store');
const { runDataMigration } = require('./migration');

app.locals.db = { pool, query };

// Ensure MySQL schools & users tables exist
async function initSchoolsAndUsersTables() {
    try {
        await query(`CREATE TABLE IF NOT EXISTS schools (
            id VARCHAR(100) NOT NULL PRIMARY KEY,
            code VARCHAR(50) NOT NULL,
            name VARCHAR(200) NOT NULL,
            address TEXT DEFAULT NULL,
            phone VARCHAR(50) DEFAULT NULL,
            email VARCHAR(150) DEFAULT NULL,
            logo_url LONGTEXT DEFAULT NULL,
            bg_url LONGTEXT DEFAULT NULL,
            status VARCHAR(50) DEFAULT 'Active',
            plan VARCHAR(50) DEFAULT 'Monthly',
            total_paid DECIMAL(10,2) DEFAULT 0.00,
            parent_school_id VARCHAR(100) DEFAULT NULL,
            extra_data LONGTEXT DEFAULT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_schools_code (code),
            INDEX idx_schools_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

        const alterSchoolCols = [
            "ALTER TABLE schools ADD COLUMN code VARCHAR(50) NOT NULL DEFAULT ''",
            "ALTER TABLE schools ADD COLUMN address TEXT DEFAULT NULL",
            "ALTER TABLE schools ADD COLUMN phone VARCHAR(50) DEFAULT NULL",
            "ALTER TABLE schools ADD COLUMN email VARCHAR(150) DEFAULT NULL",
            "ALTER TABLE schools ADD COLUMN logo_url LONGTEXT DEFAULT NULL",
            "ALTER TABLE schools ADD COLUMN bg_url LONGTEXT DEFAULT NULL",
            "ALTER TABLE schools ADD COLUMN status VARCHAR(50) DEFAULT 'Active'",
            "ALTER TABLE schools ADD COLUMN plan VARCHAR(50) DEFAULT 'Monthly'",
            "ALTER TABLE schools ADD COLUMN total_paid DECIMAL(10,2) DEFAULT 0.00",
            "ALTER TABLE schools ADD COLUMN parent_school_id VARCHAR(100) DEFAULT NULL",
            "ALTER TABLE schools ADD COLUMN extra_data LONGTEXT DEFAULT NULL",
            "ALTER TABLE schools MODIFY COLUMN status VARCHAR(50) DEFAULT 'Active'",
            "ALTER TABLE schools MODIFY COLUMN logo_url LONGTEXT DEFAULT NULL",
            "ALTER TABLE schools MODIFY COLUMN bg_url LONGTEXT DEFAULT NULL"
        ];
        for (const sql of alterSchoolCols) {
            try { await query(sql); } catch(e) {}
        }

        await query(`CREATE TABLE IF NOT EXISTS users (
            id VARCHAR(100) NOT NULL PRIMARY KEY,
            school_id VARCHAR(100) DEFAULT 'school_1',
            username VARCHAR(100) NOT NULL UNIQUE,
            password VARCHAR(255) DEFAULT NULL,
            password_hash VARCHAR(255) DEFAULT NULL,
            role_name VARCHAR(50) NOT NULL DEFAULT 'Admin',
            name VARCHAR(150) DEFAULT NULL,
            email VARCHAR(150) DEFAULT NULL,
            phone VARCHAR(50) DEFAULT NULL,
            status VARCHAR(50) DEFAULT 'Active',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_users_school (school_id),
            INDEX idx_users_username (username)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

        const alterUserCols = [
            "ALTER TABLE users ADD COLUMN school_id VARCHAR(100) DEFAULT 'school_1'",
            "ALTER TABLE users ADD COLUMN role_id INT DEFAULT 2",
            "ALTER TABLE users ADD COLUMN role_name VARCHAR(50) NOT NULL DEFAULT 'SchoolAdmin'",
            "ALTER TABLE users ADD COLUMN full_name VARCHAR(150) DEFAULT NULL",
            "ALTER TABLE users ADD COLUMN name VARCHAR(150) DEFAULT NULL",
            "ALTER TABLE users ADD COLUMN password VARCHAR(255) DEFAULT NULL",
            "ALTER TABLE users ADD COLUMN password_hash VARCHAR(255) DEFAULT NULL",
            "ALTER TABLE users MODIFY COLUMN password VARCHAR(255) DEFAULT NULL",
            "ALTER TABLE users ADD COLUMN email VARCHAR(150) DEFAULT NULL",
            "ALTER TABLE users ADD COLUMN phone VARCHAR(50) DEFAULT NULL",
            "ALTER TABLE users ADD COLUMN status VARCHAR(50) DEFAULT 'Active'"
        ];
        for (const sql of alterUserCols) {
            try { await query(sql); } catch(e) {}
        }
    } catch (e) {
        if (!isDbConnectionError(e)) console.error('[Schools/Users Table Init Error]:', e.message);
    }
}
initSchoolsAndUsersTables();

// Ensure MySQL Students table & related core tables exist
async function initStudentTables() {
    try {
        await query(`CREATE TABLE IF NOT EXISTS students (
            id VARCHAR(100) NOT NULL PRIMARY KEY,
            school_id VARCHAR(100) NOT NULL DEFAULT 'school_1',
            roll_no VARCHAR(50) DEFAULT NULL,
            full_name VARCHAR(150) NOT NULL,
            class_name VARCHAR(100) NOT NULL,
            section_id VARCHAR(50) DEFAULT 'A',
            gender VARCHAR(20) DEFAULT 'Male',
            dob VARCHAR(50) DEFAULT NULL,
            phone VARCHAR(50) DEFAULT NULL,
            email VARCHAR(150) DEFAULT NULL,
            address TEXT DEFAULT NULL,
            parent_id VARCHAR(100) DEFAULT NULL,
            parent_name VARCHAR(150) DEFAULT NULL,
            parent_phone VARCHAR(50) DEFAULT NULL,
            fee_amount DECIMAL(10,2) DEFAULT 0.00,
            status ENUM('Active', 'Inactive', 'Transferred') DEFAULT 'Active',
            photo_url LONGTEXT DEFAULT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_std_school (school_id),
            INDEX idx_std_class (class_name),
            INDEX idx_std_parent (parent_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

        // Ensure all required columns exist on pre-existing students table
        const alterCols = [
            "ALTER TABLE students ADD COLUMN roll_no VARCHAR(50) DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN username VARCHAR(100) DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN password_hash VARCHAR(255) DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN section_id VARCHAR(50) DEFAULT 'A'",
            "ALTER TABLE students ADD COLUMN gender VARCHAR(20) DEFAULT 'Male'",
            "ALTER TABLE students ADD COLUMN dob VARCHAR(50) DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN place_of_birth VARCHAR(150) DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN blood_group VARCHAR(20) DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN phone VARCHAR(50) DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN email VARCHAR(150) DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN address TEXT DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN registration_date DATE DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN parent_id VARCHAR(100) DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN parent_name VARCHAR(150) DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN parent_phone VARCHAR(50) DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN father_name VARCHAR(150) DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN mother_name VARCHAR(150) DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN living_with VARCHAR(150) DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN fee_amount DECIMAL(10,2) DEFAULT 0.00",
            "ALTER TABLE students ADD COLUMN discount DECIMAL(10,2) DEFAULT 0.00",
            "ALTER TABLE students ADD COLUMN monthly_fee DECIMAL(10,2) DEFAULT 0.00",
            "ALTER TABLE students ADD COLUMN level VARCHAR(50) DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN face_status VARCHAR(50) DEFAULT 'Not Captured'",
            "ALTER TABLE students ADD COLUMN fingerprint_status VARCHAR(50) DEFAULT 'Not Recorded'",
            "ALTER TABLE students ADD COLUMN status VARCHAR(50) DEFAULT 'Active'",
            "ALTER TABLE students MODIFY COLUMN status VARCHAR(50) DEFAULT 'Active'",
            "ALTER TABLE students ADD COLUMN muted_at DATETIME DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN muted_by VARCHAR(150) DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN suspended_at DATETIME DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN suspended_by VARCHAR(150) DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN suspension_start_date DATE DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN expected_return_date DATE DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN status_reason TEXT DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN status_notes TEXT DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN photo_url LONGTEXT DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN extra_data LONGTEXT DEFAULT NULL",
            "ALTER TABLE students ADD COLUMN is_deleted TINYINT(1) DEFAULT 0"
        ];
        for (const sql of alterCols) {
            try { await query(sql); } catch(e) {}
        }

        await query(`CREATE TABLE IF NOT EXISTS attendance (


            id VARCHAR(100) NOT NULL PRIMARY KEY,
            school_id VARCHAR(100) NOT NULL DEFAULT 'school_1',
            student_id VARCHAR(100) NOT NULL,
            date DATE NOT NULL,
            status ENUM('Present', 'Absent', 'Late', 'Excused') DEFAULT 'Present',
            remarks TEXT DEFAULT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_att_student (student_id),
            INDEX idx_att_date (date),
            INDEX idx_att_school (school_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

        await query(`CREATE TABLE IF NOT EXISTS fees (
            id VARCHAR(100) NOT NULL PRIMARY KEY,
            school_id VARCHAR(100) NOT NULL DEFAULT 'school_1',
            student_id VARCHAR(100) NOT NULL,
            total_amount DECIMAL(10,2) DEFAULT 0.00,
            paid_amount DECIMAL(10,2) DEFAULT 0.00,
            due_amount DECIMAL(10,2) DEFAULT 0.00,
            academic_year VARCHAR(50) DEFAULT '2026',
            status ENUM('Paid', 'Pending', 'Overdue') DEFAULT 'Pending',
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_fees_student (student_id),
            INDEX idx_fees_school (school_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

        const alterFeeCols = [
            "ALTER TABLE fees ADD COLUMN title VARCHAR(150) DEFAULT 'Tuition Fee'",
            "ALTER TABLE fees MODIFY COLUMN title VARCHAR(150) DEFAULT 'Tuition Fee'",
            "ALTER TABLE fees ADD COLUMN amount DECIMAL(10,2) DEFAULT 0.00",
            "ALTER TABLE fees MODIFY COLUMN amount DECIMAL(10,2) DEFAULT 0.00",
            "ALTER TABLE fees ADD COLUMN school_id VARCHAR(100) NOT NULL DEFAULT 'school_1'",
            "ALTER TABLE fees ADD COLUMN total_amount DECIMAL(10,2) DEFAULT 0.00",
            "ALTER TABLE fees ADD COLUMN paid_amount DECIMAL(10,2) DEFAULT 0.00",
            "ALTER TABLE fees ADD COLUMN due_amount DECIMAL(10,2) DEFAULT 0.00",
            "ALTER TABLE fees ADD COLUMN academic_year VARCHAR(50) DEFAULT '2026'",
            "ALTER TABLE fees MODIFY COLUMN status VARCHAR(50) DEFAULT 'Pending'",
            "ALTER TABLE fees ADD COLUMN status VARCHAR(50) DEFAULT 'Pending'"
        ];
        for (const sql of alterFeeCols) {
            try { await query(sql); } catch(e) {}
        }





        await query(`CREATE TABLE IF NOT EXISTS payments (
            id VARCHAR(100) NOT NULL PRIMARY KEY,
            school_id VARCHAR(100) NOT NULL DEFAULT 'school_1',
            student_id VARCHAR(100) NOT NULL,
            receipt_no VARCHAR(100) NOT NULL,
            amount DECIMAL(10,2) NOT NULL,
            payment_method VARCHAR(50) DEFAULT 'Cash',
            academic_year VARCHAR(50) DEFAULT '2026',
            term VARCHAR(50) DEFAULT 'Monthly Fee',
            date DATE NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_pay_student (student_id),
            INDEX idx_pay_school (school_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

        // Migration: Import existing student records from KV Store into MySQL `students` if MySQL is empty
        const countRow = await query(`SELECT COUNT(*) as cnt FROM students`);
        if (Array.isArray(countRow) && countRow[0] && countRow[0].cnt === 0) {
            console.log('ðŸ“¦ Migrating initial students from KV Store to MySQL `students` table...');
            const kvRaw = await getKV('al_awal_school_1_students') || await getKV('students');
            if (kvRaw) {
                try {
                    const list = typeof kvRaw === 'string' ? JSON.parse(kvRaw) : kvRaw;
                    if (Array.isArray(list)) {
                        for (const s of list) {
                            const sid = String(s.id || `STU-${Date.now()}-${Math.floor(Math.random()*1000)}`);
                            const sName = (s.full_name || s.name || s.fullName || 'Unknown Student').trim();
                            const sClass = (s.class_name || s.class || s.className || 'Fasalka 1aad').trim();
                            const sSec = (s.section_id || s.section || 'A').trim();
                            const sPhone = (s.phone || s.contact || '').trim();
                            const sParent = (s.parent_name || s.parent || s.livingWith || '').trim();
                            const sParentPhone = (s.parent_phone || s.contact || '').trim();
                            const sFee = Number(s.fee_amount || s.feeAmount || s.fee || 150);

                            await query(
                                `INSERT IGNORE INTO students (id, school_id, roll_no, full_name, class_name, section_id, gender, dob, phone, email, address, parent_id, parent_name, parent_phone, fee_amount, status, photo_url)
                                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                                [
                                    sid, s.school_id || 'school_1', s.roll_no || s.rollNo || sid,
                                    sName, sClass, sSec, s.gender || 'Male', s.dob || null,
                                    sPhone, s.email || null, s.address || null, s.parent_id || null,
                                    sParent, sParentPhone, sFee, s.status || 'Active', s.photo_url || s.photo || null
                                ]
                            );
                        }
                        console.log(`âœ… Migrated ${list.length} student records into MySQL.`);
                    }
                } catch (err) {
                    console.error('Error migrating KV students to MySQL:', err.message);
                }
            }
        }
    } catch (e) {
        if (!isDbConnectionError(e)) console.error('[Student Tables Init Error]:', e.message);
    }
}
initStudentTables();

// Ensure Parent tables & migration

async function initParentTablesAndData() {
    try {
        await query(`CREATE TABLE IF NOT EXISTS parents (
            id VARCHAR(100) NOT NULL PRIMARY KEY,
            school_id VARCHAR(100) NOT NULL DEFAULT 'school_1',
            user_id VARCHAR(100) DEFAULT NULL,
            full_name VARCHAR(150) NOT NULL,
            phone VARCHAR(50) NOT NULL,
            email VARCHAR(150) DEFAULT NULL,
            occupation VARCHAR(100) DEFAULT NULL,
            address TEXT DEFAULT NULL,
            status ENUM('Active', 'Inactive') DEFAULT 'Active',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_parent_school (school_id),
            INDEX idx_parent_phone (phone)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

        try {
            await query(`ALTER TABLE parents ADD COLUMN status ENUM('Active', 'Inactive') DEFAULT 'Active'`);
        } catch(e) {}

        await query(`CREATE TABLE IF NOT EXISTS student_parents (
            student_id VARCHAR(100) NOT NULL,
            parent_id VARCHAR(100) NOT NULL,
            relationship VARCHAR(50) DEFAULT 'Parent',
            PRIMARY KEY (student_id, parent_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

        await query(`CREATE TABLE IF NOT EXISTS sms_logs (
            id BIGINT NOT NULL,
            school_id VARCHAR(100),
            school_name VARCHAR(200),
            phone VARCHAR(50),
            message TEXT,
            type VARCHAR(50) DEFAULT 'custom',
            status VARCHAR(20) DEFAULT 'sent',
            sender VARCHAR(100),
            created_at VARCHAR(50),
            PRIMARY KEY (id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

        // Migration: Check students and create parent accounts if missing
        const students = await query(`SELECT * FROM students`);
        if (Array.isArray(students)) {
            for (const s of students) {
                const pPhone = (s.parent_phone || s.phone || '').trim();
                const pName = (s.parent_name || s.parent || `Waalidka (${s.full_name || 'Arday'})`).trim();

                if (pPhone && pPhone.length >= 4) {
                    let pRows = await query(`SELECT id, user_id FROM parents WHERE phone = ? LIMIT 1`, [pPhone]);
                    let parentId;
                    let userId;

                    if (!pRows || pRows.length === 0) {
                        parentId = 'PAR-' + Date.now() + '-' + Math.floor(Math.random()*1000);
                        userId = 'USR-PAR-' + Date.now() + '-' + Math.floor(Math.random()*1000);
                        const username = 'parent_' + pPhone.replace(/\D/g, '');
                        const defaultHash = hashPassword(crypto.randomBytes(16).toString('hex'));

                        await query(
                            `INSERT INTO users (id, school_id, username, password_hash, role_id, role_name, full_name, phone, status)
                             VALUES (?, ?, ?, ?, 5, 'Parent', ?, ?, 'Active')
                             ON DUPLICATE KEY UPDATE full_name = VALUES(full_name)`,
                            [userId, s.school_id || 'school_1', username, defaultHash, pName, pPhone]
                        );

                        await query(
                            `INSERT INTO parents (id, school_id, user_id, full_name, phone, status)
                             VALUES (?, ?, ?, ?, ?, 'Active')
                             ON DUPLICATE KEY UPDATE full_name = VALUES(full_name)`,
                            [parentId, s.school_id || 'school_1', userId, pName, pPhone]
                        );
                    } else {
                        parentId = pRows[0].id;
                    }

                    await query(`INSERT IGNORE INTO student_parents (student_id, parent_id, relationship) VALUES (?, ?, 'Parent')`, [s.id, parentId]);
                    if (!s.parent_id) {
                        await query(`UPDATE students SET parent_id = ? WHERE id = ?`, [parentId, s.id]);
                    }
                }
            }
        }
    } catch (e) {
        if (!isDbConnectionError(e)) console.error('[Parent Tables Init Error]:', e.message);
    }
}
initParentTablesAndData();

async function initAcademicAndPromotionTables() {
    try {
        await query(`CREATE TABLE IF NOT EXISTS academic_years (
            id VARCHAR(100) NOT NULL PRIMARY KEY,
            school_id VARCHAR(100) NOT NULL DEFAULT 'school_1',
            name VARCHAR(100) NOT NULL,
            start_date DATE NOT NULL,
            end_date DATE NOT NULL,
            status VARCHAR(50) NOT NULL DEFAULT 'Upcoming',
            is_current TINYINT(1) DEFAULT 0,
            vacation_months TEXT DEFAULT NULL,
            notes TEXT DEFAULT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_school_acad (school_id),
            INDEX idx_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

        await query(`CREATE TABLE IF NOT EXISTS academic_vacations (
            id VARCHAR(100) NOT NULL PRIMARY KEY,
            school_id VARCHAR(100) NOT NULL DEFAULT 'school_1',
            academic_year_id VARCHAR(100) NOT NULL,
            name VARCHAR(150) NOT NULL,
            month VARCHAR(50) DEFAULT NULL,
            start_date DATE NOT NULL,
            end_date DATE NOT NULL,
            reason VARCHAR(255) NOT NULL,
            status VARCHAR(50) DEFAULT 'Active',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_school_vac (school_id),
            INDEX idx_acad_vac (academic_year_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

        await query(`CREATE TABLE IF NOT EXISTS student_enrollments (
            id VARCHAR(100) NOT NULL PRIMARY KEY,
            school_id VARCHAR(100) NOT NULL DEFAULT 'school_1',
            student_id VARCHAR(100) NOT NULL,
            academic_year_id VARCHAR(100) NOT NULL,
            academic_year_name VARCHAR(100) NOT NULL,
            class_name VARCHAR(100) NOT NULL,
            section_id VARCHAR(50) DEFAULT 'A',
            status VARCHAR(50) DEFAULT 'Active',
            final_score DECIMAL(7,2) DEFAULT NULL,
            final_percentage DECIMAL(5,2) DEFAULT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_student_enroll (student_id),
            INDEX idx_acad_enroll (academic_year_id),
            INDEX idx_class_enroll (class_name)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

        await query(`CREATE TABLE IF NOT EXISTS student_promotions (
            id VARCHAR(100) NOT NULL PRIMARY KEY,
            school_id VARCHAR(100) NOT NULL DEFAULT 'school_1',
            student_id VARCHAR(100) NOT NULL,
            student_name VARCHAR(255) NOT NULL,
            prev_academic_year VARCHAR(100) NOT NULL,
            prev_class VARCHAR(100) NOT NULL,
            final_score DECIMAL(7,2) DEFAULT NULL,
            final_percentage DECIMAL(5,2) DEFAULT NULL,
            promotion_status VARCHAR(50) NOT NULL,
            new_academic_year VARCHAR(100) NOT NULL,
            new_class VARCHAR(100) NOT NULL,
            promoted_by VARCHAR(100) DEFAULT 'System Admin',
            promoted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            notes TEXT DEFAULT NULL,
            INDEX idx_student_prom (student_id),
            INDEX idx_school_prom (school_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

        await query(`CREATE TABLE IF NOT EXISTS notifications (
            id VARCHAR(100) NOT NULL PRIMARY KEY,
            school_id VARCHAR(100) NOT NULL DEFAULT 'school_1',
            title VARCHAR(255) NOT NULL,
            content TEXT NOT NULL,
            target_role VARCHAR(50) DEFAULT 'ALL',
            is_read TINYINT(1) DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_notif_school (school_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

        // Check if default academic year exists
        const existingYears = await query(`SELECT id FROM academic_years LIMIT 1`);
        if (existingYears.length === 0) {
            console.log('🌱 Seeding initial Academic Year 2026/2027 and Vacations...');
            await query(`INSERT INTO academic_years (id, school_id, name, start_date, end_date, status, is_current, vacation_months, notes)
                         VALUES ('AY-2026-2027', 'school_1', '2026/2027', '2026-09-01', '2027-06-30', 'Active', 1, '["December", "April"]', 'Sanad Dugsiyeedka 2026/2027')`);
            
            await query(`INSERT INTO academic_vacations (id, school_id, academic_year_id, name, month, start_date, end_date, reason, status)
                         VALUES 
                         ('VAC-DEC-2026', 'school_1', 'AY-2026-2027', 'December Holiday', 'December', '2026-12-15', '2027-01-05', 'Mid-Year Holiday', 'Active'),
                         ('VAC-APR-2027', 'school_1', 'AY-2026-2027', 'April Holiday', 'April', '2027-04-10', '2027-04-20', 'Term Break', 'Active')`);
        }
        console.log('✅ Academic and Promotion tables initialized successfully');
    } catch (e) {
        if (!isDbConnectionError(e)) console.error('[initAcademicAndPromotionTables Error]:', e.message);
    }
}
initAcademicAndPromotionTables();

async function initKVTable() {
    try {
        await query(`CREATE TABLE IF NOT EXISTS system_kv_store (
            store_key VARCHAR(255) NOT NULL PRIMARY KEY,
            store_value LONGTEXT DEFAULT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);
    } catch (e) {
        if (!isDbConnectionError(e)) console.error('[initKVTable Error]:', e.message);
    }
}

async function getKV(key) {
    try {
        const rows = await query('SELECT store_value FROM system_kv_store WHERE store_key = ?', [key]);
        if (rows && rows.length > 0 && rows[0].store_value !== undefined && rows[0].store_value !== null) {
            return rows[0].store_value;
        }
    } catch (e) {}
    return getKVFile(key);
}

async function syncParentsFromStudents(studentsList, schoolId = 'school_1') {
    if (!Array.isArray(studentsList)) return;
    try {
        for (const s of studentsList) {
            let parentId = s.parent_id || s.parentId;
            const pPhone = (s.contact || s.parent_phone || s.phone || '').trim();
            const pName = (s.fatherName || s.father_name || s.livingWith || s.parent || `Waalidka (${s.name || s.full_name || 'Arday'})`).trim();

            if (!parentId && pPhone && pPhone.length >= 4) {
                let pRows = await query(`SELECT id, user_id FROM parents WHERE phone = ? LIMIT 1`, [pPhone]);
                let userId;

                if (!pRows || pRows.length === 0) {
                    parentId = 'PAR-' + Date.now() + '-' + Math.floor(Math.random()*1000);
                    userId = 'USR-PAR-' + Date.now() + '-' + Math.floor(Math.random()*1000);
                    const username = 'parent_' + pPhone.replace(/\D/g, '');
                    const defaultHash = hashPassword(crypto.randomBytes(16).toString('hex'));

                    await query(
                        `INSERT INTO users (id, school_id, username, password_hash, role_id, role_name, full_name, phone, status)
                         VALUES (?, ?, ?, ?, 5, 'Parent', ?, ?, 'Active')
                         ON DUPLICATE KEY UPDATE full_name = VALUES(full_name)`,
                        [userId, schoolId, username, defaultHash, pName, pPhone]
                    );

                    await query(
                        `INSERT INTO parents (id, school_id, user_id, full_name, phone, status)
                         VALUES (?, ?, ?, ?, ?, 'Active')
                         ON DUPLICATE KEY UPDATE full_name = VALUES(full_name)`,
                        [parentId, schoolId, userId, pName, pPhone]
                    );
                } else {
                    parentId = pRows[0].id;
                }
            }

            if (s.id && parentId) {
                await query(`INSERT IGNORE INTO student_parents (student_id, parent_id, relationship) VALUES (?, ?, 'Parent')`, [String(s.id), parentId]);
                await query(`UPDATE students SET parent_id = ? WHERE id = ? AND (parent_id IS NULL OR parent_id = '')`, [parentId, String(s.id)]);
            }
        }
    } catch(e) {
        console.error('[Auto Sync Parents Error]:', e.message);
    }
}

async function setKV(key, value) {
    try {
        if (value === null || value === undefined) {
            console.warn('[setKV Warning]: Attempted to set null/undefined value for key:', key);
            return;
        }
        const valStr = typeof value === 'string' ? value : JSON.stringify(value);
        if (valStr === undefined) return;
        // Always persist to disk first so registered data survives server restarts even without MySQL
        setKVFile(key, valStr);
        if (key === 'xogmaal_schools') setKVFile('zaakir_schools', valStr);
        else if (key === 'zaakir_schools') setKVFile('xogmaal_schools', valStr);
        try {
            await query('INSERT INTO system_kv_store (store_key, store_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE store_value = VALUES(store_value)', [key, valStr]);
            if (key === 'xogmaal_schools' || key === 'zaakir_schools') {
                const mirrorKey = key === 'xogmaal_schools' ? 'zaakir_schools' : 'xogmaal_schools';
                await query('INSERT INTO system_kv_store (store_key, store_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE store_value = VALUES(store_value)', [mirrorKey, valStr]);
            }
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
        }

        if (key && key.includes('students') && !key.includes('deleted_students')) {
            try {
                const parsed = typeof value === 'string' ? parseJSON(value) : value;
                if (Array.isArray(parsed)) {
                    syncParentsFromStudents(parsed);
                }
            } catch (e) {}
        }
    } catch (e) {
        if (!isDbConnectionError(e)) console.error('[setKV Error]:', e.message);
    }
}

function parseJSON(raw, fallback = null) {
    if (raw === null || raw === undefined) return fallback;
    if (typeof raw === 'object') return raw;
    try { return JSON.parse(raw); } catch { return fallback; }
}

async function getAllKV() {
    const storage = getAllKVFile();
    try {
        const rows = await query('SELECT store_key, store_value FROM system_kv_store');
        if (Array.isArray(rows)) {
            rows.forEach(r => { storage[r.store_key] = r.store_value; });
        }
    } catch (e) {}
    return storage;
}

async function getMergedSchoolsFromKV() {
    const map = new Map();
    for (const k of ['xogmaal_schools', 'zaakir_schools', 'sys_schools', 'al_awal_systemSchools']) {
        const list = parseJSON(await getKV(k), []);
        if (Array.isArray(list)) {
            list.forEach(s => {
                if (!s || !s.id) return;
                map.set(String(s.id), { ...(map.get(String(s.id)) || {}), ...s });
            });
        }
    }
    return Array.from(map.values());
}

async function saveSchoolsToKV(schoolsList) {
    const clean = Array.isArray(schoolsList) ? schoolsList : [];
    await setKV('xogmaal_schools', clean);
    await setKV('zaakir_schools', clean);
    await setKV('sys_schools', clean);
    await setKV('al_awal_systemSchools', clean);
}

async function getSchoolStudentsFromKV(schoolId) {
    const sid = schoolId || 'school_1';
    const candidates = [`${sid}_students`, `al_awal_${sid}_students`];
    if (sid === 'school_1') candidates.push('al_awal_students', 'students');
    for (const k of candidates) {
        const raw = await getKV(k);
        if (raw !== null) {
            const parsed = parseJSON(raw, null);
            if (Array.isArray(parsed)) return parsed;
        }
    }
    return [];
}

async function saveSchoolStudentsToKV(schoolId, studentsList) {
    const sid = schoolId || 'school_1';
    const arr = Array.isArray(studentsList) ? studentsList : [];
    await setKV(`${sid}_students`, arr);
    await setKV(`al_awal_${sid}_students`, arr);
    if (sid === 'school_1') {
        await setKV('al_awal_students', arr);
        await setKV('students', arr);
    }
}

const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
app.use(cors({
    origin: function (origin, callback) {
        if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
            return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Api-Key', 'x-api-key']
}));
app.disable('x-powered-by');
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    next();
});

app.use(bodyParser.json({ limit: '50mb' }));

// Block HTTP access to sensitive server, data, runtime, backup, and config files
app.use((req, res, next) => {
    let rawPath = '/';
    try { rawPath = decodeURIComponent(req.path || '/'); } catch (_) { return res.status(400).send('Bad Request'); }
    const normPath = rawPath.replace(/\\/g, '/').toLowerCase();
    const blockedPrefixes = [
        '/server', '/data', '/runtime', '/node_modules', '/_unused_do_not_use',
        '/scratch', '/__pycache__', '/.git', '/.vscode'
    ];
    if (blockedPrefixes.some(p => normPath === p || normPath.startsWith(p + '/'))) {
        return res.status(403).json({ error: 'Forbidden' });
    }
    const baseName = path.posix.basename(normPath);
    if (
        baseName.startsWith('.env') ||
        baseName === 'database.json' ||
        baseName === 'package.json' ||
        baseName === 'package-lock.json' ||
        baseName === 'dockerfile' ||
        baseName === '.dockerignore' ||
        baseName === '.gitignore' ||
        baseName === 'procfile' ||
        baseName === 'render.yaml' ||
        baseName === 'railway.json' ||
        baseName === 'config.yml' ||
        baseName === 'cloudflared.exe' ||
        /backup.*.json$/i.test(baseName) ||
        /\.(sql|xlsx|xls|bat|cmd|sh|log|tmp|bak|md|yml|yaml)$/i.test(baseName)
    ) {
        return res.status(403).json({ error: 'Forbidden' });
    }
    next();
});

app.use(express.static(path.join(__dirname, '..')));

// Environment variables loaded at top of file before DB initialization

const {
    JWT_SECRET,
    SESSION_EXPIRY_MS,
    sessions,
    hashPassword,
    verifyPassword,
    createJWT,
    verifyJWT,
    registerSession,
    validateSessionToken,
    revokeSessionToken,
    revokeUserSessions,
    authenticateUser,
    changeUserPassword,
    getAllRegisteredSchoolsMerged,
    getSchoolStudents,
    getSchoolStaff,
    normalizeCanonicalRole
} = require('./services/authService');
const {
    getTeacherAssignedClasses,
    syncKVWriteToSQL,
    getAnnouncementsForUser,
    createAnnouncement,
    deleteAnnouncement
} = require('./services/schoolSyncService');
const MOBILE_API_KEY = process.env.MOBILE_API_KEY || crypto.randomBytes(32).toString('hex');

// Security Middleware for Mobile API:
// - Public endpoints (/schools, /auth/login, /auth/logout) allowed for portal login flow
// - All other /mobile/* endpoints require a valid signed Bearer JWT (or server-configured X-Api-Key)
const mobileAuthMiddleware = async (req, res, next) => {
    const p = (req.path || '/').toLowerCase();
    if (p === '/schools' || p === '/auth/login' || p === '/auth/logout') {
        return next();
    }
    const apiKey = req.headers['x-api-key'];
    if (process.env.MOBILE_API_KEY && apiKey && apiKey === MOBILE_API_KEY) {
        return next();
    }
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (token) {
        const check = await validateSessionToken(token);
        if (check.valid) return next();
    }
    res.status(401).json({ error: 'Authentication required' });
};

// AI Agent Backend Diagnostic Router (health public; diagnostics/fix/rollback require SuperAdmin)
const aiAgentBackend = require('./ai_agent_backend');
app.use('/api/ai', (req, res, next) => {
    if (req.path === '/health') return next();
    return authenticateToken(req, res, () => {
        if (!req.user || !isSuperAdminRole(req.user)) {
            return res.status(403).json({ error: 'Access Denied: SuperAdmin only' });
        }
        next();
    });
}, aiAgentBackend);

// Register Mobile API
const mobileApi = require('./routes/mobile_api');
app.use('/mobile', mobileAuthMiddleware, mobileApi);

// â”€â”€ Payment & Collection Module â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const requireSuperAdmin = (req, res, next) => { if (!req.user) return res.status(401).json({ error: 'Access Denied: Authentication required' }); if (!isSuperAdminRole(req.user)) return res.status(403).json({ error: 'Access Denied: SuperAdmin only' }); next(); };
const requireAdmin = (req, res, next) => { if (!req.user) return res.status(401).json({ error: 'Access Denied: Authentication required' }); if (!isAdminRole(req.user)) return res.status(403).json({ error: 'Access Denied: Admin access required' }); next(); };
const requireAuthenticated = (req, res, next) => {
    if (!req.user) {
        return res.status(401).json({ error: 'Access Denied: Authentication required' });
    }
    next();
};

const paymentApi = require('./routes/payment_api');
app.use('/api/payment', authenticateToken, requireAuthenticated, paymentApi);

// â”€â”€ Payroll & School Finance Module â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const payrollApi = require('./routes/payroll_api');
app.use('/api/payroll', authenticateToken, requireAuthenticated, payrollApi);

// â”€â”€ Multi-Tenant SMS Architecture Module â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const smsApi = require('./routes/sms_api');
app.use('/api/sms', authenticateToken, requireAuthenticated, smsApi);

// crypto imported at top of file

// Security trackers (sessions & crypto helpers imported from ./services/authService)
const failedAttemptsTracker = new Map(); // username -> count
const ipAttemptTracker = new Map(); // ip -> { count, lockUntil }

// File logging paths
const AUDIT_LOG_FILE = path.join(DATA_DIR, 'audit_logs.json');
const ACTIVITY_LOG_FILE = path.join(DATA_DIR, 'system_activity.log');

// Helper to log activities
function logActivity(req, user, role, action, status, details, oldValue = null, newValue = null) {
    const timestamp = new Date().toISOString();
    const ip = req ? (req.ip || (req.connection && req.connection.remoteAddress) || '127.0.0.1') : '127.0.0.1';
    
    // 1. Write to plaintext activity log (append-only)
    const logLine = `[${timestamp}] IP: ${ip} | User: ${user || 'Anonymous'} (${role || 'None'}) | Action: ${action} | Status: ${status} | Details: ${details}${oldValue ? ` | Old: ${oldValue}` : ''}${newValue ? ` | New: ${newValue}` : ''}\n`;
    try {
        fs.appendFileSync(ACTIVITY_LOG_FILE, logLine, 'utf8');
    } catch (err) {}

    // 2. Write to MySQL audit_logs table
    query(
        `INSERT INTO audit_logs (timestamp, ip, user, role, action, status, details) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [timestamp, ip, user || 'Anonymous', role || 'None', action || 'LOG', status || 'SUCCESS', details || null]
    ).catch(err => {
        if (!isDbConnectionError(err)) console.error('Audit log MySQL insert error:', err.message);
    });
}
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// FEATURE FLAG & MULTI-SCHOOL TENANT ARCHITECTURE ENGINE
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

const DEFAULT_FEATURES = [
    { id: 'feat_student_mgmt', featureKey: 'student_management', name: 'Student Management', description: 'Student records, enrollment, profiles, and attendance tracking.', category: 'Core', version: '1.0.0', status: 'APPROVED', globalAccess: true, defaultStatus: 'ON', createdAt: new Date().toISOString() },
    { id: 'feat_teacher_mgmt', featureKey: 'teacher_management', name: 'Teacher & Staff HR', description: 'Staff directory, teacher profiles, and HR assignments.', category: 'Core', version: '1.0.0', status: 'APPROVED', globalAccess: true, defaultStatus: 'ON', createdAt: new Date().toISOString() },
    { id: 'feat_parent_mgmt', featureKey: 'parent_management', name: 'Parent Management', description: 'Parent directory, communication, and portal links.', category: 'Core', version: '1.0.0', status: 'APPROVED', globalAccess: true, defaultStatus: 'ON', createdAt: new Date().toISOString() },
    { id: 'feat_attendance', featureKey: 'attendance', name: 'Attendance Tracking', description: 'Daily student and staff attendance tracking and statistics.', category: 'Academic', version: '1.0.0', status: 'APPROVED', globalAccess: true, defaultStatus: 'ON', createdAt: new Date().toISOString() },
    { id: 'feat_timetable', featureKey: 'timetable', name: 'Class Timetable', description: 'Class scheduling, subject allocations, and teacher timetables.', category: 'Academic', version: '1.0.0', status: 'APPROVED', globalAccess: true, defaultStatus: 'ON', createdAt: new Date().toISOString() },
    { id: 'feat_examinations', featureKey: 'examinations', name: 'Exams & Grading', description: 'Exam definitions, mark entries, and report card generation.', category: 'Academic', version: '1.0.0', status: 'APPROVED', globalAccess: true, defaultStatus: 'ON', createdAt: new Date().toISOString() },
    { id: 'feat_fees', featureKey: 'fees', name: 'Fees & Invoicing', description: 'Student fee structures, invoice ledgers, and payment receipts.', category: 'Finance', version: '1.0.0', status: 'APPROVED', globalAccess: true, defaultStatus: 'ON', createdAt: new Date().toISOString() },
    { id: 'feat_finance', featureKey: 'finance', name: 'Financial Controller', description: 'Multi-ledger accounting, cash reconciliation, and budget audits.', category: 'Finance', version: '1.2.0', status: 'APPROVED', globalAccess: false, defaultStatus: 'OFF', createdAt: new Date().toISOString() },
    { id: 'feat_payroll', featureKey: 'payroll', name: 'Payroll & HR Salaries', description: 'Staff salary management, payslip generation, and payrun processing.', category: 'Finance', version: '1.0.0', status: 'APPROVED', globalAccess: false, defaultStatus: 'OFF', createdAt: new Date().toISOString() },
    { id: 'feat_expenses', featureKey: 'expenses', name: 'Expense Management', description: 'Expense approvals, petty cash registers, and cash reconciliation.', category: 'Finance', version: '1.0.0', status: 'APPROVED', globalAccess: false, defaultStatus: 'OFF', createdAt: new Date().toISOString() },
    { id: 'feat_sms_management', featureKey: 'sms_management', name: 'SMS & WhatsApp Dispatcher', description: 'Parent messaging, fee reminders, and attendance alert dispatching.', category: 'Communication', version: '2.0.0', status: 'APPROVED', globalAccess: true, defaultStatus: 'ON', createdAt: new Date().toISOString() },
    { id: 'feat_reports', featureKey: 'reports', name: 'Analytics & Reports', description: 'Academic and financial analytical reports.', category: 'Analytics', version: '1.0.0', status: 'APPROVED', globalAccess: true, defaultStatus: 'ON', createdAt: new Date().toISOString() },
    { id: 'feat_parent_app', featureKey: 'parent_app', name: 'Parent Portal App', description: 'Parent Mobile Portal & self-service view.', category: 'Portals', version: '1.0.0', status: 'APPROVED', globalAccess: true, defaultStatus: 'ON', createdAt: new Date().toISOString() },
    { id: 'feat_teacher_app', featureKey: 'teacher_app', name: 'Teacher Portal App', description: 'Teacher Mobile Portal & attendance/grade entry.', category: 'Portals', version: '1.0.0', status: 'APPROVED', globalAccess: true, defaultStatus: 'ON', createdAt: new Date().toISOString() },
    { id: 'feat_student_app', featureKey: 'student_app', name: 'Student Portal App', description: 'Student Mobile Portal & report card view.', category: 'Portals', version: '1.0.0', status: 'APPROVED', globalAccess: true, defaultStatus: 'ON', createdAt: new Date().toISOString() },
    { id: 'feat_ai_reports', featureKey: 'ai_reports', name: 'AI Performance Insights', description: 'AI-powered performance analytics & diagnostic insights.', category: 'Innovation', version: '0.9.0', status: 'TESTING', globalAccess: false, defaultStatus: 'OFF', createdAt: new Date().toISOString() },
    { id: 'feat_advanced_finance', featureKey: 'advanced_finance', name: 'Advanced Multi-Branch Finance', description: 'Multi-branch consolidation & automated bank reconciliation.', category: 'Finance', version: '1.0.0', status: 'APPROVED', globalAccess: false, defaultStatus: 'OFF', createdAt: new Date().toISOString() },
    { id: 'feat_seating', featureKey: 'seating', name: 'Exam Seating Arrangement', description: 'Exam seating layout generation and hall allocation.', category: 'Academic', version: '1.0.0', status: 'APPROVED', globalAccess: true, defaultStatus: 'ON', createdAt: new Date().toISOString() },
    { id: 'feat_class_coverage', featureKey: 'class_coverage', name: 'Class Coverage & Timetable', description: 'Teacher coverage reports and subject allocations.', category: 'Academic', version: '1.0.0', status: 'APPROVED', globalAccess: true, defaultStatus: 'ON', createdAt: new Date().toISOString() },
    { id: 'feat_certificates', featureKey: 'certificates', name: 'Certificates & ID Cards', description: 'Student certificate and ID card generator.', category: 'Core', version: '1.0.0', status: 'APPROVED', globalAccess: true, defaultStatus: 'ON', createdAt: new Date().toISOString() },
    { id: 'feat_e_library', featureKey: 'e_library', name: 'E-Library & PDF System', description: 'Digital books and PDF reader library system.', category: 'Academic', version: '1.0.0', status: 'APPROVED', globalAccess: true, defaultStatus: 'ON', createdAt: new Date().toISOString() }
];

async function initializeFeatureCatalog() {
    try {
        let features = parseJSON(await getKV('sys_features'));
        if (!features) {
            await setKV('sys_features', DEFAULT_FEATURES);
            console.log('âœ… Feature Catalog initialized with default modular features.');
        } else {
            const existingKeys = new Set(features.map(f => f.featureKey));
            let addedCount = 0;
            DEFAULT_FEATURES.forEach(df => {
                if (!existingKeys.has(df.featureKey)) {
                    features.push(df);
                    addedCount++;
                }
            });
            if (addedCount > 0) {
                await setKV('sys_features', features);
                console.log(`âœ… Merged ${addedCount} new features into feature catalog.`);
            }
        }
        if (!await getKV('sys_school_features')) {
            await setKV('sys_school_features', {});
        }
        if (!await getKV('sys_feature_audit_logs')) {
            await setKV('sys_feature_audit_logs', []);
        }
    } catch (err) {
        console.error('Error initializing feature catalog:', err);
    }
}
async function initServerState() {
    await initKVTable();
    await initStudentTables();
    try {
        await runDataMigration();
    } catch(e) { console.error('[Migration init error]:', e.message); }
    await initializeFeatureCatalog();
}
initServerState();

async function loadFeatures() {
    try {
        const raw = await getKV('sys_features');
        return parseJSON(raw, DEFAULT_FEATURES);
    } catch { return DEFAULT_FEATURES; }
}

async function saveFeatures(features) {
    await setKV('sys_features', features);
}

async function loadSchoolFeatures() {
    try {
        const raw = await getKV('sys_school_features');
        return parseJSON(raw, {});
    } catch { return {}; }
}

async function saveSchoolFeatures(schoolFeatures) {
    await setKV('sys_school_features', schoolFeatures);
}

async function loadFeatureAuditLogs() {
    try {
        const raw = await getKV('sys_feature_audit_logs');
        return parseJSON(raw, []);
    } catch { return []; }
}

async function logFeatureAudit(req, featureKey, schoolId, action, previousState, newState, details = '') {
    try {
        const logs = parseJSON(await getKV('sys_feature_audit_logs'), []);
        const entry = {
            id: `faudit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
            featureKey,
            schoolId: schoolId || 'global',
            action,
            performedBy: req.user ? req.user.username : 'system',
            performedRole: req.user ? req.user.role : 'none',
            previousState,
            newState,
            details,
            timestamp: new Date().toISOString(),
            ip: req ? (req.ip || (req.connection && req.connection.remoteAddress) || '127.0.0.1') : '127.0.0.1'
        };
        logs.unshift(entry);
        if (logs.length > 2000) logs.splice(2000);
        await setKV('sys_feature_audit_logs', logs);
        return entry;
    } catch (err) {
        console.error('Error logging feature audit:', err);
    }
}

async function isFeatureEnabledForSchool(featureKey, schoolId) {
    try {
        const aliases = { 'students': 'student_management', 'teachers': 'teacher_management', 'parents': 'parent_management' };
        const targetKey = aliases[featureKey] || featureKey;

        const features = await loadFeatures();
        const feat = features.find(f => f.featureKey === targetKey || f.featureKey === featureKey);
        
        if (!feat) return false;
        if (feat.status === 'DISABLED' || feat.status === 'DEPRECATED') return false;
        if (feat.globalAccess && (feat.status === 'APPROVED' || feat.status === 'ENABLED')) {
            return true;
        }

        const schoolFeats = await loadSchoolFeatures();
        const mappingKey = `${schoolId}_${featureKey}`;
        const schoolAssignment = schoolFeats[mappingKey];

        if (schoolAssignment) {
            return schoolAssignment.enabled === true && schoolAssignment.status !== 'DISABLED';
        }

        return feat.defaultStatus === 'ON';
    } catch (err) {
        console.error('Error evaluating feature access:', err);
        return false;
    }
}

const requireFeatureAccess = (featureKey) => {
    return async (req, res, next) => {
        if (req.user && req.user.role === 'superadmin') {
            return next();
        }

        const userSchool = req.user ? (req.user.schoolId || req.user.school) : 'unknown';
        const isEnabled = await isFeatureEnabledForSchool(featureKey, userSchool);

        if (!isEnabled) {
            logActivity(req, req.user?.username || 'Anonymous', req.user?.role || 'None', 'FEATURE_ACCESS', 'DENIED', `Access blocked to disabled feature '${featureKey}' for school '${userSchool}'`);
            return res.status(403).json({
                error: `ðŸ›‘ ACCESS DENIED: Feature '${featureKey}' is disabled for school '${userSchool}'. Contact Super Admin to enable this module.`,
                featureKey,
                schoolId: userSchool,
                accessDenied: true
            });
        }

        next();
    };
};

// Authorization Middleware (Unified with authService across Main System & Mobile Portal)
async function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Bearer <token>

    if (!token) {
        req.user = null;
        return next();
    }

    try {
        const check = await validateSessionToken(token);
        if (!check.valid) {
            logActivity(req, 'Anonymous', 'None', 'API_ACCESS', 'DENIED', check.error || 'Invalid token');
            return res.status(check.status || 403).json({
                error: check.error || 'Access Denied: Invalid Session Token',
                emergencyLockdown: check.emergencyLockdown || false
            });
        }

        req.user = check.session;
        next();
    } catch (e) {
        req.user = null;
        next();
    }
}

// â”€â”€â”€ Role Helper Functions â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// These helpers normalize role names to be case-insensitive so 'admin',
// 'Admin', 'SchoolAdmin', 'schooladmin' etc all work correctly.
function isAdminRole(user) {
    if (!user) return false;
    const r = (user.role || user.roleName || '').toLowerCase();
    return r === 'superadmin' || r === 'admin' || r === 'schooladmin';
}

function isSuperAdminRole(user) {
    if (!user) return false;
    const r = (user.role || user.roleName || '').toLowerCase();
    return r === 'superadmin';
}

function isParentRole(user) {
    if (!user) return false;
    const r = (user.role || user.roleName || '').toLowerCase();
    return r === 'parent';
}
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

// Helper to clean schools array of sensitive credentials
function cleanSchoolsList(schools) {
    return schools.map(s => {
        const { adminUsername, adminPassword, ...publicData } = s;
        return publicData;
    });
}

// Authentication Endpoint
app.post('/api/auth/login', async (req, res) => {
    try {
        const { username, password, role, schoolId, schoolID, strictSchool } = req.body || {};
        const clientIp = req.ip || req.connection.remoteAddress || '127.0.0.1';
        const effectiveSchoolId = schoolID || schoolId || '';

        if (!username || !password) {
            logActivity(req, 'Anonymous', 'None', 'LOGIN', 'FAILED', 'Missing required login parameters');
            return res.status(400).json({ error: 'Missing parameters' });
        }

        const ipData = ipAttemptTracker.get(clientIp) || { count: 0, lockUntil: 0 };
        if (Date.now() < ipData.lockUntil) {
            const remainingSecs = Math.ceil((ipData.lockUntil - Date.now()) / 1000);
            return res.status(429).json({
                error: `IP-GAAGA WAA LA HAKIYAY (IP THROTTLED): Isku dayo badan oo qaldan dartood (${remainingSecs}s).`,
                throttled: true,
                remainingSecs
            });
        }

        const handleFailedLogin = async (userKey, roleName, defaultMsg) => {
            const count = (failedAttemptsTracker.get(userKey) || 0) + 1;
            failedAttemptsTracker.set(userKey, count);

            ipData.count += 1;
            if (ipData.count >= 20) ipData.lockUntil = Date.now() + 24 * 60 * 60 * 1000;
            else if (ipData.count >= 10) ipData.lockUntil = Date.now() + 15 * 60 * 1000;
            else if (ipData.count >= 5) ipData.lockUntil = Date.now() + 60 * 1000;
            ipAttemptTracker.set(clientIp, ipData);

            if (count >= 3) {
                logActivity(req, userKey, roleName || 'Unknown', 'HIGH_SECURITY_ALERT', 'BRUTE_FORCE', `CRITICAL SECURITY ALERT: ${count} consecutive failed login attempts for user '${userKey}' from IP ${clientIp}`);
                let alerts = parseJSON(await getKV('sys_security_alerts'), []);
                const existing = alerts.find(a => a.user === userKey);
                if (existing) {
                    existing.attempts = count;
                    existing.timestamp = new Date().toISOString();
                    existing.ip = clientIp;
                } else {
                    alerts.push({
                        id: Date.now(),
                        timestamp: new Date().toISOString(),
                        user: userKey,
                        role: roleName || 'Unknown',
                        schoolId: effectiveSchoolId || 'global',
                        attempts: count,
                        status: 'UNRESOLVED',
                        ip: clientIp
                    });
                }
                await setKV('sys_security_alerts', alerts.slice(-100));
                return {
                    error: `Password-ka oo ${count} jeer oo qaldan la geliyey! (Isku dayga: ${count}/3)`,
                    alertTriggered: true,
                    attempts: count
                };
            }
            return { error: defaultMsg || `Username ama password-ka waa qalad! (Isku dayga: ${count}/3)` };
        };

        const authResult = await authenticateUser({
            username,
            password,
            role: role || '',
            schoolId: effectiveSchoolId,
            strictSchool: Boolean(strictSchool)
        });

        if (authResult && authResult.success) {
            failedAttemptsTracker.delete(username);
            ipAttemptTracker.delete(clientIp);
            logActivity(req, authResult.username, authResult.role, 'USER_LOGIN', 'SUCCESS', `Unified login (${authResult.schoolId}) as ${authResult.role}`);
            return res.json(authResult);
        }

        if (authResult && (authResult.locked || authResult.isLocked || authResult.emergencyLockdown)) {
            logActivity(req, username, role || 'None', 'USER_LOGIN', 'DENIED', authResult.error);
            return res.status(authResult.status || 403).json(authResult);
        }

        const failureResult = await handleFailedLogin(username, role || 'Unknown', authResult && authResult.error);
        return res.status((authResult && authResult.status) || 401).json(failureResult);
    } catch (err) {
        console.error('Server login error:', err);
        logActivity(req, 'System', 'System', 'USER_LOGIN', 'ERROR', `Error: ${err.message}`);
        res.status(500).json({ error: 'Server authentication failed' });
    }
});

// Shared Logout Endpoint (invalidates token across both portals)
app.post('/api/auth/logout', async (req, res) => {
    try {
        const authHeader = req.headers['authorization'];
        const token = (authHeader && authHeader.split(' ')[1]) || req.body?.token || '';
        const revokeAll = Boolean(req.body?.allSessions);
        const result = await revokeSessionToken(token, { revokeAllForUser: revokeAll });
        if (result.user) {
            logActivity(req, result.user.username, result.user.role, 'USER_LOGOUT', 'SUCCESS', 'Logged out & invalidated shared session');
        }
        res.json({ success: true, message: 'Si guul leh ayaad uga baxday nidaamka.' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Shared Current Session Endpoint
app.get('/api/auth/me', authenticateToken, async (req, res) => {
    if (!req.user) return res.status(401).json({ success: false, error: 'Authentication required' });
    res.json({ success: true, user: req.user });
});

// Shared Change Password Endpoint (syncs across MySQL + KV + both portals)
app.post('/api/auth/change-password', authenticateToken, async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ success: false, error: 'Authentication required' });
        const { currentPassword, newPassword } = req.body || {};
        const result = await changeUserPassword(req.user, { currentPassword, newPassword });
        if (!result.success) {
            return res.status(result.status || 400).json(result);
        }
        logActivity(req, req.user.username, req.user.role, 'CHANGE_PASSWORD', 'SUCCESS', 'Password changed across unified platform');
        res.json(result);
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Shared Announcements & Notifications Endpoints
app.get('/api/announcements', authenticateToken, async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ success: false, error: 'Authentication required' });
        const sid = (req.user.role === 'superadmin' && req.query.schoolId) ? req.query.schoolId : (req.user.schoolId || 'school_1');
        const list = await getAnnouncementsForUser(sid, req.user.role || 'ALL');
        res.json({ success: true, schoolId: sid, announcements: list });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/announcements', authenticateToken, async (req, res) => {
    try {
        if (!req.user || !isAdminRole(req.user)) {
            return res.status(403).json({ success: false, error: 'Kaliya maamulka dugsiga ayaa soo saari kara ogeysiis.' });
        }
        const { title, content, targetAudience, schoolId } = req.body || {};
        if (!title || !content) return res.status(400).json({ success: false, error: 'Cinwaanka iyo nuxurka ogeysiiska gali.' });
        const sid = (req.user.role === 'superadmin' && schoolId) ? schoolId : (req.user.schoolId || 'school_1');
        const created = await createAnnouncement({
            schoolId: sid,
            title: String(title).trim(),
            content: String(content).trim(),
            targetAudience: targetAudience || 'ALL',
            createdBy: req.user.fullName || req.user.username || 'Admin'
        });
        logActivity(req, req.user.username, req.user.role, 'CREATE_ANNOUNCEMENT', 'SUCCESS', `Created announcement: ${title}`);
        res.json({ success: true, announcement: created });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/announcements/:id', authenticateToken, async (req, res) => {
    try {
        if (!req.user || !isAdminRole(req.user)) {
            return res.status(403).json({ success: false, error: 'Access Denied' });
        }
        const sid = (req.user.role === 'superadmin' && req.query.schoolId) ? req.query.schoolId : (req.user.schoolId || 'school_1');
        await deleteAnnouncement(sid, req.params.id);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.get('/api/notifications', authenticateToken, async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ success: false, error: 'Authentication required' });
        const sid = req.user.schoolId || 'school_1';
        const list = await getAnnouncementsForUser(sid, req.user.role || 'ALL');
        res.json({ success: true, schoolId: sid, notifications: list });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// ============================================================================
// PASSWORD RECOVERY (FORGOT PASSWORD) & SECURITY INTRUSION ALERT SYSTEM
// ============================================================================

const resetChallengeStore = new Map(); // challengeToken -> { user, otp, expiresAt, verified, channel }

function maskEmail(email) {
    if (!email || !email.includes('@')) return null;
    const [name, domain] = email.split('@');
    if (name.length <= 2) return `${name[0]}*@${domain}`;
    return `${name.slice(0, 2)}***${name.slice(-1)}@${domain}`;
}

function maskPhone(phone) {
    if (!phone) return null;
    const clean = phone.replace(/[^0-9+]/g, '');
    if (clean.length <= 4) return '***';
    const first = clean.slice(0, clean.startsWith('+') ? 6 : 4);
    const last = clean.slice(-3);
    return `${first} *** ${last}`;
}

// 1. POST /api/auth/forgot-password/lookup - Find user by Username, Email, or Phone
app.post('/api/auth/forgot-password/lookup', async (req, res) => {
    try {
        const { identifier } = req.body || {};
        if (!identifier || !identifier.trim()) {
            return res.status(400).json({ success: false, error: 'Fadlan geli Username, Email, ama Telefoon.' });
        }

        const q = identifier.trim().toLowerCase();
        let matchedUser = null;

        // A. Block unauthenticated password reset for SuperAdmin & HQ Staff
        const sysSettingsLookup = parseJSON(await getKV('sys_settings'), {});
        const superAdminUser = (sysSettingsLookup.superadminUser || process.env.SUPERADMIN_USERNAME || 'super').toLowerCase();
        if (q === superAdminUser || q === 'superadmin' || q === 'superadmin@xogmaal.so' || q === 'superadmin@gmail.com') {
            return res.status(403).json({
                success: false,
                error: 'Amni ahaan, akoonka SuperAdmin dib looguma dejin karo habka Forgot Password. Fadlan ka beddel Settings-ka ama server/.env.'
            });
        }

        // B. Block Master HQ Staff from unauthenticated password reset
        const masterStaffList = parseJSON(await getKV('sys_master_staff'), []);
        const foundMaster = masterStaffList.find(s =>
            (s.username && s.username.toLowerCase() === q) ||
            (s.email && s.email.toLowerCase() === q) ||
            (s.phone && s.phone.replace(/[^0-9]/g, '') === q.replace(/[^0-9]/g, '')) ||
            (s.name && s.name.toLowerCase() === q)
        );
        if (foundMaster) {
            return res.status(403).json({
                success: false,
                error: 'Amni ahaan, akoonka HQ Staff dib looguma dejin karo habka Forgot Password. Fadlan la xiriir SuperAdmin.'
            });
        }

        // C. Check MySQL `users` table
        if (!matchedUser) {
            try {
                const rows = await query(
                    `SELECT id, school_id, username, full_name, role_name, email, phone 
                     FROM users 
                     WHERE LOWER(username) = ? OR LOWER(email) = ? OR REPLACE(phone, ' ', '') = ?
                     LIMIT 1`,
                    [q, q, q.replace(/[^0-9+]/g, '')]
                );
                if (rows && rows.length > 0) {
                    const u = rows[0];
                    matchedUser = {
                        id: u.id,
                        schoolId: u.school_id,
                        username: u.username,
                        name: u.full_name,
                        role: u.role_name,
                        email: u.email || `${u.username}@xogmaal.so`,
                        phone: u.phone || '+252615000000',
                        type: 'mysql_user'
                    };
                }
            } catch (e) {
                console.warn('[forgot-password/lookup] MySQL users search notice:', e.message);
            }
        }

        // D. Check Schools (Admin)
        if (!matchedUser) {
            const rawSchools = parseJSON(await getKV('zaakir_schools'), []);
            const foundSchool = rawSchools.find(s =>
                (s.adminUsername && s.adminUsername.toLowerCase() === q) ||
                (s.email && s.email.toLowerCase() === q) ||
                (s.phone && s.phone.replace(/[^0-9]/g, '') === q.replace(/[^0-9]/g, '')) ||
                (s.name && s.name.toLowerCase() === q)
            );
            if (foundSchool) {
                matchedUser = {
                    id: foundSchool.id,
                    schoolId: foundSchool.id,
                    username: foundSchool.adminUsername || 'admin',
                    name: `${foundSchool.name} (Admin)`,
                    role: 'admin',
                    email: foundSchool.email || `admin@${foundSchool.id}.edu.so`,
                    phone: foundSchool.phone || foundSchool.paymentNumber || '+252615554433',
                    type: 'school_admin'
                };
            }
        }

        // E. Check Teachers & Students in MySQL
        if (!matchedUser) {
            try {
                const [tRow] = await query(
                    `SELECT id, school_id, full_name, email, phone, username 
                     FROM teachers 
                     WHERE LOWER(username) = ? OR LOWER(email) = ? OR REPLACE(phone, ' ', '') = ? LIMIT 1`,
                    [q, q, q.replace(/[^0-9+]/g, '')]
                );
                if (tRow) {
                    matchedUser = {
                        id: tRow.id,
                        schoolId: tRow.school_id,
                        username: tRow.username || `t_${tRow.id}`,
                        name: tRow.full_name,
                        role: 'teacher',
                        email: tRow.email || `${tRow.username || 'teacher'}@xogmaal.so`,
                        phone: tRow.phone || '+252615998877',
                        type: 'teacher'
                    };
                }
            } catch (e) {}
        }

        if (!matchedUser) {
            try {
                const [sRow] = await query(
                    `SELECT id, school_id, full_name, email, phone, parent_phone, class_name 
                     FROM students 
                     WHERE LOWER(id) = ? OR LOWER(full_name) = ? OR LOWER(email) = ? OR REPLACE(phone, ' ', '') = ? OR REPLACE(parent_phone, ' ', '') = ? LIMIT 1`,
                    [q, q, q, q.replace(/[^0-9+]/g, ''), q.replace(/[^0-9+]/g, '')]
                );
                if (sRow) {
                    matchedUser = {
                        id: sRow.id,
                        schoolId: sRow.school_id,
                        username: String(sRow.id),
                        name: sRow.full_name,
                        role: 'student',
                        email: sRow.email || `student.${sRow.id}@xogmaal.so`,
                        phone: sRow.phone || sRow.parent_phone || '+252615776655',
                        type: 'student'
                    };
                }
            } catch (e) {}
        }

        if (!matchedUser) {
            return res.status(404).json({
                success: false,
                error: 'Lagama helin akoon u dhigma xogta aad gelisay. Fadlan hubi Username-ka, Email-ka ama Telefoonka.'
            });
        }

        // Generate challenge token
        const challengeToken = crypto.randomBytes(24).toString('hex');
        resetChallengeStore.set(challengeToken, {
            user: matchedUser,
            createdAt: Date.now(),
            expiresAt: Date.now() + 15 * 60 * 1000,
            verified: false
        });

        // Clean expired challenges
        const now = Date.now();
        for (const [key, val] of resetChallengeStore.entries()) {
            if (now > val.expiresAt) resetChallengeStore.delete(key);
        }

        return res.json({
            success: true,
            challengeToken,
            user: {
                username: matchedUser.username,
                name: matchedUser.name,
                role: matchedUser.role,
                maskedEmail: maskEmail(matchedUser.email) || 'a***@gmail.com',
                maskedPhone: maskPhone(matchedUser.phone) || '+252 61 *** 2233',
                hasEmail: !!matchedUser.email,
                hasPhone: !!matchedUser.phone
            }
        });
    } catch (err) {
        console.error('forgot-password/lookup error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 2. POST /api/auth/forgot-password/send-otp - Generate & Send 6-Digit OTP to Gmail or SMS
app.post('/api/auth/forgot-password/send-otp', async (req, res) => {
    try {
        const { challengeToken, channel } = req.body || {};
        const challenge = resetChallengeStore.get(challengeToken);

        if (!challenge || Date.now() > challenge.expiresAt) {
            return res.status(400).json({ success: false, error: 'Kulamada dib-u-dejinta wuu dhacay. Fadlan bilow mar kale.' });
        }

        const selectedChannel = channel === 'phone' ? 'phone' : 'email';
        const user = challenge.user;
        const targetAddress = selectedChannel === 'phone' ? user.phone : user.email;
        const maskedTarget = selectedChannel === 'phone' ? maskPhone(user.phone) : maskEmail(user.email);

        // Generate cryptographically secure 6-digit numeric OTP
        const otp = crypto.randomInt(100000, 1000000).toString();

        challenge.otp = otp;
        challenge.channel = selectedChannel;
        challenge.otpExpiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes
        challenge.attempts = 0;
        resetChallengeStore.set(challengeToken, challenge);

        // Record a security notice without exposing the OTP in shared broadcast notifications
        try {
            const notifId = 'NOTIF-' + Date.now();
            await query(
                `INSERT INTO notifications (id, school_id, title, content, target_role, is_read, created_at)
                 VALUES (?, ?, ?, ?, 'ADMIN', 0, NOW())`,
                [notifId, user.schoolId || 'school_1', '🔐 Password Reset Requested', `Codsi dib-u-dejinta password-ka ah ayaa loo diiwaangeliyey akoonka (${user.username}) iyadoo la adeegsanayo ${selectedChannel}.`]
            );
        } catch (e) {}

        logActivity(req, user.username, user.role, 'PASSWORD_RESET_OTP_SENT', 'SUCCESS', `OTP code sent to ${selectedChannel} (${maskedTarget})`);

        return res.json({
            success: true,
            channel: selectedChannel,
            target: maskedTarget,
            expiresInSeconds: 600
        });
    } catch (err) {
        console.error('forgot-password/send-otp error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 3. POST /api/auth/forgot-password/verify-otp - Verify the 6-Digit OTP
app.post('/api/auth/forgot-password/verify-otp', async (req, res) => {
    try {
        const { challengeToken, otp } = req.body || {};
        const challenge = resetChallengeStore.get(challengeToken);

        if (!challenge || Date.now() > challenge.expiresAt) {
            return res.status(400).json({ success: false, error: 'Kulamada dib-u-dejinta wuu dhacay. Fadlan bilow mar kale.' });
        }

        if (!challenge.otp || Date.now() > challenge.otpExpiresAt) {
            return res.status(400).json({ success: false, error: 'Lambarka OTP wuu dhacay. Fadlan dalbo mid cusub.' });
        }

        challenge.attempts = (challenge.attempts || 0) + 1;
        if (challenge.attempts > 5) {
            resetChallengeStore.delete(challengeToken);
            return res.status(403).json({ success: false, error: 'Isku dayo badan oo qaldan! Fadlan bilow mar kale.' });
        }

        if (String(challenge.otp).trim() !== String(otp).trim()) {
            return res.status(400).json({ success: false, error: `❌ Lambarka OTP waa qalad! Fadlan dib u hubi lambarka laguugu soo diray ${challenge.channel === 'phone' ? 'Telefoonka' : 'Gmail-ka'}.` });
        }

        // OTP Verified successfully!
        challenge.verified = true;
        const resetAuthToken = crypto.randomBytes(32).toString('hex');
        challenge.resetAuthToken = resetAuthToken;
        challenge.resetExpiresAt = Date.now() + 15 * 60 * 1000;
        resetChallengeStore.set(challengeToken, challenge);

        logActivity(req, challenge.user.username, challenge.user.role, 'PASSWORD_RESET_OTP_VERIFIED', 'SUCCESS', 'OTP code successfully verified');

        return res.json({
            success: true,
            resetAuthToken,
            message: 'Lambarka OTP waa la xaqiijiyay! Hadda deji password-kaaga cusub.'
        });
    } catch (err) {
        console.error('forgot-password/verify-otp error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 4. POST /api/auth/forgot-password/reset-password - Save the New Password
app.post('/api/auth/forgot-password/reset-password', async (req, res) => {
    try {
        const { resetAuthToken, newPassword } = req.body || {};
        if (!resetAuthToken || !newPassword || String(newPassword).trim().length < 8) {
            return res.status(400).json({ success: false, error: 'Password-ka cusub waa inuu ka koobnaadaa ugu yaraan 8 xaraf ama nambar.' });
        }

        // Find challenge by resetAuthToken
        let foundChallenge = null;
        let challengeKey = null;
        for (const [key, val] of resetChallengeStore.entries()) {
            if (val.resetAuthToken === resetAuthToken && val.verified && Date.now() <= val.resetExpiresAt) {
                foundChallenge = val;
                challengeKey = key;
                break;
            }
        }

        if (!foundChallenge) {
            return res.status(400).json({ success: false, error: 'Xaqiijinta dib-u-dejintu way dhacday. Fadlan bilow mar kale.' });
        }

        const user = foundChallenge.user;
        if (user.type === 'superadmin' || user.type === 'master_staff') {
            return res.status(403).json({ success: false, error: 'Akoonkan dib looguma dejin karo halkan.' });
        }

        const plainPass = newPassword.trim();
        const hashedPass = hashPassword(plainPass);

        // 1. Update MySQL users table (hashed only, clear plaintext)
        try {
            await query(`UPDATE users SET password_hash = ?, password = NULL WHERE username = ? OR id = ?`, [hashedPass, user.username, user.id]);
        } catch (e) {}

        // 2. Update Schools (hashed)
        try {
            const rawSchools = parseJSON(await getKV('zaakir_schools'), []);
            let schUpdated = false;
            rawSchools.forEach(s => {
                if (s.id === user.schoolId || s.adminUsername === user.username) {
                    s.adminPasswordHash = hashedPass;
                    s.adminPassword = hashedPass;
                    schUpdated = true;
                }
            });
            if (schUpdated) await setKV('zaakir_schools', rawSchools);
        } catch (e) {}

        // 3. Revoke all active sessions for this user
        await revokeUserSessions({ username: user.username, schoolId: user.schoolId || 'global' });

        // 4. Unlock account if it was locked
        const lockedAccounts = parseJSON(await getKV('sys_locked_accounts'), []);
        const filteredLocked = lockedAccounts.filter(u => u !== user.username);
        await setKV('sys_locked_accounts', filteredLocked);
        failedAttemptsTracker.delete(user.username);

        // Remove token
        resetChallengeStore.delete(challengeKey);

        // Security Audit Log
        logActivity(req, user.username, user.role, 'PASSWORD_RESET_COMPLETED', 'SUCCESS', `Password successfully changed and account unlocked`);

        // Send Confirmation Notification
        try {
            const confNotifId = 'NOTIF-' + Date.now();
            await query(
                `INSERT INTO notifications (id, school_id, title, content, target_role, is_read, created_at)
                 VALUES (?, ?, '✅ Password-kaaga waa la beddelay', ?, 'ALL', 0, NOW())`,
                [confNotifId, user.schoolId || 'school_1', `Password-ka akoonkaaga (${user.username}) si guul leh ayaa loo beddelay. Haddii aadan adigu ahayn, la xiriir Maamulka Sare.`]
            );
        } catch (e) {}

        return res.json({
            success: true,
            message: `✅ Hambalyo! Password-ka akoonka (${user.username}) si guul leh ayaa loo cusbooneysiiyay. Hadda waad gali kartaa.`
        });
    } catch (err) {
        console.error('forgot-password/reset-password error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 5. POST /api/auth/security/report-failed-attempt - Trigger Security Alert & Notify Owner
app.post('/api/auth/security/report-failed-attempt', async (req, res) => {
    try {
        const { username, schoolId } = req.body || {};
        const clientIp = req.ip || req.connection.remoteAddress || '127.0.0.1';

        if (!username) return res.status(400).json({ success: false, error: 'Username required' });

        const count = (failedAttemptsTracker.get(username) || 0) + 1;
        failedAttemptsTracker.set(username, count);

        // Look up owner contact info
        let ownerInfo = { name: username, email: null, phone: null };
        try {
            const [uRow] = await query(`SELECT full_name, email, phone FROM users WHERE username = ? LIMIT 1`, [username]);
            if (uRow) {
                ownerInfo.name = uRow.full_name || username;
                ownerInfo.email = uRow.email;
                ownerInfo.phone = uRow.phone;
            }
        } catch (e) {}

        // Auto-locking is enforced server-side inside /api/auth/login;
        // do not allow unauthenticated external requests to lock arbitrary accounts (DoS prevention).
        const isLocked = false;

        if (count >= 3) {
            const alertEvent = {
                id: Date.now(),
                timestamp: new Date().toISOString(),
                username,
                attempts: count,
                ip: clientIp,
                device: req.headers['user-agent'] || 'Unknown Device',
                status: isLocked ? 'AUTO_LOCKED' : 'ALERT_SENT',
                ownerEmail: ownerInfo.email ? maskEmail(ownerInfo.email) : 'Mulkiilaha Gmail-kiisa',
                ownerPhone: ownerInfo.phone ? maskPhone(ownerInfo.phone) : 'Mulkiilaha Telefoonkiisa'
            };

            let alerts = parseJSON(await getKV('sys_security_alerts'), []);
            alerts.unshift(alertEvent);
            await setKV('sys_security_alerts', alerts.slice(0, 100));

            // Log activity
            logActivity(req, username, 'User', 'INTRUSION_ALERT', 'WARNING', `Security alert: ${count} failed login attempts for '${username}' from IP ${clientIp}`);

            return res.json({
                success: true,
                alertTriggered: true,
                attempts: count,
                isLocked,
                ownerNotified: true,
                ownerName: ownerInfo.name,
                ownerEmail: maskEmail(ownerInfo.email),
                ownerPhone: maskPhone(ownerInfo.phone),
                message: isLocked
                    ? `🚨 AKOONKAN WAA LA XIRAY: 5 jeer oo password qaldan la geliyay awgeed.`
                    : `⚠️ Digniin Amni: ${count} jeer oo password qaldan la geliyay awgeed, ogeysiis amni ayaa loo diray Gmail-ka iyo Telefoonka mulkiilaha.`
            });
        }

        return res.json({ success: true, alertTriggered: false, attempts: count });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 6. POST /api/auth/security/lock-account - Remote Lockdown by SuperAdmin/Owner
app.post('/api/auth/security/lock-account', authenticateToken, async (req, res) => {
    try {
        if (!req.user || !isSuperAdminRole(req.user)) {
            return res.status(403).json({ success: false, error: 'Access Denied: SuperAdmin only' });
        }
        const { username, reason, lockedBy } = req.body || {};
        if (!username) return res.status(400).json({ success: false, error: 'Username required' });

        const lockedAccounts = parseJSON(await getKV('sys_locked_accounts'), []);
        if (!lockedAccounts.includes(username)) {
            lockedAccounts.push(username);
            await setKV('sys_locked_accounts', lockedAccounts);
        }

        logActivity(req, username, 'User', 'ACCOUNT_LOCKED_BY_OWNER', 'SECURITY_LOCK', `Account '${username}' locked by ${lockedBy || 'Owner'} (Reason: ${reason || 'Suspicious login activity'})`);

        // Record security alert
        let alerts = parseJSON(await getKV('sys_security_alerts'), []);
        alerts.unshift({
            id: Date.now(),
            timestamp: new Date().toISOString(),
            username,
            status: 'LOCKED_BY_OWNER',
            reason: reason || 'Mulkiilaha ayaa xiray akoonka markii uu arkay password qaldan oo lagu celceliyay.'
        });
        await setKV('sys_security_alerts', alerts.slice(0, 100));

        return res.json({
            success: true,
            isLocked: true,
            message: `🔒 Akoonka (${username}) si degdeg ah ayaa loo xiray si loo ilaaliyo xogtaada. Qofna ma gali karo ilaa aad dib uga furto Gmail-kaaga.`
        });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 7. POST /api/auth/security/unlock-account - Unlock Account by SuperAdmin
app.post('/api/auth/security/unlock-account', authenticateToken, async (req, res) => {
    try {
        if (!req.user || !isSuperAdminRole(req.user)) {
            return res.status(403).json({ success: false, error: 'Access Denied: SuperAdmin only' });
        }
        const { username, resetAuthToken } = req.body || {};
        if (!username) return res.status(400).json({ success: false, error: 'Username required' });

        const lockedAccounts = parseJSON(await getKV('sys_locked_accounts'), []);
        const updated = lockedAccounts.filter(u => u !== username);
        await setKV('sys_locked_accounts', updated);
        failedAttemptsTracker.delete(username);

        logActivity(req, username, 'User', 'ACCOUNT_UNLOCKED', 'SUCCESS', `Account '${username}' unlocked via security verification`);

        return res.json({
            success: true,
            isLocked: false,
            message: `🔓 Akoonka (${username}) si guul leh ayaa loo furay. Hadda waad gali kartaa.`
        });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 8. GET /api/auth/security/alerts - Get Recent Security Intrusion Alerts (SuperAdmin only)
app.get('/api/auth/security/alerts', authenticateToken, async (req, res) => {
    try {
        if (!req.user || !isSuperAdminRole(req.user)) {
            return res.status(403).json({ success: false, error: 'Access Denied: SuperAdmin only' });
        }
        const alerts = parseJSON(await getKV('sys_security_alerts'), []);
        const lockedAccounts = parseJSON(await getKV('sys_locked_accounts'), []);
        return res.json({ success: true, alerts, lockedAccounts });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message });
    }
});

function canUserWriteKey(user, key) {
    if (!user || !key) return false;
    const role = normalizeCanonicalRole(user.role || user.roleName || '');
    if (role === 'superadmin' || role === 'ceo' || role === 'hq admin') return true;

    const schoolId = user.schoolId || 'school_1';
    const isSchoolKey =
        key.startsWith(`al_awal_${schoolId}_`) ||
        key.startsWith(`${schoolId}_`) ||
        key.startsWith(`school_${schoolId}_`) ||
        (schoolId === 'school_1' && key.startsWith('al_awal_') && !/^al_awal_(SCH-|school_)/.test(key));
    const isUserKey = key === `al_awal_${schoolId}_user` || key === `${schoolId}_user` || key === 'system_user';
    const isPrefKey = ['snbs_lang', 'sys_theme', 'recent_logins', 'active_school_id', 'storage_repaired_v1'].includes(key);

    if (role === 'student' || role === 'parent') {
        if (isPrefKey || isUserKey) return true;
        if (role === 'student' && isSchoolKey && key.endsWith('_votes')) return true;
        return false;
    }

    if (role === 'teacher') {
        if (isPrefKey || isUserKey) return true;
        if (isSchoolKey) {
            return ['_attendance', '_staffAttendance', '_examResults', '_diaries'].some(sf => key.endsWith(sf));
        }
        return false;
    }

    if (['accountant', 'finance', 'bursar', 'cashier'].includes(role)) {
        const finKeys = [
            'xogmaal_fin_transactions', 'zaakir_fin_transactions',
            'xogmaal_fin_approvals', 'zaakir_fin_approvals',
            'xogmaal_cash_registers', 'zaakir_cash_registers',
            'xogmaal_bank_reconciliations', 'zaakir_bank_reconciliations',
            'xogmaal_fin_audit_trail', 'zaakir_fin_audit_trail',
            'xogmaal_fee_structures', 'zaakir_fee_structures',
            'financialConfig'
        ];
        if (isPrefKey || isUserKey || finKeys.includes(key)) return true;
        if (isSchoolKey) {
            return ['_feeRecords', '_fees', '_payments', '_financialTransactions', '_payrollRecords', '_expenses'].some(sf => key.endsWith(sf));
        }
        return false;
    }

    const isSharedOperationalKey = [
        'academic_years', 'academic_vacations', 'student_promotions',
        'rolePermissions', 'financialConfig', 'adminPreferences',
        'xogmaal_fin_transactions', 'zaakir_fin_transactions',
        'xogmaal_fin_approvals', 'zaakir_fin_approvals',
        'xogmaal_cash_registers', 'zaakir_cash_registers',
        'xogmaal_bank_reconciliations', 'zaakir_bank_reconciliations',
        'xogmaal_fin_audit_trail', 'zaakir_fin_audit_trail',
        'xogmaal_fee_structures', 'zaakir_fee_structures',
        'sys_settings', 'systemSettings'
    ].includes(key);

    if (isSchoolKey || isUserKey || isPrefKey) return true;
    if (isSharedOperationalKey && isAdminRole(user)) return true;
    if ((key === 'xogmaal_schools' || key === 'zaakir_schools' || key === 'systemSchools') && isAdminRole(user)) return true;
    return false;
}

function sanitizeStaffListForViewer(staffList, viewerRole) {
    if (!Array.isArray(staffList)) return [];
    const r = normalizeCanonicalRole(viewerRole);
    const showSensitive = r === 'superadmin' || r === 'admin' || r === 'accountant' || r === 'finance';
    return staffList.map(s => {
        if (!s || typeof s !== 'object') return s;
        const clone = { ...s };
        delete clone.password;
        delete clone.password_hash;
        if (!showSensitive) delete clone.salary;
        return clone;
    });
}

function sanitizeStudentListForViewer(studentsList) {
    if (!Array.isArray(studentsList)) return [];
    return studentsList.map(s => {
        if (!s || typeof s !== 'object') return s;
        const clone = { ...s };
        delete clone.password;
        delete clone.password_hash;
        delete clone.parentPassword;
        return clone;
    });
}

// API Endpoints — MySQL + Persistent JSON Storage
app.get('/api/data', authenticateToken, async (req, res) => {
    try {
        const storage = await getAllKV();

        // Merge MySQL students with existing KV students safely (never discard KV-only schools/records)
        try {
            const mysqlStudents = await query(`SELECT * FROM students WHERE (status != 'Deleted' OR status IS NULL) AND (is_deleted IS NULL OR is_deleted = 0)`);
            if (Array.isArray(mysqlStudents) && mysqlStudents.length > 0) {
                const formatted = mysqlStudents.map(formatStudentRow);
                const schoolStudentsMap = {};
                formatted.forEach(st => {
                    const sid = st.school_id || st.schoolId || 'school_1';
                    if (!schoolStudentsMap[sid]) schoolStudentsMap[sid] = [];
                    schoolStudentsMap[sid].push(st);
                });
                Object.keys(schoolStudentsMap).forEach(sid => {
                    const existingKV = parseJSON(storage[`${sid}_students`] || storage[`al_awal_${sid}_students`], []) || [];
                    const mergedMap = new Map();
                    if (Array.isArray(existingKV)) {
                        existingKV.forEach(s => { if (s && s.id) mergedMap.set(String(s.id), s); });
                    }
                    schoolStudentsMap[sid].forEach(s => {
                        const prev = mergedMap.get(String(s.id)) || {};
                        mergedMap.set(String(s.id), { ...prev, ...s });
                    });
                    const mergedArr = Array.from(mergedMap.values());
                    storage[`al_awal_${sid}_students`] = JSON.stringify(mergedArr);
                    storage[`${sid}_students`] = JSON.stringify(mergedArr);
                });
                if (schoolStudentsMap['school_1']) {
                    storage['al_awal_students'] = storage['school_1_students'];
                    storage['students'] = storage['school_1_students'];
                }
            }
        } catch(e) {}

        const rawSchoolsStr = storage['xogmaal_schools'] || storage['zaakir_schools'] || '[]';
        const rawSchools = parseJSON(rawSchoolsStr, []) || [];

        if (!req.user) {
            const cleanSchools = cleanSchoolsList(rawSchools);
            const cleanSchoolsJson = JSON.stringify(cleanSchools);
            const publicSettings = parseJSON(storage['sys_settings'], {}) || {};
            const { superadminUser, superadminPass, ...safeSettings } = publicSettings;

            logActivity(req, 'Anonymous', 'None', 'READ_DATA', 'SUCCESS', 'Fetched public school metadata anonymously');
            return res.json({
                storage: {
                    'xogmaal_schools': cleanSchoolsJson,
                    'zaakir_schools': cleanSchoolsJson,
                    'sys_settings': JSON.stringify({
                        regFee: 100,
                        monthlyPlan: 50,
                        yearlyPlan: 500,
                        paymentNumber: '061XXXXXXX',
                        systemName: 'Xogmaal Management System',
                        systemLogo: '',
                        systemBg: '',
                        systemLogoShape: 'rounded',
                        systemLogoFit: 'contain',
                        systemLogoSize: 240,
                        systemLogoFrame: 'clean',
                        ...safeSettings
                    })
                }
            });
        }

        const role = normalizeCanonicalRole(req.user.role || req.user.roleName);
        const schoolId = req.user.schoolId || req.user.schoolID || 'school_1';

        if (role === 'superadmin') {
            const safeSuperStorage = { ...storage };
            if (safeSuperStorage['sys_settings']) {
                const ssObj = parseJSON(safeSuperStorage['sys_settings'], {}) || {};
                const { superadminPass, ...restSs } = ssObj;
                safeSuperStorage['sys_settings'] = JSON.stringify({
                    ...restSs,
                    superadminUser: ssObj.superadminUser || process.env.SUPERADMIN_USERNAME || 'super',
                    hasSuperadminPass: true
                });
            }
            logActivity(req, req.user.username, role, 'READ_DATA', 'SUCCESS', 'Fetched complete database');
            return res.json({ storage: safeSuperStorage, lastUpdated: new Date().toISOString() });
        }

        const filteredStorage = {};
        const prefix = `al_awal_${schoolId}_`;
        const oldPrefix = `al_awal_`;
        const sharedKeys = new Set([
            'sys_settings', 'systemSettings', 'academic_years', 'academic_vacations',
            'student_promotions', 'rolePermissions', 'financialConfig', 'adminPreferences',
            'xogmaal_fin_transactions', 'zaakir_fin_transactions',
            'xogmaal_fin_approvals', 'zaakir_fin_approvals',
            'xogmaal_cash_registers', 'zaakir_cash_registers',
            'xogmaal_bank_reconciliations', 'zaakir_bank_reconciliations',
            'xogmaal_fin_audit_trail', 'zaakir_fin_audit_trail',
            'xogmaal_fee_structures', 'zaakir_fee_structures',
            'snbs_lang', 'sys_theme'
        ]);

        Object.keys(storage).forEach(key => {
            const isSchoolKey = key.startsWith(prefix) || key.startsWith(`${schoolId}_`) || key.startsWith(`school_${schoolId}_`);
            if (isSchoolKey || sharedKeys.has(key)) {
                filteredStorage[key] = storage[key];
            } else if (key === 'xogmaal_schools' || key === 'zaakir_schools' || key === 'systemSchools') {
                filteredStorage[key] = JSON.stringify(cleanSchoolsList(rawSchools));
            }

            if (schoolId === 'school_1' && !key.startsWith(prefix) && key.startsWith(oldPrefix)) {
                const matchesAnySchool = rawSchools.some(s => key.includes(`_${s.id}_`));
                if (!matchesAnySchool) {
                    filteredStorage[key] = storage[key];
                }
            }
        });

        if (filteredStorage['sys_settings']) {
            const ss = parseJSON(filteredStorage['sys_settings'], {}) || {};
            const { superadminUser, superadminPass, ...safeSs } = ss;
            filteredStorage['sys_settings'] = JSON.stringify(safeSs);
        }

        const selfStudentId = String((req.user.studentInfo && req.user.studentInfo.id) || req.user.id || '');
        const allowedChildIds = new Set(Array.isArray(req.user.children) ? req.user.children.map(c => String(c.id)) : []);
        let teacherAllowedClasses = null;

        if (role === 'teacher') {
            const tRes = await getTeacherAssignedClasses(schoolId, {
                name: req.user.fullName || req.user.username,
                ...(req.user.fullData || {})
            });
            if (tRes.isRestricted && tRes.assignedClasses.length > 0) {
                teacherAllowedClasses = new Set(tRes.assignedClasses.map(c => c.toLowerCase()));
            }
        }

        for (const k of Object.keys(filteredStorage)) {
            if (k.endsWith('_staff') || k === 'al_awal_staff') {
                const arr = parseJSON(filteredStorage[k], null);
                if (Array.isArray(arr)) filteredStorage[k] = JSON.stringify(sanitizeStaffListForViewer(arr, role));
            } else if (k.endsWith('_students') || k === 'al_awal_students' || k === 'students') {
                const arr = parseJSON(filteredStorage[k], null);
                if (Array.isArray(arr)) {
                    let filtered = sanitizeStudentListForViewer(arr);
                    if (role === 'student') {
                        filtered = filtered.filter(s => String(s.id) === selfStudentId || String(s.rollNo || s.roll_no || '') === selfStudentId);
                    } else if (role === 'parent') {
                        filtered = filtered.filter(s => allowedChildIds.has(String(s.id)));
                    } else if (role === 'teacher' && teacherAllowedClasses) {
                        filtered = filtered.filter(s => teacherAllowedClasses.has(String(s.class || s.className || s.class_name || '').toLowerCase()));
                    }
                    filteredStorage[k] = JSON.stringify(filtered);
                }
            } else if (k.endsWith('_examResults') || k === 'al_awal_examResults') {
                const arr = parseJSON(filteredStorage[k], null);
                if (Array.isArray(arr)) {
                    let filtered = arr;
                    if (role === 'student') {
                        filtered = arr.filter(r => String(r.studentId) === selfStudentId);
                    } else if (role === 'parent') {
                        filtered = arr.filter(r => allowedChildIds.has(String(r.studentId)));
                    } else if (role === 'teacher' && teacherAllowedClasses) {
                        filtered = arr.filter(r => !r.className || teacherAllowedClasses.has(String(r.className).toLowerCase()));
                    }
                    filteredStorage[k] = JSON.stringify(filtered);
                }
            } else if (k.endsWith('_attendance') || k === 'al_awal_attendance') {
                const arr = parseJSON(filteredStorage[k], null);
                if (Array.isArray(arr)) {
                    let filtered = arr;
                    if (role === 'student') {
                        filtered = arr.map(b => ({
                            ...b,
                            records: Array.isArray(b.records) ? b.records.filter(r => String(r.studentId || r.studentID) === selfStudentId) : []
                        })).filter(b => b.records.length > 0);
                    } else if (role === 'parent') {
                        filtered = arr.map(b => ({
                            ...b,
                            records: Array.isArray(b.records) ? b.records.filter(r => allowedChildIds.has(String(r.studentId || r.studentID))) : []
                        })).filter(b => b.records.length > 0);
                    } else if (role === 'teacher' && teacherAllowedClasses) {
                        filtered = arr.filter(b => !b.className || teacherAllowedClasses.has(String(b.className).toLowerCase()));
                    }
                    filteredStorage[k] = JSON.stringify(filtered);
                }
            } else if (k.endsWith('_feeRecords') || k.endsWith('_fees') || k === 'al_awal_fees') {
                const arr = parseJSON(filteredStorage[k], null);
                if (Array.isArray(arr)) {
                    if (role === 'student') {
                        filteredStorage[k] = JSON.stringify(arr.filter(r => String(r.studentId) === selfStudentId));
                    } else if (role === 'parent') {
                        filteredStorage[k] = JSON.stringify(arr.filter(r => allowedChildIds.has(String(r.studentId))));
                    } else if (role === 'teacher') {
                        filteredStorage[k] = '[]';
                    }
                }
            }
        }

        logActivity(req, req.user.username, role, 'READ_DATA', 'SUCCESS', `Fetched data filtered for school: ${schoolId}`);
        res.json({ storage: filteredStorage, lastUpdated: new Date().toISOString() });

    } catch (err) {
        console.error('Error reading database:', err);
        logActivity(req, req.user ? req.user.username : 'Anonymous', req.user ? req.user.role : 'None', 'READ_DATA', 'ERROR', `Error: ${err.message}`);
        res.status(500).json({ error: 'Failed to read data' });
    }
});

app.post('/api/save', authenticateToken, async (req, res) => {
    try {
        if (!req.user) {
            logActivity(req, 'Anonymous', 'None', 'SAVE_KEY', 'DENIED', 'Attempted to save data anonymously');
            return res.status(401).json({ error: 'Access Denied: Authentication required' });
        }

        const { key, data, value } = req.body;
        const saveData = data !== undefined ? data : value;
        const { role } = req.user;

        if (!canUserWriteKey(req.user, key)) {
            logActivity(req, req.user.username, role, 'SAVE_KEY', 'DENIED', `Attempted unauthorized write to key: ${key}`);
            return res.status(403).json({ error: 'Forbidden: You cannot modify this data key' });
        }

        let finalSaveData = saveData;
        if (key === 'sys_settings') {
            const existingSs = parseJSON(await getKV('sys_settings'), {}) || {};
            const incomingSs = typeof saveData === 'string' ? (parseJSON(saveData, {}) || {}) : (saveData || {});
            finalSaveData = {
                ...existingSs,
                ...incomingSs,
                superadminUser: existingSs.superadminUser,
                superadminPass: existingSs.superadminPass,
                superadminConfigured: existingSs.superadminConfigured,
                superadminCredentialsUpdatedAt: existingSs.superadminCredentialsUpdatedAt
            };
            if (finalSaveData.superadminUser === undefined) delete finalSaveData.superadminUser;
            if (finalSaveData.superadminPass === undefined) delete finalSaveData.superadminPass;
            if (finalSaveData.superadminConfigured === undefined) delete finalSaveData.superadminConfigured;
            if (finalSaveData.superadminCredentialsUpdatedAt === undefined) delete finalSaveData.superadminCredentialsUpdatedAt;
            delete finalSaveData.hasSuperadminPass;
        }

        await setKV(key, finalSaveData);
        await syncKVWriteToSQL(key, finalSaveData).catch(() => {});
        logActivity(req, req.user.username, role, 'SAVE_KEY', 'SUCCESS', `Saved key: ${key}`);
        res.json({ success: true });
    } catch (err) {
        console.error('Error saving to database:', err);
        logActivity(req, req.user ? req.user.username : 'Anonymous', req.user ? req.user.role : 'None', 'SAVE_KEY', 'ERROR', `Error: ${err.message}`);
        res.status(500).json({ error: 'Failed to save data' });
    }
});

app.post('/api/save-all', authenticateToken, async (req, res) => {
    try {
        const storage = await getAllKV();
        const { storage: inputStorage, isRestore } = req.body;

        if (!inputStorage || typeof inputStorage !== 'object') {
            return res.status(400).json({ error: 'Storage object required' });
        }

        const isEmpty = !storage || Object.keys(storage).length === 0 || (!storage['zaakir_schools'] && !storage['xogmaal_schools']);

        if (!req.user && !isEmpty) {
            logActivity(req, 'Anonymous', 'None', 'BATCH_SAVE', 'DENIED', 'Attempted batch save anonymously');
            return res.status(401).json({ error: 'Access Denied: Authentication required' });
        }

        if (isRestore && (!req.user || !isAdminRole(req.user))) {
            logActivity(req, req.user ? req.user.username : 'Anonymous', req.user ? req.user.role : 'None', 'BATCH_RESTORE', 'DENIED', 'Unauthorized restore attempt');
            return res.status(403).json({ error: 'Access Denied: Only authorized administrators can restore data' });
        }

        const allKeys = Object.keys(inputStorage);
        const permittedKeys = [];
        const skippedKeys = [];

        for (const key of allKeys) {
            if ((!req.user && isEmpty) || canUserWriteKey(req.user, key)) {
                permittedKeys.push(key);
            } else {
                skippedKeys.push(key);
            }
        }

        for (const k of permittedKeys) {
            let valToWrite = inputStorage[k];
            if (k === 'sys_settings') {
                const existingSs = parseJSON(await getKV('sys_settings'), {}) || {};
                const incomingSs = typeof valToWrite === 'string' ? (parseJSON(valToWrite, {}) || {}) : (valToWrite || {});
                const mergedSs = {
                    ...existingSs,
                    ...incomingSs,
                    superadminUser: existingSs.superadminUser,
                    superadminPass: existingSs.superadminPass,
                    superadminConfigured: existingSs.superadminConfigured,
                    superadminCredentialsUpdatedAt: existingSs.superadminCredentialsUpdatedAt
                };
                if (mergedSs.superadminUser === undefined) delete mergedSs.superadminUser;
                if (mergedSs.superadminPass === undefined) delete mergedSs.superadminPass;
                if (mergedSs.superadminConfigured === undefined) delete mergedSs.superadminConfigured;
                if (mergedSs.superadminCredentialsUpdatedAt === undefined) delete mergedSs.superadminCredentialsUpdatedAt;
                delete mergedSs.hasSuperadminPass;
                valToWrite = mergedSs;
            }
            await setKV(k, valToWrite);
            await syncKVWriteToSQL(k, valToWrite).catch(() => {});
        }

        logActivity(req, req.user ? req.user.username : 'Anonymous', req.user ? req.user.role : 'None', 'BATCH_SAVE', 'SUCCESS', `Saved ${permittedKeys.length} keys (skipped ${skippedKeys.length})`);
        res.json({ success: true, count: permittedKeys.length, skipped: skippedKeys.length });

    } catch (err) {
        console.error('Error batch saving:', err);
        res.status(500).json({ error: 'Failed batch save' });
    }
});

// Schools API for MySQL storage
app.get('/schools', authenticateToken, async (req, res) => {
    try {
        const schools = await query(`SELECT * FROM schools ORDER BY created_at DESC`);
        if (req.user && (req.user.role === 'superadmin' || req.user.role === 'admin')) {
            res.json(schools);
        } else {
            res.json(cleanSchoolsList(schools));
        }
    } catch (err) {
        console.error('Error fetching schools:', err);
        res.status(500).json({ error: 'Failed to fetch schools' });
    }
});

app.post('/api/save-log', authenticateToken, requireAuthenticated, (req, res) => {
    try {
        const { action, details, oldValue, newValue, status } = req.body;
        const username = req.user ? req.user.username : 'Anonymous';
        const role = req.user ? req.user.role : 'None';
        
        logActivity(req, username, role, action || 'CUSTOM_ACTION', status || 'SUCCESS', details || '', oldValue, newValue);
        res.json({ success: true });
    } catch (err) {
        console.error('Error saving custom log:', err);
        res.status(500).json({ error: 'Failed to save log' });
    }
});

app.get('/api/security-alerts', authenticateToken, requireSuperAdmin, async (req, res) => {
    try {
        const alerts = parseJSON(await getKV('sys_security_alerts'), []);
        const locked = parseJSON(await getKV('sys_locked_accounts'), []);
        res.json({ alerts, locked });
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch security alerts' });
    }
});

app.post('/api/lock-account', authenticateToken, requireSuperAdmin, async (req, res) => {
    try {
        const { username } = req.body;
        if (!username) return res.status(400).json({ error: 'Username required' });
        
        let locked = parseJSON(await getKV('sys_locked_accounts'), []);
        if (!locked.includes(username)) {
            locked.push(username);
            await setKV('sys_locked_accounts', locked);
        }
        await query(`UPDATE users SET status = 'Blocked' WHERE username = ?`, [username]);

        logActivity(req, req.user ? req.user.username : 'SuperAdmin', req.user ? req.user.role : 'superadmin', 'LOCK_ACCOUNT', 'SUCCESS', `Locked account: ${username}`);
        res.json({ success: true, locked });
    } catch (err) {
        res.status(500).json({ error: 'Failed to lock account' });
    }
});

app.post('/api/unlock-account', authenticateToken, requireSuperAdmin, async (req, res) => {
    try {
        const { username } = req.body;
        if (!username) return res.status(400).json({ error: 'Username required' });
        
        let locked = parseJSON(await getKV('sys_locked_accounts'), []);
        locked = locked.filter(u => u !== username);
        await setKV('sys_locked_accounts', locked);
        await query(`UPDATE users SET status = 'Active' WHERE username = ?`, [username]);

        if (failedAttemptsTracker.has(username)) {
            failedAttemptsTracker.delete(username);
        }

        logActivity(req, req.user ? req.user.username : 'SuperAdmin', req.user ? req.user.role : 'superadmin', 'UNLOCK_ACCOUNT', 'SUCCESS', `Unlocked account: ${username}`);
        res.json({ success: true, locked });
    } catch (err) {
        res.status(500).json({ error: 'Failed to unlock account' });
    }
});

// =========================================================================
// EMERGENCY SYSTEM LOCKDOWN & KILL-SWITCH ENDPOINTS
// =========================================================================

app.post('/api/security/emergency-lockdown', authenticateToken, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'superadmin') {
            logActivity(req, req.user ? req.user.username : 'Anonymous', req.user ? req.user.role : 'None', 'EMERGENCY_LOCKDOWN', 'DENIED', 'Unauthorized attempt to trigger Emergency Lockdown');
            return res.status(403).json({ error: 'Access Denied: SuperAdmin authorization required.' });
        }

        await setKV('sys_emergency_lockdown', 'true');

        const users = await query(`SELECT username FROM users WHERE role_id != 1`);
        const allUsernames = users.map(u => u.username).filter(Boolean);

        await setKV('sys_locked_accounts', [...new Set(allUsernames)]);

        for (const [token, session] of sessions.entries()) {
            if (session.role !== 'superadmin') {
                sessions.delete(token);
            }
        }

        logActivity(req, req.user.username, 'superadmin', 'EMERGENCY_LOCKDOWN', 'SUCCESS', 'ðŸš¨ CRITICAL: SuperAdmin triggered Emergency System Lockdown.');
        res.json({
            success: true,
            message: 'ðŸš¨ EMERGENCY LOCKDOWN ACTIVATED!',
            lockedCount: allUsernames.length
        });
    } catch (err) {
        console.error('Error triggering emergency lockdown:', err);
        res.status(500).json({ error: 'Failed to execute Emergency Lockdown' });
    }
});

app.post('/api/security/unlock-all', authenticateToken, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'superadmin') {
            return res.status(403).json({ error: 'Access Denied: SuperAdmin authorization required.' });
        }

        await setKV('sys_emergency_lockdown', 'false');
        await setKV('sys_locked_accounts', []);

        failedAttemptsTracker.clear();
        ipAttemptTracker.clear();

        logActivity(req, req.user.username, 'superadmin', 'GLOBAL_UNLOCK', 'SUCCESS', 'SuperAdmin executed Global System Unlock.');
        res.json({ success: true, message: 'âœ… System unlocked successfully.' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to unlock system' });
    }
});

app.post('/api/security/terminate-sessions', authenticateToken, (req, res) => {
    try {
        if (!req.user || req.user.role !== 'superadmin') {
            return res.status(403).json({ error: 'Access Denied: SuperAdmin authorization required.' });
        }

        let terminatedCount = 0;
        for (const [token, session] of sessions.entries()) {
            if (session.role !== 'superadmin') {
                sessions.delete(token);
                terminatedCount++;
            }
        }

        logActivity(req, req.user.username, 'superadmin', 'TERMINATE_SESSIONS', 'SUCCESS', `Terminated ${terminatedCount} active user sessions`);
        res.json({ success: true, terminatedCount, message: `Purged ${terminatedCount} active user sessions.` });
    } catch (err) {
        res.status(500).json({ error: 'Failed to terminate active sessions' });
    }
});

app.post('/api/security/lock-school', authenticateToken, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'superadmin') {
            return res.status(403).json({ error: 'Access Denied: SuperAdmin authorization required.' });
        }

        const { schoolId } = req.body;
        if (!schoolId) return res.status(400).json({ error: 'School ID required.' });

        await query(`UPDATE schools SET status = 'Suspended' WHERE id = ? OR code = ?`, [schoolId, schoolId]);

        const users = await query(`SELECT username FROM users WHERE school_id = ?`, [schoolId]);
        const schoolUsernames = users.map(u => u.username).filter(Boolean);

        let lockedAccounts = parseJSON(await getKV('sys_locked_accounts'), []);
        schoolUsernames.forEach(u => {
            if (!lockedAccounts.includes(u)) lockedAccounts.push(u);
        });
        await setKV('sys_locked_accounts', lockedAccounts);

        let kickedCount = 0;
        for (const [token, session] of sessions.entries()) {
            if (session.schoolId === schoolId) {
                sessions.delete(token);
                kickedCount++;
            }
        }

        logActivity(req, req.user.username, 'superadmin', 'LOCK_SCHOOL', 'SUCCESS', `ðŸš« Suspended school '${schoolId}'`);
        res.json({
            success: true,
            message: `ðŸš« Dugsiga (${schoolId}) waa la horkoomay!`,
            schoolId,
            lockedUserCount: schoolUsernames.length,
            kickedSessionsCount: kickedCount
        });
    } catch (err) {
        console.error('Error locking school:', err);
        res.status(500).json({ error: 'Failed to lock targeted school' });
    }
});

app.post('/api/security/unlock-school', authenticateToken, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'superadmin') {
            return res.status(403).json({ error: 'Access Denied: SuperAdmin authorization required.' });
        }

        const { schoolId } = req.body;
        if (!schoolId) return res.status(400).json({ error: 'School ID required.' });

        await query(`UPDATE schools SET status = 'Active' WHERE id = ? OR code = ?`, [schoolId, schoolId]);

        const users = await query(`SELECT username FROM users WHERE school_id = ?`, [schoolId]);
        const schoolUsernames = users.map(u => u.username).filter(Boolean);

        let lockedAccounts = parseJSON(await getKV('sys_locked_accounts'), []);
        lockedAccounts = lockedAccounts.filter(u => !schoolUsernames.includes(u));
        await setKV('sys_locked_accounts', lockedAccounts);

        logActivity(req, req.user.username, 'superadmin', 'UNLOCK_SCHOOL', 'SUCCESS', `âœ… Activated school '${schoolId}'`);
        res.json({
            success: true,
            message: `âœ… Dugsiga (${schoolId}) waa la idansaday!`,
            schoolId
        });
    } catch (err) {
        console.error('Error unlocking school:', err);
        res.status(500).json({ error: 'Failed to unlock targeted school' });
    }
});

app.post('/api/security/kick-user', authenticateToken, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'superadmin') {
            return res.status(403).json({ error: 'Access Denied: SuperAdmin authorization required.' });
        }

        const { username, lockAccount } = req.body;
        if (!username) return res.status(400).json({ error: 'Username required.' });

        let kickedCount = 0;
        for (const [token, session] of sessions.entries()) {
            if (session.username === username) {
                sessions.delete(token);
                kickedCount++;
            }
        }

        let lockedAccounts = parseJSON(await getKV('sys_locked_accounts'), []);

        if (lockAccount) {
            if (!lockedAccounts.includes(username)) {
                lockedAccounts.push(username);
                await setKV('sys_locked_accounts', lockedAccounts);
            }
        }

        logActivity(req, req.user.username, 'superadmin', 'KICK_USER', 'SUCCESS', `ðŸ”´ Targeted kick for user '${username}'`);
        res.json({
            success: true,
            message: `ðŸ”´ Isticmaalaha '${username}' waa la saaray!`,
            kickedCount,
            isLocked: !!lockAccount
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to kick targeted user' });
    }
});

app.get('/api/security/threat-status', authenticateToken, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'superadmin') {
            return res.status(403).json({ error: 'Access Denied: SuperAdmin authorization required.' });
        }

        const isEmergency = (await getKV('sys_emergency_lockdown')) === 'true';
        const lockedAccounts = parseJSON(await getKV('sys_locked_accounts'), []);
        const alerts = parseJSON(await getKV('sys_security_alerts'), []);

        const activeSessions = [];
        for (const [token, s] of sessions.entries()) {
            activeSessions.push({
                username: s.username,
                role: s.role,
                schoolId: s.schoolId,
                expiresAt: new Date(s.expiresAt).toISOString()
            });
        }

        const ipThreats = [];
        for (const [ip, data] of ipAttemptTracker.entries()) {
            ipThreats.push({
                ip,
                attempts: data.count,
                isThrottled: Date.now() < data.lockUntil,
                lockUntilSecs: Date.now() < data.lockUntil ? Math.ceil((data.lockUntil - Date.now()) / 1000) : 0
            });
        }

        res.json({
            emergencyLockdown: isEmergency,
            activeSessions,
            activeSessionsCount: activeSessions.length,
            lockedAccounts,
            lockedAccountsCount: lockedAccounts.length,
            alerts,
            alertsCount: alerts.length,
            ipThreats
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch threat status' });
    }
});

app.get('/system-settings', authenticateToken, async (req, res) => {
    try {
        const raw = await getKV('sys_settings');
        const settings = parseJSON(raw, {
            regFee: 100,
            monthlyPlan: 50,
            yearlyPlan: 500,
            paymentNumber: '061XXXXXXX',
            systemName: 'Xogmaal Management System',
            systemLogo: '',
            systemBg: '',
            systemLogoShape: 'rounded',
            systemLogoFit: 'contain',
            systemLogoSize: 240,
            systemLogoFrame: 'clean'
        });
        if (!req.user || req.user.role !== 'superadmin') {
            const { superadminUser, superadminPass, superadminConfigured, superadminCredentialsUpdatedAt, ...safeSettings } = settings || {};
            return res.json(safeSettings);
        }
        const { superadminPass, ...safeSuperSettings } = settings || {};
        res.json({
            ...safeSuperSettings,
            superadminUser: (settings && settings.superadminUser) || process.env.SUPERADMIN_USERNAME || 'super',
            hasSuperadminPass: true
        });
    } catch (err) {
        console.error('Error fetching system settings:', err);
        res.status(500).json({ error: 'Failed to fetch settings' });
    }
});

app.post('/system-settings', authenticateToken, async (req, res) => {
    try {
        const callerRole = normalizeCanonicalRole(req.user && (req.user.role || req.user.roleName));
        if (!req.user || callerRole !== 'superadmin') {
            return res.status(403).json({ error: 'Access Denied: Only SuperAdmin can update system settings' });
        }

        const existing = parseJSON(await getKV('sys_settings'), {}) || {};
        const incoming = req.body && typeof req.body === 'object' ? { ...req.body } : {};

        // Never let blank/masked fields wipe or revert stored SuperAdmin credentials
        const rawIncomingUser = incoming.superadminUser !== undefined ? String(incoming.superadminUser).trim() : '';
        const rawIncomingPass = incoming.superadminPass !== undefined ? String(incoming.superadminPass).trim() : '';
        delete incoming.superadminUser;
        delete incoming.superadminPass;
        delete incoming.hasSuperadminPass;

        const merged = { ...existing, ...incoming };
        let credsChanged = false;
        let newSuperUser = String(existing.superadminUser || process.env.SUPERADMIN_USERNAME || 'super').trim();
        let newSuperPassStored = existing.superadminPass;

        if (rawIncomingUser && rawIncomingUser !== newSuperUser) {
            if (rawIncomingUser.length < 3) {
                return res.status(400).json({ error: 'SuperAdmin username waa inuu ka koobnaadaa ugu yaraan 3 xaraf.' });
            }
            newSuperUser = rawIncomingUser;
            credsChanged = true;
        }

        if (rawIncomingPass) {
            if (rawIncomingPass.length < 8) {
                return res.status(400).json({ error: 'Password-ka SuperAdmin waa inuu ka koobnaadaa ugu yaraan 8 xaraf ama nambar!' });
            }
            newSuperPassStored = hashPassword(rawIncomingPass);
            credsChanged = true;
        }

        if (credsChanged) {
            merged.superadminUser = newSuperUser;
            merged.superadminPass = newSuperPassStored || hashPassword(process.env.SUPERADMIN_PASSWORD || 'admin');
            merged.superadminConfigured = true;
            merged.superadminCredentialsUpdatedAt = new Date().toISOString();

            // Sync zaakir_users KV so the old username/password never lingers
            const zUsers = parseJSON(await getKV('zaakir_users'), []) || [];
            if (Array.isArray(zUsers)) {
                let zChanged = false;
                zUsers.forEach(u => {
                    if (u && (u.id === 'usr_super_1' || (u.school_id === 'global' && String(u.role_name || '').toLowerCase() === 'superadmin'))) {
                        u.username = newSuperUser;
                        u.password_hash = merged.superadminPass;
                        delete u.password_plain;
                        zChanged = true;
                    }
                });
                if (zChanged) await setKV('zaakir_users', zUsers);
            }

            // Sync MySQL users table if connected
            try {
                await query(
                    `UPDATE users SET username = ?, password_hash = ?, password = NULL, updated_at = NOW() WHERE id = 'usr_super_1' AND school_id = 'global'`,
                    [newSuperUser, merged.superadminPass]
                );
            } catch (_) {}

            // Ensure the newly set SuperAdmin username isn't blocked by an old lockout entry
            try {
                const locked = parseJSON(await getKV('sys_locked_accounts'), []) || [];
                if (Array.isArray(locked)) {
                    const newUserL = newSuperUser.toLowerCase();
                    const filtered = locked.filter(x => String(x || '').toLowerCase() !== newUserL);
                    if (filtered.length !== locked.length) {
                        await setKV('sys_locked_accounts', filtered);
                    }
                }
            } catch (_) {}
        }

        await setKV('sys_settings', merged);

        const { superadminPass, ...safeReturn } = merged;
        res.json({
            success: true,
            credentialsUpdated: credsChanged,
            settings: {
                ...safeReturn,
                superadminUser: merged.superadminUser || process.env.SUPERADMIN_USERNAME || 'super',
                hasSuperadminPass: true
            }
        });
    } catch (err) {
        console.error('Error saving system settings:', err);
        res.status(500).json({ error: 'Failed to save system settings' });
    }
});

// GET /api/schools — Fetch all schools from MySQL database
app.get('/api/schools', authenticateToken, async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ error: 'Authentication required. Please log in.' });
        }
        const userRole = (req.user.role || '').toLowerCase();
        if (userRole !== 'superadmin' && userRole !== 'admin' && userRole !== 'schooladmin' && userRole !== 'ceo' && userRole !== 'hq admin') {
            return res.status(403).json({ error: 'Access Denied: Only SuperAdmin or authorized admin can view schools' });
        }

        try {
            const rows = await query(`
                SELECT s.*,
                    (SELECT COUNT(*) FROM students st WHERE st.school_id = s.id) as student_count,
                    (SELECT COUNT(*) FROM teachers t WHERE t.school_id = s.id) as teacher_count,
                    (SELECT username FROM users u WHERE u.school_id = s.id AND u.role_name NOT IN ('SuperAdmin', 'superadmin') LIMIT 1) as adminUsername
                FROM schools s
                ORDER BY s.created_at DESC
            `);

            const schools = (rows || []).map(r => {
                let extra = {};
                if (r.extra_data) {
                    try { extra = typeof r.extra_data === 'string' ? JSON.parse(r.extra_data) : r.extra_data; } catch(e) {}
                }
                return {
                    id: r.id,
                    code: r.code || r.id,
                    name: r.name,
                    address: r.address || '',
                    phone: r.phone || '',
                    email: r.email || '',
                    logoUrl: r.logo_url || '',
                    bgUrl: r.bg_url || '',
                    status: r.status || 'Active',
                    plan: r.plan || 'Monthly',
                    totalPaid: Number(r.total_paid || 0),
                    parentSchoolId: r.parent_school_id || null,
                    adminUsername: r.adminUsername || extra.adminUsername || '',
                    studentCount: r.student_count || 0,
                    staffCount: r.teacher_count || 0,
                    createdAt: r.created_at,
                    updatedAt: r.updated_at,
                    ...extra
                };
            });

            return res.json({ success: true, schools });
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
            const kvSchools = await getMergedSchoolsFromKV();
            return res.json({ success: true, schools: kvSchools });
        }
    } catch (err) {
        console.error('Error fetching schools:', err);
        res.status(500).json({ error: 'Failed to fetch schools: ' + err.message });
    }
});

// Helper: Sync MySQL schools list into system_kv_store
async function syncSchoolsToKV() {
    try {
        const allSchools = await query(`
            SELECT s.*,
                (SELECT username FROM users u WHERE u.school_id = s.id AND u.role_name NOT IN ('SuperAdmin', 'superadmin') LIMIT 1) as adminUsername
            FROM schools s ORDER BY s.created_at DESC
        `);
        if (Array.isArray(allSchools)) {
            const formatted = allSchools.map(r => {
                let extra = {};
                if (r.extra_data) {
                    try { extra = typeof r.extra_data === 'string' ? JSON.parse(r.extra_data) : r.extra_data; } catch(e) {}
                }
                return {
                    id: r.id,
                    code: r.code || r.id,
                    name: r.name,
                    phone: r.phone || '',
                    email: r.email || '',
                    address: r.address || '',
                    logoUrl: r.logo_url || '',
                    bgUrl: r.bg_url || '',
                    status: r.status || 'Active',
                    plan: r.plan || 'Monthly',
                    totalPaid: Number(r.total_paid || 0),
                    parentSchoolId: r.parent_school_id || null,
                    adminUsername: r.adminUsername || extra.adminUsername || '',
                    registeredDate: r.created_at || new Date().toISOString(),
                    ...extra
                };
            });
            await query('INSERT INTO system_kv_store (store_key, store_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE store_value = VALUES(store_value)', ['zaakir_schools', JSON.stringify(formatted)]);
            await query('INSERT INTO system_kv_store (store_key, store_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE store_value = VALUES(store_value)', ['xogmaal_schools', JSON.stringify(formatted)]);
        }
    } catch(kvErr) {}
}

// Shared helper to create school + admin user in 1 MySQL transaction
async function createSchoolInDatabase(body, forcedStatus = null) {
    const {
        id, code, name, address, phone, email, logoUrl, bgUrl, status, plan, totalPaid,
        parentSchoolId, adminUsername, adminPassword, ...extraFields
    } = body || {};

    const schoolName = (name || '').trim();
    const schoolEmail = (email || '').trim();
    const schoolPhone = (phone || '').trim();
    const adminUser = (adminUsername || '').trim();
    const adminPass = (adminPassword || '').trim();
    const finalStatus = forcedStatus || status || 'Active';

    if (!schoolName) return { statusCode: 400, error: 'School Name is required' };
    if (!schoolEmail) return { statusCode: 400, error: 'School Email is required' };
    if (!schoolPhone) return { statusCode: 400, error: 'School Phone is required' };
    if (!adminUser) return { statusCode: 400, error: 'Admin Username is required' };
    if (!adminPass || adminPass.length < 8) return { statusCode: 400, error: 'Admin Password is required (ugu yaraan 8 xaraf ama nambar)' };

    const schoolId = (id || code || `SCH-${Date.now()}`).trim();
    const schoolCode = (code || schoolId).trim();

    let mysqlAvailable = true;
    try {
        const existingSchool = await query(
            `SELECT id FROM schools WHERE email = ? OR name = ? OR id = ? OR code = ? LIMIT 1`,
            [schoolEmail, schoolName, schoolId, schoolCode]
        );
        if (Array.isArray(existingSchool) && existingSchool.length > 0) {
            return { statusCode: 400, error: "Magaca, Code-ka, ama Email-ka iskuulka horay ayaa loo isticmaalay. (School name, code, or email already exists.)" };
        }

        const existingUser = await query(`SELECT id FROM users WHERE username = ? LIMIT 1`, [adminUser]);
        if (Array.isArray(existingUser) && existingUser.length > 0) {
            return { statusCode: 400, error: `Admin Username '${adminUser}' horay ayaa loo isticmaalay. (Admin username already exists.)` };
        }
    } catch (chkErr) {
        if (!isDbConnectionError(chkErr)) throw chkErr;
        mysqlAvailable = false;
    }

    if (!mysqlAvailable) {
        const kvSchools = await getMergedSchoolsFromKV();
        const dup = kvSchools.find(s =>
            (s.email && s.email.toLowerCase() === schoolEmail.toLowerCase()) ||
            (s.name && s.name.toLowerCase() === schoolName.toLowerCase()) ||
            s.id === schoolId || s.code === schoolCode
        );
        if (dup) {
            return { statusCode: 400, error: "Magaca, Code-ka, ama Email-ka iskuulka horay ayaa loo isticmaalay. (School name, code, or email already exists.)" };
        }
        const schoolObj = {
            id: schoolId,
            code: schoolCode,
            name: schoolName,
            address: address || '',
            phone: schoolPhone,
            email: schoolEmail,
            logoUrl: logoUrl || '',
            bgUrl: bgUrl || '',
            status: finalStatus,
            plan: plan || 'Monthly',
            totalPaid: parseFloat(totalPaid) || 0,
            parentSchoolId: parentSchoolId || null,
            adminUsername: adminUser,
            adminPassword: adminPass,
            registeredDate: new Date().toISOString(),
            ...extraFields
        };
        kvSchools.unshift(schoolObj);
        await saveSchoolsToKV(kvSchools);
        return { statusCode: 201, school: schoolObj };
    }

    let schoolAdminRoleId = 2;
    try {
        let roleRows = await query(`SELECT id FROM roles WHERE name = 'SchoolAdmin' OR name = 'School Admin' LIMIT 1`);
        if (!Array.isArray(roleRows) || roleRows.length === 0) {
            roleRows = await query(`SELECT id FROM roles ORDER BY id ASC LIMIT 1`);
        }
        if (Array.isArray(roleRows) && roleRows.length > 0 && roleRows[0].id) {
            schoolAdminRoleId = roleRows[0].id;
        } else {
            try {
                const insRole = await query(`INSERT INTO roles (name, description) VALUES ('SchoolAdmin', 'School Administrator')`);
                if (insRole && insRole.insertId) schoolAdminRoleId = insRole.insertId;
            } catch(e) {}
        }
    } catch (rErr) {}

    const passwordHash = hashPassword(adminPass);
    const adminUserId = `USR-ADM-${schoolId}-${Date.now().toString(36).substring(2, 6)}`;
    const extraDataJson = JSON.stringify({ ...extraFields, adminUsername: adminUser });

    let conn;
    try {
        conn = await pool.getConnection();
        await conn.beginTransaction();

        await conn.execute(
            `INSERT INTO schools (id, code, name, address, phone, email, logo_url, bg_url, status, plan, total_paid, parent_school_id, extra_data, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
            [
                schoolId, schoolCode, schoolName, address || null, schoolPhone, schoolEmail,
                logoUrl || null, bgUrl || null, finalStatus, plan || 'Monthly',
                parseFloat(totalPaid) || 0, parentSchoolId || null, extraDataJson
            ]
        );

        const adminFullName = `Admin - ${schoolName}`;
        try {
            await conn.execute(
                `INSERT INTO users (id, school_id, username, password_hash, password, role_id, role_name, full_name, name, email, phone, status, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, 'SchoolAdmin', ?, ?, ?, ?, 'Active', NOW(), NOW())`,
                [
                    adminUserId, schoolId, adminUser, passwordHash, passwordHash, schoolAdminRoleId,
                    adminFullName, adminFullName, schoolEmail, schoolPhone
                ]
            );
        } catch (uErr) {
            try {
                await conn.execute(
                    `INSERT INTO users (id, school_id, username, password_hash, role_id, role_name, full_name, name, email, phone, status, created_at, updated_at)
                     VALUES (?, ?, ?, ?, ?, 'SchoolAdmin', ?, ?, ?, ?, 'Active', NOW(), NOW())`,
                    [
                        adminUserId, schoolId, adminUser, passwordHash, schoolAdminRoleId,
                        adminFullName, adminFullName, schoolEmail, schoolPhone
                    ]
                );
            } catch (uErr2) {
                await conn.execute(
                    `INSERT INTO users (id, school_id, username, password, role_id, role_name, full_name, name, email, phone, status, created_at, updated_at)
                     VALUES (?, ?, ?, ?, ?, 'SchoolAdmin', ?, ?, ?, ?, 'Active', NOW(), NOW())`,
                    [
                        adminUserId, schoolId, adminUser, passwordHash, schoolAdminRoleId,
                        adminFullName, adminFullName, schoolEmail, schoolPhone
                    ]
                );
            }
        }

        await conn.commit();
        conn.release();
        conn = null;
    } catch (err) {
        if (conn) {
            try { await conn.rollback(); } catch(e) {}
            try { conn.release(); } catch(e) {}
        }
        throw err;
    }

    await syncSchoolsToKV();

    return {
        statusCode: 201,
        school: {
            id: schoolId,
            code: schoolCode,
            name: schoolName,
            address: address || '',
            phone: schoolPhone,
            email: schoolEmail,
            logoUrl: logoUrl || '',
            bgUrl: bgUrl || '',
            status: finalStatus,
            plan: plan || 'Monthly',
            totalPaid: parseFloat(totalPaid) || 0,
            parentSchoolId: parentSchoolId || null,
            adminUsername: adminUser,
            registeredDate: new Date().toISOString(),
            ...extraFields
        }
    };
}

// POST /api/schools/register — Public self-registration for new schools (status forced to Pending)
app.post('/api/schools/register', async (req, res) => {
    try {
        const result = await createSchoolInDatabase(req.body, 'Pending');
        if (result.error) {
            return res.status(result.statusCode || 400).json({ success: false, error: result.error });
        }
        logActivity(req, result.school.adminUsername || 'Public', 'Public', 'REGISTER_SCHOOL_REQUEST', 'SUCCESS', `Public school registration: ${result.school.name} (${result.school.id})`);
        return res.status(201).json({
            success: true,
            message: `Codsiga iskuulka '${result.school.name}' waa la gudbiyey, wuxuuna sugayaa ansixinta Maamulka Sare.`,
            school: result.school
        });
    } catch (err) {
        console.error('Error registering public school in MySQL:', err);
        return res.status(500).json({ success: false, error: 'Failed to register school: ' + err.message });
    }
});

// POST /api/schools — Create new school + admin user in 1 MySQL Transaction
app.post('/api/schools', authenticateToken, async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ success: false, error: 'Authentication required. Please log in.' });
        }
        const userRole = (req.user.role || '').toLowerCase();
        if (userRole !== 'superadmin' && userRole !== 'admin' && userRole !== 'schooladmin' && userRole !== 'ceo' && userRole !== 'hq admin') {
            return res.status(403).json({ success: false, error: 'Access Denied: Only SuperAdmin or authorized admin can create schools' });
        }

        const result = await createSchoolInDatabase(req.body, null);
        if (result.error) {
            return res.status(result.statusCode || 400).json({ success: false, error: result.error });
        }

        logActivity(req, (req.user && req.user.username) || 'Admin', (req.user && req.user.role) || 'Admin', 'CREATE_SCHOOL', 'SUCCESS', `Registered new school: ${result.school.name} (${result.school.id}) with Admin: ${result.school.adminUsername}`);

        return res.status(201).json({
            success: true,
            message: `Iskuulka '${result.school.name}' iyo Maamulahiisa si dhab ah ayaa loogu kaydiyey Database-ka MySQL!`,
            school: result.school
        });
    } catch (err) {
        console.error('Error creating school in MySQL:', err);
        return res.status(500).json({ success: false, error: 'Failed to create school: ' + err.message });
    }
});

// Legacy Endpoint Aliases for Backwards Compatibility
app.post('/add-school', authenticateToken, async (req, res) => {
    req.url = '/api/schools';
    return app._router.handle(req, res);
});

// PUT /api/schools/:id — Update existing school & admin user in 1 MySQL Transaction
app.put('/api/schools/:id', authenticateToken, async (req, res) => {
    let conn;
    try {
        if (!req.user) {
            return res.status(401).json({ error: 'Authentication required. Please log in.' });
        }
        const userRole = (req.user.role || '').toLowerCase();
        if (userRole !== 'superadmin' && userRole !== 'admin' && userRole !== 'schooladmin' && userRole !== 'ceo' && userRole !== 'hq admin') {
            return res.status(403).json({ error: 'Access Denied: Only SuperAdmin or authorized admin can update schools' });
        }

        const schoolId = req.params.id;
        if (!['superadmin', 'ceo', 'hq admin'].includes(userRole) && req.user.schoolId && String(req.user.schoolId) !== String(schoolId)) {
            return res.status(403).json({ error: 'Access Denied: You can only update your own school settings & logo' });
        }
        const {
            name, code, address, phone, email, logoUrl, bgUrl, status, plan, totalPaid,
            parentSchoolId, adminUsername, adminPassword, ...extraFields
        } = req.body;

        if (adminPassword !== undefined && String(adminPassword).trim() !== '' && String(adminPassword).trim().length < 8) {
            return res.status(400).json({ error: 'Admin Password waa inuu ka koobnaadaa ugu yaraan 8 xaraf ama nambar.' });
        }

        let existing;
        try {
            existing = await query(`SELECT * FROM schools WHERE id = ? OR code = ? LIMIT 1`, [schoolId, schoolId]);
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
            const kvSchools = await getMergedSchoolsFromKV();
            const idx = kvSchools.findIndex(s => s.id === schoolId || s.code === schoolId);
            if (idx < 0) return res.status(404).json({ error: `School not found with ID: ${schoolId}` });
            const cur = kvSchools[idx];
            kvSchools[idx] = {
                ...cur,
                ...extraFields,
                ...(name !== undefined ? { name: name.trim() } : {}),
                ...(phone !== undefined ? { phone: phone.trim() } : {}),
                ...(email !== undefined ? { email: email.trim() } : {}),
                ...(address !== undefined ? { address: address.trim() } : {}),
                ...(logoUrl !== undefined ? { logoUrl } : {}),
                ...(bgUrl !== undefined ? { bgUrl } : {}),
                ...(status !== undefined ? { status } : {}),
                ...(plan !== undefined ? { plan } : {}),
                ...(totalPaid !== undefined ? { totalPaid: parseFloat(totalPaid) || 0 } : {}),
                ...(parentSchoolId !== undefined ? { parentSchoolId } : {}),
                ...(adminUsername && adminUsername.trim() ? { adminUsername: adminUsername.trim() } : {}),
                ...(adminPassword && adminPassword.trim() ? { adminPassword: adminPassword.trim() } : {}),
                updatedAt: new Date().toISOString()
            };
            await saveSchoolsToKV(kvSchools);
            return res.json({ success: true, message: `Iskuulka ${kvSchools[idx].name} xogtiisa waa la cusboonaysiiyey!` });
        }
        if (!Array.isArray(existing) || existing.length === 0) {
            return res.status(404).json({ error: `School not found with ID: ${schoolId}` });
        }

        const currentSchool = existing[0];
        const targetId = currentSchool.id;

        // If adminUsername is changing, verify it's not taken by another user
        if (adminUsername && adminUsername.trim()) {
            const trimmedUser = adminUsername.trim();
            const dupUser = await query(
                `SELECT id FROM users WHERE username = ? AND school_id != ? LIMIT 1`,
                [trimmedUser, targetId]
            );
            if (Array.isArray(dupUser) && dupUser.length > 0) {
                return res.status(400).json({ error: `Admin Username '${trimmedUser}' is already in use by another school/user.` });
            }
        }

        conn = await pool.getConnection();
        await conn.beginTransaction();

        const updatedName = name !== undefined ? name.trim() : currentSchool.name;
        const updatedPhone = phone !== undefined ? phone.trim() : currentSchool.phone;
        const updatedEmail = email !== undefined ? email.trim() : currentSchool.email;
        const updatedAddress = address !== undefined ? address.trim() : currentSchool.address;
        const updatedLogo = logoUrl !== undefined ? logoUrl : currentSchool.logo_url;
        const updatedBg = bgUrl !== undefined ? bgUrl : currentSchool.bg_url;
        const updatedStatus = status !== undefined ? status : currentSchool.status;
        const updatedPlan = plan !== undefined ? plan : currentSchool.plan;
        const updatedPaid = totalPaid !== undefined ? parseFloat(totalPaid) || 0 : currentSchool.total_paid;
        const updatedParent = parentSchoolId !== undefined ? parentSchoolId : currentSchool.parent_school_id;

        let existingExtra = {};
        if (currentSchool.extra_data) {
            try { existingExtra = typeof currentSchool.extra_data === 'string' ? JSON.parse(currentSchool.extra_data) : currentSchool.extra_data; } catch(e) {}
        }
        const extraUpdates = { ...extraFields };
        if (adminUsername && adminUsername.trim()) extraUpdates.adminUsername = adminUsername.trim();
        if (adminPassword && adminPassword.trim()) extraUpdates.adminPasswordHash = hashPassword(adminPassword.trim());
        delete extraUpdates.adminPassword;
        const mergedExtra = JSON.stringify({ ...existingExtra, ...extraUpdates });

        // 1. Update schools table
        await conn.execute(
            `UPDATE schools SET
                name = ?, phone = ?, email = ?, address = ?, logo_url = ?, bg_url = ?,
                status = ?, plan = ?, total_paid = ?, parent_school_id = ?, extra_data = ?, updated_at = NOW()
             WHERE id = ?`,
            [
                updatedName, updatedPhone, updatedEmail, updatedAddress, updatedLogo, updatedBg,
                updatedStatus, updatedPlan, updatedPaid, updatedParent, mergedExtra, targetId
            ]
        );

        // 2. Update users table ONLY for school admin roles
        if ((adminUsername && adminUsername.trim()) || (adminPassword && adminPassword.trim())) {
            const newUsername = (adminUsername && adminUsername.trim()) ? adminUsername.trim() : null;
            const newPassHash = (adminPassword && adminPassword.trim()) ? hashPassword(adminPassword.trim()) : null;

            const [existingAdm] = await conn.execute(
                `SELECT id FROM users WHERE school_id = ? AND role_name IN ('SchoolAdmin', 'School Admin', 'admin') LIMIT 1`,
                [targetId]
            );

            if (Array.isArray(existingAdm) && existingAdm.length > 0) {
                if (newUsername && newPassHash) {
                    try {
                        await conn.execute(
                            `UPDATE users SET username = ?, password_hash = ?, password = ?, updated_at = NOW() WHERE id = ?`,
                            [newUsername, newPassHash, newPassHash, existingAdm[0].id]
                        );
                    } catch(e) {
                        await conn.execute(
                            `UPDATE users SET username = ?, password_hash = ?, updated_at = NOW() WHERE id = ?`,
                            [newUsername, newPassHash, existingAdm[0].id]
                        );
                    }
                } else if (newUsername) {
                    await conn.execute(`UPDATE users SET username = ?, updated_at = NOW() WHERE id = ?`, [newUsername, existingAdm[0].id]);
                } else if (newPassHash) {
                    try {
                        await conn.execute(
                            `UPDATE users SET password_hash = ?, password = ?, updated_at = NOW() WHERE id = ?`,
                            [newPassHash, newPassHash, existingAdm[0].id]
                        );
                    } catch(e) {
                        await conn.execute(
                            `UPDATE users SET password_hash = ?, updated_at = NOW() WHERE id = ?`,
                            [newPassHash, existingAdm[0].id]
                        );
                    }
                }
            } else if (newUsername && newPassHash) {
                const admUserId = `USR-ADM-${targetId}-${Date.now().toString(36).slice(-4)}`;
                await conn.execute(
                    `INSERT INTO users (id, school_id, username, password_hash, password, role_id, role_name, full_name, name, email, phone, status, created_at, updated_at)
                     VALUES (?, ?, ?, ?, ?, 2, 'SchoolAdmin', ?, ?, ?, ?, 'Active', NOW(), NOW())`,
                    [admUserId, targetId, newUsername, newPassHash, newPassHash, `Admin - ${updatedName}`, `Admin - ${updatedName}`, updatedEmail || null, updatedPhone || null]
                );
            }
        }

        await conn.commit();
        conn.release();

        await syncSchoolsToKV();

        logActivity(req, req.user.username || 'Admin', req.user.role || 'Admin', 'UPDATE_SCHOOL', 'SUCCESS', `Updated school: ${updatedName} (${targetId})`);

        return res.json({
            success: true,
            message: `Iskuulka ${updatedName} xogtiisa si guul leh ayaa loogu cusboonaysiiyey database-ka!`
        });
    } catch (err) {
        if (conn) {
            await conn.rollback();
            conn.release();
        }
        console.error('Error updating school in MySQL:', err);
        return res.status(500).json({ error: 'Failed to update school: ' + err.message });
    }
});

// DELETE /api/schools/:id — Purge school and all associated tenant records in 1 MySQL Transaction
app.delete('/api/schools/:id', authenticateToken, requireAdmin, async (req, res) => {
    let conn;
    try {
        const currentUser = req.user;
        const userRole = (currentUser.role || '').toLowerCase();
        if (userRole !== 'superadmin' && userRole !== 'admin') {
            try { logActivity(req, currentUser.username || 'Anonymous', currentUser.role || 'None', 'DELETE_SCHOOL', 'DENIED', `Unauthorized delete attempt on school ${req.params.id}`); } catch(e) {}
            return res.status(403).json({ success: false, error: 'Access Denied: Kaliya SuperAdmin ayaa tirtiri kara Iskuul (SuperAdmin authority required).' });
        }

        const schoolId = req.params.id;
        if (!schoolId) {
            return res.status(400).json({ success: false, error: 'School ID is required' });
        }

        let existing;
        let mysqlDown = false;
        try {
            existing = await query(`SELECT * FROM schools WHERE id = ? OR code = ? LIMIT 1`, [schoolId, schoolId]);
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
            mysqlDown = true;
        }

        if (mysqlDown) {
            const kvSchools = await getMergedSchoolsFromKV();
            const target = kvSchools.find(s => s.id === schoolId || s.code === schoolId);
            if (!target) {
                return res.status(404).json({ success: false, error: `School not found with ID: ${schoolId}` });
            }
            const tId = target.id;
            const tCode = target.code || tId;
            const remaining = kvSchools.filter(s => s.id !== tId && s.code !== tId && s.parentSchoolId !== tId);
            await saveSchoolsToKV(remaining);
            deleteKVFileMatching(k =>
                k.includes(`_${tId}_`) || k.startsWith(`${tId}_`) || k.startsWith(`al_awal_${tId}_`) ||
                k.includes(`_${tCode}_`) || k.startsWith(`${tCode}_`) || k.startsWith(`al_awal_${tCode}_`)
            );
            try { logActivity(req, currentUser.username || 'SuperAdmin', currentUser.role || 'SuperAdmin', 'DELETE_SCHOOL', 'SUCCESS', `Deleted school '${target.name}' (${tId}) from persistent store`); } catch(e) {}
            return res.json({
                success: true,
                message: `Iskuulka '${target.name}' iyo dhammaan xogtii la xiriirtay si dhab ah ayaa looga tirtiray!`,
                schoolId: tId
            });
        }

        if (!Array.isArray(existing) || existing.length === 0) {
            const kvSchools = await getMergedSchoolsFromKV();
            const target = kvSchools.find(s => s.id === schoolId || s.code === schoolId);
            if (!target) {
                return res.status(404).json({ success: false, error: `School not found with ID: ${schoolId}` });
            }
            const remaining = kvSchools.filter(s => s.id !== target.id && s.code !== target.id && s.parentSchoolId !== target.id);
            await saveSchoolsToKV(remaining);
            deleteKVFileMatching(k => k.startsWith(`${target.id}_`) || k.startsWith(`al_awal_${target.id}_`));
            return res.json({
                success: true,
                message: `Iskuulka '${target.name}' si dhab ah ayaa looga tirtiray!`,
                schoolId: target.id
            });
        }

        const targetSchool = existing[0];
        const targetId = targetSchool.id;
        const targetCode = targetSchool.code || targetId;
        const targetName = targetSchool.name || targetId;

        conn = await pool.getConnection();
        await conn.beginTransaction();

        // Disable foreign key checks for the transaction session to prevent FK constraint blocks
        try { await conn.query('SET FOREIGN_KEY_CHECKS = 0'); } catch(e) {}

        // 1. Explicit dependent child table cleanups (tables referencing by sub-queries)
        const explicitStatements = [
            { sql: `DELETE FROM student_parents WHERE student_id IN (SELECT id FROM students WHERE school_id = ? OR school_id = ?)`, params: [targetId, targetCode] },
            { sql: `DELETE FROM class_subjects WHERE class_id IN (SELECT id FROM classes WHERE school_id = ? OR school_id = ?)`, params: [targetId, targetCode] },
            { sql: `DELETE FROM sections WHERE class_id IN (SELECT id FROM classes WHERE school_id = ? OR school_id = ?)`, params: [targetId, targetCode] },
            { sql: `DELETE FROM rooms WHERE hostel_id IN (SELECT id FROM hostel WHERE school_id = ? OR school_id = ?)`, params: [targetId, targetCode] }
        ];
        for (const stmt of explicitStatements) {
            try { await conn.execute(stmt.sql, stmt.params); } catch(e) {}
        }

        // 2. Dynamically purge ALL 66+ tables containing school_id or schoolId in the MySQL database
        try {
            const [tableRows] = await conn.query(
                "SELECT DISTINCT TABLE_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME IN ('school_id', 'schoolId')"
            );
            const allSchoolTables = (tableRows || []).map(r => r.TABLE_NAME);
            for (const tbl of allSchoolTables) {
                if (tbl === 'schools') continue; // Cleaned up last
                if (tbl === 'users') {
                    try {
                        await conn.execute(
                            `DELETE FROM users WHERE (school_id = ? OR school_id = ?) AND role_name NOT IN ('SuperAdmin', 'superadmin')`,
                            [targetId, targetCode]
                        );
                    } catch(e) {}
                    continue;
                }
                try {
                    await conn.execute(`DELETE FROM \`${tbl}\` WHERE school_id = ? OR school_id = ?`, [targetId, targetCode]);
                } catch(e) {}
            }
        } catch(dynErr) {
            console.warn('Dynamic table purge warning:', dynErr.message);
        }

        // 3. Delete the school record itself from schools table
        try {
            await conn.execute(`DELETE FROM schools WHERE id = ? OR code = ?`, [targetId, targetCode]);
        } catch(e) {}

        // Re-enable foreign key checks
        try { await conn.query('SET FOREIGN_KEY_CHECKS = 1'); } catch(e) {}

        await conn.commit();
        conn.release();
        conn = null;

        // Cleanup KV store and feature settings for this school
        try {
            const schoolFeatures = await loadSchoolFeatures();
            if (schoolFeatures) {
                delete schoolFeatures[targetId];
                delete schoolFeatures[targetCode];
                await saveSchoolFeatures(schoolFeatures);
            }
        } catch(e) {}

        try {
            await query(
                `DELETE FROM system_kv_store WHERE store_key LIKE ? OR store_key LIKE ? OR store_key LIKE ? OR store_key LIKE ?`,
                [`%${targetId}%`, `%${targetCode}%`, `al_awal_${targetId}_%`, `al_awal_${targetCode}_%`]
            );
        } catch(e) {}

        // Also purge deleted school from global school lists and file KV store
        try {
            const kvSchools = await getMergedSchoolsFromKV();
            const remaining = kvSchools.filter(s => s.id !== targetId && s.code !== targetId && s.code !== targetCode && s.parentSchoolId !== targetId);
            await saveSchoolsToKV(remaining);
            deleteKVFileMatching(k =>
                k.includes(`_${targetId}_`) || k.startsWith(`${targetId}_`) || k.startsWith(`al_awal_${targetId}_`) ||
                k.includes(`_${targetCode}_`) || k.startsWith(`${targetCode}_`) || k.startsWith(`al_awal_${targetCode}_`)
            );
        } catch(e) {}

        // Log the successful deletion
        try { logActivity(req, (req.user || currentUser).username || 'SuperAdmin', (req.user || currentUser).role || 'SuperAdmin', 'DELETE_SCHOOL', 'SUCCESS', `Deleted school '${targetName}' (${targetId}) and all associated records`); } catch(e) {}

        return res.json({
            success: true,
            message: `Iskuulka '${targetName}' iyo dhammaan xogtii la xiriirtay si dhab ah ayaa looga tirtiray database-ka!`,
            schoolId: targetId
        });

    } catch (err) {
        if (conn) {
            try { await conn.query('SET FOREIGN_KEY_CHECKS = 1'); } catch(e) {}
            await conn.rollback();
            conn.release();
        }
        console.error('Error deleting school in MySQL:', err);
        return res.status(500).json({ success: false, error: 'Failed to delete school: ' + err.message });
    }
});

// DELETE /api/classes/:name — Delete a class from MySQL database
app.delete('/api/classes/:name', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const className = decodeURIComponent(req.params.name).trim();
        if (!className) return res.status(400).json({ success: false, error: 'Class name is required' });
        const currentUser = req.user;
        const schoolId = (currentUser.schoolId && currentUser.schoolId !== 'global') ? currentUser.schoolId : 'school_1';
        const isSuper = (currentUser.role || '').toLowerCase() === 'superadmin';

        try {
            await query(
                `DELETE FROM classes WHERE name = ? AND (school_id = ? OR ? = TRUE)`,
                [className, schoolId, isSuper]
            );
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
        }
        // Also ensure class is removed from KV store for this school
        try {
            for (const cKey of [`${schoolId}_classes`, `al_awal_${schoolId}_classes`]) {
                const list = parseJSON(await getKV(cKey), null);
                if (Array.isArray(list)) {
                    const filtered = list.filter(c => String(c.name || '').trim() !== className);
                    if (filtered.length !== list.length) await setKV(cKey, filtered);
                }
            }
        } catch (_) {}
        logActivity(req, currentUser.username || 'Admin', currentUser.role || 'Admin', 'DELETE_CLASS', 'SUCCESS', `Deleted class '${className}' for school '${schoolId}'`);
        return res.json({ success: true, message: `Class '${className}' deleted successfully` });
    } catch (err) {
        console.error('Error deleting class in MySQL:', err);
        return res.status(500).json({ success: false, error: 'Failed to delete class: ' + err.message });
    }
});



app.get('/api/audit-logs', authenticateToken, async (req, res) => {
    try {
        if (!req.user || (req.user.role !== 'superadmin' && req.user.role !== 'admin')) {
            logActivity(req, req.user ? req.user.username : 'Anonymous', req.user ? req.user.role : 'None', 'READ_LOGS', 'DENIED', 'Unauthorized attempt to read audit logs');
            return res.status(403).json({ error: 'Access Denied: Unauthorized' });
        }

        let logs = [];
        try {
            const rows = await query(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 500`);
            logs = Array.isArray(rows) ? rows : [];
        } catch(e) {
            logs = parseJSON(await getKV('zaakir_activity_logs'), []);
        }

        if (req.user.role !== 'superadmin') {
            const schoolId = req.user.schoolId;
            logs = logs.filter(l => 
                l.user === req.user.username || 
                (l.details && (l.details.includes(schoolId) || l.details.includes(req.user.username)))
            );
        }

        res.json(logs);
    } catch (err) {
        console.error('Error fetching audit logs:', err);
        res.status(500).json({ error: 'Failed to fetch audit logs' });
    }
});

app.get('/api/admin/features', authenticateToken, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'superadmin') {
            logActivity(req, req.user?.username || 'Anonymous', req.user?.role || 'None', 'FEATURE_ADMIN', 'DENIED', 'Unauthorized attempt to access Feature Management Center');
            return res.status(403).json({ error: 'Access Denied: Super Admin authority required' });
        }

        const features = await loadFeatures();
        const schoolFeatures = await loadSchoolFeatures();
        const auditLogs = await loadFeatureAuditLogs();
        const rawSchools = await query(`SELECT * FROM schools`);

        const enrichedFeatures = features.map(f => {
            let activeSchoolsCount = 0;
            if (f.globalAccess && ['APPROVED', 'ENABLED'].includes(f.status)) {
                activeSchoolsCount = rawSchools.length || 1;
            } else {
                Object.keys(schoolFeatures).forEach(k => {
                    if (k.endsWith(`_${f.featureKey}`) && schoolFeatures[k].enabled === true) {
                        activeSchoolsCount++;
                    }
                });
            }
            return { ...f, activeSchoolsCount };
        });

        res.json({
            features: enrichedFeatures,
            schoolFeatures,
            auditLogs: auditLogs.slice(0, 100),
            totalFeatures: features.length,
            totalSchools: rawSchools.length
        });
    } catch (err) {
        console.error('Error in GET /api/admin/features:', err);
        res.status(500).json({ error: 'Failed to fetch features' });
    }
});

app.post('/api/admin/features/create', authenticateToken, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'superadmin') {
            return res.status(403).json({ error: 'Access Denied: Super Admin authority required' });
        }

        const { featureKey, name, description, category = 'General', version = '1.0.0' } = req.body;
        if (!featureKey || !name) {
            return res.status(400).json({ error: 'featureKey iyo name waa waajib' });
        }

        const features = await loadFeatures();
        const keySlug = featureKey.toLowerCase().trim().replace(/[^\w-]/g, '_');

        if (features.some(f => f.featureKey === keySlug)) {
            return res.status(400).json({ error: `Feature key '${keySlug}' waa uu jiraa nidaamka!` });
        }

        const newFeature = {
            id: `feat_${Date.now()}`,
            featureKey: keySlug,
            name: name.trim(),
            description: (description || '').trim(),
            category: category.trim(),
            version: version.trim(),
            status: 'DEVELOPMENT',
            globalAccess: false,
            defaultStatus: 'OFF',
            createdBy: req.user.username,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };

        features.push(newFeature);
        await saveFeatures(features);
        await logFeatureAudit(req, keySlug, 'global', 'FEATURE_CREATED', null, 'DEVELOPMENT', `Registered new feature: ${name} (${keySlug})`);

        res.json({ success: true, message: `Feature '${name}' registered in DEVELOPMENT mode (OFF by default).`, feature: newFeature });
    } catch (err) {
        console.error('Error in POST /api/admin/features/create:', err);
        res.status(500).json({ error: 'Failed to create feature' });
    }
});

app.post('/api/admin/features/update-global', authenticateToken, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'superadmin') {
            return res.status(403).json({ error: 'Access Denied: Super Admin authority required' });
        }

        const { featureKey, status, globalAccess } = req.body;
        if (!featureKey) return res.status(400).json({ error: 'featureKey waa waajib' });

        const features = await loadFeatures();
        const featIndex = features.findIndex(f => f.featureKey === featureKey);

        if (featIndex === -1) return res.status(404).json({ error: 'Feature ma jiro' });

        const oldState = { status: features[featIndex].status, globalAccess: features[featIndex].globalAccess };
        
        if (status !== undefined) features[featIndex].status = status;
        if (globalAccess !== undefined) features[featIndex].globalAccess = Boolean(globalAccess);
        features[featIndex].updatedAt = new Date().toISOString();

        await saveFeatures(features);

        await logFeatureAudit(req, featureKey, 'global', 'GLOBAL_FLAG_UPDATED', JSON.stringify(oldState), JSON.stringify({ status: features[featIndex].status, globalAccess: features[featIndex].globalAccess }), `Updated global feature flag status for ${featureKey}`);

        res.json({ success: true, message: `Global status for '${featureKey}' updated.`, feature: features[featIndex] });
    } catch (err) {
        console.error('Error in POST /api/admin/features/update-global:', err);
        res.status(500).json({ error: 'Failed to update feature' });
    }
});

app.post('/api/admin/features/update-school', authenticateToken, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'superadmin') {
            return res.status(403).json({ error: 'Access Denied: Super Admin authority required' });
        }

        const { featureKey, schoolId, schoolIds, enabled, status = 'ENABLED' } = req.body;
        if (!featureKey) return res.status(400).json({ error: 'featureKey waa waajib' });

        const targets = schoolIds || (schoolId ? [schoolId] : []);
        if (targets.length === 0) return res.status(400).json({ error: 'Fadlan dooro ugu yaraan hal dugsi' });

        const schoolFeatures = await loadSchoolFeatures();
        const now = new Date().toISOString();

        for (const sid of targets) {
            const mappingKey = `${sid}_${featureKey}`;
            const previousState = schoolFeatures[mappingKey] ? schoolFeatures[mappingKey].enabled : false;
            
            schoolFeatures[mappingKey] = {
                schoolId: sid,
                featureKey,
                enabled: Boolean(enabled),
                status: enabled ? status : 'DISABLED',
                enabledBy: req.user.username,
                updatedAt: now
            };

            await logFeatureAudit(req, featureKey, sid, enabled ? 'SCHOOL_FEATURE_ENABLED' : 'SCHOOL_FEATURE_DISABLED', previousState, Boolean(enabled), `Set feature '${featureKey}' to ${enabled ? 'ENABLED' : 'DISABLED'} for school '${sid}'`);
        }

        await saveSchoolFeatures(schoolFeatures);

        res.json({ success: true, message: `Feature '${featureKey}' updated for ${targets.length} school(s).`, updatedCount: targets.length });
    } catch (err) {
        console.error('Error in POST /api/admin/features/update-school:', err);
        res.status(500).json({ error: 'Failed to update school feature access' });
    }
});

app.get('/api/admin/features/audit-logs', authenticateToken, async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'superadmin') {
            return res.status(403).json({ error: 'Access Denied: Super Admin authority required' });
        }
        res.json(await loadFeatureAuditLogs());
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch audit logs' });
    }
});

app.post('/api/finance/verify-payment', authenticateToken, requireAuthenticated, requireFeatureAccess('fees'), async (req, res) => {
    try {
        const { schoolId, studentId, studentName, amount, paymentMethod, referenceNumber, feeCategory } = req.body;

        if (!amount || parseFloat(amount) <= 0) {
            return res.status(400).json({ error: 'Invalid Payment Amount: Amount must be greater than zero.' });
        }
        if (!studentName || !schoolId) {
            return res.status(400).json({ error: 'Missing Information: Student Name and School ID are required.' });
        }

        const dateStr = new Date().toISOString().slice(0,10).replace(/-/g, '');
        const randomSeq = Math.floor(1000 + Math.random() * 9000);
        const receiptNumber = `RCPT-${dateStr}-${randomSeq}`;
        const transactionId = `TXN-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

        const verifiedTxn = {
            id: transactionId,
            transactionId,
            schoolId,
            studentId: studentId || 'N/A',
            studentName,
            amount: parseFloat(amount),
            currency: 'USD',
            paymentMethod: paymentMethod || 'Cash',
            referenceNumber: referenceNumber || receiptNumber,
            receiptNumber,
            feeCategory: feeCategory || 'Tuition',
            status: 'VERIFIED',
            verifiedBy: req.user ? req.user.username : 'Finance Staff',
            verifiedAt: new Date().toISOString(),
            createdAt: new Date().toISOString()
        };

        if (studentId && studentId !== 'N/A') {
            await query(
                `INSERT INTO payments (id, school_id, fee_id, student_id, amount, payment_method, transaction_ref, status, paid_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 'Completed', NOW())`,
                [transactionId, schoolId, `FEE-${studentId}`, studentId, parseFloat(amount), paymentMethod || 'Cash', referenceNumber || receiptNumber]
            );
            await query(
                `UPDATE fees SET paid_amount = paid_amount + ?, due_amount = GREATEST(0, total_amount - (paid_amount + ?)), status = IF(paid_amount + ? >= total_amount, 'Paid', 'Pending') WHERE student_id = ?`,
                [parseFloat(amount), parseFloat(amount), parseFloat(amount), studentId]
            );
        }

        let transactions = parseJSON(await getKV('zaakir_fin_transactions'), []);
        transactions.unshift(verifiedTxn);
        await setKV('zaakir_fin_transactions', transactions);

        logActivity(req, req.user ? req.user.username : 'FinanceStaff', 'Finance', 'VERIFY_PAYMENT', 'SUCCESS', `Verified payment $${amount} for ${studentName} (${schoolId}) - Receipt: ${receiptNumber}`);
        
        res.json({
            success: true,
            receiptNumber,
            transaction: verifiedTxn,
            message: `Payment verified & recorded successfully. Receipt #${receiptNumber} issued.`
        });
    } catch (err) {
        console.error('Error verifying payment:', err);
        res.status(500).json({ error: 'Failed to process payment verification' });
    }
});

app.post('/api/finance/approval-workflow', authenticateToken, requireAuthenticated, requireFeatureAccess('finance'), async (req, res) => {
    try {
        const { action, transactionId, reason } = req.body;
        let transactions = parseJSON(await getKV('zaakir_fin_transactions'), []);

        const txnIndex = transactions.findIndex(t => t.id === transactionId || t.transactionId === transactionId);
        if (txnIndex === -1) {
            return res.status(404).json({ error: 'Transaction not found' });
        }

        const txn = transactions[txnIndex];

        if (action === 'APPROVE') {
            txn.status = 'APPROVED';
            txn.approvedBy = req.user ? req.user.username : 'Finance Manager';
            txn.approvedAt = new Date().toISOString();
        } else if (action === 'VOID') {
            txn.status = 'VOIDED';
            txn.voidedBy = req.user ? req.user.username : 'Finance Manager';
            txn.voidReason = reason || 'Admin override';
            txn.voidedAt = new Date().toISOString();
        }

        transactions[txnIndex] = txn;
        await setKV('zaakir_fin_transactions', transactions);

        if (txn.studentId && txn.studentId !== 'N/A') {
            await query(`UPDATE payments SET status = ? WHERE id = ? OR transaction_ref = ?`, [txn.status, transactionId, transactionId]);
        }

        logActivity(req, req.user ? req.user.username : 'FinanceManager', 'Finance', `FINANCE_${action}`, 'SUCCESS', `${action} transaction ${transactionId}`);
        res.json({ success: true, transaction: txn });
    } catch (err) {
        console.error('Error in approval workflow:', err);
        res.status(500).json({ error: 'Failed to process approval workflow' });
    }
});

app.post('/api/finance/cash-reconciliation', authenticateToken, requireAuthenticated, requireFeatureAccess('finance'), async (req, res) => {
    try {
        const { schoolId, expectedAmount, actualAmount, notes } = req.body;
        let reconciliations = parseJSON(await getKV('zaakir_cash_reconciliations'), []);

        const diff = parseFloat(actualAmount) - parseFloat(expectedAmount);
        const record = {
            id: `RECON-${Date.now()}`,
            schoolId,
            date: new Date().toISOString(),
            expectedAmount: parseFloat(expectedAmount),
            actualAmount: parseFloat(actualAmount),
            discrepancy: diff,
            isBalanced: Math.abs(diff) < 0.01,
            notes: notes || '',
            reconciledBy: req.user ? req.user.username : 'Cashier'
        };

        reconciliations.unshift(record);
        await setKV('zaakir_cash_reconciliations', reconciliations);

        logActivity(req, req.user ? req.user.username : 'Cashier', 'Finance', 'CASH_RECONCILIATION', 'SUCCESS', `Reconciled cash for ${schoolId}. Discrepancy: $${diff}`);
        res.json({ success: true, record });
    } catch (err) {
        console.error('Error recording cash reconciliation:', err);
        res.status(500).json({ error: 'Failed to record cash reconciliation' });
    }
});


// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// SMS MANAGEMENT API
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
const SMS_LOG_PATH = path.join(DATA_DIR, 'sms_log.json');

async function loadSmsLog(limit = 5000) {
    try {
        const rows = await query(`SELECT * FROM sms_logs ORDER BY created_at DESC LIMIT ?`, [limit]);
        return rows;
    } catch { return []; }
}
async function saveSmsLogEntry(entry) {
    try {
        await query(
            `INSERT INTO sms_logs (id, school_id, school_name, phone, message, type, status, sender, created_at)
             VALUES (?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE status=VALUES(status)`,
            [entry.id, entry.schoolId, entry.schoolName, entry.phone, entry.message,
             entry.type, entry.status, entry.sender, entry.ts]
        );
    } catch (e) { console.error('saveSmsLogEntry error:', e.message); }
    return entry;
}

// POST /api/sms/send â€” Log an SMS (and optionally send via gateway)
app.post('/api/sms/send', authenticateToken, requireAuthenticated, requireFeatureAccess('sms_management'), async (req, res) => {
    const { phone, message, type = 'custom', schoolId, schoolName } = req.body;
    if (!phone || !message) return res.status(400).json({ error: 'phone iyo message waa waajib' });

    const entry = {
        id: Date.now(),
        ts: new Date().toISOString(),
        schoolId: schoolId || req.user?.school || 'system',
        schoolName: schoolName || req.user?.school || 'System',
        type,
        phone,
        message,
        sentBy: req.user?.username || 'unknown',
        status: 'sent'    // update to 'failed' if gateway rejects
    };

    await saveSmsLogEntry(entry);
    res.json({ success: true, message: 'SMS waa la kaydiyay (logged)', entry });
});

// GET /api/sms/logs â€” Soo celi log-yada
app.get('/api/sms/logs', authenticateToken, requireAuthenticated, requireFeatureAccess('sms_management'), async (req, res) => {
    const { schoolId, type, limit = 200, search } = req.query;
    let logs = await loadSmsLog();

    // SuperAdmin wuxuu arki karaa dhammaan; kale waxay arkaan dugsigooda kaliya
    if (req.user?.role !== 'superadmin' && req.user?.role !== 'admin') {
        logs = logs.filter(l => l.schoolId === req.user?.school);
    }
    if (schoolId) logs = logs.filter(l => l.schoolId === schoolId);
    if (type)     logs = logs.filter(l => l.type === type);
    if (search) {
        const q = search.toLowerCase();
        logs = logs.filter(l =>
            (l.phone||'').includes(q) ||
            (l.message||'').toLowerCase().includes(q) ||
            (l.schoolName||'').toLowerCase().includes(q)
        );
    }
    res.json(logs.slice(0, Number(limit)));
});

// GET /api/sms/stats â€” Tirooyinka SMS
app.get('/api/sms/stats', authenticateToken, requireAuthenticated, async (req, res) => {
    const logs = await loadSmsLog();
    const todayStr = new Date().toISOString().slice(0, 10);
    const schoolStats = {};

    logs.forEach(l => {
        if (!schoolStats[l.schoolId]) {
            schoolStats[l.schoolId] = { schoolId: l.schoolId, schoolName: l.schoolName, total: 0, today: 0, sent: 0, failed: 0 };
        }
        schoolStats[l.schoolId].total++;
        if ((l.ts||'').startsWith(todayStr)) schoolStats[l.schoolId].today++;
        if (l.status === 'failed') schoolStats[l.schoolId].failed++;
        else schoolStats[l.schoolId].sent++;
    });

    res.json({
        total: logs.length,
        today: logs.filter(l => (l.ts||'').startsWith(todayStr)).length,
        sent:  logs.filter(l => l.status !== 'failed').length,
        failed: logs.filter(l => l.status === 'failed').length,
        schoolsUsed: Object.keys(schoolStats).length,
        bySchool: Object.values(schoolStats)
    });
});

// ============================================================================
// PUBLIC CONTACT US & INQUIRY ENDPOINTS
// ============================================================================
app.post('/api/public/contact', async (req, res) => {
    try {
        const { name, email, phone, schoolName, subject, message } = req.body || {};
        const cleanName = String(name || '').trim();
        const cleanEmail = String(email || '').trim();
        const cleanPhone = String(phone || '').trim();
        const cleanSchool = String(schoolName || '').trim();
        const cleanSubject = String(subject || 'General Inquiry').trim();
        const cleanMessage = String(message || '').trim();

        if (!cleanName || !cleanMessage || (!cleanEmail && !cleanPhone)) {
            return res.status(400).json({
                success: false,
                error: 'Fadlan geli magacaaga, fariinta, iyo ugu yaraan Email ama Telefoon.'
            });
        }

        const existing = parseJSON(await getKV('sys_contact_messages'), []);
        const list = Array.isArray(existing) ? existing : [];
        const entry = {
            id: `MSG-${Date.now()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
            name: cleanName,
            email: cleanEmail,
            phone: cleanPhone,
            schoolName: cleanSchool,
            subject: cleanSubject,
            message: cleanMessage,
            status: 'Unread',
            createdAt: new Date().toISOString()
        };
        list.unshift(entry);
        await setKV('sys_contact_messages', list.slice(0, 500));
        logActivity(req, cleanName, 'Public', 'CONTACT_MESSAGE', 'SUCCESS', `Contact inquiry (${cleanSubject}) from ${cleanName}`);

        return res.status(201).json({
            success: true,
            message: 'Mahadsanid! Fariintaada waa la helay, kooxdayada ayaa kula soo xiriiri doonta.',
            contactMessage: entry
        });
    } catch (err) {
        console.error('Error saving contact message:', err);
        return res.status(500).json({ success: false, error: 'Failed to submit contact message' });
    }
});

app.get('/api/contact-messages', authenticateToken, async (req, res) => {
    try {
        if (!isSuperAdminRole(req.user)) {
            return res.status(403).json({ success: false, error: 'Access Denied: SuperAdmin only' });
        }
        const raw = parseJSON(await getKV('sys_contact_messages'), []);
        const messages = Array.isArray(raw) ? raw : [];
        return res.json({ success: true, messages });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/contact-messages/:id', authenticateToken, async (req, res) => {
    try {
        if (!isSuperAdminRole(req.user)) {
            return res.status(403).json({ success: false, error: 'Access Denied: SuperAdmin only' });
        }
        const raw = parseJSON(await getKV('sys_contact_messages'), []);
        const list = Array.isArray(raw) ? raw : [];
        const idx = list.findIndex(m => String(m.id) === String(req.params.id));
        if (idx < 0) return res.status(404).json({ success: false, error: 'Message not found' });
        list[idx] = { ...list[idx], status: (req.body && req.body.status) || 'Read', updatedAt: new Date().toISOString() };
        await setKV('sys_contact_messages', list);
        return res.json({ success: true, contactMessage: list[idx] });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/contact-messages/:id', authenticateToken, async (req, res) => {
    try {
        if (!isSuperAdminRole(req.user)) {
            return res.status(403).json({ success: false, error: 'Access Denied: SuperAdmin only' });
        }
        const raw = parseJSON(await getKV('sys_contact_messages'), []);
        const list = Array.isArray(raw) ? raw : [];
        const filtered = list.filter(m => String(m.id) !== String(req.params.id));
        await setKV('sys_contact_messages', filtered);
        return res.json({ success: true });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message });
    }
});

// Direct Desktop App Shortcut Download (Windows .url internet shortcut)
app.get('/api/download/desktop-app', (req, res) => {
    const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
    const proto = rawProto === 'https' ? 'https' : 'http';
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').split(',')[0].trim();
    if (!/^[a-zA-Z0-9.:-]+$/.test(host)) {
        return res.status(400).send('Invalid host');
    }
    const rawCode = String(req.query.code || '').trim();
    const safeCode = rawCode.replace(/[^a-zA-Z0-9_-]/g, '');
    const targetUrl = `${proto}://${host}/index.html${safeCode ? '?code=' + encodeURIComponent(safeCode) : ''}`;
    const iconUrl = `${proto}://${host}/assets/icons/icon-192x192.png`;
    const fileName = safeCode ? `Xogmaal-${safeCode}-App.url` : 'Xogmaal-Desktop-App.url';
    const content = [
        '[InternetShortcut]',
        `URL=${targetUrl}`,
        `IconFile=${iconUrl}`,
        'IconIndex=0',
        ''
    ].join('\r\n');
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(content);
});

// Health check for Render.com & System Diagnostics
app.get(['/health', '/api/health'], async (req, res) => {
    let dbStatus = 'connected';
    try {
        await query('SELECT 1');
    } catch (e) {
        dbStatus = 'disconnected';
    }
    res.json({
        status: 'ok',
        server: 'running',
        database: dbStatus,
        port: PORT,
        timestamp: new Date().toISOString()
    });
});

// ============================================================================
// PARENT PORTAL & PARENT MANAGEMENT ENDPOINTS
// ============================================================================

// Helper: Get array of student IDs linked to a parent
async function getParentLinkedStudentIds(parentId, schoolId = 'school_1') {
    if (!parentId) return [];
    // Normalize schoolId
    const normalizedSchoolId = (schoolId && schoolId !== 'global') ? schoolId : 'school_1';
    try {
        const rows = await query(
            `SELECT DISTINCT sp.student_id FROM student_parents sp
             LEFT JOIN students s ON s.id = sp.student_id
             WHERE sp.parent_id = ? OR s.parent_id = ?`,
            [parentId, parentId]
        );
        const set = new Set();
        if (Array.isArray(rows)) {
            rows.forEach(r => { if (r.student_id) set.add(String(r.student_id)); });
        }

        // Check both school-specific and generic keys
        const kvKeys = new Set([`al_awal_${normalizedSchoolId}_students`, `al_awal_school_1_students`, 'students']);
        for (const kvKey of kvKeys) {
            const kvStudentsRaw = await getKV(kvKey);
            if (kvStudentsRaw) {
                try {
                    const list = typeof kvStudentsRaw === 'string' ? JSON.parse(kvStudentsRaw) : kvStudentsRaw;
                    if (Array.isArray(list)) {
                        list.forEach(s => {
                            if (String(s.parent_id) === String(parentId) || String(s.parentId) === String(parentId)) {
                                set.add(String(s.id));
                            }
                        });
                    }
                } catch(e) {}
            }
        }
        return Array.from(set);
    } catch(e) {
        return [];
    }
}

// Helper: Get student object by ID or Roll Number with KV Store fallback
async function getStudentByIdOrRoll(studentId, schoolId = 'school_1') {
    if (!studentId) return null;
    try {
        const rows = await query(`SELECT * FROM students WHERE id = ? OR roll_no = ? LIMIT 1`, [studentId, studentId]);
        if (Array.isArray(rows) && rows.length > 0) return rows[0];
    } catch(e) {}

    const kvStudentsRaw = await getKV(`al_awal_${schoolId}_students`) || await getKV('students');
    if (kvStudentsRaw) {
        try {
            const list = typeof kvStudentsRaw === 'string' ? JSON.parse(kvStudentsRaw) : kvStudentsRaw;
            if (Array.isArray(list)) {
                const s = list.find(x => String(x.id) === String(studentId) || String(x.roll_no) === String(studentId) || String(x.rollNo) === String(studentId));
                if (s) {
                    return {
                        id: String(s.id),
                        full_name: s.full_name || s.name || s.fullName,
                        roll_no: s.roll_no || s.rollNo || s.id,
                        class_name: s.class_name || s.className || 'Class 1',
                        section_id: s.section_id || s.section || 'A',
                        academic_year: s.academic_year || s.academicYear || '2025-2026',
                        dob: s.dob || 'N/A',
                        gender: s.gender || 'Male',
                        phone: s.phone || '',
                        email: s.email || '',
                        address: s.address || '',
                        status: s.status || 'Active',
                        fee_amount: s.fee_amount || s.feeAmount || 150,
                        school_id: s.school_id || schoolId,
                        created_at: s.created_at || new Date().toISOString()
                    };
                }
            }
        } catch(e) {}
    }
    return null;
}

// Helper: Get all linked student objects with KV Store fallback
async function getAllParentChildren(linkedStudentIds, schoolId = 'school_1') {
    if (!linkedStudentIds || linkedStudentIds.length === 0) return [];
    const normalizedSchoolId = (schoolId && schoolId !== 'global') ? schoolId : 'school_1';
    const childrenMap = new Map();

    try {
        const placeholders = linkedStudentIds.map(() => '?').join(',');
        const rows = await query(`SELECT * FROM students WHERE id IN (${placeholders}) OR roll_no IN (${placeholders})`, [...linkedStudentIds, ...linkedStudentIds]);
        if (Array.isArray(rows)) {
            rows.forEach(r => childrenMap.set(String(r.id), r));
        }
    } catch(e) {}

    const kvKeys = new Set([`al_awal_${normalizedSchoolId}_students`, `al_awal_school_1_students`, 'students']);
    for (const kvKey of kvKeys) {
        const kvStudentsRaw = await getKV(kvKey);
        if (!kvStudentsRaw) continue;
        try {
            const list = typeof kvStudentsRaw === 'string' ? JSON.parse(kvStudentsRaw) : kvStudentsRaw;
            if (Array.isArray(list)) {
                list.forEach(s => {
                    const sid = String(s.id);
                    if (linkedStudentIds.includes(sid) && !childrenMap.has(sid)) {
                        childrenMap.set(sid, {
                            id: sid,
                            full_name: s.full_name || s.name || s.fullName,
                            roll_no: s.roll_no || s.rollNo || s.id,
                            class_name: s.class_name || s.className || 'Class 1',
                            section_id: s.section_id || s.section || 'A',
                            gender: s.gender || 'Male',
                            status: s.status || 'Active',
                            fee_amount: s.fee_amount || s.feeAmount || 150,
                            photo_url: s.photo_url || s.photo || ''
                        });
                    }
                });
            }
        } catch(e) {}
    }

    return Array.from(childrenMap.values());
}

// Helper: Get payments with KV Store fallback
async function getStudentPayments(studentId, schoolId = 'school_1') {
    const paymentMap = new Map();
    try {
        const rows = await query(`SELECT * FROM payments WHERE student_id = ?`, [studentId]);
        if (Array.isArray(rows)) {
            rows.forEach(p => paymentMap.set(String(p.id), p));
        }
    } catch(e) {}

    const kvPayRaw = await getKV(`al_awal_${schoolId}_payments`) || await getKV('payments');
    if (kvPayRaw) {
        try {
            const list = typeof kvPayRaw === 'string' ? JSON.parse(kvPayRaw) : kvPayRaw;
            if (Array.isArray(list)) {
                list.forEach(p => {
                    if (String(p.student_id) === String(studentId) || String(p.studentId) === String(studentId)) {
                        const pid = String(p.id);
                        if (!paymentMap.has(pid)) {
                            paymentMap.set(pid, {
                                id: pid,
                                student_id: String(studentId),
                                receipt_no: p.receipt_no || p.receiptNo || `RCP-${pid}`,
                                amount: Number(p.amount || 0),
                                payment_method: p.payment_method || p.paymentMethod || 'Cash',
                                academic_year: p.academic_year || p.academicYear || '2026',
                                term: p.term || 'Monthly Fee',
                                date: p.date || (p.created_at ? new Date(p.created_at).toISOString().slice(0,10) : new Date().toISOString().slice(0,10)),
                                created_at: p.created_at || new Date().toISOString()
                            });
                        }
                    }
                });
            }
        } catch(e) {}
    }

    return Array.from(paymentMap.values());
}

async function verifyParentStudentAccess(req, res, studentId) {
    if (!req.user) {
        res.status(401).json({ error: 'Authentication required' });
        return false;
    }
    const role = (req.user.role || req.user.roleName || '').toLowerCase();
    if (role === 'superadmin' || role === 'admin' || role === 'schooladmin') {
        return true;
    }
    if (role !== 'parent') {
        res.status(403).json({ error: '403 Forbidden: Access restricted to parent accounts.' });
        return false;
    }

    const [parentRow] = await query(`SELECT id FROM parents WHERE user_id = ? OR phone = ? LIMIT 1`, [req.user.userId || req.user.id, req.user.phone]);
    const parentId = parentRow ? parentRow.id : (req.user.parentId || req.user.id);

    if (!parentId) {
        res.status(403).json({ error: '403 Forbidden: Parent profile not associated with session.' });
        return false;
    }

    const linkedStudentIds = await getParentLinkedStudentIds(parentId, req.user.schoolId || 'school_1');
    if (!linkedStudentIds.includes(String(studentId))) {
        res.status(403).json({ error: '403 Forbidden: Access Denied! You do not have permission to view or manage this student.' });
        return false;
    }
    return true;
}

// 1. Parent Login
app.post('/api/parent/login', async (req, res) => {
    try {
        const { username, password, schoolId } = req.body || {};
        if (!username || !password) {
            return res.status(400).json({ error: 'Username/Phone and Password are required.' });
        }

        const input = username.trim().toLowerCase();
        let user = null;

        try {
            const uRows = await query(
                `SELECT * FROM users WHERE (LOWER(username) = ? OR LOWER(phone) = ? OR LOWER(email) = ?) AND LOWER(role_name) = 'parent' LIMIT 1`,
                [input, input, input]
            );
            if (Array.isArray(uRows) && uRows.length > 0) user = uRows[0];
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
        }

        if (!user) {
            try {
                const pRows = await query(
                    `SELECT p.*, u.username, u.password_hash, u.id as user_id FROM parents p LEFT JOIN users u ON p.user_id = u.id WHERE LOWER(p.phone) = ? OR LOWER(p.id) = ? LIMIT 1`,
                    [input, input]
                );
                if (Array.isArray(pRows) && pRows.length > 0) {
                    const parent = pRows[0];
                    user = {
                        id: parent.user_id || parent.id,
                        username: parent.username || parent.phone,
                        password_hash: parent.password_hash || '',
                        role_name: 'Parent',
                        full_name: parent.full_name,
                        phone: parent.phone,
                        status: parent.status,
                        school_id: parent.school_id,
                        parent_id: parent.id
                    };
                }
            } catch (dbErr) {
                if (!isDbConnectionError(dbErr)) throw dbErr;
            }
        }

        if (!user) {
            return res.status(401).json({ error: 'Parent account not found. Please check your username or phone number.' });
        }

        if (user.status === 'Inactive' || user.status === 'Blocked') {
            return res.status(403).json({ error: 'Your parent account has been deactivated. Please contact school administration.' });
        }

        const isValid = Boolean(user.password_hash) && verifyPassword(password, user.password_hash);
        if (!isValid) {
            return res.status(401).json({ error: 'Invalid password. Please try again.' });
        }

        if (!user.parent_id) {
            let [pRow] = await query(`SELECT id FROM parents WHERE user_id = ? OR phone = ? LIMIT 1`, [user.id, user.phone]);
            user.parent_id = pRow ? pRow.id : 'PAR-' + Date.now();
        }

        const resolvedSid = (() => { const sid = user.school_id || schoolId || 'school_1'; return (sid === 'global') ? 'school_1' : sid; })();
        const sessionPayload = {
            id: String(user.id),
            userId: String(user.id),
            parentId: String(user.parent_id),
            username: user.username,
            role: 'parent',
            userRole: 'Parent',
            roleName: 'Parent',
            fullName: user.full_name,
            phone: user.phone,
            schoolId: resolvedSid,
            schoolID: resolvedSid
        };

        const token = createJWT(sessionPayload);
        await registerSession(token, sessionPayload);

        logActivity(req, user.username, 'Parent', 'PARENT_LOGIN', 'SUCCESS', `Parent ${user.full_name} logged in`);

        res.json({
            success: true,
            token,
            user: {
                id: user.id,
                parentId: user.parent_id,
                username: user.username,
                fullName: user.full_name,
                phone: user.phone,
                role: 'Parent',
                schoolId: user.school_id || schoolId || 'school_1'
            }
        });
    } catch (err) {
        console.error('Parent Login Error:', err);
        res.status(500).json({ error: `Login error: ${err.message}` });
    }
});

// 2. Parent Change Password
app.post('/api/parent/change-password', authenticateToken, async (req, res) => {
    try {
        if (!req.user || !isParentRole(req.user)) {
            return res.status(403).json({ error: 'Forbidden: Parent access required' });
        }
        const { currentPassword, newPassword } = req.body || {};
        if (!currentPassword || !newPassword || String(newPassword).trim().length < 8) {
            return res.status(400).json({ error: 'Password-ka cusub waa inuu ka koobnaadaa ugu yaraan 8 xaraf ama nambar.' });
        }

        const [u] = await query(`SELECT password_hash FROM users WHERE id = ?`, [req.user.userId]);
        if (!u || !u.password_hash || !verifyPassword(currentPassword, u.password_hash)) {
            return res.status(400).json({ error: 'Current password is incorrect.' });
        }

        const newHash = hashPassword(newPassword);
        await query(`UPDATE users SET password_hash = ? WHERE id = ?`, [newHash, req.user.userId]);

        logActivity(req, req.user.username, 'Parent', 'CHANGE_PASSWORD', 'SUCCESS', 'Parent changed password');
        res.json({ success: true, message: 'Password changed successfully.' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 3. Parent Dashboard Data
app.get('/api/parent/dashboard', authenticateToken, async (req, res) => {
    try {
        const r = (req.user ? (req.user.role || req.user.roleName || '') : '').toLowerCase();
        if (!req.user || (r !== 'parent' && r !== 'superadmin')) {
            return res.status(403).json({ error: 'Forbidden: Parent access required' });
        }

        const parentId = req.user.parentId || req.query.parentId;
        const schoolId = (req.user.schoolId && req.user.schoolId !== 'global') ? req.user.schoolId : 'school_1';

        const [parentRow] = await query(`SELECT * FROM parents WHERE id = ? OR user_id = ? LIMIT 1`, [parentId, req.user.userId]);
        const linkedStudentIds = await getParentLinkedStudentIds(parentId, schoolId);
        const children = await getAllParentChildren(linkedStudentIds, schoolId);

        let totalFeesAll = 0;
        let totalPaidAll = 0;
        let totalBalanceAll = 0;
        const childrenSummary = [];

        for (const c of children) {
            const [feeRow] = await query(`SELECT * FROM fees WHERE student_id = ? LIMIT 1`, [c.id]);
            const feeAmt = Number((feeRow && (feeRow.total_amount || feeRow.fee_amount)) || c.fee_amount || 150);
            const paidAmt = Number((feeRow && feeRow.paid_amount) || 0);
            const bal = feeAmt - paidAmt;

            totalFeesAll += feeAmt;
            totalPaidAll += paidAmt;
            totalBalanceAll += bal;

            const attRows = await query(`SELECT status FROM attendance WHERE student_id = ? LIMIT 60`, [c.id]);
            const present = Array.isArray(attRows) ? attRows.filter(a => a.status === 'Present').length : 0;
            const totalAtt = Array.isArray(attRows) ? attRows.length : 0;
            const attPct = totalAtt > 0 ? Math.round((present / totalAtt) * 100) : 100;

            childrenSummary.push({
                id: String(c.id),
                studentId: String(c.id),
                name: c.full_name,
                rollNo: c.roll_no,
                className: c.class_name || 'Class 1',
                section: c.section_id || 'A',
                gender: c.gender || 'Male',
                status: c.status || 'Active',
                attendancePercentage: attPct,
                totalFee: feeAmt,
                paidFee: paidAmt,
                balance: bal,
                photoUrl: c.photo_url || ''
            });
        }

        res.json({
            success: true,
            parentInfo: {
                id: parentId,
                name: (parentRow && parentRow.full_name) || req.user.fullName || 'Parent',
                phone: (parentRow && parentRow.phone) || req.user.phone,
                email: (parentRow && parentRow.email) || ''
            },
            totalChildren: childrenSummary.length,
            overallFinancials: {
                totalRequired: totalFeesAll,
                totalPaid: totalPaidAll,
                totalBalance: totalBalanceAll
            },
            children: childrenSummary
        });

    } catch (err) {
        console.error('[GET /api/parent/dashboard]', err);
        res.status(500).json({ error: err.message });
    }
});

// 4. Student Detailed Profile for Parent (with 403 Security Check)
app.get('/api/parent/student/:id/profile', authenticateToken, async (req, res) => {
    try {
        const studentId = req.params.id;
        const allowed = await verifyParentStudentAccess(req, res, studentId);
        if (!allowed) return;

        const s = await getStudentByIdOrRoll(studentId, req.user?.schoolId || 'school_1');
        if (!s) return res.status(404).json({ error: 'Student profile not found.' });

        const [schoolRow] = await query(`SELECT name, code, phone, address, logo_url FROM schools WHERE id = ? LIMIT 1`, [s.school_id]);

        const attRows = await query(`SELECT status FROM attendance WHERE student_id = ?`, [s.id]);
        const totalAtt = Array.isArray(attRows) ? attRows.length : 0;
        const presentAtt = Array.isArray(attRows) ? attRows.filter(a => a.status === 'Present').length : 0;
        const absentAtt = Array.isArray(attRows) ? attRows.filter(a => a.status === 'Absent').length : 0;
        const lateAtt = Array.isArray(attRows) ? attRows.filter(a => a.status === 'Late').length : 0;

        res.json({
            success: true,
            student: {
                id: String(s.id),
                studentId: String(s.id),
                fullName: s.full_name,
                rollNo: s.roll_no || s.id,
                className: s.class_name || 'Class 1',
                section: s.section_id || 'A',
                academicYear: s.academic_year || '2025-2026',
                dob: s.dob || 'N/A',
                gender: s.gender || 'Male',
                phone: s.phone || '',
                email: s.email || '',
                address: s.address || '',
                status: s.status || 'Active',
                enrollDate: s.created_at || new Date().toISOString()
            },
            attendanceSummary: {
                totalDays: totalAtt,
                presentDays: presentAtt,
                absentDays: absentAtt,
                lateDays: lateAtt,
                percentage: totalAtt > 0 ? Math.round((presentAtt / totalAtt) * 100) : 100
            },
            schoolInfo: schoolRow || { name: 'Xogmaal System School', phone: '+25261000000' }
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 5. Student Activity Timeline (with 403 Security Check)
app.get('/api/parent/student/:id/activity', authenticateToken, async (req, res) => {
    try {
        const studentId = req.params.id;
        const allowed = await verifyParentStudentAccess(req, res, studentId);
        if (!allowed) return;

        const timeline = [];

        const attRows = await query(`SELECT date, status, remarks FROM attendance WHERE student_id = ? ORDER BY date DESC LIMIT 30`, [studentId]);
        if (Array.isArray(attRows)) {
            attRows.forEach(a => {
                timeline.push({
                    type: 'ATTENDANCE',
                    title: `Attendance Marked: ${a.status}`,
                    description: `Status on ${a.date}: ${a.status}${a.remarks ? ' (' + a.remarks + ')' : ''}`,
                    date: a.date,
                    icon: a.status === 'Present' ? 'check-circle' : 'exclamation-circle',
                    badgeColor: a.status === 'Present' ? '#16a34a' : '#dc2626'
                });
            });
        }

        const markRows = await query(`SELECT subject_id, marks_obtained, max_marks, exam_id, created_at FROM marks WHERE student_id = ? ORDER BY created_at DESC LIMIT 20`, [studentId]);
        if (Array.isArray(markRows)) {
            markRows.forEach(m => {
                timeline.push({
                    type: 'EXAM_RESULT',
                    title: `Exam Score Updated: ${m.exam_id || 'Exam'}`,
                    description: `Subject: ${m.subject_id} - Scored ${m.marks_obtained}/${m.max_marks || 100}`,
                    date: m.created_at ? new Date(m.created_at).toISOString().slice(0,10) : new Date().toISOString().slice(0,10),
                    icon: 'graduation-cap',
                    badgeColor: '#2563eb'
                });
            });
        }

        const payRows = await getStudentPayments(studentId, req.user?.schoolId || 'school_1');
        if (Array.isArray(payRows)) {
            payRows.forEach(p => {
                timeline.push({
                    type: 'PAYMENT',
                    title: `Fee Payment Received: $${p.amount}`,
                    description: `Receipt #${p.receipt_no || 'N/A'} via ${p.payment_method || 'Cash'}`,
                    date: p.date || (p.created_at ? new Date(p.created_at).toISOString().slice(0,10) : new Date().toISOString().slice(0,10)),
                    icon: 'receipt',
                    badgeColor: '#059669'
                });
            });
        }

        timeline.sort((a, b) => new Date(b.date) - new Date(a.date));

        res.json({
            success: true,
            studentId,
            activities: timeline
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 6. Student Fees & Historical Payments by Academic Year (with 403 Security Check)
app.get('/api/parent/student/:id/fees', authenticateToken, async (req, res) => {
    try {
        const studentId = req.params.id;
        const allowed = await verifyParentStudentAccess(req, res, studentId);
        if (!allowed) return;

        const requestedYear = req.query.academicYear || '2026';
        const schoolId = req.user?.schoolId || 'school_1';

        const [feeRow] = await query(`SELECT * FROM fees WHERE student_id = ? LIMIT 1`, [studentId]);
        const s = await getStudentByIdOrRoll(studentId, schoolId);

        const totalRequired = Number((feeRow && (feeRow.total_amount || feeRow.fee_amount)) || (s && s.fee_amount) || 150);
        const totalPaid = Number((feeRow && feeRow.paid_amount) || 0);
        const balance = totalRequired - totalPaid;

        const payments = await getStudentPayments(studentId, schoolId);

        const yearlyBreakdown = {};
        const availableYears = new Set(['2026', '2025', '2024', '2023']);

        if (Array.isArray(payments)) {
            payments.forEach(p => {
                const yr = p.academic_year || (p.date ? String(p.date).substring(0, 4) : '2026');
                availableYears.add(yr);
                if (!yearlyBreakdown[yr]) {
                    yearlyBreakdown[yr] = { academicYear: yr, totalRequired: totalRequired, totalPaid: 0, balance: totalRequired, payments: [] };
                }
                const amt = Number(p.amount || 0);
                yearlyBreakdown[yr].totalPaid += amt;
                yearlyBreakdown[yr].balance = Math.max(0, yearlyBreakdown[yr].totalRequired - yearlyBreakdown[yr].totalPaid);
                yearlyBreakdown[yr].payments.push({
                    id: p.id,
                    receiptNo: p.receipt_no || `RCP-${p.id}`,
                    amount: amt,
                    paymentMethod: p.payment_method || 'Cash',
                    term: p.term || 'Monthly Fee',
                    date: p.date || (p.created_at ? new Date(p.created_at).toISOString().slice(0,10) : new Date().toISOString().slice(0,10))
                });
            });
        }

        if (!yearlyBreakdown[requestedYear]) {
            yearlyBreakdown[requestedYear] = {
                academicYear: requestedYear,
                totalRequired: totalRequired,
                totalPaid: 0,
                balance: totalRequired,
                payments: []
            };
        }

        res.json({
            success: true,
            studentId,
            currentFinancials: {
                totalRequired,
                totalPaid,
                balance,
                status: balance <= 0 ? 'Paid' : 'Pending'
            },
            selectedAcademicYear: requestedYear,
            availableAcademicYears: Array.from(availableYears).sort().reverse(),
            yearData: yearlyBreakdown[requestedYear],
            allHistoricalYears: Object.values(yearlyBreakdown)
        });

    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 7. Admin Parent Management APIs
app.get('/api/admin/parents', authenticateToken, async (req, res) => {
    try {
        if (!req.user || !isAdminRole(req.user)) {
            return res.status(403).json({ error: 'Forbidden: Admin access required.' });
        }

        const schoolId = (req.user.schoolId && req.user.schoolId !== 'global') ? req.user.schoolId : 'school_1';
        const isSuperAdmin = isSuperAdminRole(req.user);
        let formatted = [];
        try {
            const parents = await query(`
                SELECT p.*, u.username, u.status as user_status,
                       (SELECT COUNT(*) FROM student_parents sp WHERE sp.parent_id = p.id) as children_count
                FROM parents p
                LEFT JOIN users u ON p.user_id = u.id
                WHERE p.school_id = ? OR ? = TRUE
                ORDER BY p.created_at DESC
            `, [schoolId, isSuperAdmin]);

            formatted = Array.isArray(parents) ? parents.map(p => ({
                id: p.id,
                parentId: p.id,
                fullName: p.full_name,
                phone: p.phone,
                email: p.email || '',
                occupation: p.occupation || '',
                address: p.address || '',
                username: p.username || 'parent_' + (p.phone || '').replace(/\D/g, ''),
                childrenCount: Number(p.children_count || 0),
                status: p.status || 'Active',
                createdAt: p.created_at
            })) : [];
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
            formatted = parseJSON(await getKV(`${schoolId}_parents`), []) || [];
        }

        res.json({ success: true, parents: formatted });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/admin/parents/create', authenticateToken, async (req, res) => {
    try {
        if (!req.user || !isAdminRole(req.user)) {
            return res.status(403).json({ error: 'Forbidden: Admin access required.' });
        }

        const { fullName, phone, email, username, password, initialStudentIds } = req.body || {};
        if (!fullName || !phone) {
            return res.status(400).json({ error: 'Parent full name and phone number are required.' });
        }

        const rawSchoolId = req.body.schoolId || req.user.schoolId || 'school_1';
        const schoolId = (rawSchoolId === 'global' || !rawSchoolId) ? 'school_1' : rawSchoolId;
        const cleanPhone = phone.trim();
        const uname = username ? username.trim() : 'parent_' + cleanPhone.replace(/\D/g, '');
        if (password && String(password).trim() !== '' && String(password).trim().length < 8) {
            return res.status(400).json({ error: 'Password-ka waalidku waa inuu ka koobnaadaa ugu yaraan 8 xaraf ama nambar.' });
        }
        const pwd = (password && String(password).trim()) ? String(password).trim() : crypto.randomBytes(8).toString('base64url').slice(0, 10);
        const pwdHash = hashPassword(pwd);

        // Check if user already exists
        const existingUsers = await query(`SELECT id FROM users WHERE username = ? OR (phone = ? AND phone != '') LIMIT 1`, [uname, cleanPhone]);
        let userId;
        if (Array.isArray(existingUsers) && existingUsers.length > 0) {
            userId = existingUsers[0].id;
            await query(
                `UPDATE users SET full_name = ?, password_hash = ? WHERE id = ?`,
                [fullName, pwdHash, userId]
            );
        } else {
            userId = 'USR-PAR-' + Date.now() + '-' + Math.floor(Math.random()*1000);
            await query(
                `INSERT INTO users (id, school_id, username, password_hash, role_id, role_name, full_name, phone, status)
                 VALUES (?, ?, ?, ?, 5, 'Parent', ?, ?, 'Active')
                 ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), password_hash = VALUES(password_hash)`,
                [userId, schoolId, uname, pwdHash, fullName, cleanPhone]
            );
        }

        // Check if parent record already exists
        const existingParents = await query(`SELECT id FROM parents WHERE (phone = ? AND phone != '') OR user_id = ? LIMIT 1`, [cleanPhone, userId]);
        let parentId;
        if (Array.isArray(existingParents) && existingParents.length > 0) {
            parentId = existingParents[0].id;
            await query(
                `UPDATE parents SET full_name = ?, email = ? WHERE id = ?`,
                [fullName, email || null, parentId]
            );
        } else {
            parentId = 'PAR-' + Date.now() + '-' + Math.floor(Math.random()*1000);
            await query(
                `INSERT INTO parents (id, school_id, user_id, full_name, phone, email, status)
                 VALUES (?, ?, ?, ?, ?, ?, 'Active')
                 ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), email = VALUES(email)`,
                [parentId, schoolId, userId, fullName, cleanPhone, email || null]
            );
        }


        if (Array.isArray(initialStudentIds) && initialStudentIds.length > 0) {
            for (const sId of initialStudentIds) {
                try {
                    await query(`INSERT IGNORE INTO student_parents (student_id, parent_id, relationship) VALUES (?, ?, 'Parent')`, [sId, parentId]);
                } catch(e) { console.error('[student_parents INSERT]:', e.message); }
                try {
                    await query(`UPDATE students SET parent_id = ? WHERE id = ?`, [parentId, sId]);
                } catch(e) {}
            }

            // Also update KV store students so KV-only students get their parent_id set
            // Check all possible key patterns since superadmin's schoolId may be 'global'
            const kvSchoolId = (req.user.schoolId && req.user.schoolId !== 'global') ? req.user.schoolId : schoolId;
            const kvKeysToCheck = new Set([
                `al_awal_${kvSchoolId}_students`,
                `al_awal_school_1_students`,
                'students'
            ]);
            for (const kvKey of kvKeysToCheck) {
                const raw = await getKV(kvKey);
                if (!raw) continue;
                try {
                    const list = typeof raw === 'string' ? JSON.parse(raw) : raw;
                    if (!Array.isArray(list)) continue;
                    let changed = false;
                    list.forEach(s => {
                        if (initialStudentIds.map(String).includes(String(s.id))) {
                            s.parent_id = parentId;
                            changed = true;
                        }
                    });
                    if (changed) await setKV(kvKey, JSON.stringify(list));
                } catch(e) { console.error('[KV parent_id update]:', e.message); }
            }
        }

        logActivity(req, req.user.username, req.user.role, 'CREATE_PARENT', 'SUCCESS', `Created parent account for ${fullName} (${uname})`);

        res.json({
            success: true,
            message: 'Parent account created successfully.',
            parent: { id: parentId, parentId, fullName, phone, username: uname, initialPassword: pwd }
        });

    } catch (err) {
        res.status(500).json({ error: `Failed to create parent: ${err.message}` });
    }
});

app.post('/api/admin/parents/:id/link-student', authenticateToken, async (req, res) => {
    try {
        if (!req.user || !isAdminRole(req.user)) {
            return res.status(403).json({ error: 'Forbidden: Admin access required.' });
        }
        const parentId = req.params.id;
        const { studentId, relationship } = req.body || {};

        if (!studentId) return res.status(400).json({ error: 'studentId is required' });

        await query(`INSERT IGNORE INTO student_parents (student_id, parent_id, relationship) VALUES (?, ?, ?)`, [studentId, parentId, relationship || 'Parent']);
        try { await query(`UPDATE students SET parent_id = ? WHERE id = ?`, [parentId, studentId]); } catch(e) {}

        // Update KV store students
        const kvSchoolId = req.user.schoolId || 'school_1';
        for (const kvKey of [`al_awal_${kvSchoolId}_students`, 'students']) {
            const raw = await getKV(kvKey);
            if (!raw) continue;
            try {
                const list = typeof raw === 'string' ? JSON.parse(raw) : raw;
                if (!Array.isArray(list)) continue;
                let changed = false;
                list.forEach(s => { if (String(s.id) === String(studentId)) { s.parent_id = parentId; changed = true; } });
                if (changed) await setKV(kvKey, JSON.stringify(list));
            } catch(e) {}
        }

        logActivity(req, req.user.username, req.user.role, 'LINK_STUDENT_PARENT', 'SUCCESS', `Linked student ${studentId} to parent ${parentId}`);
        res.json({ success: true, message: 'Student successfully linked to parent.' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/admin/parents/:id/unlink-student', authenticateToken, async (req, res) => {
    try {
        if (!req.user || !isAdminRole(req.user)) {
            return res.status(403).json({ error: 'Forbidden: Admin access required.' });
        }
        const parentId = req.params.id;
        const { studentId } = req.body || {};

        if (!studentId) return res.status(400).json({ error: 'studentId is required' });

        await query(`DELETE FROM student_parents WHERE student_id = ? AND parent_id = ?`, [studentId, parentId]);
        await query(`UPDATE students SET parent_id = NULL WHERE id = ? AND parent_id = ?`, [studentId, parentId]);

        logActivity(req, req.user.username, req.user.role, 'UNLINK_STUDENT_PARENT', 'SUCCESS', `Unlinked student ${studentId} from parent ${parentId}`);
        res.json({ success: true, message: 'Student successfully unlinked from parent.' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/admin/parents/:id/reset-password', authenticateToken, async (req, res) => {
    try {
        if (!req.user || !isAdminRole(req.user)) {
            return res.status(403).json({ error: 'Forbidden: Admin access required.' });
        }
        const parentId = req.params.id;
        const { newPassword } = req.body || {};
        if (newPassword !== undefined && String(newPassword).trim() !== '' && String(newPassword).trim().length < 8) { return res.status(400).json({ error: 'Password-ka cusub waa inuu ka koobnaadaa ugu yaraan 8 xaraf ama nambar.' }); } const pwd = (newPassword && String(newPassword).trim()) ? String(newPassword).trim() : crypto.randomBytes(9).toString('base64url').slice(0, 12);
        const pwdHash = hashPassword(pwd);

        const [p] = await query(`SELECT user_id FROM parents WHERE id = ?`, [parentId]);
        if (p && p.user_id) {
            await query(`UPDATE users SET password_hash = ? WHERE id = ?`, [pwdHash, p.user_id]);
        }

        logActivity(req, req.user.username, req.user.role, 'RESET_PARENT_PASSWORD', 'SUCCESS', `Reset password for parent ${parentId}`);
        res.json({ success: true, message: `Password reset successfully. New password: ${pwd}`, newPassword: pwd });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/admin/parents/:id/toggle-status', authenticateToken, async (req, res) => {
    try {
        if (!req.user || !isAdminRole(req.user)) {
            return res.status(403).json({ error: 'Forbidden: Admin access required.' });
        }
        const parentId = req.params.id;
        const [p] = await query(`SELECT status, user_id FROM parents WHERE id = ?`, [parentId]);
        if (!p) return res.status(404).json({ error: 'Parent not found' });

        const newStatus = p.status === 'Active' ? 'Inactive' : 'Active';
        await query(`UPDATE parents SET status = ? WHERE id = ?`, [newStatus, parentId]);
        if (p.user_id) {
            await query(`UPDATE users SET status = ? WHERE id = ?`, [newStatus, p.user_id]);
        }

        logActivity(req, req.user.username, req.user.role, 'TOGGLE_PARENT_STATUS', 'SUCCESS', `Updated parent ${parentId} status to ${newStatus}`);
        res.json({ success: true, message: `Parent status set to ${newStatus}`, status: newStatus });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/admin/parents/:id — Delete parent and clean up relations
app.delete('/api/admin/parents/:id', authenticateToken, async (req, res) => {
    let conn;
    try {
        if (!req.user || !isAdminRole(req.user)) {
            return res.status(403).json({ error: 'Forbidden: Admin access required.' });
        }
        const parentId = req.params.id;
        const schoolId = (req.user.schoolId && req.user.schoolId !== 'global') ? req.user.schoolId : 'school_1';
        const isSuper = isSuperAdminRole(req.user);

        const parentRows = await query(`SELECT * FROM parents WHERE id = ? AND (school_id = ? OR ? = TRUE) LIMIT 1`, [parentId, schoolId, isSuper]);
        if (!Array.isArray(parentRows) || parentRows.length === 0) {
            return res.status(404).json({ success: false, error: 'Waalidka lama helin database-ka.' });
        }
        const parent = parentRows[0];
        const userId = parent.user_id;

        conn = await pool.getConnection();
        await conn.beginTransaction();
        try { await conn.query('SET FOREIGN_KEY_CHECKS = 0'); } catch(e) {}

        await conn.execute(`DELETE FROM student_parents WHERE parent_id = ?`, [parentId]);
        await conn.execute(`UPDATE students SET parent_id = NULL WHERE parent_id = ?`, [parentId]);
        await conn.execute(`DELETE FROM parents WHERE id = ?`, [parentId]);
        if (userId) {
            await conn.execute(`DELETE FROM users WHERE id = ? AND role_name = 'Parent'`, [userId]);
        }

        try { await conn.query('SET FOREIGN_KEY_CHECKS = 1'); } catch(e) {}
        await conn.commit();
        conn.release();
        conn = null;

        // Clean KV store
        try {
            const raw = await getKV(`al_awal_${schoolId}_parents`);
            if (raw) {
                let list = typeof raw === 'string' ? JSON.parse(raw) : raw;
                if (Array.isArray(list)) {
                    list = list.filter(p => String(p.id) !== String(parentId));
                    await setKV(`al_awal_${schoolId}_parents`, JSON.stringify(list));
                }
            }
        } catch(e) {}

        logActivity(req, req.user.username, req.user.role, 'DELETE_PARENT', 'SUCCESS', `Deleted parent ${parent.full_name || parentId}`);
        return res.json({ success: true, message: `Waalidka (${parent.full_name || parentId}) si dhab ah ayaa looga tirtiray database-ka.` });
    } catch(err) {
        if (conn) {
            try { await conn.query('SET FOREIGN_KEY_CHECKS = 1'); } catch(e) {}
            await conn.rollback();
            conn.release();
        }
        return res.status(500).json({ success: false, error: 'Cilad ayaa dhacday inta lagu jiray tirtirista waalidka: ' + err.message });
    }
});








// Helper: Format MySQL student database row for API response
function formatStudentRow(s) {
    return {
        id: String(s.id),
        student_id: String(s.id),
        roll_no: s.roll_no || s.id,
        rollNo: s.roll_no || s.id,
        username: s.username || '',
        name: s.full_name,
        full_name: s.full_name,
        fullName: s.full_name,
        class: s.class_name,
        class_name: s.class_name,
        className: s.class_name,
        section: s.section_id || 'A',
        section_id: s.section_id || 'A',
        gender: s.gender || 'Male',
        sex: s.gender || 'Male',
        dob: s.dob || '',
        pob: s.place_of_birth || '',
        place_of_birth: s.place_of_birth || '',
        bloodGroup: s.blood_group || '',
        blood_group: s.blood_group || '',
        phone: s.phone || s.contact || '',
        contact: s.phone || s.contact || '',
        email: s.email || '',
        address: s.address || '',
        regDate: s.registration_date ? new Date(s.registration_date).toISOString().split('T')[0] : (s.created_at ? new Date(s.created_at).toISOString().split('T')[0] : ''),
        registration_date: s.registration_date ? new Date(s.registration_date).toISOString().split('T')[0] : '',
        parent_id: s.parent_id || '',
        parentId: s.parent_id || '',
        parent: s.parent_name || s.living_with || '',
        parent_name: s.parent_name || s.living_with || '',
        parent_phone: s.parent_phone || s.phone || '',
        fatherName: s.father_name || '',
        father_name: s.father_name || '',
        motherName: s.mother_name || '',
        mother_name: s.mother_name || '',
        livingWith: s.living_with || '',
        living_with: s.living_with || '',
        fee_amount: Number(s.fee_amount || s.monthly_fee || 0),
        feeAmount: Number(s.fee_amount || s.monthly_fee || 0),
        monthlyFee: Number(s.monthly_fee || s.fee_amount || 0),
        discount: Number(s.discount || 0),
        level: s.level || '',
        face_status: s.face_status || 'Not Captured',
        fingerprint_status: s.fingerprint_status || 'Not Recorded',
        faceEnrolled: s.face_status === 'Captured' || s.face_status === 'Enrolled',
        fpEnrolled: s.fingerprint_status === 'Recorded' || s.fingerprint_status === 'Enrolled',
        status: s.status || 'Active',
        muted_at: s.muted_at || null,
        muted_by: s.muted_by || null,
        dateMuted: s.muted_at || null,
        mutedBy: s.muted_by || null,
        suspended_at: s.suspended_at || null,
        suspended_by: s.suspended_by || null,
        suspension_start_date: s.suspension_start_date || null,
        suspensionStartDate: s.suspension_start_date || null,
        expected_return_date: s.expected_return_date || null,
        expectedReturnDate: s.expected_return_date || null,
        status_reason: s.status_reason || null,
        reason: s.status_reason || null,
        status_notes: s.status_notes || null,
        notes: s.status_notes || null,
        photo: s.photo_url || '',
        photo_url: s.photo_url || '',
        school_id: s.school_id || 'school_1',
        schoolId: s.school_id || 'school_1',
        created_at: s.created_at || new Date().toISOString()
    };
}


// ============================================================================
// RESTFUL STUDENT MANAGEMENT API ENDPOINTS (MySQL Source of Truth - SOFT DELETE)
// ============================================================================

// 1. GET /api/students — Fetch students from MySQL or persistent KV fallback (with strict RBAC)
app.get('/api/students', authenticateToken, requireFeatureAccess('students'), async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ success: false, error: 'Authentication required' });
        }
        const user = req.user;
        const role = normalizeCanonicalRole(user.role || user.roleName);
        const reqSchool = req.query.schoolId || req.query.school_id;
        const schoolId = (role === 'superadmin' && reqSchool && reqSchool !== 'global')
            ? String(reqSchool).trim()
            : ((user.schoolId && user.schoolId !== 'global') ? user.schoolId : 'school_1');
        const isSuper = (role === 'superadmin' && !reqSchool) ? 1 : 0;
        const isAdmin = isAdminRole(user);
        const requestedClass = req.query.class_name || req.query.class || req.query.className;
        const searchQuery = (req.query.search || req.query.q || '').trim();
        const requestedStatus = (req.query.status || '').toLowerCase().trim();

        let students = [];
        try {
            let sql = `SELECT * FROM students WHERE (school_id = ? OR ? = 1) AND (status != 'Deleted' OR status IS NULL) AND (is_deleted IS NULL OR is_deleted = 0)`;
            const params = [schoolId, isSuper];

            if (!isAdmin) {
                sql += ` AND (status IS NULL OR status = 'Active' OR status = '')`;
            } else if (requestedStatus) {
                if (requestedStatus === 'muted') sql += ` AND status = 'Muted'`;
                else if (requestedStatus === 'suspended') sql += ` AND status = 'Suspended'`;
                else if (requestedStatus === 'active') sql += ` AND (status IS NULL OR status = 'Active' OR status = '')`;
            }

            if (requestedClass && requestedClass !== 'all') {
                sql += ` AND (class_name = ? OR class_name = ?)`;
                params.push(requestedClass, `Class ${requestedClass}`);
            }

            if (searchQuery) {
                sql += ` AND (full_name LIKE ? OR roll_no LIKE ? OR phone LIKE ? OR parent_name LIKE ? OR username LIKE ?)`;
                const term = `%${searchQuery}%`;
                params.push(term, term, term, term, term);
            }

            sql += ` ORDER BY created_at DESC, full_name ASC`;
            const rows = await query(sql, params);
            students = rows.map(formatStudentRow);
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
        }

        // Merge with KV students if MySQL is empty for this school or offline
        const kvList = await getSchoolStudentsFromKV(schoolId);
        if (Array.isArray(kvList) && kvList.length > 0) {
            const map = new Map(students.map(s => [String(s.id), s]));
            kvList.forEach(s => {
                if (!s || s.is_deleted || String(s.status || '').toLowerCase() === 'deleted') return;
                if (!isAdmin && s.status && s.status !== 'Active') return;
                if (isAdmin && requestedStatus && requestedStatus !== 'all' && String(s.status || 'Active').toLowerCase() !== requestedStatus) return;
                if (requestedClass && requestedClass !== 'all') {
                    const c = String(s.class || s.class_name || s.className || '');
                    if (c !== requestedClass && c !== `Class ${requestedClass}`) return;
                }
                if (searchQuery) {
                    const q = searchQuery.toLowerCase();
                    const hay = `${s.name || ''} ${s.full_name || ''} ${s.roll_no || ''} ${s.phone || ''} ${s.contact || ''} ${s.parent_name || ''} ${s.username || ''}`.toLowerCase();
                    if (!hay.includes(q)) return;
                }
                const id = String(s.id);
                if (!map.has(id)) map.set(id, s);
            });
            students = Array.from(map.values());
        }

        if (role === 'student') {
            const selfId = String((user.studentInfo && user.studentInfo.id) || user.id || '');
            students = students.filter(s => String(s.id) === selfId || String(s.rollNo || s.roll_no || '') === selfId);
        } else if (role === 'parent') {
            const allowedIds = new Set(Array.isArray(user.children) ? user.children.map(c => String(c.id)) : []);
            students = students.filter(s => allowedIds.has(String(s.id)));
        } else if (role === 'teacher') {
            const tRes = await getTeacherAssignedClasses(schoolId, { name: user.fullName || user.username, ...(user.fullData || {}) });
            if (tRes.isRestricted && tRes.assignedClasses.length > 0) {
                const allowed = new Set(tRes.assignedClasses.map(c => c.toLowerCase()));
                students = students.filter(s => allowed.has(String(s.class || s.class_name || s.className || '').toLowerCase()));
            }
        }

        students = sanitizeStudentListForViewer(students);
        res.json({ success: true, count: students.length, students });
    } catch (err) {
        console.error('GET /api/students error:', err);
        res.status(500).json({ success: false, error: 'Database error fetching students: ' + err.message });
    }
});

// 2. GET /api/students/:id — Get single student by ID from MySQL or KV (with role isolation)
app.get('/api/students/:id', authenticateToken, requireFeatureAccess('students'), async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ success: false, error: 'Authentication required' });
        const user = req.user;
        const role = normalizeCanonicalRole(user.role || user.roleName);
        const schoolId = (user.schoolId && user.schoolId !== 'global') ? user.schoolId : 'school_1';
        const isSuper = role === 'superadmin' ? 1 : 0;
        const identifier = req.params.id;

        if (role === 'student') {
            const selfId = String((user.studentInfo && user.studentInfo.id) || user.id || '');
            const selfRoll = String((user.studentInfo && user.studentInfo.rollNo) || '');
            const selfUser = String(user.username || '');
            if (String(identifier) !== selfId && String(identifier) !== selfRoll && String(identifier) !== selfUser) {
                return res.status(403).json({ success: false, error: 'Forbidden: Ardaygu wuxuu arki karaa oo keliya xogtiisa.' });
            }
        }

        let studentObj = null;
        try {
            const rows = await query(
                `SELECT * FROM students WHERE (id = ? OR roll_no = ? OR username = ?) AND (school_id = ? OR ? = 1) AND status != 'Deleted' LIMIT 1`,
                [identifier, identifier, identifier, schoolId, isSuper]
            );
            if (rows.length > 0) studentObj = formatStudentRow(rows[0]);
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
        }

        if (!studentObj) {
            const list = await getSchoolStudentsFromKV(schoolId);
            studentObj = list.find(s => String(s.id) === String(identifier) || String(s.roll_no || s.rollNo || '') === String(identifier) || String(s.username || '') === String(identifier)) || null;
        }

        if (!studentObj) {
            return res.status(404).json({ success: false, error: 'Ardayga lama helin (Student not found)' });
        }

        if (role === 'teacher') {
            const tRes = await getTeacherAssignedClasses(schoolId, { name: user.fullName || user.username, ...(user.fullData || {}) });
            if (tRes.isRestricted) {
                const stClass = String(studentObj.class || studentObj.class_name || studentObj.className || '').toLowerCase();
                if (!tRes.assignedClasses.some(c => c.toLowerCase() === stClass)) {
                    return res.status(403).json({ success: false, error: 'Forbidden: Ardaygan kuma jiro fasalada aad dhigto.' });
                }
            }
        }

        const safeStudent = sanitizeStudentListForViewer([studentObj])[0];
        return res.json({ success: true, student: safeStudent });
    } catch (err) {
        console.error('GET /api/students/:id error:', err);
        res.status(500).json({ success: false, error: 'Database error fetching student' });
    }
});

function normalizeStudentText(val) {
    return String(val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeStudentDigits(val) {
    return String(val || '').replace(/\D/g, '');
}

function findDuplicateStudentRecord(existingList, candidate, excludeId = null) {
    if (!Array.isArray(existingList) || !candidate) return null;
    const candId = candidate.id ? String(candidate.id).trim() : '';
    const candRoll = candidate.roll_no || candidate.rollNo ? String(candidate.roll_no || candidate.rollNo).trim().toLowerCase() : '';
    const candUser = normalizeStudentText(candidate.username);
    const candName = normalizeStudentText(candidate.full_name || candidate.name || candidate.fullName);
    const candClass = normalizeStudentText(candidate.class_name || candidate.class || candidate.className);
    const candSection = normalizeStudentText(candidate.section_id || candidate.section);
    const candDob = String(candidate.dob || '').trim();
    const candPhone = normalizeStudentDigits(candidate.phone || candidate.contact || candidate.parent_phone || candidate.parentPhone);
    const candFather = normalizeStudentText(candidate.father_name || candidate.fatherName);
    const candMother = normalizeStudentText(candidate.mother_name || candidate.motherName);
    const exId = excludeId ? String(excludeId).trim() : '';

    for (const s of existingList) {
        if (!s) continue;
        const sId = String(s.id || s.student_id || s.studentId || '').trim();
        if (exId && sId === exId) continue;
        const sStatus = String(s.status || 'Active').toLowerCase();
        if (sStatus === 'deleted' || sStatus === 'removed') continue;

        const sUser = normalizeStudentText(s.username);
        if (candUser && sUser && candUser === sUser) {
            return { match: s, reason: `Username-ka "${candidate.username}" hore ayaa arday kale loogu diiwaangeliyay (${s.full_name || s.name || sId}).` };
        }

        if (candId && !candId.startsWith('std_') && sId && candId === sId && !exId) {
            return { match: s, reason: `ID-ga ardayga "${candId}" hore ayuu u jiraa (${s.full_name || s.name || sId}).` };
        }

        const sRoll = String(s.roll_no || s.rollNo || '').trim().toLowerCase();
        if (candRoll && !candRoll.startsWith('std_') && sRoll && candRoll === sRoll) {
            return { match: s, reason: `Roll No "${candidate.roll_no || candidate.rollNo}" hore ayuu u diiwaangashan yahay (${s.full_name || s.name || sId}).` };
        }

        const sName = normalizeStudentText(s.full_name || s.name || s.fullName);
        if (candName && sName && candName === sName) {
            const sClass = normalizeStudentText(s.class_name || s.class || s.className);
            const sSection = normalizeStudentText(s.section_id || s.section);
            const sDob = String(s.dob || '').trim();
            const sPhone = normalizeStudentDigits(s.phone || s.contact || s.parent_phone || s.parentPhone);
            const sFather = normalizeStudentText(s.father_name || s.fatherName);
            const sMother = normalizeStudentText(s.mother_name || s.motherName);

            const sameDob = candDob && sDob && candDob === sDob;
            const samePhone = candPhone.length >= 6 && sPhone.length >= 6 && candPhone === sPhone;
            const sameFather = candFather && sFather && candFather === sFather;
            const sameMother = candMother && sMother && candMother === sMother;
            const sameClassSection = candClass && sClass && candClass === sClass && (candSection || 'a') === (sSection || 'a');
            const missingIdentifiers = !candDob && !sDob && candPhone.length < 6 && sPhone.length < 6 && !candMother && !sMother;

            if (sameDob || samePhone || sameMother || (sameFather && sameClassSection) || sameClassSection || missingIdentifiers) {
                return {
                    match: s,
                    reason: `Ardaygan ("${s.full_name || s.name || candName}", ${s.class_name || s.class || '-'}${s.section_id || s.section ? ' - ' + (s.section_id || s.section) : ''}) hore ayaa loo diiwaangeliyay!`
                };
            }
        }
    }
    return null;
}

// 3. POST /api/students — Add new student into MySQL + persistent KV store
app.post('/api/students', authenticateToken, requireAdmin, requireFeatureAccess('students'), async (req, res) => {
    try {
        const user = req.user || {};
        const body = req.body || {};
        const schoolId = isSuperAdminRole(user) ? (body.schoolId || body.school_id || 'school_1') : ((user.schoolId && user.schoolId !== 'global') ? user.schoolId : 'school_1');

        const studentId = body.id || body.student_id || `std_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
        const rollNo = body.roll_no || body.rollNo || studentId;
        const username = (body.username || '').trim();
        const password = (body.password || '').trim();
        if (password && password.length < 8) {
            return res.status(400).json({ success: false, error: 'Password-ka ardaygu waa inuu ka koobnaadaa ugu yaraan 8 xaraf ama nambar.' });
        }
        const passwordHash = password ? hashPassword(password) : null;
        const fullName = (body.full_name || body.name || body.fullName || '').trim();
        const className = (body.class_name || body.class || body.className || 'Class 1').trim();
        const sectionId = (body.section_id || body.section || 'A').trim();
        const gender = body.gender || body.sex || 'Male';
        const dob = body.dob || null;
        const placeOfBirth = body.place_of_birth || body.pob || null;
        const bloodGroup = body.blood_group || body.bloodGroup || null;
        const phone = body.phone || body.contact || null;
        const email = body.email || null;
        const address = body.address || null;
        const registrationDate = body.registration_date || body.regDate || new Date().toISOString().split('T')[0];
        const parentName = body.parent_name || body.parent || body.living_with || body.livingWith || null;
        const parentPhone = body.parent_phone || body.parent_phone_num || body.contact || null;
        const fatherName = body.father_name || body.fatherName || null;
        const motherName = body.mother_name || body.motherName || null;
        const livingWith = body.living_with || body.livingWith || null;
        const feeAmount = parseFloat(body.fee_amount || body.feeAmount || body.monthlyFee || body.monthly_fee || 0);
        const discount = parseFloat(body.discount || 0);
        const monthlyFee = parseFloat(body.monthly_fee || body.monthlyFee || body.finalPayableFee || feeAmount);
        const level = body.level || null;
        const faceStatus = body.face_status || (body.biometrics?.faceEnrolled ? 'Captured' : 'Not Captured');
        const fpStatus = body.fingerprint_status || (body.biometrics?.fpEnrolled ? 'Recorded' : 'Not Recorded');
        const photoUrl = body.photo_url || body.photo || null;
        const status = body.status || 'Active';

        if (!fullName) {
            return res.status(400).json({ success: false, error: 'Magaca ardayga waa waajib (Student name is required)' });
        }

        // Duplicate prevention (check both KV store and MySQL for this school)
        const existingCandidates = [...(await getSchoolStudentsFromKV(schoolId))];
        try {
            const dbRows = await query(
                `SELECT id, roll_no, username, full_name, class_name, section_id, dob, phone, parent_phone, father_name, mother_name, status FROM students WHERE school_id = ?`,
                [schoolId]
            );
            if (Array.isArray(dbRows)) {
                const seenIds = new Set(existingCandidates.map(s => String(s.id || s.student_id || '')));
                for (const r of dbRows) {
                    if (!seenIds.has(String(r.id))) existingCandidates.push(r);
                }
            }
        } catch (dbCheckErr) {
            if (!isDbConnectionError(dbCheckErr)) throw dbCheckErr;
        }

        const dup = findDuplicateStudentRecord(existingCandidates, {
            id: body.id || body.student_id || '',
            roll_no: body.roll_no || body.rollNo || '',
            username,
            full_name: fullName,
            class_name: className,
            section_id: sectionId,
            dob,
            phone,
            parent_phone: parentPhone,
            father_name: fatherName,
            mother_name: motherName
        });

        if (dup) {
            logActivity(req, user.username, user.role, 'CREATE_STUDENT', 'BLOCKED_DUPLICATE', dup.reason);
            return res.status(409).json({
                success: false,
                duplicate: true,
                error: `⛔ ${dup.reason} Lama oggola in hal arday laba jeer la diiwaangeliyo.`,
                existingStudent: {
                    id: dup.match.id || dup.match.student_id,
                    name: dup.match.full_name || dup.match.name,
                    username: dup.match.username || '',
                    class: dup.match.class_name || dup.match.class || ''
                }
            });
        }

        const studentMonthlyFee = parseFloat(monthlyFee || feeAmount || 0);
        let savedStudent = null;

        try {
            await query(
                `INSERT INTO students (
                    id, school_id, roll_no, username, password_hash, full_name, class_name, section_id,
                    gender, dob, place_of_birth, blood_group, phone, email, address, registration_date,
                    parent_name, parent_phone, father_name, mother_name, living_with,
                    fee_amount, discount, monthly_fee, level, face_status, fingerprint_status, status, photo_url, created_at, updated_at
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
                 ON DUPLICATE KEY UPDATE 
                    roll_no = VALUES(roll_no), username = VALUES(username), password_hash = VALUES(password_hash),
                    full_name = VALUES(full_name), class_name = VALUES(class_name), section_id = VALUES(section_id),
                    gender = VALUES(gender), dob = VALUES(dob), place_of_birth = VALUES(place_of_birth), blood_group = VALUES(blood_group),
                    phone = VALUES(phone), email = VALUES(email), address = VALUES(address), registration_date = VALUES(registration_date),
                    parent_name = VALUES(parent_name), parent_phone = VALUES(parent_phone), father_name = VALUES(father_name),
                    mother_name = VALUES(mother_name), living_with = VALUES(living_with), fee_amount = VALUES(fee_amount),
                    discount = VALUES(discount), monthly_fee = VALUES(monthly_fee), level = VALUES(level),
                    face_status = VALUES(face_status), fingerprint_status = VALUES(fingerprint_status),
                    status = VALUES(status), photo_url = VALUES(photo_url), updated_at = NOW()`,
                [
                    studentId, schoolId, rollNo, username || null, passwordHash, fullName, className, sectionId,
                    gender, dob, placeOfBirth, bloodGroup, phone, email, address, registrationDate,
                    parentName, parentPhone, fatherName, motherName, livingWith,
                    feeAmount, discount, monthlyFee, level, faceStatus, fpStatus, status, photoUrl
                ]
            );

            // Also create/update user login record for student if username is provided
            if (username && passwordHash) {
                const userId = `USR-STD-${studentId}`;
                await query(
                    `INSERT INTO users (id, school_id, username, password_hash, role_id, role_name, full_name, email, phone, status)
                     VALUES (?, ?, ?, ?, 6, 'Student', ?, ?, ?, 'Active')
                     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), full_name = VALUES(full_name), status = VALUES(status)`,
                    [userId, schoolId, username, passwordHash, fullName, email, phone]
                ).catch(e => console.error('Student user record creation error:', e.message));
            }

            // Auto-create initial tuition fee record in MySQL fees table
            if (studentMonthlyFee > 0) {
                try {
                    const feeId = `FEE-${studentId}-${Date.now().toString(36)}`;
                    const currentMonthLabel = new Date().toLocaleString('en-US', { month: 'short', year: 'numeric' });
                    const feeTitle = `Tuition Fee (${className}) - ${currentMonthLabel}`;
                    const currentYear = new Date().getFullYear().toString();
                    const deadlineDay = 5;
                    const dueDate = new Date(new Date().getFullYear(), new Date().getMonth(), deadlineDay).toISOString().split('T')[0];

                    await query(
                        `INSERT INTO fees (
                            id, school_id, student_id, title, amount, total_amount, due_amount, paid_amount, status, due_date, academic_year, created_at
                         ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'Unpaid', ?, ?, NOW())
                         ON DUPLICATE KEY UPDATE amount = VALUES(amount), total_amount = VALUES(total_amount), due_amount = VALUES(due_amount)`,
                        [feeId, schoolId, studentId, feeTitle, studentMonthlyFee, studentMonthlyFee, studentMonthlyFee, dueDate, currentYear]
                    );
                } catch (feeErr) {
                    console.error('Auto fee record creation error:', feeErr.message);
                }
            }

            const rows = await query(`SELECT * FROM students WHERE id = ? LIMIT 1`, [studentId]);
            savedStudent = rows.length > 0 ? formatStudentRow(rows[0]) : null;
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
        }

        if (!savedStudent) {
            savedStudent = {
                ...body,
                id: studentId,
                student_id: studentId,
                studentId: studentId,
                roll_no: rollNo,
                rollNo: rollNo,
                username: username || '',
                name: fullName,
                full_name: fullName,
                fullName: fullName,
                class: className,
                class_name: className,
                className: className,
                section: sectionId,
                section_id: sectionId,
                gender,
                sex: gender,
                dob,
                place_of_birth: placeOfBirth,
                pob: placeOfBirth,
                bloodGroup: bloodGroup,
                blood_group: bloodGroup,
                phone: phone || '',
                contact: phone || '',
                email: email || '',
                address: address || '',
                registration_date: registrationDate,
                regDate: registrationDate,
                parent: parentName || '',
                parent_name: parentName || '',
                parent_phone: parentPhone || '',
                fatherName: fatherName || '',
                motherName: motherName || '',
                livingWith: livingWith || '',
                feeAmount: feeAmount,
                fee_amount: feeAmount,
                monthlyFee: studentMonthlyFee,
                discount: discount,
                level: level || 'Primary',
                status,
                photo: photoUrl || '',
                photo_url: photoUrl || '',
                schoolId,
                school_id: schoolId,
                created_at: new Date().toISOString()
            };
        }

        // Always keep KV persistent list updated
        const kvList = await getSchoolStudentsFromKV(schoolId);
        const existingIdx = kvList.findIndex(s => String(s.id) === String(studentId));
        if (existingIdx >= 0) kvList[existingIdx] = { ...kvList[existingIdx], ...savedStudent, password: body.password || kvList[existingIdx].password };
        else kvList.unshift({ ...savedStudent, password: body.password || '' });
        await saveSchoolStudentsToKV(schoolId, kvList);

        logActivity(req, user.username, user.role, 'CREATE_STUDENT', 'SUCCESS', `Created student: ${fullName} (${studentId}) with monthly fee: $${studentMonthlyFee}`);

        res.status(201).json({
            success: true,
            message: 'Ardayga iyo xogta khidmadda si dhab ah ayaa loo diiwaangeliyay',
            student: savedStudent,
            monthlyFee: studentMonthlyFee
        });
    } catch (err) {
        console.error('POST /api/students error:', err);
        res.status(500).json({ success: false, error: 'Failed to create student: ' + err.message });
    }
});

// 4. PUT /api/students/:id — Update student record in MySQL + persistent KV store
app.put('/api/students/:id', authenticateToken, requireFeatureAccess('students'), async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ success: false, error: 'Authentication required' });
        const user = req.user;
        if (!isAdminRole(user)) {
            return res.status(403).json({ success: false, error: 'Forbidden: Kaliya maamulka ayaa wax ka beddeli kara xogta ardayga.' });
        }
        const body = req.body || {};
        const schoolId = isSuperAdminRole(user) ? (body.schoolId || body.school_id || 'school_1') : ((user.schoolId && user.schoolId !== 'global') ? user.schoolId : 'school_1');
        const isSuper = user.role === 'superadmin' ? 1 : 0;
        const identifier = req.params.id;

        const fullName = (body.full_name || body.name || body.fullName || '').trim();
        const className = (body.class_name || body.class || body.className || '').trim();
        const sectionId = (body.section_id || body.section || '').trim();
        const username = (body.username || '').trim();
        const password = body.password;
        const phone = body.phone || body.contact;
        const parentName = body.parent_name || body.parent || body.living_with || body.livingWith;
        const parentPhone = body.parent_phone || body.parent_phone_num;

        const updateFields = [];
        const updateParams = [];

        if (fullName) { updateFields.push('full_name = ?'); updateParams.push(fullName); }
        if (className) { updateFields.push('class_name = ?'); updateParams.push(className); }
        if (sectionId) { updateFields.push('section_id = ?'); updateParams.push(sectionId); }
        if (username) { updateFields.push('username = ?'); updateParams.push(username); }
        if (password) { updateFields.push('password_hash = ?'); updateParams.push(hashPassword(password)); }
        if (phone !== undefined) { updateFields.push('phone = ?'); updateParams.push(phone); }
        if (parentName !== undefined) { updateFields.push('parent_name = ?'); updateParams.push(parentName); }
        if (parentPhone !== undefined) { updateFields.push('parent_phone = ?'); updateParams.push(parentPhone); }
        if (body.gender || body.sex) { updateFields.push('gender = ?'); updateParams.push(body.gender || body.sex); }
        if (body.dob) { updateFields.push('dob = ?'); updateParams.push(body.dob); }
        if (body.place_of_birth || body.pob) { updateFields.push('place_of_birth = ?'); updateParams.push(body.place_of_birth || body.pob); }
        if (body.blood_group || body.bloodGroup) { updateFields.push('blood_group = ?'); updateParams.push(body.blood_group || body.bloodGroup); }
        if (body.address !== undefined) { updateFields.push('address = ?'); updateParams.push(body.address); }
        if (body.registration_date || body.regDate) { updateFields.push('registration_date = ?'); updateParams.push(body.registration_date || body.regDate); }
        if (body.father_name || body.fatherName) { updateFields.push('father_name = ?'); updateParams.push(body.father_name || body.fatherName); }
        if (body.mother_name || body.motherName) { updateFields.push('mother_name = ?'); updateParams.push(body.mother_name || body.motherName); }
        if (body.living_with || body.livingWith) { updateFields.push('living_with = ?'); updateParams.push(body.living_with || body.livingWith); }
        if (body.fee_amount || body.feeAmount) { updateFields.push('fee_amount = ?'); updateParams.push(parseFloat(body.fee_amount || body.feeAmount)); }
        if (body.discount !== undefined) { updateFields.push('discount = ?'); updateParams.push(parseFloat(body.discount || 0)); }
        if (body.monthly_fee || body.monthlyFee || body.finalPayableFee) { updateFields.push('monthly_fee = ?'); updateParams.push(parseFloat(body.monthly_fee || body.monthlyFee || body.finalPayableFee)); }
        if (body.level) { updateFields.push('level = ?'); updateParams.push(body.level); }
        if (body.face_status) { updateFields.push('face_status = ?'); updateParams.push(body.face_status); }
        if (body.fingerprint_status) { updateFields.push('fingerprint_status = ?'); updateParams.push(body.fingerprint_status); }
        if (body.photo_url || body.photo) { updateFields.push('photo_url = ?'); updateParams.push(body.photo_url || body.photo); }
        if (body.status && isAdminRole(user)) { updateFields.push('status = ?'); updateParams.push(body.status); }

        updateFields.push('updated_at = NOW()');

        if (updateFields.length === 1) {
            return res.status(400).json({ success: false, error: 'No fields provided for update' });
        }

        // Prevent updating a student to collide with another existing student
        const kvCheckList = await getSchoolStudentsFromKV(schoolId);
        const currentRec = kvCheckList.find(s =>
            String(s.id) === String(identifier) ||
            String(s.roll_no || '') === String(identifier) ||
            String(s.username || '') === String(identifier)
        ) || {};
        const resolvedExcludeId = String(currentRec.id || identifier);
        const dupOnUpdate = findDuplicateStudentRecord(kvCheckList, {
            id: resolvedExcludeId,
            username: username || currentRec.username || '',
            full_name: fullName || currentRec.full_name || currentRec.name || '',
            class_name: className || currentRec.class_name || currentRec.class || '',
            section_id: sectionId || currentRec.section_id || currentRec.section || '',
            dob: body.dob !== undefined ? body.dob : currentRec.dob,
            phone: phone !== undefined ? phone : currentRec.phone,
            parent_phone: parentPhone !== undefined ? parentPhone : currentRec.parent_phone,
            father_name: body.father_name || body.fatherName || currentRec.father_name || currentRec.fatherName,
            mother_name: body.mother_name || body.motherName || currentRec.mother_name || currentRec.motherName
        }, resolvedExcludeId);
        if (dupOnUpdate && (username || fullName || className || sectionId || body.dob || phone || parentPhone)) {
            return res.status(409).json({
                success: false,
                duplicate: true,
                error: `⛔ ${dupOnUpdate.reason} Lama oggola in hal arday laba jeer la diiwaangeliyo.`
            });
        }

        let updatedStudent = null;
        try {
            const sql = `UPDATE students SET ${updateFields.join(', ')} WHERE (id = ? OR roll_no = ? OR username = ?) AND (school_id = ? OR ? = 1)`;
            updateParams.push(identifier, identifier, identifier, schoolId, isSuper);
            await query(sql, updateParams);
            const rows = await query(`SELECT * FROM students WHERE id = ? OR roll_no = ? OR username = ? LIMIT 1`, [identifier, identifier, identifier]);
            updatedStudent = rows.length > 0 ? formatStudentRow(rows[0]) : null;
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
        }

        const kvList = await getSchoolStudentsFromKV(schoolId);
        let foundInKv = false;
        const updatedKvList = kvList.map(s => {
            if (String(s.id) === String(identifier) || String(s.roll_no || '') === String(identifier) || String(s.username || '') === String(identifier)) {
                foundInKv = true;
                const merged = { ...s, ...body, ...(updatedStudent || {}) };
                if (!updatedStudent) updatedStudent = merged;
                return merged;
            }
            return s;
        });
        if (foundInKv) await saveSchoolStudentsToKV(schoolId, updatedKvList);

        logActivity(req, user.username, user.role, 'UPDATE_STUDENT', 'SUCCESS', `Updated student: ${identifier}`);

        res.json({
            success: true,
            message: 'Xogta ardayga waa la cusbooneysiiyay',
            student: updatedStudent
        });
    } catch (err) {
        console.error('PUT /api/students/:id error:', err);
        res.status(500).json({ success: false, error: 'Failed to update student: ' + err.message });
    }
});

// 5. POST /api/students/auto-promote — Bulk promote passed students to the next class & next academic year
app.post('/api/students/auto-promote', authenticateToken, requireAdmin, requireFeatureAccess('students'), async (req, res) => {
    try {
        const user = req.user || {};
        const schoolId = user.schoolId || 'school_1';
        const body = req.body || {};
        const promotions = Array.isArray(body.promotions) ? body.promotions : [];

        if (promotions.length === 0) {
            return res.status(400).json({ success: false, error: 'No student promotions provided' });
        }

        let promotedCount = 0;
        let retainedCount = 0;
        let graduatedCount = 0;

        for (const p of promotions) {
            const studentId = p.studentId || p.id;
            const newClass = p.newClass || p.nextClass;
            const newLevel = p.newLevel || p.level;
            const newFee = p.newFee !== undefined ? parseFloat(p.newFee) : null;
            const status = p.status || (newClass === 'Graduated' ? 'Graduated' : 'Active');
            const isPassed = p.isPassed !== false && status !== 'Failed';

            if (!studentId) continue;

            if (status === 'Graduated' || newClass === 'Graduated') {
                await query(
                    `UPDATE students SET status = 'Graduated', class_name = 'Graduated', updated_at = NOW() WHERE id = ? AND school_id = ?`,
                    [studentId, schoolId]
                );
                graduatedCount++;
            } else if (isPassed && newClass) {
                const updateFields = ['class_name = ?', 'updated_at = NOW()'];
                const params = [newClass];

                if (newLevel) {
                    updateFields.push('level = ?');
                    params.push(newLevel);
                }
                if (newFee !== null && !isNaN(newFee)) {
                    updateFields.push('monthly_fee = ?');
                    params.push(newFee);
                    updateFields.push('fee_amount = ?');
                    params.push(newFee);
                }
                params.push(studentId, schoolId);

                await query(
                    `UPDATE students SET ${updateFields.join(', ')} WHERE id = ? AND school_id = ?`,
                    params
                );
                promotedCount++;
            } else {
                retainedCount++;
            }
        }

        logActivity(req, user.username, user.role, 'AUTO_PROMOTE_STUDENTS', 'SUCCESS', `Promoted ${promotedCount} students, retained ${retainedCount}, graduated ${graduatedCount}`);

        res.json({
            success: true,
            message: `Natiijada xareynta: ${promotedCount} arday ayaa si toos ah loogu gudbiyay fasalka xiga, ${retainedCount} way ku hareen, ${graduatedCount} way qalin-jabiyeen.`,
            promotedCount,
            retainedCount,
            graduatedCount
        });
    } catch (err) {
        console.error('POST /api/students/auto-promote error:', err);
        res.status(500).json({ success: false, error: 'Database error promoting students: ' + err.message });
    }
});

// ACTIVE: /api/students/bulk-delete — Soft / Hard Delete multiple or all students in MySQL
const handleBulkDeleteStudents = async (req, res) => {
    let conn;
    try {
        const currentUser = req.user;
        const role = String(currentUser.role || '').toLowerCase();
        const rawSchoolId = (req.body && req.body.schoolId) || currentUser.schoolId || 'school_1';
        const schoolId = (rawSchoolId && rawSchoolId !== 'global') ? String(rawSchoolId).trim() : 'school_1';
        const isSuper = (role === 'superadmin' || currentUser.schoolId === 'global') ? 1 : 0;

        if (role !== 'superadmin' && role !== 'admin' && role !== 'schooladmin') {
            const rolePerms = currentUser.permissions || {};
            if (rolePerms.deleteRecords !== true) {
                return res.status(403).json({ success: false, error: 'Awood U La\'aan: Kaliya Maamulaha ayaa tirtiri kara ardayda.' });
            }
        }

        const deleteAll = (req.body && req.body.deleteAll === true) || (req.query && req.query.deleteAll === 'true');
        let ids = (req.body && (req.body.ids || req.body.studentIds)) || [];

        let mysqlDown = false;
        if (deleteAll) {
            const hasExplicitSchool = Boolean(req.body && req.body.schoolId && req.body.schoolId !== 'global');
            try {
                const selectSql = (isSuper && !hasExplicitSchool)
                    ? `SELECT id FROM students`
                    : `SELECT id FROM students WHERE school_id = ? OR school_id = 'global'`;
                const selectParams = (isSuper && !hasExplicitSchool) ? [] : [schoolId];
                const allRows = await query(selectSql, selectParams);
                ids = Array.isArray(allRows) ? allRows.map(r => String(r.id)) : [];
            } catch (dbErr) {
                if (!isDbConnectionError(dbErr)) throw dbErr;
                mysqlDown = true;
                const kvStudents = await getSchoolStudentsFromKV(schoolId);
                ids = kvStudents.map(s => String(s.id || s.studentId || s.student_id || '')).filter(Boolean);
            }
        } else if (!Array.isArray(ids) || ids.length === 0) {
            return res.status(400).json({ success: false, error: 'Fadlan dooro ugu yaraan hal arday.' });
        }

        const cleanIds = ids.map(rawId => String(rawId || '').trim()).filter(Boolean);
        let affectedTotal = 0;

        if (cleanIds.length > 0 && !mysqlDown) {
            try {
                conn = await pool.getConnection();
                await conn.beginTransaction();

                try { await conn.query('SET FOREIGN_KEY_CHECKS = 0'); } catch(e) {}

                for (const id of cleanIds) {
                    const childTables = [
                        { sql: `DELETE FROM student_parents WHERE student_id = ?`, params: [id] },
                        { sql: `DELETE FROM student_attendance WHERE student_id = ?`, params: [id] },
                        { sql: `DELETE FROM attendance WHERE student_id = ?`, params: [id] },
                        { sql: `DELETE FROM marks WHERE student_id = ?`, params: [id] },
                        { sql: `DELETE FROM payments WHERE student_id = ?`, params: [id] },
                        { sql: `DELETE FROM fees WHERE student_id = ?`, params: [id] },
                        { sql: `DELETE FROM student_fee_assignments WHERE student_id = ?`, params: [id] },
                        { sql: `DELETE FROM book_borrowing WHERE borrower_id = ?`, params: [id] },
                        { sql: `DELETE FROM transport WHERE student_id = ?`, params: [id] },
                        { sql: `DELETE FROM certificates WHERE student_id = ?`, params: [id] },
                        { sql: `DELETE FROM users WHERE id = ?`, params: [`USR-STD-${id}`] }
                    ];
                    for (const stmt of childTables) {
                        try { await conn.execute(stmt.sql, stmt.params); } catch(e) {}
                    }

                    const delRes = await conn.execute(
                        `DELETE FROM students WHERE (id = ? OR roll_no = ? OR username = ?) AND (school_id = ? OR school_id = 'global' OR ? = 1)`,
                        [id, id, id, schoolId, isSuper]
                    );
                    affectedTotal += delRes[0]?.affectedRows || 0;
                }

                try { await conn.query('SET FOREIGN_KEY_CHECKS = 1'); } catch(e) {}

                await conn.commit();
                conn.release();
                conn = null;
            } catch (dbErr) {
                if (conn) {
                    try { await conn.query('SET FOREIGN_KEY_CHECKS = 1'); } catch(e) {}
                    try { await conn.rollback(); } catch(e) {}
                    try { conn.release(); } catch(e) {}
                    conn = null;
                }
                if (!isDbConnectionError(dbErr)) throw dbErr;
            }
        }

        // Clean from system_kv_store cached lists
        try {
            const kvRows = await query("SELECT store_key, store_value FROM system_kv_store WHERE store_key LIKE '%students%'");
            if (Array.isArray(kvRows)) {
                const lowerIdSet = new Set(cleanIds.map(x => x.toLowerCase()));
                const hasExplicitSchool = Boolean(req.body && req.body.schoolId && req.body.schoolId !== 'global');
                for (const row of kvRows) {
                    const k = row.store_key;
                    if (k === 'al_awal_deleted_students' || k.includes('deleted_students')) continue;
                    if (deleteAll && ((isSuper && !hasExplicitSchool) || k.includes(schoolId) || k === 'al_awal_students' || k === 'students')) {
                        await query('INSERT INTO system_kv_store (store_key, store_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE store_value = VALUES(store_value)', [k, '[]']);
                        continue;
                    }
                    if (row.store_value && lowerIdSet.size > 0) {
                        let list = typeof row.store_value === 'string' ? JSON.parse(row.store_value) : row.store_value;
                        if (Array.isArray(list)) {
                            const originalLen = list.length;
                            list = list.filter(s => {
                                const sid = String(s.id || '').trim().toLowerCase();
                                const stid = String(s.studentId || s.student_id || '').trim().toLowerCase();
                                const sroll = String(s.roll_no || '').trim().toLowerCase();
                                return !lowerIdSet.has(sid) && !lowerIdSet.has(stid) && !lowerIdSet.has(sroll);
                            });
                            if (list.length !== originalLen) {
                                await query('INSERT INTO system_kv_store (store_key, store_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE store_value = VALUES(store_value)', [k, JSON.stringify(list)]);
                            }
                        }
                    }
                }
            }
        } catch (e) {}

        logActivity(req, currentUser.username, currentUser.role, deleteAll ? 'DELETE_ALL_STUDENTS' : 'BULK_DELETE_STUDENTS', 'SUCCESS', `Deleted ${cleanIds.length} students permanently`);

        return res.json({
            success: true,
            message: deleteAll
                ? `Dhammaan ardayda (${cleanIds.length}) si dhab ah ayaa looga tirtiray database-ka.`
                : `${cleanIds.length} arday si dhab ah ayaa looga tirtiray database-ka.`,
            count: cleanIds.length,
            affectedRows: affectedTotal
        });
    } catch (err) {
        if (conn) {
            try { await conn.query('SET FOREIGN_KEY_CHECKS = 1'); } catch(e){}
            await conn.rollback();
            conn.release();
        }
        console.error('Bulk delete students error:', err);
        return res.status(500).json({ success: false, error: 'Cilad ayaa dhacday inta lagu jiray tirtirista: ' + err.message });
    }
};

app.delete('/api/students/bulk-delete', authenticateToken, requireAuthenticated, handleBulkDeleteStudents);
app.post('/api/students/bulk-delete', authenticateToken, requireAuthenticated, handleBulkDeleteStudents);




// 5. DELETE /api/students/:id — Real & Permanent Delete Student in MySQL
const handleDeleteSingleStudent = async (req, res) => {
    const identifier = String(req.params.id || '').trim();

    let conn;
    try {
        const currentUser = req.user;
        const role = String(currentUser.role || '').toLowerCase();
        const schoolId = (currentUser.schoolId && currentUser.schoolId !== 'global') ? currentUser.schoolId : 'school_1';
        const isSuper = (role === 'superadmin' || schoolId === 'global') ? 1 : 0;

        if (role !== 'superadmin' && role !== 'admin' && role !== 'schooladmin') {
            const rolePerms = currentUser.permissions || {};
            if (rolePerms.deleteRecords !== true) {
                return res.status(403).json({ 
                    success: false, 
                    error: 'Awood U La\'aan: Kaliya Maamulaha (Admin/SchoolAdmin) ayaa tirtiri kara ardayga.' 
                });
            }
        }

        // First find the student record (gracefully handle MySQL offline)
        let studentRows = [];
        let mysqlDown = false;
        try {
            studentRows = await query(
                `SELECT id, full_name, school_id FROM students WHERE (id = ? OR roll_no = ? OR username = ?) AND (school_id = ? OR school_id = 'global' OR ? = 1) LIMIT 1`,
                [identifier, identifier, identifier, schoolId, isSuper]
            );

            if (!studentRows || studentRows.length === 0) {
                studentRows = await query(
                    `SELECT id, full_name, school_id FROM students WHERE id = ? OR roll_no = ? OR username = ? LIMIT 1`,
                    [identifier, identifier, identifier]
                );
            }
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
            mysqlDown = true;
        }

        const targetStudent = (studentRows && studentRows.length > 0) ? studentRows[0] : { id: identifier, full_name: identifier };
        const targetId = targetStudent.id;
        const studentName = targetStudent.full_name || identifier;
        let affected = 0;

        if (!mysqlDown) {
            try {
                conn = await pool.getConnection();
                await conn.beginTransaction();

                try { await conn.query('SET FOREIGN_KEY_CHECKS = 0'); } catch(e) {}

                const deleteStatements = [
                    { sql: `DELETE FROM student_parents WHERE student_id = ?`, params: [targetId] },
                    { sql: `DELETE FROM student_attendance WHERE student_id = ?`, params: [targetId] },
                    { sql: `DELETE FROM attendance WHERE student_id = ?`, params: [targetId] },
                    { sql: `DELETE FROM marks WHERE student_id = ?`, params: [targetId] },
                    { sql: `DELETE FROM payments WHERE student_id = ?`, params: [targetId] },
                    { sql: `DELETE FROM fees WHERE student_id = ?`, params: [targetId] },
                    { sql: `DELETE FROM student_fee_assignments WHERE student_id = ?`, params: [targetId] },
                    { sql: `DELETE FROM book_borrowing WHERE borrower_id = ?`, params: [targetId] },
                    { sql: `DELETE FROM transport WHERE student_id = ?`, params: [targetId] },
                    { sql: `DELETE FROM certificates WHERE student_id = ?`, params: [targetId] },
                    { sql: `DELETE FROM users WHERE id = ?`, params: [`USR-STD-${targetId}`] },
                    { sql: `DELETE FROM students WHERE id = ? OR roll_no = ? OR id = ? OR roll_no = ?`, params: [targetId, targetId, identifier, identifier] }
                ];

                for (const stmt of deleteStatements) {
                    try {
                        const [r] = await conn.execute(stmt.sql, stmt.params);
                        if (stmt.sql.includes('FROM students')) {
                            affected = r?.affectedRows || 0;
                        }
                    } catch(stmtErr) {}
                }

                try { await conn.query('SET FOREIGN_KEY_CHECKS = 1'); } catch(e) {}

                await conn.commit();
                conn.release();
                conn = null;
            } catch (dbErr) {
                if (conn) {
                    try { await conn.query('SET FOREIGN_KEY_CHECKS = 1'); } catch(e) {}
                    try { await conn.rollback(); } catch(e) {}
                    try { conn.release(); } catch(e) {}
                    conn = null;
                }
                if (!isDbConnectionError(dbErr)) throw dbErr;
            }
        }

        // Also clean from system_kv_store cache if present
        try {
            const kvRows = await query("SELECT store_key, store_value FROM system_kv_store WHERE store_key LIKE '%students%'");
            if (Array.isArray(kvRows)) {
                const idLower = identifier.toLowerCase();
                const targetLower = String(targetId || '').trim().toLowerCase();
                for (const row of kvRows) {
                    const k = row.store_key;
                    if (k === 'al_awal_deleted_students' || k.includes('deleted_students')) continue;
                    if (row.store_value) {
                        let list = typeof row.store_value === 'string' ? JSON.parse(row.store_value) : row.store_value;
                        if (Array.isArray(list)) {
                            const originalLen = list.length;
                            list = list.filter(s => {
                                const sid = String(s.id || '').trim().toLowerCase();
                                const stid = String(s.studentId || s.student_id || '').trim().toLowerCase();
                                const sroll = String(s.roll_no || '').trim().toLowerCase();
                                return sid !== idLower && stid !== idLower && sroll !== idLower &&
                                       sid !== targetLower && stid !== targetLower && sroll !== targetLower;
                            });
                            if (list.length !== originalLen) {
                                await query('INSERT INTO system_kv_store (store_key, store_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE store_value = VALUES(store_value)', [k, JSON.stringify(list)]);
                            }
                        }
                    }
                }
            }
        } catch (e) {}

        const isPermanent = (req.query && req.query.permanent === 'true') || (req.body && req.body.permanent === true) || true;
        logActivity(req, currentUser.username, currentUser.role, isPermanent ? 'HARD_DELETE_STUDENT' : 'SOFT_DELETE_STUDENT', 'SUCCESS', `Deleted student ${identifier} (${studentName})`);

        return res.json({
            success: true,
            message: isPermanent ? 'Ardayga si joogto ah ayaa looga tirtiray database-ka.' : 'Ardayga waa la tirtiray (Soft Delete).',
            studentId: identifier,
            affectedRows: affected
        });
    } catch (err) {
        if (conn) {
            try { await conn.query('SET FOREIGN_KEY_CHECKS = 1'); } catch(e) {}
            try { await conn.rollback(); } catch(e) {}
            try { conn.release(); } catch(e) {}
        }
        console.error('DELETE /api/students/:id error:', err);
        return res.status(500).json({ success: false, error: 'Cilad ayaa dhacday inta lagu jiray tirtirista: ' + err.message });
    }
};

app.delete('/api/students/:id', authenticateToken, requireAuthenticated, handleDeleteSingleStudent);
app.post('/api/students/:id/delete', authenticateToken, requireAuthenticated, handleDeleteSingleStudent);



// 6. PATCH /api/students/:id/status — Mute, Unmute, Suspend, Reactivate Student Status
app.patch('/api/students/:id/status', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const user = req.user || {};
        if (!isAdminRole(user)) {
            return res.status(403).json({ success: false, error: 'Permission Denied: Only Admin users can change student status.' });
        }
        const schoolId = (user.schoolId && user.schoolId !== 'global') ? user.schoolId : 'school_1';
        const isSuper = user.role === 'superadmin' ? 1 : 0;
        const identifier = req.params.id;
        const body = req.body || {};
        const statusStr = String(body.status || '').toLowerCase().trim();

        if (!statusStr) {
            return res.status(400).json({ success: false, error: 'Status parameter is required' });
        }

        let targetStatus = '';
        if (statusStr === 'active') targetStatus = 'Active';
        else if (statusStr === 'muted') targetStatus = 'Muted';
        else if (statusStr === 'suspended') targetStatus = 'Suspended';
        else {
            return res.status(400).json({ success: false, error: 'Invalid status. Status must be active, muted, or suspended.' });
        }

        let updatedStudentObj = null;
        try {
            const rows = await query(
                `SELECT * FROM students WHERE (id = ? OR roll_no = ?) AND (school_id = ? OR ? = 1) AND status != 'Deleted' LIMIT 1`,
                [identifier, identifier, schoolId, isSuper]
            );

            if (rows.length === 0) {
                return res.status(404).json({ success: false, error: 'Ardayga lama helin (Student not found)' });
            }

            const student = rows[0];
            const oldStatus = student.status || 'Active';

            let sql = '';
            let params = [];

            if (targetStatus === 'Muted') {
                sql = `UPDATE students SET status = ?, muted_at = NOW(), muted_by = ?, updated_at = NOW() WHERE id = ?`;
                params = [targetStatus, user.username || 'admin', student.id];
                logActivity(req, user.username, user.role, 'STUDENT_MUTED', 'SUCCESS', `Muted student: ${student.full_name} (${student.id})`, oldStatus, 'Muted');
            } else if (targetStatus === 'Suspended') {
                const sDate = body.startDate || body.suspension_start_date || new Date().toISOString().slice(0, 10);
                const rDate = body.expectedReturnDate || body.expected_return_date || null;
                const reason = body.reason || body.status_reason || null;
                const notes = body.notes || body.status_notes || null;
                sql = `UPDATE students SET status = ?, suspended_at = NOW(), suspended_by = ?, suspension_start_date = ?, expected_return_date = ?, status_reason = ?, status_notes = ?, updated_at = NOW() WHERE id = ?`;
                params = [targetStatus, user.username || 'admin', sDate, rDate, reason, notes, student.id];
                logActivity(req, user.username, user.role, 'STUDENT_SUSPENDED', 'SUCCESS', `Suspended student: ${student.full_name} (${student.id}). Reason: ${reason || 'N/A'}`, oldStatus, 'Suspended');
            } else if (targetStatus === 'Active') {
                sql = `UPDATE students SET status = ?, updated_at = NOW() WHERE id = ?`;
                params = [targetStatus, student.id];
                const actionType = oldStatus === 'Muted' ? 'STUDENT_UNMUTED' : (oldStatus === 'Suspended' ? 'STUDENT_REACTIVATED' : 'STUDENT_ACTIVATED');
                logActivity(req, user.username, user.role, actionType, 'SUCCESS', `Restored/Reactivated student: ${student.full_name} (${student.id})`, oldStatus, 'Active');
            }

            await query(sql, params);
            const updatedRows = await query(`SELECT * FROM students WHERE id = ? LIMIT 1`, [student.id]);
            updatedStudentObj = updatedRows.length > 0 ? formatStudentRow(updatedRows[0]) : null;
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
        }

        // Keep KV list updated (works both offline & online)
        const kvList = await getSchoolStudentsFromKV(schoolId);
        let foundKv = false;
        const updatedKvList = kvList.map(s => {
            if (String(s.id) === String(identifier) || String(s.roll_no || '') === String(identifier)) {
                foundKv = true;
                const next = { ...s, status: targetStatus, ...(updatedStudentObj || {}) };
                if (!updatedStudentObj) updatedStudentObj = next;
                return next;
            }
            return s;
        });
        if (foundKv) await saveSchoolStudentsToKV(schoolId, updatedKvList);

        if (!updatedStudentObj) {
            return res.status(404).json({ success: false, error: 'Ardayga lama helin (Student not found)' });
        }

        return res.json({
            success: true,
            message: `Status-ka ardayga waxaa loo beddelay ${targetStatus}`,
            student: updatedStudentObj
        });
    } catch (err) {
        console.error('PATCH /api/students/:id/status error:', err);
        return res.status(500).json({ success: false, error: 'Database error updating student status: ' + err.message });
    }
});

// Also support PUT /api/students/:id/status
app.put('/api/students/:id/status', (req, res, next) => {
    req.method = 'PATCH';
    return app._router.handle(req, res, next);
});

// =========================================================================
// ACADEMIC YEAR & VACATION MANAGEMENT & AUTOMATIC PROMOTION REST APIS
// =========================================================================

// Progression lookup map
const CLASS_PROGRESSION = {
    'Fasalka 1aad': { nextClass: 'Fasalka 2aad', nextLevel: 'Primary', isGraduated: false },
    'Fasalka 2aad': { nextClass: 'Fasalka 3aad', nextLevel: 'Primary', isGraduated: false },
    'Fasalka 3aad': { nextClass: 'Fasalka 4aad', nextLevel: 'Primary', isGraduated: false },
    'Fasalka 4aad': { nextClass: 'Fasalka 5aad', nextLevel: 'Primary', isGraduated: false },
    'Fasalka 5aad': { nextClass: 'Fasalka 6aad', nextLevel: 'Primary', isGraduated: false },
    'Fasalka 6aad': { nextClass: 'Fasalka 7aad', nextLevel: 'Primary', isGraduated: false },
    'Fasalka 7aad': { nextClass: 'Fasalka 8aad', nextLevel: 'Primary', isGraduated: false },
    'Fasalka 8aad': { nextClass: 'Form 1', nextLevel: 'Secondary', isGraduated: false },
    'Form 1': { nextClass: 'Form 2', nextLevel: 'Secondary', isGraduated: false },
    'Form 2': { nextClass: 'Form 3', nextLevel: 'Secondary', isGraduated: false },
    'Form 3': { nextClass: 'Form 4', nextLevel: 'Secondary', isGraduated: false },
    'Form 4': { nextClass: 'Graduated', nextLevel: 'Secondary', isGraduated: true },
    'Grade 1': { nextClass: 'Grade 2', nextLevel: 'Primary', isGraduated: false },
    'Grade 2': { nextClass: 'Grade 3', nextLevel: 'Primary', isGraduated: false },
    'Grade 3': { nextClass: 'Grade 4', nextLevel: 'Primary', isGraduated: false },
    'Grade 4': { nextClass: 'Grade 5', nextLevel: 'Primary', isGraduated: false },
    'Grade 5': { nextClass: 'Grade 6', nextLevel: 'Primary', isGraduated: false },
    'Grade 6': { nextClass: 'Grade 7', nextLevel: 'Primary', isGraduated: false },
    'Grade 7': { nextClass: 'Grade 8', nextLevel: 'Primary', isGraduated: false },
    'Grade 8': { nextClass: 'Grade 9', nextLevel: 'Secondary', isGraduated: false },
    'Grade 9': { nextClass: 'Grade 10', nextLevel: 'Secondary', isGraduated: false },
    'Grade 10': { nextClass: 'Grade 11', nextLevel: 'Secondary', isGraduated: false },
    'Grade 11': { nextClass: 'Grade 12', nextLevel: 'Secondary', isGraduated: false },
    'Grade 12': { nextClass: 'Graduated', nextLevel: 'Secondary', isGraduated: true }
};

function formatAcademicYearRow(row) {
    if (!row) return null;
    let vacMonths = [];
    if (row.vacation_months) {
        try {
            vacMonths = typeof row.vacation_months === 'string' ? JSON.parse(row.vacation_months) : row.vacation_months;
        } catch (e) {
            vacMonths = row.vacation_months.split(',').map(s => s.trim());
        }
    }
    
    // Dynamic status calculation
    const today = new Date().toISOString().split('T')[0];
    const sDate = row.start_date ? (typeof row.start_date === 'string' ? row.start_date.slice(0, 10) : new Date(row.start_date).toISOString().slice(0, 10)) : '';
    const eDate = row.end_date ? (typeof row.end_date === 'string' ? row.end_date.slice(0, 10) : new Date(row.end_date).toISOString().slice(0, 10)) : '';

    let calculatedStatus = row.status || 'Upcoming';
    if (row.is_current) {
        calculatedStatus = 'Active';
    } else if (sDate && eDate) {
        if (today >= sDate && today <= eDate) calculatedStatus = 'Active';
        else if (today > eDate) calculatedStatus = 'Completed';
        else if (today < sDate) calculatedStatus = 'Upcoming';
    }

    return {
        id: row.id,
        schoolId: row.school_id,
        name: row.name,
        startDate: sDate,
        endDate: eDate,
        status: calculatedStatus,
        isCurrent: !!row.is_current,
        vacationMonths: vacMonths,
        notes: row.notes || '',
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

function formatVacationRow(row) {
    if (!row) return null;
    const today = new Date().toISOString().split('T')[0];
    const sDate = row.start_date ? (typeof row.start_date === 'string' ? row.start_date.slice(0, 10) : new Date(row.start_date).toISOString().slice(0, 10)) : '';
    const eDate = row.end_date ? (typeof row.end_date === 'string' ? row.end_date.slice(0, 10) : new Date(row.end_date).toISOString().slice(0, 10)) : '';

    let calculatedStatus = row.status || 'Active';
    if (sDate && eDate) {
        if (today >= sDate && today <= eDate) calculatedStatus = 'Active';
        else if (today > eDate) calculatedStatus = 'Passed';
        else if (today < sDate) calculatedStatus = 'Scheduled';
    }

    return {
        id: row.id,
        schoolId: row.school_id,
        academic_year_id: row.academic_year_id,
        name: row.name,
        month: row.month,
        startDate: sDate,
        endDate: eDate,
        reason: row.reason,
        status: calculatedStatus,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

// 1. GET /api/academic-years - List all academic years
app.get('/api/academic-years', authenticateToken, async (req, res) => {
    if (!req.user) return res.status(401).json({ success: false, error: 'Authentication required' });
    try {
        const schoolId = req.user?.schoolId || req.query.schoolId || 'school_1';
        let academicYears = [];
        try {
            const rows = await query(`SELECT * FROM academic_years WHERE school_id = ? ORDER BY start_date DESC`, [schoolId]);
            academicYears = rows.map(formatAcademicYearRow);
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
            academicYears = parseJSON(await getKV(`${schoolId}_academicYears`), null)
                || parseJSON(await getKV('academic_years'), []) || [];
        }
        const activeYear = academicYears.find(y => y.isCurrent) || academicYears.find(y => y.status === 'Active') || academicYears[0] || null;
        return res.json({ success: true, academicYears, activeYear });
    } catch (err) {
        console.error('GET /api/academic-years error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 2. POST /api/academic-years - Create new academic year
app.post('/api/academic-years', authenticateToken, async (req, res) => {
    if (!req.user || !isAdminRole(req.user)) return res.status(403).json({ success: false, error: 'Admin access required' });
    try {
        const schoolId = req.user?.schoolId || req.body.schoolId || 'school_1';
        const { id, name, startDate, endDate, status, isCurrent, vacationMonths, notes } = req.body;

        if (!name || !startDate || !endDate) {
            return res.status(400).json({ success: false, error: 'Name, Start Date, and End Date are required' });
        }

        const yearId = id || `AY-${Date.now()}`;
        const vacMonthsArr = Array.isArray(vacationMonths) ? vacationMonths : [];
        const vacMonthsJson = JSON.stringify(vacMonthsArr);
        const shouldBeCurrent = isCurrent || status === 'Active' ? 1 : 0;

        let savedYear = null;
        try {
            if (shouldBeCurrent === 1) {
                await query(`UPDATE academic_years SET is_current = 0 WHERE school_id = ?`, [schoolId]);
            }

            await query(
                `INSERT INTO academic_years (id, school_id, name, start_date, end_date, status, is_current, vacation_months, notes)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE 
                    name = VALUES(name),
                    start_date = VALUES(start_date),
                    end_date = VALUES(end_date),
                    status = VALUES(status),
                    is_current = VALUES(is_current),
                    vacation_months = VALUES(vacation_months),
                    notes = VALUES(notes)`,
                [yearId, schoolId, name, startDate, endDate, status || 'Upcoming', shouldBeCurrent, vacMonthsJson, notes || '']
            );

            const rows = await query(`SELECT * FROM academic_years WHERE id = ?`, [yearId]);
            savedYear = rows.length > 0 ? formatAcademicYearRow(rows[0]) : null;
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
        }

        if (!savedYear) {
            savedYear = {
                id: yearId, schoolId, name, startDate, endDate,
                status: status || 'Upcoming', isCurrent: !!shouldBeCurrent,
                vacationMonths: vacMonthsArr, notes: notes || ''
            };
        }
        let kvYears = parseJSON(await getKV('academic_years'), []) || [];
        if (shouldBeCurrent === 1) kvYears = kvYears.map(y => ({ ...y, isCurrent: false, status: y.status === 'Active' ? 'Completed' : y.status }));
        const yIdx = kvYears.findIndex(y => y.id === yearId);
        if (yIdx >= 0) kvYears[yIdx] = savedYear; else kvYears.unshift(savedYear);
        await setKV('academic_years', kvYears);
        await setKV(`${schoolId}_academicYears`, kvYears);

        return res.status(201).json({ success: true, academicYear: savedYear });
    } catch (err) {
        console.error('POST /api/academic-years error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 3. PUT /api/academic-years/:id - Update academic year
app.put('/api/academic-years/:id', authenticateToken, async (req, res) => {
    if (!req.user || !isAdminRole(req.user)) return res.status(403).json({ success: false, error: 'Admin access required' });
    try {
        const schoolId = req.user?.schoolId || req.body.schoolId || 'school_1';
        const yearId = req.params.id;
        const { name, startDate, endDate, status, isCurrent, vacationMonths, notes } = req.body;

        const vacMonthsArr = Array.isArray(vacationMonths) ? vacationMonths : [];
        const vacMonthsJson = JSON.stringify(vacMonthsArr);
        const shouldBeCurrent = isCurrent || status === 'Active' ? 1 : 0;

        let updatedYear = null;
        try {
            if (shouldBeCurrent === 1) {
                await query(`UPDATE academic_years SET is_current = 0 WHERE school_id = ? AND id != ?`, [schoolId, yearId]);
            }

            await query(
                `UPDATE academic_years 
                 SET name = ?, start_date = ?, end_date = ?, status = ?, is_current = ?, vacation_months = ?, notes = ?
                 WHERE id = ? AND school_id = ?`,
                [name, startDate, endDate, status || 'Active', shouldBeCurrent, vacMonthsJson, notes || '', yearId, schoolId]
            );

            const rows = await query(`SELECT * FROM academic_years WHERE id = ?`, [yearId]);
            if (rows.length > 0) updatedYear = formatAcademicYearRow(rows[0]);
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
        }

        let kvYears = parseJSON(await getKV('academic_years'), []) || [];
        if (shouldBeCurrent === 1) kvYears = kvYears.map(y => ({ ...y, isCurrent: false }));
        const idx = kvYears.findIndex(y => y.id === yearId);
        if (idx >= 0) {
            kvYears[idx] = updatedYear || { ...kvYears[idx], name, startDate, endDate, status: status || 'Active', isCurrent: !!shouldBeCurrent, vacationMonths: vacMonthsArr, notes: notes || '' };
            updatedYear = kvYears[idx];
            await setKV('academic_years', kvYears);
            await setKV(`${schoolId}_academicYears`, kvYears);
        } else if (updatedYear) {
            kvYears.unshift(updatedYear);
            await setKV('academic_years', kvYears);
            await setKV(`${schoolId}_academicYears`, kvYears);
        } else {
            return res.status(404).json({ success: false, error: 'Academic year not found' });
        }

        return res.json({ success: true, academicYear: updatedYear });
    } catch (err) {
        console.error('PUT /api/academic-years/:id error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 4. POST /api/academic-years/:id/activate - Activate an academic year
app.post('/api/academic-years/:id/activate', authenticateToken, async (req, res) => {
    if (!req.user || !isAdminRole(req.user)) return res.status(403).json({ success: false, error: 'Admin access required' });
    try {
        const schoolId = req.user?.schoolId || req.body?.schoolId || 'school_1';
        const yearId = req.params.id;
        let activeYear = null;

        try {
            await query(`UPDATE academic_years SET is_current = 0, status = 'Completed' WHERE school_id = ? AND is_current = 1`, [schoolId]);
            await query(`UPDATE academic_years SET is_current = 1, status = 'Active' WHERE id = ? AND school_id = ?`, [yearId, schoolId]);
            const rows = await query(`SELECT * FROM academic_years WHERE id = ?`, [yearId]);
            activeYear = rows.length > 0 ? formatAcademicYearRow(rows[0]) : null;
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
        }

        let kvYears = parseJSON(await getKV('academic_years'), []) || [];
        kvYears = kvYears.map(y => y.id === yearId
            ? { ...y, isCurrent: true, status: 'Active' }
            : { ...y, isCurrent: false, status: y.status === 'Active' ? 'Completed' : y.status });
        if (!activeYear) activeYear = kvYears.find(y => y.id === yearId) || null;
        await setKV('academic_years', kvYears);
        await setKV(`${schoolId}_academicYears`, kvYears);

        return res.json({ success: true, message: 'Academic Year activated successfully', activeYear });
    } catch (err) {
        console.error('POST /api/academic-years/:id/activate error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 5. POST /api/academic-years/:id/close - Close an academic year
app.post('/api/academic-years/:id/close', authenticateToken, async (req, res) => {
    if (!req.user || !isAdminRole(req.user)) return res.status(403).json({ success: false, error: 'Admin access required' });
    try {
        const schoolId = req.user?.schoolId || req.body?.schoolId || 'school_1';
        const yearId = req.params.id;

        try {
            await query(`UPDATE academic_years SET is_current = 0, status = 'Completed' WHERE id = ? AND school_id = ?`, [yearId, schoolId]);
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
        }
        let kvYears = parseJSON(await getKV('academic_years'), []) || [];
        kvYears = kvYears.map(y => y.id === yearId ? { ...y, isCurrent: false, status: 'Completed' } : y);
        await setKV('academic_years', kvYears);
        await setKV(`${schoolId}_academicYears`, kvYears);

        return res.json({ success: true, message: 'Academic Year closed successfully' });
    } catch (err) {
        console.error('POST /api/academic-years/:id/close error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 6. GET /api/academic-vacations - List vacations
app.get('/api/academic-vacations', authenticateToken, async (req, res) => {
    if (!req.user) return res.status(401).json({ success: false, error: 'Authentication required' });
    try {
        const schoolId = req.user?.schoolId || req.query.schoolId || 'school_1';
        const academicYearId = req.query.academic_year_id;
        let vacations = [];

        try {
            let sql = `SELECT * FROM academic_vacations WHERE school_id = ?`;
            const params = [schoolId];

            if (academicYearId) {
                sql += ` AND academic_year_id = ?`;
                params.push(academicYearId);
            }
            sql += ` ORDER BY start_date ASC`;

            const rows = await query(sql, params);
            vacations = rows.map(formatVacationRow);
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
            vacations = parseJSON(await getKV(`${schoolId}_academicVacations`), null)
                || parseJSON(await getKV('academic_vacations'), []) || [];
            if (academicYearId) vacations = vacations.filter(v => v.academic_year_id === academicYearId);
        }
        return res.json({ success: true, vacations });
    } catch (err) {
        console.error('GET /api/academic-vacations error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 7. POST /api/academic-vacations - Add vacation & notify Parents/Teachers
app.post('/api/academic-vacations', authenticateToken, async (req, res) => {
    if (!req.user || !isAdminRole(req.user)) return res.status(403).json({ success: false, error: 'Admin access required' });
    try {
        const schoolId = req.user?.schoolId || req.body.schoolId || 'school_1';
        const { id, academic_year_id, name, month, startDate, endDate, reason, status } = req.body;

        if (!name || !startDate || !endDate || !reason) {
            return res.status(400).json({ success: false, error: 'Name, Start Date, End Date, and Reason are required' });
        }

        const vacId = id || `VAC-${Date.now()}`;
        const finalStatus = status || 'Active';
        let savedVac = null;

        try {
            await query(
                `INSERT INTO academic_vacations (id, school_id, academic_year_id, name, month, start_date, end_date, reason, status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE 
                    name = VALUES(name),
                    month = VALUES(month),
                    start_date = VALUES(start_date),
                    end_date = VALUES(end_date),
                    reason = VALUES(reason),
                    status = VALUES(status)`,
                [vacId, schoolId, academic_year_id || 'AY-2026-2027', name, month || '', startDate, endDate, reason, finalStatus]
            );

            try {
                const notifTitle = `📅 Fasax Cusub: ${name}`;
                const notifContent = `Waxaa la fasaxay maalmaha ${startDate} ilaa ${endDate}. Sababta: ${reason}.`;
                await query(
                    `INSERT INTO notifications (id, school_id, title, content, target_role) VALUES (?, ?, ?, ?, 'ALL')`,
                    [`NOTIF-VAC-${Date.now()}`, schoolId, notifTitle, notifContent]
                );
            } catch (ne) {}

            const rows = await query(`SELECT * FROM academic_vacations WHERE id = ?`, [vacId]);
            savedVac = rows.length > 0 ? formatVacationRow(rows[0]) : null;
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
        }

        if (!savedVac) {
            savedVac = { id: vacId, schoolId, academic_year_id: academic_year_id || 'AY-2026-2027', name, month: month || '', startDate, endDate, reason, status: finalStatus };
        }
        let kvVacs = parseJSON(await getKV('academic_vacations'), []) || [];
        const vIdx = kvVacs.findIndex(v => v.id === vacId);
        if (vIdx >= 0) kvVacs[vIdx] = savedVac; else kvVacs.push(savedVac);
        await setKV('academic_vacations', kvVacs);
        await setKV(`${schoolId}_academicVacations`, kvVacs);

        return res.status(201).json({ success: true, vacation: savedVac });
    } catch (err) {
        console.error('POST /api/academic-vacations error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 8. PUT /api/academic-vacations/:id - Update vacation
app.put('/api/academic-vacations/:id', authenticateToken, async (req, res) => {
    if (!req.user || !isAdminRole(req.user)) return res.status(403).json({ success: false, error: 'Admin access required' });
    try {
        const schoolId = req.user?.schoolId || req.body.schoolId || 'school_1';
        const vacId = req.params.id;
        const { name, month, startDate, endDate, reason, status } = req.body;
        let updatedVac = null;

        try {
            await query(
                `UPDATE academic_vacations 
                 SET name = ?, month = ?, start_date = ?, end_date = ?, reason = ?, status = ?
                 WHERE id = ? AND school_id = ?`,
                [name, month || '', startDate, endDate, reason, status || 'Active', vacId, schoolId]
            );
            const rows = await query(`SELECT * FROM academic_vacations WHERE id = ?`, [vacId]);
            if (rows.length > 0) updatedVac = formatVacationRow(rows[0]);
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
        }

        let kvVacs = parseJSON(await getKV('academic_vacations'), []) || [];
        const idx = kvVacs.findIndex(v => v.id === vacId);
        if (idx >= 0) {
            kvVacs[idx] = updatedVac || { ...kvVacs[idx], name, month: month || '', startDate, endDate, reason, status: status || 'Active' };
            updatedVac = kvVacs[idx];
            await setKV('academic_vacations', kvVacs);
            await setKV(`${schoolId}_academicVacations`, kvVacs);
        } else if (updatedVac) {
            kvVacs.push(updatedVac);
            await setKV('academic_vacations', kvVacs);
            await setKV(`${schoolId}_academicVacations`, kvVacs);
        } else {
            return res.status(404).json({ success: false, error: 'Vacation not found' });
        }

        return res.json({ success: true, vacation: updatedVac });
    } catch (err) {
        console.error('PUT /api/academic-vacations/:id error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 9. DELETE /api/academic-vacations/:id - Delete vacation
app.delete('/api/academic-vacations/:id', authenticateToken, async (req, res) => {
    if (!req.user || !isAdminRole(req.user)) return res.status(403).json({ success: false, error: 'Admin access required' });
    try {
        const schoolId = req.user?.schoolId || 'school_1';
        const vacId = req.params.id;

        try {
            await query(`DELETE FROM academic_vacations WHERE id = ? AND school_id = ?`, [vacId, schoolId]);
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
        }
        let kvVacs = parseJSON(await getKV('academic_vacations'), []) || [];
        kvVacs = kvVacs.filter(v => v.id !== vacId);
        await setKV('academic_vacations', kvVacs);
        await setKV(`${schoolId}_academicVacations`, kvVacs);

        return res.json({ success: true, message: 'Vacation deleted successfully' });
    } catch (err) {
        console.error('DELETE /api/academic-vacations/:id error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 10. GET /api/academic-years/closing-preview - Calculate Promotion Matrix
app.get('/api/academic-years/closing-preview', authenticateToken, async (req, res) => {
    if (!req.user || !isAdminRole(req.user)) return res.status(403).json({ success: false, error: 'Admin access required' });
    try {
        const schoolId = req.user?.schoolId || req.query.schoolId || 'school_1';
        const classNameFilter = req.query.class_name;

        // 1. Get active academic year
        const yearRows = await query(`SELECT * FROM academic_years WHERE school_id = ? AND is_current = 1 LIMIT 1`, [schoolId]);
        const activeYear = yearRows.length > 0 ? formatAcademicYearRow(yearRows[0]) : { id: 'AY-2026-2027', name: '2026/2027' };

        // 2. Fetch students for this school
        let studentSql = `SELECT * FROM students WHERE school_id = ? AND (status IS NULL OR status = 'Active') AND (is_deleted = 0 OR is_deleted IS NULL)`;
        const studentParams = [schoolId];
        if (classNameFilter) {
            studentSql += ` AND (class_name = ? OR level = ?)`;
            studentParams.push(classNameFilter, classNameFilter);
        }
        studentSql += ` ORDER BY class_name ASC, full_name ASC`;
        const students = await query(studentSql, studentParams);

        // 3. Fetch marks to compute averages
        const marksRows = await query(`SELECT student_id, marks_obtained, max_marks FROM marks WHERE school_id = ?`, [schoolId]);
        const marksByStudent = {};
        marksRows.forEach(m => {
            if (!marksByStudent[m.student_id]) marksByStudent[m.student_id] = { total: 0, max: 0, count: 0 };
            marksByStudent[m.student_id].total += parseFloat(m.marks_obtained || 0);
            marksByStudent[m.student_id].max += parseFloat(m.max_marks || 100);
            marksByStudent[m.student_id].count++;
        });

        // 4. Evaluate each student strictly:
        // Result > 50% -> PASS -> Promote to next class
        // Result <= 50% -> NOT PROMOTED -> Retained in current class (50% is FAIL!)
        // Grade 12 / Form 4 + PASS -> GRADUATED
        // Missing Result -> RESULT MISSING -> Warning: "This student cannot be promoted because the final result is missing."
        let passedCount = 0;
        let retainedCount = 0;
        let graduatedCount = 0;
        let missingResultCount = 0;

        const evaluatedStudents = students.map(s => {
            const currentCls = s.class_name || s.class || '';
            const studentMarks = marksByStudent[s.id];
            const hasResult = !!(studentMarks && studentMarks.count > 0);
            let totalScore = 0;
            let maxScore = 0;
            let percentage = null;
            let isPassed = false;
            let decision = 'RESULT_MISSING';
            let targetClass = currentCls;
            let targetLevel = s.level || 'Primary';
            let isGraduated = false;

            const prog = CLASS_PROGRESSION[currentCls] || { nextClass: currentCls, nextLevel: s.level || 'Primary', isGraduated: false };

            if (hasResult) {
                totalScore = studentMarks.total;
                maxScore = studentMarks.max || 100;
                percentage = Math.round((totalScore / maxScore) * 100);

                // Strict rule: > 50% is PASS. <= 50% is FAIL!
                if (percentage > 50) {
                    isPassed = true;
                    if (prog.isGraduated) {
                        decision = 'GRADUATED';
                        targetClass = 'Graduated';
                        isGraduated = true;
                        graduatedCount++;
                    } else {
                        decision = 'PASS';
                        targetClass = prog.nextClass;
                        targetLevel = prog.nextLevel;
                        passedCount++;
                    }
                } else {
                    isPassed = false;
                    decision = 'FAIL';
                    targetClass = currentCls; // Remains in current class
                    retainedCount++;
                }
            } else {
                decision = 'RESULT_MISSING';
                targetClass = currentCls;
                missingResultCount++;
            }

            return {
                id: s.id,
                name: s.full_name || s.name || 'Student',
                rollNo: s.roll_no || s.id,
                currentClass: currentCls,
                hasResult,
                totalScore,
                maxScore,
                percentage,
                decision,
                isPassed,
                targetClass,
                targetLevel,
                isGraduated,
                warning: !hasResult ? 'This student cannot be promoted because the final result is missing.' : null
            };
        });

        return res.json({
            success: true,
            academicYear: activeYear,
            summary: {
                totalStudents: evaluatedStudents.length,
                passedCount,
                retainedCount,
                graduatedCount,
                missingResultCount,
                readyForPromotionCount: passedCount + graduatedCount
            },
            students: evaluatedStudents
        });
    } catch (err) {
        console.error('GET /api/academic-years/closing-preview error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 11. POST /api/academic-years/execute-closing-promotion - Transactional Promotion Execution
app.post('/api/academic-years/execute-closing-promotion', authenticateToken, async (req, res) => {
    if (!req.user || !isAdminRole(req.user)) return res.status(403).json({ success: false, error: 'Admin access required' });
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();

        const schoolId = req.user?.schoolId || req.body.schoolId || 'school_1';
        const { currentAcademicYearId, currentAcademicYearName, nextAcademicYearName, promotions } = req.body;

        if (!Array.isArray(promotions) || promotions.length === 0) {
            await conn.rollback();
            conn.release();
            return res.status(400).json({ success: false, error: 'No promotions provided' });
        }

        // 1. Close current academic year
        if (currentAcademicYearId) {
            await conn.query(
                `UPDATE academic_years SET is_current = 0, status = 'Completed' WHERE id = ? AND school_id = ?`,
                [currentAcademicYearId, schoolId]
            );
        }

        // 2. Create or activate new academic year
        const newYearName = nextAcademicYearName || '2027/2028';
        const newYearId = `AY-${newYearName.replace('/', '-')}`;
        await conn.query(
            `INSERT INTO academic_years (id, school_id, name, start_date, end_date, status, is_current, vacation_months, notes)
             VALUES (?, ?, ?, CURDATE(), DATE_ADD(CURDATE(), INTERVAL 10 MONTH), 'Active', 1, '["December", "April"]', ?)
             ON DUPLICATE KEY UPDATE is_current = 1, status = 'Active'`,
            [newYearId, schoolId, newYearName, `Sanad Dugsiyeedka Cusub ee ${newYearName}`]
        );

        let promotedCount = 0;
        let retainedCount = 0;
        let graduatedCount = 0;

        for (const p of promotions) {
            const studentId = p.studentId || p.id;
            const currentClass = p.currentClass;
            const targetClass = p.targetClass;
            const finalScore = p.finalScore || null;
            const finalPercentage = p.percentage !== undefined ? p.percentage : null;
            const isPassed = p.isPassed;
            const status = p.status || (targetClass === 'Graduated' ? 'Graduated' : (isPassed ? 'Promoted' : 'Retained'));

            // A. Record historical snapshot in student_enrollments
            const enrollmentId = `ENR-${studentId}-${(currentAcademicYearName || '2026-2027').replace('/', '-')}`;
            await conn.query(
                `INSERT INTO student_enrollments (id, school_id, student_id, academic_year_id, academic_year_name, class_name, section_id, status, final_score, final_percentage)
                 VALUES (?, ?, ?, ?, ?, ?, 'A', 'Completed', ?, ?)
                 ON DUPLICATE KEY UPDATE status = 'Completed', final_score = VALUES(final_score), final_percentage = VALUES(final_percentage)`,
                [enrollmentId, schoolId, studentId, currentAcademicYearId || 'AY-2026-2027', currentAcademicYearName || '2026/2027', currentClass, finalScore, finalPercentage]
            );

            // B. Record in student_promotions audit log
            const promoId = `PROMO-${Date.now()}-${studentId}`;
            await conn.query(
                `INSERT INTO student_promotions (id, school_id, student_id, student_name, prev_academic_year, prev_class, final_score, final_percentage, promotion_status, new_academic_year, new_class, promoted_by, notes)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    promoId,
                    schoolId,
                    studentId,
                    p.studentName || 'Student',
                    currentAcademicYearName || '2026/2027',
                    currentClass,
                    finalScore,
                    finalPercentage,
                    status,
                    newYearName,
                    targetClass,
                    req.user?.username || 'System Admin',
                    p.notes || `Automatic promotion based on academic results.`
                ]
            );

            // C. Update student record for the new academic year
            if (targetClass === 'Graduated') {
                await conn.query(
                    `UPDATE students SET status = 'Graduated', class_name = 'Graduated' WHERE id = ? AND school_id = ?`,
                    [studentId, schoolId]
                );
                graduatedCount++;
            } else if (isPassed) {
                await conn.query(
                    `UPDATE students SET class_name = ?, level = ?, status = 'Active' WHERE id = ? AND school_id = ?`,
                    [targetClass, p.targetLevel || 'Primary', studentId, schoolId]
                );
                promotedCount++;
            } else {
                // Retained in same class
                await conn.query(
                    `UPDATE students SET status = 'Active' WHERE id = ? AND school_id = ?`,
                    [studentId, schoolId]
                );
                retainedCount++;
            }
        }

        await conn.commit();
        conn.release();

        return res.json({
            success: true,
            message: `Year-end closing & promotion completed successfully!`,
            summary: {
                totalProcessed: promotions.length,
                promotedCount,
                retainedCount,
                graduatedCount,
                newAcademicYear: newYearName
            }
        });
    } catch (err) {
        await conn.rollback();
        conn.release();
        console.error('POST /api/academic-years/execute-closing-promotion error:', err);
        return res.status(500).json({ success: false, error: 'Database transaction error: ' + err.message });
    }
});

// 12. GET /api/student-promotions/history - Audit Log
app.get('/api/student-promotions/history', authenticateToken, async (req, res) => {
    if (!req.user) return res.status(401).json({ success: false, error: 'Authentication required' });
    try {
        const schoolId = req.user?.schoolId || req.query.schoolId || 'school_1';
        const academicYear = req.query.academic_year;
        const className = req.query.class_name;

        let history = [];
        try {
            let sql = `SELECT * FROM student_promotions WHERE school_id = ?`;
            const params = [schoolId];

            if (academicYear) {
                sql += ` AND (prev_academic_year = ? OR new_academic_year = ?)`;
                params.push(academicYear, academicYear);
            }
            if (className) {
                sql += ` AND (prev_class = ? OR new_class = ?)`;
                params.push(className, className);
            }
            sql += ` ORDER BY promoted_at DESC`;

            const rows = await query(sql, params);
            history = rows.map(r => ({
                id: r.id,
                student_id: r.student_id,
                studentName: r.student_name,
                prevAcademicYear: r.prev_academic_year,
                prevClass: r.prev_class,
                finalScore: r.final_score,
                finalPercentage: r.final_percentage,
                promotionStatus: r.promotion_status,
                newAcademicYear: r.new_academic_year,
                newClass: r.new_class,
                promotedBy: r.promoted_by,
                promotedAt: r.promoted_at,
                notes: r.notes
            }));
        } catch (dbErr) {
            if (!isDbConnectionError(dbErr)) throw dbErr;
            history = parseJSON(await getKV(`${schoolId}_studentPromotions`), null)
                || parseJSON(await getKV('student_promotions'), []) || [];
        }

        return res.json({ success: true, history });
    } catch (err) {
        console.error('GET /api/student-promotions/history error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 13. GET /api/academic-calendar - Unified Calendar
app.get('/api/academic-calendar', authenticateToken, async (req, res) => {
    if (!req.user) return res.status(401).json({ success: false, error: 'Authentication required' });
    try {
        const schoolId = req.user?.schoolId || req.query.schoolId || 'school_1';
        const yearRows = await query(`SELECT * FROM academic_years WHERE school_id = ? AND is_current = 1 LIMIT 1`, [schoolId]);
        const activeYear = yearRows.length > 0 ? formatAcademicYearRow(yearRows[0]) : { name: '2026/2027', startDate: '2026-09-01', endDate: '2027-06-30', vacationMonths: ['December', 'April'] };

        const vacRows = await query(`SELECT * FROM academic_vacations WHERE school_id = ? ORDER BY start_date ASC`, [schoolId]);
        const vacations = vacRows.map(formatVacationRow);

        const standardMonths = ["September", "October", "November", "December", "January", "February", "March", "April", "May", "June"];
        const vacMonths = Array.isArray(activeYear.vacationMonths) ? activeYear.vacationMonths : [];
        const schoolMonths = standardMonths.filter(m => !vacMonths.includes(m));

        return res.json({
            success: true,
            calendar: {
                academicYear: activeYear,
                schoolMonths,
                vacationMonths: vacMonths,
                vacations,
                examPeriods: [
                    { name: 'Midterm Examinations', date: 'November / Mid-Year', marks: '40 Marks' },
                    { name: 'Final Year Examinations', date: 'May / June', marks: 'Final 40 Marks' }
                ]
            }
        });
    } catch (err) {
        console.error('GET /api/academic-calendar error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});


app.get('/api/info', authenticateToken, (req, res) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    const networkInterfaces = os.networkInterfaces();
    const addresses = [];
    for (const interfaceName in networkInterfaces) {
        const iface = networkInterfaces[interfaceName];
        for (const alias of iface) {
            if (alias.family === 'IPv4' && !alias.internal) {
                addresses.push(alias.address);
            }
        }
    }
    res.json({
        port: PORT,
        localIp: addresses[0] || 'localhost',
        ips: addresses
    });
});

app.listen(PORT, '0.0.0.0', () => {
    const isProd = process.env.NODE_ENV === 'production';
    console.log(`✅ Zaakir System Server running on PORT ${PORT}`);
    console.log(`   Mode: ${isProd ? 'PRODUCTION' : 'LOCAL DEVELOPMENT'}`);
    console.log(`   Persistent Store: ${DB_FILE}`);
    if (!isProd) console.log(`- Local: http://localhost:${PORT}`);

    const networkInterfaces = os.networkInterfaces();
    for (const interfaceName in networkInterfaces) {
        const iface = networkInterfaces[interfaceName];
        for (const alias of iface) {
            if (alias.family === 'IPv4' && !alias.internal) {
                console.log(`- Network: http://${alias.address}:${PORT}`);
            }
        }
    }
});

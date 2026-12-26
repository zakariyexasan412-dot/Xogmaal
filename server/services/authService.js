/**
 * Unified Authentication & Shared School Data Service
 * Used by BOTH Main System (/api/*) and Mobile Portal (/mobile/*).
 * Ensures ONE authentication system, ONE password verification system,
 * ONE session/revocation store, and ONE database/KV view.
 */

const crypto = require('crypto');
const { query, isDbConnectionError } = require('../config/db');
const { getKVFile, setKVFile } = require('../config/kv_store');

const JWT_SECRET = process.env.JWT_SECRET || (() => {
    const ephemeral = crypto.randomBytes(48).toString('hex');
    console.warn('[SECURITY WARNING]: JWT_SECRET is not set in environment; generated an ephemeral secret. Set JWT_SECRET in .env for persistent sessions.');
    return ephemeral;
})();
const SESSION_EXPIRY_MS = 24 * 60 * 60 * 1000;

// In-memory active session cache + persisted token revocation store
const sessions = new Map();
const revokedJtis = new Set();
const userRevokedBefore = new Map(); // canonicalKey -> timestamp ms
let revocationLoaded = false;

function parseJSONSafe(raw, fallback = null) {
    if (raw === null || raw === undefined || raw === '') return fallback;
    if (typeof raw !== 'string') return raw;
    try { return JSON.parse(raw); } catch (_) { return fallback; }
}

async function getKV(key) {
    try {
        const rows = await query('SELECT store_value FROM system_kv_store WHERE store_key = ? LIMIT 1', [key]);
        if (rows && rows.length > 0 && rows[0].store_value !== undefined && rows[0].store_value !== null) {
            return rows[0].store_value;
        }
    } catch (_) {}
    return getKVFile(key);
}

async function setKV(key, value) {
    if (value === null || value === undefined) return;
    const valStr = typeof value === 'string' ? value : JSON.stringify(value);
    setKVFile(key, valStr);
    if (key === 'xogmaal_schools') setKVFile('zaakir_schools', valStr);
    else if (key === 'zaakir_schools') setKVFile('xogmaal_schools', valStr);
    try {
        await query(
            'INSERT INTO system_kv_store (store_key, store_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE store_value = VALUES(store_value)',
            [key, valStr]
        );
        if (key === 'xogmaal_schools' || key === 'zaakir_schools') {
            const mirrorKey = key === 'xogmaal_schools' ? 'zaakir_schools' : 'xogmaal_schools';
            await query(
                'INSERT INTO system_kv_store (store_key, store_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE store_value = VALUES(store_value)',
                [mirrorKey, valStr]
            );
        }
    } catch (err) {
        if (!isDbConnectionError(err)) console.error('[authService setKV]:', err.message);
    }
}

async function ensureRevocationLoaded() {
    if (revocationLoaded) return;
    revocationLoaded = true;
    try {
        const raw = await getKV('sys_revoked_sessions');
        const parsed = parseJSONSafe(raw, {});
        const now = Date.now();
        if (parsed && Array.isArray(parsed.jtis)) {
            parsed.jtis.forEach(item => {
                if (item && item.jti && (!item.exp || item.exp > now)) {
                    revokedJtis.add(item.jti);
                }
            });
        }
        if (parsed && parsed.userRevokedBefore && typeof parsed.userRevokedBefore === 'object') {
            Object.entries(parsed.userRevokedBefore).forEach(([k, ts]) => {
                if (typeof ts === 'number') userRevokedBefore.set(k, ts);
            });
        }
    } catch (_) {}
}

async function persistRevocations() {
    try {
        const payload = {
            jtis: Array.from(revokedJtis).slice(-1000).map(jti => ({ jti, exp: Date.now() + SESSION_EXPIRY_MS })),
            userRevokedBefore: Object.fromEntries(userRevokedBefore.entries())
        };
        await setKV('sys_revoked_sessions', payload);
    } catch (_) {}
}

function hashPassword(password) {
    if (!password) return '';
    const str = String(password);
    if (str.startsWith('$scrypt$')) return str;
    const salt = crypto.randomBytes(16).toString('hex');
    const derivedKey = crypto.scryptSync(str, salt, 64);
    return `$scrypt$${salt}$${derivedKey.toString('hex')}`;
}

function verifyPassword(inputPassword, storedHashOrPlain) {
    if (!inputPassword || !storedHashOrPlain) return false;
    const inputStr = String(inputPassword);
    const storedStr = String(storedHashOrPlain);
    if (!storedStr.startsWith('$scrypt$')) {
        const sha256Hash = crypto.createHash('sha256').update(inputStr).digest('hex');
        return inputStr === storedStr || sha256Hash === storedStr;
    }
    try {
        const parts = storedStr.split('$');
        if (parts.length !== 4) return false;
        const salt = parts[2];
        const originalHash = parts[3];
        const derivedKey = crypto.scryptSync(inputStr, salt, 64);
        return crypto.timingSafeEqual(Buffer.from(originalHash, 'hex'), derivedKey);
    } catch (_) {
        return false;
    }
}

function createJWT(payload) {
    const now = Date.now();
    const { schoolLogo, ...slim } = payload || {};
    const jti = slim.jti || crypto.randomBytes(16).toString('hex');
    const fullPayload = {
        ...slim,
        jti,
        iat: slim.iat || now,
        exp: slim.exp || (now + SESSION_EXPIRY_MS)
    };
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
    const signature = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
    return `${header}.${body}.${signature}`;
}

function verifyJWT(token) {
    try {
        if (!token || typeof token !== 'string') return null;
        const parts = token.split('.');
        if (parts.length !== 3) return null;
        const [header, body, signature] = parts;
        const expectedSignature = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
        const sigBuf = Buffer.from(signature, 'utf8');
        const expBuf = Buffer.from(expectedSignature, 'utf8');
        if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
        const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
        if (payload.exp && Date.now() > payload.exp) return null;
        return payload;
    } catch (_) {
        return null;
    }
}

function userRevocationKey(user) {
    if (!user) return '';
    const sid = String(user.schoolId || user.schoolID || 'global').toLowerCase();
    const uname = String(user.username || user.id || '').toLowerCase();
    return `${sid}:${uname}`;
}

async function registerSession(token, payload) {
    await ensureRevocationLoaded();
    const decoded = verifyJWT(token) || {};
    sessions.set(token, { ...payload, ...decoded, expiresAt: decoded.exp || payload.exp || (Date.now() + SESSION_EXPIRY_MS) });
}

async function validateSessionToken(token) {
    if (!token) return { valid: false, reason: 'NO_TOKEN' };
    await ensureRevocationLoaded();

    const emergencyRaw = await getKV('sys_emergency_lockdown');
    const isEmergencyLockdown = emergencyRaw === 'true';

    let session = sessions.get(token);
    if (!session) {
        const jwtPayload = verifyJWT(token);
        if (jwtPayload) {
            session = jwtPayload;
            sessions.set(token, session);
        }
    }

    if (!session) {
        return { valid: false, status: 403, error: 'Access Denied: Invalid Session Token' };
    }

    if (session.jti && revokedJtis.has(session.jti)) {
        sessions.delete(token);
        return { valid: false, status: 401, error: 'Session Logged Out: Please login again' };
    }

    const rKey = userRevocationKey(session);
    const revokedBeforeTs = rKey ? userRevokedBefore.get(rKey) : null;
    if (revokedBeforeTs && (session.iat || 0) < revokedBeforeTs) {
        sessions.delete(token);
        return { valid: false, status: 401, error: 'Session Invalidated: Please login again' };
    }

    if (isEmergencyLockdown && String(session.role || '').toLowerCase() !== 'superadmin') {
        return {
            valid: false,
            status: 403,
            emergencyLockdown: true,
            error: 'EMERGENCY LOCKDOWN ACTIVE: System-ka oo dhan waxaa geliyey Lockdown Maamulka Sare.'
        };
    }

    const expAt = session.expiresAt || session.exp || 0;
    if (expAt && Date.now() > expAt) {
        sessions.delete(token);
        return { valid: false, status: 401, error: 'Session Expired: Please login again' };
    }

    session.expiresAt = Date.now() + SESSION_EXPIRY_MS;
    return { valid: true, session };
}

async function revokeSessionToken(token, { revokeAllForUser = false } = {}) {
    await ensureRevocationLoaded();
    const decoded = verifyJWT(token);
    const cached = sessions.get(token);
    const payload = decoded || cached;
    sessions.delete(token);
    if (payload && payload.jti) {
        revokedJtis.add(payload.jti);
    }
    if (revokeAllForUser && payload) {
        const rKey = userRevocationKey(payload);
        if (rKey) userRevokedBefore.set(rKey, Date.now());
    }
    await persistRevocations();
    return { success: true, user: payload || null };
}

async function getSchoolKVArray(schoolId, key) {
    const sid = schoolId || 'school_1';
    const candidates = [`${sid}_${key}`, `al_awal_${sid}_${key}`];
    if (sid === 'school_1') candidates.push(`al_awal_${key}`);
    for (const k of candidates) {
        const raw = await getKV(k);
        const parsed = parseJSONSafe(raw, null);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
    const primaryRaw = await getKV(`${sid}_${key}`);
    const primaryParsed = parseJSONSafe(primaryRaw, null);
    return Array.isArray(primaryParsed) ? primaryParsed : [];
}

async function saveSchoolKVArray(schoolId, key, arr) {
    const sid = schoolId || 'school_1';
    await setKV(`${sid}_${key}`, arr);
}

async function getAllRegisteredSchoolsMerged() {
    const map = new Map();
    const upsert = (s) => {
        if (!s || !s.id) return;
        const id = String(s.id).trim();
        const prev = map.get(id) || {};
        map.set(id, {
            ...prev,
            ...s,
            id,
            code: String(s.code || prev.code || id).trim(),
            name: String(s.name || prev.name || id).trim(),
            status: String(s.status || prev.status || 'Active').trim(),
            logoUrl: s.logoUrl || s.logo_url || prev.logoUrl || '',
            bgUrl: s.bgUrl || s.bg_url || prev.bgUrl || '',
            phone: s.phone || s.contactPhone || prev.phone || '',
            email: s.email || prev.email || '',
            address: s.address || s.location || prev.address || '',
            adminUsername: s.adminUsername || prev.adminUsername || '',
            adminPassword: s.adminPassword || prev.adminPassword || '',
            adminPasswordHash: s.adminPasswordHash || prev.adminPasswordHash || ''
        });
    };

    try {
        const sqlSchools = await query('SELECT * FROM schools ORDER BY created_at DESC');
        if (Array.isArray(sqlSchools)) {
            sqlSchools.forEach(r => {
                const extra = parseJSONSafe(r.extra_data, {}) || {};
                upsert({
                    id: r.id,
                    code: r.code || r.id,
                    name: r.name,
                    phone: r.phone,
                    email: r.email,
                    address: r.address,
                    logoUrl: r.logo_url,
                    bgUrl: r.bg_url,
                    status: r.status,
                    ...extra
                });
            });
        }
    } catch (_) {}

    for (const k of ['xogmaal_schools', 'zaakir_schools', 'sys_schools', 'al_awal_systemSchools']) {
        const list = parseJSONSafe(await getKV(k), []);
        if (Array.isArray(list)) list.forEach(upsert);
    }

    for (const id of Array.from(map.keys())) {
        const schKV = parseJSONSafe(await getKV(`${id}_school`), null);
        if (schKV && typeof schKV === 'object') upsert({ ...schKV, id });
    }

    return Array.from(map.values());
}

async function resolveSchoolByInput(schoolInput) {
    if (!schoolInput) return null;
    const q = String(schoolInput).trim().toLowerCase();
    const all = await getAllRegisteredSchoolsMerged();
    return all.find(s =>
        String(s.id).toLowerCase() === q ||
        String(s.code).toLowerCase() === q ||
        String(s.name).toLowerCase() === q
    ) || null;
}

async function getSchoolStudents(schoolId) {
    const kvStudents = await getSchoolKVArray(schoolId, 'students');
    let sqlStudents = [];
    try {
        sqlStudents = await query(
            `SELECT * FROM students WHERE school_id = ? AND (is_deleted IS NULL OR is_deleted = 0) AND (status != 'Deleted' OR status IS NULL) ORDER BY class_name, full_name`,
            [schoolId]
        );
    } catch (_) {}
    const map = new Map();

    (sqlStudents || []).forEach(s => {
        const id = String(s.id);
        map.set(id, {
            id,
            student_id: id,
            rollNo: s.roll_no || id,
            name: s.full_name || 'Student',
            full_name: s.full_name || 'Student',
            class: s.class_name || 'Class 1',
            section: s.section_id || 'A',
            gender: s.gender || 'Male',
            phone: s.phone || '',
            email: s.email || '',
            address: s.address || '',
            dob: s.dob ? String(s.dob).slice(0, 10) : '',
            parentId: s.parent_id || '',
            parentName: s.parent_name || '',
            parentPhone: s.parent_phone || '',
            feeAmount: Number(s.monthly_fee || s.fee_amount || 0),
            status: s.status || 'Active',
            photo: s.photo_url || '',
            username: s.username || '',
            password: s.password_hash || ''
        });
    });

    (kvStudents || []).forEach(s => {
        const id = String(s.id || s.student_id || '');
        if (!id || s.is_deleted || String(s.status || '').toLowerCase() === 'deleted') return;
        const prev = map.get(id) || {};
        map.set(id, {
            ...prev,
            id,
            student_id: id,
            rollNo: s.rollNo || s.roll_no || s.studentId || prev.rollNo || id,
            name: s.name || s.full_name || s.fullName || prev.name || 'Student',
            full_name: s.full_name || s.name || prev.full_name || 'Student',
            class: s.class || s.class_name || s.className || prev.class || 'Class 1',
            section: s.section || s.section_id || prev.section || 'A',
            gender: s.gender || s.sex || prev.gender || 'Male',
            phone: s.phone || s.contact || prev.phone || '',
            email: s.email || prev.email || '',
            address: s.address || prev.address || '',
            dob: s.dob || prev.dob || '',
            parentId: s.parentId || s.parent_id || prev.parentId || '',
            parentName: s.parentName || s.parent_name || s.parent || s.fatherName || prev.parentName || '',
            parentPhone: s.parentPhone || s.parent_phone || s.contact || prev.parentPhone || '',
            feeAmount: Number(s.feeAmount || s.fee_amount || s.monthlyFee || prev.feeAmount || 0),
            status: s.status || prev.status || 'Active',
            photo: s.photo || s.photo_url || prev.photo || '',
            password: s.password || s.password_hash || prev.password || '',
            parentPassword: s.parentPassword || prev.parentPassword || '',
            username: s.username || prev.username || ''
        });
    });

    return Array.from(map.values());
}

async function getSchoolStaff(schoolId) {
    const kvStaff = await getSchoolKVArray(schoolId, 'staff');
    let sqlTeachers = [];
    try {
        sqlTeachers = await query(`SELECT * FROM teachers WHERE school_id = ? ORDER BY full_name`, [schoolId]);
    } catch (_) {}
    const map = new Map();

    (sqlTeachers || []).forEach(t => {
        const id = String(t.id);
        map.set(id, {
            id,
            teacherID: t.teacher_code || id,
            name: t.full_name || 'Teacher',
            role: 'Teacher',
            username: t.teacher_code || '',
            phone: t.phone || '',
            email: t.email || '',
            qualification: t.qualification || '',
            specialization: t.specialization || 'General',
            classes: parseJSONSafe(t.classes_json, []),
            subjects: parseJSONSafe(t.subjects_json, []),
            salary: t.salary || '0',
            status: t.status || 'Active',
            password: ''
        });
    });

    (kvStaff || []).forEach(s => {
        const id = String(s.id || s.teacherID || s.name || '');
        if (!id) return;
        const prev = map.get(id) || {};
        map.set(id, {
            ...prev,
            ...s,
            id,
            teacherID: s.teacherID || s.teacher_code || prev.teacherID || id,
            name: s.name || s.full_name || prev.name || 'Staff',
            role: s.role || prev.role || 'Teacher',
            username: s.username || prev.username || '',
            phone: s.phone || s.contact || prev.phone || '',
            email: s.email || prev.email || '',
            qualification: s.qualification || prev.qualification || '',
            specialization: s.specialization || s.subject || prev.specialization || 'General',
            salary: s.salary || prev.salary || '0',
            status: s.status || prev.status || 'Active',
            password: s.password || prev.password || ''
        });
    });

    return Array.from(map.values());
}

function toPascalRole(role) {
    const r = String(role || '').toLowerCase();
    if (r === 'superadmin') return 'SuperAdmin';
    if (r === 'systemstaff' || r === 'hq staff') return 'SystemStaff';
    if (r === 'teacher') return 'Teacher';
    if (r === 'student') return 'Student';
    if (r === 'parent') return 'Parent';
    if (r === 'accountant' || r === 'finance' || r === 'bursar' || r === 'cashier') return 'Accountant';
    return 'Admin';
}

function normalizeCanonicalRole(role) {
    const r = String(role || '').trim().toLowerCase();
    if (r === 'superadmin' || r === 'systemstaff') return 'superadmin';
    if (r === 'schooladmin' || r === 'school admin' || r === 'admin') return 'admin';
    if (r === 'teacher' || r.includes('teacher')) return 'teacher';
    if (r === 'student' || r.includes('student')) return 'student';
    if (r === 'parent' || r.includes('parent')) return 'parent';
    if (['accountant', 'finance', 'bursar', 'cashier'].includes(r)) return r;
    return r || 'admin';
}

async function checkSchoolAdminPassword(school, passInput) {
    if (!school) return false;
    if (school.adminPasswordHash && verifyPassword(passInput, school.adminPasswordHash)) return true;
    if (school.adminPassword && verifyPassword(passInput, school.adminPassword)) return true;
    try {
        const adminRows = await query(
            `SELECT password_hash, password FROM users WHERE school_id = ? AND role_name IN ('SchoolAdmin','School Admin','admin') LIMIT 5`,
            [school.id]
        );
        for (const r of adminRows) {
            if (verifyPassword(passInput, r.password_hash || r.password)) return true;
        }
    } catch (_) {}
    return false;
}

/**
 * Attempt authentication within a single specific school.
 */
async function authenticateWithinSchool(school, { username, password, roleWanted }) {
    const userInput = String(username || '').trim();
    const passInput = String(password || '').trim();
    const userL = userInput.toLowerCase();
    const sid = school.id;
    const canonWanted = roleWanted ? normalizeCanonicalRole(roleWanted) : '';

    // 1. Admin / Finance / General Staff roles
    if (!canonWanted || ['admin', 'accountant', 'finance', 'bursar', 'cashier', 'driver', 'cleaner', 'other', 'staff'].includes(canonWanted)) {
        try {
            const sqlUsers = await query(
                `SELECT * FROM users WHERE school_id = ? AND (LOWER(username) = ? OR LOWER(email) = ? OR phone = ?) AND role_name NOT IN ('Parent','Student')`,
                [sid, userL, userL, userInput]
            );
            for (const u of (sqlUsers || [])) {
                if (verifyPassword(passInput, u.password_hash || u.password)) {
                    if ((u.status || 'Active').toLowerCase() !== 'active') {
                        return { error: 'Akoonkan waa la hakiyay (Inactive).', status: 403 };
                    }
                    const cRole = normalizeCanonicalRole(u.role_name);
                    if (canonWanted && canonWanted !== 'staff' && cRole !== canonWanted && !(canonWanted === 'admin' && cRole === 'admin')) {
                        continue;
                    }
                    return {
                        match: true,
                        id: String(u.id),
                        username: u.username,
                        fullName: u.full_name || u.name || u.username,
                        role: cRole,
                        userRole: toPascalRole(cRole),
                        roleName: u.role_name || 'Admin',
                        email: u.email || '',
                        phone: u.phone || '',
                        school
                    };
                }
            }
        } catch (_) {}

        // School primary admin account
        if (!canonWanted || canonWanted === 'admin') {
            const adminUserMatch =
                (school.adminUsername && school.adminUsername.toLowerCase() === userL) ||
                (school.email && school.email.toLowerCase() === userL) ||
                (school.phone && school.phone === userInput);
            if (adminUserMatch && (
                (school.adminPasswordHash && verifyPassword(passInput, school.adminPasswordHash)) ||
                (school.adminPassword && verifyPassword(passInput, school.adminPassword))
            )) {
                return {
                    match: true,
                    id: `adm_${sid}`,
                    username: school.adminUsername || userInput,
                    fullName: `${school.name} Admin`,
                    role: 'admin',
                    userRole: 'Admin',
                    roleName: 'School Admin',
                    email: school.email || '',
                    phone: school.phone || '',
                    school
                };
            }
        }

        // School's appUsers KV array
        const appUsers = await getSchoolKVArray(sid, 'appUsers');
        const matchedAppUser = appUsers.find(u =>
            (u.username && u.username.toLowerCase() === userL) ||
            (u.email && u.email.toLowerCase() === userL)
        );
        if (matchedAppUser && verifyPassword(passInput, matchedAppUser.password)) {
            const cRole = normalizeCanonicalRole(matchedAppUser.role || 'admin');
            return {
                match: true,
                id: String(matchedAppUser.id || `app_${sid}`),
                username: matchedAppUser.username || userInput,
                fullName: matchedAppUser.name || matchedAppUser.username,
                role: cRole,
                userRole: toPascalRole(cRole),
                roleName: matchedAppUser.role || 'Admin',
                school
            };
        }

        // Legacy zaakir_users KV
        const zUsers = parseJSONSafe(await getKV('zaakir_users'), []) || [];
        const zMatch = zUsers.find(u =>
            u.school_id === sid &&
            ((u.username && u.username.toLowerCase() === userL) || (u.email && u.email.toLowerCase() === userL) || (u.phone && u.phone === userInput))
        );
        if (zMatch && verifyPassword(passInput, zMatch.password_plain || zMatch.password_hash)) {
            const cRole = normalizeCanonicalRole(zMatch.role_name || 'admin');
            return {
                match: true,
                id: String(zMatch.id),
                username: zMatch.username,
                fullName: zMatch.full_name || zMatch.username,
                role: cRole,
                userRole: toPascalRole(cRole),
                roleName: zMatch.role_name || 'Admin',
                school
            };
        }

        // Non-teacher staff from KV (e.g., accountant/driver/cleaner)
        if (canonWanted && canonWanted !== 'admin') {
            const staffList = await getSchoolStaff(sid);
            const stMatch = staffList.find(s =>
                normalizeCanonicalRole(s.role) === canonWanted &&
                ((s.username && s.username.toLowerCase() === userL) ||
                 (s.phone && String(s.phone).trim() === userInput) ||
                 (s.email && s.email.toLowerCase() === userL) ||
                 (s.name && s.name.toLowerCase() === userL))
            );
            if (stMatch) {
                let passOk = stMatch.password ? verifyPassword(passInput, stMatch.password) : await checkSchoolAdminPassword(school, passInput);
                if (passOk) {
                    const cRole = normalizeCanonicalRole(stMatch.role || canonWanted);
                    return {
                        match: true,
                        id: String(stMatch.id),
                        username: stMatch.username || stMatch.name || userInput,
                        fullName: stMatch.name || userInput,
                        role: cRole,
                        userRole: toPascalRole(cRole),
                        roleName: stMatch.role || 'Staff',
                        phone: stMatch.phone || '',
                        email: stMatch.email || '',
                        fullData: stMatch,
                        school
                    };
                }
            }
        }
    }

    // 2. Teacher Login
    if (!canonWanted || canonWanted === 'teacher') {
        const staffList = await getSchoolStaff(sid);
        const tMatch = staffList.find(s =>
            (s.username && s.username.toLowerCase() === userL) ||
            (s.teacherID && String(s.teacherID).toLowerCase() === userL) ||
            (s.id && String(s.id).toLowerCase() === userL) ||
            (s.phone && String(s.phone).trim() === userInput) ||
            (s.email && s.email.toLowerCase() === userL) ||
            (s.name && s.name.toLowerCase() === userL)
        );

        let uTeacher = null;
        try {
            const sqlT = await query(
                `SELECT * FROM users WHERE school_id = ? AND role_name LIKE '%Teacher%' AND (LOWER(username) = ? OR LOWER(email) = ? OR phone = ? OR LOWER(full_name) = ?) LIMIT 1`,
                [sid, userL, userL, userInput, userL]
            );
            uTeacher = sqlT[0] || null;
        } catch (_) {}

        if (tMatch || uTeacher) {
            let passOk = false;
            if (uTeacher && verifyPassword(passInput, uTeacher.password_hash || uTeacher.password)) passOk = true;
            if (!passOk && tMatch && tMatch.password && verifyPassword(passInput, tMatch.password)) passOk = true;
            if (!passOk) {
                const zUsers = parseJSONSafe(await getKV('zaakir_users'), []) || [];
                const zT = zUsers.find(u => u.school_id === sid && (u.username?.toLowerCase() === userL || u.phone === userInput));
                if (zT && verifyPassword(passInput, zT.password_plain || zT.password_hash)) passOk = true;
            }
            if (!passOk && !(tMatch && tMatch.password) && !(uTeacher && (uTeacher.password_hash || uTeacher.password))) {
                passOk = await checkSchoolAdminPassword(school, passInput);
            }

            if (passOk) {
                const tName = (tMatch && tMatch.name) || (uTeacher && (uTeacher.full_name || uTeacher.username)) || userInput;
                const cleanStaff = tMatch ? { ...tMatch } : {};
                delete cleanStaff.password;
                return {
                    match: true,
                    id: String((tMatch && tMatch.id) || (uTeacher && uTeacher.id) || ''),
                    username: (tMatch && tMatch.username) || (uTeacher && uTeacher.username) || userInput,
                    fullName: tName,
                    role: 'teacher',
                    userRole: 'Teacher',
                    roleName: 'Teacher',
                    teacherID: String((tMatch && tMatch.teacherID) || (uTeacher && uTeacher.id) || ''),
                    numericID: String((tMatch && tMatch.id) || (uTeacher && uTeacher.id) || ''),
                    phone: (tMatch && tMatch.phone) || (uTeacher && uTeacher.phone) || '',
                    email: (tMatch && tMatch.email) || (uTeacher && uTeacher.email) || '',
                    fullData: cleanStaff,
                    school
                };
            }
        }
    }

    // 3. Student Login
    if (!canonWanted || canonWanted === 'student') {
        const students = await getSchoolStudents(sid);
        const sMatch = students.find(s =>
            (s.rollNo && String(s.rollNo).toLowerCase() === userL) ||
            (s.id && String(s.id).toLowerCase() === userL) ||
            (s.username && s.username.toLowerCase() === userL) ||
            (s.phone && String(s.phone).trim() === userInput) ||
            (s.name && s.name.toLowerCase() === userL)
        );

        let uStudent = null;
        try {
            const sqlS = await query(
                `SELECT * FROM users WHERE school_id = ? AND role_name LIKE '%Student%' AND (LOWER(username) = ? OR phone = ? OR LOWER(full_name) = ?) LIMIT 1`,
                [sid, userL, userInput, userL]
            );
            uStudent = sqlS[0] || null;
        } catch (_) {}

        if (sMatch || uStudent) {
            if (sMatch && sMatch.status && ['suspended', 'muted'].includes(sMatch.status.toLowerCase())) {
                return { error: 'Account-ka ardayga waa la hakiyay (Suspended). La xiriir maamulka dugsiga.', status: 403 };
            }
            let passOk = false;
            if (uStudent && verifyPassword(passInput, uStudent.password_hash || uStudent.password)) passOk = true;
            if (!passOk && sMatch && sMatch.password && verifyPassword(passInput, sMatch.password)) passOk = true;
            if (!passOk && !(sMatch && sMatch.password) && !(uStudent && (uStudent.password_hash || uStudent.password))) {
                passOk = await checkSchoolAdminPassword(school, passInput);
            }

            if (passOk) {
                const stObj = sMatch ? { ...sMatch } : { id: String(uStudent.id), name: uStudent.full_name || uStudent.username, rollNo: uStudent.username, class: 'Class 1' };
                delete stObj.password;
                delete stObj.parentPassword;
                return {
                    match: true,
                    id: String(stObj.id),
                    username: stObj.username || stObj.rollNo || userInput,
                    fullName: stObj.name,
                    role: 'student',
                    userRole: 'Student',
                    roleName: 'Student',
                    studentInfo: { id: String(stObj.id), name: stObj.name, rollNo: stObj.rollNo, class: stObj.class, section: stObj.section || 'A' },
                    phone: stObj.phone || '',
                    email: stObj.email || '',
                    fullData: stObj,
                    school
                };
            }
        }
    }

    // 4. Parent Login
    if (!canonWanted || canonWanted === 'parent') {
        const students = await getSchoolStudents(sid);
        let uParent = null;
        try {
            const sqlP = await query(
                `SELECT * FROM users WHERE school_id = ? AND role_name LIKE '%Parent%' AND (LOWER(username) = ? OR phone = ? OR LOWER(full_name) = ?) LIMIT 1`,
                [sid, userL, userInput, userL]
            );
            uParent = sqlP[0] || null;
        } catch (_) {}

        const kvParents = await getSchoolKVArray(sid, 'parents');
        const kvParentMatch = kvParents.find(p =>
            (p.phone && String(p.phone).trim() === userInput) ||
            (p.username && p.username.toLowerCase() === userL) ||
            (p.name && p.name.toLowerCase() === userL)
        );

        const children = students.filter(s =>
            (uParent && (String(s.parentId) === String(uParent.id) || (uParent.phone && s.parentPhone === uParent.phone))) ||
            (kvParentMatch && (String(s.parentId) === String(kvParentMatch.id) || (kvParentMatch.phone && s.parentPhone === kvParentMatch.phone))) ||
            (s.parentPhone && String(s.parentPhone).trim() === userInput) ||
            (s.parentName && s.parentName.toLowerCase() === userL)
        );

        if (uParent || kvParentMatch || children.length > 0) {
            let passOk = false;
            if (uParent && verifyPassword(passInput, uParent.password_hash || uParent.password)) passOk = true;
            if (!passOk && kvParentMatch && kvParentMatch.password && verifyPassword(passInput, kvParentMatch.password)) passOk = true;
            if (!passOk && children.some(c => c.parentPassword && verifyPassword(passInput, c.parentPassword))) passOk = true;
            if (!passOk && !(uParent && (uParent.password_hash || uParent.password)) && !(kvParentMatch && kvParentMatch.password)) {
                passOk = await checkSchoolAdminPassword(school, passInput);
            }

            if (passOk) {
                const pName = (uParent && (uParent.full_name || uParent.name)) || (kvParentMatch && kvParentMatch.name) || (children[0] && children[0].parentName) || 'Waalidka';
                const pPhone = (uParent && uParent.phone) || (kvParentMatch && kvParentMatch.phone) || (children[0] && children[0].parentPhone) || userInput;
                const pId = String((uParent && uParent.id) || (kvParentMatch && kvParentMatch.id) || `PAR-${pPhone}`);
                return {
                    match: true,
                    id: pId,
                    parentId: pId,
                    username: (uParent && uParent.username) || pPhone,
                    fullName: pName,
                    role: 'parent',
                    userRole: 'Parent',
                    roleName: 'Parent',
                    phone: pPhone,
                    parentInfo: { id: pId, phone: pPhone, name: pName },
                    children: children.map(c => ({ id: String(c.id), name: c.name, rollNo: c.rollNo, class: c.class })),
                    school
                };
            }
        }
    }

    return null;
}

/**
 * Centralized login across both Main System and Mobile Portal.
 * Returns a standardized token and unified user payload.
 */
async function authenticateUser({ username, password, role = '', schoolId = '', strictSchool = false }) {
    const userInput = String(username || '').trim();
    const passInput = String(password || '').trim();
    const roleWanted = String(role || '').trim();
    const userL = userInput.toLowerCase();

    if (!userInput || !passInput) {
        return { success: false, status: 400, error: 'Fadlan gali Username-ka iyo Password-ka!' };
    }

    const emergencyRaw = await getKV('sys_emergency_lockdown');
    const canonWanted = roleWanted ? normalizeCanonicalRole(roleWanted) : '';
    if (canonWanted !== 'superadmin' && emergencyRaw === 'true') {
        return {
            success: false,
            status: 403,
            emergencyLockdown: true,
            error: 'EMERGENCY LOCKDOWN ACTIVE: System-ka oo dhan waxaa geliyey Emergency Lockdown Maamulka Sare.'
        };
    }

    const lockedAccounts = parseJSONSafe(await getKV('sys_locked_accounts'), []);
    if (Array.isArray(lockedAccounts) && lockedAccounts.includes(userInput)) {
        return {
            success: false,
            status: 403,
            locked: true,
            isLocked: true,
            error: 'ACCOUNT-KAAN WAA LA XIRAY (ACCOUNT LOCKED).'
        };
    }

    // A. SuperAdmin / SystemStaff (HQ)
    const isHQRequest = canonWanted === 'superadmin' || String(schoolId || '').trim().toUpperCase() === 'HQ-000' || String(schoolId || '').trim().toLowerCase() === 'global';
    if (isHQRequest) {
        const sysSettings = parseJSONSafe(await getKV('sys_settings'), {}) || {};
        const envSuperUser = String(process.env.SUPERADMIN_USERNAME || 'super').trim();
        const envSuperPass = String(process.env.SUPERADMIN_PASSWORD || 'admin');
        const hasCustomUser = Boolean(sysSettings.superadminUser && String(sysSettings.superadminUser).trim());
        const hasCustomPass = Boolean(sysSettings.superadminPass && String(sysSettings.superadminPass).trim());
        const hasCustomConfig = Boolean(sysSettings.superadminConfigured || hasCustomUser || hasCustomPass);
        const cfgSuperUser = hasCustomUser ? String(sysSettings.superadminUser).trim() : envSuperUser;
        const cfgSuperPass = hasCustomPass ? String(sysSettings.superadminPass) : envSuperPass;

        // Once SuperAdmin credentials are customized, NEVER fall back to old .env defaults!
        const matchesCfg = (userL === cfgSuperUser.toLowerCase() && verifyPassword(passInput, cfgSuperPass));
        const matchesEnv = (!hasCustomConfig && userL === envSuperUser.toLowerCase() && verifyPassword(passInput, envSuperPass));
        if (matchesCfg || matchesEnv) {
            const payload = {
                id: 'super',
                userId: 'super',
                username: cfgSuperUser,
                fullName: 'System SuperAdmin',
                role: 'superadmin',
                userRole: 'SuperAdmin',
                roleName: 'SuperAdmin',
                schoolId: 'global',
                schoolID: 'global',
                schoolCode: 'HQ-000',
                schoolName: sysSettings.systemName || 'Xogmaal HQ Control'
            };
            const token = createJWT(payload);
            await registerSession(token, payload);
            return {
                success: true,
                status: 'success',
                token,
                ...payload,
                schoolLogo: sysSettings.systemLogo || '',
                user: { id: 'super', username: cfgSuperUser, name: payload.fullName, role: 'superadmin', schoolId: 'global' }
            };
        }

        // Check HQ users in MySQL (`school_id = 'global'`) — skip default usr_super_1 if custom credentials are set
        try {
            const hqUsers = await query(
                `SELECT * FROM users WHERE school_id = 'global' AND (LOWER(username) = ? OR LOWER(email) = ? OR phone = ?) LIMIT 1`,
                [userL, userL, userInput]
            );
            if (hqUsers.length > 0) {
                const u = hqUsers[0];
                const isDefaultSuperRow = String(u.id) === 'usr_super_1';
                if (!(hasCustomConfig && isDefaultSuperRow)) {
                    if (verifyPassword(passInput, u.password_hash || u.password)) {
                        const payload = {
                            id: String(u.id),
                            userId: String(u.id),
                            staffID: String(u.id),
                            username: u.username,
                            fullName: u.full_name || u.username,
                            role: 'superadmin',
                            userRole: 'SystemStaff',
                            roleName: u.role_name || 'HQ Staff',
                            email: u.email || '',
                            phone: u.phone || '',
                            schoolId: 'global',
                            schoolID: 'global',
                            schoolCode: 'HQ-000',
                            schoolName: sysSettings.systemName || 'Xogmaal HQ'
                        };
                        const token = createJWT(payload);
                        await registerSession(token, payload);
                        return {
                            success: true,
                            status: 'success',
                            token,
                            ...payload,
                            schoolLogo: sysSettings.systemLogo || '',
                            user: { id: payload.id, username: payload.username, name: payload.fullName, role: 'superadmin', schoolId: 'global' }
                        };
                    }
                }
            }
        } catch (_) {}

        // Check sys_master_staff KV
        const masterStaff = parseJSONSafe(await getKV('sys_master_staff'), []) || [];
        const hqMember = masterStaff.find(m =>
            (m.username && m.username.toLowerCase() === userL) ||
            (m.email && m.email.toLowerCase() === userL) ||
            (m.phone && m.phone === userInput) ||
            (m.name && m.name.toLowerCase() === userL)
        );
        if (hqMember && verifyPassword(passInput, hqMember.password)) {
            if ((hqMember.status || 'Active').toLowerCase() !== 'active') {
                return { success: false, status: 403, error: 'Akoonkan HQ waa la hakiyay (Inactive).' };
            }
            const payload = {
                id: String(hqMember.id),
                userId: String(hqMember.id),
                staffID: String(hqMember.id),
                username: hqMember.username || userInput,
                fullName: hqMember.name,
                role: 'superadmin',
                userRole: 'SystemStaff',
                roleName: hqMember.role || 'HQ Staff',
                email: hqMember.email || '',
                phone: hqMember.phone || '',
                schoolId: 'global',
                schoolID: 'global',
                schoolCode: 'HQ-000',
                schoolName: sysSettings.systemName || 'Xogmaal HQ'
            };
            const token = createJWT(payload);
            await registerSession(token, payload);
            return {
                success: true,
                status: 'success',
                token,
                ...payload,
                schoolLogo: sysSettings.systemLogo || '',
                user: { id: payload.id, username: payload.username, name: payload.fullName, role: 'superadmin', schoolId: 'global' }
            };
        }

        return { success: false, status: 401, error: 'Username ama Password-ka SuperAdmin / HQ Staff waa qalad!' };
    }

    // B. School-scoped login
    const allSchools = await getAllRegisteredSchoolsMerged();
    const activeSchools = allSchools.filter(s => {
        if (!s || s.id === 'global') return false;
        const st = (s.status || 'Active').toLowerCase();
        return !['inactive', 'disabled', 'suspended', 'blocked', 'pending', 'deleted'].includes(st);
    });

    if (strictSchool) {
        if (!schoolId || !String(schoolId).trim()) {
            return { success: false, status: 400, error: 'Fadlan dooro Iskuulkaaga ama gali School ID / Code!' };
        }
        const school = await resolveSchoolByInput(schoolId);
        if (!school) {
            return { success: false, status: 404, error: `Iskuul leh ID/Code "${schoolId}" lama helin. Hubi School Code-ka.` };
        }
        const schStatus = (school.status || 'Active').toLowerCase();
        if (['inactive', 'disabled', 'suspended', 'blocked', 'pending', 'deleted'].includes(schStatus)) {
            return { success: false, status: 403, error: `Iskuulka "${school.name}" xilligan ma furna (Status: ${school.status}). La xiriir maamulka.` };
        }

        const resMatch = await authenticateWithinSchool(school, { username: userInput, password: passInput, roleWanted });
        if (resMatch && resMatch.error) {
            return { success: false, status: resMatch.status || 403, error: resMatch.error };
        }
        if (resMatch && resMatch.match) {
            return buildLoginSuccess(resMatch);
        }
        return { success: false, status: 401, error: `Username ama Password-ka dugsiga "${school.name}" waa qalad!` };
    }

    // Discovery mode (Main System login without explicit school lock): check target school first, then all active schools
    const orderedSchools = [];
    if (schoolId) {
        const first = await resolveSchoolByInput(schoolId);
        if (first) orderedSchools.push(first);
    }
    activeSchools.forEach(s => {
        if (!orderedSchools.some(o => o.id === s.id)) orderedSchools.push(s);
    });

    for (const sch of orderedSchools) {
        const schStatus = (sch.status || 'Active').toLowerCase();
        if (['inactive', 'disabled', 'suspended', 'blocked', 'pending', 'deleted'].includes(schStatus)) continue;
        const resMatch = await authenticateWithinSchool(sch, { username: userInput, password: passInput, roleWanted });
        if (resMatch && resMatch.error) {
            return { success: false, status: resMatch.status || 403, error: resMatch.error };
        }
        if (resMatch && resMatch.match) {
            return buildLoginSuccess(resMatch);
        }
    }

    return { success: false, status: 401, error: 'Invalid username, password, or role' };
}

async function buildLoginSuccess(match) {
    const sch = match.school;
    const tokenPayload = {
        id: match.id,
        userId: match.id,
        username: match.username,
        fullName: match.fullName,
        role: match.role,
        userRole: match.userRole,
        roleName: match.roleName,
        schoolId: sch.id,
        schoolID: sch.id,
        schoolCode: sch.code || sch.id,
        schoolName: sch.name,
        teacherID: match.teacherID || undefined,
        numericID: match.numericID || undefined,
        studentInfo: match.studentInfo || undefined,
        parentId: match.parentId || undefined,
        parentInfo: match.parentInfo || undefined,
        children: match.children || undefined,
        phone: match.phone || undefined,
        email: match.email || undefined
    };

    const token = createJWT(tokenPayload);
    await registerSession(token, tokenPayload);

    return {
        success: true,
        status: 'success',
        token,
        ...tokenPayload,
        schoolLogo: sch.logoUrl || '',
        user: {
            id: match.id,
            parentId: match.parentId,
            username: match.username,
            name: match.fullName,
            role: match.role,
            userRole: match.userRole,
            roleName: match.roleName,
            schoolId: sch.id,
            schoolCode: sch.code || sch.id,
            schoolName: sch.name,
            schoolLogo: sch.logoUrl || '',
            fullData: match.fullData || undefined
        }
    };
}

/**
 * Shared Password Change across MySQL + KV + both portals.
 */
async function changeUserPassword(sessionUser, { currentPassword, newPassword }) {
    if (!sessionUser) return { success: false, status: 401, error: 'Authentication required' };
    if (!currentPassword || !newPassword || String(newPassword).trim().length < 8) {
        return { success: false, status: 400, error: 'Password-ka cusub waa inuu ka koobnaadaa ugu yaraan 8 xaraf ama nambar.' };
    }

    const sid = sessionUser.schoolId || sessionUser.schoolID || 'school_1';
    const role = normalizeCanonicalRole(sessionUser.role || sessionUser.userRole);
    const uname = sessionUser.username;

    // Verify current password using the exact same shared auth logic
    const verifyRes = await authenticateUser({
        username: uname,
        password: currentPassword,
        role: role === 'superadmin' ? 'superadmin' : role,
        schoolId: sid,
        strictSchool: role !== 'superadmin' && sid !== 'global'
    });

    if (!verifyRes || !verifyRes.success) {
        return { success: false, status: 401, error: 'Password-ka hadda (Current Password) waa qalad!' };
    }

    const plainPass = String(newPassword).trim();
    const hashed = hashPassword(plainPass);

    // 1. SuperAdmin / sys_settings / sys_master_staff / zaakir_users
    if (role === 'superadmin' && sid === 'global') {
        const sysSettings = parseJSONSafe(await getKV('sys_settings'), {}) || {};
        const currentSuperUser = String(sysSettings.superadminUser || process.env.SUPERADMIN_USERNAME || 'super').trim();
        if (currentSuperUser.toLowerCase() === String(uname || '').trim().toLowerCase() || String(sessionUser.id) === 'super') {
            sysSettings.superadminUser = currentSuperUser;
            sysSettings.superadminPass = hashed;
            sysSettings.superadminConfigured = true;
            sysSettings.superadminCredentialsUpdatedAt = new Date().toISOString();
            await setKV('sys_settings', sysSettings);

            // Keep zaakir_users KV synced so old password never lingers
            const zUsers = parseJSONSafe(await getKV('zaakir_users'), []) || [];
            if (Array.isArray(zUsers)) {
                let zChanged = false;
                zUsers.forEach(u => {
                    if (u && (u.id === 'usr_super_1' || (u.school_id === 'global' && String(u.role_name || '').toLowerCase() === 'superadmin'))) {
                        u.username = currentSuperUser;
                        u.password_hash = hashed;
                        delete u.password_plain;
                        zChanged = true;
                    }
                });
                if (zChanged) await setKV('zaakir_users', zUsers);
            }
        }
        const masterStaff = parseJSONSafe(await getKV('sys_master_staff'), []) || [];
        let mUpdated = false;
        masterStaff.forEach(m => {
            if (String(m.id) === String(sessionUser.id) || (m.username && m.username.toLowerCase() === uname.toLowerCase())) {
                m.password = hashed;
                mUpdated = true;
            }
        });
        if (mUpdated) await setKV('sys_master_staff', masterStaff);
    }

    // 2. MySQL `users`
    try {
        await query(
            `UPDATE users SET password_hash = ?, password = NULL, updated_at = NOW() WHERE (id = ? OR LOWER(username) = ?) AND school_id = ?`,
            [hashed, String(sessionUser.id || ''), String(uname || '').toLowerCase(), sid]
        );
    } catch (_) {}

    // 3. Student password in MySQL `students` + KV `${sid}_students`
    if (role === 'student') {
        const stId = String((sessionUser.studentInfo && sessionUser.studentInfo.id) || sessionUser.id || '');
        try {
            await query(
                `UPDATE students SET password_hash = ?, updated_at = NOW() WHERE school_id = ? AND (id = ? OR roll_no = ? OR LOWER(username) = ?)`,
                [hashed, sid, stId, stId, String(uname || '').toLowerCase()]
            );
        } catch (_) {}
        const kvStudents = await getSchoolKVArray(sid, 'students');
        let stChanged = false;
        kvStudents.forEach(s => {
            if (String(s.id) === stId || String(s.rollNo || s.roll_no || '') === stId || (s.username && s.username.toLowerCase() === String(uname).toLowerCase())) {
                s.password = hashed;
                stChanged = true;
            }
        });
        if (stChanged) {
            await saveSchoolKVArray(sid, 'students', kvStudents);
            await setKV(`al_awal_${sid}_students`, kvStudents);
            if (sid === 'school_1') await setKV('al_awal_students', kvStudents);
        }
    }

    // 4. Teacher / Staff password in KV `${sid}_staff`
    if (role === 'teacher' || role === 'admin' || role === 'accountant' || role === 'finance') {
        const kvStaff = await getSchoolKVArray(sid, 'staff');
        let staffChanged = false;
        kvStaff.forEach(s => {
            if (String(s.id) === String(sessionUser.id) ||
                String(s.teacherID || '') === String(sessionUser.teacherID || '') ||
                (s.username && s.username.toLowerCase() === String(uname).toLowerCase())) {
                s.password = hashed;
                staffChanged = true;
            }
        });
        if (staffChanged) {
            await saveSchoolKVArray(sid, 'staff', kvStaff);
            await setKV(`al_awal_${sid}_staff`, kvStaff);
            if (sid === 'school_1') await setKV('al_awal_staff', kvStaff);
        }

        // School admin password in schools / KV if admin
        if (role === 'admin') {
            const rawSchools = await getAllRegisteredSchoolsMerged();
            let schChanged = false;
            const updatedSchools = rawSchools.map(s => {
                if (s.id === sid && (!s.adminUsername || s.adminUsername.toLowerCase() === String(uname).toLowerCase())) {
                    schChanged = true;
                    return { ...s, adminPassword: hashed, adminPasswordHash: hashed };
                }
                return s;
            });
            if (schChanged) {
                await setKV('xogmaal_schools', updatedSchools);
                await setKV('zaakir_schools', updatedSchools);
                const schObj = updatedSchools.find(s => s.id === sid);
                if (schObj) await setKV(`${sid}_school`, schObj);
            }
        }
    }

    // 5. Parent password in KV `${sid}_parents`
    if (role === 'parent') {
        const kvParents = await getSchoolKVArray(sid, 'parents');
        let pChanged = false;
        kvParents.forEach(p => {
            if (String(p.id) === String(sessionUser.parentId || sessionUser.id) ||
                (p.phone && p.phone === sessionUser.phone) ||
                (p.username && p.username.toLowerCase() === String(uname).toLowerCase())) {
                p.password = hashed;
                pChanged = true;
            }
        });
        if (pChanged) await saveSchoolKVArray(sid, 'parents', kvParents);
    }

    // 6. Legacy zaakir_users KV
    const zUsers = parseJSONSafe(await getKV('zaakir_users'), []) || [];
    let zChanged = false;
    zUsers.forEach(u => {
        if (u.school_id === sid && u.username && u.username.toLowerCase() === String(uname).toLowerCase()) {
            u.password_hash = hashed;
            delete u.password_plain;
            zChanged = true;
        }
    });
    if (zChanged) await setKV('zaakir_users', zUsers);

    // Revoke previous tokens for this user and issue a fresh token
    await ensureRevocationLoaded();
    const rKey = userRevocationKey(sessionUser);
    if (rKey) userRevokedBefore.set(rKey, Date.now());
    await persistRevocations();

    const freshLogin = await authenticateUser({
        username: uname,
        password: plainPass,
        role: role === 'superadmin' ? 'superadmin' : role,
        schoolId: sid,
        strictSchool: role !== 'superadmin' && sid !== 'global'
    });

    return {
        success: true,
        message: 'Password-kaaga si guul leh ayaa loo beddelay! Labada Portal-ba hadda waad ku isticmaali kartaa.',
        token: freshLogin.token || null
    };
}

async function revokeUserSessions(user) {
    await ensureRevocationLoaded();
    const rKey = userRevocationKey(user);
    if (rKey) {
        userRevokedBefore.set(rKey, Date.now());
        await persistRevocations();
    }
    return { success: true };
}

module.exports = {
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
    getKV,
    setKV,
    parseJSONSafe,
    getSchoolKVArray,
    saveSchoolKVArray,
    getAllRegisteredSchoolsMerged,
    resolveSchoolByInput,
    getSchoolStudents,
    getSchoolStaff,
    normalizeCanonicalRole,
    toPascalRole,
    authenticateUser,
    changeUserPassword
};

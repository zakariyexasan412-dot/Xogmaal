/**
 * mobile_api.js — Xogmaal Mobile Portal Backend
 * All routes under /mobile/* (X-Api-Key checked at server.js level)
 * Connected to BOTH MySQL tables AND system_kv_store per school, with strict
 * per-school password verification and signed token tenant isolation.
 */

const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { query } = require('../config/db');
const {
  JWT_SECRET,
  verifyPassword,
  createJWT: createMobileToken,
  verifyJWT: verifyMobileToken,
  validateSessionToken,
  revokeSessionToken,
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
  authenticateUser,
  changeUserPassword
} = require('../services/authService');
const {
  normalizeAttStatus,
  ensureExamRow,
  ensureStudentRow,
  inferClassLevel,
  getTeacherAssignedClasses,
  getTeacherScopedSubjects,
  getAnnouncementsForUser
} = require('../services/schoolSyncService');

const COLOURS = [
  { bg: '#eff6ff', tc: '#2563eb' }, { bg: '#f0fdf4', tc: '#16a34a' },
  { bg: '#fdf4ff', tc: '#9333ea' }, { bg: '#fff7ed', tc: '#ea580c' },
  { bg: '#fef2f2', tc: '#dc2626' }, { bg: '#f0fdfa', tc: '#0d9488' },
];
const colour = (i) => COLOURS[i % COLOURS.length];
const today = () => new Date().toISOString().split('T')[0];

async function safeQuery(sql, params = []) {
  try { return await query(sql, params); }
  catch (e) { console.error('[mobile_api] SQL error:', e.message); return []; }
}

async function ensureAssignmentsTable() {
  await safeQuery(`CREATE TABLE IF NOT EXISTS assignments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    school_id VARCHAR(100) NOT NULL DEFAULT 'school_1',
    title VARCHAR(255) NOT NULL,
    class_name VARCHAR(100) DEFAULT '',
    subject VARCHAR(100) DEFAULT '',
    description TEXT DEFAULT NULL,
    teacher_name VARCHAR(150) DEFAULT '',
    due_date DATE DEFAULT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_asgn_school (school_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  try { await query(`ALTER TABLE assignments ADD COLUMN school_id VARCHAR(100) NOT NULL DEFAULT 'school_1'`); } catch (e) {}
}
ensureAssignmentsTable().catch(() => {});

async function getSchoolSubjectsMap(schoolId) {
  const subs = await getSchoolKVArray(schoolId, 'subjects');
  const map = new Map();
  subs.forEach(sub => {
    if (sub && sub.id !== undefined) map.set(String(sub.id), sub.name || String(sub.id));
  });
  return { list: subs, map };
}

async function getSchoolAcademicCalendar(schoolId) {
  const yearsRows = await safeQuery(`SELECT * FROM academic_years WHERE school_id = ? ORDER BY start_date DESC`, [schoolId]);
  const vacRows = await safeQuery(`SELECT * FROM academic_vacations WHERE school_id = ? ORDER BY start_date ASC`, [schoolId]);

  const academicYears = (yearsRows || []).map(row => {
    let vacMonths = [];
    if (row.vacation_months) {
      try {
        vacMonths = typeof row.vacation_months === 'string' ? JSON.parse(row.vacation_months) : row.vacation_months;
      } catch (_) {
        vacMonths = String(row.vacation_months).split(',').map(s => s.trim()).filter(Boolean);
      }
    }
    const sDate = row.start_date ? (typeof row.start_date === 'string' ? row.start_date.slice(0, 10) : new Date(row.start_date).toISOString().slice(0, 10)) : '';
    const eDate = row.end_date ? (typeof row.end_date === 'string' ? row.end_date.slice(0, 10) : new Date(row.end_date).toISOString().slice(0, 10)) : '';
    return {
      id: row.id,
      schoolId: row.school_id,
      name: row.name || '2026 - 2027',
      startDate: sDate,
      endDate: eDate,
      status: row.is_current ? 'Active' : (row.status || 'Active'),
      isCurrent: !!row.is_current,
      vacationMonths: Array.isArray(vacMonths) ? vacMonths : [],
      notes: row.notes || ''
    };
  });

  let activeYear = academicYears.find(y => y.isCurrent) || academicYears.find(y => y.status === 'Active') || academicYears[0] || null;
  if (!activeYear) {
    const rawSysCfg = await getKV(`${schoolId}_sys_settings`);
    const sysCfg = parseJSONSafe(rawSysCfg, {}) || {};
    activeYear = {
      id: 'AY-DEFAULT',
      schoolId,
      name: sysCfg.academicYear || '2026 - 2027',
      startDate: '2026-09-01',
      endDate: '2027-06-30',
      status: 'Active',
      isCurrent: true,
      vacationMonths: ['July', 'August'],
      notes: ''
    };
  }

  const todayStr = today();
  const vacations = (vacRows || []).map(row => {
    const sDate = row.start_date ? (typeof row.start_date === 'string' ? row.start_date.slice(0, 10) : new Date(row.start_date).toISOString().slice(0, 10)) : '';
    const eDate = row.end_date ? (typeof row.end_date === 'string' ? row.end_date.slice(0, 10) : new Date(row.end_date).toISOString().slice(0, 10)) : '';
    let calculatedStatus = row.status || 'Active';
    if (sDate && eDate) {
      if (todayStr >= sDate && todayStr <= eDate) calculatedStatus = 'Active';
      else if (todayStr > eDate) calculatedStatus = 'Passed';
      else calculatedStatus = 'Scheduled';
    }
    return {
      id: row.id,
      name: row.name,
      month: row.month,
      startDate: sDate,
      endDate: eDate,
      reason: row.reason || '',
      status: calculatedStatus
    };
  });

  return { activeYear, academicYears, vacations };
}

/* Shared Auth middleware for all protected /mobile/* routes */
async function requireMobileAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : (req.headers['x-mobile-token'] || '');
  const check = await validateSessionToken(token);
  if (!check.valid) {
    return res.status(401).json({ error: check.error || 'Session-kaagu wuu dhacay ama ma jiro. Fadlan dib u gal Portal-ka.' });
  }
  const sess = check.session;
  // Normalize mobileUser fields regardless of whether token originated from /api/auth/login or /mobile/auth/login
  req.mobileUser = {
    ...sess,
    userRole: sess.userRole || (sess.role === 'superadmin' ? 'SuperAdmin' : sess.role === 'teacher' ? 'Teacher' : sess.role === 'student' ? 'Student' : sess.role === 'parent' ? 'Parent' : 'Admin'),
    schoolID: sess.schoolID || sess.schoolId || 'school_1',
    fullName: sess.fullName || sess.name || sess.username
  };
  next();
}

function getScopedSchoolID(req) {
  if (req.mobileUser.userRole === 'SuperAdmin' || req.mobileUser.userRole === 'SystemStaff') {
    return req.query.schoolID || req.body?.schoolID || req.mobileUser.schoolID || 'school_1';
  }
  return req.mobileUser.schoolID;
}

/* 0. PUBLIC LIST OF REGISTERED SCHOOLS  GET /mobile/schools */
router.get('/schools', async (req, res) => {
  try {
    const all = await getAllRegisteredSchoolsMerged();
    const activeSchools = all
      .filter(s => {
        const st = (s.status || 'Active').toLowerCase();
        return s.id !== 'global' && !st.includes('delete') && st !== 'inactive' && st !== 'suspended' && st !== 'blocked' && st !== 'pending';
      })
      .map(s => ({
        id: s.id,
        code: s.code || s.id,
        name: s.name,
        logoUrl: s.logoUrl || '',
        status: s.status || 'Active'
      }));
    return res.json({ success: true, schools: activeSchools });
  } catch (err) {
    console.error('[mobile/schools]', err);
    return res.status(500).json({ error: err.message });
  }
});

/* 1. UNIFIED LOGIN  POST /mobile/auth/login (delegates to shared authService) */
router.post('/auth/login', async (req, res) => {
  try {
    const { schoolID, schoolId, role, username, password } = req.body || {};
    const targetSchool = schoolID || schoolId || '';
    const isHQ = String(role || '').trim() === 'SystemStaff' || String(targetSchool).trim().toUpperCase() === 'HQ-000' || String(targetSchool).trim().toLowerCase() === 'global';
    const result = await authenticateUser({
      username,
      password,
      role: isHQ ? 'superadmin' : (role || ''),
      schoolId: targetSchool,
      strictSchool: !isHQ && Boolean(targetSchool)
    });
    if (!result || !result.success) {
      return res.status((result && result.status) || 401).json({ error: (result && result.error) || 'Login failed' });
    }
    return res.json(result);
  } catch (err) {
    console.error('[mobile/auth/login]', err);
    return res.status(500).json({ error: 'Server error: ' + err.message });
  }
});

/* Shared Logout & Change Password on /mobile/auth/* */
router.post('/auth/logout', async (req, res) => {
  try {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : (req.headers['x-mobile-token'] || req.body?.token || '');
    await revokeSessionToken(token, { revokeAllForUser: Boolean(req.body?.allSessions) });
    return res.json({ success: true, message: 'Waad ka baxday nidaamka.' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.use(requireMobileAuth);

router.get('/auth/me', async (req, res) => {
  return res.json({ success: true, user: req.mobileUser });
});

router.post('/auth/change-password', async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    const result = await changeUserPassword(req.mobileUser, { currentPassword, newPassword });
    if (!result.success) return res.status(result.status || 400).json(result);
    return res.json(result);
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/announcements', async (req, res) => {
  try {
    const sid = getScopedSchoolID(req);
    const list = await getAnnouncementsForUser(sid, req.mobileUser.role || req.mobileUser.userRole || 'ALL');
    return res.json({ success: true, schoolID: sid, announcements: list });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

async function buildAdminDashboardResponse(req, res) {
  try {
    const uRole = String(req.mobileUser.userRole || '').toLowerCase();
    if (!['admin', 'superadmin', 'systemstaff'].includes(uRole)) {
      return res.status(403).json({ error: '403 Forbidden: Kaliya maamulka ayaa geli kara xogtan.' });
    }
    const sid = getScopedSchoolID(req);
    const isHQ = (req.mobileUser.userRole === 'SuperAdmin' || req.mobileUser.userRole === 'SystemStaff');

    if (isHQ) {
      const allSchools = await getAllRegisteredSchoolsMerged();
      const nonGlobal = allSchools.filter(s => s.id !== 'global');
      let totalStudents = 0;
      let totalTeachers = 0;
      const schoolsSummary = [];

      for (const s of nonGlobal) {
        const stList = await getSchoolStudents(s.id);
        const sfList = await getSchoolStaff(s.id);
        totalStudents += stList.length;
        totalTeachers += sfList.length;
        schoolsSummary.push({
          id: s.id,
          code: s.code,
          name: s.name,
          status: s.status || 'Active',
          studentCount: stList.length,
          staffCount: sfList.length
        });
      }

      const todayCheckins = await safeQuery(`SELECT COUNT(*) as c FROM teacher_attendance WHERE date = ?`, [today()]);
      return res.json({
        success: true,
        isHQ: true,
        userData: { id: req.mobileUser.staffID || 'super', name: req.mobileUser.fullName, role: req.mobileUser.role || req.mobileUser.userRole },
        schools: schoolsSummary,
        stats: { totalStudents, totalTeachers, todayCheckins: Number(todayCheckins[0]?.c || 0), totalSchools: schoolsSummary.length }
      });
    }

    // Scoped strictly to THIS school's real data!
    const school = await resolveSchoolByInput(sid);
    const students = await getSchoolStudents(sid);
    const staff = await getSchoolStaff(sid);
    const classes = await getSchoolKVArray(sid, 'classes');
    const feeRecords = await getSchoolKVArray(sid, 'feeRecords');
    const feesLegacy = await getSchoolKVArray(sid, 'fees');
    const attKV = await getSchoolKVArray(sid, 'attendance');

    const totalCollected = feeRecords.reduce((sum, r) => sum + Number(r.amountPaid || 0), 0) +
      feesLegacy.reduce((sum, r) => sum + Number(r.amount || 0), 0);

    const todayStr = today();
    const todayAttBlocks = attKV.filter(b => b.date === todayStr);
    let attTotal = 0, attPresent = 0;
    todayAttBlocks.forEach(b => {
      (b.records || []).forEach(r => {
        attTotal++;
        if (normalizeAttStatus(r.status) === 'Present') attPresent++;
      });
    });

    const academicCalendar = await getSchoolAcademicCalendar(sid);
    const { list: subjectsList } = await getSchoolSubjectsMap(sid);
    const examConfigsKV = await getSchoolKVArray(sid, 'examConfigs');
    const examResultsKV = await getSchoolKVArray(sid, 'examResults');

    return res.json({
      success: true,
      isHQ: false,
      userData: {
        id: req.mobileUser.userId || sid,
        name: req.mobileUser.fullName,
        role: 'School Admin',
        schoolName: school ? school.name : req.mobileUser.schoolName,
        schoolCode: school ? school.code : sid
      },
      schools: school ? [{ id: school.id, code: school.code, name: school.name, status: school.status, studentCount: students.length, staffCount: staff.length }] : [],
      students: students.slice(0, 200).map((s, i) => ({ ...s, ...colour(i) })),
      staff: staff.slice(0, 100),
      classes: classes.filter(c => !c.isArchived),
      classesMeta: classes.filter(c => !c.isArchived).map(c => ({ name: String(c.name || '').trim(), level: inferClassLevel(c.name, classes) })),
      subjectsList: subjectsList.map(s => ({ id: String(s.id), name: String(s.name || '').trim(), level: s.level || 'Both', teacher: String(s.teacher || '').trim() })),
      examConfigs: examConfigsKV,
      examResults: examResultsKV.slice(-250).reverse(),
      academicCalendar,
      stats: {
        totalStudents: students.length,
        totalTeachers: staff.length,
        totalClasses: classes.filter(c => !c.isArchived).length,
        totalCollected,
        todayAttendancePct: attTotal > 0 ? Math.round((attPresent / attTotal) * 100) : 0,
        totalSchools: 1
      }
    });
  } catch (err) {
    console.error('[admin/dashboard-data]', err);
    return res.status(500).json({ error: err.message });
  }
}

router.get('/systemstaff/my-data', buildAdminDashboardResponse);
router.get('/admin/dashboard-data', buildAdminDashboardResponse);

/* ══════════════════════════════════════════════════
   3. TEACHER DASHBOARD  GET /mobile/teacher/dashboard-data
══════════════════════════════════════════════════ */
router.get('/teacher/dashboard-data', async (req, res) => {
  try {
    const sid = getScopedSchoolID(req);
    const teacherID = req.mobileUser.numericID || req.mobileUser.teacherID || req.query.teacherID || '';
    const username = req.mobileUser.fullName || req.query.username || '';
    const todayDate = today();

    const staffList = await getSchoolStaff(sid);
    const t = staffList.find(s =>
      (teacherID && (String(s.id) === String(teacherID) || String(s.teacherID) === String(teacherID))) ||
      (username && s.name.toLowerCase() === username.toLowerCase())
    ) || { id: teacherID || '0', name: username || 'Macallin', specialization: 'General', salary: '---', phone: '', email: '' };

    const tAssign = await getTeacherAssignedClasses(sid, t);
    const allStudents = await getSchoolStudents(sid);
    const visibleStudents = tAssign.isRestricted
      ? allStudents.filter(s => tAssign.assignedClasses.some(c => c.toLowerCase() === String(s.class || '').toLowerCase()))
      : allStudents;
    const students = visibleStudents.map((s, i) => ({
      id: String(s.id),
      name: s.name,
      class: s.class,
      section: s.section || 'A',
      rollNo: s.rollNo,
      gender: s.gender || 'Male',
      phone: s.phone || '',
      parentName: s.parentName || '',
      parentPhone: s.parentPhone || '',
      status: s.status || 'Active',
      ...colour(i)
    }));

    const classesKV = await getSchoolKVArray(sid, 'classes');
    const classNamesFromKV = classesKV.filter(c => !c.isArchived).map(c => String(c.name || '').trim()).filter(Boolean);
    const classNamesFromStudents = visibleStudents.map(s => String(s.class || '').trim()).filter(Boolean);
    const classes = tAssign.isRestricted
      ? tAssign.assignedClasses
      : [...new Set([...classNamesFromKV, ...classNamesFromStudents])];
    const classesMeta = tAssign.isRestricted
      ? (tAssign.assignedClassMeta || [])
      : classes.map(cName => ({ name: cName, level: inferClassLevel(cName, classesKV) }));

    const teacherSubjectsScoped = await getTeacherScopedSubjects(sid, t, tAssign);
    const subjects = teacherSubjectsScoped.map(s => s.name).filter(Boolean);

    // Teacher attendance percentage (last 30 records) & today's check-in
    const staffAttKV = await getSchoolKVArray(sid, 'staffAttendance');
    let tTotalAtt = 0, tPresentAtt = 0;
    staffAttKV.forEach(b => {
      const rec = Array.isArray(b.records)
        ? b.records.find(r => String(r.staffId) === String(t.id) || (r.name && r.name.toLowerCase() === t.name.toLowerCase()))
        : null;
      if (rec) {
        tTotalAtt++;
        const st = String(rec.status || '').toLowerCase();
        const ap = String(rec.approvalStatus || '').toLowerCase();
        if (st === 'p' || st === 'present' || ap === 'approved') tPresentAtt++;
      }
    });
    const attendancePct = tTotalAtt > 0 ? Math.round((tPresentAtt / tTotalAtt) * 100) : 0;

    const todayKVBlock = staffAttKV.find(b => b.date === todayDate);
    const todayKVRec = todayKVBlock && Array.isArray(todayKVBlock.records)
      ? todayKVBlock.records.find(r => String(r.staffId) === String(t.id) || (r.name && r.name.toLowerCase() === t.name.toLowerCase()))
      : null;

    const todaySqlAtt = await safeQuery(`SELECT * FROM teacher_attendance WHERE school_id = ? AND teacher_id = ? AND date = ? LIMIT 1`, [sid, String(t.id), todayDate]);
    const todayAttendance = todayKVRec
      ? { time: todayKVRec.time || '07:30', approvalStatus: todayKVRec.approvalStatus || 'Approved' }
      : todaySqlAtt[0]
        ? { time: todaySqlAtt[0].remarks || '07:30', approvalStatus: todaySqlAtt[0].status || 'Approved' }
        : null;

    // Timetable from KV (`${sid}_timetable`) + Full Schedule array
    const ttKV = await getSchoolKVArray(sid, 'timetable');
    const timetable = {};
    const fullSchedule = [];
    const somaliDayMap = ['Axad', 'Isniin', 'Talaado', 'Arbaco', 'Khamiis', 'Jimco', 'Sabti'];
    const somaliToday = somaliDayMap[new Date().getDay()] || '';
    let todayPeriodsCount = 0;

    ttKV.forEach(r => {
      if (r.teacher && t.name && r.teacher.trim().toLowerCase() !== t.name.trim().toLowerCase()) return;
      const day = r.day || 'Sabti';
      const item = {
        day,
        subject: String(r.subject || t.specialization || 'General').trim(),
        className: String(r.className || 'Class').trim(),
        room: r.room || 'Qolka',
        time: r.time || r.period || '---'
      };
      if (!timetable[day]) timetable[day] = [];
      timetable[day].push({ subject: item.subject, class: item.className, room: item.room, time: item.time });
      fullSchedule.push(item);
      if (day === somaliToday || day === 'Maalin walba') todayPeriodsCount++;
    });

    // Assigned subjects & classes (strictly scoped to THIS teacher)
    const assignedSubjects = teacherSubjectsScoped.map(s => ({ name: s.name, level: s.level || 'Both' }));
    const assignedClasses = tAssign.assignedClasses;
    const announcements = await getAnnouncementsForUser(sid, 'TEACHER');

    // Diaries / Assignments
    const diariesKV = await getSchoolKVArray(sid, 'diaries');
    const sqlAssignments = await safeQuery(`SELECT * FROM assignments WHERE school_id = ? ORDER BY created_at DESC LIMIT 20`, [sid]);
    const assignments = [
      ...diariesKV.map(d => ({ title: d.lessonTitle || d.title || 'Homework', className: d.className || '', subject: d.subject || '', description: d.description || d.notes || '', date: d.date || '', period: d.period || '', teacherName: d.teacherName || '' })),
      ...sqlAssignments.map(a => ({ title: a.title, className: a.class_name, subject: a.subject, description: a.description, date: a.due_date, teacherName: a.teacher_name }))
    ].slice(0, 20);

    const diaries = diariesKV
      .filter(d => !t.name || !d.teacherName || d.teacherName.toLowerCase() === t.name.toLowerCase())
      .slice(0, 50);

    // Recent exam results & examConfigs for this school
    const examConfigsKV = await getSchoolKVArray(sid, 'examConfigs');
    const examResultsKV = await getSchoolKVArray(sid, 'examResults');
    const sqlMarks = await safeQuery(`SELECT * FROM marks WHERE school_id = ? ORDER BY created_at DESC LIMIT 100`, [sid]);
    const studentNameMap = new Map(allStudents.map(st => [String(st.id), st]));
    const recentExamResults = (examResultsKV.length > 0 ? examResultsKV : sqlMarks.map(m => ({
      studentId: m.student_id,
      subjectId: m.subject_id,
      subjectName: m.subject_name || m.subject_id,
      score: m.marks_obtained,
      maxMarks: m.max_marks || 100,
      term: m.exam_id || 'Midterm',
      grade: m.grade || '',
      date: m.created_at ? String(m.created_at).slice(0, 10) : ''
    }))).slice(-400).reverse().map(r => {
      const st = studentNameMap.get(String(r.studentId));
      return {
        studentId: String(r.studentId || ''),
        studentName: r.studentName || (st ? st.name : String(r.studentId || '')),
        className: String(r.className || (st ? st.class : '')).trim(),
        subjectId: String(r.subjectId || ''),
        subjectName: String(r.subjectName || r.subject || 'General').trim(),
        score: Number(r.score ?? r.marks ?? 0),
        maxMarks: Number(r.maxMarks || 100),
        term: r.term || r.examName || r.examType || 'Midterm',
        grade: r.grade || '',
        teacherName: r.teacherName || '',
        uploadedFrom: r.uploadedFrom || 'Web',
        date: r.date || ''
      };
    }).filter(r => !tAssign.isRestricted || !r.className || tAssign.assignedClasses.some(c => c.toLowerCase() === r.className.toLowerCase()));

    const academicCalendar = await getSchoolAcademicCalendar(sid);

    return res.json({
      success: true,
      teacherData: {
        id: String(t.id),
        teacherID: String(t.teacherID || t.id || ''),
        name: t.name,
        subject: t.specialization || 'General',
        qualification: t.qualification || t.role || 'teacher',
        experience: String(t.experience || '0'),
        joiningDate: t.joiningDate || t.joined || 'N/A',
        salary: String(t.salary || '0'),
        phone: t.phone || t.contact || 'N/A',
        email: t.email || 'N/A',
        sex: t.sex || t.gender || 'N/A',
        photo: t.photo || '',
        role: t.role || 'teacher',
        attendancePct,
        todayPeriodsCount,
        assignedSubjects,
        assignedClasses,
        classesMeta,
        teacherAssignments: tAssign.teacherAssignments || [],
        timetableAssignments: tAssign.timetableAssignments || [],
        students,
        classes,
        subjects,
        subjectsList: teacherSubjectsScoped,
        examConfigs: examConfigsKV,
        timetable,
        fullSchedule,
        diaries,
        examResults: recentExamResults,
        assignments,
        todayAttendance,
        academicCalendar,
        announcements
      }
    });
  } catch (err) {
    console.error('[teacher/dashboard-data]', err);
    return res.status(500).json({ error: err.message });
  }
});

/* ══════════════════════════════════════════════════
   4. STUDENT DASHBOARD  GET /mobile/student/dashboard-data
══════════════════════════════════════════════════ */
async function buildStudentMetrics(sid, studentObj) {
  const studentIdStr = String(studentObj.id);
  const { map: subjMap } = await getSchoolSubjectsMap(sid);

  // Attendance: merge KV `${sid}_attendance` + SQL `attendance`
  const attKV = await getSchoolKVArray(sid, 'attendance');
  const history = [];
  attKV.forEach(block => {
    (block.records || []).forEach(r => {
      if (String(r.studentId || r.studentID) === studentIdStr) {
        const statusNorm = normalizeAttStatus(r.status);
        history.push({ date: block.date, status: statusNorm, isPresent: statusNorm === 'Present', subject: block.subject || 'General' });
      }
    });
  });

  if (history.length === 0) {
    const sqlAtt = await safeQuery(`SELECT * FROM attendance WHERE school_id = ? AND student_id = ? ORDER BY date DESC LIMIT 60`, [sid, studentIdStr]);
    sqlAtt.forEach(r => {
      const statusNorm = normalizeAttStatus(r.status);
      history.push({ date: r.date, status: statusNorm, isPresent: statusNorm === 'Present', subject: r.subject || 'General' });
    });
  }

  history.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const presentCount = history.filter(h => h.isPresent).length;
  const totalDays = history.length;
  const percentage = totalDays > 0 ? Math.round((presentCount / totalDays) * 100) : 100;

  // Marks: merge KV `${sid}_examResults` + SQL `marks`
  const marksKV = await getSchoolKVArray(sid, 'examResults');
  let academicResults = marksKV
    .filter(m => String(m.studentId) === studentIdStr)
    .map(m => {
      const marksVal = Number(m.score ?? m.marks ?? 0);
      const maxVal = Number(m.maxMarks || 100);
      const subjName = m.subjectName || subjMap.get(String(m.subjectId)) || String(m.subjectId || 'Subject');
      return {
        subject: subjName,
        examName: m.term || m.examName || 'Exam',
        marks: marksVal,
        maxMarks: maxVal,
        percentage: maxVal > 0 ? Math.round((marksVal / maxVal) * 100) : 0,
        date: m.date || ''
      };
    });

  if (academicResults.length === 0) {
    const sqlMarks = await safeQuery(`SELECT * FROM marks WHERE school_id = ? AND student_id = ? ORDER BY created_at DESC LIMIT 20`, [sid, studentIdStr]);
    academicResults = sqlMarks.map(r => {
      const marksVal = Number(r.marks_obtained || 0);
      const maxVal = Number(r.max_marks || 100);
      return {
        subject: r.subject_name || r.subject_id || 'Subject',
        examName: r.exam_id || 'Exam',
        marks: marksVal,
        maxMarks: maxVal,
        percentage: maxVal > 0 ? Math.round((marksVal / maxVal) * 100) : 0,
        date: r.created_at ? new Date(r.created_at).toISOString().slice(0, 10) : ''
      };
    });
  }

  const averageGrade = academicResults.length > 0
    ? Math.round(academicResults.reduce((a, r) => a + r.percentage, 0) / academicResults.length)
    : 0;

  // Assignments / Diaries for student's class
  const diariesKV = await getSchoolKVArray(sid, 'diaries');
  const sqlAsgns = await safeQuery(`SELECT * FROM assignments WHERE school_id = ? ORDER BY created_at DESC LIMIT 20`, [sid]);
  const assignments = [
    ...diariesKV
      .filter(d => !d.className || d.className === studentObj.class)
      .map(d => ({ title: d.lessonTitle || d.title || 'Homework', subject: d.subject || 'General', description: d.description || d.notes || '', dueDate: d.date || '' })),
    ...sqlAsgns
      .filter(a => !a.class_name || a.class_name.includes(studentObj.class))
      .map(a => ({ title: a.title, subject: a.subject || 'General', description: a.description || '', dueDate: a.due_date || '' }))
  ];

  // Fees & Payments: merge KV `${sid}_feeRecords` + `${sid}_fees` + SQL `fees` & `payments`
  const feeRecordsKV = await getSchoolKVArray(sid, 'feeRecords');
  const feesLegacyKV = await getSchoolKVArray(sid, 'fees');
  const myFeeRecords = feeRecordsKV.filter(r => String(r.studentId) === studentIdStr || (studentObj.rollNo && String(r.studentIdNo) === String(studentObj.rollNo)));
  const myLegacyFees = feesLegacyKV.filter(r => String(r.studentId) === studentIdStr || (r.studentName && r.studentName.toLowerCase() === studentObj.name.toLowerCase()));

  let totalAmount = 0, paidAmount = 0;
  let paymentHistory = [];

  if (myFeeRecords.length > 0) {
    totalAmount = myFeeRecords.reduce((s, r) => s + Number(r.amountDue || r.baseFee || 0), 0);
    paidAmount = myFeeRecords.reduce((s, r) => s + Number(r.amountPaid || 0), 0);
    paymentHistory = myFeeRecords
      .filter(r => Number(r.amountPaid || 0) > 0)
      .map(r => ({ id: r.id, receiptNo: r.receiptNo || r.id, amount: Number(r.amountPaid || 0), method: r.paymentMethod || 'Cash', date: r.paymentDate || r.monthKey || '', year: (r.monthKey || '2026').slice(0, 4) }));
  } else if (myLegacyFees.length > 0) {
    paidAmount = myLegacyFees.reduce((s, r) => s + Number(r.amount || 0), 0);
    totalAmount = Math.max(paidAmount, Number(studentObj.feeAmount || 0));
    paymentHistory = myLegacyFees.map(r => ({ id: r.id, receiptNo: `RCP-${r.id}`, amount: Number(r.amount || 0), method: r.type || 'Cash', date: r.date || r.month || '', year: '2026' }));
  } else {
    const sqlFee = await safeQuery(`SELECT * FROM fees WHERE school_id = ? AND student_id = ? LIMIT 1`, [sid, studentIdStr]);
    const sqlPay = await safeQuery(`SELECT * FROM payments WHERE school_id = ? AND student_id = ? ORDER BY date DESC`, [sid, studentIdStr]);
    totalAmount = Number(sqlFee[0]?.total_amount || studentObj.feeAmount || 0);
    paidAmount = Number(sqlFee[0]?.paid_amount || sqlPay.reduce((s, p) => s + Number(p.amount || 0), 0));
    paymentHistory = sqlPay.map(p => ({ id: p.id, receiptNo: p.receipt_no || `RCP-${p.id}`, amount: Number(p.amount || 0), method: p.payment_method || 'Cash', date: p.date || '', year: p.academic_year || '2026' }));
  }

  const balance = Math.max(0, totalAmount - paidAmount);
  const ttKV = await getSchoolKVArray(sid, 'timetable');
  const studentClassL = String(studentObj.class || '').trim().toLowerCase();
  const timetable = {};
  const fullSchedule = [];
  ttKV.forEach(r => {
    if (!r) return;
    if (studentClassL && r.className && String(r.className).trim().toLowerCase() !== studentClassL) return;
    const day = r.day || 'Sabti';
    const item = { day, subject: r.subject || 'General', className: r.className || studentObj.class, teacher: r.teacher || '', room: r.room || 'Qolka', time: r.time || r.period || '---' };
    if (!timetable[day]) timetable[day] = [];
    timetable[day].push({ subject: item.subject, class: item.className, teacher: item.teacher, room: item.room, time: item.time });
    fullSchedule.push(item);
  });

  const feeBreakdown = myFeeRecords.map(r => ({
    id: r.id,
    monthKey: r.monthKey || '',
    monthLabel: r.monthLabel || r.monthKey || 'Monthly Fee',
    amountDue: Number(r.amountDue || r.baseFee || 0),
    amountPaid: Number(r.amountPaid || 0),
    balance: Math.max(0, Number(r.amountDue || r.baseFee || 0) - Number(r.amountPaid || 0)),
    status: r.status || (Number(r.amountPaid || 0) >= Number(r.amountDue || r.baseFee || 0) ? 'Paid' : 'Pending'),
    paymentDate: r.paymentDate || '',
    paymentMethod: r.paymentMethod || ''
  }));

  return {
    attendance: { percentage, presentCount, absentCount: totalDays - presentCount, totalDays, history: history.slice(0, 25) },
    academicResults,
    averageGrade,
    assignments,
    timetable,
    fullSchedule,
    fees: { totalAmount, paidAmount, balance, status: totalAmount === 0 ? 'N/A' : (balance <= 0 ? 'Paid' : 'Pending') },
    feeBreakdown,
    paymentHistory
  };
}

router.get('/student/dashboard-data', async (req, res) => {
  try {
    const sid = getScopedSchoolID(req);
    const isStudentRole = req.mobileUser.userRole === 'Student';
    const selfID = req.mobileUser.studentInfo?.id ? String(req.mobileUser.studentInfo.id) : '';
    const selfRoll = req.mobileUser.studentInfo?.rollNo ? String(req.mobileUser.studentInfo.rollNo) : '';
    if (isStudentRole && req.query.studentID && String(req.query.studentID) !== selfID && String(req.query.studentID) !== selfRoll) {
      return res.status(403).json({ error: '403 Forbidden: Ardaygu wuxuu arki karaa oo keliya xogtiisa.' });
    }
    const studentID = isStudentRole ? selfID : (req.query.studentID || '');
    if (!studentID) return res.status(400).json({ error: 'studentID lama helin' });

    const students = await getSchoolStudents(sid);
    const s = students.find(st => String(st.id) === String(studentID) || String(st.rollNo) === String(studentID));
    if (!s) return res.status(404).json({ error: 'Ardayga lama helin dugsigan dhexdiisa' });

    const metrics = await buildStudentMetrics(sid, s);
    const academicCalendar = await getSchoolAcademicCalendar(sid);
    const announcements = await getAnnouncementsForUser(sid, 'STUDENT');
    return res.json({
      success: true,
      studentInfo: {
        id: String(s.id),
        name: s.name,
        rollNo: s.rollNo,
        class: s.class,
        section: s.section || 'A',
        gender: s.gender,
        phone: s.phone || '',
        email: s.email || '',
        address: s.address || '',
        dob: s.dob || '',
        parentName: s.parentName || '',
        parentPhone: s.parentPhone || '',
        photo: s.photo || '',
        status: s.status
      },
      ...metrics,
      academicCalendar,
      announcements
    });
  } catch (err) {
    console.error('[student/dashboard-data]', err);
    return res.status(500).json({ error: err.message });
  }
});

/* ══════════════════════════════════════════════════
   5. PARENT DASHBOARD  GET /mobile/parent/dashboard-data
══════════════════════════════════════════════════ */
router.get('/parent/dashboard-data', async (req, res) => {
  try {
    const sid = getScopedSchoolID(req);
    const pInfo = req.mobileUser.parentInfo || {};
    const parentPhone = pInfo.phone || req.query.parentPhone || '';
    const parentID = pInfo.id || req.query.parentID || '';
    const childID = req.query.childID || '';

    const allStudents = await getSchoolStudents(sid);
    let children = allStudents.filter(s =>
      (parentID && String(s.parentId) === String(parentID)) ||
      (parentPhone && String(s.parentPhone).trim() === String(parentPhone).trim()) ||
      (pInfo.name && s.parentName && s.parentName.toLowerCase() === pInfo.name.toLowerCase())
    );

    if (!children.length && Array.isArray(req.mobileUser.children) && req.mobileUser.children.length > 0) {
      const allowedIds = new Set(req.mobileUser.children.map(c => String(c.id)));
      children = allStudents.filter(s => allowedIds.has(String(s.id)));
    }

    if (!children.length) {
      const academicCalendar = await getSchoolAcademicCalendar(sid);
      return res.json({
        success: true,
        activeChild: null,
        allChildren: [],
        attendance: { percentage: 0, presentCount: 0, absentCount: 0, totalDays: 0, history: [] },
        academicResults: [],
        averageGrade: 0,
        assignments: [],
        fees: { totalAmount: 0, paidAmount: 0, balance: 0, status: 'N/A' },
        paymentHistory: [],
        academicCalendar,
        reportCard: { rank: '---', teacherRemark: 'Ma jiro arday ku xiran koontadaada dugsigan.' }
      });
    }

    let activeChild = children[0];
    if (childID) {
      const matched = children.find(c => String(c.id) === String(childID) || String(c.rollNo) === String(childID));
      if (!matched) {
        return res.status(403).json({ error: '403 Forbidden: Xogta ardaygan lagama ogola.' });
      }
      activeChild = matched;
    }

    const metrics = await buildStudentMetrics(sid, activeChild);
    const academicCalendar = await getSchoolAcademicCalendar(sid);
    return res.json({
      success: true,
      activeChild: { id: String(activeChild.id), name: activeChild.name, rollNo: activeChild.rollNo, class: activeChild.class, gender: activeChild.gender, status: activeChild.status },
      allChildren: children.map(c => ({ id: String(c.id), name: c.name, class: c.class, rollNo: c.rollNo })),
      ...metrics,
      academicCalendar,
      reportCard: {
        rank: metrics.averageGrade >= 85 ? 'A (Excellent)' : metrics.averageGrade >= 70 ? 'B (Good)' : 'Standard',
        teacherRemark: 'Ardaygu waa dadaal badan yahay. Sii wad dadaalka!'
      }
    });
  } catch (err) {
    console.error('[parent/dashboard-data]', err);
    return res.status(500).json({ error: err.message });
  }
});

/* ══════════════════════════════════════════════════
   6. TWO-WAY WRITES: CHECK-IN, ATTENDANCE, MARKS, ASSIGNMENTS
   Writes to BOTH MySQL tables AND school's system_kv_store keys!
══════════════════════════════════════════════════ */
router.post('/teacher/check-in', async (req, res) => {
  try {
    const sid = getScopedSchoolID(req);
    const teacherID = req.mobileUser.numericID || req.mobileUser.teacherID || req.body?.teacherID || '0';
    const staffName = req.mobileUser.fullName || 'Teacher';
    const todayDate = today();
    const timeNow = new Date().toLocaleTimeString('en-GB', { hour12: false, hour: '2-digit', minute: '2-digit' });

    // 1. Update KV `${sid}_staffAttendance`
    const staffAtt = await getSchoolKVArray(sid, 'staffAttendance');
    let dayBlock = staffAtt.find(b => b.date === todayDate);
    if (!dayBlock) {
      dayBlock = { date: todayDate, records: [] };
      staffAtt.unshift(dayBlock);
    }
    if (!Array.isArray(dayBlock.records)) dayBlock.records = [];
    const existingIdx = dayBlock.records.findIndex(r => String(r.staffId) === String(teacherID) || (r.name && r.name.toLowerCase() === staffName.toLowerCase()));
    const entry = { staffId: teacherID, name: staffName, status: 'P', approvalStatus: 'Approved', time: timeNow, uploadedFrom: 'Mobile' };
    if (existingIdx >= 0) dayBlock.records[existingIdx] = { ...dayBlock.records[existingIdx], ...entry };
    else dayBlock.records.push(entry);
    await saveSchoolKVArray(sid, 'staffAttendance', staffAtt);

    // 2. Also update MySQL teacher_attendance if FK matches
    const validT = await safeQuery(`SELECT id FROM teachers WHERE school_id = ? AND (id = ? OR teacher_code = ?) LIMIT 1`, [sid, String(teacherID), String(teacherID)]);
    if (validT[0]) {
      const taId = `TA-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      await safeQuery(
        `INSERT INTO teacher_attendance (id, school_id, teacher_id, date, status, remarks, created_at)
         VALUES (?, ?, ?, ?, 'Present', ?, NOW())
         ON DUPLICATE KEY UPDATE status = 'Present', remarks = VALUES(remarks)`,
        [taId, sid, String(validT[0].id), todayDate, `Time: ${timeNow}`]
      );
    }

    return res.json({ success: true, message: 'Is xaadirintu way guuleysatay waana ku xirmay nidaamka dugsiga!', time: timeNow, status: 'Present' });
  } catch (err) {
    console.error('[teacher/check-in]', err);
    return res.status(500).json({ error: err.message });
  }
});

router.post('/systemstaff/check-in', async (req, res) => {
  try {
    const timeNow = new Date().toLocaleTimeString('en-GB', { hour12: false, hour: '2-digit', minute: '2-digit' });
    const staffID = req.mobileUser.staffID || req.mobileUser.username || 'hq';
    const key = 'sys_hq_checkins';
    const list = parseJSONSafe(await getKV(key), []) || [];
    list.unshift({ staffID, name: req.mobileUser.fullName, date: today(), time: timeNow, status: 'Present' });
    await setKV(key, list.slice(0, 200));
    return res.json({ success: true, message: 'Is xaadirinta HQ way guuleysatay!', time: timeNow, status: 'Present' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/attendance/save', async (req, res) => {
  try {
    const uRole = String(req.mobileUser.userRole || '').toLowerCase();
    if (!['teacher', 'admin', 'superadmin'].includes(uRole)) {
      return res.status(403).json({ error: '403 Forbidden: Kaliya macallinka ama maamulka ayaa xaadirin qori kara.' });
    }
    const sid = getScopedSchoolID(req);
    const { classID, subject, period, time, lessonTitle, records, date } = req.body || {};
    if (!records || !Array.isArray(records) || records.length === 0) {
      return res.status(400).json({ error: 'Records ma jiraan' });
    }
    const attDate = date || today();
    const className = classID || 'Class 1';
    if (uRole === 'teacher') {
      const tAssign = await getTeacherAssignedClasses(sid, { name: req.mobileUser.fullName });
      if (tAssign.isRestricted && !tAssign.assignedClasses.some(c => c.toLowerCase() === String(className).toLowerCase())) {
        return res.status(403).json({ error: `403 Forbidden: Fasalka "${className}" laguma qoondeyn macallinkan.` });
      }
    }
    const teacherName = req.mobileUser.fullName || 'Teacher';

    // 1. Write to KV `${sid}_attendance` (exact format expected by app.js Store)
    const attKV = await getSchoolKVArray(sid, 'attendance');
    let dayBlock = attKV.find(b => b.date === attDate && b.className === className && (!subject || b.subject === subject) && (!period || b.period === period));
    const formattedRecords = records.map(r => ({
      studentId: r.studentID || r.studentId,
      status: String(r.status || 'Present').toLowerCase().startsWith('a') ? 'A' : String(r.status || '').toLowerCase().startsWith('l') ? 'L' : 'P'
    }));
    if (dayBlock) {
      dayBlock.records = formattedRecords;
      dayBlock.teacherName = teacherName;
      dayBlock.time = time || dayBlock.time || '';
      dayBlock.period = period || dayBlock.period || '';
      dayBlock.uploadedFrom = 'Mobile';
    } else {
      attKV.unshift({
        date: attDate,
        className,
        subject: subject || 'General',
        period: period || '',
        time: time || '',
        teacherName,
        records: formattedRecords,
        uploadedFrom: 'Mobile'
      });
    }
    await saveSchoolKVArray(sid, 'attendance', attKV);

    // 1b. If lessonTitle is provided, also save to `${sid}_diaries` (Buugga Maalinlaha ah)
    if (lessonTitle && String(lessonTitle).trim()) {
      const diariesKV = await getSchoolKVArray(sid, 'diaries');
      diariesKV.unshift({
        id: Date.now(),
        date: attDate,
        className,
        subject: subject || 'General',
        period: period || '',
        time: time || '',
        teacherName,
        lessonTitle: String(lessonTitle).trim(),
        uploadedFrom: 'Mobile'
      });
      await saveSchoolKVArray(sid, 'diaries', diariesKV);
    }

    // 2. Also persist to MySQL attendance table
    let saved = 0;
    const allStMap = new Map((await getSchoolStudents(sid)).map(st => [String(st.id), st]));
    for (const rec of records) {
      const stId = String(rec.studentID || rec.studentId || '').trim();
      if (!stId) continue;
      await ensureStudentRow(sid, stId, allStMap.get(stId) || { class: className });
      const existingAtt = await safeQuery(`SELECT id FROM attendance WHERE school_id = ? AND student_id = ? AND date = ? LIMIT 1`, [sid, stId, attDate]);
      const statusNorm = normalizeAttStatus(rec.status);
      if (existingAtt[0]) {
        await safeQuery(`UPDATE attendance SET status = ?, class_id = ?, marked_by = ?, remarks = ? WHERE id = ?`, [statusNorm, className, teacherName, subject || null, existingAtt[0].id]);
      } else {
        const attId = `ATT-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
        await safeQuery(
          `INSERT INTO attendance (id, school_id, student_id, class_id, date, status, remarks, marked_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
          [attId, sid, stId, className, attDate, statusNorm, subject || null, teacherName]
        );
      }
      saved++;
    }

    return res.json({ success: true, message: `${saved} arday xaadirintooda waa la kaydiyey waana ku xirmay dugsiga!`, saved });
  } catch (err) {
    console.error('[attendance/save]', err);
    return res.status(500).json({ error: err.message });
  }
});

router.post('/results/upload', async (req, res) => {
  try {
    const uRole = String(req.mobileUser.userRole || '').toLowerCase();
    if (!['teacher', 'admin', 'superadmin'].includes(uRole)) {
      return res.status(403).json({ error: '403 Forbidden: Kaliya macallinka ama maamulka ayaa dhibco gelin kara.' });
    }
    const sid = getScopedSchoolID(req);
    const { examData } = req.body || {};
    if (!examData || !Array.isArray(examData.records) || examData.records.length === 0) {
      return res.status(400).json({ error: 'examData ma jiraan' });
    }
    const { className, examName, subject, subjectId: bodySubjectId, maxMarks, records } = examData;
    const { list: subjectsList } = await getSchoolSubjectsMap(sid);
    const resolveSubj = (subIdParam, subNameParam) => {
      const idStr = String(subIdParam || '').trim();
      const nmStr = String(subNameParam || '').trim();
      const found = subjectsList.find(s =>
        (idStr && String(s.id) === idStr) ||
        (nmStr && String(s.name || '').trim().toLowerCase() === nmStr.toLowerCase()) ||
        (idStr && String(s.name || '').trim().toLowerCase() === idStr.toLowerCase())
      );
      return {
        id: found ? String(found.id) : (idStr || nmStr || 'General'),
        name: found ? String(found.name || '').trim() : (nmStr || idStr || 'General')
      };
    };

    const defaultSubj = resolveSubj(bodySubjectId, subject);
    if (uRole === 'teacher') {
      const tAssign = await getTeacherAssignedClasses(sid, {
        numericID: req.mobileUser.numericID,
        teacherID: req.mobileUser.teacherID,
        name: req.mobileUser.fullName,
        username: req.mobileUser.username
      });
      if (!className || (tAssign.isRestricted && !tAssign.assignedClasses.some(c => c.toLowerCase() === String(className).trim().toLowerCase()))) {
        return res.status(403).json({ error: `403 Forbidden: Fasalka "${className || ''}" laguma qoondeyn macallinkan.` });
      }
      const cLow = String(className).trim().toLowerCase();
      const scopedSubs = await getTeacherScopedSubjects(sid, {
        numericID: req.mobileUser.numericID,
        teacherID: req.mobileUser.teacherID,
        name: req.mobileUser.fullName,
        username: req.mobileUser.username
      }, tAssign);
      const perClassExplicit = [
        ...(tAssign.teacherAssignments || []).filter(a => a.className.toLowerCase() === cLow).map(a => a.subjectName.trim().toLowerCase()),
        ...(tAssign.timetableAssignments || []).filter(a => a.className.toLowerCase() === cLow).map(a => a.subjectName.trim().toLowerCase())
      ].filter(Boolean);
      const classesKV = await getSchoolKVArray(sid, 'classes');
      const targetLevel = inferClassLevel(className, classesKV);
      const hasTeacherAssignments = (tAssign.teacherAssignments || []).length > 0;
      const levelScopedSubs = scopedSubs.filter(s => (s.level || 'Both') === targetLevel || s.level === 'Both');
      const allowedSubNames = perClassExplicit.length > 0
        ? new Set(perClassExplicit)
        : (hasTeacherAssignments ? new Set() : new Set(levelScopedSubs.map(s => String(s.name || '').trim().toLowerCase())));
      const subNameL = String(defaultSubj.name || '').trim().toLowerCase();
      if (allowedSubNames.size === 0 || !allowedSubNames.has(subNameL)) {
        return res.status(403).json({ error: `403 Forbidden: Maaddada "${defaultSubj.name}" fasalka "${className}" uma dhigtid.` });
      }
    }
    const allStudents = await getSchoolStudents(sid);
    const studentMap = new Map(allStudents.map(st => [String(st.id), st]));
    const examResultsKV = await getSchoolKVArray(sid, 'examResults');
    const todayDate = today();
    const nowIso = new Date().toISOString();
    const teacherName = req.mobileUser.fullName || 'Teacher';

    let saved = 0;
    for (const rec of records) {
      if (!rec.studentId) continue;
      const marks = Number(rec.marks);
      if (isNaN(marks)) continue;
      const mMax = Number(maxMarks) || 100;
      const pct = mMax > 0 ? (marks / mMax) * 100 : 0;
      const grade = pct >= 90 ? 'A+' : pct >= 80 ? 'A' : pct >= 70 ? 'B' : pct >= 60 ? 'C' : pct >= 50 ? 'D' : 'F';

      const subResolved = (rec.subjectId || rec.subject) ? resolveSubj(rec.subjectId, rec.subject) : defaultSubj;
      const stObj = studentMap.get(String(rec.studentId));
      const termName = String(examName || 'Monthly 1');

      // Upsert into `${sid}_examResults` KV so main system View Results & Dashboard see it immediately
      const idx = examResultsKV.findIndex(r =>
        String(r.studentId) === String(rec.studentId) &&
        (String(r.subjectId) === subResolved.id || (r.subjectName && r.subjectName.toLowerCase() === subResolved.name.toLowerCase())) &&
        String(r.term || r.examName || '') === termName
      );
      const entry = {
        id: idx >= 0 && examResultsKV[idx].id ? examResultsKV[idx].id : Date.now() + Math.random(),
        studentId: String(rec.studentId),
        studentName: stObj ? stObj.name : (rec.studentName || ''),
        className: className || (stObj ? stObj.class : ''),
        subjectId: subResolved.id,
        subjectName: subResolved.name,
        score: String(marks),
        maxMarks: mMax,
        percentage: Number(pct.toFixed(1)),
        grade,
        passed: pct >= 50,
        term: termName,
        examType: termName,
        date: todayDate,
        createdAt: idx >= 0 && examResultsKV[idx].createdAt ? examResultsKV[idx].createdAt : nowIso,
        updatedAt: nowIso,
        teacherName,
        uploadedFrom: 'Mobile'
      };
      if (idx >= 0) examResultsKV[idx] = { ...examResultsKV[idx], ...entry };
      else examResultsKV.push(entry);

      await ensureStudentRow(sid, String(rec.studentId), stObj || { name: rec.studentName, class: className });
      const sqlExamId = await ensureExamRow(sid, termName);
      const existingMark = await safeQuery(
        `SELECT id FROM marks WHERE school_id = ? AND student_id = ? AND exam_id = ? AND (subject_id = ? OR subject_name = ?) LIMIT 1`,
        [sid, String(rec.studentId), sqlExamId, subResolved.id, subResolved.name]
      );
      if (existingMark[0]) {
        await safeQuery(
          `UPDATE marks SET marks_obtained = ?, max_marks = ?, grade = ?, subject_name = ? WHERE id = ?`,
          [marks, mMax, grade, subResolved.name, existingMark[0].id]
        );
      } else {
        const markId = `MRK-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
        await safeQuery(
          `INSERT INTO marks (id, school_id, student_id, exam_id, subject_id, subject_name, marks_obtained, max_marks, grade, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
          [markId, sid, String(rec.studentId), sqlExamId, subResolved.id, subResolved.name, marks, mMax, grade]
        );
      }
      saved++;
    }

    await saveSchoolKVArray(sid, 'examResults', examResultsKV);
    return res.json({ success: true, message: `${saved} arday dhibcahooda waa la kaydiyey nidaamka dugsiga!`, saved });
  } catch (err) {
    console.error('[results/upload]', err);
    return res.status(500).json({ error: err.message });
  }
});

router.post('/assignments/save', async (req, res) => {
  try {
    const sid = getScopedSchoolID(req);
    const { title, className, subject, description } = req.body || {};
    if (!title) return res.status(400).json({ error: 'Cinwaanka Homework-ka gali' });

    const dueDate = new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];
    const teacherName = req.mobileUser.fullName || 'Macallin';

    await ensureAssignmentsTable();
    await safeQuery(
      `INSERT INTO assignments (school_id, title, class_name, subject, description, teacher_name, due_date, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
      [sid, title, className || '', subject || '', description || '', teacherName, dueDate]
    );

    // Sync to `${sid}_diaries` KV
    const diariesKV = await getSchoolKVArray(sid, 'diaries');
    diariesKV.unshift({
      id: Date.now(),
      date: today(),
      className: className || 'Class 1',
      subject: subject || 'General',
      lessonTitle: title,
      description: description || '',
      teacherName,
      uploadedFrom: 'Mobile'
    });
    await saveSchoolKVArray(sid, 'diaries', diariesKV);

    return res.json({ success: true, message: 'Homework-ka si guul leh ayaa loogu keydiyey nidaamka dugsiga!', dueDate });
  } catch (err) {
    console.error('[assignments/save]', err);
    return res.status(500).json({ error: err.message });
  }
});

router.get('/students', async (req, res) => {
  try {
    const sid = getScopedSchoolID(req);
    const uRole = String(req.mobileUser.userRole || '').toLowerCase();
    let list = await getSchoolStudents(sid);
    if (uRole === 'student') {
      const selfId = String(req.mobileUser.studentInfo?.id || '');
      list = list.filter(s => String(s.id) === selfId);
    } else if (uRole === 'parent') {
      const allowed = new Set((req.mobileUser.children || []).map(c => String(c.id)));
      list = list.filter(s => allowed.has(String(s.id)));
    } else if (uRole === 'teacher') {
      const tAssign = await getTeacherAssignedClasses(sid, { name: req.mobileUser.fullName });
      if (tAssign.isRestricted) {
        list = list.filter(s => tAssign.assignedClasses.some(c => c.toLowerCase() === String(s.class || '').toLowerCase()));
      }
    }
    const students = list.map((s, i) => ({
      id: String(s.id),
      name: s.name,
      rollNo: s.rollNo,
      class: s.class,
      className: s.class,
      gender: s.gender,
      phone: s.phone,
      feeAmount: s.feeAmount,
      ...colour(i)
    }));
    return res.json({ success: true, schoolID: sid, count: students.length, students });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/staff', async (req, res) => {
  try {
    const uRole = String(req.mobileUser.userRole || '').toLowerCase();
    if (!['admin', 'superadmin', 'systemstaff'].includes(uRole)) {
      return res.status(403).json({ error: '403 Forbidden: Access denied' });
    }
    const sid = getScopedSchoolID(req);
    const staff = (await getSchoolStaff(sid)).map(t => ({
      id: String(t.id),
      teacherID: t.teacherID,
      name: t.name,
      role: t.role,
      phone: t.phone,
      email: t.email,
      subject: t.specialization
    }));
    return res.json({ success: true, schoolID: sid, count: staff.length, staff });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/attendance', async (req, res) => {
  try {
    const sid = getScopedSchoolID(req);
    const date = req.query.date || today();
    const uRole = String(req.mobileUser.userRole || '').toLowerCase();
    const attKV = await getSchoolKVArray(sid, 'attendance');
    let blocks = attKV.filter(b => b.date === date);
    if (uRole === 'student') {
      const selfId = String(req.mobileUser.studentInfo?.id || '');
      blocks = blocks.map(b => ({
        ...b,
        records: (b.records || []).filter(r => String(r.studentId || r.studentID) === selfId)
      })).filter(b => b.records.length > 0);
    } else if (uRole === 'parent') {
      const allowed = new Set((req.mobileUser.children || []).map(c => String(c.id)));
      blocks = blocks.map(b => ({
        ...b,
        records: (b.records || []).filter(r => allowed.has(String(r.studentId || r.studentID)))
      })).filter(b => b.records.length > 0);
    } else if (uRole === 'teacher') {
      const tAssign = await getTeacherAssignedClasses(sid, { name: req.mobileUser.fullName });
      if (tAssign.isRestricted) {
        blocks = blocks.filter(b => !b.className || tAssign.assignedClasses.some(c => c.toLowerCase() === String(b.className).toLowerCase()));
      }
    }
    return res.json({ success: true, schoolID: sid, date, attendance: blocks });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/academic-calendar', async (req, res) => {
  try {
    const sid = getScopedSchoolID(req);
    const academicCalendar = await getSchoolAcademicCalendar(sid);
    return res.json({ success: true, schoolID: sid, ...academicCalendar });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;

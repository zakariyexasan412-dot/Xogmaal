const DEFAULT_12_CLASSES = [
    { id: 1, name: 'Fasalka 1aad', sections: ['A', 'B'], level: 'Primary', isArchived: false },
    { id: 2, name: 'Fasalka 2aad', sections: ['A', 'B'], level: 'Primary', isArchived: false },
    { id: 3, name: 'Fasalka 3aad', sections: ['A', 'B'], level: 'Primary', isArchived: false },
    { id: 4, name: 'Fasalka 4aad', sections: ['A', 'B'], level: 'Primary', isArchived: false },
    { id: 5, name: 'Fasalka 5aad', sections: ['A', 'B'], level: 'Primary', isArchived: false },
    { id: 6, name: 'Fasalka 6aad', sections: ['A', 'B'], level: 'Primary', isArchived: false },
    { id: 7, name: 'Fasalka 7aad', sections: ['A', 'B'], level: 'Primary', isArchived: false },
    { id: 8, name: 'Fasalka 8aad', sections: ['A', 'B'], level: 'Primary', isArchived: false },
    { id: 9, name: 'Form 1', sections: ['A', 'B'], level: 'Secondary', isArchived: false },
    { id: 10, name: 'Form 2', sections: ['A', 'B'], level: 'Secondary', isArchived: false },
    { id: 11, name: 'Form 3', sections: ['A', 'B'], level: 'Secondary', isArchived: false },
    { id: 12, name: 'Form 4', sections: ['A', 'B'], level: 'Secondary', isArchived: false }
];

export const Store = {
    state: {
        user: JSON.parse(localStorage.getItem('al_awal_user')) || null,
        students: [],
        staff: JSON.parse(localStorage.getItem('al_awal_staff')) || [
            { id: 1, name: 'Ahmed Ali', role: 'Teacher', contact: '0615551111', salary: 500, status: 'Active' },
            { id: 2, name: 'Hawa Jama', role: 'Accountant', contact: '0615552222', salary: 600, status: 'Active' }
        ],
        enquiries: JSON.parse(localStorage.getItem('al_awal_enquiries')) || [],
        staffAttendance: JSON.parse(localStorage.getItem('al_awal_staffAttendance')) || [],
        timetable: JSON.parse(localStorage.getItem('al_awal_timetable')) || [],
        fees: JSON.parse(localStorage.getItem('al_awal_fees')) || [],
        attendance: JSON.parse(localStorage.getItem('al_awal_attendance')) || [],
        electionConfig: JSON.parse(localStorage.getItem('al_awal_electionConfig')) || { startTime: null, endTime: null },
        vehicles: JSON.parse(localStorage.getItem('al_awal_vehicles')) || [
            { id: 1, plate: 'SL-1234', driver: 'Ali Samatar', status: 'Active' },
            { id: 2, plate: 'SL-5678', driver: 'Hassan Abdi', status: 'Maintenance' }
        ],
        routes: JSON.parse(localStorage.getItem('al_awal_routes')) || [
            { id: 1, name: 'Waaberi - Hodan', fee: 20 },
            { id: 2, name: 'Karaan - Boondheere', fee: 15 }
        ],
        books: JSON.parse(localStorage.getItem('al_awal_books')) || [
            { id: 1, title: 'Somali Language 1', author: 'Ministry of Edu', category: 'Academic', total: 50, available: 45 },
            { id: 2, title: 'English Grammar', author: 'Raymond Murphy', category: 'Language', total: 30, available: 12 }
        ],
        borrowedBooks: JSON.parse(localStorage.getItem('al_awal_borrowedBooks')) || [],
        classes: JSON.parse(localStorage.getItem('al_awal_classes')) || [...DEFAULT_12_CLASSES],
        subjects: JSON.parse(localStorage.getItem('al_awal_subjects')) || [
            { id: 1, name: 'Xisaab', teacher: 'Ahmed Ali' },
            { id: 2, name: 'Soomaali', teacher: 'Jama Warsame' },
            { id: 3, name: 'English', teacher: 'Maryan Nuur' },
            { id: 4, name: 'Saynis (Science)', teacher: 'Farah Gedi' },
            { id: 5, name: 'Tarbiya', teacher: 'Sheikh Hassan' }
        ],
        examResults: JSON.parse(localStorage.getItem('al_awal_examResults')) || [],
        diaries: JSON.parse(localStorage.getItem('al_awal_diaries')) || [],
        systemSchools: JSON.parse(localStorage.getItem('zaakir_schools')) || [
            { id: 'school_1', code: 'SCH-001', name: 'Al-Awal Primary & Secondary School', admin: 'admin', contact: '+252615000000', email: 'info@alawal.edu.so', logoUrl: 'assets/logo.png' },
            { id: 'school_2', code: 'SCH-002', name: 'Banadir International Academy', admin: 'admin_banadir', contact: '+252615551122', email: 'info@banadiracademy.edu.so', logoUrl: 'assets/logo.png' },
            { id: 'school_3', code: 'SCH-003', name: 'Zamzam Primary & Secondary School', admin: 'admin_zamzam', contact: '+252615553344', email: 'contact@zamzam.edu.so', logoUrl: 'assets/logo.png' },
            { id: 'school_4', code: 'SCH-004', name: 'Hargeisa Science & Technology School', admin: 'admin_hargeisa', contact: '+252634445566', email: 'admin@hargeisascience.edu.so', logoUrl: 'assets/logo.png' }
        ],
        activeSchoolId: 'school_1',
        systemSettings: JSON.parse(localStorage.getItem('sys_settings')) || {
            regFee: 100,
            monthlyPlan: 50,
            yearlyPlan: 500,
            paymentNumber: '061XXXXXXX',
            systemName: 'Xogmaal Management System',
            superadminUser: 'super',
            superadminPass: 'admin'
        },
        competitionSettings: JSON.parse(localStorage.getItem('al_awal_competitionSettings')) || {
            overallTitle: 'CHAMPION OVERALL'
        },
        competitions: JSON.parse(localStorage.getItem('al_awal_competitions')) || [],
        competitionAnnouncements: JSON.parse(localStorage.getItem('al_awal_competitionAnnouncements')) || [],
        positions: JSON.parse(localStorage.getItem('al_awal_positions')) || [],
        candidates: JSON.parse(localStorage.getItem('al_awal_candidates')) || [],
        timetableConfigs: JSON.parse(localStorage.getItem('al_awal_timetableConfigs')) || {},
        parents: JSON.parse(localStorage.getItem('al_awal_parents')) || [],
        academicYears: JSON.parse(localStorage.getItem('al_awal_academicYears')) || [
            { id: 'AY-2025-2026', name: '2025/2026', startDate: '2025-09-01', endDate: '2026-06-30', status: 'Completed', isCurrent: false, vacationMonths: ['December', 'April'], notes: 'Sanad Dugsiyeedkii Hore (2025/2026)' },
            { id: 'AY-2026-2027', name: '2026/2027', startDate: '2026-09-01', endDate: '2027-06-30', status: 'Active', isCurrent: true, vacationMonths: ['December', 'April'], notes: 'Sanad Dugsiyeedka 2026/2027' }
        ],
        academicVacations: JSON.parse(localStorage.getItem('al_awal_academicVacations')) || [
            { id: 'VAC-DEC-2026', academic_year_id: 'AY-2026-2027', name: 'December Holiday', month: 'December', startDate: '2026-12-15', endDate: '2027-01-05', reason: 'Mid-Year Holiday', status: 'Active' },
            { id: 'VAC-APR-2027', academic_year_id: 'AY-2026-2027', name: 'April Holiday', month: 'April', startDate: '2027-04-10', endDate: '2027-04-20', reason: 'Term Break', status: 'Active' }
        ],
        studentPromotions: JSON.parse(localStorage.getItem('al_awal_studentPromotions')) || [],
        currentAcademicYear: JSON.parse(localStorage.getItem('al_awal_currentAcademicYear')) || { id: 'AY-2026-2027', name: '2026/2027', startDate: '2026-09-01', endDate: '2027-06-30', status: 'Active', isCurrent: true, vacationMonths: ['December', 'April'], notes: 'Sanad Dugsiyeedka 2026/2027' }
    },

    get systemSchools() { return this.state.systemSchools; },
    get activeSchoolId() { return this.state.activeSchoolId; },
    set activeSchoolId(id) { this.state.activeSchoolId = id; },
    get students() { return this.state.students; },
    get staff() { return this.state.staff; },
    get classes() {
        if (!this.state.classes || !Array.isArray(this.state.classes) || this.state.classes.length === 0) {
            this.state.classes = JSON.parse(JSON.stringify(DEFAULT_12_CLASSES));
            this.save('classes', this.state.classes);
        } else {
            this.normalizeAndDeduplicateClasses();
        }
        return this.state.classes;
    },

    normalizeClassName(name) {
        if (!name || typeof name !== 'string') return name;
        const trimmed = name.trim();
        const map = {
            'form one': 'Form 1', 'formone': 'Form 1',
            'form two': 'Form 2', 'formtwo': 'Form 2',
            'form three': 'Form 3', 'formthree': 'Form 3',
            'form four': 'Form 4', 'formfour': 'Form 4',
            'fasalka 4-aad': 'Fasalka 4aad',
            'fasalka 1-aad': 'Fasalka 1aad',
            'fasalka 2-aad': 'Fasalka 2aad',
            'fasalka 3-aad': 'Fasalka 3aad',
            'fasalka 5-aad': 'Fasalka 5aad',
            'fasalka 6-aad': 'Fasalka 6aad',
            'fasalka 7-aad': 'Fasalka 7aad',
            'fasalka 8-aad': 'Fasalka 8aad'
        };
        const lower = trimmed.toLowerCase();
        return map[lower] || trimmed;
    },

    normalizeAndDeduplicateClasses() {
        if (!Array.isArray(this.state.classes)) {
            this.state.classes = JSON.parse(JSON.stringify(DEFAULT_12_CLASSES));
            return;
        }

        const seenNames = new Set();
        const cleaned = [];

        this.state.classes.forEach(c => {
            if (!c || !c.name) return;
            const normName = this.normalizeClassName(c.name);
            const lowerKey = normName.toLowerCase();
            if (!seenNames.has(lowerKey)) {
                seenNames.add(lowerKey);
                cleaned.push({ ...c, name: normName });
            }
        });

        DEFAULT_12_CLASSES.forEach(def => {
            const lowerKey = def.name.toLowerCase();
            if (!seenNames.has(lowerKey)) {
                seenNames.add(lowerKey);
                cleaned.push({ ...def });
            }
        });

        const coreOrder = DEFAULT_12_CLASSES.map(d => d.name.toLowerCase());
        cleaned.sort((a, b) => {
            const idxA = coreOrder.indexOf(a.name.toLowerCase());
            const idxB = coreOrder.indexOf(b.name.toLowerCase());
            if (idxA !== -1 && idxB !== -1) return idxA - idxB;
            if (idxA !== -1) return -1;
            if (idxB !== -1) return 1;
            return a.name.localeCompare(b.name);
        });

        const isDifferent = JSON.stringify(cleaned) !== JSON.stringify(this.state.classes);
        this.state.classes = cleaned;
        if (isDifferent) {
            this.save('classes', this.state.classes);
        }
    },

    isCoreClass(cName) {
        if (!cName) return false;
        const norm = this.normalizeClassName(cName).toLowerCase();
        const coreNames = [
            'fasalka 1aad', 'fasalka 2aad', 'fasalka 3aad', 'fasalka 4aad',
            'fasalka 5aad', 'fasalka 6aad', 'fasalka 7aad', 'fasalka 8aad',
            'form 1', 'form 2', 'form 3', 'form 4'
        ];
        return coreNames.includes(norm);
    },

    archiveClass(className) {
        if (!this.state.classes) return;
        this.state.classes = this.state.classes.map(c => {
            if (c.name === className) return { ...c, isArchived: true, archivedAt: new Date().toISOString() };
            return c;
        });
        this.save('classes', this.state.classes);
    },

    restoreClass(className) {
        if (!this.state.classes) return;
        this.state.classes = this.state.classes.map(c => {
            if (c.name === className) return { ...c, isArchived: false, restoredAt: new Date().toISOString() };
            return c;
        });
        this.save('classes', this.state.classes);
    },

    forceDeleteClass(className) {
        if (this.isCoreClass(className)) {
            return { blocked: true, message: '12-ka fasal ee aasaasiga ah ma la tirtiri karo!' };
        }
        this.state.classes = (this.state.classes || []).filter(c => c.name !== className);
        this.save('classes', this.state.classes);

        if (this.state.students) {
            this.state.students = this.state.students.filter(s => s.class !== className);
            this.save('students', this.state.students);
        }
        if (this.state.subjects) {
            this.state.subjects = this.state.subjects.filter(s => s.class !== className);
            this.save('subjects', this.state.subjects);
        }
        if (this.state.examResults) {
            this.state.examResults = this.state.examResults.filter(r => r.class !== className);
            this.save('examResults', this.state.examResults);
        }
        if (this.state.attendance) {
            this.state.attendance = this.state.attendance.filter(a => a.class !== className);
            this.save('attendance', this.state.attendance);
        }

        const token = sessionStorage.getItem('sys_session_token') || localStorage.getItem('sys_session_token') || 'session_super_local';
        const apiBase = (window.App && window.App.apiBase) || this.apiBase || 'http://localhost:3000';
        fetch(`${apiBase}/api/classes/${encodeURIComponent(className)}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
        }).catch(() => {});

        return { success: true };
    },

    checkTimetableConflict(proposed, excludeEntryId = null) {
        const timetable = this.state.timetable || [];
        const { className, section, subject, teacher, day, time } = proposed;
        const targetSection = section || 'A';

        for (const entry of timetable) {
            if (excludeEntryId && (entry.id == excludeEntryId || entry._id == excludeEntryId)) continue;
            if (proposed.id && (entry.id == proposed.id || entry._id == proposed.id)) continue;

            if (entry.day !== day || entry.time !== time) continue;

            const entrySection = entry.section || entry.sectionName || 'A';

            // Rule: Teacher Conflict - A teacher cannot teach 2 classes or sections at the exact same day & time
            if (teacher && entry.teacher && teacher.trim().toLowerCase() === entry.teacher.trim().toLowerCase()) {
                if (entry.className !== className || entrySection !== targetSection) {
                    return {
                        conflictType: 'TEACHER_BUSY',
                        message: `⛔ ISKU-DHAC MACALLIN (TEACHER CONFLICT):\n\nMacallinka (${teacher}) saacaddan (${time}) iyo maalintan (${day}) horey wuxuu xiisad ugu leeyahay:\n👉 Fasal: ${entry.className} (Section ${entrySection})\n👉 Maaddo: ${entry.subject}\n\nMacallin kasta hal fasal oo kaliya ayuu saacad kasta wax ka dhigi karaa. Fadlan macallin kale u doora xiisaddan ama fasalkaas hore ka beddel!`,
                        existing: entry
                    };
                }
            }
        }
        return null;
    },

    reassignTeacherSlot(teacher, day, time, excludeClassName, excludeSection) {
        if (!teacher || !day || !time) return false;
        const normTeacher = teacher.trim().toLowerCase();
        const normSection = excludeSection || 'A';

        let changed = false;
        const updated = (this.state.timetable || []).filter(e => {
            const isSameSlot = e.day === day && e.time === time;
            const isSameTeacher = e.teacher && e.teacher.trim().toLowerCase() === normTeacher;
            const isSameClassSec = e.className === excludeClassName && (e.section || 'A') === normSection;

            if (isSameSlot && isSameTeacher && !isSameClassSec) {
                changed = true;
                return false;
            }
            return true;
        });

        if (changed) {
            this.state.timetable = updated;
            this.saveTimetable(updated);
        }
        return changed;
    },

    getTeachersForSubject(subjectName, className = null, section = null) {
        if (!subjectName) return [];

        const sClean = (subjectName || '').replace(/\s*\([^)]*\)\s*/g, '').trim().toLowerCase();
        const allTeachers = this.getTeachers ? this.getTeachers() : (this.state.staff || []).filter(s => String(s.role || '').toLowerCase().includes('teacher'));

        const matching = allTeachers.filter(staff => {
            const tName = (staff.name || '').trim().toLowerCase();

            // 1. Check Store.state.subjects
            const isSubTeacher = (this.state.subjects || []).some(sub => {
                const subClean = (sub.name || '').replace(/\s*\([^)]*\)\s*/g, '').trim().toLowerCase();
                const teacherMatch = (sub.teacher || '').trim().toLowerCase() === tName;
                if (!teacherMatch) return false;
                if (subClean !== sClean && !subClean.includes(sClean) && !sClean.includes(subClean)) return false;
                if (className && sub.className && sub.className !== className) return false;
                return true;
            });
            if (isSubTeacher) return true;

            // 2. Check staff.teacherAssignments
            if (staff.teacherAssignments && Array.isArray(staff.teacherAssignments)) {
                const hasAsgn = staff.teacherAssignments.some(a => {
                    const asgnClean = (a.subjectName || '').replace(/\s*\([^)]*\)\s*/g, '').trim().toLowerCase();
                    if (asgnClean !== sClean && !asgnClean.includes(sClean) && !sClean.includes(asgnClean)) return false;
                    if (className && a.className && a.className !== className) return false;
                    if (section && a.sections && a.sections.length > 0 && !a.sections.includes('ALL') && a.mode !== 'all') {
                        if (!a.sections.includes(section)) return false;
                    }
                    return true;
                });
                if (hasAsgn) return true;
            }

            // 3. Check staff.subject or staff.subjects
            if (staff.subject) {
                const staffSubClean = String(staff.subject).replace(/\s*\([^)]*\)\s*/g, '').trim().toLowerCase();
                if (staffSubClean === sClean || staffSubClean.includes(sClean) || sClean.includes(staffSubClean)) return true;
            }
            if (staff.subjects && Array.isArray(staff.subjects)) {
                if (staff.subjects.some(sn => {
                    const snClean = String(sn).replace(/\s*\([^)]*\)\s*/g, '').trim().toLowerCase();
                    return snClean === sClean || snClean.includes(sClean) || sClean.includes(snClean);
                })) return true;
            }

            return false;
        });

        return matching;
    },

    isTeacherEligibleForSubject(teacherName, subjectName, className = null, section = null) {
        if (!teacherName || !subjectName) return true;
        const eligible = this.getTeachersForSubject(subjectName, className, section);
        const tName = teacherName.trim().toLowerCase();
        return eligible.some(t => (t.name || '').trim().toLowerCase() === tName);
    },
    get subjects() { return this.state.subjects; },
    get examResults() { return this.state.examResults; },
    get fees() { return this.state.fees; },
    get attendance() { return this.state.attendance; },
    get parents() { return this.state.parents || []; },

    serverAvailable: false,
    apiBase: (function() {
        try {
            const remote = localStorage.getItem('xogmaal_remote_server');
            if (remote) return remote;
            return (window.location.protocol === 'file:') ? 'http://localhost:3000' : window.location.origin;
        } catch(e) {
            return (window.location.protocol === 'file:') ? 'http://localhost:3000' : window.location.origin;
        }
    })(),

    deduplicateTimetableArray(arr) {
        if (!Array.isArray(arr)) return [];
        const seenClassSlot = new Set();
        const seenTeacherSlot = new Set();
        const result = [];

        for (const t of arr) {
            if (!t) continue;
            const day = (t.day || 'Sabti').trim().toLowerCase();
            const rawTime = (t.time || '').replace(/\s+/g, '');
            const cls = (t.className || '').trim().toLowerCase();
            const subj = (t.subject || '').trim().toLowerCase();
            const sec = (t.section || 'A').trim().toLowerCase();
            const teacher = (t.teacher || '').trim().toLowerCase();

            if (!rawTime || !cls) continue;

            // 1. A class section cannot have more than ONE period at the exact same day & time
            const classSlotKey = `${day}_${rawTime}_${cls}_${sec}`;
            // 2. Exact duplicate check
            const exactKey = `${day}_${rawTime}_${cls}_${sec}_${subj}`;
            // 3. Teacher slot check: a teacher cannot teach 2 classes at the exact same day & time
            const teacherSlotKey = teacher ? `${day}_${rawTime}_${teacher}` : null;

            if (seenClassSlot.has(classSlotKey) || seenClassSlot.has(exactKey)) {
                continue;
            }

            if (teacherSlotKey && seenTeacherSlot.has(teacherSlotKey)) {
                continue;
            }

            seenClassSlot.add(classSlotKey);
            seenClassSlot.add(exactKey);
            if (teacherSlotKey) seenTeacherSlot.add(teacherSlotKey);

            result.push(t);
        }
        return result;
    },

    deduplicateTimetable() {
        if (!Array.isArray(this.state.timetable)) return;
        const originalCount = this.state.timetable.length;
        const cleaned = this.deduplicateTimetableArray(this.state.timetable);
        this.state.timetable = cleaned;
        if (cleaned.length !== originalCount) {
            console.log(`[Store] Deduplicated timetable from ${originalCount} to ${cleaned.length}`);
            this.save('timetable', cleaned);
        }
    },

    save(key, data) {
        let finalData = data;
        if (key === 'timetable' && Array.isArray(data)) {
            finalData = this.deduplicateTimetableArray(data);
            this.state.timetable = finalData;
        }
        const jsonData = typeof finalData === 'string' ? finalData : JSON.stringify(finalData);
        let storageKey = key;

        if (key === 'systemSchools' || key === 'zaakir_schools') {
            this.state.systemSchools = data;
            localStorage.setItem('zaakir_schools', jsonData);
            localStorage.setItem('al_awal_systemSchools', jsonData);
            storageKey = 'zaakir_schools';
        } else if (key === 'sys_settings' || key === 'systemSettings') {
            this.state.systemSettings = typeof data === 'string' ? JSON.parse(data) : data;
            localStorage.setItem('sys_settings', jsonData);
            storageKey = 'sys_settings';
        } else {
            const prefix = (this.isGlobalKey(key) || !this.activeSchoolId) ? 'al_awal_' : `al_awal_${this.activeSchoolId}_`;
            storageKey = `${prefix}${key}`;
            localStorage.setItem(storageKey, jsonData);
            if (key === 'students') {
                localStorage.setItem('al_awal_students', jsonData);
                localStorage.setItem('students', jsonData);
                if (this.activeSchoolId) {
                    localStorage.setItem(`${this.activeSchoolId}_students`, jsonData);
                    localStorage.setItem(`al_awal_${this.activeSchoolId}_students`, jsonData);
                }
            }
            if (key === 'staff') {
                localStorage.setItem('al_awal_staff', jsonData);
                localStorage.setItem('staff', jsonData);
                if (this.activeSchoolId) {
                    localStorage.setItem(`${this.activeSchoolId}_staff`, jsonData);
                    localStorage.setItem(`al_awal_${this.activeSchoolId}_staff`, jsonData);
                }
            }
        }

        // Sync to server database
        const token = sessionStorage.getItem('sys_session_token') || localStorage.getItem('sys_session_token');
        const apiBase = (window.App && window.App.apiBase) || this.apiBase || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        const headers = { 'Content-Type': 'application/json' };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }
        if (key === 'systemSchools' || key === 'zaakir_schools') {
            fetch(`${apiBase}/api/save`, {
                method: 'POST',
                headers,
                body: JSON.stringify({ key: 'zaakir_schools', data: jsonData })
            }).catch(err => { });
            fetch(`${apiBase}/api/save`, {
                method: 'POST',
                headers,
                body: JSON.stringify({ key: 'al_awal_systemSchools', data: jsonData })
            }).catch(err => { });
        } else {
            fetch(`${apiBase}/api/save`, {
                method: 'POST',
                headers,
                body: JSON.stringify({ key: storageKey, data: jsonData })
            }).catch(err => { });
            if (key === 'students') {
                fetch(`${apiBase}/api/save`, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ key: 'al_awal_students', data: jsonData })
                }).catch(err => { });
            }
        }
    },

    isGlobalKey(key) {
        return ['user', 'systemSchools', 'systemSettings', 'zaakir_schools', 'sys_settings'].includes(key);
    },

    initSchool(schoolId) {
        this.activeSchoolId = schoolId;
        const keys = ['students', 'staff', 'enquiries', 'staffAttendance', 'timetable', 'fees', 'attendance', 'classes', 'subjects', 'examResults', 'vehicles', 'routes', 'books', 'borrowedBooks', 'electionConfig', 'diaries', 'examConfigs', 'competitionSettings', 'competitions', 'competitionAnnouncements', 'positions', 'candidates', 'votes', 'timetableConfigs'];

        keys.forEach(key => {
            // Try school-specific key first
            const schoolSpecificData = JSON.parse(localStorage.getItem(`al_awal_${schoolId}_${key}`));
            if (schoolSpecificData !== null) {
                this.state[key] = schoolSpecificData;
                return;
            }
            // Then try global legacy key (al_awal_{key})
            const globalData = JSON.parse(localStorage.getItem(`al_awal_${key}`));
            if (globalData !== null) {
                this.state[key] = globalData;
                return;
            }
            // Last resort: hardcoded defaults
            this.state[key] = this.getDefaultState(key);
        });
        this.normalizeAllStudentIds();
        this.deduplicateTimetable();
    },

    generateNextStudentId(schoolId = null) {
        const schId = schoolId || this.activeSchoolId || (this.state.user ? this.state.user.school_id : null);
        const students = (this.state.students || []).filter(s => {
            if (!schId) return true;
            return String(s.schoolId || s.school_id || '') === String(schId);
        });
        
        let maxSeq = 0;
        students.forEach(s => {
            const sid = String(s.studentId || s.student_id || s.id || '');
            const m = sid.match(/(\d+)/g);
            if (m) {
                const lastNumStr = m[m.length - 1];
                const num = parseInt(lastNumStr, 10);
                if (num > 0 && num < 1000000) {
                    if (num > maxSeq) maxSeq = num;
                }
            }
        });
        
        const nextNum = maxSeq + 1;
        const padded = String(nextNum).padStart(4, '0');
        return `STU-${padded}`;
    },

    normalizeAllStudentIds() {
        if (!Array.isArray(this.state.students)) return;
        const schoolCounters = {};
        let modified = false;

        // First pass: find max clean sequence per school
        this.state.students.forEach(s => {
            const schKey = String(s.schoolId || s.school_id || 'default');
            if (!schoolCounters[schKey]) schoolCounters[schKey] = 0;
            const sid = String(s.id || s.student_id || s.studentId || '');
            if (!sid.includes('1786') && !sid.includes('1787') && sid.length < 12) {
                const m = sid.match(/(\d+)/);
                if (m) {
                    const num = parseInt(m[1], 10);
                    if (num > 0 && num < 1000000 && num > schoolCounters[schKey]) {
                        schoolCounters[schKey] = num;
                    }
                }
            }
        });

        // Second pass: fix long timestamp IDs (e.g. STU-1786968677299)
        this.state.students.forEach(s => {
            const schKey = String(s.schoolId || s.school_id || 'default');
            const sid = String(s.id || s.student_id || s.studentId || '');
            if (sid.includes('1786') || sid.includes('1787') || sid.length >= 12 || sid.startsWith('STU-17')) {
                schoolCounters[schKey] = (schoolCounters[schKey] || 0) + 1;
                const padded = String(schoolCounters[schKey]).padStart(4, '0');
                const cleanId = `STU-${padded}`;
                s.id = cleanId;
                s.student_id = cleanId;
                s.studentId = cleanId;
                modified = true;
            }
        });

        if (modified) {
            this.save('students', this.state.students);
        }
    },

    getDefaultState(key) {
        const defaults = {
            staff: [
                { id: 1, name: 'Ahmed Ali', role: 'Teacher', contact: '0615551111', salary: 500, status: 'Active' },
                { id: 2, name: 'Hawa Jama', role: 'Accountant', contact: '0615552222', salary: 600, status: 'Active' }
            ],
            vehicles: [
                { id: 1, plate: 'SL-1234', driver: 'Ali Samatar', status: 'Active' },
                { id: 2, plate: 'SL-5678', driver: 'Hassan Abdi', status: 'Maintenance' }
            ],
            routes: [
                { id: 1, name: 'Waaberi - Hodan', fee: 20 },
                { id: 2, name: 'Karaan - Boondheere', fee: 15 }
            ],
            books: [
                { id: 1, title: 'Somali Language 1', author: 'Ministry of Edu', category: 'Academic', total: 50, available: 45 },
                { id: 2, title: 'English Grammar', author: 'Raymond Murphy', category: 'Language', total: 30, available: 12 }
            ],
            classes: JSON.parse(JSON.stringify(DEFAULT_12_CLASSES)),
            students: [],
            subjects: [
                { id: 1, name: 'Mathematics', teacher: 'Ahmed Ali' },
                { id: 2, name: 'Somali', teacher: 'Jama Warsame' },
                { id: 3, name: 'English', teacher: 'Maryan Nuur' },
                { id: 4, name: 'Science', teacher: 'Farah Gedi' },
                { id: 5, name: 'Islamic Studies', teacher: 'Sheikh Hassan' }
            ],
            electionConfig: { startTime: null, endTime: null },
            competitionSettings: { overallTitle: 'CHAMPION OVERALL' },
            competitions: [],
            competitionAnnouncements: [],
            positions: [],
            candidates: [],
            votes: [],
            timetableConfigs: {}
        };
        return defaults[key] || [];
    },

    get deletedStudents() {
        if (!this.state.deletedStudents) {
            this.state.deletedStudents = JSON.parse(localStorage.getItem('al_awal_deleted_students')) || [];
        }
        return this.state.deletedStudents;
    },

    login(username, role) {
        const user = { username, role, id: Date.now() };
        this.save('user', user);
        return user;
    },

    logout() {
        this.state.user = null;
        localStorage.removeItem('al_awal_user');
    },

    async addStudent(student) {
        const token = sessionStorage.getItem('sys_session_token') || localStorage.getItem('sys_session_token');
        const apiBase = (window.App && window.App.apiBase) || localStorage.getItem('xogmaal_remote_server') || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);

        const assignCleanId = (st) => {
            const id = (st.id && !String(st.id).startsWith('STU-17') && String(st.id).length < 12) ? st.id : this.generateNextStudentId(st.schoolId || this.activeSchoolId);
            return { ...st, id, student_id: id, studentId: id };
        };

        try {
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;
            const res = await fetch(`${apiBase}/api/students`, {
                method: 'POST',
                headers,
                body: JSON.stringify(student)
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.student) {
                const newStudent = assignCleanId(data.student);
                const idx = (this.state.students || []).findIndex(s => String(s.id) === String(newStudent.id));
                if (idx >= 0) this.state.students[idx] = newStudent;
                else (this.state.students = this.state.students || []).unshift(newStudent);
                this.save('students', this.state.students);
                if (window.App && window.App.showToast) window.App.showToast(`✅ Ardayga (${newStudent.name || newStudent.full_name}) si guul leh ayaa loogu diiwaangeliyay!`, 'success');
                return newStudent;
            }
        } catch (err) {
            console.warn('API addStudent server sync failed, saving locally:', err.message);
        }

        // LocalStorage fallback (guaranteed to save)
        const newStudent = assignCleanId(student);
        const idx = (this.state.students || []).findIndex(s => String(s.id) === String(newStudent.id));
        if (idx >= 0) this.state.students[idx] = newStudent;
        else (this.state.students = this.state.students || []).unshift(newStudent);
        this.save('students', this.state.students);
        if (window.App && window.App.showToast) window.App.showToast(`🎉 Ardayga (${newStudent.name || newStudent.full_name}) si guul leh ayaa loo diiwaangeliyay!`, 'success');
        return newStudent;
    },

    async updateStudent(id, studentData) {
        const token = sessionStorage.getItem('sys_session_token') || localStorage.getItem('sys_session_token');
        const apiBase = (window.App && window.App.apiBase) || localStorage.getItem('xogmaal_remote_server') || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);

        try {
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;
            const res = await fetch(`${apiBase}/api/students/${encodeURIComponent(id)}`, {
                method: 'PUT',
                headers,
                body: JSON.stringify(studentData)
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.student) {
                const updated = data.student;
                const idx = (this.state.students || []).findIndex(s => String(s.id) === String(id) || String(s.studentId) === String(id));
                if (idx >= 0) this.state.students[idx] = { ...this.state.students[idx], ...updated };
                this.save('students', this.state.students);
                if (window.App && window.App.showToast) window.App.showToast(`✅ Xogta ardayga waa la cusboonaysiiyey!`, 'success');
                return updated;
            }
        } catch (err) {
            console.warn('API updateStudent server sync failed, updating locally:', err.message);
        }

        // LocalStorage fallback (guaranteed to update)
        const idx = (this.state.students || []).findIndex(s => String(s.id) === String(id) || String(s.studentId) === String(id));
        if (idx >= 0) {
            this.state.students[idx] = { ...this.state.students[idx], ...studentData };
        } else {
            (this.state.students = this.state.students || []).unshift({ ...studentData, id });
        }
        this.save('students', this.state.students);
        if (window.App && window.App.showToast) window.App.showToast(`✅ Xogta ardayga waa la cusboonaysiiyey!`, 'success');
        return { ...studentData, id };
    },

    async removeStudent(id, isPermanent = false) {
        if (!id && id !== 0) return false;
        const cleanT = String(id).trim().toLowerCase();

        // 1. Validation & Security: Check user role (Admin / SchoolAdmin / SuperAdmin)
        const currentUserRole = String((this.state.user && this.state.user.role) || localStorage.getItem('user_role') || '').toLowerCase();
        if (currentUserRole && currentUserRole !== 'superadmin' && currentUserRole !== 'admin' && currentUserRole !== 'schooladmin') {
            const errorMsg = 'Awood U La\'aan: Kaliya Maamulaha (Admin/SchoolAdmin) ayaa tirtiri kara ama saari kara ardayga.';
            if (window.App && window.App.showToast) {
                window.App.showToast(`❌ ${errorMsg}`, 'error');
            } else {
                alert(`❌ ${errorMsg}`);
            }
            return false;
        }

        const target = (this.state.students || []).find(s =>
            String(s.id || '').trim().toLowerCase() === cleanT ||
            String(s.studentId || s.student_id || '').trim().toLowerCase() === cleanT ||
            String(s.roll_no || '').trim().toLowerCase() === cleanT
        );
        const name = target ? (target.name || target.full_name || 'Arday') : id;
        const targetId = target ? (target.id || target.student_id || id) : id;

        const token = sessionStorage.getItem('sys_session_token') || localStorage.getItem('sys_session_token') || localStorage.getItem('zm_token');
        const remote = localStorage.getItem('xogmaal_remote_server');
        let apiBase = (window.App && window.App.apiBase) || remote || this.apiBase;
        if (!apiBase || apiBase === 'null' || (window.location.protocol !== 'file:' && ['5500', '5000', '8080', '5173', '3001'].includes(window.location.port))) {
            apiBase = 'http://localhost:3000';
        } else if (window.location.protocol === 'file:') {
            apiBase = 'http://localhost:3000';
        }

        const headers = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = `Bearer ${token}`;

        let apiSuccess = false;
        try {
            let res = await fetch(`${apiBase}/api/students/${encodeURIComponent(targetId)}?permanent=true`, {
                method: 'DELETE',
                headers
            }).catch(() => null);

            if (!res || !res.ok) {
                if (apiBase !== 'http://localhost:3000') {
                    res = await fetch(`http://localhost:3000/api/students/${encodeURIComponent(targetId)}?permanent=true`, {
                        method: 'DELETE',
                        headers
                    }).catch(() => null);
                }
            }

            if (!res || !res.ok) {
                res = await fetch(`${apiBase}/api/students/${encodeURIComponent(targetId)}/delete`, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ permanent: true })
                }).catch(() => null);
            }

            if (res && res.ok) {
                const data = await res.json().catch(() => null);
                if (data && data.success) {
                    apiSuccess = true;
                }
            }
        } catch (err) {
            console.warn('API delete student failed, deleting locally:', err);
        }

        // 3. Delete in local state (Preserves Fees, Attendance & Grades)
        this.cascadeDeleteStudent(targetId, name);

        if (apiSuccess && typeof this.fetchStudents === 'function') {
            await this.fetchStudents().catch(() => {});
        }

        const successMsg = `✅ Ardayga (${name}) si dhab ah ayaa looga tirtiray database-ka.`;

        if (window.App && window.App.showToast) {
            window.App.showToast(successMsg, 'success');
        } else {
            alert(successMsg);
        }
        return true;
    },

    async removeStudents(ids, isPermanent = false) {
        if (!ids || ids.length === 0) return false;

        const token = sessionStorage.getItem('sys_session_token') || localStorage.getItem('sys_session_token') || localStorage.getItem('zm_token');
        const apiBase = (window.App && window.App.apiBase) || localStorage.getItem('xogmaal_remote_server') || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);

        try {
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const permParam = isPermanent ? '?permanent=true' : '';
            let resp = await fetch(`${apiBase}/api/students/bulk-delete${permParam}`, {
                method: 'DELETE',
                headers,
                body: JSON.stringify({ ids, permanent: isPermanent })
            }).catch(() => null);

            if (!resp || !resp.ok) {
                resp = await fetch(`${apiBase}/api/students/bulk-delete`, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ ids, permanent: isPermanent })
                }).catch(() => null);
            }
        } catch (err) {
            console.warn('Bulk delete API error:', err);
        }

        // Local deletion
        ids.forEach(id => {
            const st = (this.state.students || []).find(s => String(s.id) === String(id) || String(s.studentId) === String(id));
            const name = st ? (st.name || st.full_name) : id;
            this.cascadeDeleteStudent(id, name);
        });

        if (window.App && window.App.showToast) {
            window.App.showToast(`✅ ${ids.length} arday si guul leh ayaa loo tirtiray.`, 'success');
        }
        return true;
    },

    async removeAllStudents() {
        const token = sessionStorage.getItem('sys_session_token') || localStorage.getItem('sys_session_token');
        const apiBase = (window.App && window.App.apiBase) || localStorage.getItem('xogmaal_remote_server') || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        
        let apiSuccess = false;
        let apiError = null;

        if (window.location.protocol.startsWith('http') || (window.App && window.App.serverAvailable)) {
            try {
                const headers = { 'Content-Type': 'application/json' };
                if (token) headers['Authorization'] = `Bearer ${token}`;

                const resp = await fetch(`${apiBase}/api/students/bulk-delete`, {
                    method: 'DELETE',
                    headers,
                    body: JSON.stringify({ deleteAll: true })
                });
                const resData = await resp.json().catch(() => ({}));
                if (!resp.ok || resData.error) {
                    throw new Error(resData.error || `Server status ${resp.status}`);
                }
                apiSuccess = true;
            } catch (err) {
                apiError = err.message;
                console.error('Backend Delete All API Error:', err);
            }
        } else {
            apiSuccess = true;
        }

        if (!apiSuccess && apiError) {
            if (window.App && window.App.showToast) {
                window.App.showToast(`❌ Tirtirista dhammaan ardayda waa awoodi weyday: ${apiError}`, 'danger');
            } else {
                alert(`Delete all error: ${apiError}`);
            }
            return false;
        }

        // ONLY ON API SUCCESS: delete all students locally
        const allStudents = [...(this.state.students || [])];
        allStudents.forEach(s => {
            this.cascadeDeleteStudent(s.id, s.name);
        });

        if (window.App && window.App.showToast) {
            window.App.showToast(`🗑️ Dhammaan ardayda waa la tirtiray!`, 'success');
        }
        if (window.App && window.App.render) {
            window.App.render();
        }

        return true;
    },

    undoLastStudentDelete() {
        const deleted = this.deletedStudents;
        if (!deleted || deleted.length === 0) {
            if (window.App && window.App.showToast) window.App.showToast("⚠️ Ma jiro arday dhawaan la tirtiray oo la soo celin karo.", "warning");
            return;
        }
        const restoredStudent = deleted.shift();
        this.state.deletedStudents = deleted;
        localStorage.setItem('al_awal_deleted_students', JSON.stringify(deleted));

        if (!this.state.students.some(s => s.id == restoredStudent.id)) {
            this.state.students.unshift(restoredStudent);
            this.save('students', this.state.students);
        }
        if (window.App && window.App.showToast) window.App.showToast(`✅ Ardayga ${restoredStudent.name} iyo xogtiisii waa la soo celiyay!`, "success");
        if (window.App && window.App.render) window.App.render();
    },

    restoreDefaultStudents() {
        const defaults = this.getDefaultState('students');
        const currentIds = new Set((this.state.students || []).map(s => String(s.id)));
        let addedCount = 0;
        defaults.forEach(d => {
            if (!currentIds.has(String(d.id))) {
                this.state.students.push(d);
                addedCount++;
            }
        });
        this.save('students', this.state.students);
        if (window.App && window.App.showToast) {
            window.App.showToast(`✅ ${addedCount > 0 ? addedCount + ' Arday oo xogtoodii hore ah waa la soo celiyay!' : 'Dhammaan xogta ardayda waa sidaydii hore!'}`, "success");
        }
        if (window.App && window.App.render) window.App.render();
    },

    removeAllDemoStudents() {
        if (!confirm("⚠️ Ma hubtaa inaad tirtirto DHAMMAAN ardayda sample-ka ah?")) return;
        const demoNames = [
            "Abdi Ali Ahmed", "Farhiya Mohamed Hassan", "Cumar Nuur Cisman", "Amina Abdirahman Ali",
            "Xasan Yuusuf Maxamed", "Sumaya Jama Ibrahim", "Hamza Khalid Said", "Sahra Abdi Hussein",
            "Mustaf Muse Farah", "Zamzam Abdullahi Sheikh", "Khadar Ismail Adan", "Leyla Ahmed Warsame",
            "Khadija Salad Barre", "Mahad Abdillahi Omer", "Nafisa Rashid Dahir", "Yasin Farah Geedi",
            "Hodman Ali Garaad", "Mubarak Hassan Nur", "Ifrah Abdikadir Mire", "Zakariye Osman Jibril"
        ];
        const demoStudents = (this.state.students || []).filter(s => 
            demoNames.includes(s.name) || (s.id >= 1001 && s.id <= 1025)
        );
        demoStudents.forEach(s => {
            this.cascadeDeleteStudent(s.id, s.name);
        });
        if (window.App && window.App.showToast) window.App.showToast("🧹 Dhammaan ardaydii sample-ka ahayd waa la tirtiray!");
        if (window.App && window.App.render) window.App.render();
    },

    cascadeDeleteStudent(id, name = '') {
        const cleanT = String(id).trim().toLowerCase();

        // Find, soft-delete, and backup the target student
        const target = (this.state.students || []).find(s =>
            String(s.id || '').trim().toLowerCase() === cleanT ||
            String(s.studentId || s.student_id || '').trim().toLowerCase() === cleanT ||
            String(s.roll_no || '').trim().toLowerCase() === cleanT ||
            (name && (s.name || '').trim() === name.trim())
        );

        if (target) {
            target.status = 'Deleted';
            target.is_deleted = 1;
            target.updated_at = new Date().toISOString();

            const currentDeleted = this.state.deletedStudents || [];
            this.state.deletedStudents = [target, ...currentDeleted.filter(d => String(d.id) != String(target.id))];
            try { localStorage.setItem('al_awal_deleted_students', JSON.stringify(this.state.deletedStudents)); } catch(e) {}
        }

        // 1. Remove student from active list in state (Soft Delete - status set to Deleted)
        this.state.students = (this.state.students || []).filter(s => {
            const sid = String(s.id || '').trim().toLowerCase();
            const stid = String(s.studentId || s.student_id || '').trim().toLowerCase();
            const sroll = String(s.roll_no || '').trim().toLowerCase();
            const targetSid = target ? String(target.id || '').trim().toLowerCase() : null;
            const targetStid = target ? String(target.studentId || target.student_id || '').trim().toLowerCase() : null;
            if (sid === cleanT || stid === cleanT || sroll === cleanT) return false;
            if (targetSid && (sid === targetSid || stid === targetSid)) return false;
            if (targetStid && (sid === targetStid || stid === targetStid)) return false;
            return true;
        });

        // Save active students list to localStorage
        const jsonData = JSON.stringify(this.state.students);
        try {
            localStorage.setItem('al_awal_students', jsonData);
            localStorage.setItem('students', jsonData);
            if (this.activeSchoolId) {
                localStorage.setItem(`al_awal_${this.activeSchoolId}_students`, jsonData);
                localStorage.setItem(`${this.activeSchoolId}_students`, jsonData);
            }
        } catch(e) {}
        this.save('students', this.state.students);

        // DATA INTEGRITY:
        // Note: Linked Fee Records, Scholarships, Attendance, and Exam Results ARE PRESERVED!
        // Financial records, attendance history, and exam grades are NOT deleted so that audit trails
        // and school reports remain intact.
    },

    addFee(fee) {
        const fees = [...this.state.fees, { ...fee, id: Date.now() }];
        this.save('fees', fees);
    },

    removeFee(id) {
        if (!confirm('Ma hubtaa inaad tirtirto biilkan?')) return;
        const fees = this.state.fees.filter(f => f.id != id);
        this.save('fees', fees);
        if (window.App) window.App.switchView('fees');
    },

    checkAttendanceTeacherConflict(date, period, teacherName, currentClassName) {
        if (!date || !period || !teacherName) return null;
        const attendanceList = this.state.attendance || [];
        const normTeacher = String(teacherName).trim().toLowerCase();
        const normPeriod = String(period).trim().toLowerCase();
        const normClass = String(currentClassName || '').trim().toLowerCase();

        const conflict = attendanceList.find(a => {
            if (a.date !== date) return false;
            if (!a.period) return false;
            if (String(a.period).trim().toLowerCase() !== normPeriod) return false;
            if (normClass && String(a.className || '').trim().toLowerCase() === normClass) return false; // same class update allowed

            const recTeacher = String(a.teacherName || '').trim().toLowerCase();
            return recTeacher === normTeacher;
        });

        if (conflict) {
            return {
                hasConflict: true,
                conflictClass: conflict.className,
                period: conflict.period,
                teacherName: conflict.teacherName || teacherName,
                date: conflict.date
            };
        }
        return null;
    },

    saveAttendance(date, className, records, period = null, time = null, subject = null, teacherName = null, createdAt = null) {
        // records: [{studentId, status, reason, time}]
        const attendance = [...(this.state.attendance || [])];
        const now = new Date();
        const formattedTime = time || now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const recordCreatedAt = createdAt || now.toISOString();
        const currentTeacher = teacherName || (this.state.user ? (this.state.user.name || this.state.user.username) : 'Macallin');

        const index = attendance.findIndex(a =>
            a.date === date &&
            a.className === className &&
            (!period || a.period === period) &&
            (!subject || a.subject === subject)
        );

        if (index > -1) {
            attendance[index].records = records;
            if (period) attendance[index].period = period;
            if (formattedTime) attendance[index].time = formattedTime;
            if (subject) attendance[index].subject = subject;
            if (currentTeacher) attendance[index].teacherName = currentTeacher;
            attendance[index].updatedAt = recordCreatedAt;
        } else {
            attendance.push({
                id: Date.now() + Math.floor(Math.random() * 1000),
                date,
                className,
                records,
                period: period || 'Xiisadda 1aad',
                time: formattedTime,
                subject: subject || 'General',
                teacherName: currentTeacher,
                createdAt: recordCreatedAt
            });
        }
        this.save('attendance', attendance);
    },

    getTeacherAttendanceReport(filter = 'week', search = '', selectedClass = '', selectedTeacher = '', selectedPeriod = '') {
        const diaries = this.state.diaries || [];
        const attendance = this.state.attendance || [];
        const students = (this.state.students || []).filter(s => s.status !== 'Muted' && s.status !== 'muted' && s.status !== 'MUTED');
        const classes = this.state.classes || [];
        const now = new Date();
        const todayStr = now.toISOString().split('T')[0];

        let minDate = null;
        if (filter === 'today') {
            minDate = todayStr;
        } else if (filter === 'week') {
            const d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            minDate = d.toISOString().split('T')[0];
        } else if (filter === 'month') {
            const d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
            minDate = d.toISOString().split('T')[0];
        }

        // Filter raw attendance entries
        let records = attendance.filter(a => {
            if (minDate) {
                if (filter === 'today') {
                    if (a.date !== minDate) return false;
                } else {
                    if (a.date < minDate) return false;
                }
            }
            if (selectedClass && a.className !== selectedClass) return false;
            if (selectedTeacher && a.teacherName !== selectedTeacher) return false;
            if (selectedPeriod && a.period !== selectedPeriod) return false;
            if (search) {
                const q = search.toLowerCase();
                const matchClass = (a.className || '').toLowerCase().includes(q);
                const matchTeacher = (a.teacherName || '').toLowerCase().includes(q);
                const matchSubject = (a.subject || '').toLowerCase().includes(q);
                const matchPeriod = (a.period || '').toLowerCase().includes(q);
                if (!matchClass && !matchTeacher && !matchSubject && !matchPeriod) return false;
            }
            return true;
        });

        // Group into sessions
        const sessions = [];
        let totalSessionsCount = 0;
        let totalAbsencesCount = 0;
        let totalPresentCount = 0;
        const teachersSet = new Set();

        records.forEach(att => {
            const matchingDiary = diaries.find(d => 
                d.date === att.date && 
                d.className === att.className && 
                d.period === att.period
            );

            const recs = att.records || [];
            const absentRecs = recs.filter(r => r.status === 'A');
            const presentRecs = recs.filter(r => r.status === 'P' || r.status === 'L');

            const absentStudents = absentRecs.map(r => {
                const st = students.find(s => String(s.id) === String(r.studentId));
                return {
                    id: r.studentId,
                    name: st ? st.name : `Arday #${r.studentId}`,
                    reason: r.reason || 'Sabab la\'aan',
                    time: r.time || att.time || ''
                };
            });

            const teacherName = att.teacherName || (matchingDiary ? matchingDiary.teacherName : 'Macallin Hore');
            teachersSet.add(teacherName);

            const timeTaken = att.time || (matchingDiary ? matchingDiary.time : '08:00 AM');
            const subject = att.subject || (matchingDiary ? matchingDiary.subject : 'Maada Guud');
            const lessonTopic = matchingDiary ? matchingDiary.lessonTitle : (att.lessonTopic || '');

            const totalStds = recs.length > 0 ? recs.length : students.filter(s => s.class === att.className).length;

            sessions.push({
                id: att.id || `${att.date}_${att.className}_${att.period}_${Math.random()}`,
                date: att.date,
                className: att.className,
                period: att.period || 'Xiisadda 1aad',
                subject: subject,
                teacherName: teacherName,
                timeTaken: timeTaken,
                createdAt: att.createdAt || att.date,
                lessonTopic: lessonTopic,
                totalStudents: totalStds,
                absentCount: absentRecs.length,
                presentCount: presentRecs.length,
                absentStudents: absentStudents
            });

            totalSessionsCount++;
            totalAbsencesCount += absentRecs.length;
            totalPresentCount += presentRecs.length;
        });

        // Also check diaries without explicit attendance records
        diaries.forEach(d => {
            if (minDate) {
                if (filter === 'today') {
                    if (d.date !== minDate) return false;
                } else {
                    if (d.date < minDate) return false;
                }
            }
            if (selectedClass && d.className !== selectedClass) return false;
            if (selectedTeacher && d.teacherName !== selectedTeacher) return false;

            const exists = sessions.some(s => s.date === d.date && s.className === d.className && s.period === d.period);
            if (!exists) {
                const classStudents = students.filter(s => s.class === d.className && s.status !== 'Muted' && s.status !== 'muted' && s.status !== 'MUTED');
                teachersSet.add(d.teacherName || 'Macallin');
                sessions.push({
                    id: `diary_${d.id || Date.now()}_${Math.random()}`,
                    date: d.date,
                    className: d.className,
                    period: d.period || 'Xiisadda 1aad',
                    subject: d.subject || 'Maada Guud',
                    teacherName: d.teacherName || 'Macallin',
                    timeTaken: d.time || '08:00 AM',
                    createdAt: d.date,
                    lessonTopic: d.lessonTitle || '',
                    totalStudents: classStudents.length,
                    absentCount: 0,
                    presentCount: classStudents.length,
                    absentStudents: []
                });
                totalSessionsCount++;
                totalPresentCount += classStudents.length;
            }
        });

        // Group Level 1: By Class (Fasal Fasal)
        const groupedByClass = {};
        classes.forEach(c => {
            groupedByClass[c.name] = {
                className: c.name,
                totalSessions: 0,
                totalAbsent: 0,
                totalPresent: 0,
                periods: {} // Group Level 2: By Period (Xiisad Xiisad)
            };
        });

        sessions.forEach(sess => {
            if (!groupedByClass[sess.className]) {
                groupedByClass[sess.className] = {
                    className: sess.className,
                    totalSessions: 0,
                    totalAbsent: 0,
                    totalPresent: 0,
                    periods: {}
                };
            }
            const cls = groupedByClass[sess.className];
            cls.totalSessions++;
            cls.totalAbsent += sess.absentCount;
            cls.totalPresent += sess.presentCount;

            const periodKey = sess.period || 'Xiisadda 1aad';
            if (!cls.periods[periodKey]) {
                cls.periods[periodKey] = [];
            }
            cls.periods[periodKey].push(sess);
        });

        const grandTotal = totalPresentCount + totalAbsencesCount;
        const avgAttendanceRate = grandTotal > 0 ? ((totalPresentCount / grandTotal) * 100).toFixed(1) : '100.0';

        return {
            sessions,
            groupedByClass,
            totalSessionsCount,
            totalAbsencesCount,
            totalTeachersCount: teachersSet.size,
            avgAttendanceRate
        };
    },

    saveDiary(diaryData) {
        const diaries = [...(this.state.diaries || [])];
        const index = diaries.findIndex(d =>
            d.date === diaryData.date &&
            d.className === diaryData.className &&
            d.period === diaryData.period
        );

        if (index > -1) {
            diaries[index] = { ...diaries[index], ...diaryData };
        } else {
            diaries.push({ ...diaryData, id: Date.now() });
        }
        this.save('diaries', diaries);
    },

    clearDiariesAndAttendance(options = { scope: 'today', teacherName: null, includeTimetable: false, targetDate: null }) {
        const role = (this.state.user?.role || '').toLowerCase();
        const isSchoolAdmin = role === 'admin' || role === 'superadmin' || role === 'principal' || role === 'headmaster' || role === 'manager' || role === 'director' || role === 'school_admin' || role === 'maamule' || (this.state.user && !['teacher', 'student', 'parent'].includes(role));
        if (!isSchoolAdmin) {
            console.error('Permission denied: clearDiariesAndAttendance requires School Admin / Management privileges');
            return false;
        }

        const todayStr = new Date().toISOString().split('T')[0];
        const currentYear = new Date().getFullYear();
        const dateToCheck = options.targetDate || todayStr;
        const scope = options.scope || 'today';
        const teacherName = options.teacherName ? options.teacherName.trim() : null;

        // 1. Clear Lesson Diaries
        if (this.state.diaries) {
            let filtered = [...this.state.diaries];
            if (scope === 'all' || scope === 'everything') {
                if (teacherName) {
                    filtered = filtered.filter(d => (d.teacherName || '').trim().toLowerCase() !== teacherName.toLowerCase());
                } else {
                    filtered = [];
                }
            } else if (scope === 'today') {
                if (teacherName) {
                    filtered = filtered.filter(d => !(d.date === dateToCheck && (d.teacherName || '').trim().toLowerCase() === teacherName.toLowerCase()));
                } else {
                    filtered = filtered.filter(d => d.date !== dateToCheck);
                }
            } else if (scope === 'this_year') {
                if (teacherName) {
                    filtered = filtered.filter(d => !(parseInt((d.date || '').slice(0, 4), 10) === currentYear && (d.teacherName || '').trim().toLowerCase() === teacherName.toLowerCase()));
                } else {
                    filtered = filtered.filter(d => parseInt((d.date || '').slice(0, 4), 10) !== currentYear);
                }
            } else if (scope === 'last_year') {
                if (teacherName) {
                    filtered = filtered.filter(d => !(parseInt((d.date || '').slice(0, 4), 10) < currentYear && (d.teacherName || '').trim().toLowerCase() === teacherName.toLowerCase()));
                } else {
                    filtered = filtered.filter(d => parseInt((d.date || '').slice(0, 4), 10) >= currentYear);
                }
            }
            this.state.diaries = filtered;
            this.save('diaries', filtered);
            if (this.activeSchoolId) {
                localStorage.setItem(`al_awal_${this.activeSchoolId}_diaries`, JSON.stringify(filtered));
            }
            localStorage.setItem('al_awal_diaries', JSON.stringify(filtered));
        }

        // 2. Clear Attendance
        if (this.state.attendance) {
            let filteredAtt = [...this.state.attendance];
            if (scope === 'all' || scope === 'everything') {
                if (teacherName) {
                    filteredAtt = filteredAtt.filter(a => (a.teacherName || '').trim().toLowerCase() !== teacherName.toLowerCase());
                } else {
                    filteredAtt = [];
                }
            } else if (scope === 'today') {
                if (teacherName) {
                    filteredAtt = filteredAtt.filter(a => !(a.date === dateToCheck && (a.teacherName || '').trim().toLowerCase() === teacherName.toLowerCase()));
                } else {
                    filteredAtt = filteredAtt.filter(a => a.date !== dateToCheck);
                }
            } else if (scope === 'this_year') {
                if (teacherName) {
                    filteredAtt = filteredAtt.filter(a => !(parseInt((a.date || '').slice(0, 4), 10) === currentYear && (a.teacherName || '').trim().toLowerCase() === teacherName.toLowerCase()));
                } else {
                    filteredAtt = filteredAtt.filter(a => parseInt((a.date || '').slice(0, 4), 10) !== currentYear);
                }
            } else if (scope === 'last_year') {
                if (teacherName) {
                    filteredAtt = filteredAtt.filter(a => !(parseInt((a.date || '').slice(0, 4), 10) < currentYear && (a.teacherName || '').trim().toLowerCase() === teacherName.toLowerCase()));
                } else {
                    filteredAtt = filteredAtt.filter(a => parseInt((a.date || '').slice(0, 4), 10) >= currentYear);
                }
            }
            this.state.attendance = filteredAtt;
            this.save('attendance', filteredAtt);
            if (this.activeSchoolId) {
                localStorage.setItem(`al_awal_${this.activeSchoolId}_attendance`, JSON.stringify(filteredAtt));
            }
            localStorage.setItem('al_awal_attendance', JSON.stringify(filteredAtt));
        }

        // 3. Clear Timetable if selected
        if (options.includeTimetable || scope === 'timetable' || scope === 'everything') {
            let filteredTt = [...(this.state.timetable || [])];
            if (teacherName) {
                filteredTt = filteredTt.filter(t => (t.teacher || '').trim().toLowerCase() !== teacherName.toLowerCase());
            } else {
                filteredTt = [];
            }
            this.state.timetable = filteredTt;
            this.save('timetable', filteredTt);
            if (this.activeSchoolId) {
                localStorage.setItem(`al_awal_${this.activeSchoolId}_timetable`, JSON.stringify(filteredTt));
            }
            localStorage.setItem('al_awal_timetable', JSON.stringify(filteredTt));
        }

        return { success: true };
    },

        return { success: true };
    },

    addSubject(subject) {
        const subjects = [...this.state.subjects, { ...subject, id: Date.now() }];
        this.save('subjects', subjects);
    },

    removeSubject(id) {
        if (!confirm('Ma hubtaa inaad tirtirto maadadan?')) return;
        const subjects = this.state.subjects.filter(s => s.id != id);
        this.save('subjects', subjects);
        if (window.App) window.App.switchView('academics'); // Refresh view
    },

    saveExamResults(examData) {
        const results = [...this.state.examResults, { ...examData, id: Date.now() }];
        this.save('examResults', results);
    },

    saveTimetableConfig(key, configData) {
        const configs = { ...(this.state.timetableConfigs || {}), [key]: configData };
        this.save('timetableConfigs', configs);
    },

    addSectionToClass(className, sectionNames) {
        const newSections = sectionNames.split(',').map(s => s.trim().toUpperCase()).filter(s => s !== "");
        const classes = this.state.classes.map(c => {
            if (c.name === className) {
                const sections = [...(c.sections || []), ...newSections];
                // Ensure unique sections and sort them
                return { ...c, sections: [...new Set(sections)].sort() };
            }
            return c;
        });
        this.save('classes', classes);
    },

    registerSchool(name, email, phone, adminUser, adminPass, logoUrl, bgUrl, plan, totalPaid, status = 'Pending', parentSchoolId = null, customId = null, extraData = {}) {
        const id = customId || ('SCH-' + Math.random().toString(36).substring(2, 8).toUpperCase());
        const newSchool = {
            id,
            name,
            email,
            phone,
            adminUsername: adminUser || '',
            adminPassword: adminPass || '',
            logoUrl: logoUrl || '',
            bgUrl: bgUrl || '',
            status: status,
            plan: plan || 'Monthly',
            totalPaid: totalPaid || 0,
            parentSchoolId: parentSchoolId || null,
            registeredDate: new Date().toISOString(),
            ...(typeof extraData === 'object' ? extraData : {})
        };
        this.state.systemSchools.push(newSchool);
        localStorage.setItem('zaakir_schools', JSON.stringify(this.state.systemSchools));
        this.save('systemSchools', this.state.systemSchools);
        return id;
    },

    addStaff(staffMember) {
        const newStaffMember = { status: 'Active', ...staffMember, id: staffMember.id || Date.now() };
        const staff = [...(this.state.staff || []), newStaffMember];
        this.state.staff = staff;
        this.save('staff', staff);
        return newStaffMember;
    },

    updateStaff(id, staffData) {
        const staff = (this.state.staff || []).map(s => s.id == id ? { ...s, ...staffData } : s);
        this.state.staff = staff;
        this.save('staff', staff);
    },

    saveStaffAttendance(date, records) {
        const attendance = [...(this.state.staffAttendance || [])];
        const index = attendance.findIndex(a => a.date === date);
        if (index > -1) {
            // Merge records: preserve existing ones, update or add new ones
            const existingRecords = attendance[index].records || [];
            records.forEach(newRec => {
                const rIndex = existingRecords.findIndex(r => r.staffId == newRec.staffId);
                if (rIndex > -1) {
                    existingRecords[rIndex] = { ...existingRecords[rIndex], ...newRec };
                } else {
                    existingRecords.push(newRec);
                }
            });
            attendance[index].records = existingRecords;
        } else {
            attendance.push({ date, records });
        }
        this.save('staffAttendance', attendance);
    },

    approveStaffAttendance(date, staffId, approved) {
        const attendance = [...(this.state.staffAttendance || [])];
        const index = attendance.findIndex(a => a.date === date);
        if (index > -1) {
            const records = attendance[index].records;
            const rIndex = records.findIndex(r => r.staffId == staffId);
            if (rIndex > -1) {
                records[rIndex].status = approved ? 'P' : 'A';
                records[rIndex].approvalStatus = approved ? 'Approved' : 'Rejected';
                records[rIndex].time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                this.save('staffAttendance', attendance);
                return true;
            }
        }
        return false;
    },

    removeStaff(id) {
        if (!confirm('Ma hubtaa inaad tirtirto shaqaalahan?')) return;
        const staff = this.state.staff.filter(s => s.id != id);
        this.save('staff', staff);
        if (window.App) window.App.switchView('staff');
    },

    updateSchool(id, schoolData) {
        // If ID is changing, we need to migrate data
        if (schoolData.id && schoolData.id !== id) {
            this.renameSchoolId(id, schoolData.id, schoolData);
        } else {
            const schools = this.state.systemSchools.map(s => s.id === id ? { ...s, ...schoolData } : s);
            this.state.systemSchools = schools;
            this.save('systemSchools', schools);
        }
    },

    renameSchoolId(oldId, newId, schoolData = {}) {
        if (!oldId || !newId || oldId === newId) return false;

        // Check if new ID already exists
        const exists = this.state.systemSchools.find(s => s.id === newId);
        if (exists) {
            alert('Cilad: ID-gan hore ayaa loo isticmaalay! (Error: ID already exists)');
            return false;
        }

        // 1. Update systemSchools
        const schools = this.state.systemSchools.map(s => {
            if (s.id === oldId) {
                return { ...s, ...schoolData, id: newId };
            }
            return s;
        });
        this.state.systemSchools = schools;
        this.save('systemSchools', schools);

        // 2. Migrate localStorage keys
        // Logic: find all keys starting with prefix_OLDID_ and rename to prefix_NEWID_
        // Note: school_1 uses a special prefix-less format in some old logic, but let's handle the general case
        const prefixes = ['al_awal_'];
        prefixes.forEach(p => {
            const oldPrefix = p + oldId + '_';
            const newPrefix = p + newId + '_';

            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (key && key.startsWith(oldPrefix)) {
                    const data = localStorage.getItem(key);
                    const newKey = key.replace(oldPrefix, newPrefix);
                    localStorage.setItem(newKey, data);
                    localStorage.removeItem(key);
                    i--; // Adjust index after removal
                }
            }

            // Special case for root legacy keys if oldId was school_1
            if (oldId === 'school_1') {
                const legacyKeys = ['students', 'staff', 'enquiries', 'staffAttendance', 'timetable', 'fees', 'attendance', 'examResults', 'diaries', 'subjects'];
                legacyKeys.forEach(lk => {
                    const k = p + lk;
                    const data = localStorage.getItem(k);
                    if (data) {
                        localStorage.setItem(p + newId + '_' + lk, data);
                        localStorage.removeItem(k);
                    }
                });
            }
        });

        // 3. Update activeSchoolId if it was the renamed one
        if (localStorage.getItem('active_school_id') === oldId) {
            localStorage.setItem('active_school_id', newId);
        }

        return true;
    },

    updateSettings(newData) {
        this.state.systemSettings = { ...this.state.systemSettings, ...newData };
        localStorage.setItem('sys_settings', JSON.stringify(this.state.systemSettings));
        this.save('sys_settings', this.state.systemSettings);
    },

    createSchool(name) {
        const id = 'school_' + Date.now();
        const newSchool = {
            id,
            name,
            status: 'Active',
            registeredDate: new Date().toISOString(),
            totalPaid: 0,
            plan: 'Monthly'
        };
        this.state.systemSchools.push(newSchool);
        this.save('systemSchools', this.state.systemSchools);
        return id;
    },

    async removeSchool(id) {
        if (!id) return;
        const targetId = String(id).trim();
        const targetSchool = (this.state?.systemSchools || this.systemSchools || []).find(s => s.id === targetId || s.code === targetId);
        const name = targetSchool ? targetSchool.name : targetId;
        const targetCode = targetSchool ? (targetSchool.code || targetId) : targetId;

        if (!confirm(`⚠️ DIGNIIN ADAG: Ma hubtaa inaad tirtirto iskuulkan (${name})?\n\nDhammaan ardayda, macallimiinta, xaadirinta, fii-ga, imtixaanaadka, iyo xogaha oo dhan WAA LA TIRTIRAYAA!`)) return;

        const token = sessionStorage.getItem('sys_session_token') || localStorage.getItem('sys_session_token') || localStorage.getItem('zm_token') || 'session_super_local';
        const remote = localStorage.getItem('xogmaal_remote_server');
        let apiBase = (window.App && window.App.apiBase) || remote || this.apiBase;
        if (!apiBase || apiBase === 'null' || (window.location.protocol !== 'file:' && ['5500', '5000', '8080', '5173', '3001'].includes(window.location.port))) {
            apiBase = 'http://localhost:3000';
        } else if (window.location.protocol === 'file:') {
            apiBase = 'http://localhost:3000';
        }

        const headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` };

        let apiSuccess = false;
        try {
            let res = await fetch(`${apiBase}/api/schools/${encodeURIComponent(targetId)}`, {
                method: 'DELETE',
                headers
            }).catch(() => null);

            if (!res || !res.ok) {
                if (apiBase !== 'http://localhost:3000') {
                    res = await fetch(`http://localhost:3000/api/schools/${encodeURIComponent(targetId)}`, {
                        method: 'DELETE',
                        headers
                    }).catch(() => null);
                }
            }

            if (res && res.ok) {
                const data = await res.json().catch(() => null);
                if (data && data.success) {
                    apiSuccess = true;
                }
            }
        } catch (err) {
            console.warn('API delete school warning, continuing local purge:', err);
        }

        // 1. Purge from State & LocalStorage
        if (this.state && Array.isArray(this.state.systemSchools)) {
            this.state.systemSchools = this.state.systemSchools.filter(s => s.id !== targetId && s.code !== targetId && s.id !== id && s.parentSchoolId !== targetId);
        }
        if (Array.isArray(this.systemSchools)) {
            this.systemSchools = this.systemSchools.filter(s => s.id !== targetId && s.code !== targetId && s.id !== id && s.parentSchoolId !== targetId);
        }

        const remainingSchools = (this.state?.systemSchools || this.systemSchools || []);
        try {
            this.save('systemSchools', remainingSchools);
            localStorage.setItem('xogmaal_schools', JSON.stringify(remainingSchools));
            localStorage.setItem('zaakir_schools', JSON.stringify(remainingSchools));
            localStorage.setItem('al_awal_systemSchools', JSON.stringify(remainingSchools));
        } catch(e) {}

        // 2. Purge local cached keys for this school
        try {
            const allKeys = Object.keys(localStorage);
            allKeys.forEach(k => {
                if (k.includes(`_${targetId}_`) || k.startsWith(`al_awal_${targetId}_`) || k.startsWith(`${targetId}_`) ||
                    k.includes(`_${targetCode}_`) || k.startsWith(`al_awal_${targetCode}_`) || k.startsWith(`${targetCode}_`)) {
                    localStorage.removeItem(k);
                }
            });
        } catch(e) {}

        // 3. Update active school
        const currentActive = localStorage.getItem('active_school_id');
        if (currentActive === targetId || currentActive === targetCode || currentActive === id) {
            const newActive = remainingSchools.length > 0 ? remainingSchools[0].id : 'school_1';
            localStorage.setItem('active_school_id', newActive);
            this.activeSchoolId = newActive;
        }

        if (apiSuccess && typeof this.fetchSchools === 'function') {
            await this.fetchSchools().catch(() => {});
        }

        const successMsg = apiSuccess
            ? `✅ Iskuulka (${name}) iyo dhammaan xogtiisa si guul leh ayaa looga tirtiray database-ka!`
            : `✅ Iskuulka (${name}) si guul leh ayaa looga tirtiray nidaamka!`;

        if (window.App && typeof window.App.showToast === 'function') {
            window.App.showToast(successMsg, 'success');
        } else {
            alert(successMsg);
        }

        if (window.App && typeof window.App.switchView === 'function') {
            window.App.switchView('superadmin');
        }
    },

    getSchoolStats(schoolId) {
        if (!schoolId) schoolId = this.activeSchoolId || 'school_1';

        // 1. If checking active loaded school, use live Store.state arrays directly
        if (this.activeSchoolId === schoolId || (!this.activeSchoolId && schoolId === 'school_1')) {
            const liveStudents = Array.isArray(this.state.students) ? this.state.students : [];
            const liveStaff = Array.isArray(this.state.staff) ? this.state.staff : [];
            if (liveStudents.length > 0 || liveStaff.length > 0) {
                return {
                    studentCount: liveStudents.length,
                    staffCount: liveStaff.length
                };
            }
        }

        // 2. Multi-key local storage resolution
        const pre = schoolId + '_';
        let students = JSON.parse(localStorage.getItem(pre + 'students')) ||
                       JSON.parse(localStorage.getItem(`al_awal_${schoolId}_students`)) || [];
        let staff = JSON.parse(localStorage.getItem(pre + 'staff')) ||
                    JSON.parse(localStorage.getItem(`al_awal_${schoolId}_staff`)) || [];

        // 3. Fallback for default / legacy school keys
        if (schoolId === 'school_1' || schoolId === 'al_awal') {
            if (students.length === 0) {
                students = JSON.parse(localStorage.getItem('al_awal_students')) ||
                           (Array.isArray(this.state.students) ? this.state.students : []);
            }
            if (staff.length === 0) {
                staff = JSON.parse(localStorage.getItem('al_awal_staff')) ||
                        (Array.isArray(this.state.staff) ? this.state.staff : []);
            }
        }

        return {
            studentCount: students.length,
            staffCount: staff.length
        };
    },

    getBranches(parentId) {
        return this.state.systemSchools.filter(s => s.parentSchoolId === parentId);
    },

    isFaceDuplicate(faceprint, excludeId = null) {
        if (!faceprint) return false;
        const duplicateStudent = this.state.students.find(s => s.photo === faceprint && s.id != excludeId);
        if (duplicateStudent) return duplicateStudent.name;
        const duplicateStaff = this.state.staff.find(s => s.photo === faceprint && s.id != excludeId);
        if (duplicateStaff) return duplicateStaff.name;
        return false;
    },

    findStudentGlobally(name) {
        if (!name) return null;
        const searchName = name.trim().toLowerCase();

        // Search through all schools
        for (const school of this.state.systemSchools) {
            const schoolStudents = JSON.parse(localStorage.getItem(`al_awal_${school.id}_students`)) || [];
            // Special handling for legacy keys if school_1
            if (school.id === 'school_1' && schoolStudents.length === 0) {
                const legacy = JSON.parse(localStorage.getItem('al_awal_students')) || [];
                const found = legacy.find(s => s.name.trim().toLowerCase() === searchName);
                if (found) return { ...found, schoolName: school.name, schoolId: school.id };
            }

            const found = schoolStudents.find(s => s.name.trim().toLowerCase() === searchName);
            if (found) return { ...found, schoolName: school.name, schoolId: school.id };
        }
        return null;
    },

    transferStudent(studentId, fromSchoolId, toSchoolId) {
        // 1. Get all data from source school
        const getSourceKey = (key) => `al_awal_${fromSchoolId}_${key}`;
        const getDestKey = (key) => `al_awal_${toSchoolId}_${key}`;

        // Specialized handling for school_1 legacy keys
        const resolveSource = (key) => {
            const prefixed = localStorage.getItem(getSourceKey(key));
            if (fromSchoolId === 'school_1' && !prefixed) return JSON.parse(localStorage.getItem(`al_awal_${key}`)) || [];
            return JSON.parse(prefixed) || [];
        };

        const students = resolveSource('students');
        const student = students.find(s => s.id == studentId);
        if (!student) throw new Error('Student not found in source school.');

        const attendance = resolveSource('attendance');
        const examResults = resolveSource('examResults');

        // 2. Filter out data from source
        const newSourceStudents = students.filter(s => s.id != studentId);
        // We keep attendance/results in source? Usually, transfers move the whole history.
        // The user said "migrate data", so we move it.
        const studentAttendance = attendance.filter(a => a.records.some(r => r.studentId == studentId));
        const newSourceAttendance = attendance.map(a => ({
            ...a,
            records: a.records.filter(r => r.studentId != studentId)
        })).filter(a => a.records.length > 0);

        const studentResults = examResults.filter(r => r.studentId == studentId);
        const newSourceResults = examResults.filter(r => r.studentId != studentId);

        // 3. Add to target school
        const targetStudents = JSON.parse(localStorage.getItem(getDestKey('students'))) || [];
        targetStudents.push(student);

        const targetAttendance = JSON.parse(localStorage.getItem(getDestKey('attendance'))) || [];
        // Merge attendance records (careful with date/class overlaps)
        studentAttendance.forEach(sa => {
            const existing = targetAttendance.find(ta => ta.date === sa.date && ta.className === sa.className && ta.period === sa.period);
            const studentRec = sa.records.find(r => r.studentId == studentId);
            if (existing) {
                existing.records.push(studentRec);
            } else {
                targetAttendance.push({ ...sa, records: [studentRec] });
            }
        });

        const targetResults = JSON.parse(localStorage.getItem(getDestKey('examResults'))) || [];
        targetResults.push(...studentResults);

        // 4. Save everything
        localStorage.setItem(getSourceKey('students'), JSON.stringify(newSourceStudents));
        localStorage.setItem(getSourceKey('attendance'), JSON.stringify(newSourceAttendance));
        localStorage.setItem(getSourceKey('examResults'), JSON.stringify(newSourceResults));

        localStorage.setItem(getDestKey('students'), JSON.stringify(targetStudents));
        localStorage.setItem(getDestKey('attendance'), JSON.stringify(targetAttendance));
        localStorage.setItem(getDestKey('examResults'), JSON.stringify(targetResults));

        // 5. Update state if currently in one of these schools
        if (this.activeSchoolId === fromSchoolId || this.activeSchoolId === toSchoolId) {
            this.initSchool(this.activeSchoolId);
        }

        return true;
    },

    // Election Methods
    getElectionStatus() {
        const config = this.state.electionConfig;
        if (!config || !config.startTime || !config.endTime) return 'NOT_SCHEDULED';
        const now = new Date();
        const start = new Date(config.startTime);
        const end = new Date(config.endTime);
        if (now < start) return 'UPCOMING';
        if (now <= end) return 'ONGOING';
        return 'ENDED';
    },

    isElectionOver() {
        return this.getElectionStatus() === 'ENDED';
    },

    getCurrentVotes() {
        return this.state.votes || [];
    },

    addPosition(name) {
        const positions = [...(this.state.positions || []), { id: Date.now(), name }];
        this.save('positions', positions);
    },

    removePosition(id) {
        if (!confirm('Ma hubtaa inaad tirtirto xilkan? Musharaxiinta xilkan u tartamayayna waa la tirtiri doonaa.')) return;
        const positions = this.state.positions.filter(p => p.id != id);
        const candidates = this.state.candidates.filter(c => c.positionId != id);
        const votes = this.state.votes.filter(v => v.positionId != id);
        this.save('positions', positions);
        this.save('candidates', candidates);
        this.save('votes', votes);
    },

    addCandidate(candData) {
        const candidates = [...(this.state.candidates || []), { ...candData, id: Date.now() }];
        this.save('candidates', candidates);
    },

    removeCandidate(id) {
        const candidates = this.state.candidates.filter(c => c.id != id);
        const votes = this.state.votes.filter(v => v.candidateId != id);
        this.save('candidates', candidates);
        this.save('votes', votes);
    },

    getWinners() {
        const winners = [];
        const positions = this.state.positions || [];
        const candidates = this.state.candidates || [];
        const votes = this.state.votes || [];

        positions.forEach(pos => {
            const posCandidates = candidates.filter(c => c.positionId == pos.id);
            if (posCandidates.length === 0) return;

            const results = posCandidates.map(c => {
                const count = votes.filter(v => v.candidateId == c.id && v.positionId == pos.id).length;
                return { ...c, voteCount: count, positionName: pos.name };
            });

            // Sort by voteCount descending
            results.sort((a, b) => b.voteCount - a.voteCount);

            // If there's a winner (more than 0 votes or just the top one)
            if (results[0].voteCount >= 0) {
                // Check if the student exists to get their class
                const student = this.state.students.find(s => s.name === results[0].name);
                winners.push({
                    ...results[0],
                    class: student ? student.class : 'Unknown'
                });
            }
        });

        return winners;
    },

    resetElectionData() {
        if (!confirm('Ma hubtaa inaad tirtirto dhamaan xogta doorashada (Xilalka, Musharaxiinta & Codadka)?')) return;
        this.save('positions', []);
        this.save('candidates', []);
        this.save('votes', []);
        this.save('electionConfig', { startTime: null, endTime: null });
        if (window.App) window.App.switchView('monitoring');
    },

    restoreSystem(data) {
        if (!data || typeof data !== 'object') throw new Error('Invalid backup data format.');
        if (!data.storage) throw new Error('Backup file does not contain system data.');

        // 1. Clear all existing app keys from localStorage
        const keysToRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && (key.startsWith('al_awal_') || key.startsWith('zaakir_') || key.startsWith('sys_'))) {
                keysToRemove.push(key);
            }
        }
        keysToRemove.forEach(k => localStorage.removeItem(k));

        // 2. Restore keys from backup
        Object.keys(data.storage).forEach(k => {
            localStorage.setItem(k, data.storage[k]);
        });

        // 3. Force reload app state
        window.location.reload();
    },

    getExportData() {
        const storageDump = {};
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && (key.startsWith('al_awal_') || key.startsWith('zaakir_') || key.startsWith('sys_'))) {
                storageDump[key] = localStorage.getItem(key);
            }
        }
        return {
            version: '1.0',
            appName: 'Zaakir School System',
            timestamp: new Date().toISOString(),
            storage: storageDump
        };
    },

    async fetchSchools() {
        const token = sessionStorage.getItem('sys_session_token') || localStorage.getItem('sys_session_token');
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        try {
            const headers = {};
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const res = await fetch(`${apiBase}/api/schools`, { headers });
            if (res.ok) {
                const data = await res.json();
                if (data && data.success && Array.isArray(data.schools)) {
                    this.state.systemSchools = data.schools;
                    this.systemSchools = data.schools;
                    try { localStorage.setItem('xogmaal_schools', JSON.stringify(data.schools)); } catch(e) {}
                    try { localStorage.setItem('zaakir_schools', JSON.stringify(data.schools)); } catch(e) {}
                    this.save('systemSchools', data.schools);
                    return data.schools;
                }
            }
        } catch(e) {
            console.error('Store.fetchSchools error:', e);
        }
        return this.state.systemSchools || [];
    },

    async fetchParents() {
        const token = sessionStorage.getItem('sys_session_token') || localStorage.getItem('sys_session_token');
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        try {
            const headers = {};
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const res = await fetch(`${apiBase}/api/admin/parents`, { headers });
            const data = await res.json();
            if (data && data.success && Array.isArray(data.parents)) {
                this.state.parents = data.parents;
                this.save('parents', data.parents);
                return data.parents;
            }
        } catch(e) {
            console.error('Store.fetchParents error:', e);
        }
        return this.state.parents || [];
    },

    async createParent(parentData) {
        const token = sessionStorage.getItem('sys_session_token') || localStorage.getItem('sys_session_token');
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        try {
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const res = await fetch(`${apiBase}/api/admin/parents/create`, {
                method: 'POST',
                headers,
                body: JSON.stringify(parentData)
            });
            const data = await res.json();
            if (!res.ok || data.error) throw new Error(data.error || 'Failed to create parent');
            await this.fetchParents();
            return data;
        } catch(e) {
            throw e;
        }
    },

    async linkStudentToParent(parentId, studentId) {
        const token = sessionStorage.getItem('sys_session_token') || localStorage.getItem('sys_session_token');
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        try {
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const res = await fetch(`${apiBase}/api/admin/parents/${encodeURIComponent(parentId)}/link-student`, {
                method: 'POST',
                headers,
                body: JSON.stringify({ studentId })
            });
            const data = await res.json();
            if (!res.ok || data.error) throw new Error(data.error || 'Failed to link student');
            await this.fetchParents();
            return data;
        } catch(e) {
            throw e;
        }
    },

    async unlinkStudentFromParent(parentId, studentId) {
        const token = sessionStorage.getItem('sys_session_token') || localStorage.getItem('sys_session_token');
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        try {
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const res = await fetch(`${apiBase}/api/admin/parents/${encodeURIComponent(parentId)}/unlink-student`, {
                method: 'POST',
                headers,
                body: JSON.stringify({ studentId })
            });
            const data = await res.json();
            if (!res.ok || data.error) throw new Error(data.error || 'Failed to unlink student');
            await this.fetchParents();
            return data;
        } catch(e) {
            throw e;
        }
    },

    async resetParentPassword(parentId, newPassword) {
        const token = sessionStorage.getItem('sys_session_token') || localStorage.getItem('sys_session_token');
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        try {
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const res = await fetch(`${apiBase}/api/admin/parents/${encodeURIComponent(parentId)}/reset-password`, {
                method: 'POST',
                headers,
                body: JSON.stringify({ newPassword })
            });
            const data = await res.json();
            if (!res.ok || data.error) throw new Error(data.error || 'Failed to reset password');
            return data;
        } catch(e) {
            throw e;
        }
    },

    async toggleParentStatus(parentId) {
        const token = sessionStorage.getItem('sys_session_token') || localStorage.getItem('sys_session_token');
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        try {
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const res = await fetch(`${apiBase}/api/admin/parents/${encodeURIComponent(parentId)}/toggle-status`, {
                method: 'POST',
                headers
            });
            const data = await res.json();
            if (!res.ok || data.error) throw new Error(data.error || 'Failed to toggle status');
            await this.fetchParents();
            return data;
        } catch(e) {
            throw e;
        }
    },

    async updateParent(parentId, updatedData) {
        if (!parentId) throw new Error('Parent ID is required');
        const token = sessionStorage.getItem('sys_session_token') || localStorage.getItem('sys_session_token');
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        try {
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const res = await fetch(`${apiBase}/api/admin/parents/${encodeURIComponent(parentId)}`, {
                method: 'PUT',
                headers,
                body: JSON.stringify(updatedData)
            });
            const data = await res.json();
            if (!res.ok || data.error) throw new Error(data.error || 'Failed to update parent');
            await this.fetchParents();
            return data;
        } catch(e) {
            // API not reachable — fall back to localStorage update
            if (!this.state.parents) this.state.parents = [];
            const idx = this.state.parents.findIndex(p =>
                String(p.id) === String(parentId) ||
                String(p.parentId) === String(parentId)
            );
            if (idx >= 0) {
                this.state.parents[idx] = { ...this.state.parents[idx], ...updatedData, updatedAt: new Date().toISOString() };
            } else {
                const newParent = { id: parentId, parentId, ...updatedData, createdAt: new Date().toISOString() };
                this.state.parents.push(newParent);
            }
            this.save('parents', this.state.parents);
            return this.state.parents[idx >= 0 ? idx : this.state.parents.length - 1];
        }
    },

    async deleteParent(parentId) {
        if (!parentId) throw new Error('Parent ID is required');
        const token = sessionStorage.getItem('sys_session_token') || localStorage.getItem('sys_session_token');
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        try {
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;

            let res = await fetch(`${apiBase}/api/admin/parents/${encodeURIComponent(parentId)}`, {
                method: 'DELETE',
                headers
            }).catch(() => null);

            if (!res || !res.ok) {
                if (apiBase !== 'http://localhost:3000') {
                    res = await fetch(`http://localhost:3000/api/admin/parents/${encodeURIComponent(parentId)}`, {
                        method: 'DELETE',
                        headers
                    }).catch(() => null);
                }
            }
        } catch(e) {}

        if (this.state.parents) {
            this.state.parents = this.state.parents.filter(p => String(p.id) !== String(parentId) && String(p.parentId) !== String(parentId));
            this.save('parents', this.state.parents);
        }
        await this.fetchParents().catch(() => {});
        return { success: true };
    },

    // ==========================================
    // ACADEMIC YEAR & PROMOTION METHODS
    // ==========================================

    getActiveAcademicYear() {
        const years = this.state.academicYears || [];
        return years.find(y => y.isCurrent) || years.find(y => y.status === 'Active') || years[0] || { id: 'AY-2026-2027', name: '2026/2027', startDate: '2026-09-01', endDate: '2027-06-30', status: 'Active', isCurrent: true, vacationMonths: ['December', 'April'] };
    },

    async fetchAcademicYears() {
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        try {
            const res = await fetch(`${apiBase}/api/academic-years?schoolId=${encodeURIComponent(this.activeSchoolId || 'school_1')}`);
            if (res.ok) {
                const data = await res.json();
                if (data.success && Array.isArray(data.academicYears)) {
                    this.state.academicYears = data.academicYears;
                    if (data.activeYear) {
                        this.state.currentAcademicYear = data.activeYear;
                        this.save('currentAcademicYear', data.activeYear);
                    }
                    this.save('academicYears', data.academicYears);
                    return data.academicYears;
                }
            }
        } catch (e) {
            console.warn('[fetchAcademicYears] Offline fallback:', e.message);
        }
        return this.state.academicYears || [];
    },

    async saveAcademicYear(yearData) {
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        const isEdit = !!(yearData.id && this.state.academicYears.some(y => y.id === yearData.id));
        const url = isEdit ? `${apiBase}/api/academic-years/${encodeURIComponent(yearData.id)}` : `${apiBase}/api/academic-years`;
        const method = isEdit ? 'PUT' : 'POST';

        const payload = {
            ...yearData,
            schoolId: this.activeSchoolId || 'school_1'
        };

        try {
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (res.ok) {
                const data = await res.json();
                if (data.success && data.academicYear) {
                    await this.fetchAcademicYears();
                    return data.academicYear;
                }
            }
        } catch (e) {
            console.warn('[saveAcademicYear Error]:', e.message);
        }

        // Local fallback
        const newYear = {
            id: yearData.id || `AY-${Date.now()}`,
            schoolId: this.activeSchoolId || 'school_1',
            name: yearData.name,
            startDate: yearData.startDate,
            endDate: yearData.endDate,
            status: yearData.status || 'Upcoming',
            isCurrent: !!yearData.isCurrent,
            vacationMonths: yearData.vacationMonths || ['December', 'April'],
            notes: yearData.notes || ''
        };
        const idx = this.state.academicYears.findIndex(y => y.id === newYear.id);
        if (idx >= 0) this.state.academicYears[idx] = newYear;
        else this.state.academicYears.unshift(newYear);
        this.save('academicYears', this.state.academicYears);
        return newYear;
    },

    async activateAcademicYear(yearId) {
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        try {
            const res = await fetch(`${apiBase}/api/academic-years/${encodeURIComponent(yearId)}/activate`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ schoolId: this.activeSchoolId || 'school_1' })
            });
            if (res.ok) {
                await this.fetchAcademicYears();
                return true;
            }
        } catch (e) {
            console.warn('[activateAcademicYear Error]:', e.message);
        }

        // Local fallback
        this.state.academicYears.forEach(y => {
            if (y.id === yearId) {
                y.isCurrent = true;
                y.status = 'Active';
                this.state.currentAcademicYear = y;
            } else {
                y.isCurrent = false;
                if (y.status === 'Active') y.status = 'Completed';
            }
        });
        this.save('academicYears', this.state.academicYears);
        this.save('currentAcademicYear', this.state.currentAcademicYear);
        return true;
    },

    async closeAcademicYear(yearId) {
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        try {
            const res = await fetch(`${apiBase}/api/academic-years/${encodeURIComponent(yearId)}/close`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ schoolId: this.activeSchoolId || 'school_1' })
            });
            if (res.ok) {
                await this.fetchAcademicYears();
                return true;
            }
        } catch (e) {
            console.warn('[closeAcademicYear Error]:', e.message);
        }

        // Local fallback
        const y = this.state.academicYears.find(yr => yr.id === yearId);
        if (y) {
            y.isCurrent = false;
            y.status = 'Completed';
            this.save('academicYears', this.state.academicYears);
        }
        return true;
    },

    async fetchVacations(academicYearId) {
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        let url = `${apiBase}/api/academic-vacations?schoolId=${encodeURIComponent(this.activeSchoolId || 'school_1')}`;
        if (academicYearId) url += `&academic_year_id=${encodeURIComponent(academicYearId)}`;

        try {
            const res = await fetch(url);
            if (res.ok) {
                const data = await res.json();
                if (data.success && Array.isArray(data.vacations)) {
                    this.state.academicVacations = data.vacations;
                    this.save('academicVacations', data.vacations);
                    return data.vacations;
                }
            }
        } catch (e) {
            console.warn('[fetchVacations] Offline fallback:', e.message);
        }
        return this.state.academicVacations || [];
    },

    async saveVacation(vacData) {
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        const isEdit = !!(vacData.id && this.state.academicVacations.some(v => v.id === vacData.id));
        const url = isEdit ? `${apiBase}/api/academic-vacations/${encodeURIComponent(vacData.id)}` : `${apiBase}/api/academic-vacations`;
        const method = isEdit ? 'PUT' : 'POST';

        const payload = {
            ...vacData,
            schoolId: this.activeSchoolId || 'school_1'
        };

        try {
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (res.ok) {
                const data = await res.json();
                if (data.success && data.vacation) {
                    await this.fetchVacations();
                    return data.vacation;
                }
            }
        } catch (e) {
            console.warn('[saveVacation Error]:', e.message);
        }

        // Local fallback
        const newVac = {
            id: vacData.id || `VAC-${Date.now()}`,
            schoolId: this.activeSchoolId || 'school_1',
            academic_year_id: vacData.academic_year_id || this.getActiveAcademicYear()?.id || 'AY-2026-2027',
            name: vacData.name,
            month: vacData.month || '',
            startDate: vacData.startDate,
            endDate: vacData.endDate,
            reason: vacData.reason || 'School Break',
            status: vacData.status || 'Active'
        };
        const idx = this.state.academicVacations.findIndex(v => v.id === newVac.id);
        if (idx >= 0) this.state.academicVacations[idx] = newVac;
        else this.state.academicVacations.push(newVac);
        this.save('academicVacations', this.state.academicVacations);
        return newVac;
    },

    async deleteVacation(vacId) {
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        try {
            const res = await fetch(`${apiBase}/api/academic-vacations/${encodeURIComponent(vacId)}`, {
                method: 'DELETE'
            });
            if (res.ok) {
                await this.fetchVacations();
                return true;
            }
        } catch (e) {
            console.warn('[deleteVacation Error]:', e.message);
        }

        this.state.academicVacations = this.state.academicVacations.filter(v => v.id !== vacId);
        this.save('academicVacations', this.state.academicVacations);
        return true;
    },

    async fetchClosingPreview(className) {
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        let url = `${apiBase}/api/academic-years/closing-preview?schoolId=${encodeURIComponent(this.activeSchoolId || 'school_1')}`;
        if (className) url += `&class_name=${encodeURIComponent(className)}`;

        try {
            const res = await fetch(url);
            if (res.ok) {
                return await res.json();
            }
        } catch (e) {
            console.warn('[fetchClosingPreview Error]:', e.message);
        }

        // Local fallback calculation
        const students = (this.state.students || []).filter(s => !className || s.class === className || s.className === className);
        const marks = this.state.examResults || [];
        const evaluated = students.map(s => {
            const sMarks = marks.filter(m => String(m.studentId || m.student_id) === String(s.id));
            const hasResult = sMarks.length > 0;
            let total = 0, max = 0;
            sMarks.forEach(m => {
                total += parseFloat(m.score || m.marks_obtained || 0);
                max += parseFloat(m.maxMarks || m.max_marks || 100);
            });
            const pct = hasResult && max > 0 ? Math.round((total / max) * 100) : null;
            const prog = this.getNextClassProgression(s.class || s.className);
            const isPassed = hasResult && pct > 50; // Strict > 50%
            let decision = !hasResult ? 'RESULT_MISSING' : (isPassed ? (prog.isGraduated ? 'GRADUATED' : 'PASS') : 'FAIL');
            return {
                id: s.id,
                name: s.name || s.fullName || 'Student',
                rollNo: s.rollNo || s.roll_no || s.id,
                currentClass: s.class || s.className,
                hasResult,
                totalScore: total,
                maxScore: max,
                percentage: pct,
                decision,
                isPassed,
                targetClass: isPassed ? prog.nextClass : (s.class || s.className),
                targetLevel: isPassed ? prog.nextLevel : 'Primary',
                isGraduated: prog.isGraduated && isPassed,
                warning: !hasResult ? 'This student cannot be promoted because the final result is missing.' : null
            };
        });

        return {
            success: true,
            academicYear: this.getActiveAcademicYear(),
            summary: {
                totalStudents: evaluated.length,
                passedCount: evaluated.filter(e => e.decision === 'PASS').length,
                retainedCount: evaluated.filter(e => e.decision === 'FAIL').length,
                graduatedCount: evaluated.filter(e => e.decision === 'GRADUATED').length,
                missingResultCount: evaluated.filter(e => e.decision === 'RESULT_MISSING').length,
                readyForPromotionCount: evaluated.filter(e => e.decision === 'PASS' || e.decision === 'GRADUATED').length
            },
            students: evaluated
        };
    },

    async executeClosingPromotion(payload) {
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        try {
            const res = await fetch(`${apiBase}/api/academic-years/execute-closing-promotion`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...payload,
                    schoolId: this.activeSchoolId || 'school_1'
                })
            });
            if (res.ok) {
                const data = await res.json();
                await this.fetchAcademicYears();
                await this.fetchStudents?.();
                return data;
            }
        } catch (e) {
            console.warn('[executeClosingPromotion Error]:', e.message);
        }

        // Local fallback execution
        const activeYear = this.getActiveAcademicYear();
        const nextYearName = payload.nextAcademicYearName || '2027/2028';
        if (activeYear) {
            activeYear.isCurrent = false;
            activeYear.status = 'Completed';
        }
        const newYear = {
            id: `AY-${nextYearName.replace('/', '-')}`,
            schoolId: this.activeSchoolId || 'school_1',
            name: nextYearName,
            startDate: new Date().toISOString().split('T')[0],
            endDate: new Date(Date.now() + 300 * 24 * 3600 * 1000).toISOString().split('T')[0],
            status: 'Active',
            isCurrent: true,
            vacationMonths: ['December', 'April'],
            notes: `Sanad Dugsiyeedka Cusub ee ${nextYearName}`
        };
        this.state.academicYears.unshift(newYear);
        this.state.currentAcademicYear = newYear;

        // Apply promotions to students
        (payload.promotions || []).forEach(p => {
            const stu = this.state.students.find(s => String(s.id) === String(p.studentId || p.id));
            if (stu) {
                if (p.targetClass === 'Graduated') {
                    stu.status = 'Graduated';
                    stu.class = 'Graduated';
                } else if (p.isPassed) {
                    stu.class = p.targetClass;
                    stu.status = 'Active';
                }
            }
        });

        this.save('academicYears', this.state.academicYears);
        this.save('currentAcademicYear', this.state.currentAcademicYear);
        this.save('students', this.state.students);
        return { success: true, message: 'Promotion executed locally' };
    },

    async fetchPromotionHistory(filters = {}) {
        const apiBase = (window.App && window.App.apiBase) || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
        let url = `${apiBase}/api/student-promotions/history?schoolId=${encodeURIComponent(this.activeSchoolId || 'school_1')}`;
        if (filters.academic_year) url += `&academic_year=${encodeURIComponent(filters.academic_year)}`;
        if (filters.class_name) url += `&class_name=${encodeURIComponent(filters.class_name)}`;

        try {
            const res = await fetch(url);
            if (res.ok) {
                const data = await res.json();
                if (data.success && Array.isArray(data.history)) {
                    this.state.studentPromotions = data.history;
                    this.save('studentPromotions', data.history);
                    return data.history;
                }
            }
        } catch (e) {
            console.warn('[fetchPromotionHistory Error]:', e.message);
        }
        return this.state.studentPromotions || [];
    },

    calculateSchoolMonths(vacationMonths = []) {
        const standardMonths = ["September", "October", "November", "December", "January", "February", "March", "April", "May", "June"];
        const vacs = Array.isArray(vacationMonths) ? vacationMonths : [];
        return standardMonths.filter(m => !vacs.includes(m));
    },

    getNextClassProgression(currentClass) {
        const map = {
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
        return map[currentClass] || { nextClass: currentClass, nextLevel: 'Primary', isGraduated: false };
    }
};


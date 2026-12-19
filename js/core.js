
const Store = {
    systemSchools: (() => {
        const schools = JSON.parse(localStorage.getItem('zaakir_schools')) || [];
        return schools.map(s => ({ ...s, status: s.status || 'Active' }));
    })(),
    activeSchoolId: localStorage.getItem('active_school_id') || 'school_1',

    state: {
        user: null,
        students: [],
        staff: [],
        enquiries: [],
        timetable: [],
        fees: [],
        attendance: [],
        vehicles: [],
        routes: [],
        books: [],
        borrowedBooks: [],
        classes: [],
        subjects: [],
        examResults: [],
        staffAttendance: [],
        hrLeaves: [],
        hrAttendances: [],
        hrPayrollSetups: [],
        hrPayruns: [],
        customers: [],
        salesQuotes: [],
        salesOrders: [],
        salesShipments: [],
        salesInvoices: [],
        priceLists: [
            { id: 1, name: 'Standard retail', currency: 'NAD', factor: 1 }
        ],
        appUsers: [],
        appRoles: [],
        auditLogs: [],
        financialConfig: { fiscalYear: '2024', baseCurrency: 'NAD', exchangeRate: 1 },
        adminPreferences: { dateFormat: 'DD/MM/YYYY', decimals: 2, nextDocNumbers: {} },
        systemSettings: JSON.parse(localStorage.getItem('sys_settings')) || {
            regFee: 100,
            monthlyPlan: 50,
            yearlyPlan: 500,
            paymentNumber: '061XXXXXXX'
        },
        candidates: [],
        votes: [],
        positions: [],
        electionConfig: { startTime: null, endTime: null },
        competitions: [],
        competitionRegistrations: [],
        competitionAnnouncements: [],
        competitionSettings: { overallTitle: 'CHAMPION OVERALL' },
        examConfigs: [],
        diaries: []
    },

    serverAvailable: false,
    apiBase: '',

    async init() {
        // Shared init logic
        const isLocalFile = window.location.protocol === 'file:';
        this.apiBase = isLocalFile ? 'http://localhost:3000' : window.location.origin;

        await this.initServer();
        this.refreshState();
    },

    async initServer() {
        this.apiBase = (window.location.protocol === 'file:') ? 'http://localhost:3000' : window.location.origin;

        try {
            const token = sessionStorage.getItem('sys_session_token');
            const headers = { 'Content-Type': 'application/json' };
            if (token) {
                headers['Authorization'] = `Bearer ${token}`;
            }

            const resp = await fetch(`${this.apiBase}/api/data`, { headers }).catch(() => null);
            if (resp && resp.ok) {
                this.serverAvailable = true;
                const data = await resp.json();
                console.log('Connected to Zaakir Server. Syncing data...');

                const localKeys = Object.keys(localStorage).filter(k =>
                    k.startsWith('al_awal_') ||
                    k.startsWith('zaakir_') ||
                    k.startsWith('sys_') ||
                    k.startsWith('school_') ||
                    k === 'active_school_id' ||
                    k.includes('_')
                );
                if (Object.keys(data.storage).length === 0 && localKeys.length > 0) {
                    const dump = {};
                    localKeys.forEach(k => dump[k] = localStorage.getItem(k));
                    
                    const saveHeaders = { 'Content-Type': 'application/json' };
                    if (token) {
                        saveHeaders['Authorization'] = `Bearer ${token}`;
                    }
                    await fetch(`${this.apiBase}/api/save-all`, {
                        method: 'POST',
                        headers: saveHeaders,
                        body: JSON.stringify({ storage: dump })
                    }).catch(e => console.error('Initial sync failed:', e));
                }

                Object.keys(data.storage).forEach(k => {
                    const incoming = data.storage[k];
                    if (k.includes('students') || k.includes('staff')) {
                        const localVal = localStorage.getItem(k);
                        if (localVal) {
                            try {
                                const pLocal = JSON.parse(localVal);
                                const pInc = JSON.parse(incoming || '[]');
                                if (Array.isArray(pLocal) && pLocal.length > 0 && Array.isArray(pInc) && pInc.length === 0) {
                                    return; // Never overwrite populated local student/staff with empty incoming!
                                }
                            } catch(e) {}
                        }
                    }
                    localStorage.setItem(k, incoming);
                });

                this.refreshState();
                return true;
            }
        } catch (e) {
            console.log('Zaakir Server not detected at ' + this.apiBase + '. Using LocalStorage only.');
        }
        return false;
    },

    initSchool(schoolId) {
        this.activeSchoolId = schoolId;
        localStorage.setItem('active_school_id', schoolId);

        const pre = schoolId + '_';

        this.state.user = JSON.parse(sessionStorage.getItem('system_user')) || JSON.parse(sessionStorage.getItem(pre + 'user')) || null;
        this.state.students = JSON.parse(localStorage.getItem(pre + 'students')) || [];
        this.state.enquiries = JSON.parse(localStorage.getItem(pre + 'enquiries')) || [];
        this.state.timetable = JSON.parse(localStorage.getItem(pre + 'timetable')) || [];
        this.state.fees = JSON.parse(localStorage.getItem(pre + 'fees')) || [];
        this.state.attendance = JSON.parse(localStorage.getItem(pre + 'attendance')) || [];
        this.state.vehicles = JSON.parse(localStorage.getItem(pre + 'vehicles')) || [];
        this.state.routes = JSON.parse(localStorage.getItem(pre + 'routes')) || [];
        this.state.books = JSON.parse(localStorage.getItem(pre + 'books')) || [];
        this.state.borrowedBooks = JSON.parse(localStorage.getItem(pre + 'borrowedBooks')) || [];
        this.state.classes = JSON.parse(localStorage.getItem(pre + 'classes')) || [];
        this.state.subjects = JSON.parse(localStorage.getItem(pre + 'subjects')) || [];
        this.state.examResults = JSON.parse(localStorage.getItem(pre + 'examResults')) || [];
        this.state.staffAttendance = JSON.parse(localStorage.getItem(pre + 'staffAttendance')) || [];
        this.state.hrLeaves = JSON.parse(localStorage.getItem(pre + 'hrLeaves')) || [];
        this.state.hrAttendances = JSON.parse(localStorage.getItem(pre + 'hrAttendances')) || [];
        this.state.hrPayrollSetups = JSON.parse(localStorage.getItem(pre + 'hrPayrollSetups')) || [];
        this.state.hrPayruns = JSON.parse(localStorage.getItem(pre + 'hrPayruns')) || [];
        this.state.votes = JSON.parse(localStorage.getItem(pre + 'votes')) || [];
        this.state.candidates = JSON.parse(localStorage.getItem(pre + 'candidates')) || [];
        this.state.positions = JSON.parse(localStorage.getItem(pre + 'positions')) || [];
        this.state.competitions = JSON.parse(localStorage.getItem(pre + 'competitions')) || [];
        this.state.competitionRegistrations = JSON.parse(localStorage.getItem(pre + 'competitionRegistrations')) || [];
        this.state.competitionAnnouncements = JSON.parse(localStorage.getItem(pre + 'competitionAnnouncements')) || [];
        this.state.competitionSettings = JSON.parse(localStorage.getItem(pre + 'competitionSettings')) || { overallTitle: 'CHAMPION OVERALL' };
        this.state.examConfigs = JSON.parse(localStorage.getItem(pre + 'examConfigs')) || [];
        this.state.diaries = JSON.parse(localStorage.getItem(pre + 'diaries')) || [];
        this.state.timetableConfigs = JSON.parse(localStorage.getItem(pre + 'timetableConfigs')) || {};

        this.systemSettings = JSON.parse(localStorage.getItem('sys_settings')) || this.state.systemSettings;
        this.initSchoolData(pre);
    },

    refreshState() {
        this.systemSchools = JSON.parse(localStorage.getItem('zaakir_schools')) || this.systemSchools;
        this.activeSchoolId = localStorage.getItem('active_school_id') || 'school_1';
        this.initSchool(this.activeSchoolId);
    },

    initSchoolData(pre) {
        this.state.staff = JSON.parse(localStorage.getItem(pre + 'staff')) || [];
        this.state.enquiries = JSON.parse(localStorage.getItem(pre + 'enquiries')) || [];
        this.state.timetable = JSON.parse(localStorage.getItem(pre + 'timetable')) || [];
        this.state.fees = JSON.parse(localStorage.getItem(pre + 'fees')) || [];
        this.state.attendance = JSON.parse(localStorage.getItem(pre + 'attendance')) || [];
        this.state.vehicles = JSON.parse(localStorage.getItem(pre + 'vehicles')) || [];
        this.state.routes = JSON.parse(localStorage.getItem(pre + 'routes')) || [];
        this.state.books = JSON.parse(localStorage.getItem(pre + 'books')) || [];
        this.state.borrowedBooks = JSON.parse(localStorage.getItem(pre + 'borrowedBooks')) || [];
        this.state.classes = JSON.parse(localStorage.getItem(pre + 'classes')) || [
            { id: 1, name: 'Fasalka 1aad', sections: ['A'] },
            { id: 2, name: 'Fasalka 2aad', sections: ['A'] },
            { id: 3, name: 'Fasalka 3aad', sections: ['A'] },
            { id: 4, name: 'Fasalka 4aad', sections: ['A'] },
            { id: 5, name: 'Fasalka 5aad', sections: ['A'] },
            { id: 6, name: 'Fasalka 6aad', sections: ['A'] },
            { id: 7, name: 'Fasalka 7aad', sections: ['A'] },
            { id: 8, name: 'Fasalka 8aad', sections: ['A'] },
            { id: 9, name: 'Form One', sections: ['A'] },
            { id: 10, name: 'Form Two', sections: ['A'] },
            { id: 11, name: 'Form Three', sections: ['A'] },
            { id: 12, name: 'Form Four', sections: ['A'] }
        ];

        let savedSubjects = JSON.parse(localStorage.getItem(pre + 'subjects')) || [];
        this.state.subjects = savedSubjects.map(s => ({ ...s, level: s.level || 'Both' }));
        this.state.examResults = JSON.parse(localStorage.getItem(pre + 'examResults')) || [];
        this.state.timetableConfigs = JSON.parse(localStorage.getItem(pre + 'timetableConfigs')) || {
            Primary: {
                morningSlots: ['07:30 - 08:15', '08:15 - 09:00', '09:00 - 09:45', 'BREAK', '10:15 - 11:00', '11:00 - 11:45', '11:45 - 12:30'],
                afternoonSlots: ['01:30 - 02:15', '02:15 - 03:00', 'BREAK', '03:15 - 04:00']
            },
            Secondary: {
                morningSlots: ['07:30 - 08:15', '08:15 - 09:00', '09:00 - 09:45', 'BREAK', '10:15 - 11:00', '11:00 - 11:45', '11:45 - 12:30', '12:30 - 01:15'],
                afternoonSlots: ['01:30 - 02:15', '02:15 - 03:00', 'BREAK', '03:15 - 04:00', '04:00 - 04:45']
            }
        };
        this.state.staffAttendance = JSON.parse(localStorage.getItem(pre + 'staffAttendance')) || [];
        this.state.examConfigs = JSON.parse(localStorage.getItem(pre + 'examConfigs')) || [];
        this.state.diaries = JSON.parse(localStorage.getItem(pre + 'diaries')) || [];
    },

    save(key, data) {
        this.state[key] = data;
        const storageKey = `${this.activeSchoolId}_${key}`;
        const jsonData = JSON.stringify(data);
        if (key === 'user') {
            sessionStorage.setItem(storageKey, jsonData);
        } else {
            localStorage.setItem(storageKey, jsonData);
        }

        if (this.serverAvailable) {
            const token = sessionStorage.getItem('sys_session_token');
            const headers = { 'Content-Type': 'application/json' };
            if (token) {
                headers['Authorization'] = `Bearer ${token}`;
            }
            fetch(`${this.apiBase}/api/save`, {
                method: 'POST',
                headers,
                body: JSON.stringify({ key: storageKey, data: jsonData })
            }).catch(err => console.error('Server sync failed:', err));
        }
    },

    saveGlobal(key, data) {
        const jsonData = JSON.stringify(data);
        localStorage.setItem(key, jsonData);
        if (this.serverAvailable) {
            const token = sessionStorage.getItem('sys_session_token');
            const headers = { 'Content-Type': 'application/json' };
            if (token) {
                headers['Authorization'] = `Bearer ${token}`;
            }
            fetch(`${this.apiBase}/api/save`, {
                method: 'POST',
                headers,
                body: JSON.stringify({ key, data: jsonData })
            }).catch(err => console.error('Server sync failed:', err));
        }
    },

    async login(username, password, role) {
        if (this.serverAvailable) {
            try {
                let targetSchoolId = this.activeSchoolId;
                if (role !== 'superadmin') {
                    let foundSch = this.systemSchools.find(s => s.adminUsername === username && s.adminPassword === password);
                    if (!foundSch) {
                        for (const s of this.systemSchools) {
                            const pre = s.id + '_';
                            const staff = JSON.parse(localStorage.getItem(pre + 'staff')) || [];
                            if (staff.find(u => u.username === username && u.password === password && u.role.toLowerCase() === role.toLowerCase())) {
                                foundSch = s;
                                break;
                            }
                        }
                    }
                    if (foundSch) {
                        targetSchoolId = foundSch.id;
                    }
                }

                const resp = await fetch(`${this.apiBase}/api/auth/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username, password, role, schoolId: targetSchoolId })
                });

                if (resp.ok) {
                    const result = await resp.json();
                    if (result.status === 'success') {
                        sessionStorage.setItem('sys_session_token', result.token);
                        
                        if (targetSchoolId && targetSchoolId !== 'global') {
                            this.activeSchoolId = targetSchoolId;
                            localStorage.setItem('active_school_id', targetSchoolId);
                        }

                        await this.initServer();

                        const user = result.user;
                        const userModel = {
                            id: user.id || 0,
                            username: user.username,
                            name: user.name || user.username,
                            role: user.role.toLowerCase(),
                            fullData: user
                        };

                        this.save('user', userModel);
                        return userModel;
                    }
                } else {
                    const errData = await resp.json().catch(() => null);
                    if (errData && errData.error) {
                        alert(errData.error);
                        return null;
                    }
                }
            } catch (err) {
                console.error('Server authentication failed, using local fallback:', err);
            }
        }

        if (role === 'superadmin' && username === 'super' && password === 'admin') {
            const superUser = { id: 0, username: 'super', name: 'Main Developer', role: 'superadmin' };
            sessionStorage.setItem('system_user', JSON.stringify(superUser));
            this.state.user = superUser;
            return superUser;
        }

        let foundSchool = null;
        if (role === 'admin') {
            foundSchool = this.systemSchools.find(s => s.adminUsername === username && s.adminPassword === password);
        } else {
            for (const s of this.systemSchools) {
                const pre = s.id + '_';
                const staff = JSON.parse(localStorage.getItem(pre + 'staff')) || [];
                if (staff.find(u => u.username === username && u.password === password && u.role.toLowerCase() === role.toLowerCase())) {
                    foundSchool = s;
                    break;
                }
            }
        }

        if (foundSchool) {
            const status = (foundSchool.status || '').toLowerCase();
            const isInactive = status === 'inactive' || status === 'disabled' || status === 'suspended' || status === 'blocked' || foundSchool.active === false;
            if (isInactive && role !== 'superadmin') {
                alert(`Digniin: Iskuulkan (${foundSchool.name}) waa mid 'Inactive' ah oo la hakiyay. Fadlan la xiriir maamulka sare. (School is currently inactive)`);
                return null;
            }

            this.initSchool(foundSchool.id);
            const school = foundSchool;
            let userFound = null;
            if (role === 'admin') {
                userFound = { id: 'admin_' + school.id, username: username, name: school.name + ' Admin', role: 'admin' };
            } else {
                userFound = this.state.staff.find(u => u.username === username && u.password === password && u.role.toLowerCase() === role.toLowerCase());
            }

            if (userFound) {
                const user = {
                    id: userFound.id,
                    username: userFound.username,
                    name: userFound.name,
                    role: role.toLowerCase(),
                    fullData: userFound
                };
                this.save('user', user);
                return user;
            }
        }
        return null;
    },

    logout() {
        if (this.state.user && this.state.user.role === 'superadmin') {
            sessionStorage.removeItem('system_user');
        } else {
            sessionStorage.removeItem(`${this.activeSchoolId}_user`);
        }
        this.state.user = null;
    },

    getTeacherClasses(teacherName) {
        const staff = (this.state.staff || []).find(s => s.name === teacherName);
        const assignedClasses = staff && staff.classes ? staff.classes : [];
        const timetable = this.state.timetable || [];
        const classes = new Set(assignedClasses || []);
        timetable.forEach(t => {
            if (t.teacher === teacherName) classes.add(t.className);
        });
        if (classes.size === 0) this.state.classes.forEach(c => classes.add(c.name));
        return Array.from(classes);
    },

    getTeacherSubjects(teacherName) {
        return this.state.subjects.filter(s => s.teacher === teacherName);
    },

    saveAttendance(date, className, records, period = null, time = null, subject = null, teacherName = null, createdAt = null) {
        const attendance = [...(this.state.attendance || [])];
        const now = new Date();
        const formattedTime = time || now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const recordCreatedAt = createdAt || now.toISOString();
        const currentTeacher = teacherName || (this.state.user ? (this.state.user.name || this.state.user.username) : 'Macallin');

        const index = attendance.findIndex(a => a.date === date && a.className === className && (!period || a.period === period));
        if (index > -1) {
            attendance[index].records = records;
            if (period) attendance[index].period = period;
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

    saveDiary(diaryData) {
        const diaries = [...(this.state.diaries || [])];
        diaries.push({ ...diaryData, id: Date.now() });
        this.save('diaries', diaries);
    },

    saveExamResult(result) {
        const results = [...(this.state.examResults || [])];
        const idx = results.findIndex(r => r.studentId == result.studentId && r.subjectId == result.subjectId && r.term == result.term);
        if (idx > -1) results[idx] = { ...results[idx], ...result };
        else results.push({ ...result, id: Date.now() });
        this.save('examResults', results);
    }
};

const Utils = {
    compressImage(dataUrl, maxWidth = 400, maxHeight = 400, quality = 0.7) {
        return new Promise((resolve) => {
            if (!dataUrl || !dataUrl.startsWith('data:image')) return resolve(dataUrl);
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                let width = img.width;
                let height = img.height;
                if (width > height) {
                    if (width > maxWidth) { height *= maxWidth / width; width = maxWidth; }
                } else {
                    if (height > maxHeight) { width *= maxHeight / height; height = maxHeight; }
                }
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);
                resolve(canvas.toDataURL('image/jpeg', quality));
            };
            img.onerror = () => resolve(dataUrl);
            img.src = dataUrl;
        });
    },

    generateSchoolLogo(name, school, size = 85, fontSize = 2.5) {
        if (school?.logoUrl && school.logoUrl !== 'assets/logo.png') {
            return `<img src="${school.logoUrl}" onerror="this.onerror=null; this.src='./assets/branding/alawal_logo_crest.png';" alt="${name}" style="width: ${size}px; height: ${size}px; object-fit: contain; background: white; border-radius: 12px; padding: 5px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1);">`;
        }
        const initials = name ? name.split(' ').filter(n => n.length > 0).map(n => n[0]).join('').substring(0, 2).toUpperCase() : 'S';
        const colors = ['#FF9800', '#00A8E8', '#10B981', '#6366F1', '#EC4899', '#EF4444'];
        const colorIndex = name ? name.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) % colors.length : 0;
        const bgColor = colors[colorIndex];
        return `
            <div style="width: ${size}px; height: ${size}px; background: ${bgColor}; display: flex; align-items: center; justify-content: center; border-radius: 12px; color: white; font-size: ${fontSize}rem; font-weight: 900; box-shadow: 0 4px 10px rgba(0,0,0,0.15); border: 2px solid rgba(255,255,255,0.8); flex-shrink: 0;">
                ${initials}
            </div>`;
    }
};

window.Store = Store;
window.Utils = Utils;

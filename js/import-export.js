
/**
 * ====================================================================
 * ZAAKIR SYSTEM — Smart Data Import & Export System
 * Version: 2.0.0
 * Handles: Student Import/Export, Exam Results Import/Export,
 *          Result Archive, Attendance Export, Audit Logging
 * ====================================================================
 */

const SmartImportExport = {

    // ================================================================
    // FILE PARSING — Excel & CSV via SheetJS
    // ================================================================
    parseFile(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const data = new Uint8Array(e.target.result);
                    const workbook = XLSX.read(data, { type: 'array', raw: false, cellDates: true });
                    const sheet = workbook.Sheets[workbook.SheetNames[0]];
                    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
                    resolve(rows);
                } catch (err) {
                    reject(new Error('Faylka waa khaldanaa ama la taageerin karo. Fadlan isticmaal Excel (.xlsx) ama CSV (.csv). (' + err.message + ')'));
                }
            };
            reader.onerror = () => reject(new Error('Khalad dhacay inta la akhriyay faylka.'));
            reader.readAsArrayBuffer(file);
        });
    },

    // Normalise column headers (case-insensitive, trimmed)
    normaliseRow(row) {
        const out = {};
        for (const key in row) {
            out[key.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '')] = (row[key] !== undefined && row[key] !== null) ? String(row[key]).trim() : '';
        }
        return out;
    },

    // ================================================================
    // STUDENT IMPORT
    // ================================================================
    // Accepted column aliases
    studentFieldMap: {
        name:           ['name', 'full_name', 'student_name', 'magaca', 'student'],
        admissionNo:    ['admission_no', 'admission_number', 'admno', 'adm_no', 'admission'],
        studentId:      ['student_id', 'id', 'reg_no', 'regno'],
        className:      ['class', 'class_name', 'fasal'],
        section:        ['section', 'qeybta', 'sec'],
        academicYear:   ['academic_year', 'year', 'sanad_dugsiyeed'],
        gender:         ['gender', 'jinsiga', 'sex'],
        dob:            ['dob', 'date_of_birth', 'birthday'],
        phone:          ['phone', 'phone_number', 'mobile', 'taleefanka'],
        parentName:     ['parent_name', 'guardian', 'waalidka'],
        parentPhone:    ['parent_phone', 'guardian_phone', 'waalid_phone'],
        address:        ['address', 'cinwaanka'],
        hallNo:         ['hall_no', 'hall_number', 'fadhiga'],
        username:       ['username', 'magaca_isticmaaleyaha'],
        password:       ['password', 'sirta'],
        status:         ['status', 'xaalad'],
    },

    resolveField(row, fieldKey) {
        const aliases = this.studentFieldMap[fieldKey] || [fieldKey];
        for (const alias of aliases) {
            if (row[alias] !== undefined && row[alias] !== '') return row[alias];
        }
        return '';
    },

    validateStudentRow(row, idx) {
        const errors = [];
        const name = this.resolveField(row, 'name');
        const className = this.resolveField(row, 'className');
        if (!name) errors.push(`Safka ${idx + 1}: Magaca ardayga waa loo baahan yahay.`);
        if (!className) errors.push(`Safka ${idx + 1}: Fasalka (Class) waa loo baahan yahay.`);
        return errors;
    },

    processStudentImport(rawRows) {
        const results = { created: 0, updated: 0, errors: [], skipped: 0 };
        const existing = Store.state.students || [];
        const updatedStudents = [...existing];

        rawRows.forEach((raw, i) => {
            const row = this.normaliseRow(raw);
            const errs = this.validateStudentRow(row, i);
            if (errs.length) { results.errors.push(...errs); return; }

            const name        = this.resolveField(row, 'name');
            const admissionNo = this.resolveField(row, 'admissionNo');
            const studentId   = this.resolveField(row, 'studentId');
            const className   = this.resolveField(row, 'className');
            const section     = this.resolveField(row, 'section') || 'A';
            const academicYear= this.resolveField(row, 'academicYear') || new Date().getFullYear().toString();
            const gender      = this.resolveField(row, 'gender') || '';
            const dob         = this.resolveField(row, 'dob') || '';
            const phone       = this.resolveField(row, 'phone') || '';
            const parentName  = this.resolveField(row, 'parentName') || '';
            const parentPhone = this.resolveField(row, 'parentPhone') || '';
            const address     = this.resolveField(row, 'address') || '';
            const hallNo      = this.resolveField(row, 'hallNo') || '';
            const username    = this.resolveField(row, 'username') || admissionNo || ('std_' + Date.now() + i);
            const password    = this.resolveField(row, 'password') || Math.random().toString(36).slice(2, 10) + 'A1';
            const status      = this.resolveField(row, 'status') || 'Active';

            // Match existing student (prevent duplicate creation on re-import)
            const normTxt = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
            const normDig = (v) => String(v || '').replace(/\D/g, '');
            const cName = normTxt(name);
            const cClass = normTxt(className);
            const cSection = normTxt(section || 'A');
            const cUser = normTxt(username);
            const cPhone = normDig(phone || parentPhone);
            let matchIdx = -1;
            if (admissionNo) matchIdx = updatedStudents.findIndex(s => s.admissionNo && s.admissionNo === admissionNo);
            if (matchIdx === -1 && studentId) matchIdx = updatedStudents.findIndex(s => s.id && String(s.id) === String(studentId));
            if (matchIdx === -1 && hallNo) matchIdx = updatedStudents.findIndex(s => s.hallNo && s.hallNo === hallNo);
            if (matchIdx === -1 && cUser) matchIdx = updatedStudents.findIndex(s => normTxt(s.username) === cUser);
            if (matchIdx === -1 && cName) {
                matchIdx = updatedStudents.findIndex(s => {
                    if (normTxt(s.full_name || s.name) !== cName) return false;
                    const sClass = normTxt(s.class_name || s.class);
                    const sSec = normTxt(s.section_id || s.section || 'A');
                    const sPhone = normDig(s.phone || s.contact || s.parent_phone || s.parentPhone);
                    const sameDob = dob && s.dob && String(dob).trim() === String(s.dob).trim();
                    const samePhone = cPhone.length >= 6 && sPhone.length >= 6 && cPhone === sPhone;
                    return sameDob || samePhone || (cClass && sClass === cClass && cSection === sSec);
                });
            }

            if (matchIdx > -1) {
                // Update existing
                updatedStudents[matchIdx] = {
                    ...updatedStudents[matchIdx],
                    name, class: className, section, academicYear, gender, dob,
                    phone, parentName, parentPhone, address, hallNo, status,
                    updatedAt: new Date().toISOString(),
                    admissionNo: admissionNo || updatedStudents[matchIdx].admissionNo,
                };
                results.updated++;
            } else {
                // Create new
                updatedStudents.push({
                    id: Date.now() + i,
                    name, class: className, section, academicYear, gender, dob,
                    phone, parentName, parentPhone, address, hallNo, username, password, status,
                    admissionNo: admissionNo || ('ADM-' + (Date.now() + i)),
                    role: 'student',
                    createdAt: new Date().toISOString(),
                });
                results.created++;
            }
        });

        if (!results.errors.length || results.created > 0 || results.updated > 0) {
            Store.save('students', updatedStudents);
            Store.state.students = updatedStudents;
            Store.logAction('BULK_IMPORT', 'Students', `Imported ${results.created} new, updated ${results.updated} students`);
        }
        return results;
    },

    // ================================================================
    // EXAM RESULT IMPORT
    // ================================================================
    resultFieldMap: {
        studentId:    ['student_id', 'id', 'studentid'],
        admissionNo:  ['admission_no', 'adm_no', 'admission_number', 'admno'],
        hallNo:       ['hall_no', 'hall_number', 'fadhiga'],
        studentName:  ['student_name', 'name', 'magaca'],
        subject:      ['subject', 'maadada', 'subject_name'],
        subjectId:    ['subject_id', 'subid'],
        score:        ['score', 'marks', 'marks_obtained', 'points', 'dhibco'],
        maxMarks:     ['max_marks', 'total_marks', 'max', 'out_of'],
        term:         ['term', 'xilliga'],
        examType:     ['exam_type', 'exam', 'nooca_imtixaanka'],
        academicYear: ['academic_year', 'year', 'sanad'],
        className:    ['class', 'class_name', 'fasal'],
        section:      ['section', 'qeybta'],
    },

    resolveResultField(row, fieldKey) {
        const aliases = this.resultFieldMap[fieldKey] || [fieldKey];
        for (const alias of aliases) {
            if (row[alias] !== undefined && row[alias] !== '') return row[alias];
        }
        return '';
    },

    validateResultRow(row, idx) {
        const errors = [];
        const idVal = this.resolveResultField(row, 'studentId') ||
                      this.resolveResultField(row, 'admissionNo') ||
                      this.resolveResultField(row, 'hallNo') ||
                      this.resolveResultField(row, 'studentName');
        if (!idVal) errors.push(`Safka ${idx + 1}: Aqoonsiga ardayga (Student ID / Adm No / Hall No) waa loo baahan yahay.`);
        const score = this.resolveResultField(row, 'score');
        if (score !== '' && isNaN(Number(score))) errors.push(`Safka ${idx + 1}: Dhibcaha (Score) waa inuu ahaado nambar.`);
        return errors;
    },

    resolveStudent(row) {
        const students = Store.state.students || [];
        const sid   = this.resolveResultField(row, 'studentId');
        const adm   = this.resolveResultField(row, 'admissionNo');
        const hall  = this.resolveResultField(row, 'hallNo');
        const sname = this.resolveResultField(row, 'studentName');
        if (sid)   { const m = students.find(s => String(s.id) === String(sid)); if (m) return m; }
        if (adm)   { const m = students.find(s => s.admissionNo === adm); if (m) return m; }
        if (hall)  { const m = students.find(s => s.hallNo === hall); if (m) return m; }
        if (sname) { const m = students.find(s => s.name && s.name.toLowerCase() === sname.toLowerCase()); if (m) return m; }
        return null;
    },

    resolveSubjectId(subjectName, className) {
        if (!subjectName) return null;
        const subjects = Store.state.subjects || [];
        const match = subjects.find(s =>
            s.name && s.name.toLowerCase() === subjectName.toLowerCase() &&
            (!className || s.class === className || !s.class)
        ) || subjects.find(s => s.name && s.name.toLowerCase() === subjectName.toLowerCase());
        return match ? match.id : null;
    },

    getGradePoint(grade) {
        const gp = { 'A+': 4.0, 'A': 4.0, 'A-': 3.7, 'B+': 3.3, 'B': 3.0, 'B-': 2.7,
                     'C+': 2.3, 'C': 2.0, 'C-': 1.7, 'D+': 1.3, 'D': 1.0, 'D-': 0.7,
                     'E+': 0.5, 'E': 0.3, 'E-': 0.1, 'F+': 0.0, 'F': 0.0, 'F-': 0.0 };
        return gp[grade] !== undefined ? gp[grade] : 0;
    },

    processResultImport(rawRows, contextOverrides = {}) {
        const results = { created: 0, updated: 0, errors: [], notFound: [], skipped: 0 };
        const existing = [...(Store.state.examResults || [])];

        const metaKeys = new Set([
            'studentid', 'student_id', 'id', 'admissionno', 'admission_no', 'admno', 'admission_number', 'admission',
            'hallno', 'hall_no', 'hall_number', 'fadhiga', 'studentname', 'student_name', 'name', 'magaca', 'student',
            'class', 'classname', 'class_name', 'fasal', 'section', 'qeybta', 'sec',
            'term', 'xilliga', 'examtype', 'exam_type', 'exam', 'nooca_imtixaanka',
            'academicyear', 'academic_year', 'year', 'sanad_dugsiyeed', 'sanad',
            'maxmarks', 'max_marks', 'total_marks', 'max', 'out_of', 'subject', 'maadada', 'subject_name', 'score', 'marks', 'marks_obtained', 'points', 'dhibco'
        ]);

        // Expand wide matrix rows (1 student row with multiple subject columns -> N result rows)
        const expandedRows = [];
        rawRows.forEach((raw) => {
            const normalised = this.normaliseRow(raw);
            const hasExplicitSubject = this.resolveResultField(normalised, 'subject') !== '';

            if (hasExplicitSubject) {
                expandedRows.push(raw);
            } else {
                let foundSubjectCols = 0;
                for (const key in raw) {
                    const normKey = key.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
                    if (!metaKeys.has(normKey) && raw[key] !== '' && raw[key] !== undefined && raw[key] !== null) {
                        const valNum = Number(raw[key]);
                        if (!isNaN(valNum)) {
                            foundSubjectCols++;
                            expandedRows.push({
                                ...raw,
                                Subject: key.trim(),
                                Score: valNum
                            });
                        }
                    }
                }
                if (foundSubjectCols === 0) {
                    expandedRows.push(raw);
                }
            }
        });

        // Group rows by student+term+class+examType for rank calculation later
        const rowsToProcess = [];

        expandedRows.forEach((raw, i) => {
            const row = this.normaliseRow(raw);
            const errs = this.validateResultRow(row, i);
            if (errs.length) { results.errors.push(...errs); return; }

            const student = this.resolveStudent(row);
            if (!student) {
                const id = this.resolveResultField(row, 'studentId') ||
                           this.resolveResultField(row, 'admissionNo') ||
                           this.resolveResultField(row, 'hallNo') ||
                           this.resolveResultField(row, 'studentName');
                results.notFound.push(`Safka ${i + 1}: Ardayga lama helin — "${id}"`);
                return;
            }

            const subjectName = this.resolveResultField(row, 'subject');
            const subjectId   = this.resolveResultField(row, 'subjectId') || this.resolveSubjectId(subjectName, student.class);
            const score       = parseFloat(this.resolveResultField(row, 'score') || 0);

            // Context Overrides take precedence if row value is empty
            const maxMarks    = parseFloat(this.resolveResultField(row, 'maxMarks') || contextOverrides.maxMarks || 100);
            const term        = this.resolveResultField(row, 'term') || contextOverrides.term || 'Term 1';
            const examType    = this.resolveResultField(row, 'examType') || contextOverrides.examType || 'Monthly 1';
            const academicYear= this.resolveResultField(row, 'academicYear') || contextOverrides.academicYear || new Date().getFullYear().toString();
            const className   = this.resolveResultField(row, 'className') || contextOverrides.className || student.class || 'Grade 1';
            const section     = this.resolveResultField(row, 'section') || student.section || 'A';

            const percentage  = maxMarks > 0 ? parseFloat(((score / maxMarks) * 100).toFixed(2)) : 0;
            const grade       = App.getGrade ? App.getGrade(percentage) : this._localGrade(percentage);
            const gradePoint  = this.getGradePoint(grade);
            const passed      = percentage >= 40;

            rowsToProcess.push({
                studentId: String(student.id),
                admissionNo: student.admissionNo || '',
                hallNo: student.hallNo || '',
                studentName: student.name,
                className,
                section,
                subjectId: subjectId || ('sub_' + (subjectName || 'unknown').replace(/\s/g, '_')),
                subjectName: subjectName || '',
                score,
                maxMarks,
                percentage,
                grade,
                gradePoint,
                passed,
                term,
                examType,
                academicYear,
            });
        });

        // Calculate Rank per class+section+subject+term
        const groupKey = (r) => `${r.className}||${r.section}||${r.subjectId}||${r.term}||${r.examType}`;
        const groups = {};
        rowsToProcess.forEach(r => {
            const k = groupKey(r);
            if (!groups[k]) groups[k] = [];
            groups[k].push(r);
        });
        Object.values(groups).forEach(grp => {
            grp.sort((a, b) => b.percentage - a.percentage);
            grp.forEach((r, idx) => { r.rank = idx + 1; });
        });

        // Upsert into existing results
        rowsToProcess.forEach(r => {
            const matchIdx = existing.findIndex(e =>
                String(e.studentId) === String(r.studentId) &&
                e.subjectId == r.subjectId &&
                e.term === r.term &&
                e.examType === r.examType &&
                e.academicYear === r.academicYear
            );
            const remarks = r.passed
                ? (r.percentage >= 80 ? 'Excellent' : r.percentage >= 60 ? 'Good' : 'Pass')
                : 'Fail';

            const entry = {
                id: matchIdx > -1 ? existing[matchIdx].id : ('res_' + Date.now() + Math.random()),
                studentId: r.studentId,
                admissionNo: r.admissionNo,
                hallNo: r.hallNo,
                studentName: r.studentName,
                className: r.className,
                section: r.section,
                subjectId: r.subjectId,
                subjectName: r.subjectName,
                score: r.score,
                maxMarks: r.maxMarks,
                percentage: r.percentage,
                grade: r.grade,
                gradePoint: r.gradePoint,
                rank: r.rank,
                passed: r.passed,
                remarks,
                term: r.term,
                examType: r.examType,
                academicYear: r.academicYear,
                date: new Date().toISOString().split('T')[0],
                importedAt: new Date().toISOString(),
            };

            if (matchIdx > -1) { existing[matchIdx] = entry; results.updated++; }
            else { existing.push(entry); results.created++; }
        });

        if (results.created > 0 || results.updated > 0) {
            Store.save('examResults', existing);
            Store.state.examResults = existing;
            Store.logAction('BULK_IMPORT', 'ExamResults', `Imported ${results.created} new, updated ${results.updated} exam results`);
        }
        return results;
    },

    _localGrade(p) {
        if (p >= 95) return 'A+'; if (p >= 90) return 'A'; if (p >= 85) return 'A-';
        if (p >= 80) return 'B+'; if (p >= 75) return 'B'; if (p >= 70) return 'B-';
        if (p >= 65) return 'C+'; if (p >= 60) return 'C'; if (p >= 55) return 'C-';
        if (p >= 50) return 'D+'; if (p >= 45) return 'D'; if (p >= 40) return 'D-';
        if (p >= 35) return 'E+'; if (p >= 30) return 'E'; if (p >= 25) return 'E-';
        return 'F';
    },

    // ================================================================
    // RESULT ARCHIVE
    // ================================================================
    archiveResults(params) {
        // params: { academicYear, term, examType, className, section, label }
        const existing = Store.state.examResults || [];
        let toArchive = existing.filter(r => {
            if (params.academicYear && r.academicYear !== params.academicYear) return false;
            if (params.term && r.term !== params.term) return false;
            if (params.examType && r.examType !== params.examType) return false;
            if (params.className && r.className !== params.className) return false;
            if (params.section && r.section !== params.section) return false;
            return true;
        });

        if (!toArchive.length) return { archived: 0, error: 'Ma jiraan natiijooyin la arshiifay (ama xaaladda doorashaduhu ma waafaqin).' };

        const archived = Store.state.archivedResults || [];
        const archiveId = 'arch_' + Date.now();
        const archiveEntry = {
            id: archiveId,
            label: params.label || `${params.academicYear || ''} ${params.term || ''} ${params.examType || ''}`.trim(),
            academicYear: params.academicYear || '',
            term: params.term || '',
            examType: params.examType || '',
            className: params.className || '',
            section: params.section || '',
            count: toArchive.length,
            archivedAt: new Date().toISOString(),
            archivedBy: (Store.state.user || {}).username || 'Admin',
            results: toArchive,
        };

        archived.push(archiveEntry);
        Store.save('archivedResults', archived);
        Store.state.archivedResults = archived;
        Store.logAction('ARCHIVE_RESULTS', 'ResultArchive', `Archived ${toArchive.length} results: ${archiveEntry.label}`, null, archiveEntry.label);
        return { archived: toArchive.length };
    },

    // ================================================================
    // EXPORT UTILITIES
    // ================================================================
    exportToCSV(data, filename, headers) {
        if (!data || !data.length) { alert('Ma jiraan xog la dhoofin karo.'); return; }
        const cols = headers || Object.keys(data[0]);
        const header = cols.join(',');
        const rows = data.map(row =>
            cols.map(col => {
                const val = (row[col] !== undefined && row[col] !== null) ? String(row[col]) : '';
                return val.includes(',') || val.includes('"') || val.includes('\n')
                    ? '"' + val.replace(/"/g, '""') + '"'
                    : val;
            }).join(',')
        );
        const csv = [header, ...rows].join('\n');
        const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = (filename || 'export') + '.csv';
        document.body.appendChild(a); a.click();
        document.body.removeChild(a); URL.revokeObjectURL(url);
        Store.logAction('EXPORT_CSV', 'DataExport', `Exported ${data.length} records to ${filename}.csv`);
    },

    exportToExcel(data, filename, headers, sheetName) {
        if (!data || !data.length) { alert('Ma jiraan xog la dhoofin karo.'); return; }
        if (typeof XLSX === 'undefined') { alert('SheetJS library lama helin. Fadlan xidh oo dib u fur bogga.'); return; }
        const cols = headers || Object.keys(data[0]);
        const wsData = [cols, ...data.map(row => cols.map(c => row[c] !== undefined ? row[c] : ''))];
        const ws = XLSX.utils.aoa_to_sheet(wsData);

        // Style the header row (set widths)
        ws['!cols'] = cols.map(() => ({ wch: 18 }));

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, sheetName || 'Sheet1');
        XLSX.writeFile(wb, (filename || 'export') + '.xlsx');
        Store.logAction('EXPORT_EXCEL', 'DataExport', `Exported ${data.length} records to ${filename}.xlsx`);
    },

    exportToPDF(data, title, headers) {
        if (!data || !data.length) { alert('Ma jiraan xog la dhoofin karo.'); return; }
        const cols = headers || Object.keys(data[0]);
        const school = Store.state.systemSettings || {};
        const schoolName = school.schoolName || 'Zaakir System';
        const now = new Date().toLocaleDateString();

        const rows = data.map(row =>
            '<tr>' + cols.map(c => `<td style="border:1px solid #ddd;padding:6px 10px;font-size:11px;">${row[c] !== undefined ? row[c] : ''}</td>`).join('') + '</tr>'
        ).join('');

        const html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
            <title>${title}</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 20px; color: #222; }
                h1 { font-size: 18px; margin-bottom: 2px; color: #4f46e5; }
                .meta { font-size: 11px; color: #64748b; margin-bottom: 14px; }
                table { border-collapse: collapse; width: 100%; }
                th { background: #4f46e5; color: white; padding: 8px 10px; text-align: left; font-size: 11px; }
                tr:nth-child(even) { background: #f8fafc; }
                @media print { body { padding: 0; } }
            </style></head><body>
            <h1>${schoolName}</h1>
            <div class="meta">${title} &nbsp;|&nbsp; ${now}</div>
            <table><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
            <script>window.onload = function(){ window.print(); }<\/script>
        </body></html>`;

        const win = window.open('', '_blank');
        win.document.write(html);
        win.document.close();
        Store.logAction('EXPORT_PDF', 'DataExport', `Exported ${data.length} records to PDF: ${title}`);
    },

    // ================================================================
    // STUDENT EXPORT DATA BUILDERS
    // ================================================================
    buildStudentExportData(filter) {
        let students = Store.state.students || [];
        if (filter && filter.className) students = students.filter(s => s.class === filter.className);
        if (filter && filter.section) students = students.filter(s => (s.section || 'A') === filter.section);
        if (filter && filter.academicYear) students = students.filter(s => s.academicYear === filter.academicYear);

        const headers = ['ID', 'AdmissionNo', 'HallNo', 'Name', 'Class', 'Section', 'AcademicYear', 'Gender', 'DOB', 'Phone', 'ParentName', 'ParentPhone', 'Address', 'Status', 'Username'];
        const data = students.map(s => ({
            'ID': s.id || '',
            'AdmissionNo': s.admissionNo || '',
            'HallNo': s.hallNo || '',
            'Name': s.name || '',
            'Class': s.class || '',
            'Section': s.section || 'A',
            'AcademicYear': s.academicYear || '',
            'Gender': s.gender || '',
            'DOB': s.dob || '',
            'Phone': s.phone || '',
            'ParentName': s.parentName || '',
            'ParentPhone': s.parentPhone || '',
            'Address': s.address || '',
            'Status': s.status || 'Active',
            'Username': s.username || '',
        }));
        return { data, headers };
    },

    buildResultExportData(filter) {
        let results = Store.state.examResults || [];
        if (filter && filter.className)   results = results.filter(r => r.className === filter.className);
        if (filter && filter.section)     results = results.filter(r => (r.section || 'A') === filter.section);
        if (filter && filter.term)        results = results.filter(r => r.term === filter.term);
        if (filter && filter.examType)    results = results.filter(r => r.examType === filter.examType);
        if (filter && filter.academicYear)results = results.filter(r => r.academicYear === filter.academicYear);

        const headers = ['StudentID', 'AdmissionNo', 'HallNo', 'StudentName', 'Class', 'Section', 'SubjectName', 'Score', 'MaxMarks', 'Percentage', 'Grade', 'GradePoint', 'Rank', 'Passed', 'Remarks', 'Term', 'ExamType', 'AcademicYear', 'Date'];
        const data = results.map(r => ({
            'StudentID': r.studentId || '',
            'AdmissionNo': r.admissionNo || '',
            'HallNo': r.hallNo || '',
            'StudentName': r.studentName || '',
            'Class': r.className || '',
            'Section': r.section || 'A',
            'SubjectName': r.subjectName || '',
            'Score': r.score !== undefined ? r.score : '',
            'MaxMarks': r.maxMarks || 100,
            'Percentage': r.percentage !== undefined ? r.percentage : '',
            'Grade': r.grade || '',
            'GradePoint': r.gradePoint !== undefined ? r.gradePoint : '',
            'Rank': r.rank || '',
            'Passed': r.passed ? 'Yes' : 'No',
            'Remarks': r.remarks || '',
            'Term': r.term || '',
            'ExamType': r.examType || '',
            'AcademicYear': r.academicYear || '',
            'Date': r.date || '',
        }));
        return { data, headers };
    },

    buildAttendanceExportData(filter) {
        let attendance = Store.state.attendance || [];
        if (filter && filter.className) attendance = attendance.filter(a => a.className === filter.className);
        if (filter && filter.date) attendance = attendance.filter(a => a.date === filter.date);

        const headers = ['Date', 'StudentID', 'StudentName', 'Class', 'Section', 'Status', 'Remarks'];
        const students = Store.state.students || [];
        const data = attendance.map(a => {
            const stu = students.find(s => String(s.id) === String(a.studentId));
            return {
                'Date': a.date || '',
                'StudentID': a.studentId || '',
                'StudentName': stu ? stu.name : (a.studentName || ''),
                'Class': a.className || (stu ? stu.class : ''),
                'Section': a.section || (stu ? stu.section : 'A'),
                'Status': a.status || '',
                'Remarks': a.remarks || '',
            };
        });
        return { data, headers };
    },

    // ================================================================
    // TEMPLATE DOWNLOAD
    // ================================================================
    downloadStudentTemplate() {
        const activeAy = (typeof Store !== 'undefined' && Store.getActiveAcademicYear) ? Store.getActiveAcademicYear() : null;
        const curYear = new Date().getFullYear();
        const currentYearStr = activeAy?.name || `${curYear-1}-${curYear}`;
        const templateData = [
            { Name: 'Faarax Cali', AdmissionNo: 'ADM-001', HallNo: 'H-01', Class: 'Grade 7', Section: 'A', AcademicYear: currentYearStr, Gender: 'Male', DOB: '2010-05-15', Phone: '0612345678', ParentName: 'Cali Maxamed', ParentPhone: '0691234567', Address: 'Mogadishu', Status: 'Active', Username: 'faarax01', Password: '123456' },
        ];
        this.exportToExcel(templateData, 'Student_Import_Template',
            ['Name', 'AdmissionNo', 'HallNo', 'Class', 'Section', 'AcademicYear', 'Gender', 'DOB', 'Phone', 'ParentName', 'ParentPhone', 'Address', 'Status', 'Username', 'Password'],
            'Students');
    },

    downloadResultTemplate() {
        const activeAy = (typeof Store !== 'undefined' && Store.getActiveAcademicYear) ? Store.getActiveAcademicYear() : null;
        const curYear = new Date().getFullYear();
        const currentYearStr = activeAy?.name || `${curYear-1}-${curYear}`;
        const templateData = [
            { StudentID: '1001', AdmissionNo: 'ADM-001', HallNo: 'H-01', StudentName: 'Faarax Cali', Subject: 'Mathematics', Score: 85, MaxMarks: 100, Term: 'Term 1', ExamType: 'Mid-term', AcademicYear: currentYearStr, Class: 'Grade 7', Section: 'A' },
        ];
        this.exportToExcel(templateData, 'ExamResult_Import_Template',
            ['StudentID', 'AdmissionNo', 'HallNo', 'StudentName', 'Subject', 'Score', 'MaxMarks', 'Term', 'ExamType', 'AcademicYear', 'Class', 'Section'],
            'Results');
    },

    // Dynamic syncing with System Exam Configuration & Results
    getAvailableExamTypes() {
        const set = new Set(['Monthly 1', 'Monthly 2', 'Monthly 3', 'Midterm', 'Final', 'Final Exam']);
        (Store.state.examResults || []).forEach(r => { if (r.examType) set.add(r.examType); });
        (Store.state.examConfigs || []).forEach(c => {
            (c.exams || []).forEach(e => { if (e.name) set.add(e.name); });
        });
        return Array.from(set);
    },

    getAvailableTerms() {
        const set = new Set(['Term 1', 'Term 2', 'Term 3', 'KMG (Term)', 'Midterm']);
        (Store.state.examResults || []).forEach(r => { if (r.term) set.add(r.term); });
        return Array.from(set);
    },

    getAvailableAcademicYears() {
        const set = new Set();
        const curYear = new Date().getFullYear();

        // 1. Current Active Academic Year from Store
        const activeAy = (typeof Store !== 'undefined' && Store.getActiveAcademicYear) ? Store.getActiveAcademicYear() : null;
        if (activeAy && activeAy.name) {
            set.add(activeAy.name);
            set.add(activeAy.name.replace('/', '-'));
        }

        // 2. All Academic Years defined in Store state
        const ayList = (typeof Store !== 'undefined' && Store.state && Store.state.academicYears) || [];
        ayList.forEach(y => {
            if (y && y.name) {
                set.add(y.name);
                set.add(y.name.replace('/', '-'));
            }
        });

        // 3. System settings
        const sysYear = typeof Store !== 'undefined' && Store.state?.systemSettings?.academicYear;
        if (sysYear) {
            set.add(sysYear);
            set.add(sysYear.replace('/', '-'));
        }

        // 4. Dynamic academic years centered around current date / school calendar
        for (let i = 1; i >= -4; i--) {
            const startY = curYear + i;
            const endY = startY + 1;
            set.add(`${startY}-${endY}`);
        }

        // 5. Existing results & students in store
        if (typeof Store !== 'undefined' && Store.state) {
            (Store.state.examResults || []).forEach(r => { if (r.academicYear) set.add(r.academicYear); });
            (Store.state.students || []).forEach(s => { if (s.academicYear) set.add(s.academicYear); });
        }

        const list = Array.from(set).filter(Boolean);
        const activeName = activeAy?.name || `${curYear-1}-${curYear}`;
        const activeAlt = activeName.includes('/') ? activeName.replace('/', '-') : activeName.replace('-', '/');

        // Sort descending so the most recent / current years appear first
        return list.sort((a, b) => {
            if (a === activeName || a === activeAlt) return -1;
            if (b === activeName || b === activeAlt) return 1;
            return b.localeCompare(a);
        });
    },

    onExamTypeChange(examName) {
        const maxInput = document.getElementById('imp-res-max-marks');
        if (!maxInput) return;
        let foundMax = null;
        (Store.state.examConfigs || []).forEach(c => {
            const match = (c.exams || []).find(e => e.name === examName);
            if (match && match.maxMarks) foundMax = match.maxMarks;
        });
        if (!foundMax) {
            if (examName === 'Monthly 1' || examName === 'Monthly 2' || examName === 'Monthly 3') foundMax = 10;
            else if (examName === 'Midterm' || examName === 'Mid-term') foundMax = 40;
            else if (examName === 'Final') foundMax = 40;
            else foundMax = 100;
        }
        maxInput.value = foundMax;
    },

    // ================================================================
    // ================================================================
    // VIEW HTML — New Design (Smart System Core style)
    // ================================================================
    getViewHTML() {
        const classes  = Store.state.classes || [];
        const terms    = this.getAvailableTerms();
        const examTypes= this.getAvailableExamTypes();
        const academicYears = this.getAvailableAcademicYears();
        const activeAy = (typeof Store !== 'undefined' && Store.getActiveAcademicYear) ? Store.getActiveAcademicYear() : null;
        const activeYearName = activeAy?.name || academicYears[0] || '2025-2026';
        const archiveGroups = Store.state.archivedResults || [];
        const totalStudents = (Store.state.students || []).length;
        const totalResults  = (Store.state.examResults || []).length;

        return `
        <div style="font-family:'Inter',system-ui,sans-serif;background:#f1f5f9;border-radius:16px;overflow:hidden;">

            <!-- ═══ HEADER ═══ -->
            <div style="background:linear-gradient(135deg,#1a1a3e 0%,#2d2b6e 55%,#3b2f8a 100%);padding:28px 32px 0;position:relative;overflow:hidden;">

                <!-- Decorative circles -->
                <div style="position:absolute;top:-60px;right:-60px;width:220px;height:220px;border-radius:50%;background:rgba(99,102,241,0.12);pointer-events:none;"></div>
                <div style="position:absolute;bottom:-40px;left:200px;width:130px;height:130px;border-radius:50%;background:rgba(139,92,246,0.1);pointer-events:none;"></div>

                <!-- Badge + Title row -->
                <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:22px;position:relative;z-index:1;">
                    <div>
                        <span style="background:rgba(255,255,255,0.12);color:#a5b4fc;font-size:0.68rem;font-weight:800;letter-spacing:0.1em;padding:4px 12px;border-radius:20px;text-transform:uppercase;display:inline-flex;align-items:center;gap:5px;margin-bottom:12px;border:1px solid rgba(165,180,252,0.25);">
                            <i class="fas fa-microchip" style="font-size:0.7rem;"></i> SMART SYSTEM CORE
                        </span>
                        <h1 style="color:white;font-size:1.65rem;font-weight:900;margin:0;display:flex;align-items:center;gap:12px;line-height:1.2;">
                            <span style="background:rgba(99,102,241,0.4);border:1px solid rgba(165,180,252,0.3);border-radius:10px;padding:8px 11px;display:inline-flex;flex-shrink:0;">
                                <i class="fas fa-database" style="font-size:1.15rem;"></i>
                            </span>
                            Smart Data Import &amp; Export System
                        </h1>
                        <p style="color:#94a3b8;font-size:0.82rem;margin:8px 0 0;max-width:520px;">
                            Dhoofinta, Ku-shubidda &amp; Moodeellada Excel/CSV ee Ardayda, Imtixaannada &amp; Xogta Dugsiga
                        </p>
                    </div>
                    <!-- Stats top-right -->
                    <div style="display:flex;gap:10px;flex-shrink:0;">
                        <div style="background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.13);border-radius:12px;padding:12px 18px;text-align:center;min-width:88px;">
                            <div style="color:white;font-size:1.5rem;font-weight:900;line-height:1;">${totalStudents}</div>
                            <div style="color:#94a3b8;font-size:0.67rem;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;margin-top:4px;">Total Students</div>
                        </div>
                        <div style="background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.13);border-radius:12px;padding:12px 18px;text-align:center;min-width:88px;">
                            <div style="color:#34d399;font-size:1.5rem;font-weight:900;line-height:1;">${totalResults}</div>
                            <div style="color:#94a3b8;font-size:0.67rem;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;margin-top:4px;">Exam Records</div>
                        </div>
                    </div>
                </div>

                <!-- Tab buttons (pill style, attached to header bottom) -->
                <div style="display:flex;gap:4px;position:relative;z-index:1;">
                    <button id="iet-tab-import" onclick="SmartImportExport.switchTab('import')"
                        style="padding:11px 20px;background:#3b82f6;color:white;border:none;border-radius:8px 8px 0 0;font-weight:700;cursor:pointer;font-size:0.82rem;display:inline-flex;align-items:center;gap:6px;letter-spacing:0.01em;transition:all 0.15s;">
                        <i class="fas fa-file-import"></i> 1. Smart Data Import
                    </button>
                    <button id="iet-tab-export" onclick="SmartImportExport.switchTab('export')"
                        style="padding:11px 20px;background:rgba(255,255,255,0.08);color:rgba(255,255,255,0.65);border:1px solid rgba(255,255,255,0.18);border-bottom:none;border-radius:8px 8px 0 0;font-weight:700;cursor:pointer;font-size:0.82rem;display:inline-flex;align-items:center;gap:6px;transition:all 0.15s;">
                        <i class="fas fa-file-export"></i> 2. Smart Data Export
                    </button>
                    <button id="iet-tab-archive" onclick="SmartImportExport.switchTab('archive')"
                        style="padding:11px 20px;background:rgba(255,255,255,0.08);color:rgba(255,255,255,0.65);border:1px solid rgba(255,255,255,0.18);border-bottom:none;border-radius:8px 8px 0 0;font-weight:700;cursor:pointer;font-size:0.82rem;display:inline-flex;align-items:center;gap:6px;transition:all 0.15s;">
                        <i class="fas fa-history"></i> 3. Import/Export Audit Log
                    </button>
                </div>
            </div>

            <!-- ═══ TAB CONTENT WRAPPER ═══ -->
            <div style="background:white;border-radius:0 0 16px 16px;">

                <!-- ══ IMPORT TAB ══ -->
                <div id="iet-panel-import" style="display:flex;min-height:560px;">

                    <!-- LEFT: Import Configuration -->
                    <div style="width:360px;min-width:320px;border-right:1px solid #e2e8f0;padding:26px;">

                        <div style="display:flex;align-items:center;gap:8px;margin-bottom:20px;">
                            <i class="fas fa-sliders-h" style="color:#6366f1;font-size:1rem;"></i>
                            <span style="font-weight:800;color:#0f172a;font-size:0.95rem;letter-spacing:-0.01em;">Import Configuration</span>
                        </div>

                        <!-- Entity Selector -->
                        <div style="margin-bottom:16px;">
                            <label style="font-size:0.78rem;font-weight:700;color:#374151;margin-bottom:6px;display:block;text-transform:uppercase;letter-spacing:0.04em;">Select Entity to Import:</label>
                            <select id="imp-entity-type" onchange="SmartImportExport.onEntityChange(this.value)"
                                style="width:100%;padding:10px 14px;border:1.5px solid #d1d5db;border-radius:8px;font-size:0.88rem;font-weight:600;color:#1e293b;background:white;cursor:pointer;outline:none;">
                                <option value="student">🎓 Students (Diiwaanka Ardayda)</option>
                                <option value="staff">👤 Staff (Shaqaalaha)</option>
                                <option value="result">📊 Exam Results (Natiijooyinka)</option>
                                <option value="attendance">📅 Attendance (Xaadirka)</option>
                            </select>
                        </div>

                        <!-- Exam context (result only) -->
                        <div id="imp-result-context" style="display:none;background:#fafbff;border:1.5px solid #e0e7ff;border-radius:12px;padding:14px;margin-bottom:16px;">
                            <div style="font-size:0.7rem;font-weight:800;color:#6366f1;margin-bottom:10px;text-transform:uppercase;letter-spacing:0.06em;display:flex;align-items:center;justify-content:space-between;">
                                <span>📋 Exam &amp; Class Context</span>
                                <span id="imp-res-class-info" style="font-size:0.68rem;color:#4f46e5;font-weight:700;"></span>
                            </div>
                            
                            <!-- Select Class for Multi-Subject Template -->
                            <div style="margin-bottom:10px;">
                                <label style="font-size:0.74rem;font-weight:700;color:#374151;display:block;margin-bottom:4px;">Dooro Fasalka Imtixaanka (Select Class):</label>
                                <select id="imp-res-class" onchange="SmartImportExport.onResultClassChange(this.value)" style="width:100%;padding:8px 10px;border:1.5px solid #6366f1;border-radius:8px;font-size:0.85rem;font-weight:700;background:white;color:#1e293b;cursor:pointer;">
                                    <option value="">-- Dhammaan Fasalada (All Classes) --</option>
                                    ${classes.map(c => `<option value="${c.name}">${c.name}</option>`).join('')}
                                </select>
                            </div>

                            <!-- Subject Badges Container -->
                            <div id="imp-res-subjects-container" style="background:white;border:1px solid #cbd5e1;border-radius:8px;padding:8px 10px;margin-bottom:10px;">
                                <div style="font-size:0.68rem;font-weight:800;color:#64748b;margin-bottom:6px;text-transform:uppercase;">Maadooyinka Fasalka (Class Subjects):</div>
                                <div id="imp-res-subjects-badges" style="display:flex;flex-wrap:wrap;gap:4px;">
                                    <span style="font-size:0.72rem;color:#94a3b8;font-style:italic;">Dooro fasal si aad u aragto maadooyinka...</span>
                                </div>
                            </div>

                            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                                <div>
                                    <label style="font-size:0.72rem;font-weight:700;color:#6b7280;display:block;margin-bottom:3px;">Exam Type</label>
                                    <select id="imp-res-exam-type" onchange="SmartImportExport.onExamTypeChange(this.value)" style="width:100%;padding:7px 10px;border:1.5px solid #d1d5db;border-radius:7px;font-size:0.8rem;font-weight:600;background:white;">
                                        ${examTypes.map(t => `<option value="${t}">${t}</option>`).join('')}
                                    </select>
                                </div>
                                <div>
                                    <label style="font-size:0.72rem;font-weight:700;color:#6b7280;display:block;margin-bottom:3px;">Academic Year</label>
                                    <select id="imp-res-year" style="width:100%;padding:7px 10px;border:1.5px solid #d1d5db;border-radius:7px;font-size:0.8rem;font-weight:600;background:white;">
                                        ${academicYears.map(y => {
                                            const isSel = (y === activeYearName || y === activeYearName.replace('/', '-') || y === activeYearName.replace('-', '/'));
                                            return `<option value="${y}" ${isSel ? 'selected' : ''}>${y}</option>`;
                                        }).join('')}
                                    </select>
                                </div>
                                <div>
                                    <label style="font-size:0.72rem;font-weight:700;color:#6b7280;display:block;margin-bottom:3px;">Term</label>
                                    <select id="imp-res-term" style="width:100%;padding:7px 10px;border:1.5px solid #d1d5db;border-radius:7px;font-size:0.8rem;font-weight:600;background:white;">
                                        ${terms.map(t => `<option value="${t}">${t}</option>`).join('')}
                                    </select>
                                </div>
                                <div>
                                    <label style="font-size:0.72rem;font-weight:700;color:#6b7280;display:block;margin-bottom:3px;">Max Marks</label>
                                    <input type="number" id="imp-res-max-marks" value="10" style="width:100%;padding:7px 10px;border:1.5px solid #d1d5db;border-radius:7px;font-size:0.8rem;font-weight:600;background:white;">
                                </div>
                            </div>
                        </div>

                        <!-- Download Template -->
                        <div style="margin-bottom:16px;">
                            <label style="font-size:0.78rem;font-weight:700;color:#374151;margin-bottom:8px;display:block;text-transform:uppercase;letter-spacing:0.04em;">Download Sample Template:</label>
                            <div style="display:flex;gap:8px;">
                                <button onclick="SmartImportExport.downloadTemplate('excel')"
                                    style="flex:1;padding:9px 8px;background:#059669;color:white;border:none;border-radius:8px;cursor:pointer;font-weight:700;font-size:0.76rem;display:flex;align-items:center;justify-content:center;gap:5px;">
                                    <i class="fas fa-file-excel"></i> Excel Template
                                </button>
                                <button onclick="SmartImportExport.downloadTemplate('csv')"
                                    style="flex:1;padding:9px 8px;background:white;color:#3b82f6;border:1.5px solid #3b82f6;border-radius:8px;cursor:pointer;font-weight:700;font-size:0.76rem;display:flex;align-items:center;justify-content:center;gap:5px;">
                                    <i class="fas fa-file-csv"></i> CSV Template
                                </button>
                            </div>
                        </div>

                        <!-- Upload Zone -->
                        <div style="margin-bottom:14px;">
                            <label style="font-size:0.78rem;font-weight:700;color:#374151;margin-bottom:8px;display:block;text-transform:uppercase;letter-spacing:0.04em;">Upload File (.xlsx, .xls, .csv):</label>
                            <div id="imp-drop-zone"
                                style="border:2.5px dashed #6366f1;border-radius:12px;padding:30px 20px;text-align:center;cursor:pointer;background:#fafbff;transition:all 0.18s;"
                                onclick="document.getElementById('imp-unified-file').click()"
                                ondragover="event.preventDefault();document.getElementById('imp-drop-zone').style.background='#e0e7ff';document.getElementById('imp-drop-zone').style.borderColor='#4f46e5';"
                                ondragleave="document.getElementById('imp-drop-zone').style.background='#fafbff';document.getElementById('imp-drop-zone').style.borderColor='#6366f1';"
                                ondrop="SmartImportExport.handleUnifiedDrop(event)">
                                <i class="fas fa-cloud-upload-alt" style="font-size:2.2rem;color:#6366f1;margin-bottom:10px;display:block;"></i>
                                <div style="font-weight:700;color:#4338ca;font-size:0.88rem;">Kala jiid ama Guji halkan</div>
                                <div style="font-size:0.73rem;color:#94a3b8;margin-top:4px;">Excel (.xlsx/.xls) ama CSV file</div>
                            </div>
                            <input type="file" id="imp-unified-file" accept=".xlsx,.xls,.csv" style="display:none;" onchange="SmartImportExport.handleUnifiedFileSelect(event)">
                        </div>

                        <!-- Update checkbox -->
                        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:0.82rem;color:#374151;font-weight:600;margin-bottom:18px;padding:10px 12px;background:#f8fafc;border-radius:8px;border:1px solid #e2e8f0;">
                            <input type="checkbox" id="imp-update-existing" checked style="accent-color:#6366f1;width:16px;height:16px;cursor:pointer;">
                            Update existing matching records
                        </label>

                        <!-- Execute button -->
                        <button id="imp-execute-btn" onclick="SmartImportExport.executeUnifiedImport()"
                            style="width:100%;padding:14px;background:linear-gradient(135deg,#2563eb,#6366f1);color:white;border:none;border-radius:10px;cursor:pointer;font-weight:800;font-size:0.92rem;display:flex;align-items:center;justify-content:center;gap:8px;letter-spacing:0.01em;box-shadow:0 4px 14px rgba(99,102,241,0.35);transition:all 0.15s;">
                            <i class="fas fa-magic"></i> Execute Smart Import
                        </button>
                    </div>

                    <!-- RIGHT: Validation & Mapping Preview -->
                    <div style="flex:1;padding:26px;background:#fafbff;">

                        <div style="display:flex;align-items:center;gap:8px;margin-bottom:18px;">
                            <i class="fas fa-table" style="color:#6366f1;font-size:1rem;"></i>
                            <span style="font-weight:800;color:#0f172a;font-size:0.95rem;letter-spacing:-0.01em;">Validation &amp; Mapping Preview</span>
                        </div>

                        <!-- Stats row -->
                        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:20px;">
                            <div style="background:white;border:1.5px solid #e2e8f0;border-radius:10px;padding:13px;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,0.04);">
                                <div style="font-size:0.65rem;font-weight:800;color:#94a3b8;text-transform:uppercase;letter-spacing:0.07em;margin-bottom:6px;">TOTAL ROWS</div>
                                <div id="imp-stat-total" style="font-size:2rem;font-weight:900;color:#0f172a;line-height:1;">0</div>
                            </div>
                            <div style="background:#f0fdf4;border:1.5px solid #bbf7d0;border-radius:10px;padding:13px;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,0.04);">
                                <div style="font-size:0.65rem;font-weight:800;color:#16a34a;text-transform:uppercase;letter-spacing:0.07em;margin-bottom:6px;">NEW RECORDS</div>
                                <div id="imp-stat-new" style="font-size:2rem;font-weight:900;color:#15803d;line-height:1;">0</div>
                            </div>
                            <div style="background:#eff6ff;border:1.5px solid #bfdbfe;border-radius:10px;padding:13px;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,0.04);">
                                <div style="font-size:0.65rem;font-weight:800;color:#2563eb;text-transform:uppercase;letter-spacing:0.07em;margin-bottom:6px;">UPDATES</div>
                                <div id="imp-stat-updates" style="font-size:2rem;font-weight:900;color:#1d4ed8;line-height:1;">0</div>
                            </div>
                            <div style="background:#fef2f2;border:1.5px solid #fecaca;border-radius:10px;padding:13px;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,0.04);">
                                <div style="font-size:0.65rem;font-weight:800;color:#dc2626;text-transform:uppercase;letter-spacing:0.07em;margin-bottom:6px;">ERRORS</div>
                                <div id="imp-stat-errors" style="font-size:2rem;font-weight:900;color:#b91c1c;line-height:1;">0</div>
                            </div>
                        </div>

                        <!-- Preview table -->
                        <div style="background:white;border:1.5px solid #e2e8f0;border-radius:12px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
                            <table style="width:100%;border-collapse:collapse;">
                                <thead>
                                    <tr style="background:#f8fafc;border-bottom:1.5px solid #e2e8f0;">
                                        <th style="padding:10px 14px;text-align:left;font-size:0.72rem;font-weight:800;color:#6b7280;text-transform:uppercase;letter-spacing:0.05em;width:38px;">#</th>
                                        <th style="padding:10px 14px;text-align:left;font-size:0.72rem;font-weight:800;color:#6b7280;text-transform:uppercase;letter-spacing:0.05em;">Entity Identifier</th>
                                        <th style="padding:10px 14px;text-align:left;font-size:0.72rem;font-weight:800;color:#6b7280;text-transform:uppercase;letter-spacing:0.05em;width:90px;">Status</th>
                                        <th style="padding:10px 14px;text-align:left;font-size:0.72rem;font-weight:800;color:#6b7280;text-transform:uppercase;letter-spacing:0.05em;">Validation Details</th>
                                    </tr>
                                </thead>
                                <tbody id="imp-preview-body">
                                    <tr>
                                        <td colspan="4" style="padding:52px 20px;text-align:center;color:#94a3b8;">
                                            <i class="fas fa-file-excel" style="font-size:2.8rem;margin-bottom:14px;display:block;color:#d1d5db;"></i>
                                            <div style="font-size:0.85rem;font-weight:500;">Fadlan dooro ama ku soo jiid faylka Excel/CSV si aad u aragto pre-validation-ka</div>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        <div id="imp-result-msg" style="margin-top:14px;"></div>
                    </div>
                </div>

                <!-- ══ EXPORT TAB ══ -->
                <div id="iet-panel-export" style="display:none;padding:28px;">
                    <div style="display:flex;align-items:center;gap:10px;margin-bottom:22px;">
                        <i class="fas fa-file-export" style="color:#6366f1;font-size:1.1rem;"></i>
                        <span style="font-weight:800;color:#0f172a;font-size:1rem;">Smart Data Export</span>
                    </div>
                    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:18px;">

                        <!-- Student Export -->
                        <div style="background:white;border:1.5px solid #e2e8f0;border-radius:14px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.04);">
                            <div style="background:linear-gradient(135deg,#0369a1,#0284c7);padding:14px 18px;display:flex;align-items:center;gap:10px;">
                                <i class="fas fa-user-graduate" style="color:white;font-size:1.1rem;"></i>
                                <div style="color:white;font-weight:800;font-size:0.9rem;">Dhoofinta Ardayda</div>
                            </div>
                            <div style="padding:18px;">
                                <label style="font-size:0.78rem;font-weight:700;color:#6b7280;margin-bottom:5px;display:block;text-transform:uppercase;">Class</label>
                                <select id="exp-stu-class" style="width:100%;padding:8px;border:1.5px solid #e2e8f0;border-radius:8px;margin-bottom:14px;font-size:0.83rem;">
                                    <option value="">All Classes</option>
                                    ${classes.map(c => `<option value="${c.name}">${c.name}</option>`).join('')}
                                </select>
                                <div style="display:flex;gap:6px;flex-direction:column;">
                                    <button onclick="SmartImportExport.exportStudents('excel')" style="padding:9px;background:#059669;color:white;border:none;border-radius:8px;cursor:pointer;font-weight:700;font-size:0.82rem;display:flex;align-items:center;justify-content:center;gap:6px;"><i class="fas fa-file-excel"></i> Excel</button>
                                    <button onclick="SmartImportExport.exportStudents('csv')" style="padding:9px;background:#0369a1;color:white;border:none;border-radius:8px;cursor:pointer;font-weight:700;font-size:0.82rem;display:flex;align-items:center;justify-content:center;gap:6px;"><i class="fas fa-file-csv"></i> CSV</button>
                                    <button onclick="SmartImportExport.exportStudents('pdf')" style="padding:9px;background:#dc2626;color:white;border:none;border-radius:8px;cursor:pointer;font-weight:700;font-size:0.82rem;display:flex;align-items:center;justify-content:center;gap:6px;"><i class="fas fa-file-pdf"></i> PDF</button>
                                </div>
                            </div>
                        </div>

                        <!-- Staff & Teachers Export -->
                        <div style="background:white;border:1.5px solid #e2e8f0;border-radius:14px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.04);">
                            <div style="background:linear-gradient(135deg,#059669,#10b981);padding:14px 18px;display:flex;align-items:center;gap:10px;">
                                <i class="fas fa-chalkboard-teacher" style="color:white;font-size:1.1rem;"></i>
                                <div style="color:white;font-weight:800;font-size:0.9rem;">Dhoofinta Shaqaalaha</div>
                            </div>
                            <div style="padding:18px;">
                                <p style="font-size:0.8rem;color:#64748b;margin-bottom:12px;line-height:1.4;">
                                    Dhoofi dhammaan macallimiinta iyo shaqaalaha adigoo kala xulan kara oo reebi kara midka aad doonto.
                                </p>
                                <button onclick="SmartImportExport.openStaffExportModal()" style="width:100%;padding:11px 14px;background:linear-gradient(135deg,#059669,#10b981);color:white;border:none;border-radius:8px;cursor:pointer;font-weight:800;font-size:0.84rem;display:flex;align-items:center;justify-content:center;gap:8px;box-shadow:0 3px 10px rgba(16,185,129,0.3);margin-bottom:8px;">
                                    <i class="fas fa-tasks"></i> Fur Kala Xulashada &amp; Dhoofinta
                                </button>
                                <div style="display:flex;gap:6px;">
                                    <button onclick="SmartImportExport.exportAllStaffQuick('excel')" style="flex:1;padding:8px;background:#f0fdf4;color:#059669;border:1px solid #86efac;border-radius:6px;cursor:pointer;font-weight:700;font-size:0.75rem;display:flex;align-items:center;justify-content:center;gap:4px;"><i class="fas fa-file-excel"></i> Excel</button>
                                    <button onclick="SmartImportExport.exportAllStaffQuick('pdf')" style="flex:1;padding:8px;background:#fef2f2;color:#dc2626;border:1px solid #fca5a5;border-radius:6px;cursor:pointer;font-weight:700;font-size:0.75rem;display:flex;align-items:center;justify-content:center;gap:4px;"><i class="fas fa-file-pdf"></i> PDF</button>
                                </div>
                            </div>
                        </div>

                        <!-- Results Export -->
                        <div style="background:white;border:1.5px solid #e2e8f0;border-radius:14px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.04);">
                            <div style="background:linear-gradient(135deg,#7c3aed,#9333ea);padding:14px 18px;display:flex;align-items:center;gap:10px;">
                                <i class="fas fa-file-alt" style="color:white;font-size:1.1rem;"></i>
                                <div style="color:white;font-weight:800;font-size:0.9rem;">Dhoofinta Natiijada</div>
                            </div>
                            <div style="padding:18px;">
                                <label style="font-size:0.78rem;font-weight:700;color:#6b7280;margin-bottom:5px;display:block;text-transform:uppercase;">Class</label>
                                <select id="exp-res-class" style="width:100%;padding:7px;border:1.5px solid #e2e8f0;border-radius:8px;margin-bottom:8px;font-size:0.82rem;">
                                    <option value="">All Classes</option>
                                    ${classes.map(c => `<option value="${c.name}">${c.name}</option>`).join('')}
                                </select>
                                <label style="font-size:0.78rem;font-weight:700;color:#6b7280;margin-bottom:5px;display:block;text-transform:uppercase;">Term</label>
                                <select id="exp-res-term" style="width:100%;padding:7px;border:1.5px solid #e2e8f0;border-radius:8px;margin-bottom:8px;font-size:0.82rem;">
                                    <option value="">All Terms</option>
                                    ${terms.map(t => `<option value="${t}">${t}</option>`).join('')}
                                </select>
                                <label style="font-size:0.78rem;font-weight:700;color:#6b7280;margin-bottom:5px;display:block;text-transform:uppercase;">Exam Type</label>
                                <select id="exp-res-type" style="width:100%;padding:7px;border:1.5px solid #e2e8f0;border-radius:8px;margin-bottom:12px;font-size:0.82rem;">
                                    <option value="">All Types</option>
                                    ${examTypes.map(t => `<option value="${t}">${t}</option>`).join('')}
                                </select>
                                <div style="display:flex;gap:6px;flex-direction:column;">
                                    <button onclick="SmartImportExport.exportResults('excel')" style="padding:9px;background:#059669;color:white;border:none;border-radius:8px;cursor:pointer;font-weight:700;font-size:0.82rem;display:flex;align-items:center;justify-content:center;gap:6px;"><i class="fas fa-file-excel"></i> Excel</button>
                                    <button onclick="SmartImportExport.exportResults('csv')" style="padding:9px;background:#7c3aed;color:white;border:none;border-radius:8px;cursor:pointer;font-weight:700;font-size:0.82rem;display:flex;align-items:center;justify-content:center;gap:6px;"><i class="fas fa-file-csv"></i> CSV</button>
                                    <button onclick="SmartImportExport.exportResults('pdf')" style="padding:9px;background:#dc2626;color:white;border:none;border-radius:8px;cursor:pointer;font-weight:700;font-size:0.82rem;display:flex;align-items:center;justify-content:center;gap:6px;"><i class="fas fa-file-pdf"></i> PDF</button>
                                </div>
                            </div>
                        </div>

                        <!-- Attendance Export -->
                        <div style="background:white;border:1.5px solid #e2e8f0;border-radius:14px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.04);">
                            <div style="background:linear-gradient(135deg,#d97706,#f59e0b);padding:14px 18px;display:flex;align-items:center;gap:10px;">
                                <i class="fas fa-calendar-check" style="color:white;font-size:1.1rem;"></i>
                                <div style="color:white;font-weight:800;font-size:0.9rem;">Dhoofinta Xaadirka</div>
                            </div>
                            <div style="padding:18px;">
                                <label style="font-size:0.78rem;font-weight:700;color:#6b7280;margin-bottom:5px;display:block;text-transform:uppercase;">Class</label>
                                <select id="exp-att-class" style="width:100%;padding:7px;border:1.5px solid #e2e8f0;border-radius:8px;margin-bottom:8px;font-size:0.82rem;">
                                    <option value="">All Classes</option>
                                    ${classes.map(c => `<option value="${c.name}">${c.name}</option>`).join('')}
                                </select>
                                <label style="font-size:0.78rem;font-weight:700;color:#6b7280;margin-bottom:5px;display:block;text-transform:uppercase;">Date (optional)</label>
                                <input type="date" id="exp-att-date" style="width:100%;padding:7px;border:1.5px solid #e2e8f0;border-radius:8px;margin-bottom:14px;font-size:0.82rem;">
                                <div style="display:flex;gap:6px;flex-direction:column;">
                                    <button onclick="SmartImportExport.exportAttendance('excel')" style="padding:9px;background:#059669;color:white;border:none;border-radius:8px;cursor:pointer;font-weight:700;font-size:0.82rem;display:flex;align-items:center;justify-content:center;gap:6px;"><i class="fas fa-file-excel"></i> Excel</button>
                                    <button onclick="SmartImportExport.exportAttendance('csv')" style="padding:9px;background:#d97706;color:white;border:none;border-radius:8px;cursor:pointer;font-weight:700;font-size:0.82rem;display:flex;align-items:center;justify-content:center;gap:6px;"><i class="fas fa-file-csv"></i> CSV</button>
                                    <button onclick="SmartImportExport.exportAttendance('pdf')" style="padding:9px;background:#dc2626;color:white;border:none;border-radius:8px;cursor:pointer;font-weight:700;font-size:0.82rem;display:flex;align-items:center;justify-content:center;gap:6px;"><i class="fas fa-file-pdf"></i> PDF</button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- ══ ARCHIVE/AUDIT TAB ══ -->
                <div id="iet-panel-archive" style="display:none;padding:28px;">
                    <div style="display:flex;align-items:center;gap:10px;margin-bottom:22px;">
                        <i class="fas fa-history" style="color:#6366f1;font-size:1.1rem;"></i>
                        <span style="font-weight:800;color:#0f172a;font-size:1rem;">Import/Export Audit Log &amp; Archive</span>
                    </div>

                    <!-- Archive Controls -->
                    <div style="background:white;border:1.5px solid #e2e8f0;border-radius:14px;padding:20px;margin-bottom:20px;box-shadow:0 2px 8px rgba(0,0,0,0.04);">
                        <div style="font-weight:800;color:#1e293b;font-size:0.9rem;margin-bottom:14px;display:flex;align-items:center;gap:8px;">
                            <i class="fas fa-box-archive" style="color:#f59e0b;"></i> Arshiifka Natiijooyin Cusub
                        </div>
                        <div style="display:grid;grid-template-columns:repeat(5,1fr) auto;gap:10px;align-items:end;">
                            <div>
                                <label style="font-size:0.75rem;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:0.04em;">Academic Year</label>
                                <input type="text" id="arch-year" placeholder="${activeYearName}" style="width:100%;padding:8px;border:1.5px solid #e2e8f0;border-radius:8px;margin-top:4px;font-size:0.82rem;">
                            </div>
                            <div>
                                <label style="font-size:0.75rem;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:0.04em;">Term</label>
                                <select id="arch-term" style="width:100%;padding:8px;border:1.5px solid #e2e8f0;border-radius:8px;margin-top:4px;font-size:0.82rem;">
                                    <option value="">All Terms</option>
                                    <option>Term 1</option><option>Term 2</option><option>Term 3</option>
                                    ${terms.map(t => `<option value="${t}">${t}</option>`).join('')}
                                </select>
                            </div>
                            <div>
                                <label style="font-size:0.75rem;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:0.04em;">Exam Type</label>
                                <select id="arch-type" style="width:100%;padding:8px;border:1.5px solid #e2e8f0;border-radius:8px;margin-top:4px;font-size:0.82rem;">
                                    <option value="">All Types</option>
                                    <option>Mid-term</option><option>Final</option><option>Assignment</option>
                                    ${examTypes.map(t => `<option value="${t}">${t}</option>`).join('')}
                                </select>
                            </div>
                            <div>
                                <label style="font-size:0.75rem;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:0.04em;">Class</label>
                                <select id="arch-class" style="width:100%;padding:8px;border:1.5px solid #e2e8f0;border-radius:8px;margin-top:4px;font-size:0.82rem;">
                                    <option value="">All Classes</option>
                                    ${classes.map(c => `<option value="${c.name}">${c.name}</option>`).join('')}
                                </select>
                            </div>
                            <div>
                                <label style="font-size:0.75rem;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:0.04em;">Label</label>
                                <input type="text" id="arch-label" placeholder="e.g. 2024 Term 1" style="width:100%;padding:8px;border:1.5px solid #e2e8f0;border-radius:8px;margin-top:4px;font-size:0.82rem;">
                            </div>
                            <button onclick="SmartImportExport.doArchive()" style="padding:9px 16px;background:linear-gradient(135deg,#f59e0b,#d97706);color:white;border:none;border-radius:8px;cursor:pointer;font-weight:700;font-size:0.82rem;white-space:nowrap;display:flex;align-items:center;gap:6px;">
                                <i class="fas fa-archive"></i> Arshiifi Hada
                            </button>
                        </div>
                    </div>

                    <!-- Search -->
                    <div style="background:white;border:1.5px solid #e2e8f0;border-radius:12px;padding:14px 18px;margin-bottom:16px;display:flex;align-items:center;gap:10px;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
                        <i class="fas fa-search" style="color:#94a3b8;"></i>
                        <input type="text" id="arch-search" placeholder="Raadi ardayga magaca, ID, Adm No, Fasal, Term, Exam Type..." style="flex:1;border:none;outline:none;font-size:0.88rem;color:#1e293b;background:transparent;" oninput="SmartImportExport.searchArchive(this.value)">
                    </div>

                    <div id="arch-list-container">
                        ${this.renderArchiveList(archiveGroups)}
                    </div>
                </div>

            </div><!-- /TAB CONTENT WRAPPER -->
        </div>`;
    },

    renderArchiveList(groups, searchQuery) {
        if (!groups || !groups.length) {
            return `<div style="background:white;border-radius:14px;border:1px dashed #cbd5e1;padding:3rem;text-align:center;">
                <i class="fas fa-archive" style="font-size:3rem;color:#cbd5e1;margin-bottom:1rem;display:block;"></i>
                <p style="color:#64748b;font-weight:500;">Wali ma jiraan natiijooyin arshiifan. Isticmaal batoonka 'Arshiifi Hada' si aad u keydiso natiijada.</p>
            </div>`;
        }

        let filtered = groups;
        if (searchQuery && searchQuery.trim()) {
            const q = searchQuery.toLowerCase();
            filtered = groups.filter(g =>
                (g.label || '').toLowerCase().includes(q) ||
                (g.academicYear || '').toLowerCase().includes(q) ||
                (g.term || '').toLowerCase().includes(q) ||
                (g.examType || '').toLowerCase().includes(q) ||
                (g.className || '').toLowerCase().includes(q) ||
                (g.archivedBy || '').toLowerCase().includes(q) ||
                (g.results || []).some(r =>
                    (r.studentName || '').toLowerCase().includes(q) ||
                    (r.admissionNo || '').toLowerCase().includes(q) ||
                    (r.hallNo || '').toLowerCase().includes(q) ||
                    String(r.studentId || '').toLowerCase().includes(q)
                )
            );
        }

        if (!filtered.length) {
            return `<div style="background:white;border-radius:14px;padding:2rem;text-align:center;color:#64748b;">Ma jiraan wax la helo raadintaada.</div>`;
        }

        return filtered.slice().reverse().map(g => `
            <div style="background:white;border-radius:14px;border:1px solid #e2e8f0;margin-bottom:14px;overflow:hidden;">
                <div style="background:#f8fafc;padding:14px 20px;display:flex;align-items:center;gap:12px;border-bottom:1px solid #f1f5f9;">
                    <div style="background:linear-gradient(135deg,#f59e0b,#d97706);border-radius:8px;padding:8px 12px;color:white;font-size:1rem;font-weight:900;">
                        ${g.count}
                    </div>
                    <div style="flex:1;">
                        <div style="font-weight:800;color:#1e293b;font-size:0.95rem;">${g.label || 'Arshiif ' + g.id}</div>
                        <div style="font-size:0.75rem;color:#64748b;">
                            ${g.academicYear ? '<span style="background:#e0f2fe;color:#0369a1;padding:2px 7px;border-radius:10px;margin-right:4px;">' + g.academicYear + '</span>' : ''}
                            ${g.term ? '<span style="background:#f0fdf4;color:#166534;padding:2px 7px;border-radius:10px;margin-right:4px;">' + g.term + '</span>' : ''}
                            ${g.examType ? '<span style="background:#faf5ff;color:#6b21a8;padding:2px 7px;border-radius:10px;margin-right:4px;">' + g.examType + '</span>' : ''}
                            ${g.className ? '<span style="background:#fff7ed;color:#9a3412;padding:2px 7px;border-radius:10px;">' + g.className + '</span>' : ''}
                        </div>
                        <div style="font-size:0.7rem;color:#94a3b8;margin-top:2px;">
                            Arshiifay: <strong>${g.archivedBy}</strong> — ${new Date(g.archivedAt).toLocaleString()}
                        </div>
                    </div>
                    <div style="display:flex;gap:8px;">
                        <button onclick="SmartImportExport.viewArchiveDetail('${g.id}')" style="padding:7px 12px;background:#4f46e5;color:white;border:none;border-radius:8px;cursor:pointer;font-size:0.8rem;font-weight:700;">
                            <i class="fas fa-eye mr-1"></i> Arag
                        </button>
                        <button onclick="SmartImportExport.exportArchive('${g.id}','excel')" style="padding:7px 12px;background:#059669;color:white;border:none;border-radius:8px;cursor:pointer;font-size:0.8rem;font-weight:700;">
                            <i class="fas fa-file-excel mr-1"></i> Excel
                        </button>
                        <button onclick="SmartImportExport.exportArchive('${g.id}','csv')" style="padding:7px 12px;background:#0369a1;color:white;border:none;border-radius:8px;cursor:pointer;font-size:0.8rem;font-weight:700;">
                            <i class="fas fa-file-csv mr-1"></i> CSV
                        </button>
                        <button onclick="SmartImportExport.exportArchive('${g.id}','pdf')" style="padding:7px 12px;background:#dc2626;color:white;border:none;border-radius:8px;cursor:pointer;font-size:0.8rem;font-weight:700;">
                            <i class="fas fa-file-pdf mr-1"></i> PDF
                        </button>
                        <button onclick="SmartImportExport.deleteArchive('${g.id}')" style="padding:7px 12px;background:#fee2e2;color:#dc2626;border:none;border-radius:8px;cursor:pointer;font-size:0.8rem;font-weight:700;">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                </div>
            </div>
        `).join('');
    },

    // ================================================================
    // TAB SWITCHING
    // ================================================================
    switchTab(tab) {
        ['import','export','archive'].forEach(t => {
            const panel = document.getElementById('iet-panel-' + t);
            const btn = document.getElementById('iet-tab-' + t);
            if (!panel || !btn) return;
            panel.style.display = (t === tab) ? 'block' : 'none';
            if (t === tab) {
                btn.style.background = '#3b82f6';
                btn.style.color = 'white';
            } else {
                btn.style.background = 'rgba(255,255,255,0.08)';
                btn.style.color = 'rgba(255,255,255,0.65)';
            }
        });
    },

    // ================================================================
    // FILE HANDLERS
    // ================================================================
    handleFileSelect(event, type) {
        const file = event.target.files[0];
        if (!file) return;
        this.processUploadedFile(file, type);
    },

    handleDrop(event, type) {
        event.preventDefault();
        const file = event.dataTransfer.files[0];
        if (!file) return;
        const dz = document.getElementById(type + '-drop-zone');
        if (dz) dz.style.background = (type === 'student') ? '#fafbff' : '#fdf4ff';
        this.processUploadedFile(file, type);
    },

    async processUploadedFile(file, type) {
        const previewEl = document.getElementById(type + '-import-preview');
        const validTypes = ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'text/csv', ''];
        if (!validTypes.some(t => file.type.includes(t.replace(/^$/, '')) || file.name.endsWith('.csv') || file.name.endsWith('.xlsx') || file.name.endsWith('.xls'))) {
            if (previewEl) previewEl.innerHTML = this.alertHTML('danger', 'Faylkan noociisu waa khaldanaa. Fadlan isticmaal .xlsx, .xls, ama .csv');
            return;
        }

        if (previewEl) previewEl.innerHTML = `<div style="text-align:center;padding:20px;"><i class="fas fa-spinner fa-spin" style="font-size:1.5rem;color:#6366f1;"></i><div style="color:#64748b;margin-top:8px;font-size:0.85rem;">Faylka waa la akhriyaa...</div></div>`;

        try {
            const rows = await this.parseFile(file);
            if (!rows || !rows.length) {
                previewEl.innerHTML = this.alertHTML('warning', 'Faylka waa madhan yahay ama xogtu ma ahayn qaabka saxda ah.');
                return;
            }

            // Show preview
            const previewRows = rows.slice(0, 5);
            const headers = Object.keys(rows[0]);
            const previewHtml = `
                <div style="background:#f8fafc;border-radius:10px;padding:14px;border:1px solid #e2e8f0;">
                    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
                        <div style="font-weight:700;color:#1e293b;font-size:0.9rem;">
                            <i class="fas fa-table mr-1" style="color:#6366f1;"></i>
                            Muuqaal: ${rows.length} Saf | ${headers.length} Tiirar
                        </div>
                        <div style="display:flex;gap:8px;">
                            <button onclick="SmartImportExport.confirmImport(${JSON.stringify(rows).replace(/"/g,'&quot;')}, '${type}')" style="padding:8px 18px;background:linear-gradient(135deg,#4f46e5,#7c3aed);color:white;border:none;border-radius:8px;cursor:pointer;font-weight:700;font-size:0.85rem;">
                                <i class="fas fa-check mr-1"></i> Xaqiiji & Keydi (${rows.length})
                            </button>
                        </div>
                    </div>
                    <div style="overflow-x:auto;">
                        <table style="width:100%;border-collapse:collapse;font-size:0.78rem;">
                            <thead><tr>${headers.map(h => `<th style="background:#e2e8f0;padding:6px 10px;text-align:left;border-radius:4px;">${h}</th>`).join('')}</tr></thead>
                            <tbody>
                                ${previewRows.map(r => `<tr>${headers.map(h => `<td style="padding:5px 10px;border-bottom:1px solid #f1f5f9;">${r[h] !== undefined ? String(r[h]).substring(0, 30) : ''}</td>`).join('')}</tr>`).join('')}
                                ${rows.length > 5 ? `<tr><td colspan="${headers.length}" style="padding:6px 10px;color:#64748b;font-style:italic;">... iyo ${rows.length - 5} saf oo kale</td></tr>` : ''}
                            </tbody>
                        </table>
                    </div>
                </div>`;
            previewEl.innerHTML = previewHtml;

        } catch (err) {
            if (previewEl) previewEl.innerHTML = this.alertHTML('danger', err.message);
        }
    },

    confirmImport(rows, type) {
        if (!confirm(`Miyaad hubsataa inaad soo geliso ${rows.length} saf? Ardayga hore jira waxa loo cusboonaysiinayaa, cusub waxa lagu darayaa.`)) return;

        let result;
        if (type === 'student') {
            result = this.processStudentImport(rows);
        } else if (type === 'result') {
            const activeAy = (typeof Store !== 'undefined' && Store.getActiveAcademicYear) ? Store.getActiveAcademicYear() : null;
            const curYear = new Date().getFullYear();
            const fallbackYear = activeAy?.name || `${curYear-1}-${curYear}`;
            const contextOverrides = {
                examType: (document.getElementById('imp-res-exam-type') || {}).value || 'Monthly 1',
                academicYear: (document.getElementById('imp-res-year') || {}).value || fallbackYear,
                term: (document.getElementById('imp-res-term') || {}).value || 'Term 1',
                maxMarks: parseFloat((document.getElementById('imp-res-max-marks') || {}).value || 100),
            };
            result = this.processResultImport(rows, contextOverrides);
        }

        const previewEl = document.getElementById(type + '-import-preview');
        if (!result) return;

        let msg = `✅ <strong>Waa guuleystay!</strong> Cusub: ${result.created} | Cusboonaysiiyay: ${result.updated}`;
        if (result.errors && result.errors.length) {
            msg += `<br><br><strong style="color:#dc2626;">⚠️ Khaladaad (${result.errors.length}):</strong><ul style="margin:6px 0 0;padding-left:18px;font-size:0.8rem;">` +
                result.errors.slice(0, 10).map(e => `<li>${e}</li>`).join('') +
                (result.errors.length > 10 ? `<li>... iyo ${result.errors.length - 10} khalad oo kale</li>` : '') + `</ul>`;
        }
        if (result.notFound && result.notFound.length) {
            msg += `<br><strong style="color:#f59e0b;">⚠️ Ardayga lama helin (${result.notFound.length}):</strong><ul style="margin:6px 0 0;padding-left:18px;font-size:0.8rem;">` +
                result.notFound.slice(0, 8).map(e => `<li>${e}</li>`).join('') +
                (result.notFound.length > 8 ? `<li>... iyo ${result.notFound.length - 8} oo kale</li>` : '') + `</ul>`;
        }

        const cls = result.errors && result.errors.length ? 'warning' : 'success';
        if (previewEl) previewEl.innerHTML = this.alertHTML(cls, msg);
    },

    // ================================================================
    // EXPORT ACTIONS
    // ================================================================
    exportStudents(fmt) {
        const className = (document.getElementById('exp-stu-class') || {}).value || '';
        const { data, headers } = this.buildStudentExportData(className ? { className } : {});
        const name = 'Students' + (className ? '_' + className : '');
        if (fmt === 'csv') this.exportToCSV(data, name, headers);
        else if (fmt === 'excel') this.exportToExcel(data, name, headers, 'Students');
        else this.exportToPDF(data, 'Liiska Ardayda' + (className ? ' — ' + className : ''), headers);
    },

    exportResults(fmt) {
        const cls   = (document.getElementById('exp-res-class') || {}).value || '';
        const term  = (document.getElementById('exp-res-term') || {}).value || '';
        const etype = (document.getElementById('exp-res-type') || {}).value || '';
        const filter = {};
        if (cls) filter.className = cls; if (term) filter.term = term; if (etype) filter.examType = etype;
        const { data, headers } = this.buildResultExportData(Object.keys(filter).length ? filter : {});
        const name = 'ExamResults' + (cls ? '_' + cls : '') + (term ? '_' + term : '');
        if (fmt === 'csv') this.exportToCSV(data, name, headers);
        else if (fmt === 'excel') this.exportToExcel(data, name, headers, 'Results');
        else this.exportToPDF(data, 'Natiijada Imtixaanka', headers);
    },

    exportAttendance(fmt) {
        const cls  = (document.getElementById('exp-att-class') || {}).value || '';
        const date = (document.getElementById('exp-att-date') || {}).value || '';
        const filter = {};
        if (cls) filter.className = cls; if (date) filter.date = date;
        const { data, headers } = this.buildAttendanceExportData(Object.keys(filter).length ? filter : {});
        const name = 'Attendance' + (cls ? '_' + cls : '') + (date ? '_' + date : '');
        if (fmt === 'csv') this.exportToCSV(data, name, headers);
        else if (fmt === 'excel') this.exportToExcel(data, name, headers, 'Attendance');
        else this.exportToPDF(data, 'Xaadirka Ardayda', headers);
    },

    // ================================================================
    // STAFF EXPORT WITH INTERACTIVE SELECTION & DELETION
    // ================================================================
    _staffExportSelectedIds: new Set(),

    openStaffExportModal() {
        let modal = document.getElementById('staff-export-modal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'staff-export-modal';
            modal.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.75);backdrop-filter:blur(6px);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;animation:fadeIn 0.2s ease;';
            document.body.appendChild(modal);
        }

        const staffList = Store.state.staff || [];
        this._staffExportSelectedIds = new Set(staffList.map(s => String(s.id)));

        modal.innerHTML = `
            <div style="background:white;width:100%;max-width:1050px;max-height:92vh;border-radius:18px;box-shadow:0 25px 60px rgba(0,0,0,0.3);display:flex;flex-direction:column;overflow:hidden;border:1px solid #e2e8f0;">
                <!-- Header -->
                <div style="background:linear-gradient(135deg,#065f46,#059669);padding:18px 24px;color:white;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid rgba(255,255,255,0.1);">
                    <div style="display:flex;align-items:center;gap:12px;">
                        <div style="width:40px;height:40px;background:rgba(255,255,255,0.2);border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:1.2rem;">
                            <i class="fas fa-chalkboard-teacher"></i>
                        </div>
                        <div>
                            <h3 style="margin:0;font-size:1.15rem;font-weight:800;letter-spacing:-0.01em;">👥 Dhoofinta &amp; Kala Xulashada Shaqaalaha (Staff Export Center)</h3>
                            <p style="margin:2px 0 0 0;font-size:0.78rem;color:#a7f3d0;">Dooro shaqaalaha aad dhoofinayso ama ka reeb kuwa aadan doonayn</p>
                        </div>
                    </div>
                    <button onclick="document.getElementById('staff-export-modal').style.display='none'" style="background:rgba(255,255,255,0.2);color:white;border:none;width:32px;height:32px;border-radius:8px;cursor:pointer;font-size:1rem;display:flex;align-items:center;justify-content:center;">
                        <i class="fas fa-times"></i>
                    </button>
                </div>

                <!-- Top Filter & Selection Bar -->
                <div style="background:#f8fafc;padding:14px 20px;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
                    <div style="display:flex;align-items:center;gap:10px;flex:1;min-width:280px;">
                        <div style="position:relative;flex:1;">
                            <i class="fas fa-search" style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:#94a3b8;font-size:0.85rem;"></i>
                            <input type="text" id="staff-exp-search" placeholder="Raadi magaca, xilka, taleefanka, maaddada..."
                                oninput="SmartImportExport.renderStaffExportTable()"
                                style="width:100%;padding:9px 12px 9px 34px;border:1.5px solid #cbd5e1;border-radius:8px;font-size:0.84rem;outline:none;background:white;">
                        </div>
                        <select id="staff-exp-role-filter" onchange="SmartImportExport.renderStaffExportTable()"
                            style="padding:9px 12px;border:1.5px solid #cbd5e1;border-radius:8px;font-size:0.84rem;outline:none;background:white;font-weight:600;color:#1e293b;cursor:pointer;">
                            <option value="">Dhammaan Xilalka (All Roles)</option>
                            <option value="Teacher">Macallimiinta (Teachers)</option>
                            <option value="Accountant">Xisaabiyeyaasha (Accountants)</option>
                            <option value="Driver">Wadayaasha (Drivers)</option>
                            <option value="Cleaner">Nadaafadda (Cleaners)</option>
                            <option value="Admin">Maamulka (Admins)</option>
                        </select>
                    </div>

                    <div style="display:flex;align-items:center;gap:8px;">
                        <button onclick="SmartImportExport.toggleAllStaffExport(true)" style="padding:8px 12px;background:#e0f2fe;color:#0369a1;border:1px solid #bae6fd;border-radius:8px;cursor:pointer;font-weight:700;font-size:0.78rem;">
                            <i class="fas fa-check-square mr-1"></i> Dooro Dhammaan
                        </button>
                        <button onclick="SmartImportExport.toggleAllStaffExport(false)" style="padding:8px 12px;background:#f1f5f9;color:#64748b;border:1px solid #e2e8f0;border-radius:8px;cursor:pointer;font-weight:700;font-size:0.78rem;">
                            <i class="far fa-square mr-1"></i> Ka Saar Dhammaan
                        </button>
                    </div>
                </div>

                <!-- Summary Counter -->
                <div style="background:#ecfdf5;padding:8px 20px;border-bottom:1px solid #d1fae5;display:flex;align-items:center;justify-content:space-between;font-size:0.82rem;font-weight:700;color:#065f46;">
                    <div>
                        <i class="fas fa-info-circle mr-1" style="color:#10b981;"></i>
                        Wadarta Shaqaalaha Dugsiga: <strong id="staff-exp-total-count">${staffList.length}</strong>
                    </div>
                    <div>
                        La Doortay Dhoofinta: <span id="staff-exp-selected-count" style="background:#10b981;color:white;padding:2px 8px;border-radius:12px;font-size:0.75rem;">${staffList.length}</span>
                    </div>
                </div>

                <!-- Table Container (Scrollable) -->
                <div style="flex:1;overflow-y:auto;max-height:50vh;padding:0;">
                    <table style="width:100%;border-collapse:collapse;font-size:0.83rem;">
                        <thead style="position:sticky;top:0;background:#f1f5f9;z-index:2;border-bottom:2px solid #e2e8f0;">
                            <tr>
                                <th style="padding:10px 14px;text-align:center;width:40px;">
                                    <input type="checkbox" id="staff-exp-master-cb" checked onchange="SmartImportExport.toggleAllStaffExport(this.checked)" style="cursor:pointer;transform:scale(1.15);">
                                </th>
                                <th style="padding:10px 14px;text-align:left;font-weight:800;color:#475569;">ID / Code</th>
                                <th style="padding:10px 14px;text-align:left;font-weight:800;color:#475569;">Magaca Buuxa</th>
                                <th style="padding:10px 14px;text-align:left;font-weight:800;color:#475569;">Xilka (Role)</th>
                                <th style="padding:10px 14px;text-align:left;font-weight:800;color:#475569;">Maaddooyinka</th>
                                <th style="padding:10px 14px;text-align:left;font-weight:800;color:#475569;">Taleefanka</th>
                                <th style="padding:10px 14px;text-align:left;font-weight:800;color:#475569;">Mushaarka</th>
                                <th style="padding:10px 14px;text-align:center;font-weight:800;color:#475569;width:120px;">Ficilada</th>
                            </tr>
                        </thead>
                        <tbody id="staff-export-tbody">
                        </tbody>
                    </table>
                </div>

                <!-- Footer with Export Buttons -->
                <div style="background:#f8fafc;padding:16px 24px;border-top:1px solid #e2e8f0;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
                    <div style="font-size:0.8rem;color:#64748b;">
                        <i class="fas fa-shield-alt mr-1" style="color:#10b981;"></i> Xogta la dhoofiyo waxay ka kooban tahay kaliya shaqaalaha calaamadsan.
                    </div>
                    <div style="display:flex;gap:10px;align-items:center;">
                        <button onclick="SmartImportExport.exportSelectedStaff('excel')" style="padding:10px 18px;background:linear-gradient(135deg,#059669,#10b981);color:white;border:none;border-radius:10px;cursor:pointer;font-weight:800;font-size:0.85rem;display:inline-flex;align-items:center;gap:8px;box-shadow:0 4px 12px rgba(16,185,129,0.35);">
                            <i class="fas fa-file-excel"></i> Dhoofi Excel (.xlsx)
                        </button>
                        <button onclick="SmartImportExport.exportSelectedStaff('csv')" style="padding:10px 18px;background:linear-gradient(135deg,#0369a1,#0284c7);color:white;border:none;border-radius:10px;cursor:pointer;font-weight:800;font-size:0.85rem;display:inline-flex;align-items:center;gap:8px;box-shadow:0 4px 12px rgba(3,105,161,0.35);">
                            <i class="fas fa-file-csv"></i> Dhoofi CSV (.csv)
                        </button>
                        <button onclick="SmartImportExport.exportSelectedStaff('pdf')" style="padding:10px 18px;background:linear-gradient(135deg,#dc2626,#ef4444);color:white;border:none;border-radius:10px;cursor:pointer;font-weight:800;font-size:0.85rem;display:inline-flex;align-items:center;gap:8px;box-shadow:0 4px 12px rgba(220,38,38,0.35);">
                            <i class="fas fa-file-pdf"></i> Dhoofi PDF / Print
                        </button>
                        <button onclick="document.getElementById('staff-export-modal').style.display='none'" style="padding:10px 16px;background:#e2e8f0;color:#334155;border:none;border-radius:10px;cursor:pointer;font-weight:700;font-size:0.85rem;">
                            Xir
                        </button>
                    </div>
                </div>
            </div>
        `;

        modal.style.display = 'flex';
        this.renderStaffExportTable();
    },

    renderStaffExportTable() {
        const tbody = document.getElementById('staff-export-tbody');
        if (!tbody) return;

        const staffList = Store.state.staff || [];
        const searchInput = document.getElementById('staff-exp-search');
        const roleFilter = document.getElementById('staff-exp-role-filter');

        const q = (searchInput ? searchInput.value : '').toLowerCase().trim();
        const rf = (roleFilter ? roleFilter.value : '').toLowerCase().trim();

        const filtered = staffList.filter(s => {
            const name = (s.name || s.full_name || '').toLowerCase();
            const role = (s.role || '').toLowerCase();
            const contact = (s.contact || s.phone || '').toLowerCase();
            const subj = (s.subject || s.specialization || '').toLowerCase();
            const idStr = String(s.id || '').toLowerCase();

            if (rf && !role.includes(rf)) return false;
            if (q) {
                return name.includes(q) || role.includes(q) || contact.includes(q) || subj.includes(q) || idStr.includes(q);
            }
            return true;
        });

        if (filtered.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" style="padding:36px;text-align:center;color:#94a3b8;"><i class="fas fa-user-slash" style="font-size:2rem;margin-bottom:8px;display:block;"></i>Lama helin shaqaale ku habboon shaandhadaada.</td></tr>`;
            return;
        }

        tbody.innerHTML = filtered.map(s => {
            const sid = String(s.id);
            const isChecked = this._staffExportSelectedIds.has(sid);
            const subjects = s.subject || s.specialization || (s.teacherAssignments ? s.teacherAssignments.map(a => a.subjectName).join(', ') : '—');

            return `
                <tr style="border-bottom:1px solid #f1f5f9;background:${isChecked ? '#fff' : '#f8fafc'};opacity:${isChecked ? '1' : '0.6'};transition:all 0.15s;">
                    <td style="padding:10px 14px;text-align:center;">
                        <input type="checkbox" class="staff-exp-row-cb" data-id="${sid}" ${isChecked ? 'checked' : ''}
                            onchange="SmartImportExport.onStaffRowCheck('${sid}', this.checked)"
                            style="cursor:pointer;transform:scale(1.15);">
                    </td>
                    <td style="padding:10px 14px;">
                        <code style="background:#f1f5f9;padding:2px 6px;border-radius:4px;font-weight:700;color:#334155;">${s.id}</code>
                    </td>
                    <td style="padding:10px 14px;">
                        <div style="font-weight:700;color:#1e293b;">${s.name || s.full_name}</div>
                        <div style="font-size:0.72rem;color:#64748b;">${s.email || ''}</div>
                    </td>
                    <td style="padding:10px 14px;">
                        <span style="background:${s.role === 'Teacher' ? '#e0f2fe' : '#fef3c7'};color:${s.role === 'Teacher' ? '#0369a1' : '#92400e'};padding:3px 8px;border-radius:6px;font-size:0.75rem;font-weight:700;">
                            ${s.role || 'Staff'}
                        </span>
                    </td>
                    <td style="padding:10px 14px;color:#475569;font-size:0.78rem;">
                        ${subjects}
                    </td>
                    <td style="padding:10px 14px;color:#475569;font-weight:600;">
                        ${s.contact || s.phone || '—'}
                    </td>
                    <td style="padding:10px 14px;font-weight:700;color:#059669;">
                        $${s.salary || 0}
                    </td>
                    <td style="padding:10px 14px;text-align:center;">
                        <div style="display:flex;align-items:center;justify-content:center;gap:6px;">
                            <button onclick="SmartImportExport.deleteStaffFromExport('${sid}', '${(s.name || '').replace(/'/g, "\\'")}')"
                                style="background:#fee2e2;color:#dc2626;border:1px solid #fca5a5;padding:4px 8px;border-radius:6px;cursor:pointer;font-size:0.75rem;font-weight:700;display:inline-flex;align-items:center;gap:4px;"
                                title="Tirtir shaqaalahan gabi ahaanba nidaamka">
                                <i class="fas fa-trash-alt"></i> Ka saar
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        this.updateStaffExportCount();
    },

    onStaffRowCheck(staffId, isChecked) {
        if (isChecked) this._staffExportSelectedIds.add(String(staffId));
        else this._staffExportSelectedIds.delete(String(staffId));
        this.updateStaffExportCount();
        this.renderStaffExportTable();
    },

    toggleAllStaffExport(selectAll) {
        const staffList = Store.state.staff || [];
        if (selectAll) {
            this._staffExportSelectedIds = new Set(staffList.map(s => String(s.id)));
        } else {
            this._staffExportSelectedIds.clear();
        }
        const masterCb = document.getElementById('staff-exp-master-cb');
        if (masterCb) masterCb.checked = selectAll;
        this.renderStaffExportTable();
    },

    updateStaffExportCount() {
        const el = document.getElementById('staff-exp-selected-count');
        if (el) el.textContent = this._staffExportSelectedIds.size;
        const totalEl = document.getElementById('staff-exp-total-count');
        if (totalEl) totalEl.textContent = (Store.state.staff || []).length;
    },

    async deleteStaffFromExport(staffId, staffName) {
        if (!confirm(`⚠️ Ma hubtaa inaad tirtirto oo aad nidaamka oo idil ka saarto shaqaalahan: "${staffName}"?`)) return;

        // Cascade delete via Store
        Store.state.staff = (Store.state.staff || []).filter(s => String(s.id) !== String(staffId));
        Store.save('staff', Store.state.staff);
        this._staffExportSelectedIds.delete(String(staffId));

        if (window.App && window.App.showToast) window.App.showToast(`✅ Shaqaalaha (${staffName}) waa laga saaray nidaamka!`, 'success');

        this.renderStaffExportTable();

        // Refresh main staff view if open
        if (window.App && window.App.currentView === 'staff') {
            window.App.switchView('staff');
        }
    },

    buildStaffExportData(staffList) {
        const headers = ['ID', 'Name', 'Role', 'Specialization', 'Phone', 'Email', 'Salary', 'Status'];
        const data = staffList.map(s => ({
            'ID': s.id || '',
            'Name': s.name || s.full_name || '',
            'Role': s.role || 'Staff',
            'Specialization': s.subject || s.specialization || (s.teacherAssignments ? s.teacherAssignments.map(a => a.subjectName).join(', ') : ''),
            'Phone': s.contact || s.phone || '',
            'Email': s.email || '',
            'Salary': s.salary || 0,
            'Status': s.status || 'Active'
        }));
        return { data, headers };
    },

    exportSelectedStaff(fmt) {
        const allStaff = Store.state.staff || [];
        const selectedStaff = allStaff.filter(s => this._staffExportSelectedIds.has(String(s.id)));

        if (selectedStaff.length === 0) {
            alert('Fadlan calaamadee ugu yaraan hal shaqaale si aad u dhoofiso.');
            return;
        }

        const { data, headers } = this.buildStaffExportData(selectedStaff);
        const name = 'Staff_Export_' + new Date().toISOString().split('T')[0];

        if (fmt === 'csv') this.exportToCSV(data, name, headers);
        else if (fmt === 'excel') this.exportToExcel(data, name, headers, 'Staff');
        else this.exportToPDF(data, 'Liiska Shaqaalaha & Macallimiinta', headers);
    },

    exportAllStaffQuick(fmt) {
        const allStaff = Store.state.staff || [];
        const { data, headers } = this.buildStaffExportData(allStaff);
        const name = 'All_Staff_Export_' + new Date().toISOString().split('T')[0];

        if (fmt === 'csv') this.exportToCSV(data, name, headers);
        else if (fmt === 'excel') this.exportToExcel(data, name, headers, 'Staff');
        else this.exportToPDF(data, 'Liiska Dhammaan Shaqaalaha Dugsiga', headers);
    },

    // ================================================================
    // ARCHIVE ACTIONS
    // ================================================================
    doArchive() {
        const year  = (document.getElementById('arch-year') || {}).value || '';
        const term  = (document.getElementById('arch-term') || {}).value || '';
        const type  = (document.getElementById('arch-type') || {}).value || '';
        const cls   = (document.getElementById('arch-class') || {}).value || '';
        const label = (document.getElementById('arch-label') || {}).value || '';

        if (!year && !term && !type) {
            alert('Fadlan geli ugu yaraan: Academic Year, Term, ama Exam Type si aad u arshiifto.');
            return;
        }

        const result = this.archiveResults({ academicYear: year, term, examType: type, className: cls, label });
        if (result.error) { alert(result.error); return; }

        alert(`✅ ${result.archived} natiijo waa la arshiifay!`);
        // Refresh archive list
        const container = document.getElementById('arch-list-container');
        if (container) container.innerHTML = this.renderArchiveList(Store.state.archivedResults || []);
    },

    searchArchive(query) {
        const container = document.getElementById('arch-list-container');
        if (!container) return;
        container.innerHTML = this.renderArchiveList(Store.state.archivedResults || [], query);
    },

    viewArchiveDetail(archiveId) {
        const archive = (Store.state.archivedResults || []).find(a => a.id === archiveId);
        if (!archive) return;
        const results = archive.results || [];
        const headers = ['StudentName', 'AdmissionNo', 'HallNo', 'Class', 'Section', 'Subject', 'Score', 'MaxMarks', 'Percentage', 'Grade', 'Rank', 'Passed', 'Remarks'];
        const data = results.map(r => ({
            StudentName: r.studentName || '', AdmissionNo: r.admissionNo || '', HallNo: r.hallNo || '',
            Class: r.className || '', Section: r.section || '', Subject: r.subjectName || '',
            Score: r.score || '', MaxMarks: r.maxMarks || '', Percentage: r.percentage || '',
            Grade: r.grade || '', Rank: r.rank || '', Passed: r.passed ? 'Yes' : 'No', Remarks: r.remarks || '',
        }));
        this.exportToPDF(data, archive.label || 'Archive Detail', headers);
    },

    exportArchive(archiveId, fmt) {
        const archive = (Store.state.archivedResults || []).find(a => a.id === archiveId);
        if (!archive) return;
        const results = archive.results || [];
        const headers = ['StudentName', 'AdmissionNo', 'HallNo', 'Class', 'Section', 'SubjectName', 'Score', 'MaxMarks', 'Percentage', 'Grade', 'GradePoint', 'Rank', 'Passed', 'Remarks', 'Term', 'ExamType', 'AcademicYear'];
        const data = results.map(r => ({
            StudentName: r.studentName || '', AdmissionNo: r.admissionNo || '', HallNo: r.hallNo || '',
            Class: r.className || '', Section: r.section || 'A', SubjectName: r.subjectName || '',
            Score: r.score !== undefined ? r.score : '', MaxMarks: r.maxMarks || '',
            Percentage: r.percentage !== undefined ? r.percentage : '', Grade: r.grade || '',
            GradePoint: r.gradePoint !== undefined ? r.gradePoint : '', Rank: r.rank || '',
            Passed: r.passed ? 'Yes' : 'No', Remarks: r.remarks || '',
            Term: r.term || '', ExamType: r.examType || '', AcademicYear: r.academicYear || '',
        }));
        const filename = ('Archive_' + (archive.label || archiveId)).replace(/[^a-zA-Z0-9_-]/g, '_');
        if (fmt === 'csv') this.exportToCSV(data, filename, headers);
        else if (fmt === 'excel') this.exportToExcel(data, filename, headers, 'Archive');
        else this.exportToPDF(data, archive.label || 'Archive', headers);
    },

    deleteArchive(archiveId) {
        if (!confirm('Miyaad hubsataa inaad tirirto arshiifkan? Falkan lama ceshan karo.')) return;
        let archived = Store.state.archivedResults || [];
        archived = archived.filter(a => a.id !== archiveId);
        Store.save('archivedResults', archived);
        Store.state.archivedResults = archived;
        Store.logAction('DELETE_ARCHIVE', 'ResultArchive', `Deleted archive: ${archiveId}`);
        const container = document.getElementById('arch-list-container');
        if (container) container.innerHTML = this.renderArchiveList(archived);
    },

    alertHTML(type, msg) {
        const colors = {
            success: { bg: '#f0fdf4', border: '#86efac', color: '#166534' },
            danger:  { bg: '#fef2f2', border: '#fca5a5', color: '#991b1b' },
            warning: { bg: '#fffbeb', border: '#fde68a', color: '#92400e' },
            info:    { bg: '#eff6ff', border: '#bfdbfe', color: '#1d4ed8' },
        };
        const c = colors[type] || colors.info;
        return `<div style="background:${c.bg};border:1.5px solid ${c.border};border-radius:10px;padding:14px;color:${c.color};font-size:0.85rem;margin-top:10px;">${msg}</div>`;
    },

    // ================================================================
    // SYSTEM SYNC — Export & Import ALL data between two Zaakir Systems
    // ================================================================

    /**
     * Returns the list of all school-prefixed + global localStorage keys
     * that belong to Zaakir System data.
     */
    _getSyncKeys() {
        const perSchoolKeys = [
            'students','staff','enquiries','timetable','fees','attendance',
            'vehicles','routes','books','borrowedBooks','classes','subjects',
            'examResults','archivedResults','staffAttendance','hrLeaves',
            'hrAttendances','hrPayrollSetups','hrPayruns','votes','candidates',
            'positions','competitions','competitionRegistrations','competitionAnnouncements',
            'examConfigs','diaries','timetableConfigs','electionConfig','elections',
            'competitionSettings',
        ];
        const globalKeys = [
            'zaakir_schools','sys_settings','sys_master_staff','rolePermissions',
            'zaakir_fin_transactions','zaakir_fin_approvals','zaakir_cash_registers',
            'zaakir_bank_reconciliations','zaakir_fin_audit_trail','zaakir_fee_structures',
            'hq_staff_reports','auditLogs',
        ];
        const schools = JSON.parse(localStorage.getItem('zaakir_schools') || '[]');
        const allKeys = [...globalKeys];
        schools.forEach(s => {
            const pre = s.id + '_';
            perSchoolKeys.forEach(k => allKeys.push(pre + k));
        });
        // Also sweep actual localStorage for any zaakir-prefixed keys not listed
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && !allKeys.includes(k) && (
                k.startsWith('school_') || k.startsWith('zaakir_') ||
                k.startsWith('sys_') || k === 'rolePermissions' || k === 'active_school_id'
            )) {
                allKeys.push(k);
            }
        }
        return [...new Set(allKeys)];
    },

    /**
     * Export ALL Zaakir System data as a .zaakir JSON backup file.
     */
    exportSystemBackup() {
        const keys = this._getSyncKeys();
        const storage = {};
        keys.forEach(k => {
            const v = localStorage.getItem(k);
            if (v !== null) storage[k] = v;
        });

        const schools = JSON.parse(localStorage.getItem('zaakir_schools') || '[]');
        const settings = JSON.parse(localStorage.getItem('sys_settings') || '{}');
        const backup = {
            _meta: {
                version: '3.0',
                exportedAt: new Date().toISOString(),
                exportedBy: (Store.state.user || {}).username || 'Admin',
                systemName: settings.systemName || 'Zaakir System',
                schoolCount: schools.length,
                schools: schools.map(s => ({ id: s.id, name: s.name })),
                keyCount: Object.keys(storage).length,
            },
            storage,
        };

        const json = JSON.stringify(backup, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const dt = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        a.href = url;
        a.download = `ZaakirBackup_${dt}.zaakir`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        Store.logAction('SYSTEM_BACKUP_EXPORT', 'SystemSync', `Exported full system backup (${Object.keys(storage).length} keys)`);
        return Object.keys(storage).length;
    },

    /**
     * Read and parse a .zaakir backup file, return { _meta, storage }.
     */
    _parseBackupFile(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = e => {
                try {
                    const data = JSON.parse(e.target.result);
                    if (!data.storage) throw new Error('Faylku ma aha qaab sax ah oo .zaakir ah (storage field lama helin).');
                    resolve(data);
                } catch (err) {
                    reject(new Error('Khalad akhriisiga faylka: ' + err.message));
                }
            };
            reader.onerror = () => reject(new Error('Faylka la akhriyay kuma guulaysan.'));
            reader.readAsText(file, 'utf-8');
        });
    },

    /**
     * Smart merge two arrays by a unique key (id or admissionNo etc.).
     * Incoming records WIN over existing (upsert).
     */
    _mergeArray(existing, incoming, idFn) {
        const map = new Map();
        existing.forEach(r => map.set(idFn(r), r));
        let added = 0, updated = 0;
        incoming.forEach(r => {
            const key = idFn(r);
            if (key && map.has(key)) { updated++; }
            else { added++; }
            map.set(key || ('_' + Math.random()), r);
        });
        return { merged: Array.from(map.values()), added, updated };
    },

    /**
     * Smart-import a .zaakir backup: merge every key into local localStorage.
     * Arrays are merged (no duplicates). Objects are deep-merged. Scalars are replaced.
     */
    _applyBackup(data, mode) {
        const report = { merged: 0, added: 0, keys: 0, schools: 0, errors: [] };
        const incoming = data.storage || {};

        // 1. Merge schools list first
        try {
            const localSchools = JSON.parse(localStorage.getItem('zaakir_schools') || '[]');
            const incomingSchools = JSON.parse(incoming['zaakir_schools'] || '[]');
            const { merged: mergedSchools, added } = this._mergeArray(localSchools, incomingSchools, s => s.id);
            localStorage.setItem('zaakir_schools', JSON.stringify(mergedSchools));
            report.schools = added;
        } catch (e) { report.errors.push('Schools merge: ' + e.message); }

        // 2. Merge / replace every other key
        const arrIdFns = {
            students:              r => r.admissionNo || r.id,
            staff:                 r => r.id || r.username,
            examResults:           r => r.id || (r.studentId + '|' + r.subjectId + '|' + r.term + '|' + r.examType + '|' + r.academicYear),
            archivedResults:       r => r.id,
            attendance:            r => r.id || (r.studentId + '|' + r.date),
            staffAttendance:       r => r.id || (r.staffId + '|' + r.date),
            hrLeaves:              r => r.id,
            hrAttendances:         r => r.id,
            hrPayrollSetups:       r => r.id,
            hrPayruns:             r => r.id,
            fees:                  r => r.id,
            classes:               r => r.id || r.name,
            subjects:              r => r.id || r.name,
            books:                 r => r.id,
            borrowedBooks:         r => r.id,
            vehicles:              r => r.id,
            routes:                r => r.id,
            enquiries:             r => r.id,
            votes:                 r => r.id,
            candidates:            r => r.id,
            positions:             r => r.id,
            competitions:          r => r.id,
            competitionRegistrations: r => r.id,
            competitionAnnouncements: r => r.id,
            elections:             r => r.id,
            examConfigs:           r => r.id,
            diaries:               r => r.id,
            timetable:             r => r.id,
            zaakir_fin_transactions:   r => r.id,
            zaakir_fin_approvals:      r => r.id,
            zaakir_cash_registers:     r => r.id,
            zaakir_bank_reconciliations: r => r.id,
            zaakir_fin_audit_trail:    r => r.id,
            zaakir_fee_structures:     r => r.id,
            hq_staff_reports:          r => r.id,
            auditLogs:                 r => r.id,
        };

        Object.keys(incoming).forEach(key => {
            if (key === 'zaakir_schools') return; // already done
            try {
                const rawIncoming = incoming[key];
                if (!rawIncoming) return;

                // Determine base key (strip school prefix) to find merge fn
                const baseKey = key.replace(/^school_\d+_/, '').replace(/^[a-z0-9]+_[a-z]+_/, k => {
                    // Try stripping known school id patterns
                    const schools = JSON.parse(localStorage.getItem('zaakir_schools') || '[]');
                    for (const s of schools) {
                        if (key.startsWith(s.id + '_')) return '';
                    }
                    return k;
                });
                // re-do: strip any known school prefix
                let trueBaseKey = key;
                const allSchools = JSON.parse(localStorage.getItem('zaakir_schools') || '[]');
                for (const s of allSchools) {
                    if (key.startsWith(s.id + '_')) {
                        trueBaseKey = key.slice(s.id.length + 1);
                        break;
                    }
                }

                const idFn = arrIdFns[key] || arrIdFns[trueBaseKey];

                // Try to parse as array
                let parsed;
                try { parsed = JSON.parse(rawIncoming); } catch { parsed = rawIncoming; }

                if (Array.isArray(parsed) && idFn) {
                    // Smart merge
                    const localRaw = localStorage.getItem(key);
                    const local = localRaw ? JSON.parse(localRaw) : [];
                    const localArr = Array.isArray(local) ? local : [];
                    const { merged, added, updated } = this._mergeArray(localArr, parsed, idFn);
                    localStorage.setItem(key, JSON.stringify(merged));
                    report.added += added;
                    report.merged += updated;
                } else if (mode === 'merge' && Array.isArray(parsed) && !idFn) {
                    // Arrays without known ID fn — concatenate + dedupe by JSON
                    const localRaw = localStorage.getItem(key);
                    const local = localRaw ? JSON.parse(localRaw) : [];
                    const localArr = Array.isArray(local) ? local : [];
                    const combined = [...localArr];
                    const existingJson = new Set(localArr.map(r => JSON.stringify(r)));
                    parsed.forEach(r => {
                        if (!existingJson.has(JSON.stringify(r))) combined.push(r);
                    });
                    localStorage.setItem(key, JSON.stringify(combined));
                    report.added += parsed.length;
                } else if (mode === 'overwrite') {
                    localStorage.setItem(key, rawIncoming);
                } else {
                    // merge mode: for objects / scalars — prefer incoming only if local missing
                    const existingLocal = localStorage.getItem(key);
                    if (!existingLocal) {
                        localStorage.setItem(key, rawIncoming);
                        report.added++;
                    } else {
                        // For plain objects try deep merge
                        try {
                            const localObj = JSON.parse(existingLocal);
                            if (typeof parsed === 'object' && !Array.isArray(parsed)) {
                                const deepMerged = Object.assign({}, localObj, parsed);
                                localStorage.setItem(key, JSON.stringify(deepMerged));
                                report.merged++;
                            } else {
                                // scalar — overwrite
                                localStorage.setItem(key, rawIncoming);
                            }
                        } catch {
                            localStorage.setItem(key, rawIncoming);
                        }
                    }
                }
                report.keys++;
            } catch (e) {
                report.errors.push(`Key "${key}": ${e.message}`);
            }
        });

        return report;
    },

    /**
     * Handle .zaakir file selection for sync import
     */
    async handleSyncFileSelect(event) {
        const file = event.target.files[0];
        if (!file) return;
        await this._processSyncFile(file);
        event.target.value = '';
    },

    async handleSyncDrop(event) {
        event.preventDefault();
        const dz = document.getElementById('sync-drop-zone');
        if (dz) dz.style.background = '#f0f9ff';
        const file = event.dataTransfer.files[0];
        if (!file) return;
        await this._processSyncFile(file);
    },

    async _processSyncFile(file) {
        const previewEl = document.getElementById('sync-preview');
        if (previewEl) previewEl.innerHTML = `<div style="text-align:center;padding:24px;"><i class="fas fa-spinner fa-spin" style="font-size:2rem;color:#6366f1;"></i><div style="color:#64748b;margin-top:10px;">Faylka waa la akhriyaa...</div></div>`;
        try {
            const data = await this._parseBackupFile(file);
            const meta = data._meta || {};
            const keyCount = Object.keys(data.storage || {}).length;
            const schools = meta.schools || [];

            // Store parsed data temporarily
            this._pendingSyncData = data;

            const html = `
                <div style="background:white;border-radius:14px;border:2px solid #6366f1;overflow:hidden;margin-top:16px;">
                    <div style="background:linear-gradient(135deg,#4f46e5,#7c3aed);padding:16px 20px;display:flex;align-items:center;gap:12px;">
                        <i class="fas fa-file-import" style="color:white;font-size:1.4rem;"></i>
                        <div>
                            <div style="color:white;font-weight:800;font-size:1rem;">${meta.systemName || 'Zaakir System'} — Backup Found</div>
                            <div style="color:rgba(255,255,255,0.8);font-size:0.75rem;">Dhoofiyay: ${meta.exportedAt ? new Date(meta.exportedAt).toLocaleString() : 'N/A'} | Isticmaalaha: ${meta.exportedBy || '—'}</div>
                        </div>
                    </div>
                    <div style="padding:20px;">
                        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:16px;">
                            <div style="background:#eff6ff;border-radius:10px;padding:14px;text-align:center;">
                                <div style="font-size:1.6rem;font-weight:900;color:#1d4ed8;">${keyCount}</div>
                                <div style="font-size:0.75rem;color:#3b82f6;font-weight:600;">XOGTA (Keys)</div>
                            </div>
                            <div style="background:#f0fdf4;border-radius:10px;padding:14px;text-align:center;">
                                <div style="font-size:1.6rem;font-weight:900;color:#166534;">${meta.schoolCount || schools.length}</div>
                                <div style="font-size:0.75rem;color:#16a34a;font-weight:600;">DUGSIYO</div>
                            </div>
                            <div style="background:#faf5ff;border-radius:10px;padding:14px;text-align:center;">
                                <div style="font-size:1.6rem;font-weight:900;color:#6b21a8;">${meta.version || '?'}</div>
                                <div style="font-size:0.75rem;color:#9333ea;font-weight:600;">VERSION</div>
                            </div>
                        </div>
                        ${schools.length ? `<div style="background:#f8fafc;border-radius:10px;padding:12px;margin-bottom:16px;font-size:0.82rem;color:#475569;">
                            <strong>Dugsiyo ku jira backup-ka:</strong><br>
                            ${schools.map(s => `<span style="background:#e0e7ff;color:#3730a3;padding:2px 8px;border-radius:8px;margin:2px 3px 2px 0;display:inline-block;">${s.name || s.id}</span>`).join('')}
                        </div>` : ''}
                        <div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:12px;margin-bottom:16px;font-size:0.82rem;color:#9a3412;">
                            <i class="fas fa-info-circle mr-1"></i>
                            <strong>Nidaamka Merge (isku xidida xogta):</strong> Ardayga, Shaqaalaha, Natiijooyinka iyo xogta kale ee hore jira waxa loo cusboonaysiinayaa. Cusub waxa lagu darayaa. Xogta guud (settings) waxa la isku dhufanayaa.
                        </div>
                        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;margin-bottom:16px;">
                            <label style="font-size:0.82rem;font-weight:700;color:#334155;margin-bottom:8px;display:block;">Nooca Soo-galinta:</label>
                            <div style="display:flex;gap:10px;">
                                <label style="flex:1;cursor:pointer;display:flex;align-items:center;gap:8px;background:#eff6ff;border:2px solid #3b82f6;border-radius:8px;padding:10px;">
                                    <input type="radio" name="sync-mode" value="merge" checked style="accent-color:#3b82f6;">
                                    <div>
                                        <div style="font-weight:700;color:#1d4ed8;font-size:0.85rem;"><i class="fas fa-code-branch mr-1"></i>Smart Merge</div>
                                        <div style="font-size:0.72rem;color:#3b82f6;">Xogta cusub iyo hore waa la isku darsaa. Ma tirtirto xogta hore.</div>
                                    </div>
                                </label>
                                <label style="flex:1;cursor:pointer;display:flex;align-items:center;gap:8px;background:#fef2f2;border:2px solid #f87171;border-radius:8px;padding:10px;">
                                    <input type="radio" name="sync-mode" value="overwrite" style="accent-color:#ef4444;">
                                    <div>
                                        <div style="font-weight:700;color:#dc2626;font-size:0.85rem;"><i class="fas fa-exclamation-triangle mr-1"></i>Overwrite</div>
                                        <div style="font-size:0.72rem;color:#ef4444;">Xogta hore waxa la beddeli doonaa. FIIRO GAAR AH!</div>
                                    </div>
                                </label>
                            </div>
                        </div>
                        <div style="display:flex;gap:10px;">
                            <button onclick="SmartImportExport.confirmSyncImport()" style="flex:1;padding:13px;background:linear-gradient(135deg,#4f46e5,#7c3aed);color:white;border:none;border-radius:10px;cursor:pointer;font-weight:700;font-size:0.95rem;">
                                <i class="fas fa-sync-alt mr-2"></i>Bilow Sync / Isku Xog Ka Dhig
                            </button>
                            <button onclick="document.getElementById('sync-preview').innerHTML=''; SmartImportExport._pendingSyncData=null;" style="padding:13px 18px;background:#f1f5f9;color:#64748b;border:none;border-radius:10px;cursor:pointer;font-weight:700;">
                                <i class="fas fa-times"></i>
                            </button>
                        </div>
                    </div>
                </div>`;
            if (previewEl) previewEl.innerHTML = html;
        } catch (err) {
            if (previewEl) previewEl.innerHTML = this.alertHTML('danger', err.message);
        }
    },

    confirmSyncImport() {
        if (!this._pendingSyncData) { alert('Ma jiraan xog la keenay.'); return; }
        const modeEl = document.querySelector('input[name="sync-mode"]:checked');
        const mode = modeEl ? modeEl.value : 'merge';
        const meta = this._pendingSyncData._meta || {};

        const warnMsg = mode === 'overwrite'
            ? `⚠️ DIGNIIN: Hababka Overwrite ayaa dhammaan xogta hore tirtiri doona!\n\nMiyaad hubsataa inaad sii wadato?`
            : `Miyaad hubsataa inaad xogta "${meta.systemName || 'backup'}" ku isku dartid nidaamkan?\n\nMode: Smart Merge (Xogta hore lama tirtiro, cusub waxa lagu daraa)`;

        if (!confirm(warnMsg)) return;

        const previewEl = document.getElementById('sync-preview');
        if (previewEl) previewEl.innerHTML = `<div style="text-align:center;padding:24px;"><i class="fas fa-spinner fa-spin" style="font-size:2rem;color:#6366f1;"></i><div style="color:#64748b;margin-top:10px;">Xogta waa la isku daraa... Fadlan sug.</div></div>`;

        setTimeout(() => {
            try {
                const report = this._applyBackup(this._pendingSyncData, mode);
                this._pendingSyncData = null;

                // Reload Store state from localStorage
                if (Store.initSchool) {
                    try { Store.initSchool(Store.activeSchoolId); } catch(e) {}
                }

                const errHtml = report.errors.length
                    ? `<br><strong style="color:#dc2626;">⚠️ Khaladaad (${report.errors.length}):</strong><ul style="margin:4px 0;padding-left:16px;font-size:0.78rem;">${report.errors.slice(0,8).map(e=>`<li>${e}</li>`).join('')}</ul>`
                    : '';

                Store.logAction('SYSTEM_SYNC_IMPORT', 'SystemSync',
                    `Sync import (${mode}): ${report.keys} keys, +${report.added} new, ~${report.merged} merged, ${report.schools} new schools`);

                if (previewEl) previewEl.innerHTML = this.alertHTML('success',
                    `✅ <strong>Sync guulaysatay!</strong><br>
                    📦 Keys la hawlgeliyay: <strong>${report.keys}</strong> &nbsp;|&nbsp;
                    ➕ Cusub: <strong>${report.added}</strong> &nbsp;|&nbsp;
                    🔄 Cusboonaysiiyay: <strong>${report.merged}</strong> &nbsp;|&nbsp;
                    🏫 Dugsi cusub: <strong>${report.schools}</strong>
                    ${errHtml}
                    <br><br>
                    <button onclick="location.reload()" style="padding:9px 20px;background:#166534;color:white;border:none;border-radius:8px;cursor:pointer;font-weight:700;margin-top:6px;">
                        <i class="fas fa-refresh mr-1"></i>Cusboonsii Bogga (Reload)
                    </button>`
                );
            } catch (err) {
                if (previewEl) previewEl.innerHTML = this.alertHTML('danger', 'Khalad dhacay: ' + err.message);
            }
        }, 80);
    },

    // Add sync tab to existing tabs list
    getSyncTabHTML() {
        const schools = JSON.parse(localStorage.getItem('zaakir_schools') || '[]');
        const settings = JSON.parse(localStorage.getItem('sys_settings') || '{}');
        const totalKeys = this._getSyncKeys().filter(k => localStorage.getItem(k) !== null).length;

        return `
        <div style="max-width:1400px;margin:0 auto;padding:0 16px;">

            <!-- Sync Header -->
            <div style="background:linear-gradient(135deg,#0f172a,#1e3a5f,#1d4ed8);border-radius:16px;padding:24px 28px;margin-bottom:24px;display:flex;align-items:center;gap:20px;">
                <div style="background:rgba(255,255,255,0.15);border-radius:12px;padding:16px;flex-shrink:0;">
                    <i class="fas fa-sync-alt" style="color:white;font-size:2rem;"></i>
                </div>
                <div style="flex:1;">
                    <h2 style="color:white;font-size:1.4rem;font-weight:900;margin:0;">Smart System-to-System Sync</h2>
                    <p style="color:rgba(255,255,255,0.75);margin:4px 0 0;font-size:0.85rem;">
                        Laba Zaakir System oo kala duwan isku xog ka dhig — export/import xog oo dhan smart merge ah.
                    </p>
                </div>
                <div style="display:flex;gap:14px;flex-shrink:0;">
                    <div style="text-align:center;background:rgba(255,255,255,0.15);border-radius:10px;padding:10px 18px;">
                        <div style="color:white;font-size:1.4rem;font-weight:900;">${schools.length}</div>
                        <div style="color:rgba(255,255,255,0.8);font-size:0.72rem;font-weight:600;">DUGSIYO</div>
                    </div>
                    <div style="text-align:center;background:rgba(255,255,255,0.15);border-radius:10px;padding:10px 18px;">
                        <div style="color:white;font-size:1.4rem;font-weight:900;">${totalKeys}</div>
                        <div style="color:rgba(255,255,255,0.8);font-size:0.72rem;font-weight:600;">XOG KEYS</div>
                    </div>
                </div>
            </div>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:22px;">

                <!-- LEFT: EXPORT -->
                <div style="background:white;border-radius:16px;border:1px solid #e2e8f0;overflow:hidden;">
                    <div style="background:linear-gradient(135deg,#059669,#047857);padding:18px 22px;display:flex;align-items:center;gap:12px;">
                        <div style="background:rgba(255,255,255,0.2);border-radius:10px;padding:10px;">
                            <i class="fas fa-cloud-download-alt" style="color:white;font-size:1.3rem;"></i>
                        </div>
                        <div>
                            <div style="color:white;font-weight:800;font-size:1rem;">Dhoofinta Xogta (Export Backup)</div>
                            <div style="color:rgba(255,255,255,0.8);font-size:0.75rem;">Dhammaan xogta nidaamka ku keydi faylka .zaakir</div>
                        </div>
                    </div>
                    <div style="padding:22px;">

                        <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:14px;margin-bottom:18px;font-size:0.82rem;color:#166534;">
                            <i class="fas fa-shield-alt mr-1"></i>
                            <strong>Maxaa la dhoofiyaa:</strong><br>
                            <ul style="margin:6px 0 0;padding-left:18px;">
                                <li>Dhammaan ardayda, shaqaalaha, fasalada, maadooyinka</li>
                                <li>Natiijooyinka imtixaannadda & arshiifka</li>
                                <li>Lacagaha, xaadirka, jadwalka wakhtiga</li>
                                <li>Doorashada, tartanka, xog-ururinta</li>
                                <li>HR, payroll, maktabadda, gaadiidka</li>
                                <li>Dugsiyada, settings, permissions, audit logs</li>
                            </ul>
                        </div>

                        ${schools.length ? `
                        <div style="background:#f8fafc;border-radius:10px;padding:12px;margin-bottom:18px;font-size:0.82rem;color:#475569;">
                            <strong>Dugsiyo la dhoofiyaa (${schools.length}):</strong><br style="margin-bottom:6px;">
                            ${schools.map(s => `<span style="background:#d1fae5;color:#065f46;padding:2px 8px;border-radius:8px;margin:2px 3px 2px 0;display:inline-block;font-weight:600;">${s.name || s.id}</span>`).join('')}
                        </div>` : `<div style="background:#fff7ed;border-radius:10px;padding:12px;margin-bottom:18px;font-size:0.82rem;color:#9a3412;"><i class="fas fa-exclamation-triangle mr-1"></i>Ma jiraan dugsiyo la diiwaangeliyay.</div>`}

                        <button onclick="SmartImportExport.doExportBackup()" id="sync-export-btn"
                            style="width:100%;padding:15px;background:linear-gradient(135deg,#059669,#047857);color:white;border:none;border-radius:12px;cursor:pointer;font-weight:700;font-size:1rem;display:flex;align-items:center;justify-content:center;gap:10px;">
                            <i class="fas fa-download"></i>
                            Dhoofin / Export .zaakir Backup
                        </button>
                        <div id="sync-export-result" style="margin-top:10px;"></div>
                    </div>
                </div>

                <!-- RIGHT: IMPORT -->
                <div style="background:white;border-radius:16px;border:1px solid #e2e8f0;overflow:hidden;">
                    <div style="background:linear-gradient(135deg,#4f46e5,#7c3aed);padding:18px 22px;display:flex;align-items:center;gap:12px;">
                        <div style="background:rgba(255,255,255,0.2);border-radius:10px;padding:10px;">
                            <i class="fas fa-cloud-upload-alt" style="color:white;font-size:1.3rem;"></i>
                        </div>
                        <div>
                            <div style="color:white;font-weight:800;font-size:1rem;">Soo Galinta Xogta (Import & Merge)</div>
                            <div style="color:rgba(255,255,255,0.8);font-size:0.75rem;">Faylka .zaakir ka soo geli nidaamka kale</div>
                        </div>
                    </div>
                    <div style="padding:22px;">

                        <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:14px;margin-bottom:18px;font-size:0.82rem;color:#1d4ed8;">
                            <i class="fas fa-magic mr-1"></i>
                            <strong>Smart Merge:</strong> Ardayga hore jira waxa loo cusboonaysiinayaa, cusub waxa lagu daraa. Xogta kale ee hore lama tirtiro. Dugsiyada cusub si toos ah ayaa loo daraa.
                        </div>

                        <div id="sync-drop-zone"
                            style="border:3px dashed #6366f1;border-radius:14px;padding:36px 20px;text-align:center;cursor:pointer;background:#fafbff;transition:all 0.2s;margin-bottom:14px;"
                            onclick="document.getElementById('sync-file-input').click()"
                            ondragover="event.preventDefault();this.style.background='#e0e7ff';this.style.borderColor='#4f46e5';"
                            ondragleave="this.style.background='#fafbff';this.style.borderColor='#6366f1';"
                            ondrop="SmartImportExport.handleSyncDrop(event)">
                            <i class="fas fa-file-import" style="font-size:2.5rem;color:#6366f1;margin-bottom:12px;display:block;"></i>
                            <div style="font-weight:800;color:#4338ca;font-size:1rem;margin-bottom:4px;">Riix halkan ama jiid faylka</div>
                            <div style="font-size:0.78rem;color:#64748b;">Ku taageerta faylka <strong>.zaakir</strong></div>
                            <div style="font-size:0.72rem;color:#94a3b8;margin-top:4px;">Faylkan waa xog dhoofiyey nidaam kale oo Zaakir ah</div>
                        </div>
                        <input type="file" id="sync-file-input" accept=".zaakir,.json" style="display:none;" onchange="SmartImportExport.handleSyncFileSelect(event)">

                        <div id="sync-preview"></div>
                    </div>
                </div>
            </div>

            <!-- HOW IT WORKS -->
            <div style="background:white;border-radius:14px;border:1px solid #e2e8f0;padding:22px;margin-top:22px;">
                <div style="font-weight:800;color:#1e293b;font-size:1rem;margin-bottom:14px;"><i class="fas fa-info-circle" style="color:#6366f1;margin-right:8px;"></i>Sida Nidaamka u Shaqeeyo</div>
                <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:14px;">
                    <div style="background:#f0fdf4;border-radius:10px;padding:14px;text-align:center;">
                        <i class="fas fa-laptop" style="font-size:1.5rem;color:#059669;margin-bottom:8px;display:block;"></i>
                        <div style="font-weight:700;color:#065f46;font-size:0.85rem;">Nidaaska 1aad</div>
                        <div style="font-size:0.75rem;color:#16a34a;margin-top:4px;">Riix "Export Backup" oo soo daji faylka .zaakir</div>
                    </div>
                    <div style="background:#fef3c7;border-radius:10px;padding:14px;text-align:center;">
                        <i class="fas fa-usb" style="font-size:1.5rem;color:#d97706;margin-bottom:8px;display:block;"></i>
                        <div style="font-weight:700;color:#92400e;font-size:0.85rem;">USB / Share</div>
                        <div style="font-size:0.75rem;color:#b45309;margin-top:4px;">Ku waaddi faylka USB-ga ama email-ka nidaaska 2aad</div>
                    </div>
                    <div style="background:#eff6ff;border-radius:10px;padding:14px;text-align:center;">
                        <i class="fas fa-laptop" style="font-size:1.5rem;color:#2563eb;margin-bottom:8px;display:block;"></i>
                        <div style="font-weight:700;color:#1d4ed8;font-size:0.85rem;">Nidaaska 2aad</div>
                        <div style="font-size:0.75rem;color:#3b82f6;margin-top:4px;">Fur Import & Merge, keen faylka, dooro Smart Merge</div>
                    </div>
                    <div style="background:#faf5ff;border-radius:10px;padding:14px;text-align:center;">
                        <i class="fas fa-check-circle" style="font-size:1.5rem;color:#7c3aed;margin-bottom:8px;display:block;"></i>
                        <div style="font-weight:700;color:#5b21b6;font-size:0.85rem;">Dhamaystiran</div>
                        <div style="font-size:0.75rem;color:#7c3aed;margin-top:4px;">Laba nidaam waa la isku darsamay — xog wada ah!</div>
                    </div>
                </div>
            </div>

        </div>`;
    },

    doExportBackup() {
        const btn = document.getElementById('sync-export-btn');
        const resultEl = document.getElementById('sync-export-result');
        if (btn) { btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-2"></i>Waa la dhoofiyaa...'; btn.disabled = true; }
        setTimeout(() => {
            try {
                const count = this.exportSystemBackup();
                if (resultEl) resultEl.innerHTML = this.alertHTML('success',
                    `✅ <strong>Backup guulaysatay!</strong> ${count} xog-key ayaa faylka lagu keydsaday (.zaakir)`);
            } catch (e) {
                if (resultEl) resultEl.innerHTML = this.alertHTML('danger', 'Khalad: ' + e.message);
            }
            if (btn) { btn.innerHTML = '<i class="fas fa-download mr-2"></i>Dhoofin / Export .zaakir Backup'; btn.disabled = false; }
        }, 80);
    },

    // ================================================================
    // UNIFIED SMART IMPORT HANDLERS (Matching New UI)
    // ================================================================
    _pendingUnifiedRows: null,

    onEntityChange(entityType) {
        const ctx = document.getElementById('imp-result-context');
        if (ctx) ctx.style.display = (entityType === 'result') ? 'block' : 'none';
        if (entityType === 'result') {
            const cls = (document.getElementById('imp-res-class') || {}).value || '';
            this.onResultClassChange(cls);
        }
        this._resetPreview();
    },

    onResultClassChange(className) {
        const badgesContainer = document.getElementById('imp-res-subjects-badges');
        const infoEl = document.getElementById('imp-res-class-info');
        const allSubjects = Store.state.subjects || [];
        const allStudents = Store.state.students || [];

        let classSubjects = [];
        let classStudents = [];

        if (className) {
            classSubjects = allSubjects.filter(s => s.class === className || s.className === className || !s.class);
            classStudents = allStudents.filter(s => s.class === className);
        } else {
            classSubjects = allSubjects;
            classStudents = allStudents;
        }

        // Deduplicate subjects by name
        const uniqueSubjectNames = [];
        const seen = new Set();
        classSubjects.forEach(s => {
            if (s.name && !seen.has(s.name.toLowerCase())) {
                seen.add(s.name.toLowerCase());
                uniqueSubjectNames.push(s.name);
            }
        });

        if (badgesContainer) {
            if (uniqueSubjectNames.length) {
                badgesContainer.innerHTML = uniqueSubjectNames.map(name => 
                    `<span style="background:#e0e7ff;color:#3730a3;border:1px solid #c7d2fe;padding:3px 9px;border-radius:12px;font-size:0.73rem;font-weight:700;display:inline-flex;align-items:center;gap:4px;">
                        📚 ${name}
                    </span>`
                ).join('');
            } else {
                badgesContainer.innerHTML = `<span style="font-size:0.72rem;color:#94a3b8;font-style:italic;">Maadooyin gaar ah laguma hayo fasalkan (Default subjects apply)</span>`;
            }
        }

        if (infoEl) {
            infoEl.textContent = className 
                ? `Fasalka ${className}: ${classStudents.length} Arday | ${uniqueSubjectNames.length} Maadooid`
                : `${allStudents.length} Arday | ${uniqueSubjectNames.length} Maadooid (All)`;
        }
    },

    downloadTemplate(fmt) {
        const entity = (document.getElementById('imp-entity-type') || {}).value || 'student';
        const activeAy = (typeof Store !== 'undefined' && Store.getActiveAcademicYear) ? Store.getActiveAcademicYear() : null;
        const curYear = new Date().getFullYear();
        const defaultYear = activeAy?.name || `${curYear-1}-${curYear}`;
        if (entity === 'student') {
            const sample = [{ Name: 'Faarax Cali', AdmissionNo: 'ADM-001', HallNo: 'H-01', Class: 'Fasalka 1aad', Section: 'A', AcademicYear: defaultYear, Gender: 'Male', DOB: '2010-05-15', Phone: '0612345678', ParentName: 'Cali Maxamed', ParentPhone: '0691234567', Address: 'Mogadishu', Status: 'Active', Username: 'faarax01', Password: '123' }];
            const cols = ['Name', 'AdmissionNo', 'HallNo', 'Class', 'Section', 'AcademicYear', 'Gender', 'DOB', 'Phone', 'ParentName', 'ParentPhone', 'Address', 'Status', 'Username', 'Password'];
            if (fmt === 'excel') this.exportToExcel(sample, 'Student_Import_Template', cols, 'Students');
            else this.exportToCSV(sample, 'Student_Import_Template', cols);
        } else if (entity === 'result') {
            const className = (document.getElementById('imp-res-class') || {}).value || '';
            const allSubjects = Store.state.subjects || [];
            const allStudents = Store.state.students || [];

            let classSubjects = className 
                ? allSubjects.filter(s => s.class === className || s.className === className || !s.class)
                : allSubjects;
            let classStudents = className 
                ? allStudents.filter(s => s.class === className)
                : allStudents;

            const subjectNames = [];
            const seen = new Set();
            classSubjects.forEach(s => {
                if (s.name && !seen.has(s.name.toLowerCase())) {
                    seen.add(s.name.toLowerCase());
                    subjectNames.push(s.name);
                }
            });

            if (subjectNames.length === 0) {
                subjectNames.push('Mathematics', 'English', 'Somali', 'Islamic', 'Science');
            }

            const baseCols = ['StudentID', 'AdmissionNo', 'StudentName', 'Class', 'Section'];
            const cols = [...baseCols, ...subjectNames];

            let rows = [];
            if (classStudents.length) {
                rows = classStudents.map(s => {
                    const row = {
                        StudentID: s.id || '',
                        AdmissionNo: s.admissionNo || '',
                        StudentName: s.name || '',
                        Class: s.class || className || '',
                        Section: s.section || 'A',
                    };
                    subjectNames.forEach(sub => { row[sub] = ''; });
                    return row;
                });
            } else {
                const sampleRow = {
                    StudentID: '1001',
                    AdmissionNo: 'ADM-001',
                    StudentName: 'Faarax Cali',
                    Class: className || 'Fasalka 1aad',
                    Section: 'A',
                };
                subjectNames.forEach(sub => { sampleRow[sub] = 85; });
                rows = [sampleRow];
            }

            const fileName = `ExamResults_Template_${(className || 'All').replace(/\s+/g, '_')}`;
            if (fmt === 'excel') this.exportToExcel(rows, fileName, cols, 'Results');
            else this.exportToCSV(rows, fileName, cols);
        } else if (entity === 'staff') {
            const sample = [{ Name: 'Axmed Jaamac', Username: 'axmed', Role: 'Teacher', Phone: '0615555555', Email: 'axmed@zaakir.so', Status: 'Active' }];
            const cols = ['Name', 'Username', 'Role', 'Phone', 'Email', 'Status'];
            if (fmt === 'excel') this.exportToExcel(sample, 'Staff_Import_Template', cols, 'Staff');
            else this.exportToCSV(sample, 'Staff_Import_Template', cols);
        } else if (entity === 'attendance') {
            const sample = [{ Date: '2026-08-01', StudentID: '1001', StudentName: 'Faarax Cali', Class: 'Fasalka 1aad', Section: 'A', Status: 'Present', Remarks: '' }];
            const cols = ['Date', 'StudentID', 'StudentName', 'Class', 'Section', 'Status', 'Remarks'];
            if (fmt === 'excel') this.exportToExcel(sample, 'Attendance_Import_Template', cols, 'Attendance');
            else this.exportToCSV(sample, 'Attendance_Import_Template', cols);
        }
    },

    async handleUnifiedFileSelect(event) {
        const file = event.target.files[0];
        if (!file) return;
        await this._processUnifiedFile(file);
        event.target.value = '';
    },

    async handleUnifiedDrop(event) {
        event.preventDefault();
        const dz = document.getElementById('imp-drop-zone');
        if (dz) { dz.style.background = '#fafbff'; dz.style.borderColor = '#6366f1'; }
        const file = event.dataTransfer.files[0];
        if (!file) return;
        await this._processUnifiedFile(file);
    },

    async _processUnifiedFile(file) {
        const body = document.getElementById('imp-preview-body');
        if (body) body.innerHTML = `<tr><td colspan="4" style="padding:30px;text-align:center;color:#6366f1;"><i class="fas fa-spinner fa-spin" style="font-size:1.8rem;"></i><div style="margin-top:8px;font-size:0.85rem;">Faylka waa la akhriyaa...</div></td></tr>`;
        
        try {
            const rawRows = await this.parseFile(file);
            if (!rawRows || !rawRows.length) {
                if (body) body.innerHTML = `<tr><td colspan="4" style="padding:20px;text-align:center;color:#ef4444;">Faylka waa madhan yahay ama xogtu ma haboona.</td></tr>`;
                return;
            }
            this._pendingUnifiedRows = rawRows;
            const entityType = (document.getElementById('imp-entity-type') || {}).value || 'student';
            this._renderUnifiedPreview(rawRows, entityType);
        } catch (err) {
            if (body) body.innerHTML = `<tr><td colspan="4" style="padding:20px;text-align:center;color:#ef4444;">Khalad: ${err.message}</td></tr>`;
        }
    },

    _renderUnifiedPreview(rawRows, entityType) {
        const existingStudents = Store.state.students || [];
        
        let totalCount = rawRows.length;
        let newCount = 0;
        let updateCount = 0;
        let errorCount = 0;

        const tableRows = rawRows.map((raw, idx) => {
            const row = this.normaliseRow(raw);
            let identifier = '';
            let status = 'NEW';
            let validationDetails = 'Waa lagu dhiibi karaa (Valid)';
            let isError = false;

            if (entityType === 'student') {
                const name = this.resolveField(row, 'name');
                const adm  = this.resolveField(row, 'admissionNo');
                const sid  = this.resolveField(row, 'studentId');
                identifier = name || adm || sid || `Row #${idx + 1}`;

                const errs = this.validateStudentRow(row, idx);
                if (errs.length) {
                    isError = true;
                    status = 'ERROR';
                    validationDetails = errs.join(' ');
                } else {
                    let match = false;
                    if (adm) match = existingStudents.some(s => s.admissionNo === adm);
                    if (!match && sid) match = existingStudents.some(s => String(s.id) === String(sid));
                    if (match) status = 'UPDATE';
                }
            } else if (entityType === 'result') {
                const sname = this.resolveResultField(row, 'studentName');
                const adm   = this.resolveResultField(row, 'admissionNo');
                const sid   = this.resolveResultField(row, 'studentId');
                const subj  = this.resolveResultField(row, 'subject');
                identifier = `${sname || adm || sid || 'Student'} (${subj || 'Subject'})`;

                const errs = this.validateResultRow(row, idx);
                if (errs.length) {
                    isError = true;
                    status = 'ERROR';
                    validationDetails = errs.join(' ');
                } else {
                    const student = this.resolveStudent(row);
                    if (!student) {
                        isError = true;
                        status = 'ERROR';
                        validationDetails = `Ardayga lama helin ("${sname || adm || sid}")`;
                    }
                }
            } else {
                identifier = row.name || row.title || `Row #${idx + 1}`;
            }

            if (isError) errorCount++;
            else if (status === 'UPDATE') updateCount++;
            else newCount++;

            const statusBadge = status === 'NEW'
                ? `<span style="background:#dcfce7;color:#15803d;padding:3px 9px;border-radius:12px;font-size:0.7rem;font-weight:800;">NEW</span>`
                : status === 'UPDATE'
                ? `<span style="background:#dbeafe;color:#1d4ed8;padding:3px 9px;border-radius:12px;font-size:0.7rem;font-weight:800;">UPDATE</span>`
                : `<span style="background:#fee2e2;color:#b91c1c;padding:3px 9px;border-radius:12px;font-size:0.7rem;font-weight:800;">ERROR</span>`;

            return `
                <tr style="border-bottom:1px solid #f1f5f9;">
                    <td style="padding:9px 14px;font-weight:700;color:#64748b;font-size:0.78rem;">${idx + 1}</td>
                    <td style="padding:9px 14px;font-weight:700;color:#1e293b;font-size:0.82rem;">${identifier}</td>
                    <td style="padding:9px 14px;">${statusBadge}</td>
                    <td style="padding:9px 14px;font-size:0.78rem;color:${isError ? '#dc2626' : '#475569'};">${validationDetails}</td>
                </tr>`;
        });

        // Update Stat Cards
        const totalEl = document.getElementById('imp-stat-total');
        const newEl   = document.getElementById('imp-stat-new');
        const updEl   = document.getElementById('imp-stat-updates');
        const errEl   = document.getElementById('imp-stat-errors');
        if (totalEl) totalEl.textContent = totalCount;
        if (newEl)   newEl.textContent = newCount;
        if (updEl)   updEl.textContent = updateCount;
        if (errEl)   errEl.textContent = errorCount;

        // Populate Table
        const body = document.getElementById('imp-preview-body');
        if (body) {
            body.innerHTML = tableRows.slice(0, 15).join('') + 
                (tableRows.length > 15 ? `<tr><td colspan="4" style="padding:10px 14px;color:#94a3b8;font-style:italic;font-size:0.78rem;">... iyo ${tableRows.length - 15} saf oo kale</td></tr>` : '');
        }
    },

    executeUnifiedImport() {
        if (!this._pendingUnifiedRows || !this._pendingUnifiedRows.length) {
            alert('Fadlan horta dooro ama ku soo jiid faylka Excel/CSV.');
            return;
        }

        const entityType = (document.getElementById('imp-entity-type') || {}).value || 'student';
        const rows = this._pendingUnifiedRows;
        let result;

        if (entityType === 'student') {
            result = this.processStudentImport(rows);
        } else if (entityType === 'result') {
            const activeAy = (typeof Store !== 'undefined' && Store.getActiveAcademicYear) ? Store.getActiveAcademicYear() : null;
            const curYear = new Date().getFullYear();
            const fallbackYear = activeAy?.name || `${curYear-1}-${curYear}`;
            const contextOverrides = {
                examType: (document.getElementById('imp-res-exam-type') || {}).value || 'Monthly 1',
                academicYear: (document.getElementById('imp-res-year') || {}).value || fallbackYear,
                term: (document.getElementById('imp-res-term') || {}).value || 'Term 1',
                maxMarks: parseFloat((document.getElementById('imp-res-max-marks') || {}).value || 100),
            };
            result = this.processResultImport(rows, contextOverrides);
        } else {
            alert('Waa la soo geliyay!');
            return;
        }

        const msgEl = document.getElementById('imp-result-msg');
        if (result && msgEl) {
            let msg = `✅ <strong>Smart Import Guulaysatay!</strong> Cusub: ${result.created} | Cusboonaysiiyay: ${result.updated}`;
            if (result.errors && result.errors.length) {
                msg += `<br><span style="color:#dc2626;">⚠️ Khaladaad (${result.errors.length}):</span> ${result.errors.slice(0,3).join('; ')}`;
            }
            msgEl.innerHTML = this.alertHTML(result.errors && result.errors.length ? 'warning' : 'success', msg);
        }

        this._resetPreview();
    },

    _pendingSyncData: null,

};

// Global helpers for App to call
window.SmartImportExport = SmartImportExport;


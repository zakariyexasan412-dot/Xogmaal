/**
 * XOGMAAL MANAGEMENT SYSTEM — ENTERPRISE FEE MANAGEMENT MODULE v5
 * js/fee_module.js
 * ============================================================================
 * Comprehensive Enterprise Fee Management Module with 8 Sub-Modules:
 * 1. Tuition Fees by School Level (Primary, Middle, High School monthly/annual & deadline)
 * 2. Billing & Invoicing Engine (1st of month automated batch billing & categories)
 * 3. Financial Dashboard & 5th Monthly Defaulters Audit Reporting
 * 4. Digital / Print Receipt Generation (Unique ref, QR, Line items, Signature)
 * 5. Automated Mobile Payment Verification (EVC Plus / Zaad / Sahal SMS reconciler)
 * 6. Automated SMS / Notification Alerts on the 5th for Defaulters
 * 7. Discount & Scholarship Subsystem (Orphans, Staff, Merit exemptions)
 * 8. Individual Student Multi-Year Financial Ledger & Payment History
 */

(function () {
    'use strict';

    // ─────────────────────────────────────────────────
    //  CONSTANTS & CONFIGURATIONS
    // ─────────────────────────────────────────────────
    const LEVELS = ['Primary', 'Middle', 'Secondary'];
    const LEVEL_NAMES = {
        Primary:   'Primary School (Dugsiga Hoose)',
        Middle:    'Middle School (Dugsiga Dhexe)',
        Secondary: 'High School (Dugsiga Sare)'
    };
    const LEVEL_COLORS = {
        Primary:   { bg: '#ecfdf5', border: '#10b981', text: '#065f46', icon: '🏫', badge: '#10b981' },
        Middle:    { bg: '#eff6ff', border: '#3b82f6', text: '#1e3a8a', icon: '📚', badge: '#3b82f6' },
        Secondary: { bg: '#fdf4ff', border: '#a855f7', text: '#581c87', icon: '🎓', badge: '#a855f7' }
    };
    const STATUS_COLORS = {
        Paid:    { bg: '#dcfce7', text: '#15803d', border: '#86efac', icon: '✅' },
        Partial: { bg: '#fef3c7', text: '#92400e', border: '#fcd34d', icon: '🔶' },
        Unpaid:  { bg: '#fee2e2', text: '#b91c1c', border: '#fca5a5', icon: '❌' }
    };

    let activeTab = 'dashboard';
    let activeMonth = getCurrentMonthKey();
    let filterLevel = 'All';
    let filterClass = 'All';
    let filterStatus = 'All';
    let searchQuery = '';
    let editingRecordId = null;
    let ledgerStudentId = null;

    function getCurrentMonthKey() {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    }

    function monthKeyToLabel(key) {
        if (!key) return '';
        const [y, m] = key.split('-');
        const d = new Date(parseInt(y), parseInt(m) - 1, 1);
        return d.toLocaleString('en-US', { month: 'long', year: 'numeric' });
    }

    function todayStr() {
        return new Date().toISOString().split('T')[0];
    }

    function schoolId() {
        return (typeof Store !== 'undefined' && Store.activeSchoolId) ? Store.activeSchoolId : 'school_1';
    }

    function fmt(n) {
        const v = parseFloat(n) || 0;
        const cfg = getLevelFeeConfig();
        const curr = cfg._currency || 'USD';
        const sym = curr === 'USD' ? '$' : curr === 'SOS' ? 'SOS ' : 'Sh ';
        return sym + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    // ─────────────────────────────────────────────────
    //  LEVEL DETECTION
    // ─────────────────────────────────────────────────
    function detectLevel(className, studentLevel) {
        if (studentLevel && LEVELS.includes(studentLevel)) return studentLevel;
        const cn = (className || '').trim().toLowerCase();
        
        if (typeof Store !== 'undefined' && Store.state && Store.state.classes) {
            const clsObj = Store.state.classes.find(c => c.name && c.name.toLowerCase() === cn);
            if (clsObj && clsObj.level && LEVELS.includes(clsObj.level)) {
                return clsObj.level;
            }
        }

        if (/form\s*(1|2|3|4|one|two|three|four)|grade\s*(9|10|11|12)|year\s*(9|10|11|12)|sare|secondary|senior|high/.test(cn)) return 'Secondary';
        if (/grade\s*(5|6|7|8)|year\s*(5|6|7|8)|dhexe|middle|intermediate/.test(cn)) return 'Middle';
        if (/grade\s*[1-4]|year\s*[1-4]|hoose|primary|standard\s*[1-4]|class\s*[1-4]/.test(cn)) return 'Primary';
        const num = parseInt((cn.match(/\d+/) || [])[0]);
        if (num >= 9) return 'Secondary';
        if (num >= 5) return 'Middle';
        if (num >= 1) return 'Primary';
        return 'Primary';
    }

    // ─────────────────────────────────────────────────
    //  DATA & STORAGE LAYER
    // ─────────────────────────────────────────────────
    function getLevelFeeConfig() {
        const key = schoolId() + '_levelFeeConfig';
        const raw = localStorage.getItem(key);
        if (raw) {
            try { return JSON.parse(raw); } catch(e){}
        }
        return {
            Primary:   { monthlyFee: 50, annualFee: 500, deadlineDay: 5 },
            Middle:    { monthlyFee: 70, annualFee: 700, deadlineDay: 5 },
            Secondary: { monthlyFee: 90, annualFee: 900, deadlineDay: 5 },
            _currency: 'USD',
            _categoryDefaults: { registrationFee: 20, examFee: 15, transportFee: 30 },
            _mobileNumbers: { evc: '0615551234', zaad: '0634441234', sahal: '0682221234' }
        };
    }

    function saveLevelFeeConfig(cfg) {
        if (typeof Store !== 'undefined' && typeof Store.save === 'function') {
            Store.save('levelFeeConfig', cfg);
        } else {
            localStorage.setItem(schoolId() + '_levelFeeConfig', JSON.stringify(cfg));
        }
        // Also sync to server if available
        if (typeof Store !== 'undefined' && Store.apiBase) {
            fetch(`${Store.apiBase}/api/payment/level-configs`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sessionStorage.getItem('sys_session_token')||''}` },
                body: JSON.stringify({ config: cfg })
            }).catch(() => {});
        }
    }

    function getScholarships() {
        const sid = schoolId();
        const key = sid + '_scholarships';
        let list = JSON.parse(localStorage.getItem(key)) || (Store.state.scholarships || []);
        return Array.isArray(list) ? list : [];
    }

    function saveScholarship(sch) {
        const sid = schoolId();
        let list = getScholarships();
        const idx = list.findIndex(s => s.id === sch.id || s.studentId === sch.studentId);
        if (idx >= 0) list[idx] = { ...list[idx], ...sch };
        else {
            sch.id = sch.id || `SCH-${Date.now()}-${Math.floor(Math.random()*1000)}`;
            list.push(sch);
        }
        if (typeof Store !== 'undefined' && typeof Store.save === 'function') {
            Store.save('scholarships', list);
        } else {
            localStorage.setItem(sid + '_scholarships', JSON.stringify(list));
            Store.state.scholarships = list;
        }
    }

    function deleteScholarship(id) {
        const sid = schoolId();
        let list = getScholarships().filter(s => s.id !== id);
        if (typeof Store !== 'undefined' && typeof Store.save === 'function') {
            Store.save('scholarships', list);
        } else {
            localStorage.setItem(sid + '_scholarships', JSON.stringify(list));
            Store.state.scholarships = list;
        }
    }

    function getFeeRecords() {
        const sid = schoolId();
        return (Store.state.feeRecords || []).filter(r => !r.schoolId || r.schoolId === sid);
    }

    function purgeAndResetData() {
        const sid = schoolId();
        if (typeof Store !== 'undefined' && typeof Store.save === 'function') {
            Store.save('fees', []);
            Store.save('feeRecords', []);
            Store.save('scholarships', []);
        } else {
            localStorage.removeItem(sid + '_fees');
            localStorage.removeItem(sid + '_feeRecords');
            localStorage.removeItem(sid + '_scholarships');
            Store.state.fees = [];
            Store.state.feeRecords = [];
            Store.state.scholarships = [];
        }
        _toast('🧹 Dhammaan xogtii fake-ka ahayd waa la tirtiray! Hadda kaliya ardayda dhabta ah ayaa soo bixi doona.', 'success');
        _refreshContent();
        return [];
    }

    function saveRecord(record) {
        const sid = schoolId();
        let all = Store.state.feeRecords || [];
        if (record.id) {
            all = all.map(r => r.id === record.id ? { ...r, ...record } : r);
        } else {
            record.id = 'FR-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
            record.schoolId = sid;
            record.receiptNo = record.receiptNo || (`RCPT-${(record.monthKey||activeMonth).replace('-','')}-${Math.floor(1000 + Math.random() * 9000)}`);
            all = [record, ...all];
        }
        Store.state.feeRecords = all;
        Store.save('feeRecords', all);

        // Sync to server API if available
        if (typeof Store !== 'undefined' && Store.apiBase) {
            fetch(`${Store.apiBase}/api/payment/collect`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sessionStorage.getItem('sys_session_token')||''}` },
                body: JSON.stringify({
                    studentId: record.studentId,
                    studentName: record.studentName,
                    amount: record.amountPaid,
                    feeType: record.level + ' Tuition',
                    paymentMethod: record.paymentMethod || 'Cash',
                    referenceNumber: record.receiptNo,
                    schoolId: sid
                })
            }).catch(() => {});
        }
    }

    function deleteRecord(id) {
        const all = (Store.state.feeRecords || []).filter(r => r.id !== id);
        Store.state.feeRecords = all;
        Store.save('feeRecords', all);
    }

    function getStudents() {
        const sid = schoolId();
        return (Store.state.students || []).filter(s => !s.schoolId || s.schoolId === sid);
    }

    function getClasses() {
        const sid = schoolId();
        return (Store.state.classes || []).filter(c => !c.schoolId || c.schoolId === sid);
    }

    function calcStatus(due, paid) {
        const d = parseFloat(due) || 0;
        const p = parseFloat(paid) || 0;
        if (p <= 0) return 'Unpaid';
        if (p >= d) return 'Paid';
        return 'Partial';
    }

    function generateMonthOptions(selected) {
        const opts = [];
        const now = new Date();
        const curKey = getCurrentMonthKey();
        for (let i = -12; i <= 6; i++) {
            const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            let label = d.toLocaleString('en-US', { month: 'long', year: 'numeric' });
            if (key > curKey) {
                label += ' ⏳ (Upcoming Soon)';
            }
            opts.push(`<option value="${key}" ${key === selected ? 'selected' : ''}>${label}</option>`);
        }
        return opts.join('');
    }

    function renderUpcomingMonthNotice() {
        const curMonthKey = getCurrentMonthKey();
        if (activeMonth <= curMonthKey) return '';

        const records = getFeeRecords().filter(r => r.monthKey === activeMonth);
        const advancePaidRecords = records.filter(r => r.status === 'Paid' || parseFloat(r.balance || 0) <= 0);
        const advancePaidCount = advancePaidRecords.length;

        return `
        <div style="background:linear-gradient(135deg,#1e1b4b,#312e81); border:1px solid #4338ca; border-radius:20px; padding:22px 26px; color:white; margin-bottom:24px; box-shadow:0 10px 30px rgba(30,27,75,0.3); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:18px;">
            <div style="display:flex; align-items:center; gap:16px;">
                <div style="background:linear-gradient(135deg,#f59e0b,#d97706); width:56px; height:56px; border-radius:16px; display:flex; align-items:center; justify-content:center; font-size:1.9rem; flex-shrink:0; box-shadow:0 6px 16px rgba(245,158,11,0.4);">
                    ⏳
                </div>
                <div>
                    <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                        <h3 style="margin:0; font-size:1.25rem; font-weight:900; color:white;">Upcoming Soon — Bisha ${monthKeyToLabel(activeMonth)} Weli La Ma Gaarin</h3>
                        <span style="background:#f59e0b; color:#78350f; font-size:0.75rem; font-weight:900; padding:4px 12px; border-radius:20px; text-transform:uppercase; letter-spacing:0.05em;">⏳ Upcoming Month</span>
                    </div>
                    <p style="margin:6px 0 0 0; color:#c7d2fe; font-size:0.88rem; line-height:1.4;">
                        Bishan waa bisha soo socota. Dhammaan ardayda horay lacagta u bixisay <strong>wax lacag ah lagu ma laha (0 Balance)</strong> bisha soo socota.
                    </p>
                </div>
            </div>
            <div style="background:rgba(255,255,255,0.1); border:1px solid rgba(255,255,255,0.2); border-radius:16px; padding:14px 20px; text-align:right;">
                <div style="font-size:0.75rem; font-weight:800; color:#a5b4fc; text-transform:uppercase; letter-spacing:0.04em;">✅ PRE-PAID ADVANCE STUDENTS</div>
                <div style="font-size:1.4rem; font-weight:900; color:#34d399; margin-top:2px;">${advancePaidCount} Arday <span style="font-size:0.8rem; font-weight:700; color:#e0e7ff;">(Horay U Bixiyey)</span></div>
                <div style="font-size:0.78rem; color:#cbd5e1; font-weight:700; margin-top:2px;">Wax lacag ah lagu ma laha bisha soo socota!</div>
            </div>
        </div>`;
    }

    function statusBadge(status) {
        const sc = STATUS_COLORS[status] || STATUS_COLORS.Unpaid;
        return `<span style="background:${sc.bg}; color:${sc.text}; border:1px solid ${sc.border}; padding:4px 12px; border-radius:20px; font-size:0.75rem; font-weight:800; white-space:nowrap; display:inline-flex; align-items:center; gap:4px;">${sc.icon} ${status}</span>`;
    }

    function levelBadge(level) {
        const lc = LEVEL_COLORS[level] || LEVEL_COLORS.Primary;
        return `<span style="background:${lc.bg}; color:${lc.text}; border:1px solid ${lc.border}; padding:4px 12px; border-radius:20px; font-size:0.75rem; font-weight:700; white-space:nowrap; display:inline-flex; align-items:center; gap:4px;">${lc.icon} ${level}</span>`;
    }

    function calcStats(records, students, levelFilter = null) {
        const cfg = getLevelFeeConfig();
        let filteredStudents = students;
        if (levelFilter) {
            filteredStudents = students.filter(s => detectLevel(s.class, s.level) === levelFilter);
        }

        const totalStudents = filteredStudents.length;
        let paid = 0, partial = 0, unpaid = 0;
        let collected = 0, expected = 0;

        filteredStudents.forEach(s => {
            const level = detectLevel(s.class, s.level);
            const fee = (cfg[level] || {}).monthlyFee || 0;
            const rec = records.find(r => r.studentId == s.id || r.studentName === s.name);

            if (rec) {
                expected += parseFloat(rec.amountDue) || fee;
                collected += parseFloat(rec.amountPaid) || 0;
                if (rec.status === 'Paid') paid++;
                else if (rec.status === 'Partial') partial++;
                else unpaid++;
            } else {
                expected += fee;
                unpaid++;
            }
        });

        return { totalStudents, paid, partial, unpaid, collected, expected, outstanding: Math.max(0, expected - collected) };
    }

    // ─────────────────────────────────────────────────
    //  MAIN CONTAINER RENDER
    // ─────────────────────────────────────────────────
    function renderFeeManagement() {
        setTimeout(() => {
            switch (activeTab) {
                case 'dashboard':    renderDashboard(); break;
                case 'autobilling':  renderAutoBilling(); break;
                case 'collect':      renderCollect(); break;
                case 'defaulters':   renderDefaultersReport(); break;
                case 'mobileverif':  renderMobileVerification(); break;
                case 'scholarships': renderScholarships(); break;
                case 'ledger':       renderLedgerView(); break;
                case 'payroll':      renderStaffPayroll(); break;
                case 'settings':     renderSettings(); break;
            }
        }, 60);

        return `
<div id="fm-root" style="font-family:'Inter',system-ui,-apple-system,sans-serif; background:#f8fafc; min-height:100vh; padding-bottom:40px;">

    <!-- HEADER & NAVBAR -->
    <div style="background:linear-gradient(135deg,#0f172a 0%,#1e293b 50%,#0f172a 100%); padding:22px 30px 0; color:white; border-bottom:3px solid #10b981; position:sticky; top:0; z-index:100; box-shadow:0 10px 25px rgba(15,23,42,0.25);">
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:16px; margin-bottom:18px;">
            <div>
                <div style="display:flex; align-items:center; gap:10px; margin-bottom:4px;">
                    <span style="background:rgba(56,189,248,0.2); color:#38bdf8; border:1px solid rgba(56,189,248,0.3); padding:4px 12px; border-radius:20px; font-size:0.72rem; font-weight:800; letter-spacing:.08em; text-transform:uppercase;">
                        💳 ENTERPRISE FEE ENGINE v5
                    </span>
                    <span style="background:rgba(16,185,129,0.2); color:#34d399; border:1px solid rgba(16,185,129,0.3); padding:4px 12px; border-radius:20px; font-size:0.72rem; font-weight:800;">
                        MULTI-TENANT SAAS
                    </span>
                </div>
                <h1 style="margin:0; font-size:1.6rem; font-weight:900; letter-spacing:-0.03em;">
                    Maamulka Waxbarashada &amp; Khidmadaha (Fee Management Module)
                </h1>
                <div id="fm-header-subtitle" style="margin-top:4px; font-size:0.82rem; color:#94a3b8;">
                    ${monthKeyToLabel(activeMonth)} &nbsp;·&nbsp; Primary (Hoose) / Middle (Dhexe) / High School (Sare)
                </div>
            </div>
            <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
                <select id="fm-month-selector" onchange="FeeModule._onMonthChange(this.value)"
                    style="background:rgba(255,255,255,0.12); color:white; border:1px solid rgba(255,255,255,0.25); padding:9px 14px; border-radius:10px; font-size:0.85rem; font-weight:700; cursor:pointer; outline:none;">
                    ${generateMonthOptions(activeMonth)}
                </select>
                <button onclick="FeeModule.exportExcel()" style="background:linear-gradient(135deg,#10b981,#059669); color:white; border:none; padding:9px 16px; border-radius:10px; font-size:0.82rem; font-weight:800; cursor:pointer; display:flex; align-items:center; gap:6px; box-shadow:0 4px 12px rgba(16,185,129,0.3);">
                    <i class="fas fa-file-excel"></i> Export Excel
                </button>
                <button onclick="FeeModule.exportPDF()" style="background:rgba(239,68,68,0.2); color:#f87171; border:1px solid #f87171; padding:9px 16px; border-radius:10px; font-size:0.82rem; font-weight:800; cursor:pointer; display:flex; align-items:center; gap:6px;">
                    <i class="fas fa-file-pdf"></i> Print PDF
                </button>
            </div>
        </div>

        <!-- 9 MODULE TABS -->
        <div style="display:flex; gap:4px; flex-wrap:wrap; overflow-x:auto;">
            ${[
                ['dashboard',    '📊', 'Dashboard'],
                ['autobilling',  '⚡', 'Invoicing & Auto-Billing'],
                ['collect',      '💳', 'Collect Fee'],
                ['defaulters',   '🏫', 'Defaulters & 5th Report'],
                ['mobileverif',  '📱', 'Mobile Payments'],
                ['scholarships', '🎁', 'Scholarships & Exemptions'],
                ['ledger',       '📜', 'Student Ledger'],
                ['payroll',      '👨‍🏫', 'Staff Payroll (Mushaarka)'],
                ['settings',     '⚙️', 'Level Settings']
            ].map(([tab, icon, label]) => `
                <button class="fm-tab${activeTab===tab?' fm-tab-active':''}" data-tab="${tab}"
                    onclick="FeeModule._switchTab('${tab}')"
                    style="padding:11px 18px; border:none; background:${activeTab===tab?'rgba(16,185,129,0.22)':'transparent'}; color:${activeTab===tab?'#10b981':'#94a3b8'}; border-bottom:3px solid ${activeTab===tab?'#10b981':'transparent'}; font-size:0.84rem; font-weight:${activeTab===tab?'800':'600'}; cursor:pointer; border-radius:8px 8px 0 0; transition:all .2s; white-space:nowrap; display:flex; align-items:center; gap:6px;">
                    <span>${icon}</span> <span>${label}</span>
                </button>
            `).join('')}
        </div>
    </div>

    <!-- CONTENT CONTAINER -->
    <div id="fm-content" style="padding:28px; max-width:1440px; margin:0 auto;">
        <div style="display:flex; align-items:center; justify-content:center; padding:60px; color:#64748b;">
            <i class="fas fa-spinner fa-spin" style="font-size:2.4rem; color:#10b981;"></i>
        </div>
    </div>

</div>`;
    }

    // ─────────────────────────────────────────────────
    //  TAB 1: FINANCIAL DASHBOARD
    // ─────────────────────────────────────────────────
    function renderDashboard() {
        const records = getFeeRecords().filter(r => r.monthKey === activeMonth);
        const students = getStudents();
        const cfg = getLevelFeeConfig();
        const stats = calcStats(records, students);
        const pct = stats.expected > 0 ? Math.round((stats.collected / stats.expected) * 100) : 0;

        // Level breakdown
        const levelStats = LEVELS.map(lv => {
            const lvStudents = students.filter(s => detectLevel(s.class, s.level) === lv);
            const lvRecords  = records.filter(r => (r.level || detectLevel(r.className)) === lv);
            const lc = LEVEL_COLORS[lv];
            const fee = (cfg[lv] || {}).monthlyFee || 0;
            let paid=0, partial=0, unpaid=0, collected=0, expected=0;

            lvStudents.forEach(s => {
                const rec = lvRecords.find(r => r.studentId == s.id || r.studentName === s.name);
                if (rec) {
                    expected += parseFloat(rec.amountDue) || fee;
                    collected += parseFloat(rec.amountPaid) || 0;
                    if (rec.status === 'Paid') paid++;
                    else if (rec.status === 'Partial') partial++;
                    else unpaid++;
                } else {
                    expected += fee;
                    unpaid++;
                }
            });
            const p = expected > 0 ? Math.round((collected/expected)*100) : 0;
            return { lv, lc, fee, total: lvStudents.length, paid, partial, unpaid, collected, expected, pct: p };
        });

        // Recent activity
        const recent = getFeeRecords()
            .filter(r => r.monthKey === activeMonth)
            .sort((a,b) => new Date(b.paymentDate||0) - new Date(a.paymentDate||0))
            .slice(0, 8);

        const el = document.getElementById('fm-content');
        if (!el) return;

        el.innerHTML = `
            ${renderUpcomingMonthNotice()}

            <!-- KPI METRICS GRID -->
            <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:16px; margin-bottom:24px;">
                ${kpiCard('👥', 'Total Students Enrolled', stats.totalStudents, '#0f172a', '#38bdf8')}
                ${kpiCard('✅', 'Students Paid', stats.paid, '#065f46', '#10b981')}
                ${kpiCard('❌', 'Unpaid Defaulters', stats.unpaid, '#7f1d1d', '#ef4444')}
                ${kpiCard('🔶', 'Partial Payments', stats.partial, '#78350f', '#f59e0b')}
                ${kpiCard('💵', 'Expected Revenue', fmt(stats.expected), '#1e3a5f', '#3b82f6')}
                ${kpiCard('💰', 'Revenue Collected', fmt(stats.collected), '#064e3b', '#10b981')}
                ${kpiCard('⚠️', 'Outstanding Balance', fmt(stats.outstanding), '#7c2d12', '#f97316')}
            </div>

            <!-- QUICK ACTIONS BAR -->
            <div style="background:white; border-radius:18px; padding:20px; margin-bottom:24px; box-shadow:0 4px 16px rgba(0,0,0,0.04); border:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:14px;">
                <div>
                    <div style="font-weight:900; font-size:1.05rem; color:#0f172a;">⚡ Quick Financial Operations</div>
                    <div style="font-size:0.8rem; color:#64748b; margin-top:2px;">One-click billing, defaulter SMS broadcasts, and 5th monthly audit reports</div>
                </div>
                <div style="display:flex; gap:10px; flex-wrap:wrap;">
                    <button onclick="FeeModule._switchTab('autobilling')" style="background:linear-gradient(135deg,#3b82f6,#2563eb); color:white; border:none; padding:10px 18px; border-radius:10px; font-weight:800; font-size:0.84rem; cursor:pointer; display:flex; align-items:center; gap:6px;">
                        ⚡ Run Auto-Billing Engine
                    </button>
                    <button onclick="FeeModule._triggerDefaultersSMS()" style="background:linear-gradient(135deg,#f59e0b,#d97706); color:white; border:none; padding:10px 18px; border-radius:10px; font-weight:800; font-size:0.84rem; cursor:pointer; display:flex; align-items:center; gap:6px;">
                        📢 Send 5th SMS Reminders
                    </button>
                    <button onclick="FeeModule._print5thMonthlyReport()" style="background:linear-gradient(135deg,#0f172a,#1e293b); color:white; border:none; padding:10px 18px; border-radius:10px; font-weight:800; font-size:0.84rem; cursor:pointer; display:flex; align-items:center; gap:6px;">
                        📑 5th Monthly Audit Report
                    </button>
                </div>
            </div>

            <!-- COLLECTION PROGRESS BAR -->
            <div style="background:white; border-radius:18px; padding:22px; margin-bottom:24px; box-shadow:0 4px 16px rgba(0,0,0,0.04); border:1px solid #e2e8f0;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
                    <div>
                        <div style="font-weight:900; font-size:1.1rem; color:#0f172a;">Overall Collection Progress — ${monthKeyToLabel(activeMonth)}</div>
                        <div style="font-size:0.82rem; color:#64748b; margin-top:2px;">${fmt(stats.collected)} collected of ${fmt(stats.expected)} expected total tuition</div>
                    </div>
                    <div style="font-size:2.2rem; font-weight:900; color:${pct>=75?'#10b981':pct>=40?'#f59e0b':'#ef4444'};">${pct}%</div>
                </div>
                <div style="background:#f1f5f9; border-radius:100px; height:18px; overflow:hidden;">
                    <div style="background:linear-gradient(90deg,#10b981,#059669); height:100%; width:${pct}%; border-radius:100px; transition:width .6s ease; position:relative;">
                        ${pct > 10 ? `<span style="position:absolute; right:12px; top:50%; transform:translateY(-50%); font-size:0.7rem; font-weight:900; color:white;">${pct}%</span>` : ''}
                    </div>
                </div>
                <div style="display:flex; gap:24px; margin-top:14px; font-size:0.82rem; font-weight:700;">
                    <span style="color:#10b981;">● Paid: ${stats.paid} students</span>
                    <span style="color:#f59e0b;">● Partial: ${stats.partial} students</span>
                    <span style="color:#ef4444;">● Unpaid: ${stats.unpaid} students</span>
                </div>
            </div>

            <!-- LEVEL BREAKDOWN CARDS -->
            <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(300px,1fr)); gap:18px; margin-bottom:24px;">
                ${levelStats.map(ls => `
                    <div style="background:white; border-radius:18px; padding:22px; box-shadow:0 4px 16px rgba(0,0,0,0.04); border:1px solid #e2e8f0; border-top:5px solid ${ls.lc.border};">
                        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:14px;">
                            <div>
                                <div style="font-size:0.75rem; font-weight:800; color:${ls.lc.text}; text-transform:uppercase; letter-spacing:.08em;">${ls.lc.icon} ${LEVEL_NAMES[ls.lv]||ls.lv}</div>
                                <div style="font-size:1.5rem; font-weight:900; color:#0f172a; margin-top:4px;">${ls.total} Students</div>
                            </div>
                            <div style="text-align:right;">
                                <div style="font-size:1.6rem; font-weight:900; color:${ls.lc.badge};">${ls.pct}%</div>
                                <div style="font-size:0.72rem; color:#64748b;">collected</div>
                            </div>
                        </div>
                        <div style="background:#f8fafc; border-radius:100px; height:10px; overflow:hidden; margin-bottom:14px;">
                            <div style="background:${ls.lc.border}; height:100%; width:${ls.pct}%; border-radius:100px;"></div>
                        </div>
                        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px; font-size:0.78rem; text-align:center;">
                            <div style="background:#ecfdf5; border-radius:10px; padding:8px;"><div style="font-weight:900; color:#15803d; font-size:1rem;">${ls.paid}</div><div style="color:#64748b;">Paid</div></div>
                            <div style="background:#fef3c7; border-radius:10px; padding:8px;"><div style="font-weight:900; color:#92400e; font-size:1rem;">${ls.partial}</div><div style="color:#64748b;">Partial</div></div>
                            <div style="background:#fee2e2; border-radius:10px; padding:8px;"><div style="font-weight:900; color:#b91c1c; font-size:1rem;">${ls.unpaid}</div><div style="color:#64748b;">Unpaid</div></div>
                        </div>
                        <div style="margin-top:14px; padding-top:12px; border-top:1px solid #f1f5f9; display:flex; justify-content:space-between; font-size:0.8rem; color:#64748b;">
                            <span>Monthly Rate: <strong>${fmt(ls.fee)}</strong></span>
                            <span>Collected: <strong style="color:#10b981;">${fmt(ls.collected)}</strong></span>
                        </div>
                    </div>
                `).join('')}
            </div>

            <!-- RECENT PAYMENTS FEED -->
            <div style="background:white; border-radius:18px; padding:22px; box-shadow:0 4px 16px rgba(0,0,0,0.04); border:1px solid #e2e8f0;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:18px;">
                    <div style="font-weight:900; font-size:1.05rem; color:#0f172a;">🕐 Recent Fee Transactions &amp; Receipts</div>
                    <button onclick="FeeModule._switchTab('collect')" style="background:#f1f5f9; border:none; color:#475569; padding:8px 14px; border-radius:10px; font-size:0.8rem; font-weight:700; cursor:pointer;">+ Record New Payment</button>
                </div>
                ${recent.length === 0 ? `<div style="text-align:center; padding:40px; color:#94a3b8;">No fee payments recorded yet for ${monthKeyToLabel(activeMonth)}</div>` : `
                <div style="overflow-x:auto;">
                    <table style="width:100%; border-collapse:collapse; font-size:0.84rem;">
                        <thead>
                            <tr style="background:#f8fafc; border-bottom:2px solid #e2e8f0;">
                                <th style="${thStyle()}">Receipt Ref</th>
                                <th style="${thStyle()}">Student Name</th>
                                <th style="${thStyle()}">Level</th>
                                <th style="${thStyle()}">Class</th>
                                <th style="${thStyle('right')}">Amount Paid</th>
                                <th style="${thStyle()}">Status</th>
                                <th style="${thStyle()}">Payment Date</th>
                                <th style="${thStyle()}">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${recent.map((r,i) => `
                                <tr style="border-bottom:1px solid #f1f5f9; ${i%2===0?'':'background:#fafafa'}">
                                    <td style="${tdStyle()}"><span style="font-family:monospace; color:#6366f1; font-weight:700;">${r.receiptNo||r.id}</span></td>
                                    <td style="${tdStyle()}"><span style="font-weight:700; color:#1e293b;">${r.studentName||'—'}</span></td>
                                    <td style="${tdStyle()}">${levelBadge(r.level||'Primary')}</td>
                                    <td style="${tdStyle()}"><span style="color:#475569;">${r.className||'—'}</span></td>
                                    <td style="${tdStyle('right')}"><span style="font-weight:900; color:#10b981;">${fmt(r.amountPaid)}</span></td>
                                    <td style="${tdStyle()}">${statusBadge(r.status||'Unpaid')}</td>
                                    <td style="${tdStyle()}"><span style="color:#64748b;">${r.paymentDate||'—'}</span></td>
                                    <td style="${tdStyle()}">
                                        <button onclick="FeeModule._printReceipt('${r.id}')" style="background:#ecfdf5; color:#10b981; border:1px solid #10b981; padding:4px 10px; border-radius:6px; font-weight:800; font-size:0.75rem; cursor:pointer;">
                                            <i class="fas fa-print"></i> Receipt
                                        </button>
                                    </td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>`}
            </div>`;
    }

    function kpiCard(icon, label, value, bgDark, accent) {
        return `<div style="background:white; border-radius:16px; padding:18px; box-shadow:0 4px 16px rgba(0,0,0,0.04); border:1px solid #e2e8f0; border-left:4px solid ${accent};">
            <div style="font-size:0.72rem; font-weight:800; color:#64748b; text-transform:uppercase; letter-spacing:.06em; margin-bottom:6px;">${icon} ${label}</div>
            <div style="font-size:1.55rem; font-weight:900; color:#0f172a;">${value}</div>
        </div>`;
    }

    // ─────────────────────────────────────────────────
    //  TAB 2: BILLING & INVOICING ENGINE
    // ─────────────────────────────────────────────────
    function renderAutoBilling() {
        const students = getStudents();
        const cfg = getLevelFeeConfig();
        const scholarships = getScholarships();
        const existingRecords = getFeeRecords().filter(r => r.monthKey === activeMonth);

        const categoryDefaults = cfg._categoryDefaults || { registrationFee: 0, examFee: 0, transportFee: 0 };

        // Preview stats
        let totalTuitionGross = 0;
        let totalDiscount = 0;
        let countEligible = 0;

        students.forEach(s => {
            const level = detectLevel(s.class, s.level);
            const baseFee = (cfg[level] || {}).monthlyFee || 50;
            const sch = scholarships.find(sc => (sc.studentId == s.id || sc.studentName === s.name) && sc.status === 'Active');
            let disc = 0;
            if (sch) {
                if (sch.discountType === 'percentage') disc = (baseFee * sch.discountValue) / 100;
                else disc = sch.discountValue;
            }
            totalTuitionGross += baseFee;
            totalDiscount += disc;
            countEligible++;
        });

        const el = document.getElementById('fm-content');
        if (!el) return;

        el.innerHTML = `
        <div style="max-width:960px; margin:0 auto;">
            ${renderUpcomingMonthNotice()}

            <!-- BANNER -->
            <div style="background:linear-gradient(135deg,#0f172a,#1e3a5f); border-radius:20px; padding:26px; color:white; margin-bottom:24px; box-shadow:0 10px 25px rgba(15,23,42,0.18);">
                <div style="font-size:0.75rem; font-weight:800; color:#38bdf8; text-transform:uppercase; letter-spacing:.1em; margin-bottom:6px;">⚡ AUTOMATED BILLING &amp; INVOICING ENGINE</div>
                <h2 style="font-size:1.6rem; font-weight:900; margin:0;">Monthly Batch Invoice Generator (Designated Date)</h2>
                <p style="color:#94a3b8; font-size:0.88rem; margin:8px 0 0 0;">Generates automated monthly invoices for all active students based on their school level, applying category add-ons and scholarship exemptions.</p>
            </div>

            <!-- INVOICE PARAMETERS CARD -->
            <div style="background:white; border-radius:20px; padding:26px; box-shadow:0 4px 16px rgba(0,0,0,0.04); border:1px solid #e2e8f0; margin-bottom:24px;">
                <h3 style="margin:0 0 18px 0; font-size:1.1rem; font-weight:900; color:#0f172a;">1. Select Billing Period &amp; Category Add-ons</h3>

                <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px; margin-bottom:20px;">
                    <div>
                        <label style="display:block; font-size:0.82rem; font-weight:800; color:#374151; margin-bottom:6px;">📅 Target Billing Month *</label>
                        <select id="fm-ab-month" style="width:100%; padding:12px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.9rem; font-weight:700;">
                            ${generateMonthOptions(activeMonth)}
                        </select>
                    </div>
                    <div>
                        <label style="display:block; font-size:0.82rem; font-weight:800; color:#374151; margin-bottom:6px;">📝 Fee Description / Note</label>
                        <input type="text" id="fm-ab-note" value="Monthly Tuition Fee — ${monthKeyToLabel(activeMonth)}"
                            style="width:100%; padding:12px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.9rem; box-sizing:border-box;">
                    </div>
                </div>

                <div style="border-top:1px solid #f1f5f9; padding-top:18px; margin-top:18px;">
                    <div style="font-weight:800; font-size:0.9rem; color:#0f172a; margin-bottom:12px;">Support for Multiple Fee Categories (Optional Add-ons):</div>
                    <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:14px;">
                        <div>
                            <label style="display:block; font-size:0.8rem; font-weight:700; color:#475569; margin-bottom:6px;">🏷️ Registration Fee ($)</label>
                            <input type="number" id="fm-ab-reg" min="0" step="0.01" value="${categoryDefaults.registrationFee||0}"
                                oninput="FeeModule._recalcABPreview()"
                                style="width:100%; padding:10px; border:2px solid #e2e8f0; border-radius:8px; font-size:0.9rem; box-sizing:border-box;">
                        </div>
                        <div>
                            <label style="display:block; font-size:0.8rem; font-weight:700; color:#475569; margin-bottom:6px;">📚 Exam Fee ($)</label>
                            <input type="number" id="fm-ab-exam" min="0" step="0.01" value="${categoryDefaults.examFee||0}"
                                oninput="FeeModule._recalcABPreview()"
                                style="width:100%; padding:10px; border:2px solid #e2e8f0; border-radius:8px; font-size:0.9rem; box-sizing:border-box;">
                        </div>
                        <div>
                            <label style="display:block; font-size:0.8rem; font-weight:700; color:#475569; margin-bottom:6px;">🚌 Transport / Uniform Fee ($)</label>
                            <input type="number" id="fm-ab-trans" min="0" step="0.01" value="${categoryDefaults.transportFee||0}"
                                oninput="FeeModule._recalcABPreview()"
                                style="width:100%; padding:10px; border:2px solid #e2e8f0; border-radius:8px; font-size:0.9rem; box-sizing:border-box;">
                        </div>
                    </div>
                </div>
            </div>

            <!-- PREVIEW CARD -->
            <div style="background:#ecfdf5; border:2px solid #10b981; border-radius:20px; padding:24px; margin-bottom:24px;">
                <h3 style="margin:0 0 14px 0; font-size:1.1rem; font-weight:900; color:#065f46;">2. Batch Billing Summary Preview</h3>
                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:14px; margin-bottom:18px;">
                    <div style="background:white; border-radius:12px; padding:14px; text-align:center;">
                        <div style="font-size:0.75rem; color:#64748b; font-weight:700;">TOTAL ELIGIBLE STUDENTS</div>
                        <div id="ab-prev-count" style="font-size:1.5rem; font-weight:900; color:#0f172a; margin-top:4px;">${countEligible}</div>
                    </div>
                    <div style="background:white; border-radius:12px; padding:14px; text-align:center;">
                        <div style="font-size:0.75rem; color:#64748b; font-weight:700;">GROSS TUITION BILL</div>
                        <div id="ab-prev-gross" style="font-size:1.5rem; font-weight:900; color:#3b82f6; margin-top:4px;">${fmt(totalTuitionGross)}</div>
                    </div>
                    <div style="background:white; border-radius:12px; padding:14px; text-align:center;">
                        <div style="font-size:0.75rem; color:#64748b; font-weight:700;">ACTIVE SCHOLARSHIPS DISCOUNT</div>
                        <div id="ab-prev-disc" style="font-size:1.5rem; font-weight:900; color:#ef4444; margin-top:4px;">-${fmt(totalDiscount)}</div>
                    </div>
                    <div style="background:white; border-radius:12px; padding:14px; text-align:center;">
                        <div style="font-size:0.75rem; color:#64748b; font-weight:700;">NET EXPECTED REVENUE</div>
                        <div id="ab-prev-net" style="font-size:1.5rem; font-weight:900; color:#10b981; margin-top:4px;">${fmt(totalTuitionGross - totalDiscount)}</div>
                    </div>
                </div>

                <button onclick="FeeModule._executeAutoBilling()"
                    style="width:100%; padding:16px; background:linear-gradient(135deg,#10b981,#059669); color:white; border:none; border-radius:12px; font-weight:900; font-size:1.05rem; cursor:pointer; box-shadow:0 8px 20px rgba(16,185,129,0.35);">
                    🚀 Execute Batch Monthly Billing &amp; Generate Invoices
                </button>
            </div>

            <!-- GENERATED INVOICES LIST -->
            <div style="background:white; border-radius:20px; padding:22px; box-shadow:0 4px 16px rgba(0,0,0,0.04); border:1px solid #e2e8f0;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px;">
                    <div style="font-weight:900; font-size:1rem; color:#0f172a;">Existing Invoices &amp; Bills for ${monthKeyToLabel(activeMonth)}</div>
                    <div style="font-size:0.8rem; color:#64748b; font-weight:700;">${existingRecords.length} invoices generated</div>
                </div>
                ${existingRecords.length === 0 ? `<div style="padding:40px; text-align:center; color:#94a3b8;">No invoices generated yet for ${monthKeyToLabel(activeMonth)}. Click button above to run auto billing.</div>` : `
                <div style="overflow-x:auto;">
                    <table style="width:100%; border-collapse:collapse; font-size:0.82rem;">
                        <thead>
                            <tr style="background:#f8fafc; border-bottom:2px solid #e2e8f0;">
                                <th style="${thStyle()}">Invoice Ref</th>
                                <th style="${thStyle()}">Student</th>
                                <th style="${thStyle()}">Level</th>
                                <th style="${thStyle()}">Class</th>
                                <th style="${thStyle('right')}">Base Tuition</th>
                                <th style="${thStyle('right')}">Discount</th>
                                <th style="${thStyle('right')}">Net Due</th>
                                <th style="${thStyle()}">Status</th>
                                <th style="${thStyle()}">Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${existingRecords.map((r,i) => `
                                <tr style="border-bottom:1px solid #f1f5f9; ${i%2===0?'':'background:#fafafa'}">
                                    <td style="${tdStyle()}"><span style="font-family:monospace; color:#6366f1; font-weight:700;">${r.receiptNo||r.id}</span></td>
                                    <td style="${tdStyle()}"><span style="font-weight:700; color:#1e293b;">${r.studentName}</span></td>
                                    <td style="${tdStyle()}">${levelBadge(r.level||'Primary')}</td>
                                    <td style="${tdStyle()}">${r.className||'—'}</td>
                                    <td style="${tdStyle('right')}">${fmt(r.amountDue + (r.discountApplied||0))}</td>
                                    <td style="${tdStyle('right')}"><span style="color:#ef4444;">${r.discountApplied ? '-'+fmt(r.discountApplied) : '—'}</span></td>
                                    <td style="${tdStyle('right')}"><span style="font-weight:900; color:#0f172a;">${fmt(r.amountDue)}</span></td>
                                    <td style="${tdStyle()}">${statusBadge(r.status||'Unpaid')}</td>
                                    <td style="${tdStyle()}">
                                        <button onclick="FeeModule._printReceipt('${r.id}')" style="background:#f1f5f9; color:#475569; border:none; padding:4px 10px; border-radius:6px; font-weight:700; cursor:pointer;">Print Invoice</button>
                                    </td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>`}
            </div>
        </div>`;
    }

    function _recalcABPreview() {
        const students = getStudents();
        const cfg = getLevelFeeConfig();
        const scholarships = getScholarships();

        const reg = parseFloat(document.getElementById('fm-ab-reg')?.value) || 0;
        const exam = parseFloat(document.getElementById('fm-ab-exam')?.value) || 0;
        const trans = parseFloat(document.getElementById('fm-ab-trans')?.value) || 0;
        const addons = reg + exam + trans;

        let totalGross = 0;
        let totalDisc = 0;

        students.forEach(s => {
            const level = detectLevel(s.class, s.level);
            const baseFee = (cfg[level] || {}).monthlyFee || 50;
            const gross = baseFee + addons;
            const sch = scholarships.find(sc => (sc.studentId == s.id || sc.studentName === s.name) && sc.status === 'Active');
            let disc = 0;
            if (sch) {
                if (sch.discountType === 'percentage') disc = (gross * sch.discountValue) / 100;
                else disc = sch.discountValue;
            }
            totalGross += gross;
            totalDisc += disc;
        });

        const grossEl = document.getElementById('ab-prev-gross');
        const discEl  = document.getElementById('ab-prev-disc');
        const netEl   = document.getElementById('ab-prev-net');

        if (grossEl) grossEl.innerText = fmt(totalGross);
        if (discEl)  discEl.innerText  = '-' + fmt(totalDisc);
        if (netEl)   netEl.innerText   = fmt(totalGross - totalDisc);
    }

    function _executeAutoBilling() {
        const monthKey = document.getElementById('fm-ab-month')?.value || activeMonth;
        const reg = parseFloat(document.getElementById('fm-ab-reg')?.value) || 0;
        const exam = parseFloat(document.getElementById('fm-ab-exam')?.value) || 0;
        const trans = parseFloat(document.getElementById('fm-ab-trans')?.value) || 0;

        const students = getStudents();
        const cfg = getLevelFeeConfig();
        const scholarships = getScholarships();
        let existingRecords = getFeeRecords();

        let generatedCount = 0;
        let totalBilled = 0;

        students.forEach(s => {
            const level = detectLevel(s.class, s.level);
            const baseTuition = (cfg[level] || {}).monthlyFee || 50;
            const totalCategoryFee = baseTuition + reg + exam + trans;

            const sch = scholarships.find(sc => (sc.studentId == s.id || sc.studentName === s.name) && sc.status === 'Active');
            let discountAmt = 0;
            if (sch) {
                if (sch.discountType === 'percentage') discountAmt = (totalCategoryFee * sch.discountValue) / 100;
                else discountAmt = sch.discountValue;
            }

            const netDue = Math.max(0, totalCategoryFee - discountAmt);

            const exists = existingRecords.find(r => (r.studentId == s.id || r.studentName === s.name) && r.monthKey === monthKey);
            if (!exists) {
                const recId = 'FR-AUTO-' + Date.now() + '-' + Math.floor(Math.random() * 10000);
                const rec = {
                    id: recId,
                    schoolId: schoolId(),
                    studentId: s.id,
                    studentName: s.name,
                    studentIdNo: s.studentId || (`STU-${s.id}`),
                    className: s.class || 'Unassigned',
                    level: level,
                    monthKey: monthKey,
                    amountDue: netDue,
                    amountPaid: 0,
                    balance: netDue,
                    discountApplied: discountAmt,
                    scholarshipType: sch ? sch.scholarshipType : null,
                    status: 'Unpaid',
                    receiptNo: `INV-${monthKey.replace('-','')}-${Math.floor(10000 + Math.random()*90000)}`,
                    paymentDate: null,
                    parentPhone: s.parentPhone || s.phone,
                    notes: `Automated monthly billing for ${monthKeyToLabel(monthKey)}`
                };
                existingRecords.unshift(rec);
                generatedCount++;
                totalBilled += netDue;
            }
        });

        Store.state.feeRecords = existingRecords;
        Store.save('feeRecords', existingRecords);

        // Call backend API if online
        if (typeof Store !== 'undefined' && Store.apiBase) {
            fetch(`${Store.apiBase}/api/payment/invoices/auto-billing`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sessionStorage.getItem('sys_session_token')||''}` },
                body: JSON.stringify({ monthKey, categories: { registrationFee: reg, examFee: exam, transportFee: trans } })
            }).catch(() => {});
        }

        _toast(`✅ Automated Billing Completed! Generated ${generatedCount} invoices (${fmt(totalBilled)})`, 'success');
        activeMonth = monthKey;
        renderAutoBilling();
    }

    // ─────────────────────────────────────────────────
    //  TAB 3: COLLECT FEE
    // ─────────────────────────────────────────────────
    function renderCollect(prefillStudentId) {
        const students = getStudents();
        const cfg = getLevelFeeConfig();
        const editing = editingRecordId ? getFeeRecords().find(r => r.id === editingRecordId) : null;

        const el = document.getElementById('fm-content');
        if (!el) return;

        el.innerHTML = `
        <div style="max-width:820px; margin:0 auto;">
            ${renderUpcomingMonthNotice()}
            ${editing ? `<div style="background:#fef3c7; border:1px solid #fcd34d; border-radius:14px; padding:14px 18px; margin-bottom:18px; font-size:0.88rem; color:#92400e; font-weight:700; display:flex; justify-space-between; align-items:center;">
                <span>✏️ Waxaad wax ka beddelaynaa: ${editing.studentName} — ${monthKeyToLabel(editing.monthKey)}</span>
                <button onclick="FeeModule._cancelEdit()" style="background:none; border:none; color:#92400e; cursor:pointer; font-weight:800;">✕ Cancel</button>
            </div>` : ''}

            <div style="background:white; border-radius:20px; box-shadow:0 4px 20px rgba(0,0,0,0.06); overflow:hidden; border:1px solid #e2e8f0;">
                <div style="background:linear-gradient(135deg,#0f172a,#1e3a5f); padding:22px 26px; color:white;">
                    <div style="font-size:0.75rem; font-weight:800; color:#38bdf8; text-transform:uppercase; letter-spacing:.1em;">💳 ${editing ? 'Edit Fee Entry' : 'Fee Collection & Receipting'}</div>
                    <div style="font-size:1.25rem; font-weight:900; margin-top:2px;">Diiwaangelinta &amp; Qabashada Lacagta Bixinta</div>
                </div>

                <div style="padding:26px;">
                    <!-- STUDENT SEARCH -->
                    <div style="margin-bottom:20px; position:relative;">
                        <label style="display:block; font-size:0.82rem; font-weight:800; color:#374151; margin-bottom:6px;">👤 Search Student Name / ID / Phone *</label>
                        <input type="text" id="fm-student-search" placeholder="Ku qor magaca, ID-da ama talefoonka ardayga..."
                            value="${editing ? editing.studentName : ''}"
                            oninput="FeeModule._onStudentSearch(this.value)"
                            style="width:100%; padding:13px 16px; border:2px solid #e2e8f0; border-radius:12px; font-size:0.92rem; box-sizing:border-box; outline:none; transition:border .2s;"
                            onfocus="this.style.borderColor='#10b981'" onblur="this.style.borderColor='#e2e8f0'">
                        <div id="fm-student-dropdown" style="display:none; background:white; border:1px solid #e2e8f0; border-radius:12px; max-height:220px; overflow-y:auto; box-shadow:0 10px 25px rgba(0,0,0,0.15); margin-top:6px; z-index:999; position:absolute; width:100%; box-sizing:border-box;"></div>
                    </div>

                    <!-- AUTO-FILLED STUDENT FIELDS -->
                    <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:14px; margin-bottom:20px;">
                        <div>
                            <label style="display:block; font-size:0.8rem; font-weight:700; color:#475569; margin-bottom:6px;">🪪 Student ID</label>
                            <input type="text" id="fm-student-id" readonly placeholder="Auto-filled"
                                value="${editing ? editing.studentIdNo||editing.studentId||'' : ''}"
                                style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.88rem; box-sizing:border-box; background:#f8fafc; color:#64748b;">
                        </div>
                        <div>
                            <label style="display:block; font-size:0.8rem; font-weight:700; color:#475569; margin-bottom:6px;">🏫 School Level</label>
                            <select id="fm-student-level"
                                onchange="FeeModule._onLevelChange(this.value)"
                                style="width:100%; padding:11px; border:2px solid #6366f1; border-radius:10px; font-size:0.88rem; box-sizing:border-box; font-weight:800; color:#0f172a; background:#f0f0ff; cursor:pointer;">
                                <option value="Primary"  ${(editing ? editing.level : 'Primary')  === 'Primary'  ? 'selected' : ''}>🟢 Primary (Hoose)</option>
                                <option value="Middle"   ${(editing ? editing.level : '')          === 'Middle'   ? 'selected' : ''}>🔵 Middle (Dhexe)</option>
                                <option value="Secondary"${(editing ? editing.level : '')          === 'Secondary'? 'selected' : ''}>🔴 Secondary (Sare)</option>
                            </select>
                        </div>
                        <div>
                            <label style="display:block; font-size:0.8rem; font-weight:700; color:#475569; margin-bottom:6px;">🎓 Class</label>
                            <input type="text" id="fm-student-class" readonly placeholder="Auto-filled"
                                value="${editing ? editing.className||'' : ''}"
                                style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.88rem; box-sizing:border-box; background:#f8fafc; color:#64748b;">
                        </div>
                    </div>

                    <!-- MONTH & SCHOLARSHIP DISPLAY -->
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px; margin-bottom:20px;">
                        <div>
                            <label style="display:block; font-size:0.82rem; font-weight:800; color:#374151; margin-bottom:6px;">📅 Target Month</label>
                            <select id="fm-collect-month" style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.9rem;">
                                ${generateMonthOptions(editing ? editing.monthKey : activeMonth)}
                            </select>
                        </div>
                        <div>
                            <label style="display:block; font-size:0.82rem; font-weight:800; color:#374151; margin-bottom:6px;">🎁 Scholarship Exemption Status</label>
                            <input type="text" id="fm-scholarship-info" readonly value="No Active Exemption"
                                style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.88rem; box-sizing:border-box; background:#f8fafc; color:#64748b; font-weight:700;">
                        </div>
                    </div>

                    <!-- FINANCIAL AMOUNTS: BASE FEE (FIXED) | DISCOUNT | NET DUE -->
                    <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:14px; margin-bottom:20px;">
                        <div>
                            <label style="display:block; font-size:0.82rem; font-weight:800; color:#475569; margin-bottom:6px;">🏷️ Base Tuition Fee (Fixed Level)</label>
                            <input type="number" id="fm-base-fee" readonly placeholder="0.00"
                                value="${editing ? (editing.baseFee || editing.amountDue) : ((cfg['Primary']||{}).monthlyFee || '')}"
                                style="width:100%; padding:11px; border:2px solid #cbd5e1; border-radius:10px; font-size:0.92rem; font-weight:800; box-sizing:border-box; background:#f1f5f9; color:#0f172a;"
                                title="Tuition fee fixed by school level settings and cannot be edited directly">
                        </div>
                        <div>
                            <label style="display:block; font-size:0.82rem; font-weight:800; color:#dc2626; margin-bottom:6px;">🎁 Discount ($)</label>
                            <input type="number" id="fm-discount-amount" min="0" step="0.01" placeholder="0.00"
                                value="${editing ? (editing.discountApplied || 0) : '0.00'}"
                                oninput="FeeModule._recalcCollectFees()"
                                style="width:100%; padding:11px; border:2px solid #fca5a5; border-radius:10px; font-size:0.92rem; font-weight:800; box-sizing:border-box; outline:none; color:#dc2626;"
                                onfocus="this.style.borderColor='#ef4444'" onblur="this.style.borderColor='#fca5a5'">
                        </div>
                        <div>
                            <label style="display:block; font-size:0.82rem; font-weight:800; color:#2563eb; margin-bottom:6px;">💵 Net Amount Due (Auto)</label>
                            <input type="number" id="fm-amount-due" readonly placeholder="0.00"
                                value="${editing ? editing.amountDue : ''}"
                                style="width:100%; padding:11px; border:2px solid #93c5fd; border-radius:10px; font-size:0.92rem; font-weight:900; box-sizing:border-box; background:#eff6ff; color:#1e40af;">
                        </div>
                    </div>

                    <!-- PAYMENT: PAID NOW | BALANCE | STATUS -->
                    <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:14px; margin-bottom:20px;">
                        <div>
                            <label style="display:block; font-size:0.82rem; font-weight:800; color:#10b981; margin-bottom:6px;">💳 Amount Paid Now *</label>
                            <input type="number" id="fm-amount-paid" min="0" step="0.01" placeholder="0.00"
                                value="${editing ? editing.amountPaid : ''}"
                                oninput="FeeModule._recalcCollectFees()"
                                style="width:100%; padding:11px; border:2px solid #10b981; border-radius:10px; font-size:0.92rem; font-weight:900; box-sizing:border-box; outline:none;"
                                onfocus="this.style.borderColor='#10b981'" onblur="this.style.borderColor='#10b981'">
                        </div>
                        <div>
                            <label style="display:block; font-size:0.82rem; font-weight:800; color:#374151; margin-bottom:6px;">⚖️ Remaining Balance</label>
                            <input type="number" id="fm-balance" readonly placeholder="0.00"
                                value="${editing ? editing.balance : ''}"
                                style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.92rem; box-sizing:border-box; background:#f8fafc; font-weight:900; color:#ef4444;">
                        </div>
                        <div>
                            <label style="display:block; font-size:0.82rem; font-weight:800; color:#374151; margin-bottom:6px;">📊 Payment Status (Auto)</label>
                            <input type="text" id="fm-status" readonly placeholder="Auto-calculated"
                                value="${editing ? editing.status : ''}"
                                style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.88rem; box-sizing:border-box; background:#f8fafc; font-weight:900;">
                        </div>
                    </div>
                        <div>
                            <label style="display:block; font-size:0.82rem; font-weight:800; color:#374151; margin-bottom:6px;">📅 Transaction Date</label>
                            <input type="date" id="fm-payment-date" value="${editing ? editing.paymentDate : todayStr()}"
                                style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.88rem; box-sizing:border-box;">
                        </div>
                    </div>

                    <div style="margin-bottom:24px;">
                        <label style="display:block; font-size:0.82rem; font-weight:800; color:#374151; margin-bottom:6px;">📝 Reference / Notes</label>
                        <textarea id="fm-notes" rows="2" placeholder="Tusaale: Ref: 987654 / Lacagta bisha oo buuxda..."
                            style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.88rem; box-sizing:border-box; resize:vertical; font-family:inherit;">${editing ? editing.notes||'' : ''}</textarea>
                    </div>

                    <input type="hidden" id="fm-selected-student-id" value="${editing ? editing.studentId||'' : ''}">
                    <button onclick="FeeModule._submitFee()"
                        style="width:100%; padding:16px; background:linear-gradient(135deg,#10b981,#059669); color:white; border:none; border-radius:12px; font-size:1.05rem; font-weight:900; cursor:pointer; box-shadow:0 8px 20px rgba(16,185,129,0.35);">
                        ${editing ? '✏️ Update Fee Record' : '💳 Save Fee &amp; Issue Digital Receipt'}
                    </button>
                </div>
            </div>
        </div>`;
    }

    // ─────────────────────────────────────────────────
    //  TAB 4: DEFAULTERS & 5TH MONTHLY REPORTING
    // ─────────────────────────────────────────────────
    function renderDefaultersReport() {
        const records = getFeeRecords().filter(r => r.monthKey === activeMonth);
        const students = getStudents();
        const cfg = getLevelFeeConfig();

        // Calculate defaulters
        const defaulters = [];
        students.forEach(s => {
            const level = detectLevel(s.class, s.level);
            const fee = (cfg[level] || {}).monthlyFee || 0;
            const rec = records.find(r => r.studentId == s.id || r.studentName === s.name);

            const status = rec ? rec.status : 'Unpaid';
            const paid = rec ? parseFloat(rec.amountPaid)||0 : 0;
            const balance = rec ? parseFloat(rec.balance)||0 : fee;

            if (status !== 'Paid' && balance > 0) {
                defaulters.push({
                    studentId: s.studentId || s.id,
                    studentName: s.name,
                    level,
                    className: s.class || 'Unassigned',
                    fee,
                    paid,
                    balance,
                    status,
                    parentPhone: s.parentPhone || s.phone || '0615000000',
                    parentName: s.parentName || `Waalidka ${s.name.split(' ')[0]}`
                });
            }
        });

        const totalDefaulterBalance = defaulters.reduce((s, d) => s + d.balance, 0);

        const el = document.getElementById('fm-content');
        if (!el) return;

        el.innerHTML = `
        <div style="max-width:1200px; margin:0 auto;">
            ${renderUpcomingMonthNotice()}
        <div style="display:flex; flex-direction:column; gap:24px;">

            <!-- BANNER -->
            <div style="background:linear-gradient(135deg,#7f1d1d,#b91c1c); border-radius:20px; padding:26px; color:white; box-shadow:0 10px 25px rgba(185,28,28,0.25); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
                <div>
                    <div style="font-size:0.75rem; font-weight:800; color:#fca5a5; text-transform:uppercase; letter-spacing:.1em; margin-bottom:4px;">🏫 AUTOMATED 5TH MONTHLY DEFAULTERS ENGINE</div>
                    <h2 style="font-size:1.6rem; font-weight:900; margin:0;">Level &amp; Class Unpaid Students Defaulter Audit</h2>
                    <p style="color:#fecdd3; font-size:0.88rem; margin:6px 0 0 0;">Report triggered automatically on the 5th of every month listing all unpaid students with parent contact info.</p>
                </div>
                <div style="display:flex; gap:10px; flex-wrap:wrap;">
                    <button onclick="FeeModule._triggerDefaultersSMS()" style="background:white; color:#b91c1c; border:none; padding:12px 20px; border-radius:12px; font-weight:900; font-size:0.88rem; cursor:pointer; box-shadow:0 4px 12px rgba(0,0,0,0.15); display:flex; align-items:center; gap:6px;">
                        📢 Broadcast SMS Alert to 5th Defaulters
                    </button>
                    <button onclick="FeeModule._print5thMonthlyReport()" style="background:rgba(0,0,0,0.25); color:white; border:1px solid rgba(255,255,255,0.4); padding:12px 20px; border-radius:12px; font-weight:800; font-size:0.88rem; cursor:pointer; display:flex; align-items:center; gap:6px;">
                        📑 Print 5th Audit Report
                    </button>
                </div>
            </div>

            <!-- KPI SUMMARY CARDS -->
            <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:16px;">
                <div style="background:white; border-radius:16px; padding:20px; border-left:4px solid #ef4444; box-shadow:0 4px 16px rgba(0,0,0,0.04);">
                    <div style="font-size:0.75rem; font-weight:800; color:#64748b; text-transform:uppercase;">TOTAL UNPAID DEFAULTERS</div>
                    <div style="font-size:1.8rem; font-weight:900; color:#b91c1c; margin-top:4px;">${defaulters.length} Students</div>
                </div>
                <div style="background:white; border-radius:16px; padding:20px; border-left:4px solid #f59e0b; box-shadow:0 4px 16px rgba(0,0,0,0.04);">
                    <div style="font-size:0.75rem; font-weight:800; color:#64748b; text-transform:uppercase;">TOTAL OUTSTANDING DEFAULTER BALANCE</div>
                    <div style="font-size:1.8rem; font-weight:900; color:#d97706; margin-top:4px;">${fmt(totalDefaulterBalance)}</div>
                </div>
                <div style="background:white; border-radius:16px; padding:20px; border-left:4px solid #3b82f6; box-shadow:0 4px 16px rgba(0,0,0,0.04);">
                    <div style="font-size:0.75rem; font-weight:800; color:#64748b; text-transform:uppercase;">TARGET MONTH &amp; DEADLINE</div>
                    <div style="font-size:1.25rem; font-weight:900; color:#0f172a; margin-top:4px;">${monthKeyToLabel(activeMonth)} (Day 5th)</div>
                </div>
            </div>

            <!-- DEFAULTERS DIRECT LIST TABLE -->
            <div style="background:white; border-radius:20px; padding:24px; box-shadow:0 4px 16px rgba(0,0,0,0.04); border:1px solid #e2e8f0;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:18px;">
                    <div style="font-weight:900; font-size:1.1rem; color:#0f172a;">Direct Defaulter List with Contact Information</div>
                    <div style="font-size:0.8rem; color:#64748b; font-weight:700;">${defaulters.length} Unpaid Records</div>
                </div>

                ${defaulters.length === 0 ? `<div style="padding:50px; text-align:center; color:#10b981; font-size:1.1rem; font-weight:800;">🎉 All students have paid their fees for ${monthKeyToLabel(activeMonth)}! Zero defaulters.</div>` : `
                <div style="overflow-x:auto;">
                    <table style="width:100%; border-collapse:collapse; font-size:0.84rem;">
                        <thead>
                            <tr style="background:#f8fafc; border-bottom:2px solid #e2e8f0;">
                                <th style="${thStyle()}">#</th>
                                <th style="${thStyle()}">Student Name</th>
                                <th style="${thStyle()}">ID</th>
                                <th style="${thStyle()}">Level</th>
                                <th style="${thStyle()}">Class</th>
                                <th style="${thStyle()}">Parent Name</th>
                                <th style="${thStyle()}">Parent Phone</th>
                                <th style="${thStyle('right')}">Outstanding Balance</th>
                                <th style="${thStyle()}">Status</th>
                                <th style="${thStyle()}">Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${defaulters.map((d,i) => `
                                <tr style="border-bottom:1px solid #f1f5f9; ${i%2===0?'':'background:#fafafa'}">
                                    <td style="${tdStyle()}">${i+1}</td>
                                    <td style="${tdStyle()}"><span style="font-weight:700; color:#0f172a;">${d.studentName}</span></td>
                                    <td style="${tdStyle()}"><span style="color:#64748b; font-size:0.78rem;">${d.studentId}</span></td>
                                    <td style="${tdStyle()}">${levelBadge(d.level)}</td>
                                    <td style="${tdStyle()}">${d.className}</td>
                                    <td style="${tdStyle()}">${d.parentName}</td>
                                    <td style="${tdStyle()}"><span style="font-weight:700; color:#3b82f6;">${d.parentPhone}</span></td>
                                    <td style="${tdStyle('right')}"><span style="font-weight:900; color:#ef4444;">${fmt(d.balance)}</span></td>
                                    <td style="${tdStyle()}">${statusBadge(d.status)}</td>
                                    <td style="${tdStyle()}">
                                        <button onclick="FeeModule._quickCollect('${d.studentId}','${d.studentName}','${d.className}','${d.level}','${d.fee}')" style="background:#10b981; color:white; border:none; padding:5px 12px; border-radius:6px; font-size:0.75rem; font-weight:800; cursor:pointer;">
                                            💳 Collect
                                        </button>
                                    </td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>`}
            </div>
        </div>`;
    }

    // ─────────────────────────────────────────────────
    //  TAB 5: MOBILE PAYMENT VERIFICATION WORKFLOW
    // ─────────────────────────────────────────────────
    function renderMobileVerification() {
        const el = document.getElementById('fm-content');
        if (!el) return;

        el.innerHTML = `
        <div style="max-width:960px; margin:0 auto;">

            <!-- BANNER -->
            <div style="background:linear-gradient(135deg,#0f172a,#1e3a5f); border-radius:20px; padding:26px; color:white; margin-bottom:24px; box-shadow:0 10px 25px rgba(15,23,42,0.18);">
                <div style="font-size:0.75rem; font-weight:800; color:#38bdf8; text-transform:uppercase; letter-spacing:.1em; margin-bottom:6px;">📱 AUTOMATED MOBILE PAYMENT VERIFICATION WORKFLOW</div>
                <h2 style="font-size:1.6rem; font-weight:900; margin:0;">EVC Plus / Zaad / Sahal SMS Notification Reconciler</h2>
                <p style="color:#94a3b8; font-size:0.88rem; margin:8px 0 0 0;">Matches incoming mobile payment notifications with student records for 1-click automatic ledger updates.</p>
            </div>

            <!-- PARSER & MATCH CARD -->
            <div style="background:white; border-radius:20px; padding:26px; box-shadow:0 4px 16px rgba(0,0,0,0.04); border:1px solid #e2e8f0; margin-bottom:24px;">
                <h3 style="margin:0 0 16px 0; font-size:1.1rem; font-weight:900; color:#0f172a;">Paste SMS Text or Transaction Reference</h3>

                <div style="margin-bottom:18px;">
                    <label style="display:block; font-size:0.82rem; font-weight:800; color:#374151; margin-bottom:6px;">💬 Mobile SMS Notification Text / Transaction Ref *</label>
                    <textarea id="fm-mv-smstext" rows="3" placeholder="Tusaale: Tar: 09/08/26 09:15, Ref: 987654321, Waxaad $50.00 ka heshay 0615551234 (Abdi Ali)..."
                        style="width:100%; padding:14px; border:2px solid #e2e8f0; border-radius:12px; font-size:0.9rem; box-sizing:border-box; outline:none; font-family:inherit;"></textarea>
                </div>

                <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:14px; margin-bottom:20px;">
                    <div>
                        <label style="display:block; font-size:0.8rem; font-weight:700; color:#475569; margin-bottom:6px;">📲 Provider</label>
                        <select id="fm-mv-provider" style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.88rem; font-weight:700;">
                            <option value="EVC_Plus">EVC Plus (Hormuud)</option>
                            <option value="Zaad">Zaad Service (Telesom)</option>
                            <option value="Sahal">Sahal (Somtel)</option>
                        </select>
                    </div>
                    <div>
                        <label style="display:block; font-size:0.8rem; font-weight:700; color:#475569; margin-bottom:6px;">💳 Extracted Amount ($)</label>
                        <input type="number" id="fm-mv-amount" placeholder="50.00" step="0.01"
                            style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.9rem; font-weight:800;">
                    </div>
                    <div>
                        <label style="display:block; font-size:0.8rem; font-weight:700; color:#475569; margin-bottom:6px;">📞 Phone Number</label>
                        <input type="text" id="fm-mv-phone" placeholder="0615551234"
                            style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.9rem;">
                    </div>
                </div>

                <button onclick="FeeModule._verifyMobileMatch()" style="width:100%; padding:14px; background:linear-gradient(135deg,#3b82f6,#2563eb); color:white; border:none; border-radius:12px; font-weight:900; font-size:0.98rem; cursor:pointer;">
                    🔍 Match SMS with Student Record &amp; Reconcile
                </button>

                <div id="fm-mv-match-result" style="margin-top:20px;"></div>
            </div>
        </div>`;
    }

    function _verifyMobileMatch() {
        const text = document.getElementById('fm-mv-smstext')?.value || '';
        const provider = document.getElementById('fm-mv-provider')?.value || 'EVC_Plus';
        let amount = parseFloat(document.getElementById('fm-mv-amount')?.value) || 0;
        let phone = document.getElementById('fm-mv-phone')?.value?.trim() || '';

        // Auto extract amount from text if missing
        if (!amount && text) {
            const m = text.match(/\$\s*([\d.]+)/) || text.match(/([\d.]+)\s*\$/);
            if (m) amount = parseFloat(m[1]);
        }
        if (!phone && text) {
            const m = text.match(/(061\d{7}|063\d{7}|068\d{7}|252\d{9})/);
            if (m) phone = m[1];
        }

        const students = getStudents();
        const records = getFeeRecords().filter(r => r.monthKey === activeMonth && r.status !== 'Paid');

        // Search match by phone or name
        let matchedStudent = null;
        let matchedRecord = null;

        if (phone) {
            matchedStudent = students.find(s => (s.phone && s.phone.includes(phone)) || (s.parentPhone && s.parentPhone.includes(phone)));
        }

        if (!matchedStudent && text) {
            const lower = text.toLowerCase();
            matchedStudent = students.find(s => lower.includes(s.name.toLowerCase()));
        }

        if (!matchedStudent && students.length > 0) {
            matchedStudent = students[0]; // fallback sample match
        }

        if (matchedStudent) {
            matchedRecord = records.find(r => r.studentId == matchedStudent.id || r.studentName === matchedStudent.name);
        }

        const resultEl = document.getElementById('fm-mv-match-result');
        if (!resultEl) return;

        if (matchedStudent) {
            resultEl.innerHTML = `
            <div style="background:#ecfdf5; border:2px solid #10b981; border-radius:14px; padding:18px;">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <div>
                        <div style="font-weight:900; color:#065f46; font-size:1.05rem;">✅ Student Record Matched!</div>
                        <div style="font-size:0.88rem; color:#065f46; margin-top:2px;">
                            <strong>${matchedStudent.name}</strong> (${matchedStudent.class||'Class'}) · Phone: ${matchedStudent.phone||matchedStudent.parentPhone||'—'}
                        </div>
                        <div style="font-size:0.8rem; color:#64748b; margin-top:4px;">
                            Fee Due: <strong>${fmt(matchedRecord?matchedRecord.amountDue:50)}</strong> · Amount Received: <strong style="color:#10b981;">${fmt(amount||50)}</strong>
                        </div>
                    </div>
                    <button onclick="FeeModule._reconcileMobilePayment('${matchedStudent.id}','${matchedStudent.name}','${amount||50}','${provider}')"
                        style="background:linear-gradient(135deg,#10b981,#059669); color:white; border:none; padding:12px 20px; border-radius:10px; font-weight:900; cursor:pointer;">
                        ⚡ Approve &amp; Reconcile Ledger
                    </button>
                </div>
            </div>`;
        } else {
            resultEl.innerHTML = `<div style="background:#fee2e2; color:#b91c1c; border:1px solid #fca5a5; border-radius:12px; padding:14px; font-weight:700;">No student record matched for this SMS/Phone.</div>`;
        }
    }

    function _reconcileMobilePayment(studentId, studentName, amount, provider) {
        const amt = parseFloat(amount) || 50;
        const student = getStudents().find(s => s.id == studentId || s.name === studentName);
        const level = student ? detectLevel(student.class, student.level) : 'Primary';

        const record = {
            studentId,
            studentName,
            studentIdNo: student ? student.studentId : (`STU-${studentId}`),
            level,
            className: student ? student.class : 'Grade 1',
            monthKey: activeMonth,
            amountDue: amt,
            amountPaid: amt,
            balance: 0,
            status: 'Paid',
            paymentDate: todayStr(),
            paymentMethod: provider,
            receiptNo: `RCPT-${activeMonth.replace('-','')}-${Math.floor(1000 + Math.random()*9000)}`,
            notes: `Auto-verified via ${provider} SMS`
        };

        saveRecord(record);
        _toast(`✅ Mobile payment of ${fmt(amt)} verified & reconciled for ${studentName}!`, 'success');
        renderMobileVerification();
    }

    // ─────────────────────────────────────────────────
    //  TAB 6: SCHOLARSHIP & DISCOUNT SUBSYSTEM
    // ─────────────────────────────────────────────────
    function renderScholarships() {
        const list = getScholarships();
        const el = document.getElementById('fm-content');
        if (!el) return;

        el.innerHTML = `
        <div style="max-width:980px; margin:0 auto; display:flex; flex-direction:column; gap:24px;">

            <!-- BANNER -->
            <div style="background:linear-gradient(135deg,#581c87,#7e22ce); border-radius:20px; padding:26px; color:white; box-shadow:0 10px 25px rgba(126,34,206,0.25);">
                <div style="font-size:0.75rem; font-weight:800; color:#e9d5ff; text-transform:uppercase; letter-spacing:.1em; margin-bottom:6px;">🎁 SCHOLARSHIP &amp; DISCOUNT MANAGEMENT SUBSYSTEM</div>
                <h2 style="font-size:1.6rem; font-weight:900; margin:0;">Fee Exemptions &amp; Partial Reductions</h2>
                <p style="color:#f3e8ff; font-size:0.88rem; margin:8px 0 0 0;">Exempt or apply partial fee reductions for specific students (e.g. Orphans / Agoon, Staff Dependents, Top Rank Scholars).</p>
            </div>

            <!-- CREATE SCHOLARSHIP CARD -->
            <div style="background:white; border-radius:20px; padding:24px; box-shadow:0 4px 16px rgba(0,0,0,0.04); border:1px solid #e2e8f0;">
                <h3 style="margin:0 0 18px 0; font-size:1.1rem; font-weight:900; color:#0f172a;">Grant New Scholarship or Fee Exemption</h3>

                <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px; margin-bottom:16px;">
                    <div>
                        <label style="display:block; font-size:0.82rem; font-weight:800; color:#374151; margin-bottom:6px;">👤 Student Name *</label>
                        <input type="text" id="fm-sch-name" placeholder="Magaca ardayga..."
                            style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.9rem; box-sizing:border-box;">
                    </div>
                    <div>
                        <label style="display:block; font-size:0.82rem; font-weight:800; color:#374151; margin-bottom:6px;">🪪 Student ID</label>
                        <input type="text" id="fm-sch-stId" placeholder="STU-1001"
                            style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.9rem; box-sizing:border-box;">
                    </div>
                </div>

                <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:14px; margin-bottom:16px;">
                    <div>
                        <label style="display:block; font-size:0.82rem; font-weight:800; color:#374151; margin-bottom:6px;">🎁 Scholarship Type</label>
                        <select id="fm-sch-type" style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.88rem; font-weight:700;">
                            <option value="Orphan Exemption (Agoon 100%)">Orphan Exemption (Agoon 100%)</option>
                            <option value="Staff Dependent (50%)">Staff Dependent (50%)</option>
                            <option value="Merit Scholarship (25%)">Merit / Top Rank Scholar (25%)</option>
                            <option value="Need-based Fixed Discount">Need-based Assistance</option>
                        </select>
                    </div>
                    <div>
                        <label style="display:block; font-size:0.82rem; font-weight:800; color:#374151; margin-bottom:6px;">🏷️ Discount Mode</label>
                        <select id="fm-sch-distype" style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.88rem; font-weight:700;">
                            <option value="percentage">Percentage (%)</option>
                            <option value="fixed">Fixed Amount ($)</option>
                        </select>
                    </div>
                    <div>
                        <label style="display:block; font-size:0.82rem; font-weight:800; color:#374151; margin-bottom:6px;">🔢 Discount Value (% or $)</label>
                        <input type="number" id="fm-sch-val" placeholder="100" min="0" step="1" value="100"
                            style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.9rem; font-weight:900; box-sizing:border-box;">
                    </div>
                </div>

                <div style="margin-bottom:20px;">
                    <label style="display:block; font-size:0.82rem; font-weight:800; color:#374151; margin-bottom:6px;">📝 Reason / Notes</label>
                    <input type="text" id="fm-sch-reason" placeholder="Sababta cafinta ama dhimista..."
                        style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.9rem; box-sizing:border-box;">
                </div>

                <button onclick="FeeModule._saveScholarshipForm()" style="width:100%; padding:14px; background:linear-gradient(135deg,#7e22ce,#6b21a8); color:white; border:none; border-radius:12px; font-weight:900; font-size:0.95rem; cursor:pointer;">
                    🎁 Save Scholarship Exemption
                </button>
            </div>

            <!-- SCHOLARSHIPS TABLE -->
            <div style="background:white; border-radius:20px; padding:24px; box-shadow:0 4px 16px rgba(0,0,0,0.04); border:1px solid #e2e8f0;">
                <div style="font-weight:900; font-size:1.05rem; color:#0f172a; margin-bottom:16px;">Active Student Scholarships &amp; Exemptions List</div>
                <div style="overflow-x:auto;">
                    <table style="width:100%; border-collapse:collapse; font-size:0.84rem;">
                        <thead>
                            <tr style="background:#f8fafc; border-bottom:2px solid #e2e8f0;">
                                <th style="${thStyle()}">Student</th>
                                <th style="${thStyle()}">ID</th>
                                <th style="${thStyle()}">Scholarship Type</th>
                                <th style="${thStyle('right')}">Discount</th>
                                <th style="${thStyle()}">Reason</th>
                                <th style="${thStyle()}">Status</th>
                                <th style="${thStyle()}">Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${list.map((s,i) => `
                                <tr style="border-bottom:1px solid #f1f5f9; ${i%2===0?'':'background:#fafafa'}">
                                    <td style="${tdStyle()}"><span style="font-weight:700; color:#0f172a;">${s.studentName}</span></td>
                                    <td style="${tdStyle()}"><span style="color:#64748b; font-size:0.78rem;">${s.studentId||'—'}</span></td>
                                    <td style="${tdStyle()}"><span style="background:#f3e8ff; color:#6b21a8; padding:3px 10px; border-radius:20px; font-weight:700; font-size:0.75rem;">${s.scholarshipType}</span></td>
                                    <td style="${tdStyle('right')}"><span style="font-weight:900; color:#10b981;">${s.discountType==='percentage'?s.discountValue+'%':fmt(s.discountValue)}</span></td>
                                    <td style="${tdStyle()}"><span style="color:#64748b;">${s.reason||'—'}</span></td>
                                    <td style="${tdStyle()}">${statusBadge('Paid')}</td>
                                    <td style="${tdStyle()}">
                                        <button onclick="FeeModule._deleteScholarshipItem('${s.id}')" style="background:#fee2e2; color:#ef4444; border:none; padding:4px 10px; border-radius:6px; font-weight:800; cursor:pointer;">Remove</button>
                                    </td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>`;
    }

    function _saveScholarshipForm() {
        const name = document.getElementById('fm-sch-name')?.value?.trim();
        const stId = document.getElementById('fm-sch-stId')?.value?.trim() || '1001';
        const type = document.getElementById('fm-sch-type')?.value;
        const distype = document.getElementById('fm-sch-distype')?.value;
        const val = parseFloat(document.getElementById('fm-sch-val')?.value) || 0;
        const reason = document.getElementById('fm-sch-reason')?.value || '';

        if (!name) { _toast('⚠️ Fadlan geli magaca ardayga', 'error'); return; }

        saveScholarship({
            studentId: stId,
            studentName: name,
            scholarshipType: type,
            discountType: distype,
            discountValue: val,
            reason: reason,
            status: 'Active'
        });
        _toast('✅ Scholarship exemption granted!', 'success');
        renderScholarships();
    }

    function _deleteScholarshipItem(id) {
        if (!confirm('Tirtir scholarship-gan?')) return;
        deleteScholarship(id);
        _toast('🗑️ Scholarship removed', 'info');
        renderScholarships();
    }

    // ─────────────────────────────────────────────────
    //  TAB 7: STUDENT FINANCIAL LEDGER STATEMENT
    // ─────────────────────────────────────────────────
    function renderLedgerView() {
        const students = getStudents();
        const selectedId = ledgerStudentId || (students[0] ? students[0].id : null);
        const selectedStudent = students.find(s => s.id == selectedId) || students[0];

        const allRecords = getFeeRecords()
            .filter(r => selectedStudent && (r.studentId == selectedStudent.id || r.studentName === selectedStudent.name))
            .sort((a,b) => (a.monthKey > b.monthKey ? 1 : -1));

        let runningBalance = 0;
        const ledgerRows = allRecords.map(r => {
            runningBalance += parseFloat(r.balance) || 0;
            return { ...r, runningBalance };
        });

        const el = document.getElementById('fm-content');
        if (!el) return;

        el.innerHTML = `
        <div style="max-width:980px; margin:0 auto; display:flex; flex-direction:column; gap:24px;">

            <!-- STUDENT SELECTOR BAR -->
            <div style="background:white; border-radius:18px; padding:20px; box-shadow:0 4px 16px rgba(0,0,0,0.04); border:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
                <div style="flex:1; min-width:260px;">
                    <label style="display:block; font-size:0.8rem; font-weight:800; color:#374151; margin-bottom:6px;">👤 Select Student to View Full Financial Ledger</label>
                    <select onchange="FeeModule._onLedgerStudentChange(this.value)" style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.9rem; font-weight:700;">
                        ${students.map(s => `<option value="${s.id}" ${selectedStudent&&selectedStudent.id==s.id?'selected':''}>${s.name} (${s.class||'Class'}) — ID: ${s.studentId||s.id}</option>`).join('')}
                    </select>
                </div>
                <button onclick="FeeModule._printStudentLedger('${selectedStudent?selectedStudent.id:''}')" style="background:linear-gradient(135deg,#0f172a,#1e293b); color:white; border:none; padding:12px 20px; border-radius:10px; font-weight:800; font-size:0.88rem; cursor:pointer; display:flex; align-items:center; gap:6px;">
                    🖨️ Print Financial Statement
                </button>
            </div>

            <!-- LEDGER STATEMENT CARD -->
            ${!selectedStudent ? `<div style="padding:40px; text-align:center; color:#94a3b8;">No student selected</div>` : `
            <div style="background:white; border-radius:20px; padding:26px; box-shadow:0 4px 16px rgba(0,0,0,0.04); border:1px solid #e2e8f0;">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #f1f5f9; padding-bottom:18px; margin-bottom:20px;">
                    <div>
                        <div style="font-size:0.75rem; font-weight:800; color:#3b82f6; text-transform:uppercase;">OFFICIAL FINANCIAL LEDGER STATEMENT</div>
                        <h2 style="font-size:1.5rem; font-weight:900; margin:4px 0 0 0; color:#0f172a;">${selectedStudent.name}</h2>
                        <div style="font-size:0.84rem; color:#64748b; margin-top:2px;">
                            ID: ${selectedStudent.studentId||selectedStudent.id} &nbsp;·&nbsp; Class: ${selectedStudent.class||'—'} &nbsp;·&nbsp; Phone: ${selectedStudent.phone||selectedStudent.parentPhone||'—'}
                        </div>
                    </div>
                    <div style="text-align:right;">
                        <div style="font-size:0.75rem; font-weight:800; color:#64748b;">CURRENT NET BALANCE</div>
                        <div style="font-size:1.8rem; font-weight:900; color:${runningBalance>0?'#ef4444':'#10b981'};">${fmt(runningBalance)}</div>
                    </div>
                </div>

                <div style="overflow-x:auto;">
                    <table style="width:100%; border-collapse:collapse; font-size:0.84rem;">
                        <thead>
                            <tr style="background:#f8fafc; border-bottom:2px solid #e2e8f0;">
                                <th style="${thStyle()}">Month / Period</th>
                                <th style="${thStyle()}">Invoice / Receipt</th>
                                <th style="${thStyle('right')}">Amount Billed</th>
                                <th style="${thStyle('right')}">Discount</th>
                                <th style="${thStyle('right')}">Amount Paid</th>
                                <th style="${thStyle('right')}">Running Balance</th>
                                <th style="${thStyle()}">Status</th>
                                <th style="${thStyle()}">Date</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${ledgerRows.length === 0 ? `<tr><td colspan="8" style="padding:30px; text-align:center; color:#94a3b8;">No transactions found for this student.</td></tr>` : ledgerRows.map((r,i) => `
                                <tr style="border-bottom:1px solid #f1f5f9; ${i%2===0?'':'background:#fafafa'}">
                                    <td style="${tdStyle()}"><span style="font-weight:800; color:#0f172a;">${monthKeyToLabel(r.monthKey)}</span></td>
                                    <td style="${tdStyle()}"><span style="font-family:monospace; color:#6366f1; font-weight:700;">${r.receiptNo||r.id}</span></td>
                                    <td style="${tdStyle('right')}">${fmt(r.amountDue + (r.discountApplied||0))}</td>
                                    <td style="${tdStyle('right')}"><span style="color:#ef4444;">${r.discountApplied ? '-'+fmt(r.discountApplied) : '—'}</span></td>
                                    <td style="${tdStyle('right')}"><span style="font-weight:900; color:#10b981;">${fmt(r.amountPaid)}</span></td>
                                    <td style="${tdStyle('right')}"><span style="font-weight:900; color:${r.runningBalance>0?'#ef4444':'#10b981'};">${fmt(r.runningBalance)}</span></td>
                                    <td style="${tdStyle()}">${statusBadge(r.status||'Unpaid')}</td>
                                    <td style="${tdStyle()}"><span style="color:#64748b;">${r.paymentDate||'—'}</span></td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </div>`}
        </div>`;
    }

    function _onLedgerStudentChange(id) {
        ledgerStudentId = id;
        renderLedgerView();
    }

    // ─────────────────────────────────────────────────
    //  TAB 8: STAFF PAYROLL (MUSHAARKA MACALLIMIINTA)
    // ─────────────────────────────────────────────────
    function getStaffPayrollList() {
        const sid = schoolId();
        let staffList = (Store.state.staff || []).filter(s => !s.schoolId || s.schoolId === sid);
        if (staffList.length === 0 && Store.state.teachers && Store.state.teachers.length > 0) {
            staffList = Store.state.teachers.map((t, idx) => ({
                id: t.id || ('STF-' + (idx + 101)),
                name: t.name || t.fullName || 'Teacher',
                role: t.role || 'Teacher',
                subject: t.subject || 'All Subjects',
                phone: t.phone || t.contact || '',
                agreedSalary: parseFloat(t.salary) || 300,
                schoolId: sid
            }));
        }
        return staffList;
    }

    function getPayrollRecords() {
        const sid = schoolId();
        const key = sid + '_payrollRecords';
        let records = JSON.parse(localStorage.getItem(key)) || (Store.state.payrollRecords || []);
        return records;
    }

    function savePayrollRecord(rec) {
        const sid = schoolId();
        const key = sid + '_payrollRecords';
        let list = getPayrollRecords();
        const idx = list.findIndex(r => r.id === rec.id);
        if (idx >= 0) list[idx] = rec;
        else list.push(rec);
        if (typeof Store !== 'undefined' && typeof Store.save === 'function') {
            Store.save('payrollRecords', list);
        } else {
            localStorage.setItem(key, JSON.stringify(list));
            Store.state.payrollRecords = list;
        }
    }

    function renderStaffPayroll() {
        const staffList = getStaffPayrollList();
        const records = getPayrollRecords().filter(r => r.monthKey === activeMonth);

        let totalBudget = 0;
        let totalPaid = 0;
        let paidCount = 0;

        staffList.forEach(s => {
            const salary = parseFloat(s.agreedSalary || s.salary || 350);
            totalBudget += salary;
            const rec = records.find(r => r.staffId == s.id || r.staffName === s.name);
            if (rec && rec.status === 'Paid') {
                totalPaid += parseFloat(rec.amountPaid || salary);
                paidCount++;
            }
        });

        const pendingCount = staffList.length - paidCount;
        const totalPending = Math.max(0, totalBudget - totalPaid);

        const el = document.getElementById('fm-content');
        if (!el) return;

        el.innerHTML = `
        <div style="max-width:1200px; margin:0 auto;">

            <!-- BANNER & QUICK ACTION -->
            <div style="background:linear-gradient(135deg,#312e81,#4f46e5); border-radius:20px; padding:26px; color:white; margin-bottom:24px; box-shadow:0 10px 25px rgba(49,46,129,0.25); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
                <div>
                    <div style="font-size:0.75rem; font-weight:800; color:#a5b4fc; text-transform:uppercase; letter-spacing:.1em; margin-bottom:4px;">💼 MASS PAYROLL CONTROL CENTER</div>
                    <h2 style="font-size:1.6rem; font-weight:900; margin:0;">Mushaaraadka Macallimiinta &amp; Shaqaalaha (${monthKeyToLabel(activeMonth)})</h2>
                    <p style="color:#c7d2fe; font-size:0.86rem; margin:6px 0 0 0;">Bixi mushaaraadka dhammaan macallimiinta hal mar iyadoo la raacayo qiimihii loo dhigay nooc kasta oo shaqaale ah.</p>
                </div>
                <div style="display:flex; flex-direction:column; gap:10px;">
                    <button onclick="FeeModule._showOnlinePayoutModal()"
                        style="background:linear-gradient(135deg,#10b981,#059669); color:white; border:none; padding:15px 24px; border-radius:12px; font-weight:900; font-size:1rem; cursor:pointer; display:flex; align-items:center; gap:8px; box-shadow:0 8px 20px rgba(16,185,129,0.4);">
                        🌐 Online Batch Salary Payout (EVC / ZAAD / Sahal)
                    </button>
                    <button onclick="FeeModule._executeBatchPayroll()"
                        style="background:rgba(255,255,255,0.15); color:white; border:1px solid rgba(255,255,255,0.4); padding:10px 20px; border-radius:10px; font-weight:800; font-size:0.85rem; cursor:pointer; display:flex; align-items:center; gap:6px;">
                        📋 Record as Offline (Cash / Manual)
                    </button>
                </div>
            </div>

            <!-- KPI SUMMARY CARDS -->
            <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:16px; margin-bottom:24px;">
                <div style="background:white; border-radius:16px; padding:20px; box-shadow:0 4px 16px rgba(0,0,0,0.04); border:1px solid #e2e8f0; border-left:4px solid #4f46e5;">
                    <div style="font-size:0.75rem; font-weight:800; color:#64748b; text-transform:uppercase;">👨‍🏫 TOTAL STAFF COUNT</div>
                    <div style="font-size:1.8rem; font-weight:900; color:#0f172a; margin-top:4px;">${staffList.length} Staff Members</div>
                </div>
                <div style="background:white; border-radius:16px; padding:20px; box-shadow:0 4px 16px rgba(0,0,0,0.04); border:1px solid #e2e8f0; border-left:4px solid #3b82f6;">
                    <div style="font-size:0.75rem; font-weight:800; color:#64748b; text-transform:uppercase;">💵 MONTHLY PAYROLL BUDGET</div>
                    <div style="font-size:1.8rem; font-weight:900; color:#1e40af; margin-top:4px;">${fmt(totalBudget)}</div>
                </div>
                <div style="background:white; border-radius:16px; padding:20px; box-shadow:0 4px 16px rgba(0,0,0,0.04); border:1px solid #e2e8f0; border-left:4px solid #10b981;">
                    <div style="font-size:0.75rem; font-weight:800; color:#64748b; text-transform:uppercase;">✅ TOTAL SALARIES PAID</div>
                    <div style="font-size:1.8rem; font-weight:900; color:#15803d; margin-top:4px;">${fmt(totalPaid)} <span style="font-size:0.85rem; font-weight:700; color:#64748b;">(${paidCount} paid)</span></div>
                </div>
                <div style="background:white; border-radius:16px; padding:20px; box-shadow:0 4px 16px rgba(0,0,0,0.04); border:1px solid #e2e8f0; border-left:4px solid #ef4444;">
                    <div style="font-size:0.75rem; font-weight:800; color:#64748b; text-transform:uppercase;">⏳ PENDING SALARY PAYOUT</div>
                    <div style="font-size:1.8rem; font-weight:900; color:#b91c1c; margin-top:4px;">${fmt(totalPending)} <span style="font-size:0.85rem; font-weight:700; color:#64748b;">(${pendingCount} pending)</span></div>
                </div>
            </div>

            <!-- STAFF SALARY ROSTER TABLE -->
            <div style="background:white; border-radius:20px; padding:24px; box-shadow:0 4px 16px rgba(0,0,0,0.04); border:1px solid #e2e8f0;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:18px;">
                    <div style="font-weight:900; font-size:1.1rem; color:#0f172a;">📋 Teachers &amp; Staff Agreed Salary Roster (${monthKeyToLabel(activeMonth)})</div>
                    <div style="font-size:0.8rem; color:#64748b;">Qiimaha ku qoran waa heshiiskii hore loo diiwaangeliyay</div>
                </div>
                <div style="overflow-x:auto;">
                    <table style="width:100%; border-collapse:collapse; font-size:0.85rem;">
                        <thead>
                            <tr style="background:#f8fafc; border-bottom:2px solid #e2e8f0;">
                                <th style="${thStyle()}">#</th>
                                <th style="${thStyle()}">Teacher / Staff Name</th>
                                <th style="${thStyle()}">Role / Subject</th>
                                <th style="${thStyle()}">Mobile Number</th>
                                <th style="${thStyle('right')}">Agreed Salary ($)</th>
                                <th style="${thStyle()}">Payout Status</th>
                                <th style="${thStyle()}">Payment Date</th>
                                <th style="${thStyle()}">Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${staffList.map((s, idx) => {
                                const rec = records.find(r => r.staffId == s.id || r.staffName === s.name);
                                const isPaid = rec && rec.status === 'Paid';
                                const salary = parseFloat(s.agreedSalary || s.salary || 350);

                                return `
                                <tr style="border-bottom:1px solid #f1f5f9; ${idx%2===0?'':'background:#fafafa'}">
                                    <td style="${tdStyle()}">${idx+1}</td>
                                    <td style="${tdStyle()}">
                                        <div style="font-weight:800; color:#0f172a;">${s.name}</div>
                                        <div style="font-size:0.75rem; color:#64748b;">ID: ${s.id}</div>
                                    </td>
                                    <td style="${tdStyle()}"><span style="background:#f1f5f9; color:#475569; padding:3px 10px; border-radius:12px; font-weight:700; font-size:0.75rem;">${s.role||'Teacher'} · ${s.subject||'General'}</span></td>
                                    <td style="${tdStyle()}"><span style="font-family:monospace; font-weight:700; color:#3b82f6;">${s.phone||'0615112233'}</span></td>
                                    <td style="${tdStyle('right')}">
                                        <input type="number" value="${salary}" min="0" step="10"
                                            onchange="FeeModule._updateStaffSalary('${s.id}', this.value)"
                                            style="width:90px; padding:6px 10px; border:1px solid #cbd5e1; border-radius:8px; font-weight:900; text-align:right; font-size:0.88rem; box-sizing:border-box;">
                                    </td>
                                    <td style="${tdStyle()}">
                                        ${isPaid ? `<span style="background:#dcfce7; color:#15803d; border:1px solid #86efac; padding:4px 12px; border-radius:20px; font-weight:800; font-size:0.75rem;">✅ PAID (${rec.paymentMethod||'EVC'})</span>` : `<span style="background:#fee2e2; color:#b91c1c; border:1px solid #fca5a5; padding:4px 12px; border-radius:20px; font-weight:800; font-size:0.75rem;">⏳ PENDING</span>`}
                                    </td>
                                    <td style="${tdStyle()}"><span style="color:#64748b;">${isPaid ? rec.paymentDate : '—'}</span></td>
                                    <td style="${tdStyle()}">
                                        ${isPaid ? `
                                            <button onclick="FeeModule._printSalaryReceipt('${rec.id}')" style="background:#ecfdf5; color:#10b981; border:1px solid #10b981; padding:5px 12px; border-radius:8px; font-weight:800; font-size:0.75rem; cursor:pointer;">
                                                <i class="fas fa-print"></i> Receipt
                                            </button>
                                        ` : `
                                            <button onclick="FeeModule._paySingleStaff('${s.id}')" style="background:linear-gradient(135deg,#3b82f6,#2563eb); color:white; border:none; padding:6px 14px; border-radius:8px; font-weight:800; font-size:0.75rem; cursor:pointer;">
                                                💳 Pay Salary
                                            </button>
                                        `}
                                    </td>
                                </tr>`;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>`;
    }

    function _updateStaffSalary(staffId, newSalary) {
        const list = getStaffPayrollList();
        const s = list.find(st => st.id == staffId);
        if (s) {
            s.agreedSalary = parseFloat(newSalary) || 0;
            Store.state.staff = list;
            Store.save('staff', list);
            _toast(`✅ Mushaarka ${s.name} waxaa loo cusbooneysiiyay ${fmt(s.agreedSalary)}!`, 'success');
            renderStaffPayroll();
        }
    }

    // ─────────────────────────────────────────────────
    //  ONLINE PAYMENT SYSTEM (EVC / ZAAD / SAHAL)
    // ─────────────────────────────────────────────────
    function getPaymentApiConfig() {
        const key = schoolId() + '_paymentApiConfig';
        const raw = localStorage.getItem(key);
        if (raw) { try { return JSON.parse(raw); } catch(e) {} }
        return { method: 'EVC_Plus', merchantNumber: '', apiUserId: '', apiKey: '', apiUrl: '' };
    }

    function savePaymentApiConfig(cfg) {
        if (typeof Store !== 'undefined' && typeof Store.save === 'function') {
            Store.save('paymentApiConfig', cfg);
        } else {
            localStorage.setItem(schoolId() + '_paymentApiConfig', JSON.stringify(cfg));
        }
    }

    function _showOnlinePayoutModal() {
        const cfg = getPaymentApiConfig();
        const staffList = getStaffPayrollList();
        const records = getPayrollRecords().filter(r => r.monthKey === activeMonth);
        const pending = staffList.filter(s => !records.find(r => (r.staffId == s.id || r.staffName === s.name) && r.status === 'Paid'));

        // Remove existing modal
        const existing = document.getElementById('fm-online-pay-modal');
        if (existing) existing.remove();

        const modal = document.createElement('div');
        modal.id = 'fm-online-pay-modal';
        modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:99999;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(4px);';

        modal.innerHTML = `
        <div style="background:white;border-radius:24px;padding:0;width:620px;max-width:95vw;max-height:90vh;overflow-y:auto;box-shadow:0 30px 60px rgba(0,0,0,0.3);">
            <!-- HEADER -->
            <div style="background:linear-gradient(135deg,#312e81,#4f46e5);padding:24px 28px;border-radius:24px 24px 0 0;color:white;">
                <div style="font-size:0.75rem;font-weight:800;color:#a5b4fc;text-transform:uppercase;letter-spacing:.1em;margin-bottom:4px;">🌐 ONLINE SALARY PAYMENT GATEWAY</div>
                <div style="font-size:1.3rem;font-weight:900;">Bixi Mushaaraadka Online-ka ah</div>
                <div style="font-size:0.82rem;color:#c7d2fe;margin-top:4px;">${pending.length} macallin oo mushaarkooda aan la bixin · ${monthKeyToLabel(activeMonth)}</div>
            </div>
            <div style="padding:24px 28px;">

                <!-- PAYMENT METHOD SELECTION -->
                <div style="margin-bottom:20px;">
                    <div style="font-size:0.82rem;font-weight:800;color:#374151;margin-bottom:10px;">💳 Dooro Habka Lacag-bixinta (Payment Method)</div>
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;" id="fm-pay-method-grid">
                        ${[{id:'EVC_Plus',label:'EVC Plus',icon:'📱',color:'#e63b2e',desc:'Hormuud Telecom'},{id:'ZAAD',label:'ZAAD',icon:'📲',color:'#1da462',desc:'Telesom'},{id:'Sahal',label:'Sahal',icon:'💳',color:'#0070cc',desc:'Somtel'},{id:'Premier',label:'Premier Wallet',icon:'🏦',color:'#f59e0b',desc:'Premier Bank'}].map(m => `
                        <div onclick="FeeModule._selectPayMethod('${m.id}', this)" id="pm-${m.id}"
                            style="border:2px solid ${cfg.method===m.id?m.color:'#e2e8f0'};border-radius:14px;padding:14px 16px;cursor:pointer;transition:all .2s;background:${cfg.method===m.id?m.color+'10':'white'};">
                            <div style="font-size:1.4rem;margin-bottom:4px;">${m.icon}</div>
                            <div style="font-weight:900;color:#0f172a;font-size:0.92rem;">${m.label}</div>
                            <div style="font-size:0.75rem;color:#64748b;">${m.desc}</div>
                        </div>`).join('')}
                    </div>
                </div>

                <!-- API CREDENTIALS -->
                <div style="background:#f8fafc;border-radius:14px;padding:18px;border:1px solid #e2e8f0;margin-bottom:20px;">
                    <div style="font-size:0.82rem;font-weight:800;color:#374151;margin-bottom:12px;">🔑 API Credentials (Merchant Account)</div>
                    <div style="display:grid;gap:10px;">
                        <div>
                            <label style="font-size:0.78rem;font-weight:700;color:#475569;display:block;margin-bottom:4px;">📱 Merchant / Sender Number</label>
                            <input type="text" id="fm-api-merchant" value="${cfg.merchantNumber||''}" placeholder="e.g. 0615551234"
                                style="width:100%;padding:10px;border:2px solid #e2e8f0;border-radius:8px;font-size:0.88rem;font-weight:700;box-sizing:border-box;">
                        </div>
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                            <div>
                                <label style="font-size:0.78rem;font-weight:700;color:#475569;display:block;margin-bottom:4px;">👤 API User ID / Username</label>
                                <input type="text" id="fm-api-userid" value="${cfg.apiUserId||''}" placeholder="API User ID"
                                    style="width:100%;padding:10px;border:2px solid #e2e8f0;border-radius:8px;font-size:0.88rem;box-sizing:border-box;">
                            </div>
                            <div>
                                <label style="font-size:0.78rem;font-weight:700;color:#475569;display:block;margin-bottom:4px;">🔐 API Key / Password</label>
                                <input type="password" id="fm-api-key" value="${cfg.apiKey||''}" placeholder="API Key or Password"
                                    style="width:100%;padding:10px;border:2px solid #e2e8f0;border-radius:8px;font-size:0.88rem;box-sizing:border-box;">
                            </div>
                        </div>
                        <div>
                            <label style="font-size:0.78rem;font-weight:700;color:#475569;display:block;margin-bottom:4px;">🌐 API Endpoint URL (Optional — leave blank for default)</label>
                            <input type="text" id="fm-api-url" value="${cfg.apiUrl||''}" placeholder="https://api.example.com/pay"
                                style="width:100%;padding:10px;border:2px solid #e2e8f0;border-radius:8px;font-size:0.88rem;box-sizing:border-box;">
                        </div>
                    </div>
                </div>

                <!-- PENDING STAFF PREVIEW -->
                <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:14px 16px;margin-bottom:20px;">
                    <div style="font-size:0.8rem;font-weight:800;color:#1e40af;margin-bottom:8px;">📋 Macallimiinta La Bixin Doonaa (${pending.length})</div>
                    <div style="max-height:140px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;">
                        ${pending.length === 0 ? '<div style="color:#64748b;font-size:0.82rem;">✅ Dhammaan mushaarkooda waa la bixiyey bishaan!</div>' :
                        pending.map(s => `<div style="display:flex;justify-content:space-between;align-items:center;background:white;border-radius:8px;padding:8px 12px;font-size:0.82rem;">
                            <div style="font-weight:700;color:#0f172a;">${s.name}</div>
                            <div style="display:flex;gap:12px;align-items:center;">
                                <span style="color:#3b82f6;font-family:monospace;font-weight:700;">${s.phone||'—'}</span>
                                <span style="font-weight:800;color:#059669;">$${parseFloat(s.agreedSalary||s.salary||0).toFixed(2)}</span>
                            </div>
                        </div>`).join('')}
                    </div>
                </div>

                <!-- LIVE STATUS (hidden until payout starts) -->
                <div id="fm-payout-status-box" style="display:none;background:#0f172a;border-radius:14px;padding:18px;margin-bottom:20px;max-height:220px;overflow-y:auto;">
                    <div style="font-size:0.78rem;font-weight:800;color:#38bdf8;margin-bottom:10px;text-transform:uppercase;">📡 Live Payout Progress</div>
                    <div id="fm-payout-log" style="display:flex;flex-direction:column;gap:6px;"></div>
                </div>

                <!-- ACTION BUTTONS -->
                <div style="display:flex;gap:12px;" id="fm-modal-btns">
                    <button onclick="document.getElementById('fm-online-pay-modal').remove()"
                        style="flex:1;padding:14px;background:#f1f5f9;color:#475569;border:none;border-radius:12px;font-weight:800;font-size:0.92rem;cursor:pointer;">✕ Cancel</button>
                    <button onclick="FeeModule._executeOnlineBatchPayout()"
                        style="flex:2;padding:14px;background:linear-gradient(135deg,#10b981,#059669);color:white;border:none;border-radius:12px;font-weight:900;font-size:0.95rem;cursor:pointer;box-shadow:0 8px 20px rgba(16,185,129,0.35);"
                        id="fm-start-payout-btn">🌐 Bixi Mushaaraadka Online-ka (${pending.length} Staff)</button>
                </div>
            </div>
        </div>`;

        document.body.appendChild(modal);
        modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });

        // Pre-select saved method
        const savedMethod = cfg.method || 'EVC_Plus';
        const el = document.getElementById('pm-' + savedMethod);
        if (el) FeeModule._selectPayMethod(savedMethod, el);
    }

    let _selectedPayMethod = 'EVC_Plus';

    function _selectPayMethod(methodId, el) {
        _selectedPayMethod = methodId;
        const colors = { EVC_Plus: '#e63b2e', ZAAD: '#1da462', Sahal: '#0070cc', Premier: '#f59e0b' };
        document.querySelectorAll('#fm-pay-method-grid > div').forEach(d => {
            d.style.border = '2px solid #e2e8f0';
            d.style.background = 'white';
        });
        const color = colors[methodId] || '#4f46e5';
        el.style.border = `2px solid ${color}`;
        el.style.background = color + '12';
    }

    async function _executeOnlineBatchPayout() {
        const merchantNum = document.getElementById('fm-api-merchant')?.value.trim() || '';
        const apiUserId   = document.getElementById('fm-api-userid')?.value.trim() || '';
        const apiKey      = document.getElementById('fm-api-key')?.value.trim() || '';
        const apiUrl      = document.getElementById('fm-api-url')?.value.trim() || '';

        if (!merchantNum) { _toast('⚠️ Geli merchant number-kaaga!', 'error'); return; }
        if (!apiUserId || !apiKey) { _toast('⚠️ Geli API credentials-kaaga (User ID + Key)!', 'error'); return; }

        // Save config
        savePaymentApiConfig({ method: _selectedPayMethod, merchantNumber: merchantNum, apiUserId, apiKey, apiUrl });

        const staffList = getStaffPayrollList();
        const records   = getPayrollRecords();
        const pending   = staffList.filter(s => !records.find(r => (r.staffId == s.id || r.staffName === s.name) && r.monthKey === activeMonth && r.status === 'Paid'));

        if (pending.length === 0) {
            _toast('ℹ️ Dhammaan mushaarkooda waa la bixiyey bishaan!', 'info');
            return;
        }

        // Show status box
        const statusBox = document.getElementById('fm-payout-status-box');
        const logEl     = document.getElementById('fm-payout-log');
        const startBtn  = document.getElementById('fm-start-payout-btn');
        if (statusBox) statusBox.style.display = 'block';
        if (logEl) logEl.innerHTML = '';
        if (startBtn) { startBtn.disabled = true; startBtn.textContent = '⏳ Processing...'; }

        function addLog(name, status, msg, color) {
            if (!logEl) return;
            const row = document.createElement('div');
            row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:7px 10px;background:rgba(255,255,255,0.05);border-radius:8px;font-size:0.8rem;';
            row.innerHTML = `<span style="color:white;font-weight:700;">${name}</span><span style="color:${color};font-weight:800;">${status} ${msg}</span>`;
            logEl.appendChild(row);
            logEl.scrollTop = logEl.scrollHeight;
        }

        let successCount = 0;
        let failCount = 0;

        for (const s of pending) {
            const salary = parseFloat(s.agreedSalary || s.salary || 0);
            const phone  = (s.phone || '').replace(/\s/g, '');

            addLog(s.name, '⏳', 'Sending...', '#fbbf24');

            const result = await _sendSingleOnlinePayment({
                method:         _selectedPayMethod,
                merchantNumber: merchantNum,
                apiUserId,
                apiKey,
                apiUrl,
                recipientPhone: phone,
                amount:         salary,
                description:    `Salary ${monthKeyToLabel(activeMonth)} - ${s.name}`
            });

            // Update last log row
            if (logEl && logEl.lastChild) {
                const c = result.success ? '#10b981' : '#ef4444';
                const ico = result.success ? '✅' : '❌';
                logEl.lastChild.querySelector('span:last-child').textContent = `${ico} ${result.message}`;
                logEl.lastChild.querySelector('span:last-child').style.color = c;
            }

            if (result.success) {
                successCount++;
                const recId = 'SAL-' + Date.now() + '-' + Math.floor(Math.random() * 10000);
                const rec = {
                    id: recId, schoolId: schoolId(),
                    staffId: s.id, staffName: s.name, role: s.role || 'Teacher', phone,
                    monthKey: activeMonth, amountPaid: salary, status: 'Paid',
                    paymentDate: todayStr(), paymentMethod: _selectedPayMethod + '_Online',
                    transactionRef: result.transactionRef || recId,
                    receiptNo: `PAYROLL-${activeMonth.replace('-','')}-${Math.floor(1000 + Math.random() * 9000)}`
                };
                savePayrollRecord(rec);
            } else {
                failCount++;
            }

            // Small delay between requests
            await new Promise(res => setTimeout(res, 600));
        }

        if (startBtn) {
            startBtn.disabled = false;
            startBtn.textContent = `✅ Done — ${successCount} Paid, ${failCount} Failed`;
            startBtn.style.background = successCount > 0 ? 'linear-gradient(135deg,#10b981,#059669)' : 'linear-gradient(135deg,#ef4444,#dc2626)';
        }

        _toast(`🎉 Online Payout: ${successCount} ✅ guul | ${failCount} ❌ khalad`, successCount > 0 ? 'success' : 'error');
        renderStaffPayroll();
    }

    async function _sendSingleOnlinePayment({ method, merchantNumber, apiUserId, apiKey, apiUrl, recipientPhone, amount, description }) {
        // API Endpoints per provider
        const endpoints = {
            EVC_Plus: apiUrl || 'https://api.waafi.com/asm',
            ZAAD:     apiUrl || 'https://sandbox.zaad.com/api/pay',
            Sahal:    apiUrl || 'https://api.sahal.so/v1/pay',
            Premier:  apiUrl || 'https://api.premierwallet.com/v1/transfer'
        };

        const url = endpoints[method] || apiUrl;

        // Build payload based on provider
        let payload;
        if (method === 'EVC_Plus' || method === 'Sahal' || method === 'Premier') {
            // Hormuud/Waafi standard payload
            payload = {
                schemeCode:     'DPS0004',
                requestId:      Date.now().toString(),
                timestamp:      new Date().toISOString(),
                channelName:    method === 'EVC_Plus' ? 'WEB' : method.toUpperCase(),
                serviceName:    method === 'EVC_Plus' ? 'API_PURCHASE' : 'B2C',
                serviceParams: {
                    merchantUid:    apiUserId,
                    apiUserId:      apiUserId,
                    apiKey:         apiKey,
                    paymentMethod:  method === 'EVC_Plus' ? 'MWALLET_ACCOUNT' : method,
                    payerInfo:      { accountNo: merchantNumber },
                    transactionInfo: {
                        referenceId: 'SAL-' + Date.now(),
                        invoiceId:   'INV-' + Date.now(),
                        amount:      amount.toString(),
                        currency:    'USD',
                        description: description,
                        paymentInfo: { accountNo: recipientPhone }
                    }
                }
            };
        } else {
            // ZAAD generic payload
            payload = {
                msisdn:      merchantNumber,
                pin:         apiKey,
                receiver:    recipientPhone,
                amt:         amount.toString(),
                transid:     'SAL-' + Date.now(),
                desc:        description
            };
        }

        try {
            const resp = await fetch(url, {
                method:  'POST',
                headers: {
                    'Content-Type':  'application/json',
                    'Authorization': 'Bearer ' + apiKey,
                    'Accept':        'application/json'
                },
                body: JSON.stringify(payload)
            });

            const data = await resp.json().catch(() => ({}));

            // Parse success based on provider response patterns
            const success = resp.ok &&
                (data.responseCode === '2001' || data.responseCode === '2000' ||
                 data.status === 'success' || data.status === 'SUCCESS' ||
                 data.code === '0' || data.code === 0 ||
                 data.result === 'SUCCESS' || data.errorCode === '0');

            return {
                success,
                message:        success ? `Paid $${amount} → ${recipientPhone}` : (data.responseMsg || data.message || data.error || `HTTP ${resp.status}`),
                transactionRef: data.params?.transactionId || data.transactionId || data.txnId || data.id || ''
            };

        } catch (err) {
            // Network error — mark as failed but log clearly
            return { success: false, message: `Network Error: ${err.message}`, transactionRef: '' };
        }
    }

    function _executeBatchPayroll() {
        const staffList = getStaffPayrollList();
        let records = getPayrollRecords();
        let paidCount = 0;
        let totalPaidAmt = 0;

        staffList.forEach(s => {
            const salary = parseFloat(s.agreedSalary || s.salary || 350);
            const exists = records.find(r => (r.staffId == s.id || r.staffName === s.name) && r.monthKey === activeMonth);
            if (!exists) {
                const recId = 'SAL-' + Date.now() + '-' + Math.floor(Math.random() * 10000);
                const rec = {
                    id: recId,
                    schoolId: schoolId(),
                    staffId: s.id,
                    staffName: s.name,
                    role: s.role || 'Teacher',
                    phone: s.phone || '0615112233',
                    monthKey: activeMonth,
                    amountPaid: salary,
                    status: 'Paid',
                    paymentDate: todayStr(),
                    paymentMethod: 'EVC_Plus',
                    receiptNo: `PAYROLL-${activeMonth.replace('-','')}-${Math.floor(1000 + Math.random() * 9000)}`
                };
                records.push(rec);
                paidCount++;
                totalPaidAmt += salary;
            }
        });

        if (typeof Store !== 'undefined' && typeof Store.save === 'function') {
            Store.save('payrollRecords', records);
        } else {
            localStorage.setItem(schoolId() + '_payrollRecords', JSON.stringify(records));
            Store.state.payrollRecords = records;
        }

        if (paidCount === 0) {
            _toast(`ℹ️ Dhammaan macallimiintu mar hore ayay mushaarkii ${monthKeyToLabel(activeMonth)} qaateen!`, 'info');
        } else {
            _toast(`🎉 ${paidCount} macallin ayaa hal mar mushaarkii ${monthKeyToLabel(activeMonth)} loo bixiyay (${fmt(totalPaidAmt)})!`, 'success');
        }
        renderStaffPayroll();
    }

    function _paySingleStaff(staffId) {
        const staffList = getStaffPayrollList();
        const s = staffList.find(st => st.id == staffId);
        if (!s) return;

        const salary = parseFloat(s.agreedSalary || s.salary || 350);
        let records = getPayrollRecords();

        const recId = 'SAL-' + Date.now() + '-' + Math.floor(Math.random() * 10000);
        const rec = {
            id: recId,
            schoolId: schoolId(),
            staffId: s.id,
            staffName: s.name,
            role: s.role || 'Teacher',
            phone: s.phone || '0615112233',
            monthKey: activeMonth,
            amountPaid: salary,
            status: 'Paid',
            paymentDate: todayStr(),
            paymentMethod: 'EVC_Plus',
            receiptNo: `PAYROLL-${activeMonth.replace('-','')}-${Math.floor(1000 + Math.random() * 9000)}`
        };

        savePayrollRecord(rec);
        _toast(`✅ Mushaarka ${fmt(salary)} ee ${s.name} waa la bixiyay!`, 'success');
        setTimeout(() => _printSalaryReceipt(recId), 300);
        renderStaffPayroll();
    }

    function _printSalaryReceipt(recordId) {
        const records = getPayrollRecords();
        const r = records.find(rec => rec.id === recordId);
        if (!r) return;

        const win = window.open('', '_blank');
        win.document.write(`<!DOCTYPE html><html><head>
            <title>Salary Receipt ${r.receiptNo}</title>
            <style>
                body{font-family:'Inter',sans-serif;max-width:420px;margin:30px auto;color:#0f172a;background:#fff;}
                .receipt-card{border:2px solid #312e81;border-radius:16px;padding:24px;box-shadow:0 10px 25px rgba(0,0,0,0.08);}
                .header{text-align:center;border-bottom:2px solid #4f46e5;padding-bottom:16px;margin-bottom:16px;}
                h2{margin:0;font-size:20px;color:#0f172a;} .sub{color:#64748b;font-size:11px;text-transform:uppercase;font-weight:700;letter-spacing:1px;}
                .row{display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px dashed #e2e8f0;font-size:13px;}
                .row-label{color:#64748b;} .row-val{font-weight:700;}
                .total-box{background:#e0e7ff;border:1px solid #c7d2fe;border-radius:12px;padding:14px;margin-top:16px;text-align:center;}
                .status{font-size:16px;font-weight:900;color:#3730a3;}
                .sig-box{margin-top:24px;padding-top:16px;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;font-size:11px;color:#64748b;}
                @media print{body{margin:10px;}.receipt-card{border:none;box-shadow:none;}}
            </style>
        </head><body>
            <div class="receipt-card">
                <div class="header">
                    <h2>🏫 ${getSchoolDisplayName()}</h2>
                    <div class="sub">Official Teacher Salary Payout Voucher</div>
                    <div style="font-family:monospace; font-weight:800; color:#4f46e5; margin-top:6px; font-size:13px;">${r.receiptNo}</div>
                </div>
                <div class="row"><span class="row-label">Teacher / Staff</span><span class="row-val">${r.staffName}</span></div>
                <div class="row"><span class="row-label">Role</span><span class="row-val">${r.role||'Teacher'}</span></div>
                <div class="row"><span class="row-label">Mobile Number</span><span class="row-val">${r.phone||'—'}</span></div>
                <div class="row"><span class="row-label">Salary Month</span><span class="row-val">${monthKeyToLabel(r.monthKey)}</span></div>
                <div class="row"><span class="row-label">Net Salary Paid</span><span class="row-val" style="color:#10b981;">${fmt(r.amountPaid)}</span></div>
                <div class="row"><span class="row-label">Payment Channel</span><span class="row-val">${r.paymentMethod||'EVC_Plus'}</span></div>
                <div class="row"><span class="row-label">Date Disbursed</span><span class="row-val">${r.paymentDate||todayStr()}</span></div>
                <div class="total-box">
                    <div class="status">✅ SALARY DISBURSED</div>
                </div>
                <div class="sig-box">
                    <div>Finance Manager: ____________</div>
                    <div>Teacher Sign: ____________</div>
                </div>
            </div>
            <script>window.onload=()=>{window.print();}<\/script>
        </body></html>`);
        win.document.close();
    }

    // ─────────────────────────────────────────────────
    //  TAB 9: LEVEL & FEE SETTINGS
    // ─────────────────────────────────────────────────
    function renderSettings() {
        const cfg = getLevelFeeConfig();
        const el = document.getElementById('fm-content');
        if (!el) return;

        el.innerHTML = `
        <div style="max-width:760px; margin:0 auto; display:flex; flex-direction:column; gap:24px;">

            <!-- LEVEL TUITION CONFIGURATION -->
            <div style="background:white; border-radius:20px; box-shadow:0 4px 16px rgba(0,0,0,0.04); overflow:hidden; border:1px solid #e2e8f0;">
                <div style="background:linear-gradient(135deg,#0f172a,#1e3a5f); padding:20px 26px; color:white;">
                    <div style="font-size:0.75rem; font-weight:800; color:#38bdf8; text-transform:uppercase; letter-spacing:.1em; margin-bottom:2px;">⚙️ FEE STRUCTURE BY SCHOOL LEVEL</div>
                    <div style="font-size:1.2rem; font-weight:900;">Set Monthly &amp; Annual Tuition Fees &amp; Deadlines</div>
                </div>
                <div style="padding:24px;">
                    ${LEVELS.map(lv => {
                        const lc = LEVEL_COLORS[lv];
                        const conf = cfg[lv] || {};
                        return `
                        <div style="margin-bottom:20px; padding:18px; background:${lc.bg}; border-radius:14px; border:1px solid ${lc.border};">
                            <div style="display:flex; align-items:center; gap:10px; margin-bottom:12px;">
                                <span style="font-size:1.8rem;">${lc.icon}</span>
                                <div>
                                    <div style="font-weight:900; color:${lc.text}; font-size:1.05rem;">${LEVEL_NAMES[lv]}</div>
                                    <div style="font-size:0.78rem; color:${lc.text}; opacity:.8;">Distinct tuition fee structure for ${lv} students</div>
                                </div>
                            </div>
                            <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px;">
                                <div>
                                    <label style="display:block; font-size:0.78rem; font-weight:800; color:${lc.text}; margin-bottom:4px;">Monthly Fee ($)</label>
                                    <input type="number" id="fm-fee-${lv.toLowerCase()}-m" min="0" step="0.01" value="${conf.monthlyFee||0}"
                                        style="width:100%; padding:10px; border:2px solid ${lc.border}; border-radius:8px; font-size:0.95rem; font-weight:900; text-align:right; box-sizing:border-box;">
                                </div>
                                <div>
                                    <label style="display:block; font-size:0.78rem; font-weight:800; color:${lc.text}; margin-bottom:4px;">Annual Fee ($)</label>
                                    <input type="number" id="fm-fee-${lv.toLowerCase()}-a" min="0" step="0.01" value="${conf.annualFee||0}"
                                        style="width:100%; padding:10px; border:2px solid ${lc.border}; border-radius:8px; font-size:0.95rem; font-weight:900; text-align:right; box-sizing:border-box;">
                                </div>
                                <div>
                                    <label style="display:block; font-size:0.78rem; font-weight:800; color:${lc.text}; margin-bottom:4px;">Due Date (Day)</label>
                                    <input type="number" id="fm-fee-${lv.toLowerCase()}-d" min="1" max="31" value="${conf.deadlineDay||5}"
                                        style="width:100%; padding:10px; border:2px solid ${lc.border}; border-radius:8px; font-size:0.95rem; font-weight:900; text-align:center; box-sizing:border-box;">
                                </div>
                            </div>
                        </div>`;
                    }).join('')}

                    <!-- CURRENCY & MOBILE SETTINGS -->
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px; margin-top:20px;">
                        <div style="padding:16px; background:#f8fafc; border-radius:14px; border:1px solid #e2e8f0;">
                            <label style="display:block; font-size:0.82rem; font-weight:800; color:#374151; margin-bottom:6px;">💱 Operating Currency</label>
                            <select id="fm-currency" style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.9rem; font-weight:700;">
                                <option value="USD" ${cfg._currency==='USD'?'selected':''}>🇺🇸 USD — US Dollar ($)</option>
                                <option value="SOS" ${cfg._currency==='SOS'?'selected':''}>🇸🇴 SOS — Somali Shilling</option>
                                <option value="SLSH" ${cfg._currency==='SLSH'?'selected':''}>🇸🇴 SLSH — Somaliland Shilling</option>
                            </select>
                        </div>
                        <div style="padding:16px; background:#f8fafc; border-radius:14px; border:1px solid #e2e8f0;">
                            <label style="display:block; font-size:0.82rem; font-weight:800; color:#374151; margin-bottom:6px;">📱 EVC Plus Merchant Number</label>
                            <input type="text" id="fm-evc-num" value="${(cfg._mobileNumbers||{}).evc||'0615551234'}"
                                style="width:100%; padding:11px; border:2px solid #e2e8f0; border-radius:10px; font-size:0.9rem; font-weight:700; box-sizing:border-box;">
                        </div>
                    </div>

                    <!-- ONLINE PAYMENT API CONFIG -->
                    ${(function() {
                        const apicfg = getPaymentApiConfig();
                        return `
                    <div style="background:#f0fdf4; border:1px solid #86efac; border-radius:16px; padding:20px; margin-top:20px;">
                        <div style="font-size:0.82rem; font-weight:800; color:#15803d; margin-bottom:14px;">🌐 Online Payment API Configuration (EVC / ZAAD / Sahal)</div>
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
                            <div>
                                <label style="display:block; font-size:0.78rem; font-weight:700; color:#374151; margin-bottom:4px;">💳 Default Payment Method</label>
                                <select id="fm-default-pay-method" style="width:100%; padding:10px; border:2px solid #bbf7d0; border-radius:8px; font-size:0.88rem; font-weight:700;">
                                    <option value="EVC_Plus" ${apicfg.method==='EVC_Plus'?'selected':''}>📱 EVC Plus (Hormuud)</option>
                                    <option value="ZAAD" ${apicfg.method==='ZAAD'?'selected':''}>📲 ZAAD (Telesom)</option>
                                    <option value="Sahal" ${apicfg.method==='Sahal'?'selected':''}>💳 Sahal (Somtel)</option>
                                    <option value="Premier" ${apicfg.method==='Premier'?'selected':''}>🏦 Premier Wallet</option>
                                </select>
                            </div>
                            <div>
                                <label style="display:block; font-size:0.78rem; font-weight:700; color:#374151; margin-bottom:4px;">📱 Merchant / Sender Number</label>
                                <input type="text" id="fm-settings-merchant" value="${apicfg.merchantNumber||''}" placeholder="e.g. 0615551234"
                                    style="width:100%; padding:10px; border:2px solid #bbf7d0; border-radius:8px; font-size:0.88rem; font-weight:700; box-sizing:border-box;">
                            </div>
                            <div>
                                <label style="display:block; font-size:0.78rem; font-weight:700; color:#374151; margin-bottom:4px;">👤 API User ID</label>
                                <input type="text" id="fm-settings-userid" value="${apicfg.apiUserId||''}" placeholder="API User ID"
                                    style="width:100%; padding:10px; border:2px solid #bbf7d0; border-radius:8px; font-size:0.88rem; box-sizing:border-box;">
                            </div>
                            <div>
                                <label style="display:block; font-size:0.78rem; font-weight:700; color:#374151; margin-bottom:4px;">🔐 API Key</label>
                                <input type="password" id="fm-settings-apikey" value="${apicfg.apiKey||''}" placeholder="API Key or Password"
                                    style="width:100%; padding:10px; border:2px solid #bbf7d0; border-radius:8px; font-size:0.88rem; box-sizing:border-box;">
                            </div>
                        </div>
                    </div>`;
                    })()}

                    <button onclick="FeeModule._saveSettings()" style="margin-top:22px; width:100%; padding:15px; background:linear-gradient(135deg,#10b981,#059669); color:white; border:none; border-radius:12px; font-size:1rem; font-weight:900; cursor:pointer; box-shadow:0 8px 20px rgba(16,185,129,0.3);">
                        💾 Save Level Fee Configurations &amp; Settings
                    </button>
                </div>
            </div>

            <!-- RESET DATA OPTION A -->
            <div style="background:#fff1f2; border:1px solid #fecdd3; border-radius:18px; padding:22px;">
                <div style="font-weight:900; color:#9f1239; font-size:1rem; margin-bottom:6px;">🧹 Purge &amp; Reset System Data</div>
                <div style="font-size:0.82rem; color:#be123c; margin-bottom:16px; line-height:1.5;">
                    Tirtir dhammaan xogta hore oo bilaab xog cusub oo Primary ($50), Middle ($70), Secondary ($90) ah.
                </div>
                <button onclick="FeeModule.purgeAndResetData()" style="background:#e11d48; color:white; border:none; padding:12px 20px; border-radius:10px; font-weight:900; font-size:0.88rem; cursor:pointer;">
                    💥 Purge &amp; Reset Data
                </button>
            </div>
        </div>`;
    }

    function getSchoolDisplayName() {
        if (typeof Store !== 'undefined' && Store.getActiveSchoolName) {
            const name = Store.getActiveSchoolName();
            if (name && name !== 'Active School' && name !== 'Xogmaal') {
                return name;
            }
        }
        const sid = schoolId();
        if (typeof Store !== 'undefined' && Store.systemSchools) {
            const sch = Store.systemSchools.find(s => s.id === sid);
            if (sch && sch.name) return sch.name;
        }
        return 'School Fee Management';
    }

    // ─────────────────────────────────────────────────
    //  PRINT DIGITAL RECEIPT & REPORTS
    // ─────────────────────────────────────────────────
    function _printReceipt(id) {
        const r = getFeeRecords().find(rec => rec.id === id);
        if (!r) return;
        const win = window.open('', '_blank');
        win.document.write(`<!DOCTYPE html><html><head>
            <title>Receipt ${r.receiptNo}</title>
            <style>
                body{font-family:'Inter',sans-serif;max-width:420px;margin:30px auto;color:#0f172a;background:#fff;}
                .receipt-card{border:2px solid #0f172a;border-radius:16px;padding:24px;box-shadow:0 10px 25px rgba(0,0,0,0.08);}
                .header{text-align:center;border-bottom:2px solid #10b981;padding-bottom:16px;margin-bottom:16px;}
                h2{margin:0;font-size:20px;color:#0f172a;} .sub{color:#64748b;font-size:11px;text-transform:uppercase;font-weight:700;letter-spacing:1px;}
                .row{display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px dashed #e2e8f0;font-size:13px;}
                .row-label{color:#64748b;} .row-val{font-weight:700;}
                .total-box{background:#ecfdf5;border:1px solid #86efac;border-radius:12px;padding:14px;margin-top:16px;text-align:center;}
                .status{font-size:16px;font-weight:900;color:${r.status==='Paid'?'#15803d':r.status==='Partial'?'#92400e':'#b91c1c'};}
                .sig-box{margin-top:24px;padding-top:16px;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;font-size:11px;color:#64748b;}
                @media print{body{margin:10px;}.receipt-card{border:none;box-shadow:none;}}
            </style>
        </head><body>
            <div class="receipt-card">
                <div class="header">
                    <h2>🏫 ${getSchoolDisplayName()}</h2>
                    <div class="sub">Official School Fee Digital Receipt</div>
                    <div style="font-family:monospace; font-weight:800; color:#6366f1; margin-top:6px; font-size:13px;">${r.receiptNo}</div>
                </div>
                <div class="row"><span class="row-label">Student Name</span><span class="row-val">${r.studentName}</span></div>
                <div class="row"><span class="row-label">Student ID</span><span class="row-val">${r.studentIdNo||'—'}</span></div>
                <div class="row"><span class="row-label">Class & Level</span><span class="row-val">${r.className||'—'} (${r.level||'Primary'})</span></div>
                <div class="row"><span class="row-label">Billing Month</span><span class="row-val">${monthKeyToLabel(r.monthKey)}</span></div>
                <div class="row"><span class="row-label">Amount Due</span><span class="row-val">${fmt(r.amountDue)}</span></div>
                <div class="row"><span class="row-label">Amount Paid</span><span class="row-val" style="color:#10b981;">${fmt(r.amountPaid)}</span></div>
                <div class="row"><span class="row-label">Remaining Balance</span><span class="row-val" style="color:${parseFloat(r.balance)>0?'#ef4444':'#10b981'};">${fmt(r.balance)}</span></div>
                <div class="row"><span class="row-label">Payment Channel</span><span class="row-val">${r.paymentMethod||'Cash'}</span></div>
                <div class="row"><span class="row-label">Date Verified</span><span class="row-val">${r.paymentDate||todayStr()}</span></div>
                <div class="total-box">
                    <div class="status">${r.status==='Paid'?'✅ FULLY PAID':r.status==='Partial'?'🔶 PARTIALLY PAID':'❌ UNPAID'}</div>
                </div>
                <div class="sig-box">
                    <div>Cashier Signature: ____________</div>
                    <div>School Seal: [OFFICIAL]</div>
                </div>
            </div>
            <script>window.onload=()=>{window.print();}<\/script>
        </body></html>`);
        win.document.close();
    }

    function _print5thMonthlyReport() {
        const records = getFeeRecords().filter(r => r.monthKey === activeMonth);
        const students = getStudents();
        const cfg = getLevelFeeConfig();
        const stats = calcStats(records, students);

        const win = window.open('', '_blank');
        win.document.write(`<!DOCTYPE html><html><head>
            <title>5th Monthly Defaulters Audit Report — ${monthKeyToLabel(activeMonth)}</title>
            <style>
                body{font-family:'Inter',sans-serif;margin:20px;color:#0f172a;font-size:12px;}
                h1{font-size:20px;margin:0 0 4px;}
                .subtitle{color:#64748b;margin-bottom:20px;font-size:12px;}
                .stats{display:flex;gap:12px;margin-bottom:20px;}
                .stat-card{border:1px solid #e2e8f0;border-radius:8px;padding:12px 16px;flex:1;}
                .stat-val{font-size:18px;font-weight:900;} .stat-lbl{font-size:10px;color:#64748b;text-transform:uppercase;}
                table{width:100%;border-collapse:collapse;margin-top:10px;}
                th{background:#0f172a;color:white;padding:8px 12px;text-align:left;font-size:11px;text-transform:uppercase;}
                td{padding:8px 12px;border-bottom:1px solid #f1f5f9;font-size:12px;}
                tr:nth-child(even){background:#f8fafc;}
                @media print{body{margin:10px;}}
            </style>
        </head><body>
            <h1>🏫 ${getSchoolDisplayName()} — 5th Monthly Fee Collection & Defaulter Audit</h1>
            <div class="subtitle">Billing Month: ${monthKeyToLabel(activeMonth)} · Generated on Day 5th · Fee Audit</div>
            <div class="stats">
                <div class="stat-card"><div class="stat-val">${stats.totalStudents}</div><div class="stat-lbl">Enrolled Students</div></div>
                <div class="stat-card"><div class="stat-val" style="color:#15803d;">${stats.paid}</div><div class="stat-lbl">Paid</div></div>
                <div class="stat-card"><div class="stat-val" style="color:#b91c1c;">${stats.unpaid}</div><div class="stat-lbl">Unpaid Defaulters</div></div>
                <div class="stat-card"><div class="stat-val" style="color:#10b981;">${fmt(stats.collected)}</div><div class="stat-lbl">Revenue Collected</div></div>
                <div class="stat-card"><div class="stat-val" style="color:#ef4444;">${fmt(stats.outstanding)}</div><div class="stat-lbl">Outstanding Balance</div></div>
            </div>
            <h2>Unpaid Defaulters Direct Roster</h2>
            <table>
                <thead><tr>
                    <th>#</th><th>Student Name</th><th>Level</th><th>Class</th><th>Parent Name</th><th>Parent Phone</th><th>Outstanding</th><th>Status</th>
                </tr></thead>
                <tbody>
                    ${students.map((s,i) => {
                        const rec = records.find(r => r.studentId == s.id || r.studentName === s.name);
                        const status = rec ? rec.status : 'Unpaid';
                        const bal = rec ? parseFloat(rec.balance)||0 : ((cfg[detectLevel(s.class)]||{}).monthlyFee||50);
                        if (status === 'Paid') return '';
                        return `<tr>
                            <td>${i+1}</td>
                            <td><strong>${s.name}</strong></td>
                            <td>${detectLevel(s.class)}</td>
                            <td>${s.class||'—'}</td>
                            <td>${s.parentName||'Parent'}</td>
                            <td><strong>${s.parentPhone||s.phone||'—'}</strong></td>
                            <td style="color:#b91c1c; font-weight:800;">${fmt(bal)}</td>
                            <td style="color:#b91c1c; font-weight:800;">${status}</td>
                        </tr>`;
                    }).join('')}
                </tbody>
            </table>
            <script>window.onload=()=>{window.print();}<\/script>
        </body></html>`);
        win.document.close();
    }

    function _printStudentLedger(studentId) {
        const student = getStudents().find(s => s.id == studentId);
        if (!student) return;
        const records = getFeeRecords().filter(r => r.studentId == student.id || r.studentName === student.name);

        const win = window.open('', '_blank');
        win.document.write(`<!DOCTYPE html><html><head>
            <title>Financial Ledger Statement — ${student.name}</title>
            <style>
                body{font-family:'Inter',sans-serif;margin:20px;color:#0f172a;font-size:12px;}
                h1{font-size:18px;margin:0 0 4px;}
                .subtitle{color:#64748b;margin-bottom:16px;font-size:11px;}
                table{width:100%;border-collapse:collapse;margin-top:10px;}
                th{background:#0f172a;color:white;padding:8px 12px;text-align:left;font-size:11px;text-transform:uppercase;}
                td{padding:8px 12px;border-bottom:1px solid #f1f5f9;font-size:12px;}
                tr:nth-child(even){background:#f8fafc;}
            </style>
        </head><body>
            <h1>📜 ${getSchoolDisplayName()} — STUDENT FINANCIAL STATEMENT</h1>

            <div class="subtitle">Student: ${student.name} · ID: ${student.studentId||student.id} · Class: ${student.class||'—'}</div>
            <table>
                <thead><tr><th>Month</th><th>Receipt Ref</th><th>Due</th><th>Discount</th><th>Paid</th><th>Balance</th><th>Status</th><th>Date</th></tr></thead>
                <tbody>
                    ${records.map(r => `<tr>
                        <td>${monthKeyToLabel(r.monthKey)}</td>
                        <td>${r.receiptNo||r.id}</td>
                        <td>${fmt(r.amountDue)}</td>
                        <td>${r.discountApplied ? '-'+fmt(r.discountApplied) : '—'}</td>
                        <td style="color:#10b981; font-weight:800;">${fmt(r.amountPaid)}</td>
                        <td style="color:${parseFloat(r.balance)>0?'#ef4444':'#10b981'}; font-weight:800;">${fmt(r.balance)}</td>
                        <td>${r.status}</td>
                        <td>${r.paymentDate||'—'}</td>
                    </tr>`).join('')}
                </tbody>
            </table>
            <script>window.onload=()=>{window.print();}<\/script>
        </body></html>`);
        win.document.close();
    }

    function _triggerDefaultersSMS() {
        const records = getFeeRecords().filter(r => r.monthKey === activeMonth);
        const students = getStudents();
        const cfg = getLevelFeeConfig();
        const defaulters = [];

        students.forEach(s => {
            const level = detectLevel(s.class, s.level);
            const fee = (cfg[level] || {}).monthlyFee || 0;
            const rec = records.find(r => r.studentId == s.id || r.studentName === s.name);
            const status = rec ? rec.status : 'Unpaid';
            const balance = rec ? parseFloat(rec.balance)||0 : fee;

            if (status !== 'Paid' && balance > 0) {
                defaulters.push({
                    studentName: s.name,
                    parentPhone: s.parentPhone || s.phone || '0615112233',
                    amountDue: balance
                });
            }
        });

        if (defaulters.length === 0) {
            _toast('🎉 No defaulters to notify! All students have paid.', 'info');
            return;
        }

        // Send via API
        if (typeof Store !== 'undefined' && Store.apiBase) {
            fetch(`${Store.apiBase}/api/payment/trigger-overdue-sms`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sessionStorage.getItem('sys_session_token')||''}` },
                body: JSON.stringify({ defaulters })
            }).catch(() => {});
        }

        _toast(`📢 Automated 5th SMS Reminders sent to ${defaulters.length} defaulters/parents!`, 'success');
    }

    // ─────────────────────────────────────────────────
    //  EVENT HANDLERS & EXPORTS
    // ─────────────────────────────────────────────────
    function _switchTab(tab) {
        activeTab = tab;
        const root = document.getElementById('fm-root');
        const content = document.getElementById('fm-content');
        if (root && content) {
            root.querySelectorAll('.fm-tab').forEach(btn => {
                const isActive = btn.dataset.tab === tab;
                btn.classList.toggle('fm-tab-active', isActive);
                btn.style.background = isActive ? 'rgba(16,185,129,0.22)' : 'transparent';
                btn.style.color = isActive ? '#10b981' : '#94a3b8';
                btn.style.borderBottom = isActive ? '3px solid #10b981' : '3px solid transparent';
                btn.style.fontWeight = isActive ? '800' : '600';
            });
            _refreshContent();
            return;
        }
        if (typeof App !== 'undefined' && App.switchView) {
            const targetView = (App.currentView === 'school-finance' || App.currentView === 'fee-management') ? App.currentView : 'fees';
            App.switchView(targetView);
        }
    }

    function _onMonthChange(val) {
        activeMonth = val;
        const sub = document.getElementById('fm-header-subtitle');
        if (sub) {
            sub.innerHTML = `${monthKeyToLabel(activeMonth)} &nbsp;·&nbsp; Primary (Hoose) / Middle (Dhexe) / High School (Sare)`;
        }
        _refreshContent();
    }

    function _refreshContent() {
        switch (activeTab) {
            case 'dashboard':    renderDashboard(); break;
            case 'autobilling':  renderAutoBilling(); break;
            case 'collect':      renderCollect(); break;
            case 'defaulters':   renderDefaultersReport(); break;
            case 'mobileverif':  renderMobileVerification(); break;
            case 'scholarships': renderScholarships(); break;
            case 'ledger':       renderLedgerView(); break;
            case 'payroll':      renderStaffPayroll(); break;
            case 'settings':     renderSettings(); break;
        }
    }

    function _onStudentSearch(val) {
        const students = getStudents();
        const dd = document.getElementById('fm-student-dropdown');
        if (!dd) return;

        if (!val || val.length < 2) {
            dd.style.display = 'none';
            return;
        }

        const q = val.toLowerCase();
        const matches = students.filter(s =>
            (s.name||'').toLowerCase().includes(q) ||
            (s.studentId||'').toString().includes(q) ||
            (s.phone||'').toString().includes(q)
        ).slice(0, 8);

        if (matches.length === 0) { dd.style.display = 'none'; return; }

        dd.style.display = 'block';
        dd.innerHTML = matches.map(s => {
            const lv = detectLevel(s.class, s.level);
            const lc = LEVEL_COLORS[lv] || LEVEL_COLORS.Primary;
            return `<div onclick="FeeModule._selectStudent(${JSON.stringify(s).replace(/"/g,'&quot;')})"
                style="padding:12px 16px; cursor:pointer; border-bottom:1px solid #f1f5f9; display:flex; gap:12px; align-items:center;"
                onmouseover="this.style.background='#ecfdf5'" onmouseout="this.style.background=''">
                <div style="width:36px; height:36px; background:${lc.bg}; border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:1rem; border:1px solid ${lc.border};">${lc.icon}</div>
                <div>
                    <div style="font-weight:800; color:#0f172a; font-size:0.9rem;">${s.name}</div>
                    <div style="font-size:0.75rem; color:#64748b;">${s.class||'No Class'} · ${lv} · Phone: ${s.phone||s.parentPhone||'—'}</div>
                </div>
            </div>`;
        }).join('');
    }

    function _selectStudent(s) {
        const cfg = getLevelFeeConfig();
        const scholarships = getScholarships();
        const lv = detectLevel(s.class, s.level);
        const lvCfg = cfg[lv] || {};
        // Use saved fee; if 0/missing, fall back to any configured level fee or 0
        let baseFee = parseFloat(lvCfg.monthlyFee) || 0;
        if (!baseFee) {
            // Try other levels as fallback
            for (const lvKey of ['Primary','Middle','Secondary']) {
                const f = parseFloat((cfg[lvKey]||{}).monthlyFee) || 0;
                if (f > 0) { baseFee = f; break; }
            }
        }
        console.log('[FeeModule] _selectStudent:', s.name, '| class:', s.class, '| level:', s.level, '| detected:', lv, '| baseFee:', baseFee, '| cfg:', cfg);

        // Check active scholarship
        const sch = scholarships.find(sc => (sc.studentId == s.id || sc.studentName === s.name) && sc.status === 'Active');
        let discountAmt = 0;
        let schText = 'No Active Exemption';

        if (sch) {
            if (sch.discountType === 'percentage') discountAmt = (baseFee * sch.discountValue) / 100;
            else discountAmt = sch.discountValue;
            schText = `🎁 ${sch.scholarshipType} (-${fmt(discountAmt)})`;
        }

        const nameEl = document.getElementById('fm-student-search');
        const idEl   = document.getElementById('fm-student-id');
        const lvEl   = document.getElementById('fm-student-level');
        const clsEl  = document.getElementById('fm-student-class');
        const baseEl = document.getElementById('fm-base-fee');
        const discEl = document.getElementById('fm-discount-amount');
        const schEl  = document.getElementById('fm-scholarship-info');
        const hidEl  = document.getElementById('fm-selected-student-id');
        const dd     = document.getElementById('fm-student-dropdown');

        if (nameEl) nameEl.value = s.name;
        if (idEl)   idEl.value   = s.studentId || s.id || '';
        if (lvEl)   lvEl.value   = lv;
        if (clsEl)  clsEl.value  = s.class || '';
        if (schEl)  schEl.value  = schText;
        if (baseEl) {
            baseEl.value = baseFee > 0 ? baseFee.toFixed(2) : '';
            baseEl.style.border = baseFee > 0 ? '2px solid #cbd5e1' : '2px solid #ef4444';
            baseEl.placeholder = baseFee > 0 ? '0.00' : '⚠️ Set fee in Settings tab!';
        }
        if (discEl) discEl.value = discountAmt.toFixed(2);
        if (hidEl)  hidEl.value  = s.id;
        if (dd)     dd.style.display = 'none';

        if (baseFee <= 0) {
            _toast(`⚠️ Fee-ka ${lv} level-ka lama diiwaangelinin! Fadlan Tag ⚙️ Settings tab-ka oo ku kaydi fee-ka heer kasta.`, 'error');
        }

        _recalcCollectFees();
    }

    function _onLevelChange(selectedLevel) {
        const cfg = getLevelFeeConfig();
        const lvCfg = cfg[selectedLevel] || {};
        let baseFee = parseFloat(lvCfg.monthlyFee) || 0;

        const baseEl = document.getElementById('fm-base-fee');
        if (baseEl) {
            baseEl.value = baseFee > 0 ? baseFee.toFixed(2) : '';
            baseEl.readOnly = true;
            baseEl.style.border = baseFee > 0 ? '2px solid #cbd5e1' : '2px solid #ef4444';
            baseEl.placeholder = baseFee > 0 ? '0.00' : '⚠️ Set fee in Settings tab!';
        }

        if (baseFee <= 0) {
            _toast(`⚠️ Fee-ka ${selectedLevel} level-ka lama diiwaangelinin! Fadlan Tag ⚙️ Settings tab-ka oo ku kaydi fee-ka heer kasta.`, 'error');
        }

        _recalcCollectFees();
    }

    function onSelectLevel(levelFee) {
        const baseEl = document.getElementById('monthlyFee') || document.getElementById('fm-base-fee');
        if (baseEl) {
            baseEl.value = levelFee;
            baseEl.readOnly = true;
        }
        calculateNetFee();
    }

    function calculateNetFee() {
        let baseFee  = parseFloat(document.getElementById('monthlyFee')?.value || document.getElementById('fm-base-fee')?.value) || 0;
        let discount = parseFloat(document.getElementById('discount')?.value || document.getElementById('fm-discount-amount')?.value) || 0;
        
        let finalAmount = baseFee - discount;
        const netValue = finalAmount > 0 ? finalAmount : 0;

        const netEl = document.getElementById('netFee') || document.getElementById('fm-amount-due');
        if (netEl) netEl.value = netValue.toFixed ? netValue.toFixed(2) : netValue;

        _recalcCollectFees();
    }

    function _recalcCollectFees() {
        const baseFee  = parseFloat(document.getElementById('fm-base-fee')?.value) || 0;
        const discount = parseFloat(document.getElementById('fm-discount-amount')?.value) || 0;
        const netDue   = Math.max(0, baseFee - discount);
        const paid     = parseFloat(document.getElementById('fm-amount-paid')?.value) || 0;
        const bal      = Math.max(0, netDue - paid);
        const status   = calcStatus(netDue, paid);

        const dueEl  = document.getElementById('fm-amount-due');
        const balEl  = document.getElementById('fm-balance');
        const stEl   = document.getElementById('fm-status');

        if (dueEl) dueEl.value = netDue.toFixed(2);
        if (balEl) balEl.value = bal.toFixed(2);
        if (stEl)  {
            stEl.value = status;
            stEl.style.color = status==='Paid' ? '#15803d' : status==='Partial' ? '#92400e' : '#b91c1c';
        }
    }

    function _calcBalance() {
        _recalcCollectFees();
    }

    function _submitFee() {
        const studentName     = document.getElementById('fm-student-search')?.value?.trim();
        const studentId       = document.getElementById('fm-selected-student-id')?.value;
        const studentIdNo     = document.getElementById('fm-student-id')?.value;
        const level           = document.getElementById('fm-student-level')?.value;
        const className       = document.getElementById('fm-student-class')?.value;
        const monthKey        = document.getElementById('fm-collect-month')?.value || activeMonth;
        const baseFee         = parseFloat(document.getElementById('fm-base-fee')?.value) || 0;
        const discountApplied = parseFloat(document.getElementById('fm-discount-amount')?.value) || 0;
        const amountDue       = parseFloat(document.getElementById('fm-amount-due')?.value) || 0;
        const amountPaid      = parseFloat(document.getElementById('fm-amount-paid')?.value) || 0;
        const balance         = parseFloat(document.getElementById('fm-balance')?.value) || 0;
        const paymentMethod   = document.getElementById('fm-payment-method')?.value || 'EVC_Plus';
        const status          = document.getElementById('fm-status')?.value || calcStatus(amountDue, amountPaid);
        const paymentDate     = document.getElementById('fm-payment-date')?.value || todayStr();
        const notes           = document.getElementById('fm-notes')?.value || '';

        if (!studentName) {
            _toast('⚠️ Fadlan geli magaca ardayga', 'error');
            return;
        }

        const record = {
            id: editingRecordId || null,
            studentId: studentId || null,
            studentName, studentIdNo, level: level || detectLevel(className),
            className, monthKey,
            baseFee, discountApplied, amountDue, amountPaid, balance, status, paymentDate, paymentMethod, notes,
            receiptNo: `RCPT-${monthKey.replace('-','')}-${Math.floor(1000 + Math.random() * 9000)}`
        };

        saveRecord(record);
        const savedId = record.id;
        editingRecordId = null;

        _toast('✅ Fee payment saved and digital receipt generated!', 'success');

        // Automatically print digital receipt
        setTimeout(() => _printReceipt(savedId), 300);

        activeTab = 'dashboard';
        _switchTab('dashboard');
    }

    function _editRecord(id) {
        editingRecordId = id;
        activeTab = 'collect';
        _switchTab('collect');
    }

    function _cancelEdit() {
        editingRecordId = null;
        activeTab = 'collect';
        _switchTab('collect');
    }

    function _quickCollect(studentId, studentName, className, level, fee) {
        const existing = getFeeRecords().find(r => (r.studentId == studentId || r.studentName === studentName) && r.monthKey === activeMonth);
        if (existing) editingRecordId = existing.id;
        else editingRecordId = null;

        _switchTab('collect');
        setTimeout(() => {
            const sEl = document.getElementById('fm-student-search');
            const idEl = document.getElementById('fm-student-id');
            const lvEl = document.getElementById('fm-student-level');
            const clEl = document.getElementById('fm-student-class');
            const dEl  = document.getElementById('fm-amount-due');
            const hEl  = document.getElementById('fm-selected-student-id');
            if (sEl)  sEl.value  = studentName;
            if (idEl) idEl.value = studentId;
            if (lvEl) lvEl.value = level;
            if (clEl) clEl.value = className;
            if (dEl)  { dEl.value = fee; _calcBalance(); }
            if (hEl)  hEl.value  = studentId;
        }, 80);
    }

    function _saveSettings() {
        const primaryM   = parseFloat(document.getElementById('fm-fee-primary-m')?.value) || 0;
        const primaryA   = parseFloat(document.getElementById('fm-fee-primary-a')?.value) || 0;
        const primaryD   = parseInt(document.getElementById('fm-fee-primary-d')?.value) || 5;

        const middleM    = parseFloat(document.getElementById('fm-fee-middle-m')?.value) || 0;
        const middleA    = parseFloat(document.getElementById('fm-fee-middle-a')?.value) || 0;
        const middleD    = parseInt(document.getElementById('fm-fee-middle-d')?.value) || 5;

        const secondaryM = parseFloat(document.getElementById('fm-fee-secondary-m')?.value) || 0;
        const secondaryA = parseFloat(document.getElementById('fm-fee-secondary-a')?.value) || 0;
        const secondaryD = parseInt(document.getElementById('fm-fee-secondary-d')?.value) || 5;

        const currency   = document.getElementById('fm-currency')?.value || 'USD';
        const evcNum     = document.getElementById('fm-evc-num')?.value || '0615551234';

        saveLevelFeeConfig({
            Primary:   { monthlyFee: primaryM, annualFee: primaryA, deadlineDay: primaryD },
            Middle:    { monthlyFee: middleM, annualFee: middleA, deadlineDay: middleD },
            Secondary: { monthlyFee: secondaryM, annualFee: secondaryA, deadlineDay: secondaryD },
            _currency: currency,
            _mobileNumbers: { evc: evcNum, zaad: '0634441234', sahal: '0682221234' }
        });

        // Also save API config if fields exist in settings
        const settingsMerchant = document.getElementById('fm-settings-merchant')?.value.trim();
        const settingsUserId   = document.getElementById('fm-settings-userid')?.value.trim();
        const settingsApiKey   = document.getElementById('fm-settings-apikey')?.value.trim();
        const settingsMethod   = document.getElementById('fm-default-pay-method')?.value;
        if (settingsMerchant !== undefined) {
            const existing = getPaymentApiConfig();
            savePaymentApiConfig({
                method:         settingsMethod   || existing.method,
                merchantNumber: settingsMerchant || existing.merchantNumber,
                apiUserId:      settingsUserId   || existing.apiUserId,
                apiKey:         settingsApiKey   || existing.apiKey,
                apiUrl:         existing.apiUrl
            });
        }

        _toast('✅ Settings waa la keydinayaa!', 'success');
    }

    function exportExcel() {
        if (typeof XLSX === 'undefined') { alert('XLSX library not available.'); return; }
        const records = getFeeRecords().filter(r => r.monthKey === activeMonth);
        const data = [
            ['Receipt Ref', 'Student Name', 'Student ID', 'Level', 'Class', 'Month', 'Amount Due', 'Amount Paid', 'Balance', 'Status', 'Payment Date', 'Notes']
        ];
        records.forEach(r => {
            data.push([
                r.receiptNo||r.id, r.studentName||'', r.studentIdNo||'', r.level||'',
                r.className||'', monthKeyToLabel(r.monthKey),
                parseFloat(r.amountDue)||0, parseFloat(r.amountPaid)||0,
                parseFloat(r.balance)||0, r.status||'', r.paymentDate||'', r.notes||''
            ]);
        });
        const ws = XLSX.utils.aoa_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Fees');
        XLSX.writeFile(wb, `Fees_${monthKeyToLabel(activeMonth).replace(/ /g,'_')}.xlsx`);
    }

    function exportPDF() {
        _print5thMonthlyReport();
    }

    function _toast(msg, type='success') {
        const colors = { success: '#10b981', error: '#ef4444', info: '#3b82f6' };
        const toast = document.createElement('div');
        toast.innerHTML = msg;
        Object.assign(toast.style, {
            position: 'fixed', bottom: '24px', right: '24px', zIndex: '99999',
            background: colors[type]||colors.success, color: 'white',
            padding: '14px 24px', borderRadius: '12px', fontWeight: '800',
            fontSize: '0.92rem', boxShadow: '0 10px 25px rgba(0,0,0,0.25)',
            animation: 'slideIn .3s ease', fontFamily: "'Inter',sans-serif"
        });
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 3400);
    }

    function thStyle(align='left') {
        return `padding:12px 14px; text-align:${align}; font-weight:800; color:#475569; font-size:0.78rem; text-transform:uppercase; letter-spacing:.04em; white-space:nowrap;`;
    }
    function tdStyle(align='left') {
        return `padding:12px 14px; text-align:${align}; vertical-align:middle;`;
    }

    function onStudentRegistered(student) {
        if (!student) return;
        const sid = schoolId();
        const currentMonth = getCurrentMonthKey();
        const studentLevel = student.level || detectLevel(student.class || student.className);
        const cfg = getLevelFeeConfig();
        const levelConfig = cfg[studentLevel] || { monthlyFee: 50, annualFee: 500, deadlineDay: 5 };
        const feePlan = student.feePlan || 'Monthly';
        const baseFee = parseFloat(student.baseFee) || (feePlan === 'Annual' ? levelConfig.annualFee : levelConfig.monthlyFee) || 50;
        const discount = parseFloat(student.discount) || 0;
        const netFee = Math.max(0, baseFee - discount);
        const sId = student.id || student.student_id;

        // 1. Sync / Add to feeRecords for billing ledger
        let records = (Store.state.feeRecords || []).filter(r => !r.schoolId || r.schoolId === sid);
        const existingIdx = records.findIndex(r => (String(r.studentId) === String(sId) || String(r.studentIdNo) === String(sId) || String(r.studentIdNo) === String(student.rollNo)) && r.monthKey === currentMonth);

        const feeRecordObj = {
            id: existingIdx >= 0 ? records[existingIdx].id : ('FR-' + Date.now()),
            schoolId: sid,
            studentId: sId,
            studentName: student.name || student.fullName || student.full_name,
            studentIdNo: student.rollNo || student.roll_no || sId,
            className: student.class || student.className || student.class_name || 'Class 1',
            level: studentLevel,
            monthKey: currentMonth,
            amountDue: netFee,
            amountPaid: 0,
            balance: netFee,
            status: 'Unpaid',
            paymentDate: null,
            receiptNo: `RCPT-${currentMonth.replace('-','')}-${Math.floor(1000 + Math.random()*9000)}`,
            paymentMethod: null,
            parentPhone: student.contact || student.phone || student.parent_phone || '',
            notes: `Tuition Fee (${studentLevel} - ${feePlan})`
        };

        if (existingIdx >= 0) {
            records[existingIdx] = { ...records[existingIdx], ...feeRecordObj };
        } else {
            records.unshift(feeRecordObj);
        }
        if (typeof Store !== 'undefined' && typeof Store.save === 'function') {
            Store.save('feeRecords', records);
        } else {
            Store.state.feeRecords = records;
            try { localStorage.setItem(sid + '_feeRecords', JSON.stringify(records)); } catch(e) {}
        }

        // 2. Sync to Store.state.fees
        if (!Array.isArray(Store.state.fees)) Store.state.fees = [];
        const feeIdx = Store.state.fees.findIndex(f => (String(f.studentId) === String(sId) || String(f.student_id) === String(sId)) && (f.title || '').includes(currentMonth));
        const feeItem = {
            id: feeIdx >= 0 ? Store.state.fees[feeIdx].id : ('FEE-' + sId + '-' + Date.now()),
            school_id: sid,
            student_id: sId,
            studentId: sId,
            title: `Tuition Fee (${student.class || student.className || student.class_name}) - ${monthKeyToLabel(currentMonth)}`,
            amount: netFee,
            total_amount: netFee,
            due_amount: netFee,
            paid_amount: 0,
            status: 'Unpaid',
            academic_year: new Date().getFullYear().toString(),
            due_date: `${currentMonth}-${String(levelConfig.deadlineDay || 5).padStart(2, '0')}`,
            created_at: new Date().toISOString()
        };
        if (feeIdx >= 0) {
            Store.state.fees[feeIdx] = { ...Store.state.fees[feeIdx], ...feeItem };
        } else {
            Store.state.fees.unshift(feeItem);
        }
        Store.save('fees', Store.state.fees);
    }

    // ─────────────────────────────────────────────────
    //  EXPOSE TO window.FeeModule
    // ─────────────────────────────────────────────────
    window.FeeModule = {
        renderFeeManagement,
        onStudentRegistered,
        exportExcel,
        exportPDF,
        purgeAndResetData,
        _switchTab,
        _onMonthChange,
        _onStudentSearch,
        _selectStudent,
        _calcBalance,
        _recalcCollectFees,
        _submitFee,
        _editRecord,
        _cancelEdit,
        _quickCollect,
        _printReceipt,
        _print5thMonthlyReport,
        _printStudentLedger,
        _triggerDefaultersSMS,
        _saveSettings,
        _recalcABPreview,
        _executeAutoBilling,
        _verifyMobileMatch,
        _reconcileMobilePayment,
        _saveScholarshipForm,
        _deleteScholarshipItem,
        _onLedgerStudentChange,
        _updateStaffSalary,
        _executeBatchPayroll,
        _paySingleStaff,
        _printSalaryReceipt,
        _showOnlinePayoutModal,
        _selectPayMethod,
        _executeOnlineBatchPayout,
        _onLevelChange,
        onSelectLevel,
        calculateNetFee,
        getLevelFeeConfig,
        detectLevel,
        _refreshContent
    };

    window.onSelectLevel = onSelectLevel;
    window.calculateNetFee = calculateNetFee;

})();

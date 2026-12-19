/**
 * XOGMAAL — SCHOOL FEES & PAYROLL PAYMENT CONTROL CENTER
 * Frontend Module: payroll_module.js
 * Hooks into window.App.getView via App.getView override
 */
(function () {
    'use strict';

    const MONTHS = ['January','February','March','April','May','June',
                    'July','August','September','October','November','December'];

    function apiBase() {
        return window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin;
    }
    function getHeaders() {
        const tok = sessionStorage.getItem('sys_session_token');
        const h = { 'Content-Type': 'application/json' };
        if (tok) h['Authorization'] = 'Bearer ' + tok;
        return h;
    }
    async function apiFetch(path, method = 'GET', body = null) {
        const opts = { method, headers: getHeaders() };
        if (body) opts.body = JSON.stringify(body);
        const r = await fetch(apiBase() + '/api/payroll' + path, opts);
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
        return d;
    }
    function fmt(n) { return '$' + parseFloat(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
    function currentMonth() { return MONTHS[new Date().getMonth()]; }
    function currentYear()  { return new Date().getFullYear(); }
    function toast(msg, type='success') { if (window.App && window.App.showToast) App.showToast(msg, type); else alert(msg); }
    function badge(status) {
        const map = {
            'PAID':             ['#dcfce7','#15803d','fa-check-circle'],
            'PENDING_PROVIDER': ['#fef3c7','#b45309','fa-clock'],
            'PROCESSING':       ['#dbeafe','#1d4ed8','fa-spinner'],
            'PENDING':          ['#f1f5f9','#475569','fa-circle'],
            'READY':            ['#e0f2fe','#0369a1','fa-check'],
            'FAILED':           ['#fee2e2','#b91c1c','fa-times-circle'],
            'CANCELLED':        ['#f1f5f9','#64748b','fa-ban'],
            'ALREADY_PAID':     ['#dcfce7','#15803d','fa-check-double'],
        };
        const item = map[status] || ['#f1f5f9','#64748b','fa-info-circle'];
        return '<span style="background:' + item[0] + ';color:' + item[1] + ';padding:3px 10px;border-radius:20px;font-size:0.73rem;font-weight:800;display:inline-flex;align-items:center;gap:5px;white-space:nowrap;"><i class="fas ' + item[2] + '"></i> ' + (status||'UNKNOWN') + '</span>';
    }

    // =========================================================================
    // VIEW 1: SCHOOL FINANCE DASHBOARD
    // =========================================================================
    function renderFinanceDashboard() {
        const month = currentMonth(); const year = currentYear();
        setTimeout(() => loadDashboard(month, year), 100);
        return `
        <div style="padding:24px;font-family:'Inter',sans-serif;">
            <div style="background:linear-gradient(135deg,#0f172a,#1e3a5f);border-radius:20px;padding:28px;color:white;margin-bottom:24px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:16px;">
                <div>
                    <div style="display:flex;align-items:center;gap:12px;margin-bottom:6px;">
                        <span style="background:rgba(16,185,129,0.2);color:#34d399;padding:6px 14px;border-radius:20px;font-size:0.8rem;font-weight:800;border:1px solid rgba(52,211,153,0.3);">💰 SCHOOL FINANCE</span>
                        <span id="fin-month-badge" style="background:rgba(255,255,255,0.1);color:rgba(255,255,255,0.7);padding:4px 12px;border-radius:16px;font-size:0.78rem;">${month} ${year}</span>
                    </div>
                    <h1 style="margin:0;font-size:1.7rem;font-weight:900;">School Fees & Payroll Control Center</h1>
                    <p style="margin:4px 0 0;opacity:0.7;font-size:0.9rem;">💰 Lacagta Soo Gasha  •  💸 Lacagta Baxa  •  📊 Balance</p>
                </div>
                <div style="display:flex;gap:10px;flex-wrap:wrap;">
                    <select id="fin-month-sel" onchange="PayrollModule.changeMonth()" style="background:rgba(255,255,255,0.1);color:white;border:1px solid rgba(255,255,255,0.2);border-radius:10px;padding:8px 14px;font-size:0.85rem;cursor:pointer;">
                        ${MONTHS.map(m => '<option value="' + m + '" ' + (m===month?'selected':'') + '>' + m + '</option>').join('')}
                    </select>
                    <select id="fin-year-sel" onchange="PayrollModule.changeMonth()" style="background:rgba(255,255,255,0.1);color:white;border:1px solid rgba(255,255,255,0.2);border-radius:10px;padding:8px 14px;font-size:0.85rem;cursor:pointer;">
                        ${[year-1,year,year+1].map(y => '<option value="' + y + '" ' + (y===year?'selected':'') + '>' + y + '</option>').join('')}
                    </select>
                </div>
            </div>

            <!-- KPI CARDS -->
            <div id="fin-kpi-cards" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:16px;margin-bottom:24px;">
                ${['💰 LACAGTA LA QABTAY','💸 LACAGTA LA BIXIYEY','📊 BALANCE','👨‍🏫 MACALLIMIINTA','💵 MUSHAARAADKA','⏳ HARAY'].map((t,i) => `
                <div class="fin-kpi-card" id="fin-kpi-${i}" style="background:white;border-radius:16px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,0.08);border:1px solid #f1f5f9;cursor:pointer;transition:all 0.2s;">
                    <div style="font-size:1.5rem;margin-bottom:8px;">${t.split(' ')[0]}</div>
                    <div style="font-size:0.78rem;color:#64748b;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;">${t.split(' ').slice(1).join(' ')}</div>
                    <div style="font-size:1.5rem;font-weight:900;color:#0f172a;margin-top:6px;" id="fin-kpi-val-${i}"><i class="fas fa-spinner fa-spin" style="color:#cbd5e1;font-size:1rem;"></i></div>
                </div>`).join('')}
            </div>

            <!-- ACTIONS ROW -->
            <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:24px;">
                <button onclick="App.switchView('finance-salaries')" style="background:linear-gradient(135deg,#4f46e5,#7c3aed);color:white;border:none;padding:14px 24px;border-radius:12px;font-size:0.9rem;font-weight:800;cursor:pointer;display:flex;align-items:center;gap:8px;box-shadow:0 4px 12px rgba(79,70,229,0.3);">
                    <i class="fas fa-users"></i> PAY ALL TEACHERS
                </button>
                <button onclick="App.switchView('finance-collections')" style="background:linear-gradient(135deg,#059669,#10b981);color:white;border:none;padding:14px 24px;border-radius:12px;font-size:0.9rem;font-weight:800;cursor:pointer;display:flex;align-items:center;gap:8px;box-shadow:0 4px 12px rgba(5,150,105,0.3);">
                    <i class="fas fa-hand-holding-usd"></i> 💰 LACAGTA LA QABTAY
                </button>
                <button onclick="App.switchView('finance-history')" style="background:linear-gradient(135deg,#0369a1,#0ea5e9);color:white;border:none;padding:14px 24px;border-radius:12px;font-size:0.9rem;font-weight:800;cursor:pointer;display:flex;align-items:center;gap:8px;box-shadow:0 4px 12px rgba(3,105,161,0.3);">
                    <i class="fas fa-history"></i> 💸 LACAGTA LA BIXIYEY
                </button>
                <button onclick="App.switchView('finance-payroll-settings')" style="background:#f8fafc;color:#475569;border:2px solid #e2e8f0;padding:14px 20px;border-radius:12px;font-size:0.9rem;font-weight:700;cursor:pointer;display:flex;align-items:center;gap:8px;">
                    <i class="fas fa-cog"></i> Settings
                </button>
            </div>

            <!-- MONEY IN vs MONEY OUT visual -->
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:24px;">
                <div style="background:linear-gradient(135deg,#ecfdf5,#d1fae5);border-radius:16px;padding:22px;border:2px solid #a7f3d0;">
                    <div style="font-size:1.1rem;font-weight:900;color:#065f46;margin-bottom:8px;display:flex;align-items:center;gap:8px;"><i class="fas fa-arrow-down" style="color:#059669;"></i> LACAGTA SOO GASHA (MONEY IN)</div>
                    <div style="font-size:2.2rem;font-weight:900;color:#059669;" id="fin-money-in-big">—</div>
                    <div style="font-size:0.8rem;color:#047857;margin-top:6px;" id="fin-collection-breakdown">Lacagta ardayda, diiwaan galinta...</div>
                </div>
                <div style="background:linear-gradient(135deg,#fef2f2,#fee2e2);border-radius:16px;padding:22px;border:2px solid #fca5a5;">
                    <div style="font-size:1.1rem;font-weight:900;color:#7f1d1d;margin-bottom:8px;display:flex;align-items:center;gap:8px;"><i class="fas fa-arrow-up" style="color:#dc2626;"></i> LACAGTA BAXA (MONEY OUT)</div>
                    <div style="font-size:2.2rem;font-weight:900;color:#dc2626;" id="fin-money-out-big">—</div>
                    <div style="font-size:0.8rem;color:#991b1b;margin-top:6px;" id="fin-expense-breakdown">Mushaharka, kharashyada kale...</div>
                </div>
            </div>

            <!-- Recent Batches -->
            <div style="background:white;border-radius:16px;padding:22px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
                <h3 style="margin:0 0 16px;font-size:1rem;font-weight:900;color:#0f172a;display:flex;align-items:center;gap:8px;"><i class="fas fa-layer-group" style="color:#4f46e5;"></i> Batches-kii Ugu Dambeeyay</h3>
                <div id="fin-recent-batches"><p style="color:#94a3b8;font-size:0.85rem;">Wax data ah ma ladin...</p></div>
            </div>
        </div>`;
    }

    async function loadDashboard(month, year) {
        try {
            const d = await apiFetch('/dashboard?month=' + month + '&year=' + year);
            const vals = [
                fmt(d.moneyIn),
                fmt(d.moneyOut),
                fmt(d.balance),
                d.teacherCount !== undefined ? d.teacherCount : '—',
                fmt(d.totalSalary),
                fmt(d.salaryPending)
            ];
            const colors = ['#059669','#dc2626',d.balance>=0?'#0369a1':'#b91c1c','#4f46e5','#0f172a','#f59e0b'];
            vals.forEach((v,i) => {
                const el = document.getElementById('fin-kpi-val-' + i);
                if (el) { el.textContent = v; el.style.color = colors[i]; }
            });
            const inEl = document.getElementById('fin-money-in-big');
            const outEl = document.getElementById('fin-money-out-big');
            if (inEl) inEl.textContent = fmt(d.moneyIn);
            if (outEl) outEl.textContent = fmt(d.moneyOut);
            const inBreak = document.getElementById('fin-collection-breakdown');
            if (inBreak) inBreak.textContent = 'Fees + Collections bishan';
            const outBreak = document.getElementById('fin-expense-breakdown');
            if (outBreak) outBreak.textContent = 'Mushaharka: ' + fmt(d.salaryCost) + ' • Kharash: ' + fmt(d.expenseCost);
            
            const batchEl = document.getElementById('fin-recent-batches');
            if (batchEl && d.recentBatches && d.recentBatches.length) {
                batchEl.innerHTML = '<div style="display:flex;flex-direction:column;gap:10px;">' + d.recentBatches.map(b => `
                    <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;background:#f8fafc;border-radius:10px;border:1px solid #e2e8f0;cursor:pointer;" onclick="App.switchView('finance-batch-detail',{batchId:'${b.id}'})">
                        <div>
                            <div style="font-weight:800;color:#0f172a;font-size:0.9rem;">${b.id}</div>
                            <div style="font-size:0.78rem;color:#64748b;">${b.month} ${b.year} • ${b.total_recipients} teachers</div>
                        </div>
                        <div style="text-align:right;">
                            <div style="font-weight:800;color:#0f172a;">${fmt(b.total_amount)}</div>
                            ${badge(b.status)}
                        </div>
                    </div>`).join('') + '</div>';
            } else if (batchEl) {
                batchEl.innerHTML = '<p style="color:#94a3b8;font-size:0.85rem;text-align:center;padding:20px;">Wali wax batch ah ma jiraan bishan.</p>';
            }
        } catch(e) {
            console.error('[finance dashboard]', e);
            toast('Dashboard data ma soo degin karo: ' + e.message, 'error');
        }
    }

    // =========================================================================
    // VIEW 2: TEACHER SALARY TABLE
    // =========================================================================
    function renderSalaries() {
        const month = currentMonth(); const year = currentYear();
        setTimeout(() => loadTeacherTable(month, year), 100);
        return `
        <div style="padding:24px;font-family:'Inter',sans-serif;">
            <div style="background:linear-gradient(135deg,#312e81,#4f46e5);border-radius:18px;padding:24px;color:white;margin-bottom:24px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:16px;">
                <div>
                    <div style="font-size:0.8rem;opacity:0.7;margin-bottom:4px;">💼 PAYROLL CONTROL CENTER</div>
                    <h1 style="margin:0;font-size:1.5rem;font-weight:900;">Mushaaraadka Macallimiinta</h1>
                    <p style="margin:4px 0 0;opacity:0.7;font-size:0.85rem;">Samee mass payment, taqiri xaaladda, ama bax teacherkii aad doonto</p>
                </div>
                <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
                    <select id="sal-month" onchange="PayrollModule.loadTeacherTableUI()" style="background:rgba(255,255,255,0.15);color:white;border:1px solid rgba(255,255,255,0.3);border-radius:10px;padding:8px 14px;cursor:pointer;">
                        ${MONTHS.map(m => '<option value="' + m + '" ' + (m===month?'selected':'') + '>' + m + '</option>').join('')}
                    </select>
                    <select id="sal-year" onchange="PayrollModule.loadTeacherTableUI()" style="background:rgba(255,255,255,0.15);color:white;border:1px solid rgba(255,255,255,0.3);border-radius:10px;padding:8px 14px;cursor:pointer;">
                        ${[year-1,year,year+1].map(y => '<option value="' + y + '" ' + (y===year?'selected':'') + '>' + y + '</option>').join('')}
                    </select>
                </div>
            </div>

            <!-- Summary Bar -->
            <div id="sal-summary-bar" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:14px;margin-bottom:20px;">
                <div style="background:#f8fafc;border-radius:12px;padding:16px;border:1px solid #e2e8f0;text-align:center;"><div style="font-size:0.72rem;color:#64748b;font-weight:700;text-transform:uppercase;">Total Teachers</div><div id="sal-total-cnt" style="font-size:1.6rem;font-weight:900;color:#0f172a;">—</div></div>
                <div style="background:#ecfdf5;border-radius:12px;padding:16px;border:1px solid #a7f3d0;text-align:center;"><div style="font-size:0.72rem;color:#065f46;font-weight:700;text-transform:uppercase;">✅ Bixi Lahu Diyaar</div><div id="sal-ready-cnt" style="font-size:1.6rem;font-weight:900;color:#059669;">—</div></div>
                <div style="background:#fef3c7;border-radius:12px;padding:16px;border:1px solid #fde047;text-align:center;"><div style="font-size:0.72rem;color:#92400e;font-weight:700;text-transform:uppercase;">⏳ Mushahaar Bishan</div><div id="sal-pending-amt" style="font-size:1.4rem;font-weight:900;color:#b45309;">—</div></div>
                <div style="background:#dcfce7;border-radius:12px;padding:16px;border:1px solid #86efac;text-align:center;"><div style="font-size:0.72rem;color:#14532d;font-weight:700;text-transform:uppercase;">✅ Hore Loo Bixiyey</div><div id="sal-paid-amt" style="font-size:1.4rem;font-weight:900;color:#15803d;">—</div></div>
            </div>

            <!-- Action Buttons -->
            <div style="display:flex;gap:10px;margin-bottom:20px;flex-wrap:wrap;">
                <button id="btn-pay-selected" onclick="PayrollModule.openMassPayWizard(false)" style="background:linear-gradient(135deg,#4f46e5,#7c3aed);color:white;border:none;padding:12px 22px;border-radius:10px;font-weight:800;cursor:pointer;font-size:0.9rem;display:flex;align-items:center;gap:8px;opacity:0.5;" disabled>
                    <i class="fas fa-money-check-alt"></i> PAY SELECTED
                </button>
                <button onclick="PayrollModule.openMassPayWizard(true)" style="background:linear-gradient(135deg,#059669,#10b981);color:white;border:none;padding:12px 22px;border-radius:10px;font-weight:800;cursor:pointer;font-size:0.9rem;display:flex;align-items:center;gap:8px;box-shadow:0 4px 12px rgba(5,150,105,0.3);">
                    <i class="fas fa-bolt"></i> PAY ALL TEACHERS
                </button>
                <button onclick="App.switchView('finance-history')" style="background:#f1f5f9;color:#475569;border:1px solid #e2e8f0;padding:12px 18px;border-radius:10px;font-weight:700;cursor:pointer;display:flex;align-items:center;gap:6px;">
                    <i class="fas fa-history"></i> History
                </button>
            </div>

            <!-- Teacher Table -->
            <div style="background:white;border-radius:16px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;overflow:hidden;">
                <div id="sal-table-wrap" style="overflow-x:auto;">
                    <table style="width:100%;border-collapse:collapse;font-size:0.85rem;">
                        <thead style="background:linear-gradient(135deg,#f8fafc,#f1f5f9);">
                            <tr>
                                <th style="padding:14px 16px;text-align:left;font-weight:800;color:#475569;font-size:0.75rem;text-transform:uppercase;letter-spacing:0.5px;">
                                    <input type="checkbox" id="chk-all" onchange="PayrollModule.toggleAllChecks(this.checked)" style="width:16px;height:16px;accent-color:#4f46e5;cursor:pointer;">
                                </th>
                                <th style="padding:14px;text-align:left;font-weight:800;color:#475569;font-size:0.75rem;text-transform:uppercase;">Macallinka</th>
                                <th style="padding:14px;text-align:left;font-weight:800;color:#475569;font-size:0.75rem;text-transform:uppercase;">Xirfadda</th>
                                <th style="padding:14px;text-align:right;font-weight:800;color:#475569;font-size:0.75rem;text-transform:uppercase;">Mushahaar</th>
                                <th style="padding:14px;text-align:left;font-weight:800;color:#475569;font-size:0.75rem;text-transform:uppercase;">Telefoon</th>
                                <th style="padding:14px;text-align:center;font-weight:800;color:#475569;font-size:0.75rem;text-transform:uppercase;">Xaaladda</th>
                                <th style="padding:14px;text-align:center;font-weight:800;color:#475569;font-size:0.75rem;text-transform:uppercase;">Actions</th>
                            </tr>
                        </thead>
                        <tbody id="sal-table-body">
                            <tr><td colspan="7" style="padding:30px;text-align:center;color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i> Macallimiinta la soo qaadayaa...</td></tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>`;
    }

    window._payrollTeacherCache = null;

    async function loadTeacherTable(month, year) {
        try {
            const d = await apiFetch('/teachers?month=' + month + '&year=' + year);
            window._payrollTeacherCache = d;
            const totalCnt = document.getElementById('sal-total-cnt');
            const readyCnt = document.getElementById('sal-ready-cnt');
            const pendingAmt = document.getElementById('sal-pending-amt');
            const paidAmt = document.getElementById('sal-paid-amt');
            if (totalCnt) totalCnt.textContent = d.totalCount;
            if (readyCnt) readyCnt.textContent = d.totalCount - d.paidCount;
            if (pendingAmt) pendingAmt.textContent = fmt(d.pendingSalary);
            if (paidAmt) paidAmt.textContent = fmt(d.paidSalary);

            const body = document.getElementById('sal-table-body');
            if (!body) return;
            if (!d.teachers || !d.teachers.length) {
                body.innerHTML = '<tr><td colspan="7" style="padding:30px;text-align:center;color:#94a3b8;">Wali macallimiin ma jiraan.</td></tr>';
                return;
            }
            body.innerHTML = d.teachers.map(t => `
                <tr style="border-bottom:1px solid #f1f5f9;${t.alreadyPaid?'opacity:0.65;background:#f8fafc;':''}" id="row-${t.id}">
                    <td style="padding:14px 16px;">
                        ${t.alreadyPaid
                            ? '<i class="fas fa-check-circle" style="color:#10b981;font-size:1.1rem;" title="Hore loo bixiyay"></i>'
                            : '<input type="checkbox" class="teacher-chk" data-id="' + t.id + '" data-salary="' + t.salary + '" data-name="' + encodeURIComponent(t.name) + '" data-phone="' + (t.phone||'') + '" data-position="' + encodeURIComponent(t.position||'Teacher') + '" onchange="PayrollModule.onCheckChange()" style="width:16px;height:16px;accent-color:#4f46e5;cursor:pointer;">'
                        }
                    </td>
                    <td style="padding:14px;">
                        <div style="font-weight:800;color:#0f172a;">${t.name}</div>
                        ${t.batchId ? '<div style="font-size:0.72rem;color:#64748b;">Batch: ' + t.batchId + '</div>' : ''}
                    </td>
                    <td style="padding:14px;color:#475569;">${t.position||'Teacher'}</td>
                    <td style="padding:14px;text-align:right;font-weight:800;color:#0f172a;">${fmt(t.salary)}</td>
                    <td style="padding:14px;color:#475569;font-size:0.82rem;">${t.phone||'—'}</td>
                    <td style="padding:14px;text-align:center;">${badge(t.alreadyPaid?'PAID':t.paymentStatus)}</td>
                    <td style="padding:14px;text-align:center;">
                        ${t.alreadyPaid
                            ? '<button onclick="PayrollModule.viewTeacherBatch(\'' + t.batchId + '\')" style="background:#ecfdf5;color:#059669;border:1px solid #a7f3d0;padding:5px 12px;border-radius:8px;font-size:0.75rem;font-weight:700;cursor:pointer;">View Receipt</button>'
                            : '<button onclick="PayrollModule.paySingleTeacher(\'' + t.id + '\')" style="background:#e0e7ff;color:#4f46e5;border:1px solid #c7d2fe;padding:5px 12px;border-radius:8px;font-size:0.75rem;font-weight:700;cursor:pointer;">Pay Now</button>'
                        }
                    </td>
                </tr>`).join('');
        } catch(e) {
            console.error('[loadTeacherTable]', e);
            const body = document.getElementById('sal-table-body');
            if (body) body.innerHTML = '<tr><td colspan="7" style="padding:20px;text-align:center;color:#dc2626;">Error: ' + e.message + '</td></tr>';
        }
    }

    // =========================================================================
    // MASS PAY WIZARD
    // =========================================================================
    window._payrollWizardState = {};

    function openMassPayWizard(payAll = true) {
        const cache = window._payrollTeacherCache;
        if (!cache) { toast('Macallimiinta ma soo degin. Reload.', 'error'); return; }
        const eligible = payAll
            ? cache.teachers.filter(t => !t.alreadyPaid)
            : [...document.querySelectorAll('.teacher-chk:checked')].map(chk => ({
                id: chk.dataset.id,
                name: decodeURIComponent(chk.dataset.name),
                salary: parseFloat(chk.dataset.salary),
                phone: chk.dataset.phone,
                position: decodeURIComponent(chk.dataset.position||'Teacher')
              }));

        if (!eligible.length) { toast('Ma jiraan macallimiin la bixin karo ama la doortay.', 'error'); return; }

        const monthEl = document.getElementById('sal-month');
        const yearEl = document.getElementById('sal-year');
        const month = monthEl ? monthEl.value : currentMonth();
        const year  = yearEl ? yearEl.value : currentYear();
        const totalAmount = eligible.reduce((s,t) => s + parseFloat(t.salary||0), 0);

        window._payrollWizardState = { step: 1, eligible, month, year, totalAmount, paymentNumber:'', paymentMethod:'evc_plus', batchId:null };
        renderWizardModal();
    }

    function renderWizardModal() {
        const existing = document.getElementById('payroll-wizard-overlay');
        if (existing) existing.remove();

        const s = window._payrollWizardState;
        const overlay = document.createElement('div');
        overlay.id = 'payroll-wizard-overlay';
        overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;z-index:9999;padding:20px;backdrop-filter:blur(4px);';
        overlay.innerHTML = `
        <div style="background:white;border-radius:22px;max-width:620px;width:100%;max-height:92vh;overflow-y:auto;box-shadow:0 25px 60px rgba(0,0,0,0.3);">
            <div style="background:linear-gradient(135deg,#312e81,#4f46e5);border-radius:22px 22px 0 0;padding:24px 28px;color:white;">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                    <div>
                        <h2 style="margin:0;font-size:1.2rem;font-weight:900;">💰 Mass Teacher Salary Payment</h2>
                        <p style="margin:4px 0 0;opacity:0.75;font-size:0.82rem;">${s.month} ${s.year}</p>
                    </div>
                    <button onclick="document.getElementById('payroll-wizard-overlay').remove()" style="background:rgba(255,255,255,0.15);color:white;border:none;width:36px;height:36px;border-radius:50%;font-size:1.2rem;cursor:pointer;">&times;</button>
                </div>
                <div style="display:flex;gap:8px;margin-top:16px;">
                    ${[1,2,3].map(n => '<div style="flex:1;height:4px;border-radius:4px;background:' + (n<=s.step?'white':'rgba(255,255,255,0.3)') + '"></div>').join('')}
                </div>
                <div style="display:flex;justify-content:space-between;margin-top:6px;font-size:0.72rem;opacity:0.75;">
                    <span>1. Xaqiiji</span><span>2. Nambarka</span><span>3. PIN & Submit</span>
                </div>
            </div>

            <div id="wizard-body" style="padding:24px 28px;">
                ${renderWizardStep(s)}
            </div>
        </div>`;
        document.body.appendChild(overlay);
    }

    function renderWizardStep(s) {
        if (s.step === 1) {
            const alreadyPaid = (window._payrollTeacherCache?.teachers||[]).filter(t=>t.alreadyPaid);
            return `
            <h3 style="margin:0 0 16px;font-size:1rem;font-weight:800;color:#0f172a;">Xaqiiji Macallimiinta la Bixinayo</h3>
            <div style="background:#f8fafc;border-radius:12px;padding:16px;margin-bottom:18px;">
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px;">
                    <div style="text-align:center;"><div style="font-size:0.72rem;color:#64748b;font-weight:700;text-transform:uppercase;">TOTAL TEACHERS</div><div style="font-size:2rem;font-weight:900;color:#4f46e5;">${s.eligible.length}</div></div>
                    <div style="text-align:center;"><div style="font-size:0.72rem;color:#64748b;font-weight:700;text-transform:uppercase;">TOTAL SALARY</div><div style="font-size:2rem;font-weight:900;color:#059669;">${fmt(s.totalAmount)}</div></div>
                </div>
                <div style="max-height:200px;overflow-y:auto;border-top:1px solid #e2e8f0;padding-top:12px;">
                    ${s.eligible.map(t => `
                    <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #f1f5f9;">
                        <div><div style="font-weight:700;font-size:0.85rem;color:#0f172a;">${t.name}</div><div style="font-size:0.75rem;color:#64748b;">${t.position||'Teacher'} • ${t.phone||'No phone'}</div></div>
                        <div style="font-weight:800;color:#0f172a;">${fmt(t.salary)}</div>
                    </div>`).join('')}
                </div>
                ${alreadyPaid.length ? '<div style="margin-top:10px;padding:10px 12px;background:#fef3c7;border-radius:8px;font-size:0.8rem;color:#92400e;"><i class="fas fa-info-circle"></i> <strong>' + alreadyPaid.length + ' macallimiin</strong> hore ayaa la siiyay mushaharka bishan — ka dhigi waa laga reebay.</div>' : ''}
            </div>
            <div style="display:flex;justify-content:flex-end;gap:10px;">
                <button onclick="document.getElementById('payroll-wizard-overlay').remove()" style="background:#f1f5f9;color:#475569;border:none;padding:12px 20px;border-radius:10px;font-weight:700;cursor:pointer;">Ka noqo</button>
                <button onclick="PayrollModule.wizardNext()" style="background:linear-gradient(135deg,#4f46e5,#7c3aed);color:white;border:none;padding:12px 24px;border-radius:10px;font-weight:800;cursor:pointer;">Xigta: Nambarka <i class="fas fa-arrow-right"></i></button>
            </div>`;
        }

        if (s.step === 2) {
            return `
            <h3 style="margin:0 0 6px;font-size:1rem;font-weight:800;color:#0f172a;">Geli Nambarka Lacag-bixinta</h3>
            <p style="color:#64748b;font-size:0.82rem;margin:0 0 20px;">Nambarkaan lacagta laga bixinayaa. E.g. +252615123456</p>
            <div style="background:#f8fafc;border-radius:12px;padding:16px;margin-bottom:20px;display:flex;justify-content:space-between;">
                <div><div style="font-size:0.72rem;color:#64748b;text-transform:uppercase;font-weight:700;">Teachers</div><div style="font-size:1.5rem;font-weight:900;color:#4f46e5;">${s.eligible.length}</div></div>
                <div><div style="font-size:0.72rem;color:#64748b;text-transform:uppercase;font-weight:700;">Total</div><div style="font-size:1.5rem;font-weight:900;color:#059669;">${fmt(s.totalAmount)}</div></div>
            </div>
            <div style="margin-bottom:16px;">
                <label style="font-weight:700;color:#0f172a;font-size:0.85rem;display:block;margin-bottom:8px;">💳 Habka Lacag-bixinta</label>
                <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;" id="method-grid">
                    ${['evc_plus','zaad','sahal','cash','bank'].map(m => `
                    <label style="display:flex;align-items:center;gap:8px;padding:10px;border-radius:10px;border:2px solid ${s.paymentMethod===m?'#4f46e5':'#e2e8f0'};cursor:pointer;font-size:0.8rem;font-weight:700;background:${s.paymentMethod===m?'#eef2ff':'white'};"><input type="radio" name="pm" value="${m}" ${s.paymentMethod===m?'checked':''} onchange="window._payrollWizardState.paymentMethod=this.value;"> ${m.replace('_',' ').toUpperCase()}</label>`).join('')}
                </div>
            </div>
            <div style="margin-bottom:20px;">
                <label style="font-weight:700;color:#0f172a;font-size:0.85rem;display:block;margin-bottom:8px;">📱 Nambarka Lacag-bixinta (Sender)</label>
                <input id="wizard-pay-number" type="tel" placeholder="+252615xxxxxx" value="${s.paymentNumber}" style="width:100%;box-sizing:border-box;padding:12px 16px;border:2px solid #e2e8f0;border-radius:10px;font-size:0.95rem;font-weight:700;color:#0f172a;" oninput="window._payrollWizardState.paymentNumber=this.value;">
            </div>
            <div style="display:flex;justify-content:space-between;gap:10px;">
                <button onclick="window._payrollWizardState.step=1;PayrollModule.renderWizardModal()" style="background:#f1f5f9;color:#475569;border:none;padding:12px 20px;border-radius:10px;font-weight:700;cursor:pointer;"><i class="fas fa-arrow-left"></i> Ka noqo</button>
                <button onclick="PayrollModule.wizardNext()" style="background:linear-gradient(135deg,#4f46e5,#7c3aed);color:white;border:none;padding:12px 24px;border-radius:10px;font-weight:800;cursor:pointer;">Xigta: PIN <i class="fas fa-arrow-right"></i></button>
            </div>`;
        }

        if (s.step === 3) {
            return `
            <h3 style="margin:0 0 6px;font-size:1rem;font-weight:800;color:#0f172a;">Xaqiiji & PIN</h3>
            <p style="color:#64748b;font-size:0.82rem;margin:0 0 16px;">Geli PIN-kaaga si aad u oggolaato lacag-bixinta.</p>
            <div style="background:#f8fafc;border-radius:14px;padding:18px;margin-bottom:20px;">
                <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;text-align:center;">
                    <div><div style="font-size:0.7rem;color:#64748b;text-transform:uppercase;font-weight:700;">Teachers</div><div style="font-size:1.5rem;font-weight:900;color:#4f46e5;">${s.eligible.length}</div></div>
                    <div><div style="font-size:0.7rem;color:#64748b;text-transform:uppercase;font-weight:700;">Total Amount</div><div style="font-size:1.3rem;font-weight:900;color:#059669;">${fmt(s.totalAmount)}</div></div>
                    <div><div style="font-size:0.7rem;color:#64748b;text-transform:uppercase;font-weight:700;">Nambarka</div><div style="font-size:0.95rem;font-weight:800;color:#0f172a;">${s.paymentNumber||'—'}</div></div>
                </div>
            </div>
            <div style="margin-bottom:20px;">
                <label style="font-weight:800;color:#0f172a;font-size:0.9rem;display:block;margin-bottom:10px;"><i class="fas fa-lock" style="color:#4f46e5;"></i> PIN (4-8 lambar)</label>
                <input id="wizard-pin" type="password" inputmode="numeric" maxlength="8" placeholder="••••" style="width:100%;box-sizing:border-box;padding:14px 16px;border:2px solid #e2e8f0;border-radius:10px;font-size:1.5rem;letter-spacing:6px;text-align:center;font-weight:900;color:#0f172a;">
                <p style="font-size:0.75rem;color:#94a3b8;margin:8px 0 0;text-align:center;"><i class="fas fa-shield-alt"></i> PIN-ka kuma kaydsana database-ka.</p>
            </div>
            <div id="wizard-error" style="display:none;padding:10px 14px;background:#fef2f2;border-radius:8px;color:#b91c1c;font-size:0.83rem;font-weight:700;margin-bottom:14px;"></div>
            <div style="display:flex;justify-content:space-between;gap:10px;">
                <button onclick="window._payrollWizardState.step=2;PayrollModule.renderWizardModal()" style="background:#f1f5f9;color:#475569;border:none;padding:12px 20px;border-radius:10px;font-weight:700;cursor:pointer;"><i class="fas fa-arrow-left"></i> Ka noqo</button>
                <button id="wizard-submit-btn" onclick="PayrollModule.wizardSubmit()" style="background:linear-gradient(135deg,#059669,#10b981);color:white;border:none;padding:12px 28px;border-radius:10px;font-weight:900;cursor:pointer;font-size:1rem;"><i class="fas fa-paper-plane"></i> SUBMIT PAYMENT</button>
            </div>`;
        }

        if (s.step === 4) {
            const ok = s.result && s.result.success;
            return `
            <div style="text-align:center;padding:20px 0;">
                <div style="font-size:4rem;margin-bottom:16px;">${ok ? '✅' : '❌'}</div>
                <h2 style="margin:0 0 8px;font-weight:900;color:${ok?'#059669':'#dc2626'};">${ok ? 'Batch Waa La Abuuray!' : 'Waa Ku Dhacday Khalad'}</h2>
                <p style="color:#64748b;margin:0 0 16px;">${s.result?.message || ''}</p>
                ${ok ? `
                <div style="background:#ecfdf5;border-radius:12px;padding:16px;margin-bottom:20px;text-align:left;">
                    <div style="font-weight:800;color:#065f46;margin-bottom:8px;font-size:0.9rem;">📋 Batch Details</div>
                    <div style="display:grid;gap:8px;font-size:0.85rem;">
                        <div style="display:flex;justify-content:space-between;"><span style="color:#64748b;">Batch ID:</span><span style="font-weight:800;color:#0f172a;">${s.result.batchId}</span></div>
                        <div style="display:flex;justify-content:space-between;"><span style="color:#64748b;">Teachers:</span><span style="font-weight:800;color:#0f172a;">${s.result.totalRecipients}</span></div>
                        <div style="display:flex;justify-content:space-between;"><span style="color:#64748b;">Total Amount:</span><span style="font-weight:800;color:#059669;">${fmt(s.result.totalAmount)}</span></div>
                        <div style="display:flex;justify-content:space-between;"><span style="color:#64748b;">Status:</span>${badge('PENDING_PROVIDER')}</div>
                    </div>
                </div>
                <div style="background:#fef3c7;border-radius:10px;padding:12px 14px;margin-bottom:20px;font-size:0.82rem;color:#92400e;text-align:left;">
                    <i class="fas fa-info-circle"></i> <strong>PENDING_PROVIDER:</strong> Lacagta waxay sugaysaa xaqiijinta payment provider-ka.
                </div>` : `
                <div style="background:#fef2f2;border-radius:12px;padding:16px;margin-bottom:20px;text-align:left;">
                    <div style="color:#dc2626;font-weight:700;font-size:0.85rem;">${s.result?.error || 'Khalad la\'aan bayaanka'}</div>
                </div>`}
                <div style="display:flex;gap:10px;justify-content:center;">
                    <button onclick="document.getElementById('payroll-wizard-overlay').remove();App.switchView('finance-salaries');" style="background:#f1f5f9;color:#475569;border:none;padding:12px 20px;border-radius:10px;font-weight:700;cursor:pointer;">Xir</button>
                    ${ok ? '<button onclick="document.getElementById(\'payroll-wizard-overlay\').remove();App.switchView(\'finance-history\');" style="background:linear-gradient(135deg,#4f46e5,#7c3aed);color:white;border:none;padding:12px 20px;border-radius:10px;font-weight:800;cursor:pointer;">View History</button>' : ''}
                </div>
            </div>`;
        }
        return '';
    }

    async function wizardNext() {
        const s = window._payrollWizardState;
        if (s.step === 2) {
            const numEl = document.getElementById('wizard-pay-number');
            if (numEl) s.paymentNumber = numEl.value.trim();
            const methodEl = document.querySelector('input[name="pm"]:checked');
            if (methodEl) s.paymentMethod = methodEl.value;
            const pn = s.paymentNumber.replace(/\s/g,'');
            if (!pn || !/^\+?[0-9]{7,15}$/.test(pn)) { toast('Geli nambarka lacag-bixinta oo sax ah.', 'error'); return; }
        }
        s.step++;
        renderWizardModal();
    }

    async function wizardSubmit() {
        const s = window._payrollWizardState;
        const pinEl = document.getElementById('wizard-pin');
        const errEl = document.getElementById('wizard-error');
        const btn   = document.getElementById('wizard-submit-btn');
        const pin   = pinEl ? pinEl.value.trim() : '';
        if (!pin || !/^\d{4,8}$/.test(pin)) {
            if (errEl) { errEl.style.display='block'; errEl.textContent='PIN waa inuu yahay 4-8 lambar oo numerical ah.'; }
            return;
        }
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting...'; }

        try {
            const batchPrep = await apiFetch('/batch', 'POST', {
                month: s.month, year: parseInt(s.year, 10),
                teacherIds: s.eligible.map(t => t.id),
                paymentNumber: s.paymentNumber,
                paymentMethod: s.paymentMethod
            });

            if (!batchPrep.batchId) throw new Error(batchPrep.error || 'Batch preparation failed');

            const result = await apiFetch('/batch/' + batchPrep.batchId + '/confirm', 'POST', {
                month: s.month, year: parseInt(s.year, 10),
                eligible: batchPrep.eligible,
                totalAmount: batchPrep.totalAmount,
                paymentNumber: s.paymentNumber,
                paymentMethod: s.paymentMethod,
                pinProvided: pin
            });

            s.result = result;
            s.step = 4;
            renderWizardModal();
        } catch(e) {
            s.result = { success: false, error: e.message };
            s.step = 4;
            renderWizardModal();
        }
    }

    // =========================================================================
    // VIEW 3: MONEY IN — COLLECTIONS
    // =========================================================================
    function renderCollections() {
        const month = currentMonth(); const year = currentYear();
        setTimeout(() => loadCollections(month, year), 100);
        return `
        <div style="padding:24px;font-family:'Inter',sans-serif;">
            <div style="background:linear-gradient(135deg,#064e3b,#059669);border-radius:18px;padding:24px;color:white;margin-bottom:24px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:16px;">
                <div>
                    <h1 style="margin:0;font-size:1.5rem;font-weight:900;">💰 LACAGTA BISHAN LA QABTAY</h1>
                    <p style="margin:4px 0 0;opacity:0.75;font-size:0.85rem;">Dhammaan lacagaha School-ku qabtay — Fees, Registration, Imtixaan, Transport</p>
                </div>
                <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
                    <select id="col-month" onchange="PayrollModule.loadCollectionsUI()" style="background:rgba(255,255,255,0.15);color:white;border:1px solid rgba(255,255,255,0.3);border-radius:10px;padding:8px 14px;cursor:pointer;">
                        ${MONTHS.map(m => '<option value="' + m + '" ' + (m===month?'selected':'') + '>' + m + '</option>').join('')}
                    </select>
                    <select id="col-year" onchange="PayrollModule.loadCollectionsUI()" style="background:rgba(255,255,255,0.15);color:white;border:1px solid rgba(255,255,255,0.3);border-radius:10px;padding:8px 14px;cursor:pointer;">
                        ${[year-1,year,year+1].map(y => '<option value="' + y + '" ' + (y===year?'selected':'') + '>' + y + '</option>').join('')}
                    </select>
                </div>
            </div>

            <!-- Summary Cards -->
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px;margin-bottom:22px;">
                <div style="background:white;border-radius:14px;padding:18px;border:2px solid #a7f3d0;text-align:center;"><div style="font-size:0.72rem;color:#065f46;font-weight:700;text-transform:uppercase;">Total Collected</div><div id="col-total" style="font-size:1.7rem;font-weight:900;color:#059669;">—</div></div>
                <div style="background:white;border-radius:14px;padding:18px;border:1px solid #e2e8f0;text-align:center;"><div style="font-size:0.72rem;color:#475569;font-weight:700;text-transform:uppercase;">Transactions</div><div id="col-count" style="font-size:1.7rem;font-weight:900;color:#0f172a;">—</div></div>
            </div>

            <div id="col-summary-cards" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:22px;"></div>

            <div style="background:white;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.06);">
                <div style="overflow-x:auto;">
                    <table style="width:100%;border-collapse:collapse;font-size:0.83rem;">
                        <thead style="background:#f8fafc;"><tr>
                            <th style="padding:12px 16px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Date</th>
                            <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Arday / Magaca</th>
                            <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Fee Type</th>
                            <th style="padding:12px;text-align:right;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Xadhig</th>
                            <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Habka</th>
                            <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Receipt</th>
                        </tr></thead>
                        <tbody id="col-table-body"><tr><td colspan="6" style="padding:30px;text-align:center;color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i></td></tr></tbody>
                    </table>
                </div>
            </div>
        </div>`;
    }

    async function loadCollections(month, year) {
        try {
            const d = await apiFetch('/collections?month=' + month + '&year=' + year);
            const totEl = document.getElementById('col-total');
            const cntEl = document.getElementById('col-count');
            if (totEl) totEl.textContent = fmt(d.totalCollected);
            if (cntEl) cntEl.textContent = d.collections ? d.collections.length : 0;

            const summaryCards = document.getElementById('col-summary-cards');
            if (summaryCards && d.summary && d.summary.length) {
                summaryCards.innerHTML = d.summary.map(s => `
                    <div style="background:#f8fafc;border-radius:12px;padding:14px;border:1px solid #e2e8f0;">
                        <div style="font-size:0.72rem;color:#64748b;font-weight:700;text-transform:uppercase;margin-bottom:4px;">${s.fee_type}</div>
                        <div style="font-size:1.3rem;font-weight:900;color:#059669;">${fmt(s.total)}</div>
                        <div style="font-size:0.75rem;color:#94a3b8;">${s.cnt} transactions</div>
                    </div>`).join('');
            }

            const tbody = document.getElementById('col-table-body');
            if (tbody) {
                if (!d.collections || !d.collections.length) {
                    tbody.innerHTML = '<tr><td colspan="6" style="padding:30px;text-align:center;color:#94a3b8;">Wali wax collection ah ma jiraan bishan.</td></tr>';
                } else {
                    tbody.innerHTML = d.collections.map(c => `<tr style="border-bottom:1px solid #f1f5f9;">
                        <td style="padding:12px 16px;color:#64748b;font-size:0.78rem;white-space:nowrap;">${new Date(c.collected_at).toLocaleDateString()}</td>
                        <td style="padding:12px;"><div style="font-weight:700;color:#0f172a;">${c.student_name||'—'}</div><div style="font-size:0.72rem;color:#94a3b8;">${c.class_name||''}</div></td>
                        <td style="padding:12px;"><span style="background:#e0f2fe;color:#0369a1;padding:3px 8px;border-radius:8px;font-size:0.75rem;font-weight:700;">${c.fee_type}</span></td>
                        <td style="padding:12px;text-align:right;font-weight:800;color:#059669;">${fmt(c.amount)}</td>
                        <td style="padding:12px;color:#475569;font-size:0.8rem;">${(c.payment_method||'cash').replace('_',' ').toUpperCase()}</td>
                        <td style="padding:12px;font-size:0.75rem;color:#64748b;">${c.receipt_number||'—'}</td>
                    </tr>`).join('');
                }
            }
        } catch(e) {
            console.error('[loadCollections]', e);
            const tbody = document.getElementById('col-table-body');
            if (tbody) tbody.innerHTML = '<tr><td colspan="6" style="padding:20px;text-align:center;color:#dc2626;">Error: ' + e.message + '</td></tr>';
        }
    }

    // =========================================================================
    // VIEW 4: PAYMENT HISTORY
    // =========================================================================
    function renderHistory() {
        const month = currentMonth(); const year = currentYear();
        setTimeout(() => loadHistory(month, year), 100);
        return `
        <div style="padding:24px;font-family:'Inter',sans-serif;">
            <div style="background:linear-gradient(135deg,#0c1445,#1e3a5f);border-radius:18px;padding:24px;color:white;margin-bottom:24px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:16px;">
                <div>
                    <h1 style="margin:0;font-size:1.5rem;font-weight:900;">💸 LACAGTA BISHAN LA BIXIYEY</h1>
                    <p style="margin:4px 0 0;opacity:0.75;">Mushaaraad + kharashyo + dhammaan lacag-bixinta</p>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <select id="his-month" onchange="PayrollModule.loadHistoryUI()" style="background:rgba(255,255,255,0.15);color:white;border:1px solid rgba(255,255,255,0.3);border-radius:10px;padding:8px 12px;cursor:pointer;">
                        ${MONTHS.map(m => '<option value="' + m + '" ' + (m===month?'selected':'') + '>' + m + '</option>').join('')}
                    </select>
                    <select id="his-year" onchange="PayrollModule.loadHistoryUI()" style="background:rgba(255,255,255,0.15);color:white;border:1px solid rgba(255,255,255,0.3);border-radius:10px;padding:8px 12px;cursor:pointer;">
                        ${[year-1,year,year+1].map(y => '<option value="' + y + '" ' + (y===year?'selected':'') + '>' + y + '</option>').join('')}
                    </select>
                    <select id="his-type" onchange="PayrollModule.loadHistoryUI()" style="background:rgba(255,255,255,0.15);color:white;border:1px solid rgba(255,255,255,0.3);border-radius:10px;padding:8px 12px;cursor:pointer;">
                        <option value="">All Types</option>
                        <option value="SALARY">Salary Only</option>
                        <option value="COLLECTION">Collections Only</option>
                    </select>
                </div>
            </div>

            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:14px;margin-bottom:22px;">
                <div style="background:white;border-radius:14px;padding:16px;border:1px solid #e2e8f0;text-align:center;"><div style="font-size:0.7rem;color:#64748b;font-weight:700;text-transform:uppercase;">Total Paid (Salary)</div><div id="his-salary-total" style="font-size:1.4rem;font-weight:900;color:#dc2626;">—</div></div>
                <div style="background:white;border-radius:14px;padding:16px;border:1px solid #e2e8f0;text-align:center;"><div style="font-size:0.7rem;color:#64748b;font-weight:700;text-transform:uppercase;">Teachers Paid</div><div id="his-teacher-cnt" style="font-size:1.4rem;font-weight:900;color:#4f46e5;">—</div></div>
                <div style="background:white;border-radius:14px;padding:16px;border:1px solid #e2e8f0;text-align:center;"><div style="font-size:0.7rem;color:#64748b;font-weight:700;text-transform:uppercase;">Pending Provider</div><div id="his-pending-cnt" style="font-size:1.4rem;font-weight:900;color:#f59e0b;">—</div></div>
                <div style="background:white;border-radius:14px;padding:16px;border:1px solid #e2e8f0;text-align:center;"><div style="font-size:0.7rem;color:#64748b;font-weight:700;text-transform:uppercase;">Failed</div><div id="his-failed-cnt" style="font-size:1.4rem;font-weight:900;color:#dc2626;">—</div></div>
            </div>

            <div style="display:flex;gap:4px;margin-bottom:16px;background:#f1f5f9;padding:4px;border-radius:12px;width:fit-content;">
                <button id="his-tab-salary" onclick="PayrollModule.switchHistoryTab('salary')" style="padding:8px 20px;border-radius:10px;border:none;font-weight:800;font-size:0.85rem;cursor:pointer;background:#4f46e5;color:white;">💵 Mushaaraad</button>
                <button id="his-tab-collection" onclick="PayrollModule.switchHistoryTab('collection')" style="padding:8px 20px;border-radius:10px;border:none;font-weight:800;font-size:0.85rem;cursor:pointer;background:transparent;color:#64748b;">💰 Collections</button>
            </div>

            <div id="his-salary-panel" style="background:white;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.06);">
                <div style="overflow-x:auto;">
                    <table style="width:100%;border-collapse:collapse;font-size:0.83rem;">
                        <thead style="background:#f8fafc;"><tr>
                            <th style="padding:12px 16px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Macallinka</th>
                            <th style="padding:12px;text-align:right;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Mushahaar</th>
                            <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Nambarka</th>
                            <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Batch</th>
                            <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Taariikh</th>
                            <th style="padding:12px;text-align:center;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Xaaladda</th>
                        </tr></thead>
                        <tbody id="his-salary-body"><tr><td colspan="6" style="padding:30px;text-align:center;color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i></td></tr></tbody>
                    </table>
                </div>
            </div>
            <div id="his-collection-panel" style="display:none;background:white;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.06);">
                <div style="overflow-x:auto;">
                    <table style="width:100%;border-collapse:collapse;font-size:0.83rem;">
                        <thead style="background:#f8fafc;"><tr>
                            <th style="padding:12px 16px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Arday</th>
                            <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Fee Type</th>
                            <th style="padding:12px;text-align:right;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Xadhig</th>
                            <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Habka</th>
                            <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Taariikh</th>
                        </tr></thead>
                        <tbody id="his-collection-body"><tr><td colspan="5" style="padding:30px;text-align:center;color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i></td></tr></tbody>
                    </table>
                </div>
            </div>
        </div>`;
    }

    async function loadHistory(month, year) {
        try {
            const typeEl = document.getElementById('his-type');
            const type = typeEl ? typeEl.value : '';
            const d = await apiFetch('/history?month=' + month + '&year=' + year + (type?'&type='+type:''));
            const sal = d.salaryPayments||[];
            const col = d.collections||[];

            const totalSalary = sal.reduce((s,p)=>s+parseFloat(p.salary_amount||0),0);
            const teacherCnt  = sal.length;
            const pendingCnt  = sal.filter(p=>p.status==='PENDING_PROVIDER').length;
            const failedCnt   = sal.filter(p=>p.status==='FAILED').length;

            const setStat = (id, val) => { const el=document.getElementById(id); if(el) el.textContent=val; };
            setStat('his-salary-total', fmt(totalSalary));
            setStat('his-teacher-cnt', teacherCnt);
            setStat('his-pending-cnt', pendingCnt);
            setStat('his-failed-cnt', failedCnt);

            const salBody = document.getElementById('his-salary-body');
            if (salBody) {
                salBody.innerHTML = sal.length ? sal.map(p => `<tr style="border-bottom:1px solid #f1f5f9;">
                    <td style="padding:12px 16px;"><div style="font-weight:700;color:#0f172a;">${p.teacher_name}</div><div style="font-size:0.72rem;color:#94a3b8;">${p.position||''}</div></td>
                    <td style="padding:12px;text-align:right;font-weight:800;color:#0f172a;">${fmt(p.salary_amount)}</td>
                    <td style="padding:12px;color:#475569;font-size:0.8rem;">${p.payment_number||'—'}</td>
                    <td style="padding:12px;font-size:0.78rem;"><a href="#" onclick="App.switchView('finance-batch-detail',{batchId:'${p.batch_id}'});return false;" style="color:#4f46e5;font-weight:700;text-decoration:none;">${p.batch_id||'—'}</a></td>
                    <td style="padding:12px;color:#64748b;font-size:0.78rem;">${p.created_at?new Date(p.created_at).toLocaleString():'—'}</td>
                    <td style="padding:12px;text-align:center;">${badge(p.status)}</td>
                </tr>`).join('') : '<tr><td colspan="6" style="padding:30px;text-align:center;color:#94a3b8;">Wali wax salary payment ah ma jiraan.</td></tr>';
            }
            const colBody = document.getElementById('his-collection-body');
            if (colBody) {
                colBody.innerHTML = col.length ? col.map(c => `<tr style="border-bottom:1px solid #f1f5f9;">
                    <td style="padding:12px 16px;font-weight:700;color:#0f172a;">${c.student_name||'—'}</td>
                    <td style="padding:12px;"><span style="background:#e0f2fe;color:#0369a1;padding:3px 8px;border-radius:8px;font-size:0.75rem;font-weight:700;">${c.fee_type}</span></td>
                    <td style="padding:12px;text-align:right;font-weight:800;color:#059669;">${fmt(c.amount)}</td>
                    <td style="padding:12px;color:#475569;font-size:0.8rem;">${(c.payment_method||'cash').toUpperCase()}</td>
                    <td style="padding:12px;color:#64748b;font-size:0.78rem;">${c.collected_at?new Date(c.collected_at).toLocaleString():'—'}</td>
                </tr>`).join('') : '<tr><td colspan="5" style="padding:30px;text-align:center;color:#94a3b8;">Wali wax collection ah ma jiraan.</td></tr>';
            }
        } catch(e) {
            console.error('[loadHistory]', e);
        }
    }

    // =========================================================================
    // VIEW 5: BATCH DETAIL
    // =========================================================================
    function renderBatchDetail(params) {
        const batchId = params ? params.batchId : null;
        if (!batchId) return '<div style="padding:24px;color:#dc2626;">No batch ID provided.</div>';
        setTimeout(() => loadBatchDetail(batchId), 100);
        return `
        <div style="padding:24px;font-family:'Inter',sans-serif;">
            <div style="display:flex;align-items:center;gap:12px;margin-bottom:22px;">
                <button onclick="App.switchView('finance-history')" style="background:#f1f5f9;color:#475569;border:none;padding:10px 16px;border-radius:10px;font-weight:700;cursor:pointer;display:flex;align-items:center;gap:6px;"><i class="fas fa-arrow-left"></i> Back</button>
                <h2 style="margin:0;font-size:1.2rem;font-weight:900;color:#0f172a;">Batch Detail: <span style="color:#4f46e5;">${batchId}</span></h2>
            </div>
            <div id="batch-detail-wrap"><p style="color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i> Loading...</p></div>
        </div>`;
    }

    async function loadBatchDetail(batchId) {
        try {
            const d = await apiFetch('/batch/' + batchId);
            const b = d.batch; const pays = d.payments||[];
            const wrap = document.getElementById('batch-detail-wrap');
            if (!wrap) return;
            wrap.innerHTML = `
                <div style="background:white;border-radius:16px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,0.06);margin-bottom:20px;">
                    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:16px;margin-bottom:20px;">
                        <div><div style="font-size:0.7rem;color:#64748b;font-weight:700;text-transform:uppercase;">Batch ID</div><div style="font-weight:900;color:#4f46e5;">${b.id}</div></div>
                        <div><div style="font-size:0.7rem;color:#64748b;font-weight:700;text-transform:uppercase;">Period</div><div style="font-weight:800;color:#0f172a;">${b.month} ${b.year}</div></div>
                        <div><div style="font-size:0.7rem;color:#64748b;font-weight:700;text-transform:uppercase;">Teachers</div><div style="font-weight:800;color:#0f172a;">${b.total_recipients}</div></div>
                        <div><div style="font-size:0.7rem;color:#64748b;font-weight:700;text-transform:uppercase;">Total Amount</div><div style="font-weight:900;color:#059669;">${fmt(b.total_amount)}</div></div>
                        <div><div style="font-size:0.7rem;color:#64748b;font-weight:700;text-transform:uppercase;">Nambarka</div><div style="font-weight:800;color:#0f172a;">${b.payment_number||'—'}</div></div>
                        <div><div style="font-size:0.7rem;color:#64748b;font-weight:700;text-transform:uppercase;">Status</div>${badge(b.status)}</div>
                        <div><div style="font-size:0.7rem;color:#64748b;font-weight:700;text-transform:uppercase;">Processed By</div><div style="font-weight:700;color:#0f172a;">${b.processed_by} (${b.processed_by_role||''})</div></div>
                        <div><div style="font-size:0.7rem;color:#64748b;font-weight:700;text-transform:uppercase;">Created At</div><div style="font-size:0.8rem;color:#64748b;">${b.created_at?new Date(b.created_at).toLocaleString():'—'}</div></div>
                    </div>
                    ${(b.status==='FAILED'||pays.some(p=>p.status==='FAILED')) ? '<button onclick="PayrollModule.retryBatch(\'' + b.id + '\')" style="background:#fee2e2;color:#b91c1c;border:1px solid #fca5a5;padding:10px 18px;border-radius:10px;font-weight:800;cursor:pointer;margin-top:8px;"><i class="fas fa-redo"></i> Retry Failed Payments</button>' : ''}
                </div>
                <div style="background:white;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.06);">
                    <div style="padding:16px 20px;border-bottom:1px solid #f1f5f9;"><h3 style="margin:0;font-size:0.95rem;font-weight:900;color:#0f172a;">Recipients (${pays.length})</h3></div>
                    <div style="overflow-x:auto;">
                        <table style="width:100%;border-collapse:collapse;font-size:0.83rem;">
                            <thead style="background:#f8fafc;"><tr>
                                <th style="padding:12px 16px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Macallinka</th>
                                <th style="padding:12px;text-align:right;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Mushahaar</th>
                                <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Nambarka</th>
                                <th style="padding:12px;text-align:center;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Xaaladda</th>
                            </tr></thead>
                            <tbody>${pays.map(p => `<tr style="border-bottom:1px solid #f1f5f9;">
                                <td style="padding:12px 16px;"><div style="font-weight:700;color:#0f172a;">${p.teacher_name}</div><div style="font-size:0.72rem;color:#94a3b8;">${p.position||''}</div></td>
                                <td style="padding:12px;text-align:right;font-weight:800;color:#0f172a;">${fmt(p.salary_amount)}</td>
                                <td style="padding:12px;color:#475569;font-size:0.8rem;">${p.payment_number||'—'}</td>
                                <td style="padding:12px;text-align:center;">${badge(p.status)}</td>
                            </tr>`).join('')}</tbody>
                        </table>
                    </div>
                </div>`;
        } catch(e) {
            const wrap = document.getElementById('batch-detail-wrap');
            if (wrap) wrap.innerHTML = '<div style="color:#dc2626;padding:20px;">Error: ' + e.message + '</div>';
        }
    }

    // =========================================================================
    // VIEW 6: PAYROLL SETTINGS (SuperAdmin)
    // =========================================================================
    function renderPayrollSettings() {
        setTimeout(() => loadPayrollSettings(), 100);
        return `
        <div style="padding:24px;font-family:'Inter',sans-serif;">
            <div style="background:linear-gradient(135deg,#1e1b4b,#312e81);border-radius:18px;padding:24px;color:white;margin-bottom:24px;">
                <h1 style="margin:0;font-size:1.4rem;font-weight:900;">⚙️ Payroll Settings</h1>
                <p style="margin:4px 0 0;opacity:0.7;font-size:0.85rem;">SuperAdmin Controls: Xaddida, oggolow, ama xir payroll-ka iskuulka</p>
            </div>
            <div id="payroll-settings-form-wrap">
                <div style="background:white;border-radius:16px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,0.06);">
                    <p style="color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i> Loading settings...</p>
                </div>
            </div>
        </div>`;
    }

    async function loadPayrollSettings() {
        const wrap = document.getElementById('payroll-settings-form-wrap');
        if (!wrap) return;
        try {
            const d = await apiFetch('/settings');
            const s = d.settings || {};
            wrap.innerHTML = `
            <form onsubmit="PayrollModule.savePayrollSettings(event)" style="display:grid;gap:20px;">
                <div style="background:white;border-radius:16px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,0.06);">
                    <h3 style="margin:0 0 18px;font-size:0.95rem;font-weight:800;color:#0f172a;">🔒 Security & Access</h3>
                    <div style="display:grid;gap:14px;">
                        <label style="display:flex;align-items:center;gap:12px;padding:14px;border-radius:12px;border:2px solid #e2e8f0;cursor:pointer;">
                            <input type="checkbox" id="ps-enabled" ${s.is_enabled!==0?'checked':''} style="width:18px;height:18px;accent-color:#4f46e5;">
                            <div><div style="font-weight:800;color:#0f172a;">Payroll Enabled</div><div style="font-size:0.78rem;color:#64748b;">Haddii la xidhay, school admin-ku ma bixin karo mushaaraad.</div></div>
                        </label>
                        <label style="display:flex;align-items:center;gap:12px;padding:14px;border-radius:12px;border:2px solid #e2e8f0;cursor:pointer;">
                            <input type="checkbox" id="ps-require-approval" ${s.require_approval?'checked':''} style="width:18px;height:18px;accent-color:#4f46e5;">
                            <div><div style="font-weight:800;color:#0f172a;">Require SuperAdmin Approval</div><div style="font-size:0.78rem;color:#64748b;">Mass payment-ka wuu sugayaa SuperAdmin oggolaanshaha.</div></div>
                        </label>
                    </div>
                </div>
                <div style="background:white;border-radius:16px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,0.06);">
                    <h3 style="margin:0 0 18px;font-size:0.95rem;font-weight:800;color:#0f172a;">💰 Payment Limits</h3>
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
                        <div>
                            <label style="font-weight:700;font-size:0.82rem;color:#475569;display:block;margin-bottom:6px;">Max Single Payment ($)</label>
                            <input id="ps-max-single" type="number" min="0" step="0.01" placeholder="No limit" value="${s.max_single_payment||''}" style="width:100%;box-sizing:border-box;padding:10px 14px;border:2px solid #e2e8f0;border-radius:10px;font-size:0.9rem;">
                        </div>
                        <div>
                            <label style="font-weight:700;font-size:0.82rem;color:#475569;display:block;margin-bottom:6px;">Max Batch Amount ($)</label>
                            <input id="ps-max-batch" type="number" min="0" step="0.01" placeholder="No limit" value="${s.max_batch_amount||''}" style="width:100%;box-sizing:border-box;padding:10px 14px;border:2px solid #e2e8f0;border-radius:10px;font-size:0.9rem;">
                        </div>
                    </div>
                </div>
                <div style="background:white;border-radius:16px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,0.06);">
                    <h3 style="margin:0 0 18px;font-size:0.95rem;font-weight:800;color:#0f172a;">📅 Salary Schedule</h3>
                    <div>
                        <label style="font-weight:700;font-size:0.82rem;color:#475569;display:block;margin-bottom:6px;">Salary Day (day of month)</label>
                        <input id="ps-salary-day" type="number" min="1" max="31" value="${s.salary_day||25}" style="width:120px;padding:10px 14px;border:2px solid #e2e8f0;border-radius:10px;font-size:0.9rem;">
                    </div>
                </div>
                <div style="background:white;border-radius:16px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,0.06);">
                    <h3 style="margin:0 0 12px;font-size:0.95rem;font-weight:800;color:#0f172a;">📝 Notes</h3>
                    <textarea id="ps-notes" rows="3" placeholder="Faahfaahinta kale..." style="width:100%;box-sizing:border-box;padding:12px 14px;border:2px solid #e2e8f0;border-radius:10px;font-size:0.85rem;resize:vertical;">${s.notes||''}</textarea>
                </div>
                <button type="submit" style="background:linear-gradient(135deg,#4f46e5,#7c3aed);color:white;border:none;padding:14px 28px;border-radius:12px;font-size:1rem;font-weight:800;cursor:pointer;display:flex;align-items:center;gap:8px;justify-content:center;box-shadow:0 4px 12px rgba(79,70,229,0.3);">
                    <i class="fas fa-save"></i> Keydi Settings
                </button>
            </form>`;
        } catch(e) {
            wrap.innerHTML = '<div style="background:white;border-radius:16px;padding:24px;color:#dc2626;">' + e.message + '</div>';
        }
    }

    async function savePayrollSettings(e) {
        e.preventDefault();
        try {
            await apiFetch('/settings', 'POST', {
                isEnabled: document.getElementById('ps-enabled').checked,
                requireApproval: document.getElementById('ps-require-approval').checked,
                maxSinglePayment: parseFloat(document.getElementById('ps-max-single').value) || null,
                maxBatchAmount: parseFloat(document.getElementById('ps-max-batch').value) || null,
                salaryDay: parseInt(document.getElementById('ps-salary-day').value, 10) || 25,
                notes: document.getElementById('ps-notes').value
            });
            toast('✅ Payroll settings waa la keydiiyey!', 'success');
        } catch(e) { toast('Error: ' + e.message, 'error'); }
    }

    function toggleAllChecks(checked) {
        document.querySelectorAll('.teacher-chk:not(:disabled)').forEach(cb => { cb.checked = checked; });
        onCheckChange();
    }

    function onCheckChange() {
        const selected = document.querySelectorAll('.teacher-chk:checked');
        const btn = document.getElementById('btn-pay-selected');
        if (btn) { btn.disabled = selected.length === 0; btn.style.opacity = selected.length > 0 ? '1' : '0.5'; }
    }

    function loadTeacherTableUI() {
        const monthEl = document.getElementById('sal-month');
        const yearEl  = document.getElementById('sal-year');
        const month   = monthEl ? monthEl.value : currentMonth();
        const year    = yearEl ? parseInt(yearEl.value, 10) : currentYear();
        loadTeacherTable(month, year);
    }

    function loadCollectionsUI() {
        const monthEl = document.getElementById('col-month');
        const yearEl  = document.getElementById('col-year');
        const month   = monthEl ? monthEl.value : currentMonth();
        const year    = yearEl ? parseInt(yearEl.value, 10) : currentYear();
        loadCollections(month, year);
    }

    function loadHistoryUI() {
        const monthEl = document.getElementById('his-month');
        const yearEl  = document.getElementById('his-year');
        const month   = monthEl ? monthEl.value : currentMonth();
        const year    = yearEl ? parseInt(yearEl.value, 10) : currentYear();
        loadHistory(month, year);
    }

    function changeMonth() {
        const monthEl = document.getElementById('fin-month-sel');
        const yearEl  = document.getElementById('fin-year-sel');
        const month   = monthEl ? monthEl.value : currentMonth();
        const year    = yearEl ? parseInt(yearEl.value, 10) : currentYear();
        loadDashboard(month, year);
    }

    function switchHistoryTab(tab) {
        const salPanel = document.getElementById('his-salary-panel');
        const colPanel = document.getElementById('his-collection-panel');
        const salBtn   = document.getElementById('his-tab-salary');
        const colBtn   = document.getElementById('his-tab-collection');
        if (tab === 'salary') {
            if (salPanel) salPanel.style.display = 'block';
            if (colPanel) colPanel.style.display = 'none';
            if (salBtn) { salBtn.style.background='#4f46e5'; salBtn.style.color='white'; }
            if (colBtn) { colBtn.style.background='transparent'; colBtn.style.color='#64748b'; }
        } else {
            if (salPanel) salPanel.style.display = 'none';
            if (colPanel) colPanel.style.display = 'block';
            if (colBtn) { colBtn.style.background='#4f46e5'; colBtn.style.color='white'; }
            if (salBtn) { salBtn.style.background='transparent'; salBtn.style.color='#64748b'; }
        }
    }

    async function viewTeacherBatch(batchId) {
        if (batchId) App.switchView('finance-batch-detail', { batchId });
    }

    async function paySingleTeacher(teacherId) {
        const cache = window._payrollTeacherCache;
        if (!cache) return;
        const teacher = cache.teachers.find(t => t.id === teacherId);
        if (!teacher) return;
        const monthEl = document.getElementById('sal-month');
        const yearEl  = document.getElementById('sal-year');
        window._payrollWizardState = {
            step: 1, eligible: [teacher],
            month: monthEl ? monthEl.value : currentMonth(),
            year: yearEl ? yearEl.value : currentYear(),
            totalAmount: teacher.salary, paymentNumber: teacher.phone || '', paymentMethod: 'evc_plus', batchId: null
        };
        renderWizardModal();
    }

    async function retryBatch(batchId) {
        if (!confirm('Ma hubtaa inaad Retry garayso batch ' + batchId + '?')) return;
        try {
            const d = await apiFetch('/batch/' + batchId + '/retry', 'POST', {});
            toast('✅ ' + d.retriedCount + ' payments waa la dib u billaabay.');
            loadBatchDetail(batchId);
        } catch(e) { toast('Error: ' + e.message, 'error'); }
    }

    const PayrollModule = {
        renderFinanceDashboard, renderSalaries, renderCollections, renderHistory,
        renderBatchDetail, renderPayrollSettings,
        loadTeacherTable, loadTeacherTableUI, loadCollectionsUI, loadHistoryUI,
        changeMonth, openMassPayWizard, renderWizardModal, wizardNext, wizardSubmit,
        toggleAllChecks, onCheckChange, switchHistoryTab,
        viewTeacherBatch, paySingleTeacher, retryBatch, savePayrollSettings
    };

    window.PayrollModule = PayrollModule;

    function hookApp() {
        if (!window.App) return;
        const orig = window.App.getView;
        window.App.getView = function(view, params = null) {
            switch(view) {
                case 'school-finance':           return PayrollModule.renderFinanceDashboard();
                case 'finance-salaries':         return PayrollModule.renderSalaries();
                case 'finance-collections':      return PayrollModule.renderCollections();
                case 'finance-history':          return PayrollModule.renderHistory();
                case 'finance-batch-detail':     return PayrollModule.renderBatchDetail(params);
                case 'finance-payroll-settings': return PayrollModule.renderPayrollSettings();
                default:
                    return orig ? orig.call(this, view, params) : '';
            }
        };
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', hookApp);
    } else {
        hookApp();
    }
})();

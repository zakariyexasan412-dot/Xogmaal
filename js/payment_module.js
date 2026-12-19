/**
 * XOGMAAL MANAGEMENT SYSTEM — ADVANCED PAYMENT & COLLECTION MODULE
 * Frontend JavaScript Module
 * Extends window.App with payment management views & logic
 */

(function () {
    if (typeof window.App === 'undefined') {
        window.App = {};
    }

    const PaymentModule = {
        apiBase: '/api/payment',

        getHeaders() {
            const token = sessionStorage.getItem('sys_session_token');
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;
            return headers;
        },

        async apiFetch(endpoint, method = 'GET', body = null) {
            try {
                const options = { method, headers: this.getHeaders() };
                if (body) options.body = JSON.stringify(body);
                const base = window.App.apiBase || (window.location.protocol === 'file:' ? 'http://localhost:3000' : window.location.origin);
                const res = await fetch(`${base}${this.apiBase}${endpoint}`, options);
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || `HTTP error ${res.status}`);
                return data;
            } catch (e) {
                console.error(`[PaymentAPI] ${endpoint} failed:`, e.message);
                throw e;
            }
        },

        // Helper to format currency
        fmtCurrency(amt, curr = 'USD') {
            const val = parseFloat(amt) || 0;
            return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        },

        // Helper for status badges
        statusBadge(status) {
            const map = {
                'SUCCESS':        { bg: '#dcfce7', color: '#15803d', icon: 'fa-check-circle', text: 'SUCCESS' },
                'PAID':           { bg: '#dcfce7', color: '#15803d', icon: 'fa-check-circle', text: 'PAID' },
                'APPROVED':       { bg: '#dcfce7', color: '#15803d', icon: 'fa-check-circle', text: 'APPROVED' },
                'PENDING':        { bg: '#fef3c7', color: '#b45309', icon: 'fa-clock', text: 'PENDING' },
                'PARTIAL':        { bg: '#e0f2fe', color: '#0369a1', icon: 'fa-adjust', text: 'PARTIAL' },
                'PARTIALLY_PAID': { bg: '#e0f2fe', color: '#0369a1', icon: 'fa-adjust', text: 'PARTIAL' },
                'UNPAID':         { bg: '#fee2e2', color: '#b91c1c', icon: 'fa-exclamation-circle', text: 'UNPAID' },
                'OVERDUE':        { bg: '#fee2e2', color: '#b91c1c', icon: 'fa-exclamation-circle', text: 'OVERDUE' },
                'FAILED':         { bg: '#fee2e2', color: '#b91c1c', icon: 'fa-times-circle', text: 'FAILED' },
                'CANCELLED':      { bg: '#f1f5f9', color: '#64748b', icon: 'fa-ban', text: 'CANCELLED' },
                'REFUNDED':       { bg: '#f3e8ff', color: '#6b21a8', icon: 'fa-undo', text: 'REFUNDED' },
                'REJECTED':       { bg: '#fee2e2', color: '#b91c1c', icon: 'fa-times', text: 'REJECTED' }
            };
            const s = map[status] || { bg: '#f1f5f9', color: '#475569', icon: 'fa-info-circle', text: status || 'UNKNOWN' };
            return `<span style="background:${s.bg}; color:${s.color}; padding:4px 10px; border-radius:20px; font-size:0.75rem; font-weight:800; display:inline-flex; align-items:center; gap:5px;">
                <i class="fas ${s.icon}"></i> ${s.text}
            </span>`;
        },

        // ====================================================================
        // VIEW 1: PAYMENT DASHBOARD
        // ====================================================================
        renderDashboard(params) {
            const isSuperAdmin = Store.state.user && Store.state.user.role === 'superadmin' && !App.schoolMode;

            setTimeout(() => this.loadDashboardData(), 100);

            return `
            <div class="pay-container" style="padding: 24px; font-family: 'Inter', sans-serif;">

                <!-- Top Header Banner -->
                <div style="background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); border-radius: 20px; padding: 28px; color: white; margin-bottom: 24px; box-shadow: 0 10px 25px rgba(15,23,42,0.15); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px;">
                    <div>
                        <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 6px;">
                            <span style="background: rgba(56,189,248,0.2); color: #38bdf8; padding: 6px 14px; border-radius: 20px; font-size: 0.8rem; font-weight: 800; border: 1px solid rgba(56,189,248,0.3);">
                                <i class="fas fa-wallet mr-1"></i> ADVANCED PAYMENT SYSTEM
                            </span>
                            ${isSuperAdmin ? '<span style="background:rgba(234,179,8,0.2); color:#fde047; padding:6px 14px; border-radius:20px; font-size:0.8rem; font-weight:800;">SUPER ADMIN MODE</span>' : ''}
                        </div>
                        <h1 style="font-size: 1.8rem; font-weight: 900; margin: 0; letter-spacing: -0.5px;">Xogmaal Financial & Collection Control</h1>
                        <p style="color: #94a3b8; font-size: 0.9rem; margin: 6px 0 0 0;">Maamulka lacag-bixinta, qabashada, risiidhada, inoyasyada iyo xisaabaadka dugsiga.</p>
                    </div>
                    <div style="display: flex; gap: 12px; flex-wrap: wrap;">
                        <button onclick="App.switchView('payment-collection')" class="btn-pay-primary" style="background: linear-gradient(135deg, #10b981, #059669); color: white; padding: 12px 22px; border-radius: 12px; border: none; font-weight: 800; font-size: 0.9rem; cursor: pointer; display: flex; align-items: center; gap: 8px; box-shadow: 0 4px 14px rgba(16,185,129,0.35);">
                            <i class="fas fa-plus-circle"></i> Lacag-Qabasho Cusub
                        </button>
                        <button onclick="App.switchView('payment-invoices')" class="btn-pay-secondary" style="background: rgba(255,255,255,0.1); color: white; padding: 12px 20px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.2); font-weight: 700; font-size: 0.9rem; cursor: pointer; display: flex; align-items: center; gap: 8px;">
                            <i class="fas fa-file-invoice"></i> Invoys Cusub
                        </button>
                    </div>
                </div>

                <!-- KPI Cards Grid -->
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 18px; margin-bottom: 24px;">
                    <div class="pay-kpi-card" style="background: white; border-radius: 16px; padding: 20px; border: 1px solid #e2e8f0; box-shadow: 0 4px 12px rgba(0,0,0,0.03);">
                        <div style="display: flex; justify-content: space-between; align-items: flex-start;">
                            <div>
                                <div style="font-size: 0.8rem; font-weight: 700; color: #64748b; text-transform: uppercase;">Qabashada Maanta</div>
                                <div id="kpi-today-val" style="font-size: 1.6rem; font-weight: 900; color: #0f172a; margin-top: 6px;">$0.00</div>
                            </div>
                            <div style="width: 46px; height: 46px; background: #ecfdf5; color: #10b981; border-radius: 14px; display: flex; align-items: center; justify-content: center; font-size: 1.3rem;">
                                <i class="fas fa-calendar-day"></i>
                            </div>
                        </div>
                        <div id="kpi-today-count" style="font-size: 0.78rem; color: #10b981; font-weight: 700; margin-top: 10px;">0 transactions maanta</div>
                    </div>

                    <div class="pay-kpi-card" style="background: white; border-radius: 16px; padding: 20px; border: 1px solid #e2e8f0; box-shadow: 0 4px 12px rgba(0,0,0,0.03);">
                        <div style="display: flex; justify-content: space-between; align-items: flex-start;">
                            <div>
                                <div style="font-size: 0.8rem; font-weight: 700; color: #64748b; text-transform: uppercase;">Qabashada Bishaan</div>
                                <div id="kpi-month-val" style="font-size: 1.6rem; font-weight: 900; color: #0f172a; margin-top: 6px;">$0.00</div>
                            </div>
                            <div style="width: 46px; height: 46px; background: #eff6ff; color: #3b82f6; border-radius: 14px; display: flex; align-items: center; justify-content: center; font-size: 1.3rem;">
                                <i class="fas fa-calendar-alt"></i>
                            </div>
                        </div>
                        <div id="kpi-month-sub" style="font-size: 0.78rem; color: #3b82f6; font-weight: 700; margin-top: 10px;">Bisha socota</div>
                    </div>

                    <div class="pay-kpi-card" style="background: white; border-radius: 16px; padding: 20px; border: 1px solid #e2e8f0; box-shadow: 0 4px 12px rgba(0,0,0,0.03);">
                        <div style="display: flex; justify-content: space-between; align-items: flex-start;">
                            <div>
                                <div style="font-size: 0.8rem; font-weight: 700; color: #64748b; text-transform: uppercase;">Wadarta Dakhliga</div>
                                <div id="kpi-total-val" style="font-size: 1.6rem; font-weight: 900; color: #0f172a; margin-top: 6px;">$0.00</div>
                            </div>
                            <div style="width: 46px; height: 46px; background: #f3e8ff; color: #8b5cf6; border-radius: 14px; display: flex; align-items: center; justify-content: center; font-size: 1.3rem;">
                                <i class="fas fa-coins"></i>
                            </div>
                        </div>
                        <div style="font-size: 0.78rem; color: #8b5cf6; font-weight: 700; margin-top: 10px;">All-time collection</div>
                    </div>

                    <div class="pay-kpi-card" style="background: white; border-radius: 16px; padding: 20px; border: 1px solid #e2e8f0; box-shadow: 0 4px 12px rgba(0,0,0,0.03);">
                        <div style="display: flex; justify-content: space-between; align-items: flex-start;">
                            <div>
                                <div style="font-size: 0.8rem; font-weight: 700; color: #64748b; text-transform: uppercase;">Pending / Unpaid</div>
                                <div id="kpi-pending-val" style="font-size: 1.6rem; font-weight: 900; color: #d97706; margin-top: 6px;">0</div>
                            </div>
                            <div style="width: 46px; height: 46px; background: #fef3c7; color: #d97706; border-radius: 14px; display: flex; align-items: center; justify-content: center; font-size: 1.3rem;">
                                <i class="fas fa-clock"></i>
                            </div>
                        </div>
                        <div id="kpi-pending-sub" style="font-size: 0.78rem; color: #d97706; font-weight: 700; margin-top: 10px;">Requires attention</div>
                    </div>
                </div>

                <!-- Quick Navigation Grid -->
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 14px; margin-bottom: 24px;">
                    <button onclick="App.switchView('payment-collection')" style="background: white; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px; text-align: left; cursor: pointer; transition: all 0.2s;" onmouseover="this.style.borderColor='#10b981'" onmouseout="this.style.borderColor='#e2e8f0'">
                        <div style="width:40px; height:40px; background:#ecfdf5; color:#10b981; border-radius:10px; display:flex; align-items:center; justify-content:center; font-size:1.2rem; margin-bottom:12px;"><i class="fas fa-cash-register"></i></div>
                        <div style="font-weight: 800; color: #0f172a; font-size: 0.95rem;">Lacag-Qabasho</div>
                        <div style="font-size: 0.78rem; color: #64748b;">Record student payment</div>
                    </button>
                    <button onclick="App.switchView('payment-transactions')" style="background: white; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px; text-align: left; cursor: pointer; transition: all 0.2s;" onmouseover="this.style.borderColor='#3b82f6'" onmouseout="this.style.borderColor='#e2e8f0'">
                        <div style="width:40px; height:40px; background:#eff6ff; color:#3b82f6; border-radius:10px; display:flex; align-items:center; justify-content:center; font-size:1.2rem; margin-bottom:12px;"><i class="fas fa-list-alt"></i></div>
                        <div style="font-weight: 800; color: #0f172a; font-size: 0.95rem;">Transactions</div>
                        <div style="font-size: 0.78rem; color: #64748b;">View all payment logs</div>
                    </button>
                    <button onclick="App.switchView('payment-invoices')" style="background: white; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px; text-align: left; cursor: pointer; transition: all 0.2s;" onmouseover="this.style.borderColor='#8b5cf6'" onmouseout="this.style.borderColor='#e2e8f0'">
                        <div style="width:40px; height:40px; background:#f3e8ff; color:#8b5cf6; border-radius:10px; display:flex; align-items:center; justify-content:center; font-size:1.2rem; margin-bottom:12px;"><i class="fas fa-file-invoice-dollar"></i></div>
                        <div style="font-weight: 800; color: #0f172a; font-size: 0.95rem;">Invoices</div>
                        <div style="font-size: 0.78rem; color: #64748b;">Manage invoices & partials</div>
                    </button>
                    <button onclick="App.switchView('payment-receipts')" style="background: white; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px; text-align: left; cursor: pointer; transition: all 0.2s;" onmouseover="this.style.borderColor='#f59e0b'" onmouseout="this.style.borderColor='#e2e8f0'">
                        <div style="width:40px; height:40px; background:#fffbe8; color:#f59e0b; border-radius:10px; display:flex; align-items:center; justify-content:center; font-size:1.2rem; margin-bottom:12px;"><i class="fas fa-receipt"></i></div>
                        <div style="font-weight: 800; color: #0f172a; font-size: 0.95rem;">Receipts</div>
                        <div style="font-size: 0.78rem; color: #64748b;">Print & download receipts</div>
                    </button>
                    <button onclick="App.switchView('payment-accounts')" style="background: white; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px; text-align: left; cursor: pointer; transition: all 0.2s;" onmouseover="this.style.borderColor='#06b6d4'" onmouseout="this.style.borderColor='#e2e8f0'">
                        <div style="width:40px; height:40px; background:#ecfeff; color:#06b6d4; border-radius:10px; display:flex; align-items:center; justify-content:center; font-size:1.2rem; margin-bottom:12px;"><i class="fas fa-university"></i></div>
                        <div style="font-weight: 800; color: #0f172a; font-size: 0.95rem;">Accounts & Ledger</div>
                        <div style="font-size: 0.78rem; color: #64748b;">Cash box, EVC, Bank balances</div>
                    </button>
                    <button onclick="App.switchView('payment-reports')" style="background: white; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px; text-align: left; cursor: pointer; transition: all 0.2s;" onmouseover="this.style.borderColor='#ec4899'" onmouseout="this.style.borderColor='#e2e8f0'">
                        <div style="width:40px; height:40px; background:#fce7f3; color:#ec4899; border-radius:10px; display:flex; align-items:center; justify-content:center; font-size:1.2rem; margin-bottom:12px;"><i class="fas fa-chart-line"></i></div>
                        <div style="font-weight: 800; color: #0f172a; font-size: 0.95rem;">Financial Reports</div>
                        <div style="font-size: 0.78rem; color: #64748b;">Daily, monthly, annual summaries</div>
                    </button>
                </div>

                <!-- Content Panels: Recent Activity & School Comparison -->
                <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 20px; align-items: start;">
                    <!-- Recent Transactions -->
                    <div style="background: white; border-radius: 16px; padding: 22px; border: 1px solid #e2e8f0;">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
                            <h3 style="font-size: 1.1rem; font-weight: 800; margin: 0; color: #0f172a;">Lacagaha Ugu Dambeeyay (Recent Transactions)</h3>
                            <button onclick="App.switchView('payment-transactions')" style="background: none; border: none; color: #3b82f6; font-weight: 700; font-size: 0.85rem; cursor: pointer;">Eeg Dhammaan &rarr;</button>
                        </div>
                        <div id="dash-recent-txns-table">
                            <div style="text-align:center; padding:30px; color:#94a3b8;"><i class="fas fa-spinner fa-spin fa-2x"></i><br><br>Soo raraya xogta...</div>
                        </div>
                    </div>

                    <!-- Payment Method Breakdown -->
                    <div style="background: white; border-radius: 16px; padding: 22px; border: 1px solid #e2e8f0;">
                        <h3 style="font-size: 1.1rem; font-weight: 800; margin: 0 0 16px 0; color: #0f172a;">Hababka Lacag-Bixinta</h3>
                        <div id="dash-methods-breakdown">
                            <div style="text-align:center; padding:20px; color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i></div>
                        </div>
                    </div>
                </div>

                ${isSuperAdmin ? `
                <!-- Super Admin School Comparison Table -->
                <div style="background: white; border-radius: 16px; padding: 22px; border: 1px solid #e2e8f0; margin-top: 24px;">
                    <h3 style="font-size: 1.1rem; font-weight: 800; margin: 0 0 16px 0; color: #0f172a;"><i class="fas fa-building text-blue-500 mr-2"></i> Dhammaan Schools-ka (Super Admin Breakdown)</h3>
                    <div id="superadmin-schools-pay-table">
                        <div style="text-align:center; padding:30px; color:#94a3b8;"><i class="fas fa-spinner fa-spin fa-2x"></i></div>
                    </div>
                </div>
                ` : ''}

            </div>
            `;
        },

        async loadDashboardData() {
            try {
                const data = await this.apiFetch('/reports/summary');

                const elToday = document.getElementById('kpi-today-val');
                const elTodayCount = document.getElementById('kpi-today-count');
                const elMonth = document.getElementById('kpi-month-val');
                const elTotal = document.getElementById('kpi-total-val');
                const elPending = document.getElementById('kpi-pending-val');

                if (elToday) elToday.innerText = this.fmtCurrency(data.todayCollection);
                if (elTodayCount) elTodayCount.innerText = `${data.todayCount || 0} transactions maanta`;
                if (elMonth) elMonth.innerText = this.fmtCurrency(data.monthlyCollection);
                if (elTotal) elTotal.innerText = this.fmtCurrency(data.totalRevenue);
                if (elPending) elPending.innerText = data.pendingTransactions || 0;

                // Load recent transactions
                const txnsData = await this.apiFetch('/transactions?limit=6');
                const tableEl = document.getElementById('dash-recent-txns-table');
                if (tableEl) {
                    if (!txnsData.transactions || txnsData.transactions.length === 0) {
                        tableEl.innerHTML = `<div style="text-align:center; padding:30px; color:#94a3b8;">Wax lacag ah wali lagu ma qaban nidaamka.</div>`;
                    } else {
                        tableEl.innerHTML = `
                        <table style="width:100%; border-collapse:collapse; font-size:0.88rem;">
                            <thead>
                                <tr style="border-bottom:2px solid #f1f5f9; text-align:left; color:#64748b;">
                                    <th style="padding:10px;">Receipt #</th>
                                    <th style="padding:10px;">Ardayga / Bixiyaha</th>
                                    <th style="padding:10px;">Nooca Fii-ga</th>
                                    <th style="padding:10px;">Lacagta</th>
                                    <th style="padding:10px;">Habka</th>
                                    <th style="padding:10px;">Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${txnsData.transactions.map(t => `
                                    <tr style="border-bottom:1px solid #f8fafc;">
                                        <td style="padding:12px 10px; font-weight:700; color:#3b82f6;">${t.receiptNumber || t.transactionId}</td>
                                        <td style="padding:12px 10px; font-weight:700;">${t.studentName || t.customerName || 'N/A'}</td>
                                        <td style="padding:12px 10px; color:#64748b;">${t.feeType || 'General'}</td>
                                        <td style="padding:12px 10px; font-weight:900; color:#0f172a;">${this.fmtCurrency(t.amount)}</td>
                                        <td style="padding:12px 10px;">${t.paymentMethod}</td>
                                        <td style="padding:12px 10px;">${this.statusBadge(t.status)}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                        `;
                    }
                }

                // Payment method breakdown
                const bdEl = document.getElementById('dash-methods-breakdown');
                if (bdEl && data.methodBreakdown) {
                    const keys = Object.keys(data.methodBreakdown);
                    if (keys.length === 0) {
                        bdEl.innerHTML = '<div style="color:#94a3b8; font-size:0.85rem;">Ma jiraan xog hababka ah.</div>';
                    } else {
                        const icons = { cash: '💵', evc_plus: '📱', zaad: '📲', sahal: '📲', bank_transfer: '🏦' };
                        bdEl.innerHTML = keys.map(k => {
                            const b = data.methodBreakdown[k];
                            return `
                            <div style="display:flex; justify-space-between; align-items:center; padding:10px 0; border-bottom:1px solid #f8fafc;">
                                <div style="display:flex; align-items:center; gap:8px;">
                                    <span style="font-size:1.2rem;">${icons[k.toLowerCase()] || '💰'}</span>
                                    <span style="font-weight:700; font-size:0.88rem; color:#0f172a;">${k}</span>
                                </div>
                                <div style="text-align:right;">
                                    <div style="font-weight:900; color:#0f172a; font-size:0.9rem;">${this.fmtCurrency(b.amount)}</div>
                                    <div style="font-size:0.75rem; color:#64748b;">${b.count} txns</div>
                                </div>
                            </div>
                            `;
                        }).join('');
                    }
                }

                // Super Admin School Comparison Table
                const saEl = document.getElementById('superadmin-schools-pay-table');
                if (saEl && data.schoolComparison) {
                    saEl.innerHTML = `
                    <table style="width:100%; border-collapse:collapse; font-size:0.88rem;">
                        <thead>
                            <tr style="border-bottom:2px solid #f1f5f9; text-align:left; color:#64748b;">
                                <th style="padding:10px;">School Name</th>
                                <th style="padding:10px;">Total Revenue</th>
                                <th style="padding:10px;">Successful Txns</th>
                                <th style="padding:10px;">Pending</th>
                                <th style="padding:10px;">Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${data.schoolComparison.map(s => `
                                <tr style="border-bottom:1px solid #f8fafc;">
                                    <td style="padding:12px 10px; font-weight:800; color:#0f172a;">${s.schoolName}</td>
                                    <td style="padding:12px 10px; font-weight:900; color:#10b981;">${this.fmtCurrency(s.totalRevenue)}</td>
                                    <td style="padding:12px 10px; font-weight:700;">${s.transactionCount}</td>
                                    <td style="padding:12px 10px;">${s.pending > 0 ? `<span style="color:#d97706; font-weight:800;">${s.pending}</span>` : '0'}</td>
                                    <td style="padding:12px 10px;">
                                        <button onclick="App.manageSchoolContext('${s.schoolId}', 'payment-dashboard')" style="background:#eff6ff; color:#3b82f6; border:1px solid #bfdbfe; padding:6px 12px; border-radius:8px; font-size:0.78rem; font-weight:800; cursor:pointer;">
                                            <i class="fas fa-eye"></i> Manage School
                                        </button>
                                    </td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                    `;
                }

            } catch (e) {
                console.error('Failed to load dashboard data:', e);
            }
        },

        // ====================================================================
        // VIEW 2: PAYMENT COLLECTION FORM
        // ====================================================================
        renderCollection() {
            setTimeout(() => this.initCollectionForm(), 100);

            return `
            <div class="pay-container" style="padding: 24px; max-width: 900px; margin: 0 auto; font-family: 'Inter', sans-serif;">

                <!-- Form Header -->
                <div style="background: white; border-radius: 16px; padding: 24px; border: 1px solid #e2e8f0; margin-bottom: 20px; display: flex; align-items: center; justify-content: space-between;">
                    <div>
                        <h2 style="font-size: 1.4rem; font-weight: 900; margin: 0; color: #0f172a;"><i class="fas fa-cash-register text-emerald-500 mr-2"></i> Qabashada Lacagta (Record Payment)</h2>
                        <p style="color: #64748b; font-size: 0.88rem; margin: 4px 0 0 0;">Dooro ardayga, nooca fii-ga, habka lacag-bixinta, una samee risiid rasmi ah.</p>
                    </div>
                    <button onclick="App.switchView('payment-dashboard')" style="background: #f1f5f9; border: none; padding: 10px 18px; border-radius: 10px; font-weight: 700; color: #475569; cursor: pointer;">
                        <i class="fas fa-arrow-left"></i> Tilmaamaha
                    </button>
                </div>

                <!-- Collection Form Card -->
                <div style="background: white; border-radius: 16px; padding: 28px; border: 1px solid #e2e8f0; box-shadow: 0 4px 16px rgba(0,0,0,0.04);">
                    <form id="pay-collect-form" onsubmit="PaymentModule.handleCollectSubmit(event)">

                        <!-- STEP 1: Student Lookup -->
                        <div style="margin-bottom: 24px;">
                            <label style="font-weight: 800; font-size: 0.9rem; color: #0f172a; display: block; margin-bottom: 8px;">
                                1. Raadi Ardayga (Search Student by Name / ID / Phone) <span style="color:#ef4444">*</span>
                            </label>
                            <div style="position: relative;">
                                <input type="text" id="pay-student-search" placeholder="Qor Magaca Ardayga, Student ID, ama Talefoonka waalidka..." style="width: 100%; padding: 14px 16px 14px 44px; border: 2px solid #cbd5e1; border-radius: 12px; font-size: 0.95rem; font-weight: 600; outline: none;" oninput="PaymentModule.searchStudents(this.value)">
                                <i class="fas fa-search" style="position: absolute; left: 16px; top: 50%; transform: translateY(-50%); color: #94a3b8; font-size: 1.1rem;"></i>
                            </div>
                            <div id="pay-student-dropdown" style="display: none; background: white; border: 1px solid #cbd5e1; border-radius: 12px; max-height: 250px; overflow-y: auto; margin-top: 6px; box-shadow: 0 10px 25px rgba(0,0,0,0.1); position: absolute; z-index: 100; width: calc(100% - 56px);"></div>
                        </div>

                        <!-- Selected Student Profile Card (Hidden by default) -->
                        <div id="pay-selected-student-card" style="display: none; background: linear-gradient(135deg, #f8fafc, #f1f5f9); border: 2px solid #3b82f6; border-radius: 14px; padding: 18px; margin-bottom: 24px;">
                            <div style="display: flex; justify-content: space-between; align-items: center;">
                                <div>
                                    <div id="pay-sel-name" style="font-size: 1.1rem; font-weight: 900; color: #0f172a;">-</div>
                                    <div style="font-size: 0.85rem; color: #64748b; margin-top: 4px;">
                                        ID: <span id="pay-sel-id" style="font-weight: 800; color: #3b82f6;">-</span> |
                                        Fasalka: <span id="pay-sel-class" style="font-weight: 700;">-</span> |
                                        Waalidka: <span id="pay-sel-parent">-</span>
                                    </div>
                                </div>
                                <div style="text-align: right;">
                                    <div style="font-size: 0.78rem; font-weight: 700; color: #64748b; text-transform: uppercase;">Wadarta Dhaqaalaha Bixinta ku dhiman</div>
                                    <div id="pay-sel-balance" style="font-size: 1.3rem; font-weight: 900; color: #ef4444;">$0.00</div>
                                </div>
                            </div>
                        </div>

                        <input type="hidden" id="pay-student-id">
                        <input type="hidden" id="pay-student-name">

                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px;">
                            <!-- Fee Type -->
                            <div>
                                <label style="font-weight: 800; font-size: 0.88rem; color: #0f172a; display: block; margin-bottom: 8px;">2. Nooca Fii-ga (Fee Category) <span style="color:#ef4444">*</span></label>
                                <select id="pay-fee-type" style="width: 100%; padding: 13px; border: 2px solid #cbd5e1; border-radius: 12px; font-size: 0.92rem; font-weight: 600; background: white;" required>
                                    <option value="Monthly Tuition">Monthly Tuition (Fii-ga Bisha)</option>
                                    <option value="Admission Fee">Admission Fee (Diiwaangelinta)</option>
                                    <option value="Bus / Transport">Bus / Transport Fee (Gaadiidka)</option>
                                    <option value="Exam Fee">Exam Fee (Imtixaanka)</option>
                                    <option value="Books & Uniform">Books & Uniform (Buugaagta)</option>
                                    <option value="Graduation Fee">Graduation Fee (Qalin-jabinta)</option>
                                    <option value="Other">Other Fee (Kani Ee Kale)</option>
                                </select>
                            </div>

                            <!-- Amount -->
                            <div>
                                <label style="font-weight: 800; font-size: 0.88rem; color: #0f172a; display: block; margin-bottom: 8px;">3. Lacagta ($ USD) <span style="color:#ef4444">*</span></label>
                                <input type="number" step="0.01" min="0.01" id="pay-amount" placeholder="0.00" style="width: 100%; padding: 13px; border: 2px solid #cbd5e1; border-radius: 12px; font-size: 1.1rem; font-weight: 900; color: #0f172a;" required>
                            </div>
                        </div>

                        <!-- Payment Method Selector Cards -->
                        <div style="margin-bottom: 24px;">
                            <label style="font-weight: 800; font-size: 0.88rem; color: #0f172a; display: block; margin-bottom: 12px;">4. Dooro Habka Lacag-bixinta (Payment Method) <span style="color:#ef4444">*</span></label>
                            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 12px;" id="pay-methods-grid">
                                <label class="pay-method-card active" onclick="PaymentModule.selectMethod('Cash', this)" style="border: 2px solid #10b981; background: #ecfdf5; border-radius: 12px; padding: 14px; text-align: center; cursor: pointer; transition: all 0.2s;">
                                    <input type="radio" name="payment_method_radio" value="Cash" checked style="display: none;">
                                    <div style="font-size: 1.5rem; margin-bottom: 4px;">💵</div>
                                    <div style="font-weight: 800; font-size: 0.88rem; color: #0f172a;">Cash</div>
                                </label>
                                <label class="pay-method-card" onclick="PaymentModule.selectMethod('EVC Plus', this)" style="border: 2px solid #cbd5e1; background: white; border-radius: 12px; padding: 14px; text-align: center; cursor: pointer; transition: all 0.2s;">
                                    <input type="radio" name="payment_method_radio" value="EVC Plus" style="display: none;">
                                    <div style="font-size: 1.5rem; margin-bottom: 4px;">📱</div>
                                    <div style="font-weight: 800; font-size: 0.88rem; color: #0f172a;">EVC Plus</div>
                                </label>
                                <label class="pay-method-card" onclick="PaymentModule.selectMethod('Zaad Service', this)" style="border: 2px solid #cbd5e1; background: white; border-radius: 12px; padding: 14px; text-align: center; cursor: pointer; transition: all 0.2s;">
                                    <input type="radio" name="payment_method_radio" value="Zaad Service" style="display: none;">
                                    <div style="font-size: 1.5rem; margin-bottom: 4px;">📲</div>
                                    <div style="font-weight: 800; font-size: 0.88rem; color: #0f172a;">Zaad</div>
                                </label>
                                <label class="pay-method-card" onclick="PaymentModule.selectMethod('Sahal', this)" style="border: 2px solid #cbd5e1; background: white; border-radius: 12px; padding: 14px; text-align: center; cursor: pointer; transition: all 0.2s;">
                                    <input type="radio" name="payment_method_radio" value="Sahal" style="display: none;">
                                    <div style="font-size: 1.5rem; margin-bottom: 4px;">📲</div>
                                    <div style="font-weight: 800; font-size: 0.88rem; color: #0f172a;">Sahal</div>
                                </label>
                                <label class="pay-method-card" onclick="PaymentModule.selectMethod('Bank Transfer', this)" style="border: 2px solid #cbd5e1; background: white; border-radius: 12px; padding: 14px; text-align: center; cursor: pointer; transition: all 0.2s;">
                                    <input type="radio" name="payment_method_radio" value="Bank Transfer" style="display: none;">
                                    <div style="font-size: 1.5rem; margin-bottom: 4px;">🏦</div>
                                    <div style="font-weight: 800; font-size: 0.88rem; color: #0f172a;">Bank</div>
                                </label>
                            </div>
                        </div>

                        <!-- Phone / Reference Fields (Conditional) -->
                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 24px;">
                            <div>
                                <label style="font-weight: 800; font-size: 0.88rem; color: #0f172a; display: block; margin-bottom: 8px;">Talefoonka Bixiyay (Phone Number)</label>
                                <input type="text" id="pay-phone" placeholder="061XXXXXXX ama +252..." style="width: 100%; padding: 13px; border: 2px solid #cbd5e1; border-radius: 12px; font-size: 0.92rem; font-weight: 600;">
                            </div>
                            <div>
                                <label style="font-weight: 800; font-size: 0.88rem; color: #0f172a; display: block; margin-bottom: 8px;">Reference / Transaction ID (Optional)</label>
                                <input type="text" id="pay-reference" placeholder="Ref code, check #, transaction ID..." style="width: 100%; padding: 13px; border: 2px solid #cbd5e1; border-radius: 12px; font-size: 0.92rem; font-weight: 600;">
                            </div>
                        </div>

                        <!-- Notes -->
                        <div style="margin-bottom: 28px;">
                            <label style="font-weight: 800; font-size: 0.88rem; color: #0f172a; display: block; margin-bottom: 8px;">Faahfaahin Dheeraad ah (Description / Notes)</label>
                            <input type="text" id="pay-description" placeholder="tusaale: Bisha Ogost 2026..." style="width: 100%; padding: 13px; border: 2px solid #cbd5e1; border-radius: 12px; font-size: 0.92rem;">
                        </div>

                        <!-- Alert Box -->
                        <div id="pay-collect-alert" style="display: none; padding: 14px; border-radius: 12px; margin-bottom: 20px; font-weight: 700; font-size: 0.9rem;"></div>

                        <!-- Submit Button -->
                        <button type="submit" id="pay-submit-btn" style="width: 100%; background: linear-gradient(135deg, #10b981, #059669); color: white; border: none; padding: 16px; border-radius: 14px; font-size: 1.1rem; font-weight: 900; cursor: pointer; box-shadow: 0 8px 20px rgba(16,185,129,0.35); display: flex; align-items: center; justify-content: center; gap: 10px;">
                            <i class="fas fa-check-circle"></i> QABO LACAGTA & BIXI RISIIDH (COLLECT PAYMENT)
                        </button>

                    </form>
                </div>

            </div>
            `;
        },

        initCollectionForm() {
            this.selectedMethod = 'Cash';
        },

        selectMethod(method, labelEl) {
            this.selectedMethod = method;
            document.querySelectorAll('.pay-method-card').forEach(el => {
                el.style.borderColor = '#cbd5e1';
                el.style.background = 'white';
            });
            if (labelEl) {
                labelEl.style.borderColor = '#10b981';
                labelEl.style.background = '#ecfdf5';
            }
        },

        async searchStudents(q) {
            const dropdown = document.getElementById('pay-student-dropdown');
            if (!q || q.length < 2) {
                if (dropdown) dropdown.style.display = 'none';
                return;
            }

            try {
                const data = await this.apiFetch(`/student-lookup?q=${encodeURIComponent(q)}`);
                if (!dropdown) return;

                if (!data.students || data.students.length === 0) {
                    dropdown.innerHTML = `<div style="padding:14px; color:#94a3b8; font-weight:600;">Lama helin arday u dhigma '${q}'</div>`;
                } else {
                    dropdown.innerHTML = data.students.map(s => `
                        <div onclick="PaymentModule.selectStudent('${s.id}', '${(s.name||'').replace(/'/g,"\\'")}', '${s.class||''}', '${s.parentName||''}', ${s.balance||0})" style="padding:14px; border-bottom:1px solid #f1f5f9; cursor:pointer; transition:background 0.2s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='white'">
                            <div style="display:flex; justify-content:space-between;">
                                <div style="font-weight:800; color:#0f172a;">${s.name}</div>
                                <div style="font-weight:900; color:${(s.balance||0)>0 ? '#ef4444' : '#10b981'}; font-size:0.88rem;">${(s.balance||0)>0 ? `Dhiman: $${s.balance}` : 'Clear'}</div>
                            </div>
                            <div style="font-size:0.8rem; color:#64748b; margin-top:2px;">ID: ${s.id} | Class: ${s.class || 'N/A'} | Parent: ${s.parentName || 'N/A'}</div>
                        </div>
                    `).join('');
                }
                dropdown.style.display = 'block';
            } catch(e) { console.error(e); }
        },

        selectStudent(id, name, className, parentName, balance) {
            document.getElementById('pay-student-id').value = id;
            document.getElementById('pay-student-name').value = name;
            document.getElementById('pay-student-search').value = `${name} (${id})`;
            document.getElementById('pay-student-dropdown').style.display = 'none';

            const profileCard = document.getElementById('pay-selected-student-card');
            if (profileCard) {
                document.getElementById('pay-sel-name').innerText = name;
                document.getElementById('pay-sel-id').innerText = id;
                document.getElementById('pay-sel-class').innerText = className || 'N/A';
                document.getElementById('pay-sel-parent').innerText = parentName || 'N/A';
                document.getElementById('pay-sel-balance').innerText = this.fmtCurrency(balance);
                profileCard.style.display = 'block';
            }
        },

        async handleCollectSubmit(e) {
            e.preventDefault();

            const studentId = document.getElementById('pay-student-id').value;
            const studentName = document.getElementById('pay-student-name').value;
            const feeType = document.getElementById('pay-fee-type').value;
            const amount = parseFloat(document.getElementById('pay-amount').value);
            const phone = document.getElementById('pay-phone').value;
            const referenceNumber = document.getElementById('pay-reference').value;
            const description = document.getElementById('pay-description').value;
            const alertEl = document.getElementById('pay-collect-alert');
            const submitBtn = document.getElementById('pay-submit-btn');

            if (!studentId || !studentName) {
                alertEl.className = 'pay-alert-err';
                alertEl.style.display = 'block';
                alertEl.style.background = '#fee2e2'; alertEl.style.color = '#b91c1c';
                alertEl.innerText = '⚠️ Fadlan ka dooro arday liiska hoose ka muuqda!';
                return;
            }
            if (!amount || amount <= 0) {
                alertEl.style.display = 'block';
                alertEl.style.background = '#fee2e2'; alertEl.style.color = '#b91c1c';
                alertEl.innerText = '⚠️ Fadlan qor lacag sax ah (amount > 0)';
                return;
            }

            submitBtn.disabled = true;
            submitBtn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Kaydinayaa lacagta...`;

            try {
                const body = {
                    studentId,
                    studentName,
                    feeType,
                    amount,
                    paymentMethod: this.selectedMethod || 'Cash',
                    phone,
                    referenceNumber,
                    description
                };

                const res = await this.apiFetch('/collect', 'POST', body);

                if (res.success) {
                    alertEl.style.display = 'block';
                    alertEl.style.background = '#dcfce7'; alertEl.style.color = '#15803d';
                    alertEl.innerHTML = `✅ Lacagta waa la qabtay! Risiidh #: <strong>${res.receiptNumber}</strong>`;

                    // Reset form
                    document.getElementById('pay-collect-form').reset();
                    document.getElementById('pay-selected-student-card').style.display = 'none';

                    // Open Receipt Modal for printing!
                    if (res.receiptNumber) {
                        setTimeout(() => this.openReceiptModal(res.receiptNumber), 500);
                    }
                }
            } catch(e) {
                alertEl.style.display = 'block';
                alertEl.style.background = '#fee2e2'; alertEl.style.color = '#b91c1c';
                alertEl.innerText = `❌ Error: ${e.message}`;
            } finally {
                submitBtn.disabled = false;
                submitBtn.innerHTML = `<i class="fas fa-check-circle"></i> QABO LACAGTA & BIXI RISIIDH (COLLECT PAYMENT)`;
            }
        },

        // ====================================================================
        // VIEW 3: TRANSACTIONS LIST
        // ====================================================================
        renderTransactions() {
            setTimeout(() => this.loadTransactionsData(), 100);

            return `
            <div class="pay-container" style="padding: 24px; font-family: 'Inter', sans-serif;">
                <div style="background: white; border-radius: 16px; padding: 24px; border: 1px solid #e2e8f0; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px;">
                    <div>
                        <h2 style="font-size: 1.4rem; font-weight: 900; margin: 0; color: #0f172a;"><i class="fas fa-exchange-alt text-blue-500 mr-2"></i> Dhammaan Transactions-ka Lacagaha</h2>
                        <p style="color: #64748b; font-size: 0.88rem; margin: 4px 0 0 0;">Daawo lacagaha la qabtay, hababka, taariikhaha, una samee filter.</p>
                    </div>
                    <button onclick="PaymentModule.exportTxnsToExcel()" style="background: #10b981; color: white; border: none; padding: 10px 18px; border-radius: 10px; font-weight: 700; cursor: pointer; display: flex; align-items: center; gap: 8px;">
                        <i class="fas fa-file-excel"></i> Export to Excel
                    </button>
                </div>

                <!-- Filter Bar -->
                <div style="background: white; border-radius: 16px; padding: 20px; border: 1px solid #e2e8f0; margin-bottom: 20px; display: flex; gap: 14px; flex-wrap: wrap; align-items: center;">
                    <div style="flex: 2; min-width: 200px;">
                        <input type="text" id="txn-filter-search" placeholder="Search by Receipt #, Student Name, ID..." style="width: 100%; padding: 11px 14px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 0.9rem;" oninput="PaymentModule.loadTransactionsData()">
                    </div>
                    <div style="flex: 1; min-width: 130px;">
                        <select id="txn-filter-status" style="width: 100%; padding: 11px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 0.9rem;" onchange="PaymentModule.loadTransactionsData()">
                            <option value="">Dhammaan Statuses</option>
                            <option value="SUCCESS">SUCCESS</option>
                            <option value="PENDING">PENDING</option>
                            <option value="FAILED">FAILED</option>
                            <option value="REFUNDED">REFUNDED</option>
                        </select>
                    </div>
                    <div style="flex: 1; min-width: 130px;">
                        <select id="txn-filter-method" style="width: 100%; padding: 11px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 0.9rem;" onchange="PaymentModule.loadTransactionsData()">
                            <option value="">Dhammaan Hababka</option>
                            <option value="Cash">Cash</option>
                            <option value="EVC Plus">EVC Plus</option>
                            <option value="Zaad Service">Zaad Service</option>
                            <option value="Sahal">Sahal</option>
                            <option value="Bank Transfer">Bank Transfer</option>
                        </select>
                    </div>
                </div>

                <!-- Table Card -->
                <div style="background: white; border-radius: 16px; padding: 22px; border: 1px solid #e2e8f0; overflow-x: auto;">
                    <div id="txns-table-container">
                        <div style="text-align:center; padding:40px; color:#94a3b8;"><i class="fas fa-spinner fa-spin fa-2x"></i><br><br>Loading transactions...</div>
                    </div>
                </div>
            </div>
            `;
        },

        async loadTransactionsData() {
            const search = (document.getElementById('txn-filter-search')?.value || '').trim();
            const status = document.getElementById('txn-filter-status')?.value || '';
            const method = document.getElementById('txn-filter-method')?.value || '';

            try {
                const data = await this.apiFetch(`/transactions?search=${encodeURIComponent(search)}&status=${status}&method=${encodeURIComponent(method)}`);
                const container = document.getElementById('txns-table-container');
                if (!container) return;

                if (!data.transactions || data.transactions.length === 0) {
                    container.innerHTML = `<div style="text-align:center; padding:40px; color:#94a3b8; font-weight:600;">Lama helin wax transaction ah oo u dhigma filter-ka.</div>`;
                    return;
                }

                container.innerHTML = `
                <table style="width:100%; border-collapse:collapse; font-size:0.88rem;">
                    <thead>
                        <tr style="border-bottom:2px solid #f1f5f9; text-align:left; color:#64748b;">
                            <th style="padding:12px;">Taariikhda</th>
                            <th style="padding:12px;">Receipt #</th>
                            <th style="padding:12px;">Ardayga / Bixiyaha</th>
                            <th style="padding:12px;">Nooca Fii-ga</th>
                            <th style="padding:12px;">Amount</th>
                            <th style="padding:12px;">Habka</th>
                            <th style="padding:12px;">Ref / Phone</th>
                            <th style="padding:12px;">Status</th>
                            <th style="padding:12px;">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${data.transactions.map(t => `
                            <tr style="border-bottom:1px solid #f8fafc;">
                                <td style="padding:12px; color:#64748b;">${t.createdAt ? t.createdAt.slice(0,10) : '-'}</td>
                                <td style="padding:12px; font-weight:800; color:#3b82f6;">${t.receiptNumber || t.transactionId}</td>
                                <td style="padding:12px; font-weight:700; color:#0f172a;">${t.studentName || t.customerName || 'N/A'}</td>
                                <td style="padding:12px; color:#475569;">${t.feeType || 'General'}</td>
                                <td style="padding:12px; font-weight:900; color:#0f172a;">${this.fmtCurrency(t.amount)}</td>
                                <td style="padding:12px; font-weight:600;">${t.paymentMethod}</td>
                                <td style="padding:12px; font-size:0.8rem; color:#64748b;">${t.phone || t.referenceNumber || '-'}</td>
                                <td style="padding:12px;">${this.statusBadge(t.status)}</td>
                                <td style="padding:12px;">
                                    <div style="display:flex; gap:6px;">
                                        ${t.receiptNumber ? `
                                            <button onclick="PaymentModule.openReceiptModal('${t.receiptNumber}')" style="background:#eff6ff; color:#3b82f6; border:1px solid #bfdbfe; padding:5px 10px; border-radius:6px; font-weight:700; cursor:pointer;" title="Print Receipt">
                                                <i class="fas fa-print"></i> Receipt
                                            </button>
                                        ` : ''}
                                        ${t.status === 'SUCCESS' ? `
                                            <button onclick="PaymentModule.promptRefund('${t.transactionId}', ${t.amount})" style="background:#fef2f2; color:#ef4444; border:1px solid #fca5a5; padding:5px 10px; border-radius:6px; font-weight:700; cursor:pointer;" title="Request Refund">
                                                <i class="fas fa-undo"></i> Refund
                                            </button>
                                        ` : ''}
                                    </div>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
                `;
            } catch(e) { console.error(e); }
        },

        // ====================================================================
        // VIEW 4: INVOICES
        // ====================================================================
        renderInvoices() {
            setTimeout(() => this.loadInvoicesData(), 100);

            return `
            <div class="pay-container" style="padding: 24px; font-family: 'Inter', sans-serif;">
                <div style="background: white; border-radius: 16px; padding: 24px; border: 1px solid #e2e8f0; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px;">
                    <div>
                        <h2 style="font-size: 1.4rem; font-weight: 900; margin: 0; color: #0f172a;"><i class="fas fa-file-invoice-dollar text-purple-600 mr-2"></i> Maamulka Invoys-yada (Invoices & Partial Payments)</h2>
                        <p style="color: #64748b; font-size: 0.88rem; margin: 4px 0 0 0;">Samee invoys cusub, bixi qayb ka mid ah (partial), ama bixi dhammaan.</p>
                    </div>
                    <button onclick="PaymentModule.openCreateInvoiceModal()" style="background: linear-gradient(135deg, #8b5cf6, #7c3aed); color: white; border: none; padding: 12px 20px; border-radius: 12px; font-weight: 800; cursor: pointer; display: flex; align-items: center; gap: 8px;">
                        <i class="fas fa-plus"></i> Abuur Invoys Cusub
                    </button>
                </div>

                <!-- Table Card -->
                <div style="background: white; border-radius: 16px; padding: 22px; border: 1px solid #e2e8f0; overflow-x: auto;">
                    <div id="invoices-table-container">
                        <div style="text-align:center; padding:40px; color:#94a3b8;"><i class="fas fa-spinner fa-spin fa-2x"></i></div>
                    </div>
                </div>
            </div>
            `;
        },

        async loadInvoicesData() {
            try {
                const data = await this.apiFetch('/invoices');
                const container = document.getElementById('invoices-table-container');
                if (!container) return;

                if (!data.invoices || data.invoices.length === 0) {
                    container.innerHTML = `<div style="text-align:center; padding:40px; color:#94a3b8; font-weight:600;">Ma jiraan invoys-yo wali la abuuray.</div>`;
                    return;
                }

                container.innerHTML = `
                <table style="width:100%; border-collapse:collapse; font-size:0.88rem;">
                    <thead>
                        <tr style="border-bottom:2px solid #f1f5f9; text-align:left; color:#64748b;">
                            <th style="padding:12px;">Invoice #</th>
                            <th style="padding:12px;">Ardayga</th>
                            <th style="padding:12px;">Wadarta ($)</th>
                            <th style="padding:12px;">Bixiyay ($)</th>
                            <th style="padding:12px;">Dhiman ($)</th>
                            <th style="padding:12px;">Due Date</th>
                            <th style="padding:12px;">Status</th>
                            <th style="padding:12px;">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${data.invoices.map(inv => `
                            <tr style="border-bottom:1px solid #f8fafc;">
                                <td style="padding:12px; font-weight:800; color:#8b5cf6;">${inv.invoiceNumber}</td>
                                <td style="padding:12px; font-weight:700;">${inv.studentName || inv.customerName || 'N/A'}</td>
                                <td style="padding:12px; font-weight:900; color:#0f172a;">${this.fmtCurrency(inv.totalAmount)}</td>
                                <td style="padding:12px; font-weight:800; color:#10b981;">${this.fmtCurrency(inv.paidAmount)}</td>
                                <td style="padding:12px; font-weight:900; color:#ef4444;">${this.fmtCurrency(inv.remainingAmount)}</td>
                                <td style="padding:12px; color:#64748b;">${inv.dueDate || 'N/A'}</td>
                                <td style="padding:12px;">${this.statusBadge(inv.status)}</td>
                                <td style="padding:12px;">
                                    ${inv.status !== 'PAID' && inv.status !== 'CANCELLED' ? `
                                        <button onclick="PaymentModule.promptPayInvoice('${inv.invoiceNumber}', ${inv.remainingAmount})" style="background:#ecfdf5; color:#10b981; border:1px solid #a7f3d0; padding:6px 12px; border-radius:8px; font-weight:800; cursor:pointer;">
                                            <i class="fas fa-money-bill"></i> Bixi Lacag
                                        </button>
                                    ` : '<span style="color:#94a3b8;">No action</span>'}
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
                `;
            } catch(e) { console.error(e); }
        },

        // ====================================================================
        // VIEW 5: RECEIPTS REPOSITORY & PRINT MODAL
        // ====================================================================
        renderReceipts() {
            setTimeout(() => this.loadReceiptsData(), 100);

            return `
            <div class="pay-container" style="padding: 24px; font-family: 'Inter', sans-serif;">
                <div style="background: white; border-radius: 16px; padding: 24px; border: 1px solid #e2e8f0; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <h2 style="font-size: 1.4rem; font-weight: 900; margin: 0; color: #0f172a;"><i class="fas fa-receipt text-amber-500 mr-2"></i> Kaydka Risiidhada (Receipts Repository)</h2>
                        <p style="color: #64748b; font-size: 0.88rem; margin: 4px 0 0 0;">Search and reprint official payment receipts.</p>
                    </div>
                </div>

                <div style="background: white; border-radius: 16px; padding: 22px; border: 1px solid #e2e8f0;">
                    <div id="receipts-table-container">
                        <div style="text-align:center; padding:40px; color:#94a3b8;"><i class="fas fa-spinner fa-spin fa-2x"></i></div>
                    </div>
                </div>
            </div>
            `;
        },

        async loadReceiptsData() {
            try {
                const data = await this.apiFetch('/receipts');
                const container = document.getElementById('receipts-table-container');
                if (!container) return;

                if (!data.receipts || data.receipts.length === 0) {
                    container.innerHTML = `<div style="text-align:center; padding:40px; color:#94a3b8; font-weight:600;">Ma jiraan risiidho wali la bixiyay.</div>`;
                    return;
                }

                container.innerHTML = `
                <table style="width:100%; border-collapse:collapse; font-size:0.88rem;">
                    <thead>
                        <tr style="border-bottom:2px solid #f1f5f9; text-align:left; color:#64748b;">
                            <th style="padding:12px;">Receipt #</th>
                            <th style="padding:12px;">Taariikhda</th>
                            <th style="padding:12px;">Ardayga</th>
                            <th style="padding:12px;">Nooca Fii-ga</th>
                            <th style="padding:12px;">Amount</th>
                            <th style="padding:12px;">Habka</th>
                            <th style="padding:12px;">Cashier</th>
                            <th style="padding:12px;">Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${data.receipts.map(r => `
                            <tr style="border-bottom:1px solid #f8fafc;">
                                <td style="padding:12px; font-weight:800; color:#3b82f6;">${r.receiptNumber}</td>
                                <td style="padding:12px; color:#64748b;">${r.createdAt ? r.createdAt.slice(0,10) : '-'}</td>
                                <td style="padding:12px; font-weight:700;">${r.studentName || 'N/A'}</td>
                                <td style="padding:12px; color:#475569;">${r.feeType || 'General'}</td>
                                <td style="padding:12px; font-weight:900; color:#0f172a;">${this.fmtCurrency(r.amount)}</td>
                                <td style="padding:12px;">${r.paymentMethod}</td>
                                <td style="padding:12px; color:#64748b;">${r.receivedBy || 'System'}</td>
                                <td style="padding:12px;">
                                    <button onclick="PaymentModule.openReceiptModal('${r.receiptNumber}')" style="background:#eff6ff; color:#3b82f6; border:1px solid #bfdbfe; padding:6px 14px; border-radius:8px; font-weight:800; cursor:pointer;">
                                        <i class="fas fa-print"></i> Print Receipt
                                    </button>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
                `;
            } catch(e) { console.error(e); }
        },

        // OPEN PRINTABLE RECEIPT MODAL
        async openReceiptModal(receiptNumber) {
            try {
                const data = await this.apiFetch(`/receipts/${receiptNumber}`);
                const r = data.receipt;
                const school = data.school || {};

                // Remove existing modal if any
                const existing = document.getElementById('pay-receipt-modal');
                if (existing) existing.remove();

                const modal = document.createElement('div');
                modal.id = 'pay-receipt-modal';
                modal.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.7); backdrop-filter:blur(6px); z-index:9999; display:flex; align-items:center; justify-content:center; padding:20px;';

                modal.innerHTML = `
                <div style="background:white; border-radius:20px; max-width:550px; width:100%; box-shadow:0 25px 50px rgba(0,0,0,0.3); overflow:hidden; animation: formReveal 0.3s ease;">

                    <!-- Modal Actions Toolbar -->
                    <div style="background:#0f172a; padding:16px 24px; color:white; display:flex; justify-content:space-between; align-items:center;">
                        <span style="font-weight:800; font-size:0.95rem;"><i class="fas fa-receipt text-amber-400 mr-2"></i> Official Payment Receipt</span>
                        <div style="display:flex; gap:10px;">
                            <button onclick="window.print()" style="background:#10b981; color:white; border:none; padding:8px 16px; border-radius:8px; font-weight:800; cursor:pointer;">
                                <i class="fas fa-print"></i> Print PDF
                            </button>
                            <button onclick="document.getElementById('pay-receipt-modal').remove()" style="background:rgba(255,255,255,0.2); color:white; border:none; width:34px; height:34px; border-radius:8px; cursor:pointer; font-size:1.1rem;">
                                &times;
                            </button>
                        </div>
                    </div>

                    <!-- Printable Receipt Area -->
                    <div id="printable-receipt-area" style="padding:32px; font-family:'Inter', sans-serif; color:#0f172a; background:white;">

                        <!-- Receipt Header / School Branding -->
                        <div style="text-align:center; border-bottom:2px dashed #e2e8f0; padding-bottom:20px; margin-bottom:20px;">
                            ${school.logo ? `<img src="${school.logo}" style="max-height:60px; margin-bottom:8px;">` : ''}
                            <h2 style="font-size:1.4rem; font-weight:900; margin:0; text-transform:uppercase;">${school.name || 'Xogmaal Management System'}</h2>
                            <p style="color:#64748b; font-size:0.82rem; margin:4px 0 0 0;">${school.address || ''} | Tel: ${school.phone || ''}</p>
                            <div style="display:inline-block; background:#f1f5f9; color:#0f172a; font-weight:900; font-size:0.85rem; padding:4px 14px; border-radius:20px; margin-top:10px;">
                                OFFICIAL PAYMENT RECEIPT
                            </div>
                        </div>

                        <!-- Receipt Details Grid -->
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; font-size:0.88rem; margin-bottom:20px; background:#f8fafc; padding:16px; border-radius:12px;">
                            <div>
                                <span style="color:#64748b; display:block; font-size:0.78rem;">RECEIPT NO:</span>
                                <strong style="color:#3b82f6; font-size:1rem;">${r.receiptNumber}</strong>
                            </div>
                            <div>
                                <span style="color:#64748b; display:block; font-size:0.78rem;">DATE & TIME:</span>
                                <strong>${r.createdAt ? r.createdAt.slice(0,16).replace('T', ' ') : ''}</strong>
                            </div>
                            <div>
                                <span style="color:#64748b; display:block; font-size:0.78rem;">STUDENT NAME:</span>
                                <strong>${r.studentName || 'N/A'}</strong>
                            </div>
                            <div>
                                <span style="color:#64748b; display:block; font-size:0.78rem;">STUDENT ID:</span>
                                <strong>${r.studentId || 'N/A'}</strong>
                            </div>
                        </div>

                        <!-- Amount Table -->
                        <table style="width:100%; border-collapse:collapse; margin-bottom:20px; font-size:0.9rem;">
                            <thead>
                                <tr style="border-bottom:2px solid #0f172a; text-align:left;">
                                    <th style="padding:8px 0;">Description / Fee Category</th>
                                    <th style="padding:8px 0; text-align:right;">Amount Paid</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr style="border-bottom:1px solid #e2e8f0;">
                                    <td style="padding:12px 0; font-weight:700;">${r.feeType || 'General Fee'}</td>
                                    <td style="padding:12px 0; text-align:right; font-weight:900; font-size:1.1rem; color:#10b981;">${this.fmtCurrency(r.amount)}</td>
                                </tr>
                            </tbody>
                        </table>

                        <!-- Payment Meta -->
                        <div style="font-size:0.85rem; color:#475569; margin-bottom:24px;">
                            <div><strong>Payment Method:</strong> ${r.paymentMethod}</div>
                            <div><strong>Received By (Cashier):</strong> ${r.receivedBy || 'System'}</div>
                        </div>

                        <!-- Stamp / Signature Border -->
                        <div style="display:flex; justify-content:space-between; align-items:flex-end; border-top:2px dashed #e2e8f0; padding-top:20px;">
                            <div style="font-size:0.75rem; color:#94a3b8;">
                                Mahadsanid! Waad ku mahadsantahay bixinta fii-ga.<br>
                                Computer generated receipt — system stamp verified.
                            </div>
                            <div style="border:2px solid #10b981; color:#10b981; font-weight:900; font-size:0.75rem; padding:6px 12px; border-radius:8px; text-transform:uppercase; transform:rotate(-4deg);">
                                PAID & VERIFIED
                            </div>
                        </div>

                    </div>
                </div>
                `;

                document.body.appendChild(modal);
            } catch(e) {
                alert('Fadlan ka cudur daar: Risiidhka lama heli karo.');
            }
        },

        // ====================================================================
        // VIEW 6: REFUNDS MANAGEMENT
        // ====================================================================
        renderRefunds() {
            setTimeout(() => this.loadRefundsData(), 100);

            return `
            <div class="pay-container" style="padding: 24px; font-family: 'Inter', sans-serif;">
                <div style="background: white; border-radius: 16px; padding: 24px; border: 1px solid #e2e8f0; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <h2 style="font-size: 1.4rem; font-weight: 900; margin: 0; color: #0f172a;"><i class="fas fa-undo text-purple-600 mr-2"></i> Maamulka Lacag-Celinta (Refunds Management)</h2>
                        <p style="color: #64748b; font-size: 0.88rem; margin: 4px 0 0 0;">Ansixi ama diid codsiyada lacag-celinta ee maamulka ama qashiyada.</p>
                    </div>
                </div>

                <div style="background: white; border-radius: 16px; padding: 22px; border: 1px solid #e2e8f0;">
                    <div id="refunds-table-container">
                        <div style="text-align:center; padding:40px; color:#94a3b8;"><i class="fas fa-spinner fa-spin fa-2x"></i></div>
                    </div>
                </div>
            </div>
            `;
        },

        async loadRefundsData() {
            try {
                const data = await this.apiFetch('/refunds');
                const container = document.getElementById('refunds-table-container');
                if (!container) return;

                if (!data.refunds || data.refunds.length === 0) {
                    container.innerHTML = `<div style="text-align:center; padding:40px; color:#94a3b8; font-weight:600;">Ma jiraan codsiyo refund ah wali.</div>`;
                    return;
                }

                container.innerHTML = `
                <table style="width:100%; border-collapse:collapse; font-size:0.88rem;">
                    <thead>
                        <tr style="border-bottom:2px solid #f1f5f9; text-align:left; color:#64748b;">
                            <th style="padding:12px;">Refund ID</th>
                            <th style="padding:12px;">Txn ID</th>
                            <th style="padding:12px;">Amount</th>
                            <th style="padding:12px;">Reason</th>
                            <th style="padding:12px;">Requested By</th>
                            <th style="padding:12px;">Status</th>
                            <th style="padding:12px;">Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${data.refunds.map(rf => `
                            <tr style="border-bottom:1px solid #f8fafc;">
                                <td style="padding:12px; font-weight:800; color:#8b5cf6;">${rf.id}</td>
                                <td style="padding:12px; font-weight:700;">${rf.transactionId}</td>
                                <td style="padding:12px; font-weight:900; color:#ef4444;">${this.fmtCurrency(rf.refundAmount)}</td>
                                <td style="padding:12px; color:#475569;">${rf.reason}</td>
                                <td style="padding:12px; color:#64748b;">${rf.requestedBy}</td>
                                <td style="padding:12px;">${this.statusBadge(rf.status)}</td>
                                <td style="padding:12px;">
                                    ${rf.status === 'PENDING' ? `
                                        <div style="display:flex; gap:6px;">
                                            <button onclick="PaymentModule.decideRefund('${rf.id}', 'APPROVED')" style="background:#dcfce7; color:#15803d; border:none; padding:6px 12px; border-radius:6px; font-weight:800; cursor:pointer;">Approve</button>
                                            <button onclick="PaymentModule.decideRefund('${rf.id}', 'REJECTED')" style="background:#fee2e2; color:#b91c1c; border:none; padding:6px 12px; border-radius:6px; font-weight:800; cursor:pointer;">Reject</button>
                                        </div>
                                    ` : '<span style="color:#94a3b8;">Completed</span>'}
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
                `;
            } catch(e) { console.error(e); }
        },

        async decideRefund(refundId, action) {
            if (!confirm(`Ma hubtaa inaad ${action} dhaysid refund-kan?`)) return;
            try {
                await this.apiFetch(`/refunds/${refundId}/approve`, 'POST', { action });
                this.loadRefundsData();
            } catch(e) { alert(e.message); }
        },

        async promptRefund(transactionId, origAmount) {
            const reason = prompt(`Fadlan qor sababta loo refund-gareynayo transaction ID: ${transactionId}`);
            if (!reason) return;
            const amtStr = prompt(`Muuji lacagta celinta (max: $${origAmount}):`, origAmount);
            const amount = parseFloat(amtStr);
            if (!amount || amount <= 0) return;

            try {
                const res = await this.apiFetch('/refunds', 'POST', { transactionId, amount, reason });
                if (res.success) {
                    alert(`✅ Refund ${res.refund.status === 'APPROVED' ? 'waa la ansixiyay!' : 'waa la gudbiyay, wuxuu sugayaa ansixin.'}`);
                    if (window.App.currentView === 'payment-transactions') this.loadTransactionsData();
                }
            } catch(e) { alert(`❌ Error: ${e.message}`); }
        },

        // ====================================================================
        // VIEW 7: ACCOUNTS & LEDGER
        // ====================================================================
        renderAccounts() {
            setTimeout(() => this.loadAccountsData(), 100);

            return `
            <div class="pay-container" style="padding: 24px; font-family: 'Inter', sans-serif;">
                <div style="background: white; border-radius: 16px; padding: 24px; border: 1px solid #e2e8f0; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <h2 style="font-size: 1.4rem; font-weight: 900; margin: 0; color: #0f172a;"><i class="fas fa-landmark text-cyan-600 mr-2"></i> Akaonto-yada & Dhaqdhaqaaqa Xisaabaadka (Accounts & Ledger)</h2>
                        <p style="color: #64748b; font-size: 0.88rem; margin: 4px 0 0 0;">Balances for Cash Box, EVC Plus Account, Zaad, and General Ledger.</p>
                    </div>
                </div>

                <!-- Account Balance Cards -->
                <div id="accounts-cards-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 24px;">
                    <div style="text-align:center; padding:30px; color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i></div>
                </div>

                <!-- Ledger Table Card -->
                <div style="background: white; border-radius: 16px; padding: 22px; border: 1px solid #e2e8f0;">
                    <h3 style="font-size: 1.1rem; font-weight: 800; margin: 0 0 16px 0; color: #0f172a;">General Ledger Entries</h3>
                    <div id="ledger-table-container">
                        <div style="text-align:center; padding:30px; color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i></div>
                    </div>
                </div>
            </div>
            `;
        },

        async loadAccountsData() {
            try {
                const accData = await this.apiFetch('/accounts');
                const cardsEl = document.getElementById('accounts-cards-grid');
                if (cardsEl && accData.accounts) {
                    cardsEl.innerHTML = accData.accounts.map(a => `
                        <div style="background: white; border-radius: 16px; padding: 20px; border: 1px solid #e2e8f0; box-shadow: 0 4px 12px rgba(0,0,0,0.03);">
                            <div style="font-size: 0.8rem; font-weight: 700; color: #64748b; text-transform: uppercase;">${a.name}</div>
                            <div style="font-size: 1.6rem; font-weight: 900; color: #0f172a; margin-top: 6px;">${this.fmtCurrency(a.balance)}</div>
                            <div style="font-size: 0.78rem; color: #10b981; font-weight: 700; margin-top: 8px;">● Active Account</div>
                        </div>
                    `).join('');
                }

                const ledData = await this.apiFetch('/accounts/all/ledger');
                const container = document.getElementById('ledger-table-container');
                if (container && ledData.entries) {
                    container.innerHTML = `
                    <table style="width:100%; border-collapse:collapse; font-size:0.88rem;">
                        <thead>
                            <tr style="border-bottom:2px solid #f1f5f9; text-align:left; color:#64748b;">
                                <th style="padding:10px;">Date</th>
                                <th style="padding:10px;">Ref / Txn ID</th>
                                <th style="padding:10px;">Account</th>
                                <th style="padding:10px;">Debit ($)</th>
                                <th style="padding:10px;">Credit ($)</th>
                                <th style="padding:10px;">Description</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${ledData.entries.slice(0, 50).map(e => `
                                <tr style="border-bottom:1px solid #f8fafc;">
                                    <td style="padding:10px; color:#64748b;">${e.createdAt ? e.createdAt.slice(0,10) : '-'}</td>
                                    <td style="padding:10px; font-weight:700; color:#3b82f6;">${e.reference || e.transactionId || '-'}</td>
                                    <td style="padding:10px; font-weight:700;">${e.account}</td>
                                    <td style="padding:10px; font-weight:900; color:#10b981;">$${(e.debit||0).toFixed(2)}</td>
                                    <td style="padding:10px; font-weight:900; color:#ef4444;">$${(e.credit||0).toFixed(2)}</td>
                                    <td style="padding:10px; color:#475569;">${e.description || '-'}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                    `;
                }
            } catch(e) { console.error(e); }
        },

        // ====================================================================
        // VIEW 8: PAYMENT PROVIDERS (Super Admin)
        // ====================================================================
        renderProviders() {
            setTimeout(() => this.loadProvidersData(), 100);

            return `
            <div class="pay-container" style="padding: 24px; font-family: 'Inter', sans-serif;">
                <div style="background: white; border-radius: 16px; padding: 24px; border: 1px solid #e2e8f0; margin-bottom: 20px;">
                    <h2 style="font-size: 1.4rem; font-weight: 900; margin: 0; color: #0f172a;"><i class="fas fa-sliders-h text-amber-500 mr-2"></i> Settings: Payment Providers Engine</h2>
                    <p style="color: #64748b; font-size: 0.88rem; margin: 4px 0 0 0;">Manage integrated mobile money & bank providers (EVC Plus, Zaad, Sahal, Cash).</p>
                </div>

                <div id="providers-cards-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 20px;">
                    <div style="text-align:center; padding:40px; color:#94a3b8;"><i class="fas fa-spinner fa-spin fa-2x"></i></div>
                </div>
            </div>
            `;
        },

        async loadProvidersData() {
            try {
                const data = await this.apiFetch('/providers');
                const gridEl = document.getElementById('providers-cards-grid');
                if (gridEl && data.providers) {
                    gridEl.innerHTML = data.providers.map(p => `
                        <div style="background: white; border-radius: 16px; padding: 24px; border: 1px solid #e2e8f0; box-shadow: 0 4px 12px rgba(0,0,0,0.03);">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
                                <div style="display:flex; align-items:center; gap:10px;">
                                    <span style="font-size:1.8rem;">${p.icon || '💰'}</span>
                                    <div>
                                        <h3 style="font-size:1.1rem; font-weight:900; margin:0;">${p.name}</h3>
                                        <span style="font-size:0.75rem; color:#64748b;">${p.type}</span>
                                    </div>
                                </div>
                                <span style="background:${p.isActive ? '#dcfce7' : '#fee2e2'}; color:${p.isActive ? '#15803d' : '#b91c1c'}; font-weight:800; font-size:0.75rem; padding:4px 10px; border-radius:20px;">
                                    ${p.isActive ? 'ACTIVE' : 'INACTIVE'}
                                </span>
                            </div>
                            <p style="font-size:0.85rem; color:#64748b; margin-bottom:16px;">${p.description || ''}</p>
                            <button onclick="PaymentModule.editProvider('${p.id}')" style="width:100%; background:#f1f5f9; color:#0f172a; border:none; padding:10px; border-radius:10px; font-weight:800; cursor:pointer;">
                                <i class="fas fa-cog"></i> Configure API Keys
                            </button>
                        </div>
                    `).join('');
                }
            } catch(e) { console.error(e); }
        },

        editProvider(id) {
            const apiEndpoint = prompt(`Qor API Endpoint for ${id}:`);
            const apiKey = prompt(`Qor API Key for ${id}:`);
            if (apiEndpoint !== null) {
                this.apiFetch('/providers', 'POST', { id, isActive: true, apiEndpoint, apiKey })
                    .then(() => { alert('✅ Provider settings saved!'); this.loadProvidersData(); })
                    .catch(e => alert(e.message));
            }
        },

        // Export Helper
        exportTxnsToExcel() {
            if (typeof XLSX === 'undefined') {
                alert('Excel export library not available.');
                return;
            }
            this.apiFetch('/transactions?limit=5000').then(data => {
                const ws = XLSX.utils.json_to_sheet(data.transactions || []);
                const wb = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(wb, ws, "Transactions");
                XLSX.writeFile(wb, `Xogmaal_Transactions_${new Date().toISOString().slice(0,10)}.xlsx`);
            });
        }

    };

    // Export module to global scope
    window.PaymentModule = PaymentModule;

    // Extend window.App view dispatcher when ready
    function hookApp() {
        if (!window.App) return;

        const origGetView = window.App.getView;
        window.App.getView = function (view, params = null) {
            switch (view) {
                case 'payment-dashboard':    return PaymentModule.renderDashboard(params);
                case 'payment-collection':   return PaymentModule.renderCollection(params);
                case 'payment-transactions': return PaymentModule.renderTransactions(params);
                case 'payment-invoices':     return PaymentModule.renderInvoices(params);
                case 'payment-receipts':     return PaymentModule.renderReceipts(params);
                case 'payment-refunds':      return PaymentModule.renderRefunds(params);
                case 'payment-accounts':     return PaymentModule.renderAccounts(params);
                case 'payment-providers':    return PaymentModule.renderProviders(params);
                case 'payment-reports':      return PaymentModule.renderDashboard(params);
                default:
                    return origGetView ? origGetView.call(this, view, params) : '';
            }
        };
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', hookApp);
    } else {
        hookApp();
    }

})();

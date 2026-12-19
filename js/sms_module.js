/**
 * XOGMAAL — MULTI-TENANT SMS ARCHITECTURE MODULE
 * Frontend JavaScript: js/sms_module.js
 * Extends window.App with School SMS Center and Super Admin SMS Management UIs
 */
(function () {
    'use strict';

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
        const r = await fetch(apiBase() + '/api/sms' + path, opts);
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
        return d;
    }

    function toast(msg, type = 'success') {
        if (window.App && window.App.showToast) App.showToast(msg, type);
        else alert(msg);
    }

    function badge(status) {
        const map = {
            'SENT':       ['#dcfce7','#15803d','fa-paper-plane'],
            'DELIVERED':  ['#dcfce7','#15803d','fa-check-circle'],
            'FAILED':     ['#fee2e2','#b91c1c','fa-times-circle'],
            'PENDING':    ['#fef3c7','#b45309','fa-clock'],
            'ACTIVE':     ['#dcfce7','#15803d','fa-check'],
            'DISABLED':   ['#fee2e2','#b91c1c','fa-ban'],
        };
        const item = map[status ? status.toUpperCase() : ''] || ['#f1f5f9','#64748b','fa-info-circle'];
        return '<span style="background:' + item[0] + ';color:' + item[1] + ';padding:3px 10px;border-radius:20px;font-size:0.73rem;font-weight:800;display:inline-flex;align-items:center;gap:5px;white-space:nowrap;"><i class="fas ' + item[2] + '"></i> ' + (status || 'UNKNOWN') + '</span>';
    }

    // ─── GSM 7-bit vs Unicode Segment Calculator ──────────────────────────────
    function calcSegments(text) {
        if (!text) return { segments: 0, length: 0, isUnicode: false, charsPerSegment: 160 };
        const gsm7bitRegex = /^[A-Za-z0-9 \r\n@£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,-.\/:;<=>?¡ÄÖÑÜ§àäöñüà]*$/;
        const isUnicode = !gsm7bitRegex.test(text);
        const len = text.length;
        let segments = 1;
        let charsPerSegment = 160;

        if (isUnicode) {
            charsPerSegment = 70;
            if (len > 70) { segments = Math.ceil(len / 67); charsPerSegment = 67; }
        } else {
            charsPerSegment = 160;
            if (len > 160) { segments = Math.ceil(len / 153); charsPerSegment = 153; }
        }
        return { segments, length: len, isUnicode, charsPerSegment };
    }

    // =========================================================================
    // 1. SCHOOL SMS CENTER (SCHOOL ADMIN UI)
    // =========================================================================

    let currentSchoolTab = 'dashboard';
    let currentSendSubtab = 'parents';
    let cachedRecipients = null;
    let selectedRecipients = [];

    function renderSchoolSmsCenter() {
        const user = Store?.state?.user;
        const isSuperAdmin = user && user.role === 'superadmin' && !App.schoolMode;

        if (isSuperAdmin) {
            return renderAdminSmsManagement();
        }

        setTimeout(() => loadSchoolSmsData(), 100);

        return `
        <div style="padding:24px;font-family:'Inter',sans-serif;">

            <div id="sms-credit-warning-banner" style="margin-bottom:16px;"></div>

            <div style="background:linear-gradient(135deg,#0284c7,#0369a1);border-radius:20px;padding:24px 28px;color:white;margin-bottom:24px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:16px;box-shadow:0 10px 25px rgba(2,132,199,0.2);">
                <div>
                    <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;">
                        <span style="background:rgba(255,255,255,0.2);color:white;padding:4px 12px;border-radius:16px;font-size:0.78rem;font-weight:800;">📱 SCHOOL SMS CENTER</span>
                    </div>
                    <h1 style="margin:0;font-size:1.6rem;font-weight:900;">SMS Broadcast &amp; Messaging</h1>
                    <p style="margin:4px 0 0;opacity:0.8;font-size:0.88rem;">U dir farriin Waalidiinta, Ardayda, iyo Macallimiinta iskuulkaaga</p>
                </div>
                <div style="display:flex;gap:10px;background:rgba(255,255,255,0.15);padding:6px;border-radius:14px;backdrop-filter:blur(4px);">
                    <button id="smstab-dashboard" onclick="SmsModule.switchSchoolTab('dashboard')" style="padding:10px 18px;border-radius:10px;border:none;font-weight:800;font-size:0.85rem;cursor:pointer;background:white;color:#0284c7;">📊 Dashboard</button>
                    <button id="smstab-send" onclick="SmsModule.switchSchoolTab('send')" style="padding:10px 18px;border-radius:10px;border:none;font-weight:800;font-size:0.85rem;cursor:pointer;background:transparent;color:white;">✉️ Send SMS</button>
                    <button id="smstab-history" onclick="SmsModule.switchSchoolTab('history')" style="padding:10px 18px;border-radius:10px;border:none;font-weight:800;font-size:0.85rem;cursor:pointer;background:transparent;color:white;">📜 History</button>
                    <button id="smstab-usage" onclick="SmsModule.switchSchoolTab('usage')" style="padding:10px 18px;border-radius:10px;border:none;font-weight:800;font-size:0.85rem;cursor:pointer;background:transparent;color:white;">💳 Credits</button>
                </div>
            </div>

            <div id="sms-panel-dashboard">${renderSchoolDashboardPanel()}</div>
            <div id="sms-panel-send" style="display:none;">${renderSchoolSendPanel()}</div>
            <div id="sms-panel-history" style="display:none;">${renderSchoolHistoryPanel()}</div>
            <div id="sms-panel-usage" style="display:none;">${renderSchoolUsagePanel()}</div>
        </div>`;
    }

    function renderSchoolDashboardPanel() {
        return `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:16px;margin-bottom:24px;">
            <div style="background:white;border-radius:16px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
                <div style="font-size:1.4rem;margin-bottom:6px;">📅</div>
                <div style="font-size:0.75rem;color:#64748b;font-weight:800;text-transform:uppercase;">TODAY SENT</div>
                <div id="sms-kpi-today" style="font-size:1.7rem;font-weight:900;color:#0f172a;margin-top:4px;"><i class="fas fa-spinner fa-spin" style="font-size:1rem;color:#cbd5e1;"></i></div>
            </div>
            <div style="background:white;border-radius:16px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
                <div style="font-size:1.4rem;margin-bottom:6px;">📆</div>
                <div style="font-size:0.75rem;color:#64748b;font-weight:800;text-transform:uppercase;">THIS MONTH</div>
                <div id="sms-kpi-month" style="font-size:1.7rem;font-weight:900;color:#0284c7;margin-top:4px;"><i class="fas fa-spinner fa-spin" style="font-size:1rem;color:#cbd5e1;"></i></div>
            </div>
            <div style="background:white;border-radius:16px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
                <div style="font-size:1.4rem;margin-bottom:6px;">💳</div>
                <div style="font-size:0.75rem;color:#64748b;font-weight:800;text-transform:uppercase;">CREDITS USED</div>
                <div id="sms-kpi-used" style="font-size:1.7rem;font-weight:900;color:#f59e0b;margin-top:4px;"><i class="fas fa-spinner fa-spin" style="font-size:1rem;color:#cbd5e1;"></i></div>
            </div>
            <div style="background:white;border-radius:16px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
                <div style="font-size:1.4rem;margin-bottom:6px;">🔋</div>
                <div style="font-size:0.75rem;color:#64748b;font-weight:800;text-transform:uppercase;">CREDITS REMAINING</div>
                <div id="sms-kpi-remaining" style="font-size:1.7rem;font-weight:900;color:#10b981;margin-top:4px;"><i class="fas fa-spinner fa-spin" style="font-size:1rem;color:#cbd5e1;"></i></div>
            </div>
            <div style="background:white;border-radius:16px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
                <div style="font-size:1.4rem;margin-bottom:6px;">✅</div>
                <div style="font-size:0.75rem;color:#64748b;font-weight:800;text-transform:uppercase;">SUCCESSFUL</div>
                <div id="sms-kpi-success" style="font-size:1.7rem;font-weight:900;color:#10b981;margin-top:4px;"><i class="fas fa-spinner fa-spin" style="font-size:1rem;color:#cbd5e1;"></i></div>
            </div>
            <div style="background:white;border-radius:16px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
                <div style="font-size:1.4rem;margin-bottom:6px;">❌</div>
                <div style="font-size:0.75rem;color:#64748b;font-weight:800;text-transform:uppercase;">FAILED</div>
                <div id="sms-kpi-failed" style="font-size:1.7rem;font-weight:900;color:#ef4444;margin-top:4px;"><i class="fas fa-spinner fa-spin" style="font-size:1rem;color:#cbd5e1;"></i></div>
            </div>
        </div>

        <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;">
            <div style="background:white;border-radius:16px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
                <h3 style="margin:0 0 16px;font-size:1rem;font-weight:900;color:#0f172a;display:flex;align-items:center;gap:8px;"><i class="fas fa-paper-plane" style="color:#0284c7;"></i> Quick SMS Actions</h3>
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;">
                    <button onclick="SmsModule.openSendWithGroup('parents')" style="background:#e0f2fe;color:#0369a1;border:1px solid #bae6fd;padding:16px;border-radius:12px;font-weight:800;cursor:pointer;text-align:left;display:flex;align-items:center;gap:12px;">
                        <i class="fas fa-user-friends" style="font-size:1.4rem;"></i>
                        <div><div>Parent SMS</div><div style="font-size:0.72rem;opacity:0.8;font-weight:500;">U dir waalidiinta</div></div>
                    </button>
                    <button onclick="SmsModule.openSendWithGroup('students')" style="background:#fef3c7;color:#b45309;border:1px solid #fde047;padding:16px;border-radius:12px;font-weight:800;cursor:pointer;text-align:left;display:flex;align-items:center;gap:12px;">
                        <i class="fas fa-user-graduate" style="font-size:1.4rem;"></i>
                        <div><div>Student SMS</div><div style="font-size:0.72rem;opacity:0.8;font-weight:500;">U dir ardayda</div></div>
                    </button>
                    <button onclick="SmsModule.openSendWithGroup('teachers')" style="background:#e0e7ff;color:#4338ca;border:1px solid #c7d2fe;padding:16px;border-radius:12px;font-weight:800;cursor:pointer;text-align:left;display:flex;align-items:center;gap:12px;">
                        <i class="fas fa-chalkboard-teacher" style="font-size:1.4rem;"></i>
                        <div><div>Teacher SMS</div><div style="font-size:0.72rem;opacity:0.8;font-weight:500;">U dir macallimiinta</div></div>
                    </button>
                    <button onclick="SmsModule.openSendWithGroup('broadcast')" style="background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;padding:16px;border-radius:12px;font-weight:800;cursor:pointer;text-align:left;display:flex;align-items:center;gap:12px;">
                        <i class="fas fa-broadcast-tower" style="font-size:1.4rem;"></i>
                        <div><div>Broadcast</div><div style="font-size:0.72rem;opacity:0.8;font-weight:500;">U dir iskuulka oo idil</div></div>
                    </button>
                </div>
            </div>

            <div style="background:white;border-radius:16px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
                <h3 style="margin:0 0 16px;font-size:1rem;font-weight:900;color:#0f172a;display:flex;align-items:center;gap:8px;"><i class="fas fa-battery-three-quarters" style="color:#10b981;"></i> SMS Quota &amp; Status</h3>
                <div style="margin-bottom:14px;">
                    <div style="display:flex;justify-content:space-between;font-size:0.82rem;font-weight:700;margin-bottom:6px;">
                        <span style="color:#64748b;">Quota Used</span>
                        <span id="sms-quota-pct" style="color:#0f172a;">0%</span>
                    </div>
                    <div style="background:#f1f5f9;border-radius:10px;height:12px;overflow:hidden;">
                        <div id="sms-quota-bar" style="background:#10b981;width:0%;height:100%;transition:width 0.5s;"></div>
                    </div>
                </div>
                <div style="font-size:0.8rem;color:#64748b;display:grid;gap:6px;margin-top:16px;">
                    <div style="display:flex;justify-content:space-between;"><span>Monthly Quota:</span><span id="sms-limit-val" style="font-weight:800;color:#0f172a;">—</span></div>
                    <div style="display:flex;justify-content:space-between;"><span>Credits Used:</span><span id="sms-used-val" style="font-weight:800;color:#0f172a;">—</span></div>
                    <div style="display:flex;justify-content:space-between;"><span>Remaining:</span><span id="sms-rem-val" style="font-weight:800;color:#10b981;">—</span></div>
                </div>
            </div>
        </div>`;
    }

    function renderSchoolSendPanel() {
        return `
        <div style="background:white;border-radius:18px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
            <div style="display:flex;gap:8px;margin-bottom:20px;border-bottom:2px solid #f1f5f9;padding-bottom:12px;flex-wrap:wrap;">
                <button id="sendtab-parents" onclick="SmsModule.switchSendSubtab('parents')" style="padding:10px 18px;border-radius:10px;border:none;font-weight:800;font-size:0.85rem;cursor:pointer;background:#0284c7;color:white;"><i class="fas fa-user-friends"></i> Parent SMS</button>
                <button id="sendtab-students" onclick="SmsModule.switchSendSubtab('students')" style="padding:10px 18px;border-radius:10px;border:none;font-weight:800;font-size:0.85rem;cursor:pointer;background:#f1f5f9;color:#64748b;"><i class="fas fa-user-graduate"></i> Student SMS</button>
                <button id="sendtab-teachers" onclick="SmsModule.switchSendSubtab('teachers')" style="padding:10px 18px;border-radius:10px;border:none;font-weight:800;font-size:0.85rem;cursor:pointer;background:#f1f5f9;color:#64748b;"><i class="fas fa-chalkboard-teacher"></i> Teacher / Staff SMS</button>
                <button id="sendtab-broadcast" onclick="SmsModule.switchSendSubtab('broadcast')" style="padding:10px 18px;border-radius:10px;border:none;font-weight:800;font-size:0.85rem;cursor:pointer;background:#f1f5f9;color:#64748b;"><i class="fas fa-broadcast-tower"></i> Broadcast All</button>
            </div>

            <div style="background:#f8fafc;border-radius:14px;padding:18px;margin-bottom:20px;border:1px solid #e2e8f0;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:10px;">
                    <div style="font-weight:800;color:#0f172a;font-size:0.9rem;" id="send-group-title">👥 Dooro Recipients (Parents)</div>
                    <div style="display:flex;gap:10px;align-items:center;">
                        <select id="send-class-filter" onchange="SmsModule.filterRecipientsByClass()" style="padding:6px 12px;border-radius:8px;border:1px solid #cbd5e1;font-size:0.82rem;">
                            <option value="">Fasallada Dhammaan (All Classes)</option>
                        </select>
                        <button onclick="SmsModule.selectAllRecipients(true)" style="background:#e0f2fe;color:#0369a1;border:none;padding:6px 12px;border-radius:8px;font-size:0.78rem;font-weight:800;cursor:pointer;">Select All</button>
                        <button onclick="SmsModule.selectAllRecipients(false)" style="background:#f1f5f9;color:#64748b;border:none;padding:6px 12px;border-radius:8px;font-size:0.78rem;font-weight:800;cursor:pointer;">Deselect All</button>
                    </div>
                </div>

                <div id="send-recipient-list" style="max-height:160px;overflow-y:auto;background:white;border-radius:10px;padding:10px;border:1px solid #e2e8f0;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px;">
                    <p style="color:#94a3b8;font-size:0.85rem;"><i class="fas fa-spinner fa-spin"></i> Recipients-ka la soo qaadayaa...</p>
                </div>
            </div>

            <div style="margin-bottom:20px;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                    <label style="font-weight:800;color:#0f172a;font-size:0.9rem;">📝 Farriinta (Message)</label>
                    <span id="sms-type-badge" style="background:#f1f5f9;color:#475569;padding:2px 8px;border-radius:12px;font-size:0.75rem;font-weight:700;">GSM (Standard)</span>
                </div>
                <textarea id="send-sms-text" rows="5" placeholder="Qor farriinta SMS-ka halkan..."
                    style="width:100%;box-sizing:border-box;padding:14px;border:2px solid #e2e8f0;border-radius:12px;font-size:0.95rem;font-family:inherit;outline:none;resize:vertical;"
                    oninput="SmsModule.onMessageInput()"
                    onfocus="this.style.borderColor='#0284c7'" onblur="this.style.borderColor='#e2e8f0'"></textarea>

                <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;background:#f8fafc;padding:12px 16px;border-radius:12px;border:1px solid #e2e8f0;flex-wrap:wrap;gap:10px;">
                    <div style="font-size:0.83rem;color:#64748b;">
                        Length: <strong id="sms-char-cnt" style="color:#0f172a;">0</strong> chars |
                        Segments/SMS: <strong id="sms-seg-cnt" style="color:#0284c7;">1</strong> |
                        Recipients: <strong id="sms-target-cnt" style="color:#4338ca;">0</strong>
                    </div>
                    <div style="font-size:0.9rem;font-weight:900;color:#059669;">
                        Credits Required: <span id="sms-req-credits" style="font-size:1.1rem;">0</span>
                    </div>
                </div>
            </div>

            <div style="display:flex;justify-content:flex-end;">
                <button id="btn-send-sms-submit" onclick="SmsModule.submitSendSms()" style="background:linear-gradient(135deg,#0284c7,#0369a1);color:white;border:none;padding:14px 32px;border-radius:12px;font-size:1rem;font-weight:900;cursor:pointer;display:flex;align-items:center;gap:10px;box-shadow:0 4px 14px rgba(2,132,199,0.3);">
                    <i class="fas fa-paper-plane"></i> SEND SMS NOW
                </button>
            </div>
        </div>`;
    }

    function renderSchoolHistoryPanel() {
        return `
        <div style="background:white;border-radius:18px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;flex-wrap:wrap;gap:12px;">
                <h3 style="margin:0;font-size:1rem;font-weight:900;color:#0f172a;"><i class="fas fa-history" style="color:#0284c7;"></i> SMS History</h3>
                <div style="display:flex;gap:10px;">
                    <input id="hist-search-input" type="text" placeholder="Search phone, recipient, message..." style="padding:8px 14px;border:1px solid #cbd5e1;border-radius:10px;font-size:0.85rem;width:240px;" oninput="SmsModule.filterHistory()">
                    <select id="hist-status-filter" onchange="SmsModule.filterHistory()" style="padding:8px 12px;border:1px solid #cbd5e1;border-radius:10px;font-size:0.85rem;">
                        <option value="">All Statuses</option>
                        <option value="SENT">Sent</option>
                        <option value="DELIVERED">Delivered</option>
                        <option value="FAILED">Failed</option>
                    </select>
                </div>
            </div>

            <div style="overflow-x:auto;">
                <table style="width:100%;border-collapse:collapse;font-size:0.83rem;">
                    <thead style="background:#f8fafc;">
                        <tr>
                            <th style="padding:12px 16px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Date / Time</th>
                            <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Recipient</th>
                            <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Phone</th>
                            <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Message</th>
                            <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Sender</th>
                            <th style="padding:12px;text-align:center;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Segments</th>
                            <th style="padding:12px;text-align:center;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Status</th>
                        </tr>
                    </thead>
                    <tbody id="school-history-tbody">
                        <tr><td colspan="7" style="padding:30px;text-align:center;color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i> History-ga la soo qaadayaa...</td></tr>
                    </tbody>
                </table>
            </div>
        </div>`;
    }

    function renderSchoolUsagePanel() {
        return `
        <div style="background:white;border-radius:18px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
            <h3 style="margin:0 0 16px;font-size:1.1rem;font-weight:900;color:#0f172a;"><i class="fas fa-credit-card" style="color:#0284c7;"></i> SMS Credits &amp; Quota Overview</h3>
            <div id="usage-panel-details"><p style="color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i> Loading details...</p></div>
        </div>`;
    }

    async function loadSchoolSmsData() {
        try {
            const dash = await apiFetch('/school/dashboard');
            const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
            setVal('sms-kpi-today', dash.todaySent);
            setVal('sms-kpi-month', dash.thisMonthSent);
            setVal('sms-kpi-used', dash.creditsUsed);
            setVal('sms-kpi-remaining', dash.creditsRemaining);
            setVal('sms-kpi-success', dash.successSms);
            setVal('sms-kpi-failed', dash.failedSms);

            setVal('sms-limit-val', dash.monthlyLimit.toLocaleString());
            setVal('sms-used-val', dash.creditsUsed.toLocaleString());
            setVal('sms-rem-val', dash.creditsRemaining.toLocaleString());

            const pct = dash.monthlyLimit > 0 ? Math.min(100, Math.round((dash.creditsUsed / dash.monthlyLimit) * 100)) : 0;
            setVal('sms-quota-pct', pct + '%');
            const bar = document.getElementById('sms-quota-bar');
            if (bar) {
                bar.style.width = pct + '%';
                bar.style.background = pct >= 100 ? '#ef4444' : pct >= 90 ? '#f59e0b' : '#10b981';
            }

            const warnBanner = document.getElementById('sms-credit-warning-banner');
            if (warnBanner) {
                if (dash.warningLevel === 'DISABLED_100') {
                    warnBanner.innerHTML = '<div style="background:#fef2f2;border:2px solid #fca5a5;border-radius:14px;padding:16px 20px;color:#991b1b;font-weight:800;display:flex;align-items:center;gap:12px;"><i class="fas fa-exclamation-triangle" style="font-size:1.5rem;color:#ef4444;"></i><div><div>⚠️ SMS CREDITS EXHAUSTED (100% Used)</div><div style="font-size:0.82rem;font-weight:500;margin-top:2px;">SMS sending is temporarily disabled. Xiriir Super Admin si aad u kordhiso credits-ka.</div></div></div>';
                } else if (dash.warningLevel === 'CRITICAL_90') {
                    warnBanner.innerHTML = '<div style="background:#fffbeb;border:2px solid #fde68a;border-radius:14px;padding:16px 20px;color:#92400e;font-weight:800;display:flex;align-items:center;gap:12px;"><i class="fas fa-battery-quarter" style="font-size:1.5rem;color:#f59e0b;"></i><div><div>⚠️ CRITICAL CREDIT WARNING (90% Used)</div><div style="font-size:0.82rem;font-weight:500;margin-top:2px;">SMS Credits-ku waxay u dhow yihiin inay dhammadaaan. Remaining: ' + dash.creditsRemaining + ' credits.</div></div></div>';
                } else if (dash.warningLevel === 'WARNING_75') {
                    warnBanner.innerHTML = '<div style="background:#e0f2fe;border:2px solid #bae6fd;border-radius:14px;padding:14px 18px;color:#0369a1;font-weight:700;display:flex;align-items:center;gap:12px;"><i class="fas fa-info-circle" style="font-size:1.3rem;color:#0284c7;"></i><div>SMS Credits Warning: 75% oo quota-gii waa la isticmaalay. Remaining: ' + dash.creditsRemaining + ' credits.</div></div>';
                } else {
                    warnBanner.innerHTML = '';
                }
            }

            cachedRecipients = await apiFetch('/school/recipients');
            populateRecipientsUI();
        } catch (e) {
            console.error('[loadSchoolSmsData]', e);
        }
    }

    function switchSchoolTab(tab) {
        currentSchoolTab = tab;
        ['dashboard','send','history','usage'].forEach(t => {
            const btn = document.getElementById('smstab-' + t);
            const panel = document.getElementById('sms-panel-' + t);
            if (btn) {
                btn.style.background = t === tab ? 'white' : 'transparent';
                btn.style.color = t === tab ? '#0284c7' : 'white';
            }
            if (panel) panel.style.display = t === tab ? 'block' : 'none';
        });

        if (tab === 'history') loadSchoolHistory();
        if (tab === 'usage') loadSchoolUsageDetails();
    }

    function switchSendSubtab(subtab) {
        currentSendSubtab = subtab;
        ['parents','students','teachers','broadcast'].forEach(s => {
            const btn = document.getElementById('sendtab-' + s);
            if (btn) {
                btn.style.background = s === subtab ? '#0284c7' : '#f1f5f9';
                btn.style.color = s === subtab ? 'white' : '#64748b';
            }
        });
        populateRecipientsUI();
    }

    function openSendWithGroup(subtab) {
        switchSchoolTab('send');
        switchSendSubtab(subtab);
    }

    function populateRecipientsUI() {
        if (!cachedRecipients) return;

        const listEl = document.getElementById('send-recipient-list');
        const titleEl = document.getElementById('send-group-title');
        const filterEl = document.getElementById('send-class-filter');

        if (!listEl) return;

        if (filterEl && cachedRecipients.classNames) {
            filterEl.innerHTML = '<option value="">Fasallada Dhammaan (All Classes)</option>' +
                cachedRecipients.classNames.map(c => '<option value="' + c + '">' + c + '</option>').join('');
        }

        let items = [];
        if (currentSendSubtab === 'parents') {
            items = cachedRecipients.parents || [];
            if (titleEl) titleEl.textContent = '👥 Dooro Waalidiinta (' + items.length + ' Total)';
        } else if (currentSendSubtab === 'students') {
            items = cachedRecipients.students || [];
            if (titleEl) titleEl.textContent = '🎓 Dooro Ardayda (' + items.length + ' Total)';
        } else if (currentSendSubtab === 'teachers') {
            items = cachedRecipients.teachers || [];
            if (titleEl) titleEl.textContent = '👨‍🏫 Dooro Macallimiinta & Shaqaalaha (' + items.length + ' Total)';
        } else if (currentSendSubtab === 'broadcast') {
            items = [...(cachedRecipients.parents||[]), ...(cachedRecipients.teachers||[])];
            if (titleEl) titleEl.textContent = '📢 Broadcast — Dhammaan Contacts (' + items.length + ' Total)';
        }

        const selectedClass = filterEl ? filterEl.value : '';
        if (selectedClass) {
            items = items.filter(i => i.className === selectedClass);
        }

        selectedRecipients = [...items];

        if (!items.length) {
            listEl.innerHTML = '<p style="color:#94a3b8;font-size:0.85rem;grid-column:1/-1;">Wax contacts ah ma lagu helin kooxdan.</p>';
        } else {
            listEl.innerHTML = items.map(item => `
                <label style="display:flex;align-items:center;gap:8px;font-size:0.8rem;padding:4px 6px;border-radius:6px;cursor:pointer;background:#f8fafc;">
                    <input type="checkbox" class="recipient-chk" data-phone="${item.phone}" data-name="${encodeURIComponent(item.name)}" data-role="${item.role}" checked onchange="SmsModule.updateSelectedCount()" style="accent-color:#0284c7;">
                    <div>
                        <div style="font-weight:700;color:#0f172a;">${item.name}</div>
                        <div style="font-size:0.72rem;color:#64748b;">${item.phone} ${item.className ? '• ' + item.className : ''}</div>
                    </div>
                </label>`).join('');
        }

        updateSelectedCount();
    }

    function filterRecipientsByClass() {
        populateRecipientsUI();
    }

    function selectAllRecipients(checked) {
        document.querySelectorAll('.recipient-chk').forEach(cb => cb.checked = checked);
        updateSelectedCount();
    }

    function updateSelectedCount() {
        const selected = document.querySelectorAll('.recipient-chk:checked');
        const targetCntEl = document.getElementById('sms-target-cnt');
        if (targetCntEl) targetCntEl.textContent = selected.length;
        onMessageInput();
    }

    function onMessageInput() {
        const text = document.getElementById('send-sms-text')?.value || '';
        const calc = calcSegments(text);

        const charEl = document.getElementById('sms-char-cnt');
        const segEl = document.getElementById('sms-seg-cnt');
        const badgeEl = document.getElementById('sms-type-badge');
        const reqEl = document.getElementById('sms-req-credits');

        if (charEl) charEl.textContent = calc.length;
        if (segEl) segEl.textContent = calc.segments;
        if (badgeEl) {
            badgeEl.textContent = calc.isUnicode ? 'Unicode / Somali (70 char/seg)' : 'GSM Standard (160 char/seg)';
            badgeEl.style.background = calc.isUnicode ? '#fef3c7' : '#f1f5f9';
            badgeEl.style.color = calc.isUnicode ? '#b45309' : '#475569';
        }

        const selectedCount = document.querySelectorAll('.recipient-chk:checked').length;
        const totalNeeded = selectedCount * calc.segments;
        if (reqEl) reqEl.textContent = totalNeeded;
    }

    async function submitSendSms() {
        const text = document.getElementById('send-sms-text')?.value?.trim();
        if (!text) { toast('Farriinta SMS-ka waa waajib.', 'error'); return; }

        const checkedBoxes = document.querySelectorAll('.recipient-chk:checked');
        if (!checkedBoxes.length) { toast('Dooro ugu yaraan hal recipient.', 'error'); return; }

        const recipients = [];
        checkedBoxes.forEach(cb => {
            recipients.push({
                phone: cb.dataset.phone,
                name: decodeURIComponent(cb.dataset.name),
                role: cb.dataset.role
            });
        });

        const btn = document.getElementById('btn-send-sms-submit');
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending SMS...'; }

        try {
            const res = await apiFetch('/school/send', 'POST', {
                recipients,
                message: text,
                messageType: currentSendSubtab.toUpperCase(),
                targetGroup: currentSendSubtab
            });

            toast(res.message, 'success');
            document.getElementById('send-sms-text').value = '';
            onMessageInput();
            loadSchoolSmsData();
        } catch (e) {
            toast(e.message, 'error');
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-paper-plane"></i> SEND SMS NOW'; }
        }
    }

    async function loadSchoolHistory() {
        try {
            const search = document.getElementById('hist-search-input')?.value || '';
            const status = document.getElementById('hist-status-filter')?.value || '';
            const d = await apiFetch('/school/history?search=' + encodeURIComponent(search) + '&status=' + status);

            const tbody = document.getElementById('school-history-tbody');
            if (!tbody) return;

            if (!d.logs || !d.logs.length) {
                tbody.innerHTML = '<tr><td colspan="7" style="padding:30px;text-align:center;color:#94a3b8;">Wali wax SMS history ah ma jiraan.</td></tr>';
                return;
            }

            tbody.innerHTML = d.logs.map(l => `
                <tr style="border-bottom:1px solid #f1f5f9;">
                    <td style="padding:12px 16px;color:#64748b;font-size:0.78rem;white-space:nowrap;">${new Date(l.sent_at).toLocaleString()}</td>
                    <td style="padding:12px;"><div style="font-weight:700;color:#0f172a;">${l.recipient_name||'—'}</div><div style="font-size:0.72rem;color:#94a3b8;">${l.recipient_role||''}</div></td>
                    <td style="padding:12px;color:#475569;font-weight:700;">${l.phone}</td>
                    <td style="padding:12px;color:#0f172a;max-width:280px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${l.message}">${l.message}</td>
                    <td style="padding:12px;color:#64748b;font-size:0.8rem;">${l.sender}</td>
                    <td style="padding:12px;text-align:center;font-weight:800;color:#0284c7;">${l.segments || 1}</td>
                    <td style="padding:12px;text-align:center;">${badge(l.status)}</td>
                </tr>`).join('');
        } catch (e) {
            console.error('[loadSchoolHistory]', e);
        }
    }

    function filterHistory() {
        loadSchoolHistory();
    }

    async function loadSchoolUsageDetails() {
        const wrap = document.getElementById('usage-panel-details');
        if (!wrap) return;
        try {
            const d = await apiFetch('/school/credits');
            const c = d.credits;
            wrap.innerHTML = `
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px;margin-bottom:20px;">
                <div style="background:#f8fafc;padding:18px;border-radius:14px;border:1px solid #e2e8f0;">
                    <div style="font-size:0.75rem;color:#64748b;font-weight:700;text-transform:uppercase;">Monthly Limit</div>
                    <div style="font-size:1.8rem;font-weight:900;color:#0f172a;">${c.monthly_limit.toLocaleString()} SMS</div>
                </div>
                <div style="background:#fffbeb;padding:18px;border-radius:14px;border:1px solid #fde68a;">
                    <div style="font-size:0.75rem;color:#b45309;font-weight:700;text-transform:uppercase;">Credits Used</div>
                    <div style="font-size:1.8rem;font-weight:900;color:#d97706;">${c.credits_used.toLocaleString()} SMS</div>
                </div>
                <div style="background:#ecfdf5;padding:18px;border-radius:14px;border:1px solid #a7f3d0;">
                    <div style="font-size:0.75rem;color:#047857;font-weight:700;text-transform:uppercase;">Credits Remaining</div>
                    <div style="font-size:1.8rem;font-weight:900;color:#059669;">${c.credits_remaining.toLocaleString()} SMS</div>
                </div>
            </div>
            <div style="background:#e0f2fe;padding:16px 20px;border-radius:12px;color:#0369a1;font-size:0.85rem;">
                <i class="fas fa-info-circle"></i> SMS Quota waa bishii mar cusbooneysiiyaa. Haddii aad u baahan tahay kordhin, fadlan xiriir Super Admin.
            </div>`;
        } catch (e) {
            wrap.innerHTML = '<div style="color:#dc2626;">Error: ' + e.message + '</div>';
        }
    }

    // =========================================================================
    // 2. SUPER ADMIN SMS MANAGEMENT UI (CENTRALIZED CONTROL)
    // NO SCHOOL-SPECIFIC SENDING FORMS ON SUPER ADMIN DASHBOARD
    // =========================================================================

    let currentAdminTab = 'overview';

    function renderAdminSmsManagement() {
        setTimeout(() => loadAdminSmsData(), 100);

        return `
        <div style="padding:24px;font-family:'Inter',sans-serif;">

            <div style="background:linear-gradient(135deg,#0f172a,#1e293b);border-radius:20px;padding:24px 28px;color:white;margin-bottom:24px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:16px;box-shadow:0 10px 25px rgba(15,23,42,0.2);">
                <div>
                    <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;">
                        <span style="background:rgba(56,189,248,0.2);color:#38bdf8;padding:4px 12px;border-radius:16px;font-size:0.78rem;font-weight:800;border:1px solid rgba(56,189,248,0.3);">⚙️ SUPER ADMIN CONTROL</span>
                    </div>
                    <h1 style="margin:0;font-size:1.6rem;font-weight:900;">Central SMS Management &amp; Monitoring</h1>
                    <p style="margin:4px 0 0;opacity:0.8;font-size:0.88rem;">Maamul dhammaan iskuulada, SMS credits-ka, gateway provider, iyo central logs</p>
                </div>
                <div style="display:flex;gap:10px;background:rgba(255,255,255,0.1);padding:6px;border-radius:14px;backdrop-filter:blur(4px);">
                    <button id="adm-smstab-overview" onclick="SmsModule.switchAdminTab('overview')" style="padding:10px 18px;border-radius:10px;border:none;font-weight:800;font-size:0.85rem;cursor:pointer;background:white;color:#0f172a;">📊 Overview</button>
                    <button id="adm-smstab-usage" onclick="SmsModule.switchAdminTab('usage')" style="padding:10px 18px;border-radius:10px;border:none;font-weight:800;font-size:0.85rem;cursor:pointer;background:transparent;color:white;">🏫 School SMS Usage</button>
                    <button id="adm-smstab-history" onclick="SmsModule.switchAdminTab('history')" style="padding:10px 18px;border-radius:10px;border:none;font-weight:800;font-size:0.85rem;cursor:pointer;background:transparent;color:white;">📜 Central History</button>
                    <button id="adm-smstab-provider" onclick="SmsModule.switchAdminTab('provider')" style="padding:10px 18px;border-radius:10px;border:none;font-weight:800;font-size:0.85rem;cursor:pointer;background:transparent;color:white;">⚙️ Provider API</button>
                </div>
            </div>

            <div id="adm-panel-overview">${renderAdminOverviewPanel()}</div>
            <div id="adm-panel-usage" style="display:none;">${renderAdminSchoolUsagePanel()}</div>
            <div id="adm-panel-history" style="display:none;">${renderAdminCentralHistoryPanel()}</div>
            <div id="adm-panel-provider" style="display:none;">${renderAdminProviderPanel()}</div>
        </div>`;
    }

    function renderAdminOverviewPanel() {
        return `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:16px;margin-bottom:24px;">
            <div style="background:white;border-radius:16px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
                <div style="font-size:0.75rem;color:#64748b;font-weight:800;text-transform:uppercase;">TOTAL SMS TODAY</div>
                <div id="adm-kpi-today" style="font-size:1.8rem;font-weight:900;color:#0f172a;margin-top:4px;"><i class="fas fa-spinner fa-spin" style="font-size:1rem;color:#cbd5e1;"></i></div>
            </div>
            <div style="background:white;border-radius:16px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
                <div style="font-size:0.75rem;color:#64748b;font-weight:800;text-transform:uppercase;">THIS MONTH (SYSTEM)</div>
                <div id="adm-kpi-month" style="font-size:1.8rem;font-weight:900;color:#0284c7;margin-top:4px;"><i class="fas fa-spinner fa-spin" style="font-size:1rem;color:#cbd5e1;"></i></div>
            </div>
            <div style="background:white;border-radius:16px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
                <div style="font-size:0.75rem;color:#64748b;font-weight:800;text-transform:uppercase;">TOTAL SENT (ALL TIME)</div>
                <div id="adm-kpi-total" style="font-size:1.8rem;font-weight:900;color:#4f46e5;margin-top:4px;"><i class="fas fa-spinner fa-spin" style="font-size:1rem;color:#cbd5e1;"></i></div>
            </div>
            <div style="background:white;border-radius:16px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
                <div style="font-size:0.75rem;color:#64748b;font-weight:800;text-transform:uppercase;">TOTAL FAILED</div>
                <div id="adm-kpi-failed" style="font-size:1.8rem;font-weight:900;color:#ef4444;margin-top:4px;"><i class="fas fa-spinner fa-spin" style="font-size:1rem;color:#cbd5e1;"></i></div>
            </div>
            <div style="background:white;border-radius:16px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
                <div style="font-size:0.75rem;color:#64748b;font-weight:800;text-transform:uppercase;">TOTAL CREDITS USED</div>
                <div id="adm-kpi-used" style="font-size:1.8rem;font-weight:900;color:#f59e0b;margin-top:4px;"><i class="fas fa-spinner fa-spin" style="font-size:1rem;color:#cbd5e1;"></i></div>
            </div>
            <div style="background:white;border-radius:16px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
                <div style="font-size:0.75rem;color:#64748b;font-weight:800;text-transform:uppercase;">TOTAL CREDITS REMAINING</div>
                <div id="adm-kpi-remaining" style="font-size:1.8rem;font-weight:900;color:#10b981;margin-top:4px;"><i class="fas fa-spinner fa-spin" style="font-size:1rem;color:#cbd5e1;"></i></div>
            </div>
        </div>

        <div style="background:white;border-radius:16px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
                <h3 style="margin:0;font-size:1rem;font-weight:900;color:#0f172a;">🏫 Quick School SMS Usage Overview</h3>
                <button onclick="SmsModule.switchAdminTab('usage')" style="background:#f1f5f9;color:#0f172a;border:none;padding:8px 14px;border-radius:8px;font-weight:800;font-size:0.8rem;cursor:pointer;">View All Schools <i class="fas fa-arrow-right"></i></button>
            </div>
            <div id="adm-quick-usage-list"><p style="color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i> Loading usage...</p></div>
        </div>`;
    }

    function renderAdminSchoolUsagePanel() {
        return `
        <div style="background:white;border-radius:18px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;flex-wrap:wrap;gap:12px;">
                <h3 style="margin:0;font-size:1.1rem;font-weight:900;color:#0f172a;"><i class="fas fa-school" style="color:#0284c7;"></i> School SMS Usage &amp; Credits Management</h3>
            </div>
            <div style="overflow-x:auto;">
                <table style="width:100%;border-collapse:collapse;font-size:0.83rem;">
                    <thead style="background:#f8fafc;">
                        <tr>
                            <th style="padding:14px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">School Name</th>
                            <th style="padding:14px;text-align:center;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">SMS Today</th>
                            <th style="padding:14px;text-align:center;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">SMS This Month</th>
                            <th style="padding:14px;text-align:center;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Credits Used</th>
                            <th style="padding:14px;text-align:center;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Credits Remaining</th>
                            <th style="padding:14px;text-align:center;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">SMS Status</th>
                            <th style="padding:14px;text-align:center;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Actions</th>
                        </tr>
                    </thead>
                    <tbody id="adm-usage-tbody">
                        <tr><td colspan="7" style="padding:30px;text-align:center;color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i> Iskuulada la soo qaadayaa...</td></tr>
                    </tbody>
                </table>
            </div>
        </div>`;
    }

    function renderAdminCentralHistoryPanel() {
        return `
        <div style="background:white;border-radius:18px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;flex-wrap:wrap;gap:12px;">
                <h3 style="margin:0;font-size:1.1rem;font-weight:900;color:#0f172a;"><i class="fas fa-history" style="color:#4f46e5;"></i> Centralized System SMS History</h3>
                <div style="display:flex;gap:10px;flex-wrap:wrap;">
                    <select id="adm-hist-school-filter" onchange="SmsModule.filterAdminHistory()" style="padding:8px 12px;border:1px solid #cbd5e1;border-radius:10px;font-size:0.85rem;">
                        <option value="">Iskuulada Dhammaan (All Schools)</option>
                    </select>
                    <input id="adm-hist-search" type="text" placeholder="Search phone, recipient, message..." style="padding:8px 14px;border:1px solid #cbd5e1;border-radius:10px;font-size:0.85rem;width:220px;" oninput="SmsModule.filterAdminHistory()">
                </div>
            </div>
            <div style="overflow-x:auto;">
                <table style="width:100%;border-collapse:collapse;font-size:0.83rem;">
                    <thead style="background:#f8fafc;">
                        <tr>
                            <th style="padding:12px 16px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Date / Time</th>
                            <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">School</th>
                            <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Recipient</th>
                            <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Phone</th>
                            <th style="padding:12px;text-align:left;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Message</th>
                            <th style="padding:12px;text-align:center;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Credits</th>
                            <th style="padding:12px;text-align:center;font-weight:800;color:#475569;font-size:0.72rem;text-transform:uppercase;">Status</th>
                        </tr>
                    </thead>
                    <tbody id="adm-history-tbody">
                        <tr><td colspan="7" style="padding:30px;text-align:center;color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i> Central history-ga la soo qaadayaa...</td></tr>
                    </tbody>
                </table>
            </div>
        </div>`;
    }

    function renderAdminProviderPanel() {
        return `
        <div style="background:white;border-radius:18px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;max-width:720px;">
            <h3 style="margin:0 0 18px;font-size:1.1rem;font-weight:900;color:#0f172a;"><i class="fas fa-sliders-h" style="color:#0284c7;"></i> SMS Gateway Provider Settings</h3>
            <form onsubmit="SmsModule.saveProviderSettings(event)" style="display:grid;gap:16px;">
                <div>
                    <label style="font-weight:700;font-size:0.85rem;color:#475569;display:block;margin-bottom:6px;">Provider Name</label>
                    <input id="prov-name" type="text" placeholder="e.g. Hormuud SMS API" style="width:100%;box-sizing:border-box;padding:10px 14px;border:2px solid #e2e8f0;border-radius:10px;font-size:0.9rem;">
                </div>
                <div>
                    <label style="font-weight:700;font-size:0.85rem;color:#475569;display:block;margin-bottom:6px;">API Endpoint URL</label>
                    <input id="prov-url" type="url" placeholder="https://api.sms-gateway.so/v1/send" style="width:100%;box-sizing:border-box;padding:10px 14px;border:2px solid #e2e8f0;border-radius:10px;font-size:0.9rem;">
                </div>
                <div>
                    <label style="font-weight:700;font-size:0.85rem;color:#475569;display:block;margin-bottom:6px;">API Key / Secret Token</label>
                    <input id="prov-key" type="password" placeholder="••••••••••••••••" style="width:100%;box-sizing:border-box;padding:10px 14px;border:2px solid #e2e8f0;border-radius:10px;font-size:0.9rem;">
                </div>
                <div>
                    <label style="font-weight:700;font-size:0.85rem;color:#475569;display:block;margin-bottom:6px;">Sender ID (Header)</label>
                    <input id="prov-sender" type="text" placeholder="XOGMAAL" style="width:100%;box-sizing:border-box;padding:10px 14px;border:2px solid #e2e8f0;border-radius:10px;font-size:0.9rem;">
                </div>
                <label style="display:flex;align-items:center;gap:10px;cursor:pointer;padding:10px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;">
                    <input type="checkbox" id="prov-active" checked style="width:18px;height:18px;accent-color:#0284c7;">
                    <span style="font-weight:700;color:#0f172a;font-size:0.88rem;">Enable Active SMS Gateway Dispatching</span>
                </label>
                <button type="submit" style="background:linear-gradient(135deg,#0284c7,#0369a1);color:white;border:none;padding:12px 24px;border-radius:10px;font-weight:800;cursor:pointer;font-size:0.95rem;display:flex;align-items:center;gap:8px;justify-content:center;">
                    <i class="fas fa-save"></i> Save Provider Credentials
                </button>
            </form>
        </div>`;
    }

    async function loadAdminSmsData() {
        try {
            const ov = await apiFetch('/admin/overview');
            const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = (val !== undefined ? val.toLocaleString() : '—'); };
            setVal('adm-kpi-today', ov.totalSmsToday);
            setVal('adm-kpi-month', ov.totalSmsThisMonth);
            setVal('adm-kpi-total', ov.totalSmsSent);
            setVal('adm-kpi-failed', ov.totalSmsFailed);
            setVal('adm-kpi-used', ov.totalCreditsUsed);
            setVal('adm-kpi-remaining', ov.totalCreditsRemaining);

            const usageData = await apiFetch('/admin/usage');
            renderQuickUsage(usageData.schools || []);
            renderFullSchoolUsageTable(usageData.schools || []);

            const schoolSel = document.getElementById('adm-hist-school-filter');
            if (schoolSel && usageData.schools) {
                schoolSel.innerHTML = '<option value="">Iskuulada Dhammaan (All Schools)</option>' +
                    usageData.schools.map(s => '<option value="' + s.schoolId + '">' + s.schoolName + '</option>').join('');
            }
        } catch (e) {
            console.error('[loadAdminSmsData]', e);
        }
    }

    function renderQuickUsage(schools) {
        const wrap = document.getElementById('adm-quick-usage-list');
        if (!wrap) return;
        if (!schools.length) {
            wrap.innerHTML = '<p style="color:#94a3b8;">Wax iskuul ah ma jiraan.</p>';
            return;
        }
        wrap.innerHTML = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;">' +
            schools.slice(0, 6).map(s => `
                <div style="background:#f8fafc;border-radius:12px;padding:14px;border:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;">
                    <div>
                        <div style="font-weight:800;color:#0f172a;font-size:0.9rem;">${s.schoolName}</div>
                        <div style="font-size:0.75rem;color:#64748b;">Month: ${s.smsThisMonth} SMS • Rem: ${s.creditsRemaining}</div>
                    </div>
                    ${badge(s.isEnabled ? 'ACTIVE' : 'DISABLED')}
                </div>`).join('') + '</div>';
    }

    function renderFullSchoolUsageTable(schools) {
        const tbody = document.getElementById('adm-usage-tbody');
        if (!tbody) return;
        if (!schools.length) {
            tbody.innerHTML = '<tr><td colspan="7" style="padding:30px;text-align:center;color:#94a3b8;">Iskuul ma jiro.</td></tr>';
            return;
        }
        tbody.innerHTML = schools.map(s => `
            <tr style="border-bottom:1px solid #f1f5f9;">
                <td style="padding:14px;font-weight:800;color:#0f172a;">${s.schoolName}</td>
                <td style="padding:14px;text-align:center;font-weight:700;color:#0f172a;">${s.smsToday}</td>
                <td style="padding:14px;text-align:center;font-weight:800;color:#0284c7;">${s.smsThisMonth}</td>
                <td style="padding:14px;text-align:center;font-weight:800;color:#f59e0b;">${s.creditsUsed.toLocaleString()}</td>
                <td style="padding:14px;text-align:center;font-weight:900;color:${s.creditsRemaining<=0?'#ef4444':'#10b981'};">${s.creditsRemaining.toLocaleString()}</td>
                <td style="padding:14px;text-align:center;">${badge(s.isEnabled ? 'ACTIVE' : 'DISABLED')}</td>
                <td style="padding:14px;text-align:center;">
                    <button onclick="SmsModule.openCreditModal('${s.schoolId}','${encodeURIComponent(s.schoolName)}',${s.monthlyLimit},${s.creditsRemaining},${s.isEnabled})" style="background:#e0f2fe;color:#0369a1;border:1px solid #bae6fd;padding:6px 12px;border-radius:8px;font-size:0.78rem;font-weight:800;cursor:pointer;margin-right:6px;">
                        <i class="fas fa-coins"></i> Manage Credits
                    </button>
                    <button onclick="SmsModule.toggleSchoolSmsStatus('${s.schoolId}',${!s.isEnabled})" style="background:${s.isEnabled?'#fee2e2':'#dcfce7'};color:${s.isEnabled?'#b91c1c':'#15803d'};border:none;padding:6px 10px;border-radius:8px;font-size:0.75rem;font-weight:800;cursor:pointer;">
                        ${s.isEnabled ? 'Disable' : 'Enable'}
                    </button>
                </td>
            </tr>`).join('');
    }

    function switchAdminTab(tab) {
        currentAdminTab = tab;
        ['overview','usage','history','provider'].forEach(t => {
            const btn = document.getElementById('adm-smstab-' + t);
            const panel = document.getElementById('adm-panel-' + t);
            if (btn) {
                btn.style.background = t === tab ? 'white' : 'transparent';
                btn.style.color = t === tab ? '#0f172a' : 'white';
            }
            if (panel) panel.style.display = t === tab ? 'block' : 'none';
        });

        if (tab === 'history') loadAdminHistory();
        if (tab === 'provider') loadAdminProviderSettings();
    }

    async function loadAdminHistory() {
        try {
            const schoolId = document.getElementById('adm-hist-school-filter')?.value || '';
            const search = document.getElementById('adm-hist-search')?.value || '';
            const d = await apiFetch('/admin/history?schoolId=' + schoolId + '&search=' + encodeURIComponent(search));

            const tbody = document.getElementById('adm-history-tbody');
            if (!tbody) return;

            if (!d.logs || !d.logs.length) {
                tbody.innerHTML = '<tr><td colspan="7" style="padding:30px;text-align:center;color:#94a3b8;">Wali wax central SMS history ah ma jiraan.</td></tr>';
                return;
            }

            tbody.innerHTML = d.logs.map(l => `
                <tr style="border-bottom:1px solid #f1f5f9;">
                    <td style="padding:12px 16px;color:#64748b;font-size:0.78rem;white-space:nowrap;">${new Date(l.sent_at).toLocaleString()}</td>
                    <td style="padding:12px;"><span style="background:#f1f5f9;color:#0f172a;padding:3px 8px;border-radius:8px;font-size:0.75rem;font-weight:800;">${l.school_name || l.school_id}</span></td>
                    <td style="padding:12px;"><div style="font-weight:700;color:#0f172a;">${l.recipient_name||'—'}</div><div style="font-size:0.72rem;color:#94a3b8;">${l.recipient_role||''}</div></td>
                    <td style="padding:12px;color:#475569;font-weight:700;">${l.phone}</td>
                    <td style="padding:12px;color:#0f172a;max-width:240px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${l.message}">${l.message}</td>
                    <td style="padding:12px;text-align:center;font-weight:800;color:#0284c7;">${l.credits_used || 1}</td>
                    <td style="padding:12px;text-align:center;">${badge(l.status)}</td>
                </tr>`).join('');
        } catch (e) {
            console.error('[loadAdminHistory]', e);
        }
    }

    function filterAdminHistory() {
        loadAdminHistory();
    }

    async function loadAdminProviderSettings() {
        try {
            const d = await apiFetch('/admin/provider');
            const p = d.provider || {};
            const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
            setVal('prov-name', p.provider_name || 'Hormuud SMS API');
            setVal('prov-url', p.api_url || '');
            setVal('prov-key', p.api_key || '');
            setVal('prov-sender', p.sender_id || 'XOGMAAL');
            const activeEl = document.getElementById('prov-active');
            if (activeEl) activeEl.checked = p.is_active !== 0;
        } catch (e) {
            console.error(e);
        }
    }

    async function saveProviderSettings(e) {
        e.preventDefault();
        try {
            await apiFetch('/admin/provider', 'POST', {
                providerName: document.getElementById('prov-name').value,
                apiUrl: document.getElementById('prov-url').value,
                apiKey: document.getElementById('prov-key').value,
                senderId: document.getElementById('prov-sender').value,
                isActive: document.getElementById('prov-active').checked
            });
            toast('✅ SMS Provider settings waa la keydiyay!', 'success');
        } catch (e) {
            toast(e.message, 'error');
        }
    }

    function openCreditModal(schoolId, encodedName, currentLimit, currentRemaining, isEnabled) {
        const schoolName = decodeURIComponent(encodedName);
        const existing = document.getElementById('admin-credit-modal-overlay');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'admin-credit-modal-overlay';
        overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;z-index:9999;padding:20px;backdrop-filter:blur(4px);';
        overlay.innerHTML = `
        <div style="background:white;border-radius:20px;max-width:480px;width:100%;padding:24px;box-shadow:0 25px 50px rgba(0,0,0,0.3);">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;">
                <h3 style="margin:0;font-size:1.1rem;font-weight:900;color:#0f172a;">💳 Manage Credits: ${schoolName}</h3>
                <button onclick="document.getElementById('admin-credit-modal-overlay').remove()" style="background:none;border:none;font-size:1.4rem;cursor:pointer;color:#64748b;">&times;</button>
            </div>

            <div style="display:grid;gap:14px;margin-bottom:20px;">
                <div>
                    <label style="font-weight:700;font-size:0.82rem;color:#475569;display:block;margin-bottom:6px;">Select Action</label>
                    <select id="cred-action-sel" style="width:100%;padding:10px 14px;border:2px solid #e2e8f0;border-radius:10px;font-size:0.9rem;font-weight:700;">
                        <option value="ASSIGN">ASSIGN / RESET — Geli Quota Cusub</option>
                        <option value="INCREASE">INCREASE — Kordhi Credits-ka (+)</option>
                        <option value="DECREASE">DECREASE — Dhim Credits-ka (-)</option>
                    </select>
                </div>
                <div>
                    <label style="font-weight:700;font-size:0.82rem;color:#475569;display:block;margin-bottom:6px;">Amount (SMS Credits)</label>
                    <input id="cred-amount-input" type="number" min="1" placeholder="e.g. 5000" value="5000" style="width:100%;box-sizing:border-box;padding:10px 14px;border:2px solid #e2e8f0;border-radius:10px;font-size:0.95rem;font-weight:700;">
                </div>
            </div>

            <div style="display:flex;justify-content:flex-end;gap:10px;">
                <button onclick="document.getElementById('admin-credit-modal-overlay').remove()" style="background:#f1f5f9;color:#475569;border:none;padding:10px 18px;border-radius:10px;font-weight:700;cursor:pointer;">Ka noqo</button>
                <button onclick="SmsModule.submitCreditChange('${schoolId}')" style="background:linear-gradient(135deg,#0284c7,#0369a1);color:white;border:none;padding:10px 22px;border-radius:10px;font-weight:800;cursor:pointer;">Save Changes</button>
            </div>
        </div>`;
        document.body.appendChild(overlay);
    }

    async function submitCreditChange(schoolId) {
        const action = document.getElementById('cred-action-sel')?.value;
        const amount = parseInt(document.getElementById('cred-amount-input')?.value || 0, 10);
        if (amount <= 0) { toast('Geli amount sax ah.', 'error'); return; }

        try {
            await apiFetch('/admin/credits', 'POST', { schoolId, action, amount, monthlyLimit: amount });
            toast('✅ Credits waa la cusbooneysiiyay!', 'success');
            document.getElementById('admin-credit-modal-overlay')?.remove();
            loadAdminSmsData();
        } catch (e) {
            toast(e.message, 'error');
        }
    }

    async function toggleSchoolSmsStatus(schoolId, isEnabled) {
        try {
            await apiFetch('/admin/credits', 'POST', { schoolId, action: 'TOGGLE_STATUS', isEnabled });
            toast(isEnabled ? '✅ SMS waa la fasaxay.' : '⛔ SMS waa la xiray.');
            loadAdminSmsData();
        } catch (e) {
            toast(e.message, 'error');
        }
    }

    // =========================================================================
    // EXPORT MODULE & HOOK App.getView
    // =========================================================================
    const SmsModule = {
        renderSchoolSmsCenter,
        renderAdminSmsManagement,
        switchSchoolTab, switchSendSubtab, openSendWithGroup,
        filterRecipientsByClass, selectAllRecipients, updateSelectedCount, onMessageInput, submitSendSms, filterHistory,
        switchAdminTab, filterAdminHistory, saveProviderSettings, openCreditModal, submitCreditChange, toggleSchoolSmsStatus
    };

    window.SmsModule = SmsModule;

    function hookApp() {
        if (!window.App) return;
        const orig = window.App.getView;
        window.App.getView = function (view, params = null) {
            switch (view) {
                case 'sms-center':
                case 'school-sms-center':
                case 'school-sms-send':
                case 'school-sms-history':
                case 'school-sms-usage':
                    return SmsModule.renderSchoolSmsCenter();

                case 'admin-sms-overview':
                case 'admin-sms-schools':
                case 'admin-sms-history':
                case 'admin-sms-credits':
                case 'admin-sms-provider':
                    return SmsModule.renderAdminSmsManagement();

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

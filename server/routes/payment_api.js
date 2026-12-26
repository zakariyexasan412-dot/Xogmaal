// ============================================================================
// XOGMAAL PAYMENT & COLLECTION API
// Mounted at: /api/payment
// All routes require authenticateToken (applied at mount point in server.js)
// School isolation is enforced server-side on every request
// ============================================================================

const express = require('express');
const router = express.Router();
const crypto = require('crypto');

// ─── Shared helpers (injected from server.js via app.locals) ─────────────────
function getKVHelper(req) {
    const { query } = req.app.locals.db || require('../config/db');
    return { query };
}

async function kvGet(query, key) {
    try {
        const rows = await query('SELECT store_value FROM system_kv_store WHERE store_key = ?', [key]);
        if (!rows.length) return null;
        const val = rows[0].store_value;
        try { return JSON.parse(val); } catch { return val; }
    } catch { return null; }
}

async function kvSet(query, key, value) {
    const valStr = typeof value === 'string' ? value : JSON.stringify(value);
    await query(
        'INSERT INTO system_kv_store (store_key, store_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE store_value = VALUES(store_value)',
        [key, valStr]
    );
}

// ─── ID generators ───────────────────────────────────────────────────────────
function genTxnId() {
    const ts = Date.now();
    const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
    return `TXN-${ts}-${rand}`;
}
function genReceiptNo() {
    const d = new Date();
    const ds = `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
    const seq = Math.floor(1000 + Math.random() * 9000);
    return `RCPT-${ds}-${seq}`;
}
function genInvoiceNo() {
    const d = new Date();
    const ds = `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}`;
    const seq = Math.floor(10000 + Math.random() * 90000);
    return `INV-${ds}-${seq}`;
}
function genRefundId() {
    return `REF-${Date.now()}-${Math.floor(Math.random()*10000)}`;
}
function genIdempotencyKey(schoolId, studentId, amount, feeType) {
    return `${schoolId}|${studentId}|${amount}|${feeType}|${new Date().toISOString().slice(0,10)}`;
}

// ─── School isolation helper ──────────────────────────────────────────────────
function resolveSchoolId(req) {
    if (req.user.role === 'superadmin') {
        return req.body.schoolId || req.query.schoolId || null; // null = all schools
    }
    return req.user.schoolId;
}

function assertSchoolAccess(req, recordSchoolId) {
    if (req.user.role === 'superadmin') return true;
    return req.user.schoolId === recordSchoolId;
}

// ─── Role permission check ────────────────────────────────────────────────────
const PERMISSIONS = {
    superadmin:  ['view_payments','create_payment','approve_payment','refund_payment','view_transactions','view_financial_reports','create_invoice','view_invoice','print_receipt','manage_school_finance','manage_providers'],
    admin:       ['view_payments','create_payment','approve_payment','refund_payment','view_transactions','view_financial_reports','create_invoice','view_invoice','print_receipt','manage_school_finance'],
    accountant:  ['view_payments','create_payment','approve_payment','view_transactions','view_financial_reports','create_invoice','view_invoice','print_receipt'],
    finance:     ['view_payments','create_payment','approve_payment','view_transactions','view_financial_reports','create_invoice','view_invoice','print_receipt'],
    bursar:      ['view_payments','create_payment','approve_payment','view_transactions','view_financial_reports','create_invoice','view_invoice','print_receipt'],
    cashier:     ['view_payments','create_payment','view_transactions','view_invoice','print_receipt'],
    teacher:     [],
    student:     [],
    parent:      []
};

function hasPermission(req, perm) {
    const role = (req.user && req.user.role) ? req.user.role.toLowerCase() : '';
    const allowed = PERMISSIONS[role] || [];
    return allowed.includes(perm);
}

function requirePerm(perm) {
    return (req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
        if (!hasPermission(req, perm)) {
            return res.status(403).json({ error: `Permission denied: requires '${perm}'` });
        }
        next();
    };
}

// ─── Audit logger ─────────────────────────────────────────────────────────────
async function auditPayment(req, action, details, amount, schoolId) {
    try {
        const { query } = require('../config/db');
        const entry = {
            id: `PAY-AUDIT-${Date.now()}-${Math.random().toString(36).substr(2,5)}`,
            timestamp: new Date().toISOString(),
            action,
            details,
            amount: amount || 0,
            schoolId: schoolId || 'global',
            performedBy: req.user ? req.user.username : 'system',
            performedRole: req.user ? req.user.role : 'none',
            ip: req.ip || '127.0.0.1'
        };
        // Append to global audit key
        const logs = await kvGet(query, 'sys_payment_audit') || [];
        logs.unshift(entry);
        if (logs.length > 5000) logs.splice(5000);
        await kvSet(query, 'sys_payment_audit', logs);
    } catch(e) { console.error('[PayAudit]', e.message); }
}

// ============================================================================
// PAYMENT PROVIDER FRAMEWORK
// ============================================================================

const BUILTIN_PROVIDERS = [
    { id: 'cash',          name: 'Cash',              type: 'cash',    isActive: true,  requiresApi: false, icon: '💵', description: 'Cash payment — instant confirmation' },
    { id: 'evc_plus',      name: 'EVC Plus',          type: 'mobile',  isActive: true,  requiresApi: true,  icon: '📱', description: 'EVC Plus mobile money (Hormuud)' },
    { id: 'zaad',          name: 'Zaad Service',      type: 'mobile',  isActive: true,  requiresApi: true,  icon: '📲', description: 'Zaad mobile money (Telesom)' },
    { id: 'sahal',         name: 'Sahal',             type: 'mobile',  isActive: true,  requiresApi: true,  icon: '📲', description: 'Sahal mobile money (Somtel)' },
    { id: 'bank_transfer', name: 'Bank Transfer',     type: 'bank',    isActive: true,  requiresApi: false, icon: '🏦', description: 'Direct bank transfer (manual verification)' },
    { id: 'card',          name: 'Card Payment',      type: 'card',    isActive: false, requiresApi: true,  icon: '💳', description: 'Debit/Credit card payment' },
    { id: 'online',        name: 'Online Payment',    type: 'online',  isActive: false, requiresApi: true,  icon: '🌐', description: 'Online payment gateway' },
    { id: 'mobile_money',  name: 'Mobile Money',      type: 'mobile',  isActive: true,  requiresApi: false, icon: '📱', description: 'Generic mobile money' },
    { id: 'other',         name: 'Other',             type: 'other',   isActive: true,  requiresApi: false, icon: '💰', description: 'Other payment method' }
];

// Provider engine: initiate payment
async function initiateProviderPayment(provider, amount, phone, reference, apiConfig) {
    // Cash is always instant success
    if (provider === 'cash' || provider === 'other' || provider === 'mobile_money') {
        return { status: 'SUCCESS', providerTxnId: `LOCAL-${Date.now()}`, message: 'Cash payment recorded' };
    }
    // Bank transfer requires manual confirmation
    if (provider === 'bank_transfer') {
        return { status: 'PENDING', providerTxnId: `BANK-${Date.now()}`, message: 'Awaiting bank confirmation' };
    }
    // Mobile money providers — check if API is configured
    if (apiConfig && apiConfig.apiEndpoint && apiConfig.apiKey) {
        // Real API call would go here with proper credentials
        // For now, return PENDING (requires manual or webhook confirmation)
        return { status: 'PENDING', providerTxnId: `${provider.toUpperCase()}-${Date.now()}`, message: `${provider} payment initiated — awaiting confirmation` };
    }
    // No API configured — treat as manual/offline
    return { status: 'PENDING', providerTxnId: `OFFLINE-${Date.now()}`, message: 'Payment pending — no API configured for this provider' };
}

// ============================================================================
// GET /api/payment/providers — List payment providers
// ============================================================================
router.get('/providers', async (req, res) => {
    try {
        const { query } = require('../config/db');
        const stored = await kvGet(query, 'sys_payment_providers') || [];
        // Merge builtins with stored configs
        const result = BUILTIN_PROVIDERS.map(bp => {
            const storedConf = stored.find(s => s.id === bp.id) || {};
            return { ...bp, ...storedConf };
        });
        // Append any custom providers
        stored.filter(s => !BUILTIN_PROVIDERS.find(bp => bp.id === s.id)).forEach(c => result.push(c));
        // Strip API secrets from non-superadmin responses
        if (req.user.role !== 'superadmin') {
            result.forEach(p => { delete p.apiKey; delete p.apiSecret; });
        }
        res.json({ providers: result });
    } catch(e) {
        res.status(500).json({ error: 'Failed to fetch providers' });
    }
});

// POST /api/payment/providers — Create/update provider (Super Admin only)
router.post('/providers', async (req, res) => {
    try {
        if (req.user.role !== 'superadmin') return res.status(403).json({ error: 'SuperAdmin only' });
        const { query } = require('../config/db');
        const { id, name, isActive, apiEndpoint, apiKey, apiSecret, notes } = req.body;
        if (!id) return res.status(400).json({ error: 'Provider ID required' });

        let stored = await kvGet(query, 'sys_payment_providers') || [];
        const idx = stored.findIndex(s => s.id === id);
        const update = { id, name, isActive: Boolean(isActive), apiEndpoint, apiKey, apiSecret, notes, updatedAt: new Date().toISOString(), updatedBy: req.user.username };
        if (idx >= 0) stored[idx] = { ...stored[idx], ...update };
        else stored.push(update);

        await kvSet(query, 'sys_payment_providers', stored);
        await auditPayment(req, 'PROVIDER_UPDATED', `Updated provider: ${id}`, 0, 'global');
        res.json({ success: true, message: `Provider '${id}' updated` });
    } catch(e) {
        res.status(500).json({ error: 'Failed to update provider' });
    }
});

// ============================================================================
// STUDENT LOOKUP
// GET /api/payment/student-lookup?q=name_or_id_or_phone&schoolId=xxx
// ============================================================================
router.get('/student-lookup', async (req, res) => {
    try {
        if (!hasPermission(req, 'create_payment')) return res.status(403).json({ error: 'Permission denied' });
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.query.schoolId;
        const q = (req.query.q || '').trim().toLowerCase();

        if (!q) return res.json({ students: [] });

        const studentsKey = `al_awal_${schoolId}_students`;
        const students = await kvGet(query, studentsKey) || [];

        const matches = students.filter(s => {
            const name = (s.name || s.fullName || '').toLowerCase();
            const id = (s.id || s.studentId || '').toLowerCase();
            const phone = (s.phone || s.contactPhone || '').toLowerCase();
            const parentPhone = (s.parentPhone || '').toLowerCase();
            return name.includes(q) || id.includes(q) || phone.includes(q) || parentPhone.includes(q);
        });

        // Enrich with fee summary
        const feesKey = `al_awal_${schoolId}_payment_fees`;
        const allFees = await kvGet(query, feesKey) || [];
        const txnsKey = `al_awal_${schoolId}_payment_transactions`;
        const allTxns = await kvGet(query, txnsKey) || [];

        const enriched = matches.slice(0, 20).map(s => {
            const stdFees = allFees.filter(f => f.studentId === s.id);
            const totalDue = stdFees.reduce((sum, f) => sum + (parseFloat(f.amount) || 0), 0);
            const totalPaid = allTxns.filter(t => t.studentId === s.id && t.status === 'SUCCESS').reduce((sum, t) => sum + (parseFloat(t.amount) || 0), 0);
            const balance = totalDue - totalPaid;
            return {
                id: s.id,
                name: s.name || s.fullName,
                class: s.class || s.className || s.classId,
                phone: s.phone || s.contactPhone,
                parentName: s.parentName || s.guardianName,
                parentPhone: s.parentPhone,
                totalDue,
                totalPaid,
                balance,
                fees: stdFees
            };
        });

        res.json({ students: enriched });
    } catch(e) {
        console.error('[student-lookup]', e);
        res.status(500).json({ error: 'Lookup failed' });
    }
});

// ============================================================================
// STUDENT FEES
// GET /api/payment/students/:studentId/fees?schoolId=xxx
// ============================================================================
router.get('/students/:studentId/fees', async (req, res) => {
    try {
        if (!hasPermission(req, 'view_payments')) return res.status(403).json({ error: 'Permission denied' });
        const { query } = require('../config/db');
        const { studentId } = req.params;
        const schoolId = resolveSchoolId(req) || req.query.schoolId;
        if (!schoolId) return res.status(400).json({ error: 'schoolId required' });

        const feesKey = `al_awal_${schoolId}_payment_fees`;
        const txnsKey = `al_awal_${schoolId}_payment_transactions`;

        const allFees = await kvGet(query, feesKey) || [];
        const allTxns = await kvGet(query, txnsKey) || [];

        const studentFees = allFees.filter(f => f.studentId === studentId);
        const studentTxns = allTxns.filter(t => t.studentId === studentId && t.status === 'SUCCESS');

        const summary = studentFees.map(fee => {
            const paidForFee = studentTxns.filter(t => t.feeId === fee.id).reduce((s, t) => s + parseFloat(t.amount||0), 0);
            const remaining = (parseFloat(fee.amount)||0) - paidForFee;
            return { ...fee, paidAmount: paidForFee, remainingBalance: remaining, status: remaining <= 0 ? 'PAID' : paidForFee > 0 ? 'PARTIAL' : 'UNPAID' };
        });

        const totalDue = studentFees.reduce((s, f) => s + parseFloat(f.amount||0), 0);
        const totalPaid = studentTxns.reduce((s, t) => s + parseFloat(t.amount||0), 0);

        res.json({ fees: summary, totalDue, totalPaid, balance: totalDue - totalPaid });
    } catch(e) {
        res.status(500).json({ error: 'Failed to fetch student fees' });
    }
});

// POST /api/payment/fees/auto-generate — Auto-generate monthly fees for a student
router.post('/fees/auto-generate', async (req, res) => {
    try {
        if (!hasPermission(req, 'manage_school_finance')) return res.status(403).json({ error: 'Permission denied' });
        const { query } = require('../config/db');
        const { studentId, studentName, classId, className, monthlyAmount, feeType, months, schoolId } = req.body;
        const sid = resolveSchoolId(req) || schoolId;
        if (!sid || !studentId || !monthlyAmount || !months || months.length === 0) {
            return res.status(400).json({ error: 'studentId, monthlyAmount, and months[] required' });
        }

        const feesKey = `al_awal_${sid}_payment_fees`;
        const existingFees = await kvGet(query, feesKey) || [];
        const newFees = [];

        for (const month of months) {
            const feeId = `FEE-${studentId}-${month.replace(/\s/g,'-')}-${Date.now()}`;
            const existing = existingFees.find(f => f.studentId === studentId && f.month === month && f.feeType === (feeType || 'Monthly Tuition'));
            if (!existing) {
                newFees.push({
                    id: feeId,
                    schoolId: sid,
                    studentId,
                    studentName,
                    classId,
                    className,
                    feeType: feeType || 'Monthly Tuition',
                    month,
                    amount: parseFloat(monthlyAmount),
                    status: 'UNPAID',
                    createdAt: new Date().toISOString(),
                    createdBy: req.user.username
                });
            }
        }

        const allFees = [...existingFees, ...newFees];
        await kvSet(query, feesKey, allFees);
        await auditPayment(req, 'FEES_AUTO_GENERATED', `Generated ${newFees.length} fees for student ${studentId}`, monthlyAmount * months.length, sid);

        res.json({ success: true, generated: newFees.length, fees: newFees });
    } catch(e) {
        res.status(500).json({ error: 'Failed to auto-generate fees' });
    }
});

// ============================================================================
// PAYMENT COLLECTION — Core
// POST /api/payment/collect
// ============================================================================
router.post('/collect', requirePerm('create_payment'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const {
            studentId, studentName, customerId, customerName,
            feeId, feeType, description,
            amount, currency,
            paymentMethod, providerName,
            phone, referenceNumber,
            idempotencyKey,
            schoolId: bodySchoolId
        } = req.body;

        const schoolId = req.user.role === 'superadmin' ? (bodySchoolId || 'global') : req.user.schoolId;
        const parsedAmount = parseFloat(amount);
        if (!parsedAmount || parsedAmount <= 0) return res.status(400).json({ error: 'Invalid amount' });
        if (!paymentMethod) return res.status(400).json({ error: 'paymentMethod required' });
        if (!studentId && !customerId) return res.status(400).json({ error: 'studentId or customerId required' });

        // ── Idempotency / Duplicate Check ──────────────────────────────────────
        const txnsKey = `al_awal_${schoolId}_payment_transactions`;
        const allTxns = await kvGet(query, txnsKey) || [];
        const iKey = idempotencyKey || genIdempotencyKey(schoolId, studentId || customerId, parsedAmount, feeType);

        const duplicate = allTxns.find(t => t.idempotencyKey === iKey && t.status !== 'FAILED' && t.status !== 'CANCELLED');
        if (duplicate) {
            return res.status(409).json({
                error: `DUPLICATE_PAYMENT: This payment was already recorded. Receipt: ${duplicate.receiptNumber}`,
                existingTransaction: duplicate,
                isDuplicate: true
            });
        }

        // ── Get provider config ────────────────────────────────────────────────
        const providers = await kvGet(query, 'sys_payment_providers') || [];
        const providerConf = providers.find(p => p.id === paymentMethod.toLowerCase());

        // ── Initiate provider ──────────────────────────────────────────────────
        const providerResult = await initiateProviderPayment(
            paymentMethod.toLowerCase(),
            parsedAmount,
            phone || '',
            referenceNumber || '',
            providerConf
        );

        // ── Generate IDs ───────────────────────────────────────────────────────
        const transactionId = genTxnId();
        const receiptNumber = providerResult.status === 'SUCCESS' ? genReceiptNo() : null;
        const now = new Date().toISOString();

        const txn = {
            id: transactionId,
            transactionId,
            schoolId,
            studentId: studentId || null,
            studentName: studentName || null,
            customerId: customerId || null,
            customerName: customerName || null,
            feeId: feeId || null,
            feeType: feeType || 'General',
            description: description || '',
            amount: parsedAmount,
            currency: currency || 'USD',
            paymentMethod,
            providerName: providerName || paymentMethod,
            providerTxnId: providerResult.providerTxnId,
            phone: phone || null,
            referenceNumber: referenceNumber || transactionId,
            receiptNumber,
            status: providerResult.status,  // SUCCESS | PENDING | FAILED
            idempotencyKey: iKey,
            createdAt: now,
            updatedAt: now,
            createdBy: req.user.username,
            createdByRole: req.user.role,
            note: providerResult.message
        };

        // ── Save transaction ───────────────────────────────────────────────────
        allTxns.unshift(txn);
        if (allTxns.length > 10000) allTxns.splice(10000);
        await kvSet(query, txnsKey, allTxns);

        // ── If SUCCESS: update fee status, create receipt, update account balance ──
        if (providerResult.status === 'SUCCESS') {
            // Update fee if linked
            if (feeId) {
                const feesKey = `al_awal_${schoolId}_payment_fees`;
                const fees = await kvGet(query, feesKey) || [];
                const feeIdx = fees.findIndex(f => f.id === feeId);
                if (feeIdx >= 0) {
                    const f = fees[feeIdx];
                    f.paidAmount = (parseFloat(f.paidAmount) || 0) + parsedAmount;
                    f.remainingBalance = (parseFloat(f.amount) || 0) - f.paidAmount;
                    f.status = f.remainingBalance <= 0 ? 'PAID' : 'PARTIAL';
                    f.lastPaymentAt = now;
                    fees[feeIdx] = f;
                    await kvSet(query, feesKey, fees);
                }
            }

            // Also mirror payment into MySQL `payments` table for unified reporting
            if (studentId) {
                try {
                    const { ensureStudentRow } = require('../services/schoolSyncService');
                    await ensureStudentRow(schoolId, studentId, { name: studentName || studentId });
                    await query(
                        `INSERT IGNORE INTO payments (id, school_id, fee_id, student_id, amount, payment_method, transaction_ref, phone_number, status, paid_at)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Completed', NOW())`,
                        [transactionId, schoolId, feeId || null, String(studentId), parsedAmount, paymentMethod, receiptNumber || transactionId, phone || null]
                    );
                } catch (_) {}
            }

            // Create receipt record
            const receiptsKey = `al_awal_${schoolId}_payment_receipts`;
            const receipts = await kvGet(query, receiptsKey) || [];
            receipts.unshift({
                id: receiptNumber,
                receiptNumber,
                transactionId,
                schoolId,
                studentId: studentId || null,
                studentName: studentName || null,
                customerId: customerId || null,
                feeType: feeType || 'General',
                paymentMethod,
                amount: parsedAmount,
                currency: currency || 'USD',
                previousBalance: null, // computed client-side
                remainingBalance: null,
                receivedBy: req.user.username,
                createdAt: now,
                isPrinted: false
            });
            if (receipts.length > 5000) receipts.splice(5000);
            await kvSet(query, receiptsKey, receipts);

            // Update account balance
            const accountsKey = `al_awal_${schoolId}_payment_accounts`;
            const accounts = await kvGet(query, accountsKey) || [];
            const accType = paymentMethod.toLowerCase().replace(/\s/g, '_');
            const accIdx = accounts.findIndex(a => a.type === accType);
            if (accIdx >= 0) {
                accounts[accIdx].balance = (parseFloat(accounts[accIdx].balance) || 0) + parsedAmount;
                accounts[accIdx].updatedAt = now;
            } else {
                accounts.push({ id: `ACC-${accType}-${schoolId}`, name: paymentMethod, type: accType, schoolId, balance: parsedAmount, status: 'Active', createdAt: now, updatedAt: now });
            }
            await kvSet(query, accountsKey, accounts);

            // Ledger entry
            const ledgerKey = `al_awal_${schoolId}_payment_ledger`;
            const ledger = await kvGet(query, ledgerKey) || [];
            ledger.unshift({
                id: `LED-${Date.now()}`,
                transactionId,
                schoolId,
                account: paymentMethod,
                debit: parsedAmount,
                credit: 0,
                description: `${feeType || 'Payment'} — ${studentName || customerId}`,
                reference: transactionId,
                createdAt: now
            });
            if (ledger.length > 20000) ledger.splice(20000);
            await kvSet(query, ledgerKey, ledger);

            // Notification
            const notifsKey = `al_awal_${schoolId}_payment_notifications`;
            const notifs = await kvGet(query, notifsKey) || [];
            notifs.unshift({
                id: `NOTIF-${Date.now()}`,
                schoolId,
                type: 'PAYMENT_SUCCESS',
                studentId: studentId || null,
                studentName: studentName || null,
                amount: parsedAmount,
                receiptNumber,
                message: `Payment of $${parsedAmount} received successfully. Receipt: ${receiptNumber}`,
                isSent: false,
                createdAt: now
            });
            if (notifs.length > 2000) notifs.splice(2000);
            await kvSet(query, notifsKey, notifs);
        }

        await auditPayment(req, 'PAYMENT_COLLECTED', `${paymentMethod} $${parsedAmount} for ${studentName || customerId}`, parsedAmount, schoolId);

        res.json({
            success: true,
            status: providerResult.status,
            transaction: txn,
            receiptNumber,
            message: providerResult.status === 'SUCCESS'
                ? `✅ Payment collected. Receipt: ${receiptNumber}`
                : `⏳ Payment ${providerResult.status}. ${providerResult.message}`
        });
    } catch(e) {
        console.error('[payment/collect]', e);
        res.status(500).json({ error: 'Payment collection failed: ' + e.message });
    }
});

// ============================================================================
// TRANSACTIONS
// GET /api/payment/transactions
// ============================================================================
router.get('/transactions', requirePerm('view_transactions'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req);
        const { status, method, studentId, dateFrom, dateTo, search, limit = 200, offset = 0 } = req.query;

        let allTxns = [];

        if (req.user.role === 'superadmin' && !schoolId) {
            // SuperAdmin: fetch all schools' transactions
            const allRows = await query('SELECT store_key, store_value FROM system_kv_store WHERE store_key LIKE ?', ['%_payment_transactions']);
            allRows.forEach(row => {
                try {
                    const txns = JSON.parse(row.store_value || '[]');
                    allTxns = allTxns.concat(txns);
                } catch {}
            });
        } else {
            const txnsKey = `al_awal_${schoolId}_payment_transactions`;
            allTxns = await kvGet(query, txnsKey) || [];
        }

        // Filters
        if (status) allTxns = allTxns.filter(t => t.status === status.toUpperCase());
        if (method) allTxns = allTxns.filter(t => (t.paymentMethod||'').toLowerCase() === method.toLowerCase());
        if (studentId) allTxns = allTxns.filter(t => t.studentId === studentId);
        if (dateFrom) allTxns = allTxns.filter(t => t.createdAt >= dateFrom);
        if (dateTo) allTxns = allTxns.filter(t => t.createdAt <= dateTo + 'T23:59:59');
        if (search) {
            const q = search.toLowerCase();
            allTxns = allTxns.filter(t =>
                (t.transactionId||'').toLowerCase().includes(q) ||
                (t.studentName||'').toLowerCase().includes(q) ||
                (t.studentId||'').toLowerCase().includes(q) ||
                (t.receiptNumber||'').toLowerCase().includes(q) ||
                (t.referenceNumber||'').toLowerCase().includes(q)
            );
        }

        // Sort newest first
        allTxns.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

        const total = allTxns.length;
        const paginated = allTxns.slice(Number(offset), Number(offset) + Number(limit));

        // Summary stats
        const totalAmount = allTxns.filter(t => t.status === 'SUCCESS').reduce((s, t) => s + parseFloat(t.amount||0), 0);
        const pendingAmount = allTxns.filter(t => t.status === 'PENDING').reduce((s, t) => s + parseFloat(t.amount||0), 0);

        res.json({ transactions: paginated, total, totalAmount, pendingAmount });
    } catch(e) {
        console.error('[transactions]', e);
        res.status(500).json({ error: 'Failed to fetch transactions' });
    }
});

// GET /api/payment/transactions/:id
router.get('/transactions/:id', requirePerm('view_transactions'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const { id } = req.params;
        const schoolId = resolveSchoolId(req) || req.query.schoolId;

        let txn = null;
        if (req.user.role === 'superadmin') {
            const allRows = await query('SELECT store_key, store_value FROM system_kv_store WHERE store_key LIKE ?', ['%_payment_transactions']);
            for (const row of allRows) {
                const txns = JSON.parse(row.store_value || '[]');
                txn = txns.find(t => t.id === id || t.transactionId === id);
                if (txn) break;
            }
        } else {
            const txnsKey = `al_awal_${schoolId}_payment_transactions`;
            const txns = await kvGet(query, txnsKey) || [];
            txn = txns.find(t => t.id === id || t.transactionId === id);
        }

        if (!txn) return res.status(404).json({ error: 'Transaction not found' });
        if (!assertSchoolAccess(req, txn.schoolId)) return res.status(403).json({ error: 'Access denied' });
        res.json({ transaction: txn });
    } catch(e) {
        res.status(500).json({ error: 'Failed to fetch transaction' });
    }
});

// POST /api/payment/transactions/:id/verify — Update transaction status (e.g. after provider callback)
router.post('/transactions/:id/verify', requirePerm('approve_payment'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const { id } = req.params;
        const { status, providerTxnId, note, schoolId: bodySchoolId } = req.body;
        const schoolId = req.user.role === 'superadmin' ? bodySchoolId : req.user.schoolId;

        const validStatuses = ['SUCCESS', 'FAILED', 'PENDING', 'CANCELLED'];
        if (!validStatuses.includes(status)) return res.status(400).json({ error: `Invalid status. Valid: ${validStatuses.join(', ')}` });

        const txnsKey = `al_awal_${schoolId}_payment_transactions`;
        const txns = await kvGet(query, txnsKey) || [];
        const idx = txns.findIndex(t => t.id === id || t.transactionId === id);
        if (idx < 0) return res.status(404).json({ error: 'Transaction not found' });

        const oldStatus = txns[idx].status;
        txns[idx].status = status;
        txns[idx].updatedAt = new Date().toISOString();
        txns[idx].verifiedBy = req.user.username;
        if (providerTxnId) txns[idx].providerTxnId = providerTxnId;
        if (note) txns[idx].note = note;

        // If newly SUCCESS: generate receipt if not already
        if (status === 'SUCCESS' && oldStatus !== 'SUCCESS' && !txns[idx].receiptNumber) {
            txns[idx].receiptNumber = genReceiptNo();
        }

        await kvSet(query, txnsKey, txns);
        await auditPayment(req, 'TRANSACTION_VERIFIED', `Status: ${oldStatus} → ${status}`, txns[idx].amount, schoolId);
        res.json({ success: true, transaction: txns[idx] });
    } catch(e) {
        res.status(500).json({ error: 'Failed to verify transaction' });
    }
});

// ============================================================================
// INVOICES
// POST /api/payment/invoices
// ============================================================================
router.post('/invoices', requirePerm('create_invoice'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const { studentId, studentName, customerId, customerName, items, dueDate, notes, schoolId: bodySchoolId } = req.body;
        const schoolId = req.user.role === 'superadmin' ? bodySchoolId : req.user.schoolId;

        if (!items || items.length === 0) return res.status(400).json({ error: 'Invoice items required' });

        const invoiceNumber = genInvoiceNo();
        const totalAmount = items.reduce((s, i) => s + parseFloat(i.amount||0) * (parseFloat(i.qty)||1), 0);
        const now = new Date().toISOString();

        const invoice = {
            id: invoiceNumber,
            invoiceNumber,
            schoolId,
            studentId: studentId || null,
            studentName: studentName || null,
            customerId: customerId || null,
            customerName: customerName || null,
            items: items.map(i => ({ ...i, amount: parseFloat(i.amount||0), qty: parseFloat(i.qty||1), subtotal: parseFloat(i.amount||0) * parseFloat(i.qty||1) })),
            totalAmount,
            paidAmount: 0,
            remainingAmount: totalAmount,
            status: 'UNPAID',  // UNPAID | PARTIALLY_PAID | PAID | OVERDUE | CANCELLED
            dueDate: dueDate || null,
            notes: notes || '',
            createdAt: now,
            updatedAt: now,
            createdBy: req.user.username
        };

        const invoicesKey = `al_awal_${schoolId}_invoices`;
        const invoices = await kvGet(query, invoicesKey) || [];
        invoices.unshift(invoice);
        if (invoices.length > 5000) invoices.splice(5000);
        await kvSet(query, invoicesKey, invoices);
        await auditPayment(req, 'INVOICE_CREATED', `Invoice ${invoiceNumber} $${totalAmount}`, totalAmount, schoolId);

        res.json({ success: true, invoice });
    } catch(e) {
        res.status(500).json({ error: 'Failed to create invoice' });
    }
});

// GET /api/payment/invoices
router.get('/invoices', requirePerm('view_invoice'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req);
        const { status, studentId, search, limit = 200, offset = 0 } = req.query;

        let invoices = [];
        if (req.user.role === 'superadmin' && !schoolId) {
            const allRows = await query('SELECT store_value FROM system_kv_store WHERE store_key LIKE ?', ['%_invoices']);
            allRows.forEach(r => { try { invoices = invoices.concat(JSON.parse(r.store_value || '[]')); } catch {} });
        } else {
            const sid = schoolId || req.user.schoolId;
            invoices = await kvGet(query, `al_awal_${sid}_invoices`) || [];
        }

        // Auto-mark overdue
        const today = new Date().toISOString().slice(0,10);
        invoices = invoices.map(inv => {
            if (inv.dueDate && inv.dueDate < today && inv.status === 'UNPAID') return { ...inv, status: 'OVERDUE' };
            return inv;
        });

        if (status) invoices = invoices.filter(i => i.status === status);
        if (studentId) invoices = invoices.filter(i => i.studentId === studentId);
        if (search) {
            const q = search.toLowerCase();
            invoices = invoices.filter(i => (i.invoiceNumber||'').toLowerCase().includes(q) || (i.studentName||'').toLowerCase().includes(q));
        }

        invoices.sort((a,b) => b.createdAt.localeCompare(a.createdAt));
        res.json({ invoices: invoices.slice(Number(offset), Number(offset) + Number(limit)), total: invoices.length });
    } catch(e) {
        res.status(500).json({ error: 'Failed to fetch invoices' });
    }
});

// GET /api/payment/invoices/:id
router.get('/invoices/:id', requirePerm('view_invoice'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const { id } = req.params;
        const schoolId = resolveSchoolId(req) || req.query.schoolId;
        const invoicesKey = `al_awal_${schoolId}_invoices`;
        const invoices = await kvGet(query, invoicesKey) || [];
        const inv = invoices.find(i => i.id === id || i.invoiceNumber === id);
        if (!inv) return res.status(404).json({ error: 'Invoice not found' });
        if (!assertSchoolAccess(req, inv.schoolId)) return res.status(403).json({ error: 'Access denied' });
        res.json({ invoice: inv });
    } catch(e) {
        res.status(500).json({ error: 'Failed to fetch invoice' });
    }
});

// POST /api/payment/invoices/:id/pay — Pay invoice (partial or full)
router.post('/invoices/:id/pay', requirePerm('create_payment'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const { id } = req.params;
        const { amount, paymentMethod, phone, referenceNumber, schoolId: bodySchoolId } = req.body;
        const schoolId = req.user.role === 'superadmin' ? bodySchoolId : req.user.schoolId;

        const invoicesKey = `al_awal_${schoolId}_invoices`;
        const invoices = await kvGet(query, invoicesKey) || [];
        const idx = invoices.findIndex(i => i.id === id || i.invoiceNumber === id);
        if (idx < 0) return res.status(404).json({ error: 'Invoice not found' });
        const inv = invoices[idx];
        if (!assertSchoolAccess(req, inv.schoolId)) return res.status(403).json({ error: 'Access denied' });
        if (inv.status === 'PAID' || inv.status === 'CANCELLED') return res.status(400).json({ error: `Invoice is ${inv.status}` });

        const payAmt = parseFloat(amount);
        if (!payAmt || payAmt <= 0) return res.status(400).json({ error: 'Invalid amount' });
        if (payAmt > inv.remainingAmount + 0.01) return res.status(400).json({ error: `Amount exceeds remaining balance ($${inv.remainingAmount})` });

        // Create payment transaction
        const transactionId = genTxnId();
        const receiptNumber = genReceiptNo();
        const now = new Date().toISOString();

        const txn = {
            id: transactionId,
            transactionId,
            schoolId,
            studentId: inv.studentId,
            studentName: inv.studentName,
            feeId: inv.id,
            feeType: `Invoice #${inv.invoiceNumber}`,
            description: `Payment for Invoice ${inv.invoiceNumber}`,
            amount: payAmt,
            currency: 'USD',
            paymentMethod: paymentMethod || 'Cash',
            referenceNumber: referenceNumber || transactionId,
            receiptNumber,
            status: 'SUCCESS',
            idempotencyKey: `INV-${id}-${payAmt}-${now.slice(0,16)}`,
            createdAt: now,
            updatedAt: now,
            createdBy: req.user.username,
            createdByRole: req.user.role
        };

        const txnsKey = `al_awal_${schoolId}_payment_transactions`;
        const txns = await kvGet(query, txnsKey) || [];
        txns.unshift(txn);
        await kvSet(query, txnsKey, txns);

        // Update invoice
        inv.paidAmount = (parseFloat(inv.paidAmount)||0) + payAmt;
        inv.remainingAmount = inv.totalAmount - inv.paidAmount;
        inv.status = inv.remainingAmount <= 0.01 ? 'PAID' : 'PARTIALLY_PAID';
        inv.updatedAt = now;
        if (!inv.payments) inv.payments = [];
        inv.payments.push({ amount: payAmt, paymentMethod, receiptNumber, paidAt: now, paidBy: req.user.username });
        invoices[idx] = inv;
        await kvSet(query, invoicesKey, invoices);

        await auditPayment(req, 'INVOICE_PAID', `$${payAmt} on Invoice ${inv.invoiceNumber}`, payAmt, schoolId);
        res.json({ success: true, invoice: inv, transaction: txn, receiptNumber });
    } catch(e) {
        res.status(500).json({ error: 'Failed to process invoice payment' });
    }
});

// POST /api/payment/invoices/:id/cancel
router.post('/invoices/:id/cancel', requirePerm('manage_school_finance'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const { id } = req.params;
        const schoolId = req.user.role === 'superadmin' ? req.body.schoolId : req.user.schoolId;
        const invoicesKey = `al_awal_${schoolId}_invoices`;
        const invoices = await kvGet(query, invoicesKey) || [];
        const idx = invoices.findIndex(i => i.id === id || i.invoiceNumber === id);
        if (idx < 0) return res.status(404).json({ error: 'Invoice not found' });
        invoices[idx].status = 'CANCELLED';
        invoices[idx].updatedAt = new Date().toISOString();
        invoices[idx].cancelledBy = req.user.username;
        await kvSet(query, invoicesKey, invoices);
        res.json({ success: true });
    } catch(e) {
        res.status(500).json({ error: 'Failed to cancel invoice' });
    }
});

// ============================================================================
// RECEIPTS
// ============================================================================
router.get('/receipts', requirePerm('print_receipt'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req);
        const { studentId, dateFrom, dateTo, search, limit = 200 } = req.query;

        let receipts = [];
        if (req.user.role === 'superadmin' && !schoolId) {
            const allRows = await query('SELECT store_value FROM system_kv_store WHERE store_key LIKE ?', ['%_payment_receipts']);
            allRows.forEach(r => { try { receipts = receipts.concat(JSON.parse(r.store_value||'[]')); } catch {} });
        } else {
            const sid = schoolId || req.user.schoolId;
            receipts = await kvGet(query, `al_awal_${sid}_payment_receipts`) || [];
        }

        if (studentId) receipts = receipts.filter(r => r.studentId === studentId);
        if (dateFrom) receipts = receipts.filter(r => r.createdAt >= dateFrom);
        if (dateTo) receipts = receipts.filter(r => r.createdAt <= dateTo + 'T23:59:59');
        if (search) {
            const q = search.toLowerCase();
            receipts = receipts.filter(r => (r.receiptNumber||'').toLowerCase().includes(q) || (r.studentName||'').toLowerCase().includes(q));
        }
        receipts.sort((a,b) => b.createdAt.localeCompare(a.createdAt));
        res.json({ receipts: receipts.slice(0, Number(limit)), total: receipts.length });
    } catch(e) {
        res.status(500).json({ error: 'Failed to fetch receipts' });
    }
});

router.get('/receipts/:id', requirePerm('print_receipt'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const { id } = req.params;
        const schoolId = resolveSchoolId(req) || req.query.schoolId;
        const receiptsKey = `al_awal_${schoolId}_payment_receipts`;
        const receipts = await kvGet(query, receiptsKey) || [];
        const receipt = receipts.find(r => r.id === id || r.receiptNumber === id);
        if (!receipt) return res.status(404).json({ error: 'Receipt not found' });
        if (!assertSchoolAccess(req, receipt.schoolId)) return res.status(403).json({ error: 'Access denied' });

        // Also get school info for receipt header
        const schoolsRaw = await kvGet(query, 'zaakir_schools') || [];
        const school = schoolsRaw.find(s => s.id === schoolId) || {};
        res.json({ receipt, school: { name: school.name, logo: school.logoUrl, phone: school.phone, address: school.address } });
    } catch(e) {
        res.status(500).json({ error: 'Failed to fetch receipt' });
    }
});

// ============================================================================
// REFUNDS
// ============================================================================
router.post('/refunds', requirePerm('refund_payment'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const { transactionId, amount, reason, schoolId: bodySchoolId } = req.body;
        const schoolId = req.user.role === 'superadmin' ? bodySchoolId : req.user.schoolId;

        if (!transactionId || !amount || !reason) return res.status(400).json({ error: 'transactionId, amount, and reason required' });

        // Find original transaction
        const txnsKey = `al_awal_${schoolId}_payment_transactions`;
        const txns = await kvGet(query, txnsKey) || [];
        const txn = txns.find(t => t.id === transactionId || t.transactionId === transactionId);
        if (!txn) return res.status(404).json({ error: 'Original transaction not found' });
        if (!assertSchoolAccess(req, txn.schoolId)) return res.status(403).json({ error: 'Access denied' });
        if (txn.status !== 'SUCCESS' && txn.status !== 'VERIFIED') return res.status(400).json({ error: 'Can only refund successful transactions' });

        const refundAmt = parseFloat(amount);
        if (refundAmt > txn.amount) return res.status(400).json({ error: 'Refund amount exceeds original payment' });

        const refundId = genRefundId();
        const now = new Date().toISOString();
        const refund = {
            id: refundId,
            schoolId,
            transactionId,
            originalAmount: txn.amount,
            refundAmount: refundAmt,
            reason,
            requestedBy: req.user.username,
            requestedAt: now,
            status: req.user.role === 'superadmin' ? 'APPROVED' : 'PENDING',  // SuperAdmin auto-approves
            approvedBy: req.user.role === 'superadmin' ? req.user.username : null,
            approvedAt: req.user.role === 'superadmin' ? now : null,
            processedAt: null
        };

        const refundsKey = `al_awal_${schoolId}_refunds`;
        const refunds = await kvGet(query, refundsKey) || [];
        refunds.unshift(refund);
        await kvSet(query, refundsKey, refunds);

        // If auto-approved: mark original transaction as REFUNDED
        if (refund.status === 'APPROVED') {
            const txnIdx = txns.findIndex(t => t.id === transactionId || t.transactionId === transactionId);
            if (txnIdx >= 0) {
                txns[txnIdx].status = 'REFUNDED';
                txns[txnIdx].refundId = refundId;
                txns[txnIdx].updatedAt = now;
            }
            await kvSet(query, txnsKey, txns);
        }

        await auditPayment(req, 'REFUND_REQUESTED', `Refund $${refundAmt} on ${transactionId}`, refundAmt, schoolId);
        res.json({ success: true, refund });
    } catch(e) {
        res.status(500).json({ error: 'Failed to create refund' });
    }
});

router.get('/refunds', requirePerm('refund_payment'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req);
        let refunds = [];

        if (req.user.role === 'superadmin' && !schoolId) {
            const allRows = await query('SELECT store_value FROM system_kv_store WHERE store_key LIKE ?', ['%_refunds']);
            allRows.forEach(r => { try { refunds = refunds.concat(JSON.parse(r.store_value||'[]')); } catch {} });
        } else {
            const sid = schoolId || req.user.schoolId;
            refunds = await kvGet(query, `al_awal_${sid}_refunds`) || [];
        }
        refunds.sort((a,b) => b.requestedAt.localeCompare(a.requestedAt));
        res.json({ refunds, total: refunds.length });
    } catch(e) {
        res.status(500).json({ error: 'Failed to fetch refunds' });
    }
});

router.post('/refunds/:id/approve', async (req, res) => {
    try {
        if (req.user.role !== 'superadmin' && !hasPermission(req, 'refund_payment')) {
            return res.status(403).json({ error: 'Permission denied' });
        }
        const { query } = require('../config/db');
        const { id } = req.params;
        const { action, schoolId: bodySchoolId } = req.body; // action: APPROVED | REJECTED
        const schoolId = req.user.role === 'superadmin' ? bodySchoolId : req.user.schoolId;

        const refundsKey = `al_awal_${schoolId}_refunds`;
        const refunds = await kvGet(query, refundsKey) || [];
        const idx = refunds.findIndex(r => r.id === id);
        if (idx < 0) return res.status(404).json({ error: 'Refund not found' });

        const now = new Date().toISOString();
        refunds[idx].status = action === 'APPROVED' ? 'APPROVED' : 'REJECTED';
        refunds[idx].approvedBy = req.user.username;
        refunds[idx].approvedAt = now;
        refunds[idx].processedAt = now;
        await kvSet(query, refundsKey, refunds);

        if (action === 'APPROVED') {
            const txnsKey = `al_awal_${schoolId}_payment_transactions`;
            const txns = await kvGet(query, txnsKey) || [];
            const tIdx = txns.findIndex(t => t.id === refunds[idx].transactionId || t.transactionId === refunds[idx].transactionId);
            if (tIdx >= 0) { txns[tIdx].status = 'REFUNDED'; txns[tIdx].updatedAt = now; }
            await kvSet(query, txnsKey, txns);
        }

        await auditPayment(req, `REFUND_${action}`, `Refund ${id} ${action}`, refunds[idx].refundAmount, schoolId);
        res.json({ success: true, refund: refunds[idx] });
    } catch(e) {
        res.status(500).json({ error: 'Failed to process refund decision' });
    }
});

// ============================================================================
// FINANCIAL ACCOUNTS
// ============================================================================
router.get('/accounts', requirePerm('view_financial_reports'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId;
        const accounts = await kvGet(query, `al_awal_${schoolId}_payment_accounts`) || [];
        // Compute totals
        const totalBalance = accounts.reduce((s, a) => s + parseFloat(a.balance||0), 0);
        res.json({ accounts, totalBalance });
    } catch(e) {
        res.status(500).json({ error: 'Failed to fetch accounts' });
    }
});

router.post('/accounts', requirePerm('manage_school_finance'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const { name, type, initialBalance, schoolId: bodySchoolId } = req.body;
        const schoolId = req.user.role === 'superadmin' ? bodySchoolId : req.user.schoolId;
        if (!name || !type) return res.status(400).json({ error: 'name and type required' });

        const accountsKey = `al_awal_${schoolId}_payment_accounts`;
        const accounts = await kvGet(query, accountsKey) || [];
        const acc = {
            id: `ACC-${Date.now()}`,
            schoolId,
            name,
            type,
            balance: parseFloat(initialBalance||0),
            status: 'Active',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            createdBy: req.user.username
        };
        accounts.push(acc);
        await kvSet(query, accountsKey, accounts);
        res.json({ success: true, account: acc });
    } catch(e) {
        res.status(500).json({ error: 'Failed to create account' });
    }
});

router.get('/accounts/:id/ledger', requirePerm('view_financial_reports'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.query.schoolId || req.user.schoolId;
        const { id } = req.params;
        const ledger = await kvGet(query, `al_awal_${schoolId}_payment_ledger`) || [];
        const filtered = id === 'all' ? ledger : ledger.filter(e => e.account.toLowerCase().includes(id.toLowerCase()));
        filtered.sort((a,b) => b.createdAt.localeCompare(a.createdAt));
        const totalDebit = filtered.reduce((s,e) => s + parseFloat(e.debit||0), 0);
        const totalCredit = filtered.reduce((s,e) => s + parseFloat(e.credit||0), 0);
        res.json({ entries: filtered.slice(0,500), totalDebit, totalCredit, balance: totalDebit - totalCredit });
    } catch(e) {
        res.status(500).json({ error: 'Failed to fetch ledger' });
    }
});

// ============================================================================
// REPORTS
// ============================================================================
router.get('/reports/summary', requirePerm('view_financial_reports'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId;
        const today = new Date();
        const todayStr = today.toISOString().slice(0,10);
        const monthStr = today.toISOString().slice(0,7);
        const yearStr = today.toISOString().slice(0,4);

        let allTxns = [];
        if (req.user.role === 'superadmin' && !schoolId) {
            const rows = await query('SELECT store_value FROM system_kv_store WHERE store_key LIKE ?', ['%_payment_transactions']);
            rows.forEach(r => { try { allTxns = allTxns.concat(JSON.parse(r.store_value||'[]')); } catch {} });
        } else {
            allTxns = await kvGet(query, `al_awal_${schoolId}_payment_transactions`) || [];
        }

        const success = allTxns.filter(t => t.status === 'SUCCESS');
        const todayTxns = success.filter(t => t.createdAt.startsWith(todayStr));
        const monthTxns = success.filter(t => t.createdAt.startsWith(monthStr));
        const yearTxns = success.filter(t => t.createdAt.startsWith(yearStr));

        // Payment method breakdown
        const methodBreakdown = {};
        success.forEach(t => {
            const m = t.paymentMethod || 'Unknown';
            if (!methodBreakdown[m]) methodBreakdown[m] = { count: 0, amount: 0 };
            methodBreakdown[m].count++;
            methodBreakdown[m].amount += parseFloat(t.amount||0);
        });

        // Daily chart (last 30 days)
        const dailyChart = {};
        for (let i = 29; i >= 0; i--) {
            const d = new Date(today); d.setDate(d.getDate() - i);
            const ds = d.toISOString().slice(0,10);
            dailyChart[ds] = success.filter(t => t.createdAt.startsWith(ds)).reduce((s,t) => s + parseFloat(t.amount||0), 0);
        }

        // School comparison (SuperAdmin only)
        let schoolComparison = null;
        if (req.user.role === 'superadmin') {
            const schools = await kvGet(query, 'zaakir_schools') || [];
            schoolComparison = await Promise.all(schools.map(async s => {
                const sTxns = await kvGet(query, `al_awal_${s.id}_payment_transactions`) || [];
                const sSuccess = sTxns.filter(t => t.status === 'SUCCESS');
                return {
                    schoolId: s.id,
                    schoolName: s.name,
                    totalRevenue: sSuccess.reduce((sum,t) => sum + parseFloat(t.amount||0), 0),
                    transactionCount: sSuccess.length,
                    pending: sTxns.filter(t => t.status === 'PENDING').length,
                    failed: sTxns.filter(t => t.status === 'FAILED').length
                };
            }));
        }

        res.json({
            totalRevenue: success.reduce((s,t) => s + parseFloat(t.amount||0), 0),
            totalCollection: success.reduce((s,t) => s + parseFloat(t.amount||0), 0),
            totalTransactions: allTxns.length,
            successfulTransactions: success.length,
            pendingTransactions: allTxns.filter(t => t.status === 'PENDING').length,
            failedTransactions: allTxns.filter(t => t.status === 'FAILED').length,
            refundedTransactions: allTxns.filter(t => t.status === 'REFUNDED').length,
            todayCollection: todayTxns.reduce((s,t) => s + parseFloat(t.amount||0), 0),
            todayCount: todayTxns.length,
            monthlyCollection: monthTxns.reduce((s,t) => s + parseFloat(t.amount||0), 0),
            monthlyCount: monthTxns.length,
            yearlyCollection: yearTxns.reduce((s,t) => s + parseFloat(t.amount||0), 0),
            yearlyCount: yearTxns.length,
            methodBreakdown,
            dailyChart,
            schoolComparison
        });
    } catch(e) {
        console.error('[reports/summary]', e);
        res.status(500).json({ error: 'Failed to generate summary' });
    }
});

router.get('/reports/daily', requirePerm('view_financial_reports'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId;
        const date = req.query.date || new Date().toISOString().slice(0,10);
        const txnsKey = `al_awal_${schoolId}_payment_transactions`;
        const allTxns = await kvGet(query, txnsKey) || [];
        const dayTxns = allTxns.filter(t => t.createdAt.startsWith(date));
        const success = dayTxns.filter(t => t.status === 'SUCCESS');
        res.json({
            date,
            transactions: dayTxns,
            totalCollection: success.reduce((s,t) => s + parseFloat(t.amount||0), 0),
            count: success.length,
            pending: dayTxns.filter(t => t.status === 'PENDING').length,
            failed: dayTxns.filter(t => t.status === 'FAILED').length
        });
    } catch(e) {
        res.status(500).json({ error: 'Failed to generate daily report' });
    }
});

router.get('/reports/monthly', requirePerm('view_financial_reports'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId;
        const month = req.query.month || new Date().toISOString().slice(0,7);
        const txnsKey = `al_awal_${schoolId}_payment_transactions`;
        const allTxns = await kvGet(query, txnsKey) || [];
        const monthTxns = allTxns.filter(t => t.createdAt.startsWith(month));
        const success = monthTxns.filter(t => t.status === 'SUCCESS');

        // Group by day
        const byDay = {};
        success.forEach(t => {
            const d = t.createdAt.slice(0,10);
            if (!byDay[d]) byDay[d] = { date: d, amount: 0, count: 0 };
            byDay[d].amount += parseFloat(t.amount||0);
            byDay[d].count++;
        });

        // Group by fee type
        const byFeeType = {};
        success.forEach(t => {
            const ft = t.feeType || 'General';
            if (!byFeeType[ft]) byFeeType[ft] = { feeType: ft, amount: 0, count: 0 };
            byFeeType[ft].amount += parseFloat(t.amount||0);
            byFeeType[ft].count++;
        });

        res.json({
            month,
            transactions: monthTxns,
            totalCollection: success.reduce((s,t) => s + parseFloat(t.amount||0), 0),
            count: success.length,
            byDay: Object.values(byDay).sort((a,b) => a.date.localeCompare(b.date)),
            byFeeType: Object.values(byFeeType)
        });
    } catch(e) {
        res.status(500).json({ error: 'Failed to generate monthly report' });
    }
});

router.get('/reports/outstanding', requirePerm('view_financial_reports'), async (req, res) => {
    try {
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId;
        const fees = await kvGet(query, `al_awal_${schoolId}_payment_fees`) || [];
        const txns = (await kvGet(query, `al_awal_${schoolId}_payment_transactions`) || []).filter(t => t.status === 'SUCCESS');

        const outstanding = fees
            .filter(f => f.status !== 'PAID')
            .map(f => {
                const paid = txns.filter(t => t.feeId === f.id).reduce((s,t) => s + parseFloat(t.amount||0), 0);
                const remaining = parseFloat(f.amount||0) - paid;
                return { ...f, paidAmount: paid, remainingBalance: remaining, status: remaining <= 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID' };
            })
            .filter(f => f.remainingBalance > 0);

        const totalOutstanding = outstanding.reduce((s,f) => s + f.remainingBalance, 0);
        res.json({ fees: outstanding, totalOutstanding, count: outstanding.length });
    } catch(e) {
        res.status(500).json({ error: 'Failed to generate outstanding report' });
    }
});

// ============================================================================
// GET /api/payment/dashboard/stats — Quick stats for dashboard cards
// ============================================================================
router.get('/dashboard/stats', requirePerm('view_financial_reports'), async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId;
        const today = new Date().toISOString().slice(0,10);
        const month = new Date().toISOString().slice(0,7);

        let txns = [];
        if (req.user.role === 'superadmin' && !schoolId) {
            const rows = await query('SELECT store_value FROM system_kv_store WHERE store_key LIKE ?', ['%_payment_transactions']);
            rows.forEach(r => { try { txns = txns.concat(JSON.parse(r.store_value||'[]')); } catch {} });
        } else {
            txns = await kvGet(query, `al_awal_${schoolId}_payment_transactions`) || [];
        }

        const success = txns.filter(t => t.status === 'SUCCESS');
        const fees = await kvGet(query, `al_awal_${schoolId}_payment_fees`) || [];
        const invoices = await kvGet(query, `al_awal_${schoolId}_invoices`) || [];

        res.json({
            todayCollection: success.filter(t => t.createdAt.startsWith(today)).reduce((s,t) => s + parseFloat(t.amount||0), 0),
            monthlyCollection: success.filter(t => t.createdAt.startsWith(month)).reduce((s,t) => s + parseFloat(t.amount||0), 0),
            totalRevenue: success.reduce((s,t) => s + parseFloat(t.amount||0), 0),
            pendingPayments: txns.filter(t => t.status === 'PENDING').length,
            failedPayments: txns.filter(t => t.status === 'FAILED').length,
            totalFees: fees.reduce((s,f) => s + parseFloat(f.amount||0), 0),
            paidFees: success.reduce((s,t) => s + parseFloat(t.amount||0), 0),
            unpaidFees: fees.filter(f => f.status === 'UNPAID').reduce((s,f) => s + parseFloat(f.amount||0), 0),
            overdueInvoices: invoices.filter(i => i.status === 'OVERDUE').length,
            pendingRefunds: (await kvGet(query, `al_awal_${schoolId}_refunds`) || []).filter(r => r.status === 'PENDING').length
        });
    } catch(e) {
        res.status(500).json({ error: 'Failed to fetch dashboard stats' });
    }
});

// ============================================================================
// PAYMENT AUDIT LOGS
// ============================================================================
router.get('/audit-logs', async (req, res) => {
    try {
        if (!req.user || (req.user.role !== 'superadmin' && req.user.role !== 'admin')) {
            return res.status(403).json({ error: 'Access denied' });
        }
        const { query } = require('../config/db');
        let logs = await kvGet(query, 'sys_payment_audit') || [];
        if (req.user.role !== 'superadmin') {
            logs = logs.filter(l => l.schoolId === req.user.schoolId);
        }
        res.json({ logs: logs.slice(0, 500), total: logs.length });
    } catch(e) {
        res.status(500).json({ error: 'Failed to fetch audit logs' });
    }
});

// ============================================================================
// NOTIFICATIONS
// ============================================================================
router.get('/notifications', requirePerm('view_payments'), async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId;
        const notifs = await kvGet(query, `al_awal_${schoolId}_payment_notifications`) || [];
        res.json({ notifications: notifs.slice(0, 100) });
    } catch(e) {
        res.status(500).json({ error: 'Failed to fetch notifications' });
    }
});

// ============================================================================
// SCHOOL LEVEL FEE CONFIGURATIONS (Primary, Middle, High)
// ============================================================================
router.get('/level-configs', requirePerm('view_financial_reports'), async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId;
        const rows = await query('SELECT * FROM school_level_fees WHERE school_id = ?', [schoolId]);
        if (!rows.length) {
            // Return defaults
            return res.json({
                configs: [
                    { level_key: 'primary', monthly_fee: 50, annual_fee: 550, registration_fee: 30, exam_fee: 15, due_day: 1, currency: 'USD' },
                    { level_key: 'middle',  monthly_fee: 70, annual_fee: 770, registration_fee: 40, exam_fee: 20, due_day: 1, currency: 'USD' },
                    { level_key: 'high',    monthly_fee: 90, annual_fee: 990, registration_fee: 50, exam_fee: 25, due_day: 1, currency: 'USD' }
                ]
            });
        }
        res.json({ configs: rows });
    } catch(e) {
        res.status(500).json({ error: 'Failed to fetch level configs', details: e.message });
    }
});

router.post('/level-configs', requirePerm('manage_school_finance'), async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId;
        const { configs } = req.body;
        if (!Array.isArray(configs)) return res.status(400).json({ error: 'configs must be an array' });

        for (const c of configs) {
            const id = `SLF-${schoolId}-${c.level_key}`;
            await query(`
                INSERT INTO school_level_fees (id, school_id, level_key, monthly_fee, annual_fee, registration_fee, exam_fee, due_day, currency)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
                    monthly_fee = VALUES(monthly_fee),
                    annual_fee = VALUES(annual_fee),
                    registration_fee = VALUES(registration_fee),
                    exam_fee = VALUES(exam_fee),
                    due_day = VALUES(due_day),
                    currency = VALUES(currency)
            `, [id, schoolId, c.level_key, c.monthly_fee || 50, c.annual_fee || 550, c.registration_fee || 30, c.exam_fee || 15, c.due_day || 1, c.currency || 'USD']);
        }
        res.json({ success: true, message: 'Level fee configurations saved successfully' });
    } catch(e) {
        res.status(500).json({ error: 'Failed to save level configs', details: e.message });
    }
});

// ============================================================================
// STUDENT DISCOUNTS & SCHOLARSHIP EXEMPTIONS
// ============================================================================
router.get('/discounts', requirePerm('view_financial_reports'), async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId;
        const rows = await query('SELECT * FROM student_fee_discounts WHERE school_id = ? ORDER BY created_at DESC', [schoolId]);
        res.json({ discounts: rows });
    } catch(e) {
        res.status(500).json({ error: 'Failed to fetch discounts' });
    }
});

router.post('/discounts', requirePerm('manage_school_finance'), async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId;
        const { studentId, studentName, reason, discountType, discountValue, reasonNote } = req.body;
        if (!studentId || !studentName) return res.status(400).json({ error: 'studentId and studentName are required' });

        const id = `DISC-${Date.now()}-${Math.floor(Math.random()*1000)}`;
        await query(`
            INSERT INTO student_fee_discounts (id, school_id, student_id, student_name, reason, discount_type, discount_value, reason_note)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `, [id, schoolId, studentId, studentName, reason || 'ORPHAN', discountType || 'PERCENTAGE', discountValue || 100, reasonNote || null]);

        res.json({ success: true, id, message: 'Discount exemption added successfully' });
    } catch(e) {
        res.status(500).json({ error: 'Failed to add discount exemption', details: e.message });
    }
});

router.delete('/discounts/:id', requirePerm('manage_school_finance'), async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId;
        await query('DELETE FROM student_fee_discounts WHERE id = ? AND school_id = ?', [req.params.id, schoolId]);
        res.json({ success: true, message: 'Discount exemption removed' });
    } catch(e) {
        res.status(500).json({ error: 'Failed to remove discount' });
    }
});

// ============================================================================
// MOBILE PAYMENT VERIFICATION WORKFLOW
// ============================================================================
router.post('/verify-mobile-payment', requirePerm('create_payment'), async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId;
        const { transactionRef, phoneNumber, amount, providerName, studentId, studentName } = req.body;
        if (!transactionRef || !amount) return res.status(400).json({ error: 'transactionRef and amount are required' });

        const id = `MPV-${Date.now()}`;
        const status = studentId ? 'MATCHED' : 'PENDING';
        await query(`
            INSERT INTO mobile_payment_verifications (id, school_id, transaction_ref, phone_number, amount, provider_name, matched_student_id, matched_student_name, status, verified_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [id, schoolId, transactionRef, phoneNumber || null, amount, providerName || 'EVC_Plus', studentId || null, studentName || null, status, status === 'MATCHED' ? new Date() : null]);

        res.json({ success: true, id, status, message: status === 'MATCHED' ? 'Mobile payment verified & matched!' : 'Mobile payment logged for verification.' });
    } catch(e) {
        res.status(500).json({ error: 'Mobile payment verification failed', details: e.message });
    }
});

// ============================================================================
// LEVEL FEE CONFIGURATIONS (Primary, Middle, High School)
// ============================================================================
router.get('/level-configs', requirePerm('view_financial_reports'), async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId || 'global';
        const key = `al_awal_${schoolId}_levelFeeConfig`;
        const config = await kvGet(query, key) || {
            Primary:   { monthlyFee: 50, annualFee: 500, deadlineDay: 5 },
            Middle:    { monthlyFee: 70, annualFee: 700, deadlineDay: 5 },
            Secondary: { monthlyFee: 90, annualFee: 900, deadlineDay: 5 },
            _currency: 'USD'
        };
        res.json({ success: true, config });
    } catch(e) {
        res.status(500).json({ error: 'Failed to fetch level configs', details: e.message });
    }
});

router.post('/level-configs', requirePerm('manage_school_finance'), async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId || 'global';
        const { config } = req.body;
        if (!config) return res.status(400).json({ error: 'Config object required' });
        const key = `al_awal_${schoolId}_levelFeeConfig`;
        await kvSet(query, key, config);
        await auditPayment(req, 'LEVEL_CONFIG_UPDATED', 'Updated tuition fees by level', 0, schoolId);
        res.json({ success: true, message: 'Level fee configurations saved successfully!' });
    } catch(e) {
        res.status(500).json({ error: 'Failed to save level configs', details: e.message });
    }
});

// ============================================================================
// SCHOLARSHIPS & DISCOUNTS SUBSYSTEM
// ============================================================================
router.get('/scholarships', requirePerm('view_financial_reports'), async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId || 'global';
        const key = `al_awal_${schoolId}_scholarships`;
        const scholarships = await kvGet(query, key) || [];
        res.json({ success: true, scholarships });
    } catch(e) {
        res.status(500).json({ error: 'Failed to fetch scholarships', details: e.message });
    }
});

router.post('/scholarships', requirePerm('manage_school_finance'), async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId || 'global';
        const { id, studentId, studentName, scholarshipType, discountType, discountValue, reason } = req.body;
        if (!studentId || !studentName) return res.status(400).json({ error: 'studentId and studentName required' });

        const key = `al_awal_${schoolId}_scholarships`;
        let list = await kvGet(query, key) || [];
        const entryId = id || `SCH-${Date.now()}-${Math.floor(Math.random()*1000)}`;

        const newItem = {
            id: entryId,
            studentId,
            studentName,
            scholarshipType: scholarshipType || 'Orphan Exemption',
            discountType: discountType || 'percentage',
            discountValue: parseFloat(discountValue) || 0,
            reason: reason || '',
            status: 'Active',
            createdAt: new Date().toISOString()
        };

        const existingIdx = list.findIndex(s => s.id === entryId || s.studentId === studentId);
        if (existingIdx >= 0) list[existingIdx] = newItem;
        else list.push(newItem);

        await kvSet(query, key, list);
        await auditPayment(req, 'SCHOLARSHIP_SAVED', `Saved scholarship for ${studentName}`, discountValue, schoolId);
        res.json({ success: true, scholarship: newItem, message: 'Scholarship updated successfully' });
    } catch(e) {
        res.status(500).json({ error: 'Failed to save scholarship', details: e.message });
    }
});

router.delete('/scholarships/:id', requirePerm('manage_school_finance'), async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId || 'global';
        const key = `al_awal_${schoolId}_scholarships`;
        let list = await kvGet(query, key) || [];
        list = list.filter(s => s.id !== req.params.id);
        await kvSet(query, key, list);
        res.json({ success: true, message: 'Scholarship removed' });
    } catch(e) {
        res.status(500).json({ error: 'Failed to delete scholarship', details: e.message });
    }
});

// ============================================================================
// AUTOMATED BATCH MONTHLY AUTO-BILLING ENGINE
// ============================================================================
router.post('/invoices/auto-billing', requirePerm('manage_school_finance'), async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId || 'global';
        const { monthKey, categories } = req.body;

        if (!monthKey) return res.status(400).json({ error: 'monthKey required' });

        const configKey = `al_awal_${schoolId}_levelFeeConfig`;
        const levelConfig = await kvGet(query, configKey) || {
            Primary: { monthlyFee: 50 }, Middle: { monthlyFee: 70 }, Secondary: { monthlyFee: 90 }
        };

        const studentsKey = `al_awal_${schoolId}_students`;
        const students = await kvGet(query, studentsKey) || [];

        const schKey = `al_awal_${schoolId}_scholarships`;
        const scholarships = await kvGet(query, schKey) || [];

        const feeRecordsKey = `al_awal_${schoolId}_feeRecords`;
        const existingRecords = await kvGet(query, feeRecordsKey) || [];

        let generatedCount = 0;
        let totalBilled = 0;
        const newRecords = [];

        students.forEach(s => {
            const level = s.level || 'Primary';
            const baseTuition = (levelConfig[level] || {}).monthlyFee || 50;
            const regFee = parseFloat(categories?.registrationFee) || 0;
            const examFee = parseFloat(categories?.examFee) || 0;
            const transportFee = parseFloat(categories?.transportFee) || 0;

            const totalCategoryFee = baseTuition + regFee + examFee + transportFee;

            const sch = scholarships.find(sc => (sc.studentId === s.id || sc.studentName === s.name) && sc.status === 'Active');
            let discountAmt = 0;
            if (sch) {
                if (sch.discountType === 'percentage') {
                    discountAmt = (totalCategoryFee * sch.discountValue) / 100;
                } else {
                    discountAmt = sch.discountValue;
                }
            }

            const netDue = Math.max(0, totalCategoryFee - discountAmt);

            const existing = existingRecords.find(r => (r.studentId === s.id || r.studentName === s.name) && r.monthKey === monthKey);
            if (!existing) {
                const recId = `FR-AUTO-${Date.now()}-${Math.floor(Math.random()*10000)}`;
                const rec = {
                    id: recId,
                    schoolId,
                    studentId: s.id,
                    studentName: s.name,
                    studentIdNo: s.studentId || (`STU-${s.id}`),
                    className: s.class || s.className || 'Unassigned',
                    level: level,
                    monthKey: monthKey,
                    amountDue: netDue,
                    baseTuition: baseTuition,
                    categoryAddons: regFee + examFee + transportFee,
                    discountApplied: discountAmt,
                    scholarshipType: sch ? sch.scholarshipType : null,
                    amountPaid: 0,
                    balance: netDue,
                    status: 'Unpaid',
                    receiptNo: `INV-${monthKey.replace('-','')}-${Math.floor(10000 + Math.random()*90000)}`,
                    paymentDate: null,
                    notes: `Automated monthly billing for ${monthKey}`
                };
                newRecords.push(rec);
                generatedCount++;
                totalBilled += netDue;
            }
        });

        const allRecords = [...existingRecords, ...newRecords];
        await kvSet(query, feeRecordsKey, allRecords);

        await auditPayment(req, 'AUTO_BILLING_EXECUTED', `Ran auto billing for ${monthKey}: generated ${generatedCount} invoices`, totalBilled, schoolId);

        res.json({
            success: true,
            monthKey,
            generatedCount,
            totalBilled,
            message: `Successfully generated ${generatedCount} invoices for ${monthKey}`
        });
    } catch(e) {
        res.status(500).json({ error: 'Failed to run auto billing', details: e.message });
    }
});

// ============================================================================
// AUTOMATED 5TH-OF-THE-MONTH OVERDUE SMS ALERTS
// ============================================================================
router.post('/trigger-overdue-sms', requirePerm('manage_school_finance'), async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId;
        const { defaulters } = req.body; // Array of { studentName, parentPhone, amountDue }

        if (!Array.isArray(defaulters) || !defaulters.length) {
            return res.json({ success: true, count: 0, message: 'No defaulters to send alerts to.' });
        }

        let sentCount = 0;
        const monthName = new Date().toLocaleString('default', { month: 'long', year: 'numeric' });
        for (const def of defaulters) {
            if (def.parentPhone) {
                const message = `Ogeysiis Xogmaal: Waalid, fadlan waxaa kugu baaqi ah fii-gii bisha ${monthName} ee ardayga ${def.studentName} oo ah $${def.amountDue}. Mahadsanid.`;
                // Log to sms_records
                const smsId = `SMS-REM-${Date.now()}-${Math.floor(Math.random()*1000)}`;
                try {
                    await query(`
                        INSERT INTO sms_records (id, school_id, recipient_type, recipient_name, phone_number, message, segments, credits_used, status, sent_by)
                        VALUES (?, ?, 'PARENT', ?, ?, ?, 1, 1, 'SENT', ?)
                    `, [smsId, schoolId, def.studentName, def.parentPhone, message, req.user.username || req.user.name || 'System']);
                    sentCount++;
                } catch(err) {
                    // Ignore DB record errors if sms table is fallback
                }
            }
        }

        res.json({ success: true, sentCount, message: `Successfully queued/sent ${sentCount} overdue SMS alerts!` });
    } catch(e) {
        res.status(500).json({ error: 'Failed to send overdue SMS alerts', details: e.message });
    }
});

// ============================================================================
// STUDENT LEDGER LOOKUP
// ============================================================================
router.get('/student-ledger/:studentId', requirePerm('view_payments'), async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
        const { query } = require('../config/db');
        const schoolId = resolveSchoolId(req) || req.user.schoolId;
        const studentId = req.params.studentId;

        const txns = await query(`
            SELECT * FROM payment_transactions
            WHERE school_id = ? AND (student_id = ? OR customer_id = ?)
            ORDER BY created_at DESC
        `, [schoolId, studentId, studentId]);

        const legacyFees = await query(`
            SELECT * FROM fees
            WHERE school_id = ? AND student_id = ?
            ORDER BY created_at DESC
        `, [schoolId, studentId]);

        res.json({ transactions: txns, legacyFees });
    } catch(e) {
        res.status(500).json({ error: 'Failed to fetch student ledger', details: e.message });
    }
});

module.exports = router;


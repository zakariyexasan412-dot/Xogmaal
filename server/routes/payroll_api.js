// ============================================================================
// XOGMAAL — PAYROLL & SCHOOL FINANCE API
// Mounted at: /api/payroll
// ============================================================================
'use strict';
const express = require('express');
const router  = express.Router();
const crypto  = require('crypto');

async function kvGet(query, key) {
    try {
        const rows = await query('SELECT store_value FROM system_kv_store WHERE store_key = ?', [key]);
        if (!rows.length) return null;
        try { return JSON.parse(rows[0].store_value); } catch { return rows[0].store_value; }
    } catch { return null; }
}
async function kvSet(query, key, value) {
    const v = typeof value === 'string' ? value : JSON.stringify(value);
    await query('INSERT INTO system_kv_store (store_key, store_value) VALUES (?,?) ON DUPLICATE KEY UPDATE store_value=VALUES(store_value)', [key, v]);
}

function genPayId()   { return `SPY-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`; }
function genExpId()   { return `EXP-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`; }
function genColId()   { return `COL-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`; }

async function genBatchId(query, schoolId, month, year) {
    const rows = await query('SELECT COUNT(*) AS cnt FROM payment_batches WHERE school_id = ? AND month = ? AND year = ?', [schoolId, month, year]);
    const seq = String((rows[0]?.cnt || 0) + 1).padStart(3, '0');
    const mo  = String(['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].indexOf(month.slice(0,3)) + 1).padStart(2,'0');
    return `BATCH-${year}-${mo}-${seq}`;
}

function resolveSchool(req) {
    if (req.user.role === 'superadmin') return req.body?.schoolId || req.query?.schoolId || req.user.schoolId || null;
    return req.user.schoolId;
}
function assertAccess(req, recordSchoolId) {
    if (req.user.role === 'superadmin') return true;
    return req.user.schoolId === recordSchoolId;
}

const PERMS = {
    superadmin:  ['view','pay','batch','settings','approve'],
    admin:       ['view','pay','batch'],
    accountant:  ['view','pay','batch'],
    finance:     ['view','pay','batch'],
    bursar:      ['view','pay','batch'],
    cashier:     ['view'],
};
function hasPerm(role, perm) { return (PERMS[role?.toLowerCase()] || []).includes(perm); }
function requirePerm(perm) {
    return (req, res, next) => {
        if (!hasPerm(req.user?.role, perm)) return res.status(403).json({ error: 'Awood uma lihid hawshan. Xiriir Maamulka Sare.' });
        next();
    };
}
function db(req) { return req.app.locals.db?.query || require('../config/db').query; }

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
function currentMonthName() { return MONTHS[new Date().getMonth()]; }
function currentYear()      { return new Date().getFullYear(); }
function verifyPinFormat(pin) { return /^\d{4,8}$/.test(String(pin || '')); }

// === ROUTE 1: Dashboard ===
router.get('/dashboard', requirePerm('view'), async (req, res) => {
    try {
        const query = db(req); const schoolId = resolveSchool(req);
        const month = req.query.month || currentMonthName(); const year = parseInt(req.query.year || currentYear(), 10);
        if (!schoolId) { return res.json({ mode:'global', month, year, schools:{} }); }
        const [inR,salR,expR,tchR,statR,batchR] = await Promise.all([
            query('SELECT SUM(amount) AS total FROM school_collections WHERE school_id=? AND month=? AND year=?',[schoolId,month,year]),
            query('SELECT SUM(salary_amount) AS total, SUM(paid_amount) AS paid FROM salary_payments WHERE school_id=? AND month=? AND year=?',[schoolId,month,year]),
            query('SELECT SUM(amount) AS total FROM school_expenses WHERE school_id=? AND month=? AND year=?',[schoolId,month,year]),
            query('SELECT COUNT(*) AS cnt, SUM(salary) AS total_salary FROM teachers WHERE school_id=? AND status="Active"',[schoolId]),
            query('SELECT status, COUNT(*) AS cnt, SUM(salary_amount) AS amt FROM salary_payments WHERE school_id=? AND month=? AND year=? GROUP BY status',[schoolId,month,year]),
            query('SELECT * FROM payment_batches WHERE school_id=? ORDER BY created_at DESC LIMIT 5',[schoolId]),
        ]);
        const moneyIn=parseFloat(inR[0]?.total||0), salaryCost=parseFloat(salR[0]?.total||0), salaryPaid=parseFloat(salR[0]?.paid||0), expenseCost=parseFloat(expR[0]?.total||0);
        const moneyOut=salaryCost+expenseCost, balance=moneyIn-moneyOut, teacherCount=parseInt(tchR[0]?.cnt||0,10), totalSalary=parseFloat(tchR[0]?.total_salary||0);
        const statusMap={}; (statR||[]).forEach(r=>{statusMap[r.status]={count:r.cnt,amount:parseFloat(r.amt||0)};});
        const paidCount=(statusMap['PAID']?.count||0)+(statusMap['PENDING_PROVIDER']?.count||0);
        res.json({mode:'school',month,year,schoolId,moneyIn,moneyOut,balance,salaryCost,salaryPaid,salaryPending:totalSalary-salaryPaid,expenseCost,teacherCount,totalSalary,paidCount,pendingCount:teacherCount-paidCount,statusBreakdown:statusMap,recentBatches:batchR});
    } catch(e){ console.error('[payroll/dashboard]',e); res.status(500).json({error:e.message}); }
});

// === ROUTE 2: Teachers ===
router.get('/teachers', requirePerm('view'), async (req, res) => {
    try {
        const query=db(req); const schoolId=resolveSchool(req);
        const month=req.query.month||currentMonthName(); const year=parseInt(req.query.year||currentYear(),10);
        if(!schoolId) return res.status(400).json({error:'schoolId required'});
        const teachers=await query('SELECT id,full_name,gender,phone,qualification,specialization,salary FROM teachers WHERE school_id=? AND status="Active" ORDER BY full_name',[schoolId]);
        const payments=await query('SELECT teacher_id,status,paid_amount,batch_id,payment_number,paid_at,transaction_id FROM salary_payments WHERE school_id=? AND month=? AND year=?',[schoolId,month,year]);
        const payMap={}; payments.forEach(p=>{payMap[p.teacher_id]=p;});
        const result=teachers.map(t=>({
            id:t.id,name:t.full_name,position:t.qualification||t.specialization||'Teacher',phone:t.phone||'',salary:parseFloat(t.salary||0),
            paymentStatus:payMap[t.id]?.status||'PENDING',paidAmount:parseFloat(payMap[t.id]?.paid_amount||0),
            batchId:payMap[t.id]?.batch_id||null,paymentNumber:payMap[t.id]?.payment_number||t.phone||'',
            paidAt:payMap[t.id]?.paid_at||null,transactionId:payMap[t.id]?.transaction_id||null,
            alreadyPaid:['PAID','PENDING_PROVIDER','PROCESSING'].includes(payMap[t.id]?.status),
        }));
        res.json({teachers:result,month,year,totalSalary:result.reduce((s,t)=>s+t.salary,0),paidSalary:result.filter(t=>t.alreadyPaid).reduce((s,t)=>s+t.salary,0),pendingSalary:result.filter(t=>!t.alreadyPaid).reduce((s,t)=>s+t.salary,0),totalCount:result.length,paidCount:result.filter(t=>t.alreadyPaid).length});
    } catch(e){ console.error('[payroll/teachers]',e); res.status(500).json({error:e.message}); }
});

// === ROUTE 3: Initiate Batch ===
router.post('/batch', requirePerm('pay'), async (req, res) => {
    try {
        const query=db(req); const schoolId=resolveSchool(req);
        const {month,year,teacherIds,paymentNumber,paymentMethod}=req.body;
        if(!schoolId) return res.status(400).json({error:'schoolId required'});
        if(!month||!year) return res.status(400).json({error:'month and year required'});
        if(!Array.isArray(teacherIds)||teacherIds.length===0) return res.status(400).json({error:'teacherIds[] required'});
        const pn=String(paymentNumber||'').replace(/\s/g,'');
        if(!pn||!/^\+?[0-9]{7,15}$/.test(pn)) return res.status(400).json({error:'Nambarka lacag-bixinta ka qor (e.g. +252615xxxxxx)'});
        const settings=await query('SELECT * FROM payroll_settings WHERE school_id=?',[schoolId]);
        if(settings.length&&settings[0].is_enabled===0) return res.status(403).json({error:'Payroll-ka waa la xiray iskuulkan. Xiriir SuperAdmin.'});
        const ph=teacherIds.map(()=>'?').join(',');
        const teachers=await query(`SELECT id,full_name,phone,salary,qualification FROM teachers WHERE school_id=? AND id IN (${ph}) AND status="Active"`,[schoolId,...teacherIds]);
        const existing=await query(`SELECT teacher_id,status FROM salary_payments WHERE school_id=? AND month=? AND year=? AND teacher_id IN (${ph})`,[schoolId,month,year,...teacherIds]);
        const alreadyPaidIds=new Set(existing.filter(e=>['PAID','PENDING_PROVIDER','PROCESSING'].includes(e.status)).map(e=>e.teacher_id));
        const eligible=teachers.filter(t=>!alreadyPaidIds.has(t.id)); const skipped=teachers.filter(t=>alreadyPaidIds.has(t.id));
        const totalAmount=eligible.reduce((s,t)=>s+parseFloat(t.salary||0),0);
        if(settings.length&&settings[0].max_batch_amount&&totalAmount>settings[0].max_batch_amount) return res.status(400).json({error:`Wadarta $${totalAmount.toFixed(2)} waxay ka badan tahay xadka ($${settings[0].max_batch_amount}). Xiriir SuperAdmin.`});
        const batchId=await genBatchId(query,schoolId,month,year);
        res.json({batchId,month,year,totalAmount,totalRecipients:eligible.length,skippedCount:skipped.length,paymentNumber:pn,paymentMethod:paymentMethod||'evc_plus',eligible:eligible.map(t=>({id:t.id,name:t.full_name,phone:t.phone||'',salary:parseFloat(t.salary||0),position:t.qualification||'Teacher'})),skipped:skipped.map(t=>({id:t.id,name:t.full_name,status:'ALREADY_PAID'})),requiresApproval:!!(settings.length&&settings[0].require_approval)});
    } catch(e){ console.error('[payroll/batch]',e); res.status(500).json({error:e.message}); }
});

// === ROUTE 4: Confirm Batch (with PIN) ===
router.post('/batch/:id/confirm', requirePerm('pay'), async (req, res) => {
    try {
        const query=db(req); const batchId=req.params.id; const schoolId=resolveSchool(req);
        const {month,year,eligible,totalAmount,paymentNumber,paymentMethod,pinProvided}=req.body;
        if(!schoolId) return res.status(400).json({error:'schoolId required'});
        if(!eligible||eligible.length===0) return res.status(400).json({error:'No eligible teachers'});
        if(!pinProvided) return res.status(400).json({error:'PIN confirmation required'});
        if(!verifyPinFormat(pinProvided)) return res.status(400).json({error:'PIN waa inuu yahay 4-8 lambar'});
        const existingBatch=await query('SELECT id FROM payment_batches WHERE id=?',[batchId]);
        if(existingBatch.length) return res.status(409).json({error:'Batch-kan hore ayaa la isticmaalay. Reloading...'});
        const processedBy=req.user.username||req.user.id; const processedRole=req.user.role; const yr=parseInt(year,10);
        await query(`INSERT INTO payment_batches (id,school_id,batch_type,month,year,total_recipients,total_amount,payment_number,payment_method,status,processed_by,processed_by_role,created_at) VALUES (?,?,'SALARY',?,?,?,?,?,?,'PENDING_PROVIDER',?,?,NOW())`,[batchId,schoolId,month,yr,eligible.length,totalAmount,paymentNumber,paymentMethod||'evc_plus',processedBy,processedRole]);
        const results=[];
        for(const t of eligible){
            try{
                await query(`INSERT INTO salary_payments (id,school_id,batch_id,teacher_id,teacher_name,teacher_phone,position,month,year,salary_amount,paid_amount,payment_number,payment_method,status,processed_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,0,?,?,'PENDING_PROVIDER',?,NOW())`,[genPayId(),schoolId,batchId,t.id,t.name,t.phone||'',t.position||'Teacher',month,yr,t.salary,t.phone||paymentNumber,paymentMethod||'evc_plus',processedBy]);
                results.push({teacherId:t.id,name:t.name,salary:t.salary,status:'PENDING_PROVIDER'});
            }catch{results.push({teacherId:t.id,name:t.name,salary:t.salary,status:'ALREADY_PAID',skipped:true});}
        }
        try{await query(`INSERT INTO payment_audit_logs (id,school_id,action,details,amount,performed_by,performed_role,created_at) VALUES (?,?,?,?,?,?,?,NOW())`,[`AUDT-${Date.now()}`,schoolId,'MASS_SALARY_BATCH',`Batch ${batchId}: ${eligible.length} teachers, $${totalAmount}`,totalAmount,processedBy,processedRole]);}catch(ae){console.warn('[audit]',ae.message);}
        res.json({success:true,batchId,status:'PENDING_PROVIDER',message:`Batch ${batchId} waa la abuuray. Lacagta waxay sugaysaa xaqiijinta payment provider-ka.`,totalAmount,totalRecipients:eligible.length,results});
    } catch(e){ console.error('[payroll/batch/confirm]',e); res.status(500).json({error:e.message}); }
});

// === ROUTE 5: List Batches ===
router.get('/batch', requirePerm('view'), async (req, res) => {
    try{
        const query=db(req); const schoolId=resolveSchool(req); const {month,year,status,limit=50}=req.query;
        let sql='SELECT * FROM payment_batches WHERE 1=1'; const args=[];
        if(schoolId){sql+=' AND school_id=?';args.push(schoolId);}
        if(month){sql+=' AND month=?';args.push(month);}
        if(year){sql+=' AND year=?';args.push(parseInt(year,10));}
        if(status){sql+=' AND status=?';args.push(status);}
        sql+=' ORDER BY created_at DESC LIMIT ?';args.push(parseInt(limit,10));
        res.json({batches:await query(sql,args)});
    }catch(e){res.status(500).json({error:e.message});}
});

// === ROUTE 6: Batch Detail ===
router.get('/batch/:id', requirePerm('view'), async (req, res) => {
    try{
        const query=db(req);
        const [batch]=await query('SELECT * FROM payment_batches WHERE id=?',[req.params.id]);
        if(!batch) return res.status(404).json({error:'Batch ma jirto'});
        if(!assertAccess(req,batch.school_id)) return res.status(403).json({error:'Fasax ma lihid'});
        const payments=await query('SELECT * FROM salary_payments WHERE batch_id=? ORDER BY teacher_name',[req.params.id]);
        res.json({batch,payments});
    }catch(e){res.status(500).json({error:e.message});}
});

// === ROUTE 7: Retry Batch ===
router.post('/batch/:id/retry', requirePerm('pay'), async (req, res) => {
    try{
        const query=db(req);
        const [batch]=await query('SELECT * FROM payment_batches WHERE id=?',[req.params.id]);
        if(!batch) return res.status(404).json({error:'Batch ma jirto'});
        if(!assertAccess(req,batch.school_id)) return res.status(403).json({error:'Fasax ma lihid'});
        const r=await query("UPDATE salary_payments SET status='PENDING_PROVIDER',failure_reason=NULL,updated_at=NOW() WHERE batch_id=? AND status='FAILED'",[req.params.id]);
        await query("UPDATE payment_batches SET status='PENDING_PROVIDER' WHERE id=?",[req.params.id]);
        res.json({success:true,retriedCount:r.affectedRows});
    }catch(e){res.status(500).json({error:e.message});}
});

// === ROUTE 8: Collections GET ===
router.get('/collections', requirePerm('view'), async (req, res) => {
    try{
        const query=db(req); const schoolId=resolveSchool(req);
        const month=req.query.month||currentMonthName(); const year=parseInt(req.query.year||currentYear(),10);
        if(!schoolId) return res.status(400).json({error:'schoolId required'});
        const collections=await query('SELECT * FROM school_collections WHERE school_id=? AND month=? AND year=? ORDER BY collected_at DESC',[schoolId,month,year]);
        const summary=await query('SELECT fee_type,COUNT(*) AS cnt,SUM(amount) AS total FROM school_collections WHERE school_id=? AND month=? AND year=? GROUP BY fee_type',[schoolId,month,year]);
        res.json({collections,summary,totalCollected:collections.reduce((s,c)=>s+parseFloat(c.amount||0),0),month,year});
    }catch(e){res.status(500).json({error:e.message});}
});

// === ROUTE 9: Collections POST ===
router.post('/collections', requirePerm('pay'), async (req, res) => {
    try{
        const query=db(req); const schoolId=resolveSchool(req);
        const{studentId,studentName,className,feeType,month,year,amount,paymentNumber,paymentMethod,notes}=req.body;
        if(!schoolId||!amount||!feeType) return res.status(400).json({error:'schoolId, feeType, amount required'});
        const id=genColId(); const yr=parseInt(year||currentYear(),10); const mn=month||currentMonthName();
        const rcpt=`RCPT-${Date.now().toString().slice(-8)}`;
        await query(`INSERT INTO school_collections (id,school_id,student_id,student_name,class_name,fee_type,month,year,amount,payment_number,payment_method,receipt_number,collected_by,notes,collected_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,NOW())`,[id,schoolId,studentId||null,studentName||null,className||null,feeType,mn,yr,parseFloat(amount),paymentNumber||null,paymentMethod||'cash',rcpt,req.user.username,notes||null]);
        res.json({success:true,collectionId:id,receiptNumber:rcpt});
    }catch(e){res.status(500).json({error:e.message});}
});

// === ROUTE 10: History ===
router.get('/history', requirePerm('view'), async (req, res) => {
    try{
        const query=db(req); const schoolId=resolveSchool(req);
        const{month,year,type,status,teacherId,limit=100}=req.query;
        if(!schoolId) return res.status(400).json({error:'schoolId required'});
        const yr=year?parseInt(year,10):null;
        let salaryRows=[],collRows=[];
        if(!type||type==='SALARY'){
            let sql='SELECT *,"SALARY" AS record_type FROM salary_payments WHERE school_id=?';const a=[schoolId];
            if(month){sql+=' AND month=?';a.push(month);} if(yr){sql+=' AND year=?';a.push(yr);}
            if(status){sql+=' AND status=?';a.push(status);} if(teacherId){sql+=' AND teacher_id=?';a.push(teacherId);}
            sql+=' ORDER BY created_at DESC LIMIT ?';a.push(parseInt(limit,10));
            salaryRows=await query(sql,a);
        }
        if(!type||type==='COLLECTION'){
            let sql2='SELECT *,"COLLECTION" AS record_type FROM school_collections WHERE school_id=?';const a2=[schoolId];
            if(month){sql2+=' AND month=?';a2.push(month);} if(yr){sql2+=' AND year=?';a2.push(yr);}
            sql2+=' ORDER BY collected_at DESC LIMIT ?';a2.push(parseInt(limit,10));
            collRows=await query(sql2,a2);
        }
        res.json({salaryPayments:salaryRows,collections:collRows});
    }catch(e){res.status(500).json({error:e.message});}
});

// === ROUTE 11: Settings GET ===
router.get('/settings', requirePerm('settings'), async (req, res) => {
    try{const query=db(req); const schoolId=resolveSchool(req);
        if(!schoolId) return res.status(400).json({error:'schoolId required'});
        const rows=await query('SELECT * FROM payroll_settings WHERE school_id=?',[schoolId]);
        res.json({settings:rows[0]||null});
    }catch(e){res.status(500).json({error:e.message});}
});

// === ROUTE 12: Settings POST ===
router.post('/settings', requirePerm('settings'), async (req, res) => {
    try{
        const query=db(req); const schoolId=resolveSchool(req);
        const{isEnabled,requireApproval,maxSinglePayment,maxBatchAmount,allowedMethods,defaultMethod,salaryDay,notes}=req.body;
        if(!schoolId) return res.status(400).json({error:'schoolId required'});
        await query(`INSERT INTO payroll_settings (id,school_id,is_enabled,require_approval,max_single_payment,max_batch_amount,allowed_methods,default_payment_method,salary_day,notes,updated_by,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,NOW()) ON DUPLICATE KEY UPDATE is_enabled=VALUES(is_enabled),require_approval=VALUES(require_approval),max_single_payment=VALUES(max_single_payment),max_batch_amount=VALUES(max_batch_amount),allowed_methods=VALUES(allowed_methods),default_payment_method=VALUES(default_payment_method),salary_day=VALUES(salary_day),notes=VALUES(notes),updated_by=VALUES(updated_by),updated_at=NOW()`,[`PSET-${schoolId}`,schoolId,isEnabled?1:0,requireApproval?1:0,maxSinglePayment||null,maxBatchAmount||null,allowedMethods||'cash,evc_plus,zaad,sahal,bank',defaultMethod||'evc_plus',salaryDay||25,notes||null,req.user.username]);
        res.json({success:true,message:'Dejinta Payroll-ka waa la keydiiyey.'});
    }catch(e){res.status(500).json({error:e.message});}
});

// === ROUTE 13: Expenses POST ===
router.post('/expenses', requirePerm('pay'), async (req, res) => {
    try{
        const query=db(req); const schoolId=resolveSchool(req);
        const{category,description,amount,paymentMethod,paymentNumber,month,year,expenseDate,receiptRef}=req.body;
        if(!schoolId||!category||!amount||!description) return res.status(400).json({error:'category, description, amount required'});
        await query(`INSERT INTO school_expenses (id,school_id,category,description,amount,payment_number,payment_method,receipt_ref,month,year,recorded_by,expense_date,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,NOW())`,[genExpId(),schoolId,category,description,parseFloat(amount),paymentNumber||null,paymentMethod||'cash',receiptRef||null,month||currentMonthName(),parseInt(year||currentYear(),10),req.user.username,expenseDate||null]);
        res.json({success:true});
    }catch(e){res.status(500).json({error:e.message});}
});

module.exports = router;

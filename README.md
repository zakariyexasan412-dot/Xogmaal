# Xogmaal School Management System

A multi-school SaaS School Management System built with **Node.js / Express**, **MySQL**, and a **PWA-enabled web & mobile frontend** (Somali & English).

## Key Features
- **Multi-School Tenant Isolation** — Each school has its own isolated portal link (`?code=SCHOOL_CODE`), student records, staff, fees, exams, attendance, and settings.
- **Role-Based Access Control (RBAC)** — Dedicated dashboards for SuperAdmin, School Admin, Finance Manager / Accountant, Teacher, Student, and Parent.
- **Duplicate Student Prevention** — Server-side & client-side duplicate blocking (`POST /api/students`, `PUT /api/students/:id`, Excel bulk import) with double-submit protection.
- **Fees, Payroll, SMS & Reports** — Integrated tuition fee collection, receipts, staff payroll, exam results, attendance tracking, and academic year promotions.
- **Bilingual UI (Somali / English)** — Instant `SO | EN` switcher on Homepage, Login, and Dashboard.
- **Device-Aware PWA** — Standalone app installation for both Desktop (`manifest.json`) and Mobile (`manifest-mobile.json`).

## Security Hardening Applied
- **Static File Protection** — Express middleware blocks HTTP access to `/server`, `/data`, `/runtime`, `/node_modules`, `.env`, `.sql`, `.xlsx`, `.bak`, `.md`, and backup JSON files.
- **No Hardcoded Secrets or Password Bypasses** — Removed hardcoded `JWT_SECRET`, `MOBILE_API_KEY`, and `'parent123'`/`'admin'` login bypasses; client `mobile_portal.html` authenticates exclusively with signed Bearer JWT tokens.
- **Protected Administrative Routes** — Enforced `authenticateToken` and role checks across security alerts/lock/unlock, AI diagnostics, academic years/vacations, promotions, and `/api/info`.
- **Strong Password Policy** — Minimum 8-character password requirement enforced across registration, password resets, student/parent creation, and SuperAdmin updates.
- **HTTP Security Headers** — Disabled `X-Powered-By` and added `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, and `Permissions-Policy`.

## Requirements
- **Node.js** `>= 18`
- **MySQL 8.0+** or **MariaDB 10.4+**

## Local Setup
1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy environment template and configure your database & secrets:
   ```bash
   cp .env.example server/.env
   ```
   Generate strong secrets:
   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```
3. Create the MySQL database and initialize schema (+ optional migration from local `data/database.json`):
   ```bash
   npm run db:init
   # or with data migration:
   node server/scripts/init_cloud_db.js --migrate
   ```
4. Start the server:
   ```bash
   npm start
   ```
5. Verify health:
   ```
   GET http://localhost:3000/api/health
   ```
   Expected response includes `"status": "ok"` and `"database": "connected"`.

## Admin Setup Instructions
1. Set `SUPERADMIN_USERNAME` and a strong `SUPERADMIN_PASSWORD` (8+ characters) in `server/.env` (or in your cloud platform's Environment Variables).
2. Log in via `/index.html` → **Sign In** → select **Super Admin**.
3. Open **System Settings** or **Settings & Security Lock** to customize your branding, pricing, Contact Us details, and permanently update your SuperAdmin username/password. Once updated, `.env` default credentials are ignored.
4. From **Schools Management**, create or approve schools and copy each school's isolated link (`?code=SCHOOL_CODE`).

## Free Cloud Deployment
Ready-to-use deployment files are included: `render.yaml`, `railway.json`, `Dockerfile`, and `DEPLOY_CLOUD.md`.

### Option A: Render.com + Aiven/TiDB Free MySQL
1. Push this repository (without `.env`, `data/`, or backups) to a **private** GitHub repository.
2. Create a free MySQL database on **Aiven for MySQL** or **TiDB Cloud** and run:
   ```bash
   MYSQL_URL="mysql://..." node server/scripts/init_cloud_db.js --migrate
   ```
3. On **Render**, choose **New → Blueprint** and select the repo (`render.yaml` is auto-detected).
4. Set environment variables: `NODE_ENV=production`, `MYSQL_URL` (or `DB_HOST`/`DB_PORT`/`DB_USER`/`DB_PASSWORD`/`DB_NAME`/`DB_SSL=true`), `JWT_SECRET`, `MOBILE_API_KEY`, `SUPERADMIN_USERNAME`, `SUPERADMIN_PASSWORD`.

### Option B: Railway.app
1. Create a new Railway project from your GitHub repo (`railway.json` is auto-detected).
2. Add a **MySQL** service and link `MYSQL_URL=${{MySQL.MYSQL_URL}}`.
3. Add `NODE_ENV`, `JWT_SECRET`, `MOBILE_API_KEY`, `SUPERADMIN_USERNAME`, and `SUPERADMIN_PASSWORD`.

## Database Backup & Restore
### Manual Backup (MySQL)
```bash
mysqldump -h DB_HOST -P 3306 -u DB_USER -p --single-transaction --routines --triggers xogmaal_management_system > backup_$(date +%Y-%m-%d).sql
```
On Windows (XAMPP):
```powershell
C:\xampp\mysql\bin\mysqldump.exe -u root xogmaal_management_system > backup.sql
```
### Restore Backup
```bash
mysql -h DB_HOST -P 3306 -u DB_USER -p xogmaal_management_system < backup.sql
```
Store backups securely offline or in encrypted cloud storage — never commit `.sql` or `database.json` backups to Git.

## Health & Core Endpoints
- `GET /api/health` — Server & MySQL connectivity check
- `POST /api/auth/login` — Unified JWT login
- `GET/POST/PUT /api/students` — Tenant-scoped student CRUD with duplicate blocking
- `GET /api/download/desktop-app` — Dynamic Windows desktop app shortcut (`.url`)
- `POST /api/public/contact` — Public Contact Us submission (read/managed in SuperAdmin)

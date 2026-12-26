# XOGMAAL School Management System — VS Code Setup Guide

## Requirements

| Software | Version | Download |
|----------|---------|----------|
| Node.js  | v18 or newer | https://nodejs.org |
| MySQL    | v8.0 or newer | https://dev.mysql.com/downloads/ |
| VS Code  | Any recent version | https://code.visualstudio.com |

---

## Step 1 — Install Node.js

1. Go to https://nodejs.org
2. Download the **LTS** version (v18 or newer)
3. Run the installer — keep all default options
4. After install, open a terminal and verify:
   ```
   node --version
   npm --version
   ```

---

## Step 2 — Install MySQL

1. Go to https://dev.mysql.com/downloads/mysql/
2. Download and install **MySQL Community Server 8.0**
3. During install, set a **root password** — remember it for Step 5
4. Make sure MySQL service is running

---

## Step 3 — Open the Project in VS Code

1. Open **VS Code**
2. Click **File → Open Folder**
3. Select the project root folder:  `[wherever you copied it]\SYS`
4. You should see these files in the Explorer panel:
   - `index.html`
   - `package.json`
   - `style.css`
   - `server/`
   - `js/`
   - `database.sql`

---

## Step 4 — Install Dependencies

Open the **VS Code Terminal** (`Ctrl + `` ` ``) and run:

```bash
npm install
```

This installs all Node.js dependencies from `package.json`.

> ⚠️ If you get errors about missing packages, also run:
> ```bash
> cd server
> npm install
> cd ..
> ```

---

## Step 5 — Configure the Environment

1. Go into the `server/` folder
2. Copy `.env.example` and rename the copy to `.env`:
   ```bash
   copy server\.env.example server\.env
   ```
3. Open `server\.env` in VS Code and fill in your values:

```env
PORT=3000
NODE_ENV=development

DB_HOST=localhost
DB_USER=root
DB_PASSWORD=your_actual_mysql_password
DB_NAME=xogmaal_management_system
DB_PORT=3306

JWT_SECRET=any_long_random_string_here_at_least_32_chars
MOBILE_API_KEY=ZAAKIR-MOBILE-PORTAL-API-KEY-2026

SUPERADMIN_USERNAME=super
SUPERADMIN_PASSWORD=your_superadmin_password
```

---

## Step 6 — Set Up the Database

1. Open MySQL Workbench or the MySQL command line
2. Create the database:
   ```sql
   CREATE DATABASE xogmaal_management_system CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```
3. Import the schema:
   ```bash
   mysql -u root -p xogmaal_management_system < database.sql
   ```
   Or open `database.sql` in MySQL Workbench and run it.

> ℹ️ The server will also auto-create tables on first run via migration.

---

## Step 7 — Start the Server

In the **VS Code Terminal**, from the project root:

```bash
npm start
```

Or to start with auto-restart on file changes (development):

```bash
npm run dev
```

You should see:
```
✅ Xogmaal System Server running on PORT 3000
   Mode: LOCAL DEVELOPMENT
- Local: http://localhost:3000
```

---

## Step 8 — Open the Application

Once the server is running, open your browser and go to:

| Page | URL |
|------|-----|
| **Main Application** | http://localhost:3000 |
| **Main Application (direct)** | http://localhost:3000/index.html |
| **Mobile Portal** | http://localhost:3000/mobile_portal.html |
| **Parents Dashboard** | http://localhost:3000/parents-dashboard.html |
| **Server Health Check** | http://localhost:3000/api/health |

---

## Step 9 — Stop the Server

In the VS Code Terminal where the server is running:

Press **`Ctrl + C`** to stop.

---

## Troubleshooting

### ❌ "Cannot connect to MySQL"
- Make sure MySQL service is running
- Check `DB_HOST`, `DB_USER`, `DB_PASSWORD` in `server/.env`
- Try connecting with MySQL Workbench first to confirm credentials

### ❌ "Port 3000 already in use"
- Another process is using port 3000
- Either stop that process, or change `PORT=3001` in `server/.env`

### ❌ "Cannot find module 'mysql2'"
- Run `npm install` from the project root
- Also run `cd server && npm install && cd ..`

### ❌ "node_modules not found"
- Run `npm install` from the project root folder

---

## Project Structure

```
SYS/                          ← Project Root
├── index.html                ← Main application entry point
├── style.css                 ← Main stylesheet
├── package.json              ← Node.js dependencies & scripts
├── database.sql              ← MySQL schema & seed data
├── js/                       ← Frontend JavaScript
│   ├── app.js
│   ├── store.js
│   └── import-export.js
├── assets/                   ← Images and static assets
├── data/                     ← Local JSON data (auto-created)
├── server/                   ← Node.js Backend
│   ├── server.js             ← Main backend entry point
│   ├── .env                  ← Your environment config (not in git)
│   ├── .env.example          ← Template for .env
│   ├── config/
│   │   └── db.js             ← MySQL connection config
│   ├── routes/               ← API route modules
│   ├── migration.js          ← DB migration script
│   └── package.json          ← Server-specific dependencies
└── mobile_portal.html        ← Mobile portal page
```

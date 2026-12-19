/**
 * Cloud-safe MySQL schema & data initializer.
 * Creates missing tables from database.sql without dropping existing tables,
 * and optionally migrates local data/database.json into the target MySQL database.
 *
 * Usage:
 *   node server/scripts/init_cloud_db.js
 *   node server/scripts/init_cloud_db.js --migrate
 */
'use strict';

const fs = require('fs-extra');
const path = require('path');

// Load server/.env if present (without overwriting existing env vars)
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const m = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
        if (m && process.env[m[1]] === undefined) {
            let v = (m[2] || '').trim();
            if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
                v = v.slice(1, -1);
            }
            process.env[m[1]] = v;
        }
    }
}

const { pool, query } = require('../config/db');
const { runDataMigration } = require('../migration');

async function main() {
    const shouldMigrate = process.argv.includes('--migrate');
    const sqlPath = path.join(__dirname, '..', '..', 'database.sql');

    if (!fs.existsSync(sqlPath)) {
        throw new Error(`Schema file not found: ${sqlPath}`);
    }

    console.log('Connecting to MySQL database...');
    await query('SELECT 1');
    console.log('MySQL connection verified.');

    let sql = fs.readFileSync(sqlPath, 'utf8');
    // Remove database-level CREATE/USE and destructive DROP TABLE statements
    sql = sql
        .replace(/--.*$/gm, '')
        .replace(/CREATE\s+DATABASE[\s\S]*?;/gi, '')
        .replace(/USE\s+`?[^`;]+`?\s*;/gi, '')
        .replace(/DROP\s+TABLE\s+IF\s+EXISTS\s+[^;]+;/gi, '')
        .replace(/CREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS)/gi, 'CREATE TABLE IF NOT EXISTS ');

    const statements = sql
        .split(/;\s*\r?\n/)
        .map(s => s.trim())
        .filter(Boolean);

    await query('SET FOREIGN_KEY_CHECKS = 0');
    let executed = 0;
    for (const stmt of statements) {
        try {
            await query(stmt);
            executed++;
        } catch (err) {
            const ignorable = ['ER_TABLE_EXISTS_ERROR', 'ER_DUP_ENTRY', 'ER_DUP_KEYNAME', 'ER_DUP_FIELDNAME'];
            if (!ignorable.includes(err.code)) {
                console.warn(`[Schema Warning] ${err.code || ''}: ${err.message}`);
            }
        }
    }
    await query('SET FOREIGN_KEY_CHECKS = 1');
    await query(`CREATE TABLE IF NOT EXISTS system_kv_store (
        store_key VARCHAR(255) NOT NULL PRIMARY KEY,
        store_value LONGTEXT DEFAULT NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);
    console.log(`Schema initialization complete (${executed} statements processed).`);

    if (shouldMigrate) {
        const dbFile = path.join(__dirname, '..', '..', 'data', 'database.json');
        if (fs.existsSync(dbFile)) {
            const dbContent = fs.readJsonSync(dbFile);
            const storage = (dbContent && dbContent.storage) || {};
            const entries = Object.entries(storage).filter(([k]) => k !== 'sys_initial_migration_v1_done');
            console.log(`Syncing ${entries.length} KV entries from data/database.json into MySQL system_kv_store...`);
            for (const [k, v] of entries) {
                const val = typeof v === 'string' ? v : JSON.stringify(v);
                await query(
                    'INSERT INTO system_kv_store (store_key, store_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE store_value = VALUES(store_value)',
                    [k, val]
                );
            }
            console.log('KV store sync complete.');
        }
        console.log('Running data migration from data/database.json...');
        const result = await runDataMigration();
        console.log('Migration result:', result);
    }

    await pool.end();
}

main().catch(async (err) => {
    console.error('Database initialization failed:', err.message);
    try { await pool.end(); } catch (_) {}
    process.exit(1);
});

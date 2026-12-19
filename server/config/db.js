const mysql = require('mysql2/promise');
const {
    getKVFile,
    setKVFile,
    deleteKVFile,
    deleteKVFileMatching,
    getAllKVFile
} = require('./kv_store');

function buildPoolConfig() {
    const base = {
        waitForConnections: true,
        connectionLimit: Number(process.env.DB_POOL_LIMIT) || 10,
        queueLimit: 0,
        connectTimeout: Number(process.env.DB_CONNECT_TIMEOUT) || 10000
    };

    const rawUrl = process.env.MYSQL_URL || process.env.DATABASE_URL;
    if (rawUrl && /^mysql/i.test(rawUrl.trim())) {
        try {
            const parsed = new URL(rawUrl.trim());
            const sslMode = parsed.searchParams.get('ssl-mode') || parsed.searchParams.get('ssl');
            const useSsl = process.env.DB_SSL === 'true' || process.env.DB_SSL === '1' ||
                (sslMode && sslMode.toLowerCase() !== 'disabled' && sslMode.toLowerCase() !== 'false');
            const cfg = {
                ...base,
                host: parsed.hostname,
                port: Number(parsed.port) || 3306,
                user: decodeURIComponent(parsed.username || 'root'),
                password: decodeURIComponent(parsed.password || ''),
                database: decodeURIComponent((parsed.pathname || '').replace(/^\//, '')) || 'xogmaal_management_system'
            };
            if (useSsl) {
                cfg.ssl = { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true' };
            }
            return cfg;
        } catch (err) {
            console.warn('[DB Config Warning]: Failed to parse MYSQL_URL/DATABASE_URL, falling back to DB_* vars:', err.message);
        }
    }

    const cfg = {
        ...base,
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'xogmaal_management_system',
        port: Number(process.env.DB_PORT) || 3306
    };
    if (process.env.DB_SSL === 'true' || process.env.DB_SSL === '1') {
        cfg.ssl = { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true' };
    }
    return cfg;
}

const pool = mysql.createPool(buildPoolConfig());

let loggedOfflineNotice = false;
let lastMysqlAvailable = null;

function isDbConnectionError(err) {
    if (!err) return false;
    const codes = new Set([
        'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET',
        'PROTOCOL_CONNECTION_LOST', 'ER_ACCESS_DENIED_ERROR', 'ER_BAD_DB_ERROR'
    ]);
    return codes.has(err.code) || (err.message && /ECONNREFUSED|connect ETIMEDOUT/i.test(err.message));
}

function sqlLikeToRegex(pattern) {
    const escaped = String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
    return new RegExp(`^${escaped}$`, 'i');
}

function mirrorKvMutation(sql, params) {
    const norm = sql.replace(/\s+/g, ' ').trim();
    if (/^(INSERT|REPLACE)\s+(IGNORE\s+)?INTO\s+`?system_kv_store`?/i.test(norm) && params.length >= 2) {
        setKVFile(String(params[0]), params[1]);
        return;
    }
    if (/^DELETE\s+FROM\s+`?system_kv_store`?/i.test(norm)) {
        if (/store_key\s*=\s*\?/i.test(norm) && params.length === 1) {
            deleteKVFile(String(params[0]));
        } else if (/store_key\s+LIKE\s+\?/i.test(norm) && params.length >= 1) {
            const regexes = params.map(p => sqlLikeToRegex(p));
            deleteKVFileMatching(k => regexes.some(rx => rx.test(k)));
        }
    }
}

function handleOfflineKvQuery(sql, params) {
    const norm = sql.replace(/\s+/g, ' ').trim();
    if (!/system_kv_store/i.test(norm)) return null;

    if (/^SELECT\s+/i.test(norm)) {
        if (/store_key\s*=\s*\?/i.test(norm) && params.length >= 1) {
            const k = String(params[0]);
            const v = getKVFile(k);
            return v !== null ? [{ store_key: k, store_value: v }] : [];
        }
        const all = getAllKVFile();
        let entries = Object.entries(all);
        if (/store_key\s+LIKE\s+\?/i.test(norm) && params.length >= 1) {
            const regexes = params.map(p => sqlLikeToRegex(p));
            entries = entries.filter(([k]) => regexes.some(rx => rx.test(k)));
        }
        return entries.map(([store_key, store_value]) => ({ store_key, store_value }));
    }

    if (/^(INSERT|REPLACE)\s+(IGNORE\s+)?INTO\s+`?system_kv_store`?/i.test(norm) && params.length >= 2) {
        setKVFile(String(params[0]), params[1]);
        return { affectedRows: 1, insertId: 0 };
    }

    if (/^DELETE\s+FROM\s+`?system_kv_store`?/i.test(norm)) {
        let count = 0;
        if (/store_key\s*=\s*\?/i.test(norm) && params.length === 1) {
            count = deleteKVFile(String(params[0]));
        } else if (/store_key\s+LIKE\s+\?/i.test(norm) && params.length >= 1) {
            const regexes = params.map(p => sqlLikeToRegex(p));
            count = deleteKVFileMatching(k => regexes.some(rx => rx.test(k)));
        }
        return { affectedRows: count };
    }

    if (/^CREATE\s+TABLE/i.test(norm)) {
        return { affectedRows: 0 };
    }

    return null;
}

async function query(sql, params = []) {
    try {
        const [results] = await pool.query(sql, params);
        lastMysqlAvailable = true;
        loggedOfflineNotice = false;
        try { mirrorKvMutation(sql, params); } catch (_) {}
        return results;
    } catch (err) {
        if (isDbConnectionError(err)) {
            lastMysqlAvailable = false;
            if (!loggedOfflineNotice) {
                loggedOfflineNotice = true;
                console.warn('[DB Persistence]: MySQL unavailable (' + (err.code || err.message) + ') — using persistent JSON storage (data/database.json).');
            }
            const kvFallback = handleOfflineKvQuery(sql, params);
            if (kvFallback !== null) return kvFallback;
        }
        // Suppress noisy but harmless duplicate column/key errors from idempotent migrations
        const benign = err.code === 'ER_DUP_FIELDNAME' || err.code === 'ER_DUP_KEYNAME';
        if (!benign && !isDbConnectionError(err)) console.error('[MySQL Error]:', err.message);
        throw err;
    }
}

module.exports = { pool, query, isDbConnectionError, isMysqlAvailable: () => lastMysqlAvailable === true };

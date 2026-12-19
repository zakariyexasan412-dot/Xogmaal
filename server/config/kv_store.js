const fs = require('fs-extra');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR
    ? path.resolve(process.env.DATA_DIR)
    : path.join(__dirname, '..', '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'database.json');

let memoryCache = null;

function ensureLoaded() {
    if (memoryCache !== null) return memoryCache;
    try {
        fs.ensureDirSync(DATA_DIR);
        if (fs.existsSync(DB_FILE)) {
            const raw = fs.readFileSync(DB_FILE, 'utf8');
            if (raw && raw.trim()) {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed.storage === 'object' && parsed.storage !== null) {
                    memoryCache = { ...parsed.storage };
                    return memoryCache;
                }
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                    memoryCache = { ...parsed };
                    return memoryCache;
                }
            }
        }
    } catch (err) {
        console.error('[KV File Load Warning]:', err.message);
    }
    memoryCache = {};
    return memoryCache;
}

function flushToDisk() {
    try {
        const storage = ensureLoaded();
        fs.ensureDirSync(DATA_DIR);
        const payload = JSON.stringify({
            storage,
            lastUpdated: new Date().toISOString()
        });
        const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
        fs.writeFileSync(tmpFile, payload, 'utf8');
        fs.moveSync(tmpFile, DB_FILE, { overwrite: true });
        return true;
    } catch (err) {
        console.error('[KV File Write Error]:', err.message);
        return false;
    }
}

function getKVFile(key) {
    if (!key) return null;
    const storage = ensureLoaded();
    return Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : null;
}

function setKVFile(key, value) {
    if (!key || value === null || value === undefined) return false;
    const storage = ensureLoaded();
    const strVal = typeof value === 'string' ? value : JSON.stringify(value);
    storage[key] = strVal;
    return flushToDisk();
}

function deleteKVFile(key) {
    if (!key) return 0;
    const storage = ensureLoaded();
    if (Object.prototype.hasOwnProperty.call(storage, key)) {
        delete storage[key];
        flushToDisk();
        return 1;
    }
    return 0;
}

function deleteKVFileMatching(predicate) {
    const storage = ensureLoaded();
    let count = 0;
    for (const k of Object.keys(storage)) {
        if (predicate(k)) {
            delete storage[k];
            count++;
        }
    }
    if (count > 0) flushToDisk();
    return count;
}

function getAllKVFile() {
    const storage = ensureLoaded();
    return { ...storage };
}

module.exports = {
    DATA_DIR,
    DB_FILE,
    getKVFile,
    setKVFile,
    deleteKVFile,
    deleteKVFileMatching,
    getAllKVFile,
    flushToDisk
};

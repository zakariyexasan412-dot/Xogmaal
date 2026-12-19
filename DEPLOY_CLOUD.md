# Xogmaal School System — 24/7 Cloud Deployment Guide

Nidaamkan waxaa hadda loo diyaariyey inuu si joogto ah (24/7) ugu shaqeeyo Cloud Hosting (sida **Render**, **Railway**, **Docker/VPS**).

---

## 1. Diyaarinta Database-ka (Cloud MySQL)

Hosting-yada bilaashka ah (sida Render Free) ma kaydiyaan faylasha gudaha (`data/database.json`) marka server-ku dib u bilaabmo. Sidaas darteed, si xogtaadu aysan u lumin, ku xir **MySQL Database online ah**:
- **Railway MySQL** (haddii aad isticmaalayso Railway)
- **Aiven for MySQL** (Free plan) ama **TiDB Cloud** / **VPS MySQL**

### Sida xogtaada hadda taalla (`data/database.json`) loogu raro Cloud MySQL:
1. Ku dar `MYSQL_URL` (ama `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL=true`) faylka `server/.env` ama terminal-ka.
2. Hal mar ka wad kombuyuutarkan si uu u abuuro dhammaan tables-ka isla markaana u raro xogta `data/database.json`:
   ```powershell
   .\runtime\node.exe server\scripts\init_cloud_db.js --migrate
   ```

---

## 2. Ku Deploy-garaynta **Render.com** (Blueprint / GitHub)

1. Soo koobiyee mashruucan kuna dir **GitHub** (faylasha `server/.env` iyo `data/database.json` lama dirayo sababtoo ah `.gitignore` ayaa ilaaliya sirta).
2. Gal [Render Dashboard](https://dashboard.render.com) -> **New +** -> **Blueprint** (ama **Web Service**).
3. Dooro repository-gaaga GitHub — Render si toos ah ayuu u aqoonsanayaa faylka `render.yaml`:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. Geli Environment Variables-ka Database-ka:
   - `NODE_ENV=production`
   - `JWT_SECRET` (Auto-generated ama adigu qor xarfo dheer)
   - `MOBILE_API_KEY` (Auto-generated ama furahaaga mobile-ka)
   - `MYSQL_URL` (ama `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL=true`)

---

## 3. Ku Deploy-garaynta **Railway.app**

1. Gal [Railway](https://railway.app) -> **New Project** -> **Deploy from GitHub repo** (ama Railway CLI `railway up`).
2. Isla project-ga ku dar **Add Service -> Database -> MySQL**.
3. Service-ka Web-ka ku xir variable-ka `MYSQL_URL=${{MySQL.MYSQL_URL}}` (ama `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`).
4. Railway si toos ah ayuu u adeegsanayaa `railway.json` (`npm start` iyo `/api/health`).

---

## 4. Ku Deploy-garaynta **VPS / Docker**

Haddii aad haysato Ubuntu VPS (DigitalOcean, Hetzner, Contabo, iwm.):
```bash
docker build -t xogmaal-system .
docker run -d --name xogmaal --restart unless-stopped \
  -p 3000:3000 \
  -e NODE_ENV=production \
  -e JWT_SECRET="change_to_long_random_secret" \
  -e MYSQL_URL="mysql://user:pass@host:3306/db" \
  -v /opt/xogmaal/data:/app/data \
  xogmaal-system
```

---

## 5. Xaqiijinta Markuu Live Noqdo
- **Health Check:** `https://YOUR-DOMAIN/api/health` (waa inuu soo celiyo `"status": "ok"` iyo `"database": "connected"`).
- **Main Dashboard:** `https://YOUR-DOMAIN/index.html`
- **Mobile Portal:** `https://YOUR-DOMAIN/mobile_portal.html`

import sqlite3 from 'sqlite3';
import path from 'path';
import { promisify } from 'util';

const dbPath = path.join(process.cwd(), 'server', 'mdm.db');
const db = new sqlite3.Database(dbPath);

// Promisify db methods for async/await
db.runAsync = promisify(db.run.bind(db));
db.getAsync = promisify(db.get.bind(db));
db.allAsync = promisify(db.all.bind(db));

// Initialize tables
await new Promise(async (resolve, reject) => {
  try {
    await db.runAsync(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT DEFAULT 'admin'
    )`);

    await db.runAsync(`CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      model TEXT NOT NULL,
      imei TEXT NOT NULL,
      status TEXT DEFAULT 'online',
      enrolled_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_seen DATETIME DEFAULT CURRENT_TIMESTAMP,
      applied_profile_id TEXT,
      installed_apps TEXT DEFAULT '[]',
      policy TEXT NOT NULL
    )`);

    await db.runAsync(`CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      policy TEXT NOT NULL,
      apps TEXT DEFAULT '[]',
      certificates TEXT DEFAULT '[]'
    )`);

    await db.runAsync(`CREATE TABLE IF NOT EXISTS app_repo (
      package TEXT PRIMARY KEY,
      name TEXT NOT NULL
    )`);

    await db.runAsync(`CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      user TEXT NOT NULL,
      action TEXT NOT NULL,
      device_id TEXT,
      details TEXT
    )`);

    await db.runAsync(`CREATE TABLE IF NOT EXISTS certificate_authorities (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      certificate_pem TEXT NOT NULL,
      private_key_encrypted TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      expires_at DATETIME NOT NULL
    )`);

    await db.runAsync(`CREATE TABLE IF NOT EXISTS certificates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      device_id TEXT,
      profile_id TEXT,
      ca_id TEXT NOT NULL,
      certificate_pem TEXT NOT NULL,
      private_key_encrypted TEXT NOT NULL,
      status TEXT DEFAULT 'active',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      expires_at DATETIME NOT NULL,
      revoked_at DATETIME,
      revocation_reason TEXT,
      FOREIGN KEY (device_id) REFERENCES devices(id),
      FOREIGN KEY (profile_id) REFERENCES profiles(id),
      FOREIGN KEY (ca_id) REFERENCES certificate_authorities(id)
    )`);

    await db.runAsync(`CREATE TABLE IF NOT EXISTS profile_certificates (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      ca_id TEXT NOT NULL,
      certificate_name TEXT NOT NULL,
      auto_enroll BOOLEAN DEFAULT true,
      validity_days INTEGER DEFAULT 365,
      key_size INTEGER DEFAULT 2048,
      FOREIGN KEY (profile_id) REFERENCES profiles(id),
      FOREIGN KEY (ca_id) REFERENCES certificate_authorities(id)
    )`);

    await db.runAsync(`CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    )`);

    // Insert default data after tables are created
    await db.runAsync('INSERT OR IGNORE INTO users (username, password_hash) VALUES (?, ?)', ['admin', '$2a$10$WzYwYzHr52snssipo2/2o.06rLECqFg/2Zjr4Jkx140/C4huuMF66']);
    await db.runAsync('INSERT OR IGNORE INTO profiles (id, name, description, policy, apps, certificates) VALUES (?, ?, ?, ?, ?, ?)', 
      ['profile-default', 'Default Android Profile', 'Basic restrictions', '{"camera":true,"bluetooth":true,"installFromUnknownSources":false,"allowVpnConfig":true}', '["com.example.office","com.example.email"]', '[]']);
    await db.runAsync('INSERT OR IGNORE INTO profiles (id, name, description, policy, apps, certificates) VALUES (?, ?, ?, ?, ?, ?)',
      ['profile-strict', 'Strict Security Profile', 'Locked down', '{"camera":false,"bluetooth":false,"installFromUnknownSources":false,"allowVpnConfig":false}', '["com.example.email"]', '[]']);
    await db.runAsync('INSERT OR IGNORE INTO app_repo (package, name) VALUES (?, ?)', ['com.example.office', 'Office Suite']);
    await db.runAsync('INSERT OR IGNORE INTO app_repo (package, name) VALUES (?, ?)', ['com.example.email', 'Secure Email']);
    await db.runAsync('INSERT OR IGNORE INTO app_repo (package, name) VALUES (?, ?)', ['com.example.maps', 'Corporate Maps']);
    await db.runAsync('INSERT OR IGNORE INTO app_repo (package, name) VALUES (?, ?)', ['com.example.chat', 'Team Chat']);
    await db.runAsync('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', ['defaultProfileId', 'profile-default']);

    resolve();
  } catch (err) {
    reject(err);
  }
});

export default db;
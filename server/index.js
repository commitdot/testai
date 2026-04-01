import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { nanoid } from 'nanoid';
import db from './db.js';
import { google } from 'googleapis';
import {
  createCertificateAuthority,
  generateDeviceCertificate,
  getDeviceCertificates,
  revokeCertificate,
  getCertificateAuthorities,
  getCertificateById
} from './certificates.js';

const app = express();
const JWT_SECRET = process.env.JWT_SECRET || 'mdm-secret-key-2026';
const ENROLL_TOKEN = 'SECURE-MDM-2026';

app.use(cors());
app.use(express.json());

function requireAuth(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return res.status(401).json({ error: 'Missing token' });
  try {
    const token = auth.split(' ')[1];
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    res.status(403).json({ error: 'Invalid token' });
  }
}

async function logEvent(action, deviceId, details = {}) {
  try {
    await db.runAsync('INSERT INTO audit_logs (id, user, action, device_id, details) VALUES (?, ?, ?, ?, ?)',
      [nanoid(9), 'admin', action, deviceId, JSON.stringify(details)]);
  } catch (err) {
    console.error('Failed to log event:', err);
  }
}

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Username and password required' });
  try {
    const user = await db.getAsync('SELECT * FROM users WHERE username = ?', [username]);
    if (!user || !bcrypt.compareSync(password, user.password_hash)) return res.status(403).json({ error: 'Invalid credentials' });
    const token = jwt.sign({ username: user.username, role: user.role }, JWT_SECRET, { expiresIn: '24h' });
    res.json({ token, username: user.username });
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.get('/api/devices', requireAuth, async (req, res) => {
  try {
    const devices = await db.allAsync('SELECT * FROM devices');
    const devicesWithParsed = devices.map(d => ({
      ...d,
      installedApps: JSON.parse(d.installed_apps),
      policy: JSON.parse(d.policy)
    }));
    res.json(devicesWithParsed);
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.post('/api/enroll', requireAuth, async (req, res) => {
  const { ssid, password, authToken, deviceName, model, profileId } = req.body;
  if (!ssid || !password || !authToken) return res.status(400).json({ error: 'Incomplete form' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be 8+' });
  if (authToken !== ENROLL_TOKEN) return res.status(403).json({ error: 'Invalid enrollment token' });

  try {
    const selectedProfile = profileId ? await db.getAsync('SELECT * FROM profiles WHERE id = ?', [profileId]) : await db.getAsync('SELECT * FROM profiles WHERE id = ?', ['profile-default']);
    const policy = selectedProfile ? JSON.parse(selectedProfile.policy) : { camera: true, bluetooth: true, installFromUnknownSources: false, allowVpnConfig: true };
    const apps = selectedProfile ? JSON.parse(selectedProfile.apps) : ['com.example.office', 'com.example.email'];

    const device = {
      id: nanoid(10),
      name: deviceName || `Android-${Math.floor(Math.random() * 9000 + 1000)}`,
      model: model || 'Generic-Android',
      imei: `IMEI-${nanoid(10)}`,
      status: 'online',
      appliedProfileId: selectedProfile?.id || 'profile-default',
      installedApps: JSON.stringify(apps),
      policy: JSON.stringify(policy)
    };

    await db.runAsync('INSERT INTO devices (id, name, model, imei, status, applied_profile_id, installed_apps, policy) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [device.id, device.name, device.model, device.imei, device.status, device.appliedProfileId, device.installedApps, device.policy]);

    // Auto-generate certificates based on profile configuration
    if (selectedProfile && selectedProfile.certificates) {
      const certificateConfigs = JSON.parse(selectedProfile.certificates);
      for (const config of certificateConfigs) {
        if (config.autoEnroll) {
          try {
            await generateDeviceCertificate(device.id, config.caId, `${config.certificateName}-${device.name}`, config.validityDays);
          } catch (certError) {
            console.error('Failed to generate certificate for device:', certError);
            // Continue with enrollment even if certificate generation fails
          }
        }
      }
    }

    logEvent('enroll', device.id, { name: device.name, profileId: device.appliedProfileId });
    res.json(device);
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.post('/api/devices/:id/policy', requireAuth, async (req, res) => {
  const { id } = req.params;
  const changes = req.body;
  try {
    const device = await db.getAsync('SELECT * FROM devices WHERE id = ?', [id]);
    if (!device) return res.status(404).json({ error: 'Device not found' });
    const policy = { ...JSON.parse(device.policy), ...changes };
    await db.runAsync('UPDATE devices SET policy = ? WHERE id = ?', [JSON.stringify(policy), id]);
    res.json({ ...device, policy });
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.post('/api/devices/:id/wipe', requireAuth, async (req, res) => {
  const { id } = req.params;
  try {
    const device = await db.getAsync('SELECT * FROM devices WHERE id = ?', [id]);
    if (!device) return res.status(404).json({ error: 'Device not found' });
    await db.runAsync('UPDATE devices SET status = ?, last_seen = CURRENT_TIMESTAMP WHERE id = ?', ['wiped', id]);
    logEvent('wipe', id, {});
    res.json({ ...device, status: 'wiped' });
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.post('/api/devices/:id/refresh', requireAuth, async (req, res) => {
  const { id } = req.params;
  try {
    const device = await db.getAsync('SELECT * FROM devices WHERE id = ?', [id]);
    if (!device) return res.status(404).json({ error: 'Device not found' });
    await db.runAsync('UPDATE devices SET last_seen = CURRENT_TIMESTAMP, status = ? WHERE id = ?',
      [device.status !== 'wiped' ? 'online' : 'wiped', id]);
    res.json({ ...device, status: device.status !== 'wiped' ? 'online' : 'wiped' });
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.post('/api/devices/:id/sync', requireAuth, async (req, res) => {
  const { id } = req.params;
  try {
    const device = await db.getAsync('SELECT * FROM devices WHERE id = ?', [id]);
    if (!device) return res.status(404).json({ error: 'Device not found' });
    await db.runAsync('UPDATE devices SET last_seen = CURRENT_TIMESTAMP, status = ? WHERE id = ?',
      [device.status !== 'wiped' ? 'online' : 'wiped', id]);
    logEvent('sync', id, {});
    res.json({ ...device, status: device.status !== 'wiped' ? 'online' : 'wiped', syncedAt: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.get('/api/profiles', requireAuth, async (req, res) => {
  try {
    const profiles = await db.allAsync('SELECT * FROM profiles');
    const profilesWithParsed = profiles.map(p => ({
      ...p,
      policy: JSON.parse(p.policy),
      apps: JSON.parse(p.apps)
    }));
    res.json(profilesWithParsed);
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.post('/api/profiles', requireAuth, async (req, res) => {
  const { name, description, policy, apps } = req.body;
  if (!name || !policy) return res.status(400).json({ error: 'name and policy are required' });
  try {
    const profile = { id: nanoid(9), name, description: description || '', policy: JSON.stringify(policy), apps: JSON.stringify(apps || []) };
    await db.runAsync('INSERT INTO profiles (id, name, description, policy, apps) VALUES (?, ?, ?, ?, ?)',
      [profile.id, profile.name, profile.description, profile.policy, profile.apps]);
    res.json(profile);
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.put('/api/profiles/:id', requireAuth, async (req, res) => {
  const { id } = req.params;
  try {
    const profile = await db.getAsync('SELECT * FROM profiles WHERE id = ?', [id]);
    if (!profile) return res.status(404).json({ error: 'Profile not found' });
    const updates = req.body;
    await db.runAsync('UPDATE profiles SET name = ?, description = ?, policy = ?, apps = ? WHERE id = ?',
      [updates.name || profile.name, updates.description || profile.description, JSON.stringify(updates.policy || JSON.parse(profile.policy)), JSON.stringify(updates.apps || JSON.parse(profile.apps)), id]);
    res.json({ ...profile, ...updates });
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.delete('/api/profiles/:id', requireAuth, async (req, res) => {
  const { id } = req.params;
  try {
    await db.runAsync('DELETE FROM profiles WHERE id = ?', [id]);
    logEvent('profile-delete', null, { profileId: id });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.post('/api/devices/:id/apply-profile', requireAuth, async (req, res) => {
  const { id } = req.params;
  const { profileId } = req.body;
  try {
    const device = await db.getAsync('SELECT * FROM devices WHERE id = ?', [id]);
    const profile = await db.getAsync('SELECT * FROM profiles WHERE id = ?', [profileId]);
    if (!device) return res.status(404).json({ error: 'Device not found' });
    if (!profile) return res.status(404).json({ error: 'Profile not found' });
    const policy = JSON.parse(profile.policy);
    const apps = JSON.parse(profile.apps);
    await db.runAsync('UPDATE devices SET policy = ?, applied_profile_id = ?, installed_apps = ? WHERE id = ?',
      [JSON.stringify(policy), profileId, JSON.stringify(Array.from(new Set([...JSON.parse(device.installed_apps), ...apps]))), id]);
    logEvent('apply-profile', id, { profileId });
    res.json({ ...device, policy, appliedProfileId: profileId, installedApps: Array.from(new Set([...JSON.parse(device.installed_apps), ...apps])) });
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.get('/api/devices/:id/apps', requireAuth, async (req, res) => {
  const { id } = req.params;
  try {
    const device = await db.getAsync('SELECT installed_apps FROM devices WHERE id = ?', [id]);
    if (!device) return res.status(404).json({ error: 'Device not found' });
    res.json({ installedApps: JSON.parse(device.installed_apps) });
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.get('/api/apps', requireAuth, async (req, res) => {
  try {
    const apps = await db.allAsync('SELECT * FROM app_repo');
    res.json(apps);
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.post('/api/devices/:id/apps/install', requireAuth, async (req, res) => {
  const { id } = req.params;
  const { packageName } = req.body;
  if (!packageName) return res.status(400).json({ error: 'packageName required' });
  try {
    const device = await db.getAsync('SELECT * FROM devices WHERE id = ?', [id]);
    const app = await db.getAsync('SELECT * FROM app_repo WHERE package = ?', [packageName]);
    if (!device) return res.status(404).json({ error: 'Device not found' });
    if (!app) return res.status(400).json({ error: 'App not in catalog' });
    const apps = Array.from(new Set([...JSON.parse(device.installed_apps), packageName]));
    await db.runAsync('UPDATE devices SET installed_apps = ? WHERE id = ?', [JSON.stringify(apps), id]);
    logEvent('app-install', id, { packageName });
    res.json({ ...device, installedApps: apps });
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.post('/api/devices/:id/apps/:packageName/uninstall', requireAuth, async (req, res) => {
  const { id, packageName } = req.params;
  try {
    const device = await db.getAsync('SELECT * FROM devices WHERE id = ?', [id]);
    if (!device) return res.status(404).json({ error: 'Device not found' });
    const apps = JSON.parse(device.installed_apps).filter((p) => p !== packageName);
    await db.runAsync('UPDATE devices SET installed_apps = ? WHERE id = ?', [JSON.stringify(apps), id]);
    logEvent('app-uninstall', id, { packageName });
    res.json({ ...device, installedApps: apps });
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.get('/api/audit', requireAuth, async (req, res) => {
  try {
    const logs = await db.allAsync('SELECT * FROM audit_logs ORDER BY timestamp DESC');
    res.json(logs);
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});
// Certificate Authority Management
app.get('/api/cas', requireAuth, async (req, res) => {
  try {
    const cas = await getCertificateAuthorities();
    res.json(cas);
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.post('/api/cas', requireAuth, async (req, res) => {
  const { name, description, validityDays } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });

  try {
    const ca = await createCertificateAuthority(name, description, validityDays || 3650);
    logEvent('ca-create', null, { caId: ca.id, name: ca.name });
    res.json(ca);
  } catch (err) {    console.error('CA creation error:', err);    res.status(500).json({ error: 'Failed to create CA' });
  }
});

// Certificate Management
app.get('/api/certificates', requireAuth, async (req, res) => {
  try {
    const certificates = await db.allAsync(`
      SELECT c.*, d.name as device_name, ca.name as ca_name
      FROM certificates c
      LEFT JOIN devices d ON c.device_id = d.id
      JOIN certificate_authorities ca ON c.ca_id = ca.id
      ORDER BY c.created_at DESC
    `);
    res.json(certificates);
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.get('/api/devices/:id/certificates', requireAuth, async (req, res) => {
  const { id } = req.params;
  try {
    const certificates = await getDeviceCertificates(id);
    res.json(certificates);
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.post('/api/devices/:id/certificates', requireAuth, async (req, res) => {
  const { id } = req.params;
  const { caId, certificateName, validityDays } = req.body;

  if (!caId || !certificateName) {
    return res.status(400).json({ error: 'caId and certificateName are required' });
  }

  try {
    const certificate = await generateDeviceCertificate(id, caId, certificateName, validityDays || 365);
    logEvent('certificate-generate', id, { certId: certificate.id, name: certificate.name });
    res.json(certificate);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/certificates/:id', requireAuth, async (req, res) => {
  const { id } = req.params;
  try {
    const certificate = await getCertificateById(id);
    if (!certificate) return res.status(404).json({ error: 'Certificate not found' });
    res.json(certificate);
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.post('/api/certificates/:id/revoke', requireAuth, async (req, res) => {
  const { id } = req.params;
  const { reason } = req.body;

  try {
    await revokeCertificate(id, reason || 'Administrative revocation');
    logEvent('certificate-revoke', null, { certId: id, reason: reason || 'Administrative revocation' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to revoke certificate' });
  }
});

// Profile Certificate Configuration
app.get('/api/profiles/:id/certificates', requireAuth, async (req, res) => {
  const { id } = req.params;
  try {
    const profile = await db.getAsync('SELECT certificates FROM profiles WHERE id = ?', [id]);
    if (!profile) return res.status(404).json({ error: 'Profile not found' });

    const certificateConfigs = JSON.parse(profile.certificates);
    res.json(certificateConfigs);
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.post('/api/profiles/:id/certificates', requireAuth, async (req, res) => {
  const { id } = req.params;
  const { caId, certificateName, autoEnroll, validityDays, keySize } = req.body;

  if (!caId || !certificateName) {
    return res.status(400).json({ error: 'caId and certificateName are required' });
  }

  try {
    const profile = await db.getAsync('SELECT certificates FROM profiles WHERE id = ?', [id]);
    if (!profile) return res.status(404).json({ error: 'Profile not found' });

    const certificateConfigs = JSON.parse(profile.certificates);
    const configId = nanoid(9);

    certificateConfigs.push({
      id: configId,
      caId,
      certificateName,
      autoEnroll: autoEnroll !== false,
      validityDays: validityDays || 365,
      keySize: keySize || 2048
    });

    await db.runAsync('UPDATE profiles SET certificates = ? WHERE id = ?', [JSON.stringify(certificateConfigs), id]);
    logEvent('profile-cert-add', null, { profileId: id, certConfigId: configId });
    res.json({ id: configId, ...req.body });
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.delete('/api/profiles/:profileId/certificates/:configId', requireAuth, async (req, res) => {
  const { profileId, configId } = req.params;

  try {
    const profile = await db.getAsync('SELECT certificates FROM profiles WHERE id = ?', [profileId]);
    if (!profile) return res.status(404).json({ error: 'Profile not found' });

    const certificateConfigs = JSON.parse(profile.certificates);
    const updatedConfigs = certificateConfigs.filter(config => config.id !== configId);

    await db.runAsync('UPDATE profiles SET certificates = ? WHERE id = ?', [JSON.stringify(updatedConfigs), profileId]);
    logEvent('profile-cert-remove', null, { profileId, certConfigId: configId });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Database error' });
  }
});
app.get('/api/agent-config', requireAuth, (req, res) => {
  res.json({ dpc: 'com.example.mdm.dpc', apiEndpoint: 'http://localhost:4000/api', instructions: 'Use Android Management API and Device Policy Controller app.' });
});

// Android Management API integration example
const androidmanagement = google.androidmanagement('v1');
const auth = new google.auth.GoogleAuth({
  keyFile: process.env.GOOGLE_SERVICE_ACCOUNT_KEY_FILE,
  scopes: ['https://www.googleapis.com/auth/cloud-platform'],
});

app.post('/api/android/enroll', requireAuth, async (req, res) => {
  try {
    const { deviceName } = req.body;
    const enterpriseId = process.env.ANDROID_ENTERPRISE_ID;
    const enrollmentToken = await androidmanagement.enterprises.enrollmentTokens.create({
      parent: `enterprises/${enterpriseId}`,
      requestBody: {
        policyName: `enterprises/${enterpriseId}/policies/default`,
        additionalData: deviceName
      }
    });
    res.json({ enrollmentToken: enrollmentToken.data.value });
  } catch (error) {
    res.status(500).json({ error: 'Failed to create enrollment token', details: error.message });
  }
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`MDM API server on http://localhost:${PORT}`));

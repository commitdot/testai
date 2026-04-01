import forge from 'node-forge';
import crypto from 'crypto';
import db from './db.js';
import { nanoid } from 'nanoid';

const ENCRYPTION_KEY = process.env.CERT_ENCRYPTION_KEY || 'mdm-cert-key-2026';
const ENCRYPTION_ALGORITHM = 'aes-256-gcm';

function encryptPrivateKey(privateKeyPem) {
  const algorithm = 'aes-256-gcm';
  const key = crypto.scryptSync(ENCRYPTION_KEY, 'salt', 32);
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(algorithm, key, iv);

  let encrypted = cipher.update(privateKeyPem, 'utf8', 'hex');
  encrypted += cipher.final('hex');

  const authTag = cipher.getAuthTag();

  return {
    encrypted: encrypted,
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex')
  };
}

function decryptPrivateKey(encryptedData) {
  const algorithm = 'aes-256-gcm';
  const key = crypto.scryptSync(ENCRYPTION_KEY, 'salt', 32);
  const iv = Buffer.from(encryptedData.iv, 'hex');
  const authTag = Buffer.from(encryptedData.authTag, 'hex');

  const decipher = crypto.createDecipheriv(algorithm, key, iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(encryptedData.encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');

  return decrypted;
}

export async function createCertificateAuthority(name, description, validityDays = 3650) {
  console.log('Creating CA:', name, description, validityDays);
  // Generate CA key pair
  const keys = forge.pki.rsa.generateKeyPair(2048);
  console.log('Generated key pair');
  const cert = forge.pki.createCertificate();

  cert.publicKey = keys.publicKey;
  cert.serialNumber = nanoid(16);
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date();
  cert.validity.notAfter.setDate(cert.validity.notAfter.getDate() + validityDays);

  // Self-sign the certificate
  const attrs = [{
    name: 'commonName',
    value: name
  }, {
    name: 'organizationName',
    value: 'MDM Certificate Authority'
  }];

  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([{
    name: 'basicConstraints',
    critical: true,
    cA: true
  }, {
    name: 'keyUsage',
    critical: true,
    keyCertSign: true,
    cRLSign: true
  }]);

  cert.sign(keys.privateKey, forge.md.sha256.create());

  // Convert to PEM
  const certPem = forge.pki.certificateToPem(cert);
  const privateKeyPem = forge.pki.privateKeyToPem(keys.privateKey);

  // Encrypt private key
  const encryptedKey = encryptPrivateKey(privateKeyPem);

  const caId = nanoid(10);
  await db.runAsync(
    'INSERT INTO certificate_authorities (id, name, description, certificate_pem, private_key_encrypted, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
    [caId, name, description, certPem, JSON.stringify(encryptedKey), cert.validity.notAfter.toISOString()]
  );

  return {
    id: caId,
    name,
    description,
    certificate: certPem,
    expiresAt: cert.validity.notAfter.toISOString()
  };
}

export async function generateDeviceCertificate(deviceId, caId, certificateName, validityDays = 365) {
  // Get CA certificate and private key
  const ca = await db.getAsync('SELECT * FROM certificate_authorities WHERE id = ?', [caId]);
  if (!ca) throw new Error('Certificate Authority not found');

  const caCert = forge.pki.certificateFromPem(ca.certificate_pem);
  const caPrivateKeyData = JSON.parse(ca.private_key_encrypted);
  const caPrivateKeyPem = decryptPrivateKey(caPrivateKeyData);
  const caPrivateKey = forge.pki.privateKeyFromPem(caPrivateKeyPem);

  // Generate device key pair
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();

  cert.publicKey = keys.publicKey;
  cert.serialNumber = nanoid(16);
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date();
  cert.validity.notAfter.setDate(cert.validity.notAfter.getDate() + validityDays);

  // Set certificate attributes
  const attrs = [{
    name: 'commonName',
    value: certificateName
  }, {
    name: 'organizationName',
    value: 'MDM Managed Device'
  }];

  cert.setSubject(attrs);
  cert.setIssuer(caCert.subject.attributes);
  cert.setExtensions([{
    name: 'basicConstraints',
    critical: true,
    cA: false
  }, {
    name: 'keyUsage',
    critical: true,
    digitalSignature: true,
    keyEncipherment: true
  }, {
    name: 'extKeyUsage',
    clientAuth: true
  }]);

  cert.sign(caPrivateKey, forge.md.sha256.create());

  // Convert to PEM
  const certPem = forge.pki.certificateToPem(cert);
  const privateKeyPem = forge.pki.privateKeyToPem(keys.privateKey);

  // Encrypt private key
  const encryptedKey = encryptPrivateKey(privateKeyPem);

  const certId = nanoid(10);
  await db.runAsync(
    'INSERT INTO certificates (id, name, device_id, ca_id, certificate_pem, private_key_encrypted, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [certId, certificateName, deviceId, caId, certPem, JSON.stringify(encryptedKey), cert.validity.notAfter.toISOString()]
  );

  return {
    id: certId,
    name: certificateName,
    certificate: certPem,
    expiresAt: cert.validity.notAfter.toISOString()
  };
}

export async function getDeviceCertificates(deviceId) {
  const certificates = await db.allAsync(
    'SELECT c.*, ca.name as ca_name FROM certificates c JOIN certificate_authorities ca ON c.ca_id = ca.id WHERE c.device_id = ? AND c.status = ?',
    [deviceId, 'active']
  );

  return certificates.map(cert => ({
    id: cert.id,
    name: cert.name,
    caName: cert.ca_name,
    certificate: cert.certificate_pem,
    status: cert.status,
    createdAt: cert.created_at,
    expiresAt: cert.expires_at
  }));
}

export async function revokeCertificate(certId, reason) {
  await db.runAsync(
    'UPDATE certificates SET status = ?, revoked_at = CURRENT_TIMESTAMP, revocation_reason = ? WHERE id = ?',
    ['revoked', reason, certId]
  );
}

export async function getCertificateAuthorities() {
  return await db.allAsync('SELECT id, name, description, created_at, expires_at FROM certificate_authorities');
}

export async function getCertificateById(certId) {
  const cert = await db.getAsync('SELECT * FROM certificates WHERE id = ?', [certId]);
  if (!cert) return null;

  const ca = await db.getAsync('SELECT name FROM certificate_authorities WHERE id = ?', [cert.ca_id]);

  return {
    id: cert.id,
    name: cert.name,
    deviceId: cert.device_id,
    caName: ca.name,
    certificate: cert.certificate_pem,
    status: cert.status,
    createdAt: cert.created_at,
    expiresAt: cert.expires_at,
    revokedAt: cert.revoked_at,
    revocationReason: cert.revocation_reason
  };
}
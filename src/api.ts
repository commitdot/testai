const API_URL = import.meta.env.VITE_API_URL || '/api';

export type BackendDevice = {
  id: string;
  name: string;
  model: string;
  imei: string;
  status: string;
  enrolledAt: string;
  lastSeen: string;
  appliedProfileId?: string;
  installedApps: string[];
  policy: Record<string, boolean>;
};

export type Profile = {
  id: string;
  name: string;
  description: string;
  policy: Record<string, boolean>;
  apps: string[];
};

export type AppEntry = { package: string; name: string };

async function request(path: string, options: RequestInit = {}) {
  const token = localStorage.getItem('mdm-auth-token');
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  const response = await fetch(`${API_URL}${path}`, { ...options, headers });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
  return data;
}

export async function login(username: string) {
  return request('/login', { method: 'POST', body: JSON.stringify({ username }) });
}

export async function fetchDevices(): Promise<BackendDevice[]> {
  return request('/devices');
}

export async function enrollDevice(payload: { ssid: string; password: string; authToken: string; deviceName?: string; model?: string; profileId?: string }) {
  return request('/enroll', { method: 'POST', body: JSON.stringify(payload) });
}

export async function updatePolicy(id: string, policy: Record<string, boolean>) {
  return request(`/devices/${id}/policy`, { method: 'POST', body: JSON.stringify(policy) });
}

export async function wipeDevice(id: string) {
  return request(`/devices/${id}/wipe`, { method: 'POST' });
}

export async function refreshDevice(id: string) {
  return request(`/devices/${id}/refresh`, { method: 'POST' });
}

export async function getAgentConfig() {
  return request('/agent-config');
}

export async function fetchProfiles(): Promise<Profile[]> {
  return request('/profiles');
}

export async function createProfile(profile: Omit<Profile, 'id'>) {
  return request('/profiles', { method: 'POST', body: JSON.stringify(profile) });
}

export async function applyProfile(deviceId: string, profileId: string) {
  return request(`/devices/${deviceId}/apply-profile`, { method: 'POST', body: JSON.stringify({ profileId }) });
}

export async function fetchAppCatalog(): Promise<AppEntry[]> {
  return request('/apps');
}

export async function installApp(deviceId: string, packageName: string) {
  return request(`/devices/${deviceId}/apps/install`, { method: 'POST', body: JSON.stringify({ packageName }) });
}

export async function uninstallApp(deviceId: string, packageName: string) {
  return request(`/devices/${deviceId}/apps/${encodeURIComponent(packageName)}/uninstall`, { method: 'POST' });
}

export async function fetchDeviceApps(deviceId: string) {
  return request(`/devices/${deviceId}/apps`);
}

export async function forceSyncDevice(deviceId: string) {
  return request(`/devices/${deviceId}/sync`, { method: 'POST' });
}

export async function fetchAuditLogs() {
  return request('/audit');
}

export async function fetchCertificateAuthorities() {
  return request('/cas');
}

export async function createCertificateAuthority(name: string, description: string, validityDays: number) {
  return request('/cas', { method: 'POST', body: JSON.stringify({ name, description, validityDays }) });
}

export async function fetchCertificates() {
  return request('/certificates');
}

export async function generateCertificate(deviceId: string, caId: string, certificateName: string, validityDays: number) {
  return request(`/devices/${deviceId}/certificates`, { method: 'POST', body: JSON.stringify({ caId, certificateName, validityDays }) });
}

export async function revokeCertificate(certId: string) {
  return request(`/certificates/${certId}/revoke`, { method: 'POST' });
}


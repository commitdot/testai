import { useEffect, useMemo, useState } from 'react';
import { ShieldAlert, Wifi, Lock, Server, Trash2, User, Key, Shield } from 'lucide-react';
import * as api from './api';

type DeviceStatus = 'online' | 'offline' | 'wiped';

type Device = api.BackendDevice;
type Profile = api.Profile;
type AppEntry = api.AppEntry;


const initialDevices: Device[] = [];

function randomId() {
  return Math.random().toString(36).slice(2, 10);
}

function nowISO() {
  return new Date().toISOString();
}

function isSecureWifi(ssid: string, password: string, token: string) {
  return ssid.trim().length > 0 && password.length >= 8 && token === 'SECURE-MDM-2026';
}

function App() {
  const [user, setUser] = useState('');
  const [username, setUsername] = useState('');
  const [devices, setDevices] = useState<Device[]>(initialDevices);
  const [enroll, setEnroll] = useState({ ssid: '', password: '', authToken: 'SECURE-MDM-2026', deviceName: '', model: '' });
  const [message, setMessage] = useState('');
  const [agentConfig, setAgentConfig] = useState<Record<string, any>>({});
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [appRepo, setAppRepo] = useState<AppEntry[]>([]);
  const [profileForm, setProfileForm] = useState({ name: '', description: '', cam: true, bt: true, apk: false, vpn: true, apps: '' });
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [selectedDeviceApps, setSelectedDeviceApps] = useState<string[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [enrollProfileId, setEnrollProfileId] = useState('profile-default');
  const [certificateAuthorities, setCertificateAuthorities] = useState<any[]>([]);
  const [certificates, setCertificates] = useState<any[]>([]);
  const [caForm, setCaForm] = useState({ name: '', description: '', validityDays: 3650 });
  const [certForm, setCertForm] = useState({ deviceId: '', caId: '', certificateName: '', validityDays: 365 });


  useEffect(() => {
    (async () => {
      try {
        const storedUser = localStorage.getItem('mdm-user');
        if (storedUser) setUser(storedUser);
        const list = await api.fetchDevices();
        setDevices(list as Device[]);
      } catch (error) {
        console.warn('Device load failed:', error);
      }
      try {
        setProfiles(await api.fetchProfiles());
      } catch (error) {
        console.warn('Profiles load failed:', error);
      }
      try {
        setAppRepo(await api.fetchAppCatalog());
      } catch (error) {
        console.warn('App catalog load failed:', error);
      }
      try {
        setAgentConfig(await api.getAgentConfig());
      } catch (error) {
        console.warn('Agent config load failed:', error);
      }
      try {
        setAuditLogs(await api.fetchAuditLogs());
      } catch (error) {
        console.warn('Audit log load failed:', error);
      }
      try {
        setCertificateAuthorities(await api.fetchCertificateAuthorities());
      } catch (error) {
        console.warn('CA load failed:', error);
      }
      try {
        setCertificates(await api.fetchCertificates());
      } catch (error) {
        console.warn('Certificates load failed:', error);
      }
    })();
  }, []);

  const active = useMemo(() => devices.filter((d) => d.status !== 'wiped'), [devices]);

  const login = async () => {
    if (!username.trim()) return;
    try {
      const resp = await api.login(username.trim());
      localStorage.setItem('mdm-auth-token', resp.token);
      localStorage.setItem('mdm-user', resp.username);
      setUser(resp.username);
      setMessage('Logged in successfully');
      const list = await api.fetchDevices();
      setDevices(list as Device[]);
    } catch (err: any) {
      setMessage(err.message || 'Login failed');
    }
  };

  const logout = () => {
    localStorage.removeItem('mdm-auth-token');
    localStorage.removeItem('mdm-user');
    setUser('');
    setUsername('');
  };

  const createCertificateAuthority = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caForm.name.trim()) return setMessage('CA name is required.');
    try {
      const ca = await api.createCertificateAuthority(caForm.name.trim(), caForm.description.trim(), caForm.validityDays);
      setCertificateAuthorities((prev) => [...prev, ca]);
      setCaForm({ name: '', description: '', validityDays: 3650 });
      setMessage('Certificate Authority created.');
      await refreshAudit();
    } catch (err: any) {
      setMessage(err.message || 'Create CA failed.');
    }
  };

  const generateCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certForm.deviceId || !certForm.caId || !certForm.certificateName.trim()) {
      return setMessage('Device, CA, and certificate name are required.');
    }
    try {
      const certificate = await api.generateCertificate(certForm.deviceId, certForm.caId, certForm.certificateName.trim(), certForm.validityDays);
      setCertificates((prev) => [...prev, certificate]);
      setCertForm({ deviceId: '', caId: '', certificateName: '', validityDays: 365 });
      setMessage('Certificate generated.');
      await refreshAudit();
    } catch (err: any) {
      setMessage(err.message || 'Generate certificate failed.');
    }
  };

  const revokeCertificate = async (certId: string) => {
    if (!window.confirm('Confirm certificate revocation?')) return;
    try {
      await api.revokeCertificate(certId);
      setCertificates((prev) => prev.map((c) => (c.id === certId ? { ...c, status: 'revoked' } : c)));
      setMessage('Certificate revoked.');
      await refreshAudit();
    } catch (err: any) {
      setMessage(err.message || 'Certificate revocation failed.');
    }
  };

  const refreshCertificates = async () => {
    try {
      setCertificates(await api.fetchCertificates());
    } catch (err: any) {
      setMessage(err.message || 'Failed to refresh certificates');
    }
  };

  const refreshAudit = async () => {
    try {
      setAuditLogs(await api.fetchAuditLogs());
    } catch (err: any) {
      setMessage(err.message || 'Failed to refresh audit logs');
    }
  };

  const enrollDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    const { ssid, password, authToken, deviceName, model } = enroll;

    try {
      const saved = await api.enrollDevice({ ssid, password, authToken, deviceName, model, profileId: enrollProfileId });
      setDevices((prev) => [saved as Device, ...prev]);
      setEnroll((prev) => ({ ...prev, ssid: '', password: '', deviceName: '', model: '' }));
      setMessage('Device enrolled successfully.');
      await refreshAudit();
    } catch (err: any) {
      setMessage(err.message || 'Enroll failed');
    }
  };

  const updatePolicy = async (id: string, changes: Partial<Device['policy']>) => {
    try {
      const updated = await api.updatePolicy(id, changes as Record<string, boolean>);
      setDevices((prev) => prev.map((d) => (d.id === id ? (updated as Device) : d)));
      setMessage('Policy updated.');
    } catch (err: any) {
      setMessage(err.message || 'Policy update failed.');
    }
  };

  const wipeDevice = async (id: string) => {
    if (!window.confirm('Confirm device wipe? This is irreversible.')) return;
    try {
      const updated = await api.wipeDevice(id);
      setDevices((prev) => prev.map((d) => (d.id === id ? (updated as Device) : d)));
      setMessage('Device wiped.');
      await refreshAudit();
    } catch (err: any) {
      setMessage(err.message || 'Device wipe failed.');
    }
  };

  const refreshStatus = async (id: string) => {
    try {
      const updated = await api.refreshDevice(id);
      setDevices((prev) => prev.map((d) => (d.id === id ? (updated as Device) : d)));
    } catch (err: any) {
      setMessage(err.message || 'Refresh failed.');
    }
  };

  const forceSync = async (id: string) => {
    try {
      const synced = await api.forceSyncDevice(id);
      setDevices((prev) => prev.map((d) => (d.id === id ? (synced as Device) : d)));
      setMessage('Device sync committed.');
      await refreshAudit();
    } catch (err: any) {
      setMessage(err.message || 'Force sync failed.');
    }
  };

  const loadDeviceApps = async (id: string) => {
    try {
      setSelectedDeviceId(id);
      const result: any = await api.fetchDeviceApps(id);
      setSelectedDeviceApps(result.installedApps || []);
    } catch (err: any) {
      setMessage(err.message || 'Load device apps failed.');
    }
  };

  const applyProfile = async (deviceId: string, profileId: string) => {
    try {
      const updated = await api.applyProfile(deviceId, profileId);
      setDevices((prev) => prev.map((d) => (d.id === deviceId ? (updated as Device) : d)));
      setMessage('Profile applied.');
      await refreshAudit();
    } catch (err: any) {
      setMessage(err.message || 'Apply profile failed.');
    }
  };

  const installApp = async (deviceId: string, packageName: string) => {
    try {
      const updated = await api.installApp(deviceId, packageName);
      setDevices((prev) => prev.map((d) => (d.id === deviceId ? (updated as Device) : d)));
      setMessage(`App ${packageName} installed.`);
      await refreshAudit();
      if (selectedDeviceId === deviceId) {
        loadDeviceApps(deviceId);
      }
    } catch (err: any) {
      setMessage(err.message || 'Install app failed.');
    }
  };

  const uninstallApp = async (deviceId: string, packageName: string) => {
    try {
      const updated = await api.uninstallApp(deviceId, packageName);
      setDevices((prev) => prev.map((d) => (d.id === deviceId ? (updated as Device) : d)));
      setMessage(`App ${packageName} uninstalled.`);
      await refreshAudit();
      if (selectedDeviceId === deviceId) {
        loadDeviceApps(deviceId);
      }
    } catch (err: any) {
      setMessage(err.message || 'Uninstall app failed.');
    }
  };

  const createProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: profileForm.name.trim(),
      description: profileForm.description.trim(),
      policy: {
        camera: profileForm.cam,
        bluetooth: profileForm.bt,
        installFromUnknownSources: profileForm.apk,
        allowVpnConfig: profileForm.vpn
      },
      apps: profileForm.apps.split(',').map((a) => a.trim()).filter(Boolean)
    };
    if (!payload.name) return setMessage('Profile name is required.');
    try {
      const profile = await api.createProfile(payload);
      setProfiles((prev) => [...prev, profile as Profile]);
      setProfileForm({ name: '', description: '', cam: true, bt: true, apk: false, vpn: true, apps: '' });
      setMessage('Profile created.');
    } catch (err: any) {
      setMessage(err.message || 'Create profile failed.');
    }
  };

  if (!user) {
    return (
      <div className="app" style={{ padding:'2rem' }}>
        <div className="card" style={{ maxWidth:450, margin:'auto' }}>
          <h1>MDM Admin Login</h1>
          <p className="small">Use any username to continue for demo. (Sample admin role includes full rights)</p>
          <input className="input" placeholder="admin" value={username} onChange={(e) => setUsername(e.target.value)} />
          <button className="button" onClick={login} style={{ marginTop: '0.75rem' }}>Sign in</button>
        </div>
      </div>
    );
  }

  const total = devices.length;
  const online = devices.filter((d) => d.status === 'online').length;
  const offline = devices.filter((d) => d.status === 'offline').length;
  const wiped = devices.filter((d) => d.status === 'wiped').length;

  return (
    <div className="app">
      <header className="navbar">
        <div style={{ display:'flex', alignItems:'center',gap:'0.75rem' }}><ShieldAlert size={20} /> SOTI-like MDM Console</div>
        <div style={{ display:'flex', alignItems:'center', gap:'0.75rem' }}>
          <span><User size={14} /> {user}</span>
          <button className="button" onClick={logout}>Logout</button>
        </div>
      </header>

      <main style={{ padding:'1.5rem', maxWidth:'1100px', margin:'auto' }}>
        {message && <div className="card" style={{ background:'#1f2937', border:'1px solid #2563eb', color:'#dbeafe', marginBottom:'1rem' }}>{message}</div>}
        <section className="card">
          <h2>Overview</h2>
          <div className="grid grid-2">
            <div className="card">Total devices<br/><strong>{total}</strong></div>
            <div className="card">Online<br/><strong>{online}</strong></div>
            <div className="card">Offline<br/><strong>{offline}</strong></div>
            <div className="card">Wiped<br/><strong>{wiped}</strong></div>
          </div>
        </section>

        <section className="card">
          <h2><Wifi size={18} /> Automated Enrollment (Secure Wi-Fi)</h2>
          <form onSubmit={enrollDevice} className="grid grid-2" style={{ gap:'1rem' }}>
            <div><label>SSID</label><input className="input" value={enroll.ssid} onChange={(e) => setEnroll((s) => ({ ...s, ssid:e.target.value }))} required /></div>
            <div><label>Password</label><input className="input" type="password" value={enroll.password} onChange={(e) => setEnroll((s) => ({ ...s, password:e.target.value }))} required /></div>
            <div><label>Enrollment Token</label><input className="input" value={enroll.authToken} onChange={(e) => setEnroll((s) => ({ ...s, authToken:e.target.value }))} required /></div>
            <div><label>Device name</label><input className="input" value={enroll.deviceName} onChange={(e) => setEnroll((s) => ({ ...s, deviceName:e.target.value }))} /></div>
            <div><label>Profile</label>
              <select className="select" value={enrollProfileId} onChange={(e) => setEnrollProfileId(e.target.value)}>
                <option value="">Default</option>
                {profiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>{profile.name}</option>
                ))}
              </select>
            </div>
            <div style={{ gridColumn: '1 / -1' }}><label>Model</label><input className="input" value={enroll.model} onChange={(e) => setEnroll((s) => ({ ...s, model:e.target.value }))} /></div>
            <div style={{ gridColumn:'1/-1', marginTop:'0.5rem' }}><button className="button" type="submit">Enroll Device</button></div>
          </form>
          <p className="small">Use token <strong>SECURE-MDM-2026</strong> for demo enrollment. In real system, use OAuth + Android Management API.</p>
        </section>

        <section className="card">
          <h2><Server size={18} /> Devices</h2>
          {devices.length === 0 ? <p>No devices enrolled yet.</p> : (
            <table style={{ width:'100%', borderCollapse:'collapse' }}>
              <thead style={{ textAlign:'left', borderBottom:'1px solid #334155' }}>
                <tr><th>Name</th><th>Model</th><th>IMEI</th><th>Status</th><th>Last seen</th><th>Profile</th><th>Apps</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {devices.map((device) => (
                  <tr key={device.id} style={{ borderBottom:'1px solid #334155' }}>
                    <td>{device.name}</td>
                    <td>{device.model}</td>
                    <td>{device.imei}</td>
                    <td>{device.status}</td>
                    <td>{device.lastSeen}</td>
                    <td>{profiles.find((p) => p.id === device.appliedProfileId)?.name || 'None'}</td>
                    <td>{device.installedApps?.join(', ') || 'None'}</td>
                    <td style={{ minWidth: 260 }}>
                      <select className="select" onChange={(e) => applyProfile(device.id, e.target.value)} defaultValue="">
                        <option value="">Apply profile</option>
                        {profiles.map((profile) => (
                          <option key={profile.id} value={profile.id}>{profile.name}</option>
                        ))}
                      </select>
                      <button className="button" style={{ marginRight:'0.5rem', marginBottom:'0.5rem', marginTop: '0.35rem' }} onClick={() => refreshStatus(device.id)}>Refresh</button>                      <button className="button" style={{ marginRight:'0.5rem', marginBottom:'0.5rem' }} onClick={() => forceSync(device.id)}>Force Sync</button>
                      <button className="button" style={{ marginRight:'0.5rem', marginBottom:'0.5rem' }} onClick={() => loadDeviceApps(device.id)}>View Apps</button>                      <button className="button" style={{ marginRight:'0.5rem', marginBottom:'0.5rem' }} onClick={() => updatePolicy(device.id, { camera: !device.policy.camera })}>{device.policy.camera ? 'Block Cam' : 'Allow Cam'}</button>
                      <button className="button button-danger" onClick={() => wipeDevice(device.id)}><Trash2 size={14} style={{ verticalAlign:'middle' }} /> Wipe</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="card">
          <h2>Profiles</h2>
          <form onSubmit={createProfile} className="grid grid-2" style={{ gap:'1rem' }}>
            <div><label>Name</label><input className="input" value={profileForm.name} onChange={(e) => setProfileForm((p) => ({ ...p, name: e.target.value }))} required /></div>
            <div><label>Description</label><input className="input" value={profileForm.description} onChange={(e) => setProfileForm((p) => ({ ...p, description: e.target.value }))} /></div>
            <div><label><input type="checkbox" checked={profileForm.cam} onChange={(e) => setProfileForm((p) => ({ ...p, cam: e.target.checked }))} /> Allow Camera</label></div>
            <div><label><input type="checkbox" checked={profileForm.bt} onChange={(e) => setProfileForm((p) => ({ ...p, bt: e.target.checked }))} /> Allow Bluetooth</label></div>
            <div><label><input type="checkbox" checked={profileForm.apk} onChange={(e) => setProfileForm((p) => ({ ...p, apk: e.target.checked }))} /> Allow Unknown APK</label></div>
            <div><label><input type="checkbox" checked={profileForm.vpn} onChange={(e) => setProfileForm((p) => ({ ...p, vpn: e.target.checked }))} /> Allow VPN config</label></div>
            <div style={{ gridColumn:'1 / -1' }}><label>Preload apps (CSV packages)</label><input className="input" value={profileForm.apps} onChange={(e) => setProfileForm((p) => ({ ...p, apps: e.target.value }))} /></div>
            <div style={{ gridColumn:'1/-1', marginTop:'0.5rem' }}><button className="button" type="submit">Create Profile</button></div>
          </form>

          {profiles.length === 0 ? <p>No profiles configured.</p> : (
            <table style={{ width:'100%', borderCollapse:'collapse', marginTop:'1rem' }}>
              <thead style={{ textAlign:'left', borderBottom:'1px solid #334155' }}>
                <tr><th>Name</th><th>Description</th><th>Policy</th><th>Apps</th></tr>
              </thead>
              <tbody>
                {profiles.map((profile) => (
                  <tr key={profile.id} style={{ borderBottom:'1px solid #334155' }}>
                    <td>{profile.name}</td>
                    <td>{profile.description}</td>
                    <td>{`Cam:${profile.policy.camera ? 'Y':'N'} BT:${profile.policy.bluetooth ? 'Y':'N'} APK:${profile.policy.installFromUnknownSources ? 'Y':'N'} VPN:${profile.policy.allowVpnConfig ? 'Y':'N'}`}</td>
                    <td>{profile.apps.join(', ') || 'None'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="card">
          <h2>App Catalog</h2>
          <div className="grid grid-2">
            {appRepo.map((app) => (
              <div key={app.package} className="card">
                <strong>{app.name}</strong><br />
                <small>{app.package}</small><br />
                {active[0] && (
                  <>
                    <button className="button" style={{ marginTop:'0.5rem' }} onClick={() => installApp(active[0].id, app.package)}>Install on {active[0].name}</button>
                    <button className="button button-danger" style={{ marginTop:'0.25rem' }} onClick={() => uninstallApp(active[0].id, app.package)}>Uninstall</button>
                  </>
                )}
              </div>
            ))}
          </div>
        </section>

        {selectedDeviceId && (
          <section className="card">
            <h2>Installed Apps on {devices.find((d) => d.id === selectedDeviceId)?.name || selectedDeviceId}</h2>
            <p>Installed apps list from API for selected device:</p>
            {selectedDeviceApps.length === 0 ? <p>No apps installed.</p> : (
              <ul>
                {selectedDeviceApps.map((app) => <li key={app}>{app}</li>)}
              </ul>
            )}
          </section>
        )}

        <section className="card">
          <h2><Shield size={18} /> Certificate Authorities</h2>
          <form onSubmit={createCertificateAuthority} className="grid grid-2" style={{ gap:'1rem' }}>
            <div><label>Name</label><input className="input" value={caForm.name} onChange={(e) => setCaForm((c) => ({ ...c, name: e.target.value }))} required /></div>
            <div><label>Description</label><input className="input" value={caForm.description} onChange={(e) => setCaForm((c) => ({ ...c, description: e.target.value }))} /></div>
            <div><label>Validity (days)</label><input className="input" type="number" value={caForm.validityDays} onChange={(e) => setCaForm((c) => ({ ...c, validityDays: parseInt(e.target.value) || 3650 }))} /></div>
            <div style={{ gridColumn:'1/-1', marginTop:'0.5rem' }}><button className="button" type="submit">Create Certificate Authority</button></div>
          </form>

          {certificateAuthorities.length === 0 ? <p>No certificate authorities configured.</p> : (
            <table style={{ width:'100%', borderCollapse:'collapse', marginTop:'1rem' }}>
              <thead style={{ textAlign:'left', borderBottom:'1px solid #334155' }}>
                <tr><th>Name</th><th>Description</th><th>Expires</th><th>Created</th></tr>
              </thead>
              <tbody>
                {certificateAuthorities.map((ca) => (
                  <tr key={ca.id} style={{ borderBottom:'1px solid #334155' }}>
                    <td>{ca.name}</td>
                    <td>{ca.description}</td>
                    <td>{new Date(ca.expires_at).toLocaleDateString()}</td>
                    <td>{new Date(ca.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="card">
          <h2><Key size={18} /> Certificates</h2>
          <form onSubmit={generateCertificate} className="grid grid-2" style={{ gap:'1rem' }}>
            <div><label>Device</label>
              <select className="select" value={certForm.deviceId} onChange={(e) => setCertForm((c) => ({ ...c, deviceId: e.target.value }))} required>
                <option value="">Select device</option>
                {devices.map((device) => (
                  <option key={device.id} value={device.id}>{device.name}</option>
                ))}
              </select>
            </div>
            <div><label>Certificate Authority</label>
              <select className="select" value={certForm.caId} onChange={(e) => setCertForm((c) => ({ ...c, caId: e.target.value }))} required>
                <option value="">Select CA</option>
                {certificateAuthorities.map((ca) => (
                  <option key={ca.id} value={ca.id}>{ca.name}</option>
                ))}
              </select>
            </div>
            <div><label>Certificate Name</label><input className="input" value={certForm.certificateName} onChange={(e) => setCertForm((c) => ({ ...c, certificateName: e.target.value }))} required /></div>
            <div><label>Validity (days)</label><input className="input" type="number" value={certForm.validityDays} onChange={(e) => setCertForm((c) => ({ ...c, validityDays: parseInt(e.target.value) || 365 }))} /></div>
            <div style={{ gridColumn:'1/-1', marginTop:'0.5rem' }}><button className="button" type="submit">Generate Certificate</button></div>
          </form>

          <button className="button" onClick={refreshCertificates} style={{ marginTop: '0.5rem', marginBottom: '1rem' }}>Refresh Certificates</button>

          {certificates.length === 0 ? <p>No certificates generated yet.</p> : (
            <table style={{ width:'100%', borderCollapse:'collapse' }}>
              <thead style={{ textAlign:'left', borderBottom:'1px solid #334155' }}>
                <tr><th>Name</th><th>Device</th><th>CA</th><th>Status</th><th>Expires</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {certificates.map((cert) => (
                  <tr key={cert.id} style={{ borderBottom:'1px solid #334155' }}>
                    <td>{cert.name}</td>
                    <td>{cert.device_name || cert.device_id}</td>
                    <td>{cert.ca_name}</td>
                    <td>{cert.status}</td>
                    <td>{new Date(cert.expires_at).toLocaleDateString()}</td>
                    <td>
                      {cert.status === 'active' && (
                        <button className="button button-danger" onClick={() => revokeCertificate(cert.id)}>Revoke</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="card">
          <h2>Audit Log</h2>
          <button className="button" onClick={refreshAudit} style={{ marginBottom: '0.5rem' }}>Refresh Log</button>
          {auditLogs.length === 0 ? <p>No audit entries yet.</p> : (
            <table style={{ width:'100%', borderCollapse:'collapse' }}>
              <thead style={{ textAlign:'left', borderBottom:'1px solid #334155' }}>
                <tr><th>Time</th><th>User</th><th>Action</th><th>Device</th><th>Details</th></tr>
              </thead>
              <tbody>
                {auditLogs.slice(-25).reverse().map((entry) => (
                  <tr key={entry.id} style={{ borderBottom:'1px solid #334155' }}>
                    <td>{entry.timestamp}</td>
                    <td>{entry.user}</td>
                    <td>{entry.action}</td>
                    <td>{entry.deviceId || '-'}</td>
                    <td>{JSON.stringify(entry.details)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="card">
          <h2><Lock size={18} /> Admin & Agents</h2>
          <p>For Android-only device management, create an Android Device Policy Controller (DPC) + play-store agent app. Use the code below as enrollment beacon, and push policy via Android Management API endpoints.</p>
          <pre style={{ background:'#0f172a', padding:'0.75rem', borderRadius:'8px', border:'1px solid #334155', overflowX:'auto' }}>
{`https://androidmanagement.googleapis.com/v1/enterprises/{enterpriseId}/policies
Authorization: Bearer {token}`}
          </pre>
          <p className="small">This demo app uses in-browser local state and simulates full lifecycle: enroll, manage, monitor, wipe, admin role.</p>
        </section>
      </main>
    </div>
  );
}

export default App;

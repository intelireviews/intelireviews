import React, { useState, useEffect, useCallback } from 'react';
import { useMsal } from '@azure/msal-react';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const MEMBERS_API = `${API_BASE_URL}/api/members`;

function UserSettings({ onClose, photo }) {
  const { accounts } = useMsal();
  const [member, setMember] = useState(null);
  const [settings, setSettings] = useState({
    emailNotificationsEnabled: true,
    inAppNotificationsEnabled: true,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notification, setNotification] = useState(null);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 4000);
  };

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const headers = await getAuthHeaders();
      const [memberRes, settingsRes] = await Promise.all([
        fetch(`${MEMBERS_API}/me`, { headers }),
        fetch(`${MEMBERS_API}/me/settings`, { headers }),
      ]);

      if (memberRes.ok) {
        const data = await memberRes.json();
        setMember(data.member);
      }
      if (settingsRes.ok) {
        const data = await settingsRes.json();
        setSettings(data);
      }
    } catch (err) {
      console.error('Failed to load user settings:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleToggle = async (field) => {
    const updated = { ...settings, [field]: !settings[field] };
    setSettings(updated);
    setSaving(true);
    try {
      const res = await fetch(`${MEMBERS_API}/me/settings`, {
        method: 'PUT',
        headers: await getAuthHeaders(),
        body: JSON.stringify(updated),
      });
      if (!res.ok) throw new Error('Save failed');
      showNotification('Settings saved', 'success');
    } catch (err) {
      setSettings(settings);
      showNotification('Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const account = accounts[0];
  const displayName = account?.name || member?.DisplayName || account?.username || '';
  const email = account?.username || member?.Email || '';
  const companyName = member?.CompanyName || '';
  const role = member?.AccountRole || '';
  const initials = displayName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2) || '?';

  return (
    <div className="user-settings-overlay" onClick={onClose}>
      <div className="user-settings-panel" onClick={(e) => e.stopPropagation()}>
        <div className="user-settings-header">
          <h2>Settings</h2>
          <button className="user-settings-close" onClick={onClose} type="button">
            <span className="e-icons e-close"></span>
          </button>
        </div>

        {notification && (
          <div className={`notification-banner ${notification.type}`}>
            {notification.message}
          </div>
        )}

        {loading ? (
          <div className="user-settings-loading">Loading...</div>
        ) : (
          <div className="user-settings-content">
            <section className="user-settings-section">
              <h3>Profile</h3>
              <div className="user-settings-profile">
                <div className="user-settings-avatar-large">
                  {photo ? (
                    <img src={photo} alt={displayName} />
                  ) : (
                    <span>{initials}</span>
                  )}
                </div>
                <div className="user-settings-profile-info">
                  <div className="user-settings-field">
                    <label>Name</label>
                    <span>{displayName}</span>
                  </div>
                  <div className="user-settings-field">
                    <label>Email</label>
                    <span>{email}</span>
                  </div>
                  {companyName && (
                    <div className="user-settings-field">
                      <label>Company</label>
                      <span>{companyName}</span>
                    </div>
                  )}
                  {role && (
                    <div className="user-settings-field">
                      <label>Role</label>
                      <span className="user-settings-role-badge">{role.replace(/_/g, ' ')}</span>
                    </div>
                  )}
                </div>
              </div>
              <p className="user-settings-hint">
                Profile information is managed by your organization through Microsoft Entra ID.
              </p>
            </section>

            <section className="user-settings-section">
              <h3>Notifications</h3>
              <div className="user-settings-toggle-row">
                <div className="user-settings-toggle-info">
                  <span className="user-settings-toggle-label">Email notifications</span>
                  <span className="user-settings-toggle-desc">Receive email alerts for assignments, approvals, and updates</span>
                </div>
                <button
                  className={`user-settings-toggle ${settings.emailNotificationsEnabled ? 'active' : ''}`}
                  onClick={() => handleToggle('emailNotificationsEnabled')}
                  disabled={saving}
                  type="button"
                  role="switch"
                  aria-checked={settings.emailNotificationsEnabled}
                >
                  <span className="user-settings-toggle-thumb" />
                </button>
              </div>
              <div className="user-settings-toggle-row">
                <div className="user-settings-toggle-info">
                  <span className="user-settings-toggle-label">In-app notifications</span>
                  <span className="user-settings-toggle-desc">Show notification badges and alerts within the application</span>
                </div>
                <button
                  className={`user-settings-toggle ${settings.inAppNotificationsEnabled ? 'active' : ''}`}
                  onClick={() => handleToggle('inAppNotificationsEnabled')}
                  disabled={saving}
                  type="button"
                  role="switch"
                  aria-checked={settings.inAppNotificationsEnabled}
                >
                  <span className="user-settings-toggle-thumb" />
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

export default UserSettings;

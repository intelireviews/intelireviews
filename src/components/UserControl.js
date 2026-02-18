import React, { useState, useEffect, useCallback } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Inject, Toolbar, Filter, Resize } from '@syncfusion/ej2-react-grids';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const GUEST_USERS_API = `${API_BASE_URL}/api/guest-users`;
const COMPANIES_API = `${API_BASE_URL}/api/companies`;

function UserControl() {
  const [canManage, setCanManage] = useState(false);
  const [companies, setCompanies] = useState([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [guests, setGuests] = useState([]);
  const [auditLog, setAuditLog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteMessage, setInviteMessage] = useState('');
  const [inviting, setInviting] = useState(false);
  const [activeSection, setActiveSection] = useState('guests');
  const [notification, setNotification] = useState(null);
  const [config, setConfig] = useState(null);
  const [showConfigHelp, setShowConfigHelp] = useState(false);
  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [inviteByProject, setInviteByProject] = useState(false);
  const [inviteProjectId, setInviteProjectId] = useState('');
  const [isAppAdmin, setIsAppAdmin] = useState(false);
  const [projectAdminEmail, setProjectAdminEmail] = useState('');
  const [projectAdminProjectId, setProjectAdminProjectId] = useState('');
  const [addingAdmin, setAddingAdmin] = useState(false);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  const fetchCanManage = useCallback(async () => {
    try {
      const res = await fetch(`${GUEST_USERS_API}/can-manage`, { headers: await getAuthHeaders() });
      const data = await res.json();
      setCanManage(data.canManage === true);
    } catch (_) {
      setCanManage(false);
    }
  }, []);

  const fetchCompanies = useCallback(async () => {
    try {
      const res = await fetch(COMPANIES_API, { headers: await getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        setCompanies(data);
      }
    } catch (_) {}
  }, []);

  const fetchProjects = useCallback(async () => {
    if (!canManage) return;
    try {
      const res = await fetch(`${GUEST_USERS_API}/projects`, { headers: await getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        setProjects(data);
      }
    } catch (_) {
      setProjects([]);
    }
  }, [canManage]);

  const fetchGuests = useCallback(async () => {
    try {
      let url = GUEST_USERS_API;
      if (selectedProjectId) {
        url = `${GUEST_USERS_API}?projectId=${selectedProjectId}`;
      } else if (selectedCompanyId) {
        url = `${GUEST_USERS_API}?companyId=${selectedCompanyId}`;
      }
      const res = await fetch(url, { headers: await getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        setGuests(data);
      } else if (res.status === 403) {
        setGuests([]);
      }
    } catch (_) {
      setGuests([]);
    }
  }, [selectedCompanyId, selectedProjectId]);

  const fetchAuditLog = useCallback(async () => {
    if (!canManage) return;
    try {
      let url = `${GUEST_USERS_API}/audit-log?limit=200`;
      if (selectedCompanyId) url += `&companyId=${selectedCompanyId}`;
      const res = await fetch(url, { headers: await getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        setAuditLog(data);
      }
    } catch (_) {
      setAuditLog([]);
    }
  }, [canManage, selectedCompanyId]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await fetchCanManage();
      await fetchCompanies();
      setLoading(false);
    })();
  }, [fetchCanManage, fetchCompanies]);

  useEffect(() => {
    if (canManage) {
      fetchProjects();
      (async () => {
        try {
          const r = await fetch(`${GUEST_USERS_API}/is-app-admin`, { headers: await getAuthHeaders() });
          const d = await r.json();
          setIsAppAdmin(d.isAppAdmin === true);
        } catch (_) {
          setIsAppAdmin(false);
        }
      })();
    }
  }, [canManage]);

  useEffect(() => {
    if (!canManage) return;
    fetchGuests();
  }, [canManage, fetchGuests]);

  const fetchConfig = useCallback(async () => {
    if (!canManage) return;
    try {
      const res = await fetch(`${GUEST_USERS_API}/config`, { headers: await getAuthHeaders() });
      if (res.ok) setConfig(await res.json());
    } catch (_) {}
  }, [canManage]);

  useEffect(() => {
    if (canManage) fetchConfig();
  }, [canManage, fetchConfig]);

  useEffect(() => {
    if (canManage && activeSection === 'audit') fetchAuditLog();
  }, [canManage, activeSection, fetchAuditLog]);

  const handleInvite = async (e) => {
    e.preventDefault();
    const email = inviteEmail.trim();
    if (!email) {
      showNotification('Email is required', 'error');
      return;
    }
    setInviting(true);
    try {
      const body = inviteByProject
        ? {
            email,
            projectId: parseInt(inviteProjectId || selectedProjectId || (projects[0] && projects[0].id), 10),
            customMessage: inviteMessage || null,
          }
        : {
            email,
            companyId: parseInt(selectedCompanyId || (companies[0] && companies[0].Id), 10),
            customMessage: inviteMessage || null,
          };
      const res = await fetch(`${GUEST_USERS_API}/invite`, {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.detail ? `${data.error || 'Invite failed'}: ${data.detail}` : (data.error || 'Invite failed');
        throw new Error(msg);
      }
      showNotification(`Invitation sent to ${email}`, 'success');
      setInviteEmail('');
      setInviteMessage('');
      fetchGuests();
    } catch (err) {
      showNotification(err.message, 'error');
    } finally {
      setInviting(false);
    }
  };

  const handleAddProjectGroupAdmin = async (e) => {
    e.preventDefault();
    const projectId = parseInt(projectAdminProjectId || (projects[0] && projects[0].id), 10);
    const email = projectAdminEmail.trim();
    if (!email || !projectId) {
      showNotification('Select a project and enter an email', 'error');
      return;
    }
    setAddingAdmin(true);
    try {
      const res = await fetch(`${GUEST_USERS_API}/projects/${projectId}/admins`, {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add group admin');
      showNotification('Group admin added', 'success');
      setProjectAdminEmail('');
      fetchProjects();
    } catch (err) {
      showNotification(err.message, 'error');
    } finally {
      setAddingAdmin(false);
    }
  };

  const handleRemoveProjectGroupAdmin = async (projectId, oid) => {
    try {
      const res = await fetch(`${GUEST_USERS_API}/projects/${projectId}/admins/${encodeURIComponent(oid)}`, {
        method: 'DELETE',
        headers: await getAuthHeaders(),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Failed to remove');
      }
      showNotification('Group admin removed', 'success');
      fetchProjects();
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  const handleResend = async (email, projectId) => {
    try {
      let url = `${GUEST_USERS_API}/${encodeURIComponent(email)}/resend`;
      if (projectId) url += `?projectId=${projectId}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: await getAuthHeaders(),
      });
      const data = await res.json();
      if (res.ok && data.inviteRedeemUrl) {
        showNotification('Invite link: check audit log or original email.', 'success');
      } else if (res.ok) {
        showNotification('Resend recorded.', 'success');
      } else {
        showNotification(data.error || 'Resend failed', 'error');
      }
      fetchGuests();
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  if (loading) {
    return (
      <div className="control-pane">
        <div className="control-section" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 200 }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading...</p>
        </div>
      </div>
    );
  }

  if (!canManage) {
    return (
      <div className="control-pane">
        <div className="control-section" style={{ padding: 24 }}>
          <p style={{ fontSize: '16px', color: '#333' }}>
            You don&apos;t have permission to manage guest users. Only app admins can invite and manage external users.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="control-pane">
      <div className="control-section" style={{ padding: 16 }}>
        {notification && (
          <div
            style={{
              marginBottom: 12,
              padding: 12,
              borderRadius: 4,
              backgroundColor: notification.type === 'success' ? '#e8f5e9' : '#ffebee',
              color: notification.type === 'success' ? '#2e7d32' : '#c62828',
            }}
          >
            {notification.message}
          </div>
        )}

        <div style={{ marginBottom: 16 }}>
          <button
            type="button"
            onClick={() => setShowConfigHelp(!showConfigHelp)}
            style={{ padding: '6px 12px', fontSize: 13, cursor: 'pointer', marginBottom: 8 }}
          >
            {showConfigHelp ? 'Hide' : 'Where do I manage credentials?'}
          </button>
          {showConfigHelp && config && (
            <div style={{ padding: 12, marginBottom: 16, border: '1px solid #e0e0e0', borderRadius: 8, backgroundColor: '#fafafa', fontSize: 13 }}>
              <p style={{ margin: '0 0 8px 0' }}>
                <strong>Graph configured:</strong> {config.graphConfigured ? 'Yes' : 'No — set AZURE_AD_CLIENT_SECRET in server .env and in Azure App Service.'}
              </p>
              <p style={{ margin: '0 0 8px 0' }}>
                <strong>Invite redirect URL:</strong> {config.inviteRedirectUrl}
              </p>
              <p style={{ margin: 0 }}>
                <strong>Where to manage credentials:</strong> {config.credentialsLocation}
              </p>
            </div>
          )}
        </div>

        <div style={{ marginBottom: 16, display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
          <label>
            Filter by company:
            <select
              value={selectedCompanyId}
              onChange={(e) => { setSelectedCompanyId(e.target.value); setSelectedProjectId(''); }}
              style={{ marginLeft: 8, padding: 6, minWidth: 200 }}
            >
              <option value="">All companies</option>
              {companies.map((c) => (
                <option key={c.Id} value={c.Id}>
                  {c.CompanyName}
                </option>
              ))}
            </select>
          </label>
          <label>
            Filter by project:
            <select
              value={selectedProjectId}
              onChange={(e) => { setSelectedProjectId(e.target.value); setSelectedCompanyId(''); }}
              style={{ marginLeft: 8, padding: 6, minWidth: 220 }}
            >
              <option value="">No project filter</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.projectNumber} {p.plant ? `(${p.plant})` : ''}
                </option>
              ))}
            </select>
          </label>
        </div>

        <form onSubmit={handleInvite} style={{ marginBottom: 24, padding: 16, border: '1px solid #e0e0e0', borderRadius: 8, maxWidth: 560 }}>
          <h3 style={{ marginTop: 0 }}>Invite guest user</h3>
          <div style={{ marginBottom: 12 }}>
            <label>
              <input
                type="radio"
                checked={!inviteByProject}
                onChange={() => setInviteByProject(false)}
              />
              {' '}By company
            </label>
            <label style={{ marginLeft: 16 }}>
              <input
                type="radio"
                checked={inviteByProject}
                onChange={() => setInviteByProject(true)}
              />
              {' '}By project (adds guest to project AD group)
            </label>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label>
              Email (required):
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="guest@example.com"
                style={{ display: 'block', marginTop: 4, padding: 8, width: '100%', maxWidth: 320 }}
              />
            </label>
            {!inviteByProject && (
              <label>
                Company (required):
                <select
                  value={selectedCompanyId || (companies[0] && companies[0].Id) || ''}
                  onChange={(e) => setSelectedCompanyId(e.target.value)}
                  style={{ marginTop: 4, padding: 8, minWidth: 200 }}
                >
                  {companies.map((c) => (
                    <option key={c.Id} value={c.Id}>
                      {c.CompanyName}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {inviteByProject && (
              <label>
                Project (required):
                <select
                  value={inviteProjectId || (projects[0] && projects[0].id) || ''}
                  onChange={(e) => setInviteProjectId(e.target.value)}
                  style={{ marginTop: 4, padding: 8, minWidth: 200 }}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.projectNumber} {p.plant ? `(${p.plant})` : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Custom message (optional):
              <textarea
                value={inviteMessage}
                onChange={(e) => setInviteMessage(e.target.value)}
                placeholder="Optional message in the invitation email"
                rows={2}
                style={{ display: 'block', marginTop: 4, padding: 8, width: '100%', maxWidth: 400 }}
              />
            </label>
            <button type="submit" disabled={inviting} style={{ padding: '8px 20px', cursor: inviting ? 'not-allowed' : 'pointer', alignSelf: 'flex-start' }}>
              {inviting ? 'Sending...' : 'Send invitation'}
            </button>
          </div>
        </form>

        <div style={{ marginBottom: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setActiveSection('guests')}
            style={{
              padding: '8px 16px',
              fontWeight: activeSection === 'guests' ? 600 : 400,
              borderBottom: activeSection === 'guests' ? '2px solid #1976d2' : 'none',
            }}
          >
            Guest users
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('audit')}
            style={{
              padding: '8px 16px',
              fontWeight: activeSection === 'audit' ? 600 : 400,
              borderBottom: activeSection === 'audit' ? '2px solid #1976d2' : 'none',
            }}
          >
            Audit log
          </button>
          {isAppAdmin && (
            <button
              type="button"
              onClick={() => setActiveSection('groupAdmins')}
              style={{
                padding: '8px 16px',
                fontWeight: activeSection === 'groupAdmins' ? 600 : 400,
                borderBottom: activeSection === 'groupAdmins' ? '2px solid #1976d2' : 'none',
              }}
            >
              Project group admins
            </button>
          )}
        </div>

        {activeSection === 'guests' && (
          <div style={{ marginTop: 12 }}>
            <GridComponent
              dataSource={guests}
              height={400}
              allowFiltering
              allowSorting
              filterSettings={{ type: 'Excel' }}
              toolbar={['Search']}
            >
              <ColumnsDirective>
                <ColumnDirective field="email" headerText="Email" width={220} />
                <ColumnDirective field="displayName" headerText="Display name" width={160} />
                {selectedProjectId ? (
                  <>
                    <ColumnDirective field="projectNumber" headerText="Project" width={120} />
                    <ColumnDirective field="plant" headerText="Plant" width={100} />
                  </>
                ) : (
                  <ColumnDirective field="companyName" headerText="Company" width={180} />
                )}
                <ColumnDirective field="externalUserState" headerText="Status" width={120} />
                <ColumnDirective field="invitedAt" headerText="Invited at" width={160} type="date" format="yMd" />
                <ColumnDirective
                  headerText="Actions"
                  width={120}
                  template={(props) => (
                    <button
                      type="button"
                      onClick={() => handleResend(props.email, props.projectId)}
                      style={{ padding: '4px 10px', fontSize: 12, cursor: 'pointer' }}
                    >
                      Resend link
                    </button>
                  )}
                />
              </ColumnsDirective>
              <Inject services={[Toolbar, Filter, Resize]} />
            </GridComponent>
          </div>
        )}

        {activeSection === 'audit' && (
          <div style={{ marginTop: 12 }}>
            <GridComponent
              dataSource={auditLog}
              height={400}
              allowFiltering
              allowSorting
              filterSettings={{ type: 'Excel' }}
              toolbar={['Search']}
            >
              <ColumnsDirective>
                <ColumnDirective field="Timestamp" headerText="Time (UTC)" width={160} type="date" format="yMdHm" />
                <ColumnDirective field="ActorEmail" headerText="Actor" width={180} />
                <ColumnDirective field="Action" headerText="Action" width={120} />
                <ColumnDirective field="TargetId" headerText="Target" width={180} />
                <ColumnDirective field="CompanyId" headerText="Company ID" width={100} />
                <ColumnDirective field="Success" headerText="Success" width={80} displayAsCheckBox />
                <ColumnDirective field="Details" headerText="Details" width={200} />
              </ColumnsDirective>
              <Inject services={[Toolbar, Filter, Resize]} />
            </GridComponent>
          </div>
        )}

        {activeSection === 'groupAdmins' && isAppAdmin && (
          <div style={{ marginTop: 12 }}>
            <p style={{ marginBottom: 12, fontSize: 13, color: '#555' }}>
              Assign users as group admins per project. They can then invite guests and add/remove members for that project&apos;s AD group only.
            </p>
            <form onSubmit={handleAddProjectGroupAdmin} style={{ marginBottom: 24, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
              <label>
                Project:
                <select
                  value={projectAdminProjectId || (projects[0] && projects[0].id) || ''}
                  onChange={(e) => setProjectAdminProjectId(e.target.value)}
                  style={{ marginLeft: 6, padding: 6, minWidth: 200 }}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.projectNumber} {p.plant ? `(${p.plant})` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                User email (internal user):
                <input
                  type="text"
                  value={projectAdminEmail}
                  onChange={(e) => setProjectAdminEmail(e.target.value)}
                  placeholder="user@yourdomain.com"
                  style={{ marginLeft: 6, padding: 6, minWidth: 220 }}
                />
              </label>
              <button type="submit" disabled={addingAdmin} style={{ padding: '6px 14px', cursor: addingAdmin ? 'not-allowed' : 'pointer' }}>
                {addingAdmin ? 'Adding...' : 'Add group admin'}
              </button>
            </form>
            <div style={{ border: '1px solid #e0e0e0', borderRadius: 8, overflow: 'hidden' }}>
              {projects.map((p) => (
                <div key={p.id} style={{ padding: 12, borderBottom: '1px solid #eee' }}>
                  <strong>{p.projectNumber}</strong> {p.plant ? `(${p.plant})` : ''}
                  {p.azureAdGroupId && <span style={{ marginLeft: 8, fontSize: 12, color: '#666' }}>— AD group created</span>}
                  <ul style={{ margin: '8px 0 0 0', paddingLeft: 20 }}>
                    {(p.groupAdmins || []).map((a) => (
                      <li key={a.oid} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <code style={{ fontSize: 12 }}>{a.oid}</code>
                        <button
                          type="button"
                          onClick={() => handleRemoveProjectGroupAdmin(p.id, a.oid)}
                          style={{ padding: '2px 8px', fontSize: 11, cursor: 'pointer' }}
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                    {(!p.groupAdmins || p.groupAdmins.length === 0) && <li style={{ color: '#888' }}>No group admins</li>}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default UserControl;

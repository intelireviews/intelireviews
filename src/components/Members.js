import React, { useRef, useState, useEffect, useCallback } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection } from '@syncfusion/ej2-react-grids';
import PermissionMatrixEditor from './PermissionMatrixEditor';
import ProjectMemberAssignment from './ProjectMemberAssignment';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const MEMBERS_API = `${API_BASE_URL}/api/members`;
const ROLES_API = `${API_BASE_URL}/api/role-templates`;
const COMPANIES_API = `${API_BASE_URL}/api/companies`;
const PROJECTS_API = `${API_BASE_URL}/api/projects`;

function Members({ projectId }) {
  const gridRef = useRef(null);
  const [activeTab, setActiveTab] = useState('members');
  const [notification, setNotification] = useState(null);

  // Members tab state
  const [membersData, setMembersData] = useState([]);
  const [companiesData, setCompaniesData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isEditing, setIsEditing] = useState(false);

  // Project Team tab state
  const [projectsList, setProjectsList] = useState([]);
  const [teamProjectId, setTeamProjectId] = useState(projectId || null);
  const [showProjectDropdown, setShowProjectDropdown] = useState(false);
  const [expandedLetter, setExpandedLetter] = useState(null);
  const projectSelectorRef = useRef(null);

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteCompanyId, setInviteCompanyId] = useState('');
  const [inviteMemberType, setInviteMemberType] = useState('guest');
  const [inviteRole, setInviteRole] = useState('member');
  const [inviting, setInviting] = useState(false);

  // Role Templates tab state
  const [roleTemplates, setRoleTemplates] = useState([]);
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [roleForm, setRoleForm] = useState({ name: '', description: '', isDefault: false });
  const [showPermsFor, setShowPermsFor] = useState(null);

  // Audit tab state
  const [auditData, setAuditData] = useState([]);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  // ── Data fetching ──

  const fetchMembers = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch(MEMBERS_API, { headers: await getAuthHeaders() });
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      const data = await response.json();
      setMembersData(data);
      setAuditData(data.filter((m) => m.InvitedAt || m.LastLoginAt).map((m) => ({
        Email: m.Email,
        DisplayName: m.DisplayName,
        Action: m.InvitedAt && !m.LastLoginAt ? 'Invited' : 'Active',
        InvitedBy: m.InvitedBy || '-',
        InvitedAt: m.InvitedAt,
        LastLoginAt: m.LastLoginAt,
        Status: m.Status,
      })));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchCompanies = useCallback(async () => {
    try {
      const response = await fetch(COMPANIES_API, { headers: await getAuthHeaders() });
      if (response.ok) setCompaniesData(await response.json());
    } catch (_) {}
  }, []);

  const fetchRoleTemplates = useCallback(async () => {
    try {
      const res = await fetch(ROLES_API, { headers: await getAuthHeaders() });
      if (res.ok) setRoleTemplates(await res.json());
    } catch (_) {}
  }, []);

  const fetchProjects = useCallback(async () => {
    try {
      const res = await fetch(PROJECTS_API, { headers: await getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        setProjectsList(Array.isArray(data) ? data : []);
        if (!teamProjectId && data.length > 0) setTeamProjectId(data[0].Id);
      }
    } catch (_) {}
  }, [teamProjectId]);

  useEffect(() => {
    if (projectId) setTeamProjectId(projectId);
  }, [projectId]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (projectSelectorRef.current && !projectSelectorRef.current.contains(e.target)) {
        setShowProjectDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    Promise.all([fetchMembers(), fetchCompanies(), fetchRoleTemplates(), fetchProjects()])
      .finally(() => setLoading(false));
  }, [fetchMembers, fetchCompanies, fetchRoleTemplates, fetchProjects]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (!isEditing && !error) {
        fetchMembers();
        fetchRoleTemplates();
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchMembers, fetchRoleTemplates, isEditing, error]);

  // ── Invite form ──

  const handleInvite = async (e) => {
    e.preventDefault();
    if (!inviteEmail.trim()) { showNotification('Email is required'); return; }
    setInviting(true);
    try {
      const res = await fetch(MEMBERS_API, {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({
          email: inviteEmail.trim(),
          companyId: inviteCompanyId || null,
          memberType: inviteMemberType,
          accountRole: inviteRole,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to invite');
      }
      const status = data._inviteStatus || {};
      let statusMsg = status.message || `Member ${inviteEmail} invited`;
      if (status.inviteRedeemUrl && !status.inviteSent) {
        statusMsg += '\nAccept link (share manually): ' + status.inviteRedeemUrl;
      }
      showNotification(statusMsg, 'success');
      if (status.inviteRedeemUrl) {
        try { await navigator.clipboard.writeText(status.inviteRedeemUrl); } catch (_) {}
      }
      setInviteEmail('');
      fetchMembers();
    } catch (err) {
      showNotification(err.message);
    } finally {
      setInviting(false);
    }
  };

  // ── Members grid CRUD ──

  const handleActionBegin = (args) => {
    if (args.requestType === 'beginEdit' || args.requestType === 'add') setIsEditing(true);
  };

  const handleActionComplete = async (args) => {
    if (args.requestType === 'save' || args.requestType === 'cancel' || args.requestType === 'delete') {
      setIsEditing(false);
    }
    if (args.requestType === 'save') {
      try {
        if (args.action === 'add') {
          const response = await fetch(MEMBERS_API, {
            method: 'POST',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              email: args.data.Email,
              displayName: args.data.DisplayName,
              firstName: args.data.FirstName,
              lastName: args.data.LastName,
              companyId: args.data.CompanyId || null,
              accountRole: args.data.AccountRole || 'member',
              memberType: args.data.MemberType || 'internal',
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to create member');
          }
        } else if (args.action === 'edit') {
          const response = await fetch(`${MEMBERS_API}/${args.data.Id}`, {
            method: 'PUT',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              displayName: args.data.DisplayName,
              firstName: args.data.FirstName,
              lastName: args.data.LastName,
              companyId: args.data.CompanyId || null,
              accountRole: args.data.AccountRole,
              memberType: args.data.MemberType,
              status: args.data.Status,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to update member');
          }
        }
        await fetchMembers();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchMembers();
      }
    } else if (args.requestType === 'delete') {
      args.cancel = true;
      const records = Array.isArray(args.data) ? args.data : [args.data];
      const names = records.map(r => r.Email || r.DisplayName).join(', ');
      if (!window.confirm(`Deactivate ${names}? The member will be set to inactive.`)) return;
      try {
        for (const record of records) {
          const response = await fetch(`${MEMBERS_API}/${record.Id}`, {
            method: 'DELETE',
            headers: await getAuthHeaders(),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to deactivate member');
          }
        }
        showNotification('Member deactivated', 'success');
        await fetchMembers();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchMembers();
      }
    }
  };

  // ── Role Templates CRUD ──

  const openRoleModal = (role = null) => {
    setEditingRole(role);
    setRoleForm(role ? { name: role.Name, description: role.Description || '', isDefault: role.IsDefault } : { name: '', description: '', isDefault: false });
    setShowPermsFor(null);
    setShowRoleModal(true);
  };

  const handleSaveRole = async (e) => {
    e.preventDefault();
    if (!roleForm.name.trim()) { showNotification('Role name is required'); return; }
    try {
      const url = editingRole ? `${ROLES_API}/${editingRole.Id}` : ROLES_API;
      const method = editingRole ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: await getAuthHeaders(),
        body: JSON.stringify(roleForm),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to save');
      }
      showNotification(`Role template ${editingRole ? 'updated' : 'created'}`, 'success');
      setShowRoleModal(false);
      fetchRoleTemplates();
    } catch (err) {
      showNotification(err.message);
    }
  };

  const handleDeleteRole = async (id) => {
    if (!window.confirm('Delete this role template?')) return;
    try {
      const res = await fetch(`${ROLES_API}/${id}`, { method: 'DELETE', headers: await getAuthHeaders() });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to delete');
      }
      showNotification('Role template deleted', 'success');
      fetchRoleTemplates();
    } catch (err) {
      showNotification(err.message);
    }
  };

  // ── Cell templates ──

  const statusTemplate = (props) => {
    const s = props.Status;
    const styles = {
      active:             { bg: '#e8f5e9', color: '#2e7d32', dot: '#4caf50', label: 'Active' },
      invited:            { bg: '#e3f2fd', color: '#1565c0', dot: '#42a5f5', label: 'Invited' },
      pending_invitation: { bg: '#fff3e0', color: '#e65100', dot: '#ff9800', label: 'Pending' },
      inactive:           { bg: '#ffebee', color: '#c62828', dot: '#ef5350', label: 'Inactive' },
    };
    const st = styles[s] || styles.inactive;
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '2px 8px', borderRadius: '4px', backgroundColor: st.bg, color: st.color, fontSize: '12px', fontWeight: 500 }}>
        <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: st.dot }} />
        {st.label}
      </span>
    );
  };

  const roleTemplate = (props) => {
    const role = props.AccountRole;
    const isAdmin = role === 'account_admin';
    return (
      <span style={{
        display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '2px 8px',
        borderRadius: '4px', backgroundColor: isAdmin ? '#e3f2fd' : '#f5f5f5',
        color: isAdmin ? '#1565c0' : '#666', fontSize: '12px', fontWeight: 500,
      }}>
        {role === 'account_admin' ? 'Account Admin' : role === 'project_admin' ? 'Project Admin' : 'Member'}
      </span>
    );
  };

  const memberTypeTemplate = (props) => {
    const isGuest = props.MemberType === 'guest';
    return (
      <span style={{
        display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '2px 8px',
        borderRadius: '4px', backgroundColor: isGuest ? '#fce4ec' : '#e8eaf6',
        color: isGuest ? '#ad1457' : '#283593', fontSize: '12px', fontWeight: 500,
      }}>
        {isGuest ? 'Guest' : 'Internal'}
      </span>
    );
  };

  // ── Tab styling ──

  const tabStyle = (tab) => ({
    fontWeight: activeTab === tab ? 600 : 400,
    borderBottom: activeTab === tab ? '2px solid #1976d2' : 'none',
    background: 'none', border: 'none', padding: '8px 16px', cursor: 'pointer',
    fontSize: '14px', color: activeTab === tab ? '#1976d2' : '#666',
  });

  // ── Dropdown edit helpers (plain HTML select to avoid ej2-dropdowns version mismatch) ──

  const accountRoleOptions = [
    { value: 'member', text: 'Member' },
    { value: 'project_admin', text: 'Project Admin' },
    { value: 'account_admin', text: 'Account Admin' },
  ];

  const statusOptions = [
    { value: 'active', text: 'Active' },
    { value: 'invited', text: 'Invited' },
    { value: 'inactive', text: 'Inactive' },
    { value: 'pending_invitation', text: 'Pending Invitation' },
  ];

  const memberTypeOptions = [
    { value: 'internal', text: 'Internal' },
    { value: 'guest', text: 'Guest' },
  ];

  function makeSelectEdit(options) {
    let selectEl = null;
    return {
      create: () => {
        selectEl = document.createElement('select');
        selectEl.style.cssText = 'width:100%;padding:6px 8px;border:1px solid #e0e0e0;border-radius:4px;font-size:13px;background:#fff;';
        options.forEach((opt) => {
          const o = document.createElement('option');
          o.value = opt.value;
          o.textContent = opt.text;
          selectEl.appendChild(o);
        });
        return selectEl;
      },
      read: () => selectEl.value,
      destroy: () => { selectEl = null; },
      write: (args) => { selectEl.value = args.rowData[args.column.field] || options[0].value; },
    };
  }

  function makeSelectEditInt(options) {
    let selectEl = null;
    return {
      create: () => {
        selectEl = document.createElement('select');
        selectEl.style.cssText = 'width:100%;padding:6px 8px;border:1px solid #e0e0e0;border-radius:4px;font-size:13px;background:#fff;';
        const empty = document.createElement('option');
        empty.value = '';
        empty.textContent = '-- Select --';
        selectEl.appendChild(empty);
        options.forEach((opt) => {
          const o = document.createElement('option');
          o.value = String(opt.value);
          o.textContent = opt.text;
          selectEl.appendChild(o);
        });
        return selectEl;
      },
      read: () => { const v = selectEl.value; return v ? parseInt(v, 10) : null; },
      destroy: () => { selectEl = null; },
      write: (args) => { selectEl.value = args.rowData[args.column.field] != null ? String(args.rowData[args.column.field]) : ''; },
    };
  }

  const accountRoleEdit = makeSelectEdit(accountRoleOptions);
  const memberTypeEdit = makeSelectEdit(memberTypeOptions);
  const statusEdit = makeSelectEdit(statusOptions);
  const companyEdit = makeSelectEditInt(companiesData.map((c) => ({ value: c.Id, text: c.CompanyName })));

  // ── Loading / error states ──

  if (loading && membersData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading members...</p>
        </div>
      </div>
    );
  }

  if (error && membersData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '400px', gap: '16px' }}>
          <p style={{ fontSize: '16px', color: '#d32f2f' }}>Failed to load members: {error}</p>
          <button onClick={fetchMembers} style={{ padding: '8px 24px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #1976d2', backgroundColor: '#1976d2', color: '#fff' }}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className='control-pane'>
      <div className='control-section'>
        {notification && (
          <div className={`notification-banner ${notification.type}`}>
            <span>{notification.message}</span>
            <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
          </div>
        )}

        <div style={{ display: 'flex', gap: '0', borderBottom: '1px solid #e9ecef', marginBottom: '16px' }}>
          <button onClick={() => setActiveTab('members')} style={tabStyle('members')}>Members</button>
          <button onClick={() => setActiveTab('projectteam')} style={tabStyle('projectteam')}>Project Team</button>
          <button onClick={() => setActiveTab('roles')} style={tabStyle('roles')}>Role Templates</button>
          <button onClick={() => setActiveTab('audit')} style={tabStyle('audit')}>Audit Log</button>
        </div>

        {/* ── Members Tab ── */}
        {activeTab === 'members' && (
          <>
            <div style={{ background: '#f8f9fa', border: '1px solid #e9ecef', borderRadius: '6px', padding: '16px', marginBottom: '16px' }}>
              <h4 style={{ margin: '0 0 12px', fontSize: '14px', fontWeight: 600 }}>Invite Member</h4>
              <form onSubmit={handleInvite} style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', color: '#666', marginBottom: '4px' }}>Email *</label>
                  <input
                    type="email" required value={inviteEmail}
                    onChange={(e) => {
                      const val = e.target.value;
                      setInviteEmail(val);
                      const domain = (val.split('@')[1] || '').toLowerCase();
                      const tenantDomains = ['intelireviews.com', 'intelisolutionsllc.onmicrosoft.com'];
                      setInviteMemberType(tenantDomains.includes(domain) ? 'internal' : 'guest');
                    }}
                    placeholder="user@example.com"
                    style={{ padding: '6px 10px', border: '1px solid #e0e0e0', borderRadius: '4px', fontSize: '13px', width: '240px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', color: '#666', marginBottom: '4px' }}>Company</label>
                  <select
                    value={inviteCompanyId}
                    onChange={(e) => setInviteCompanyId(e.target.value)}
                    style={{ padding: '6px 10px', border: '1px solid #e0e0e0', borderRadius: '4px', fontSize: '13px' }}
                  >
                    <option value="">-- Select --</option>
                    {companiesData.map((c) => <option key={c.Id} value={c.Id}>{c.CompanyName}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', color: '#666', marginBottom: '4px' }}>Type</label>
                  <select
                    value={inviteMemberType}
                    onChange={(e) => setInviteMemberType(e.target.value)}
                    style={{ padding: '6px 10px', border: '1px solid #e0e0e0', borderRadius: '4px', fontSize: '13px' }}
                  >
                    <option value="internal">Internal</option>
                    <option value="guest">Guest</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', color: '#666', marginBottom: '4px' }}>Role</label>
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value)}
                    style={{ padding: '6px 10px', border: '1px solid #e0e0e0', borderRadius: '4px', fontSize: '13px' }}
                  >
                    <option value="member">Member</option>
                    <option value="project_admin">Project Admin</option>
                    <option value="account_admin">Account Admin</option>
                  </select>
                </div>
                <button
                  type="submit" disabled={inviting}
                  className="e-btn e-primary e-small"
                  style={{ cursor: inviting ? 'not-allowed' : 'pointer' }}
                >
                  <span className="e-btn-icon e-icons e-people" style={{ marginRight: 4 }} />
                  {inviting ? 'Inviting...' : 'Invite'}
                </button>
              </form>
            </div>
            <GridComponent
              ref={gridRef}
              dataSource={membersData}
              height='100%'
              allowSorting={true}
              editSettings={{ allowEditing: true, allowAdding: true, allowDeleting: true }}
              allowFiltering={true}
              filterSettings={{ type: 'Excel' }}
              toolbar={['Add', 'Edit', 'Delete', 'Update', 'Cancel']}
              actionBegin={handleActionBegin}
              actionComplete={handleActionComplete}
              allowResizing={true}
              allowSelection={true}
              selectionSettings={{ type: 'Single' }}
            >
              <ColumnsDirective>
                <ColumnDirective field='Id' headerText='ID' width='70' textAlign='Right' isPrimaryKey={true} visible={false} />
                <ColumnDirective field='Email' headerText='Email' width='220' validationRules={{ required: true }} />
                <ColumnDirective field='DisplayName' headerText='Display Name' width='180' />
                <ColumnDirective field='FirstName' headerText='First Name' width='120' />
                <ColumnDirective field='LastName' headerText='Last Name' width='120' />
                <ColumnDirective
                  field='CompanyId' headerText='Company' width='180'
                  template={(props) => {
                    const co = companiesData.find((c) => c.Id === props.CompanyId);
                    return co ? co.CompanyName : (props.CompanyId || '-');
                  }}
                  edit={companyEdit}
                />
                <ColumnDirective field='AccountRole' headerText='Role' width='140' template={roleTemplate} edit={accountRoleEdit} />
                <ColumnDirective field='MemberType' headerText='Type' width='110' template={memberTypeTemplate} edit={memberTypeEdit} />
                <ColumnDirective field='Status' headerText='Status' width='120' textAlign='Center' template={statusTemplate} edit={statusEdit} />
                <ColumnDirective field='LastLoginAt' headerText='Last Login' width='170' type='dateTime' format='MM/dd/yyyy hh:mm a' allowEditing={false} />
                <ColumnDirective field='ModifiedAt' headerText='Modified' width='170' type='dateTime' format='MM/dd/yyyy hh:mm a' allowEditing={false} />
              </ColumnsDirective>
              <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection]} />
            </GridComponent>
          </>
        )}

        {/* ── Project Team Tab ── */}
        {activeTab === 'projectteam' && (
          <div>
            <div style={{ marginBottom: '12px', padding: '8px 0' }}>
              <div className="project-selector" ref={projectSelectorRef} style={{ display: 'inline-block', minWidth: '320px', maxWidth: '450px' }}>
                <button
                  className="project-selector-btn"
                  onClick={() => {
                    if (!showProjectDropdown) {
                      const sel = projectsList.find((p) => p.Id === teamProjectId);
                      if (sel) setExpandedLetter((sel.Plant || '?')[0].toUpperCase());
                    }
                    setShowProjectDropdown(!showProjectDropdown);
                  }}
                  type="button"
                >
                  <span className="e-icons e-folder-open nav-sf-icon"></span>
                  <span className="project-text">
                    {(() => {
                      const sel = projectsList.find((p) => p.Id === teamProjectId);
                      return sel ? (
                        <>
                          <span className="project-text-name">{sel.Plant}</span>
                          <span className="project-text-number">{sel.ProjectNumber}</span>
                        </>
                      ) : 'Select Project';
                    })()}
                  </span>
                  <span className="e-icons e-chevron-down dropdown-sf-icon"></span>
                </button>
                {showProjectDropdown && (
                  <div className="project-dropdown" style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 1000 }}>
                    {(() => {
                      const sorted = [...projectsList].sort((a, b) => (a.Plant || '').localeCompare(b.Plant || ''));
                      const grouped = {};
                      sorted.forEach((project) => {
                        const letter = (project.Plant || '?')[0].toUpperCase();
                        if (!grouped[letter]) grouped[letter] = [];
                        grouped[letter].push(project);
                      });
                      return Object.keys(grouped).sort().map((letter) => (
                        <div key={`group-${letter}`}>
                          <div
                            className={`project-group-letter ${expandedLetter === letter ? 'expanded' : ''}`}
                            onClick={() => setExpandedLetter(expandedLetter === letter ? null : letter)}
                          >
                            <span className="e-icons e-chevron-right project-group-arrow"></span>
                            <span>{letter}</span>
                            <span className="project-group-count">{grouped[letter].length}</span>
                          </div>
                          {expandedLetter === letter && grouped[letter].map((project) => (
                            <button
                              key={project.Id}
                              className={`project-option ${teamProjectId === project.Id ? 'selected' : ''}`}
                              onClick={() => { setTeamProjectId(project.Id); setShowProjectDropdown(false); }}
                              type="button"
                            >
                              <span className="project-option-name">{project.Plant}</span>
                              <span className="project-option-number">{project.ProjectNumber}</span>
                            </button>
                          ))}
                        </div>
                      ));
                    })()}
                  </div>
                )}
              </div>
            </div>
            <ProjectMemberAssignment projectId={teamProjectId} />
          </div>
        )}

        {/* ── Role Templates Tab ── */}
        {activeTab === 'roles' && (
          <>
            <GridComponent
              dataSource={roleTemplates}
              height={280}
              toolbar={[{ text: 'New Role Template', tooltipText: 'Create a new role template', id: 'addRole', prefixIcon: 'e-add' }]}
              toolbarClick={(args) => { if (args.item.id === 'addRole') openRoleModal(); }}
              allowResizing={true}
              allowSelection={true}
              rowSelected={(args) => setShowPermsFor(args.data.Id)}
            >
              <ColumnsDirective>
                <ColumnDirective field='Id' headerText='ID' width='50' isPrimaryKey={true} visible={false} />
                <ColumnDirective field='Name' headerText='Name' width='180' />
                <ColumnDirective field='Description' headerText='Description' width='320' />
                <ColumnDirective field='IsSystem' headerText='System' width='80' textAlign='Center' displayAsCheckBox={true} />
                <ColumnDirective field='IsDefault' headerText='Default' width='80' textAlign='Center' displayAsCheckBox={true} />
                <ColumnDirective field='AssignedCount' headerText='Assigned' width='90' textAlign='Center' />
                <ColumnDirective headerText='Actions' width='200' allowEditing={false} template={(props) => (
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <button
                      onClick={(e) => { e.stopPropagation(); setShowPermsFor(showPermsFor === props.Id ? null : props.Id); }}
                      className="e-btn e-flat e-primary e-small"
                      title="View/Edit Permissions"
                    >
                      <span className="e-btn-icon e-icons e-lock" /><span style={{ marginLeft: 4 }}>Permissions</span>
                    </button>
                    {!props.IsSystem && (
                      <>
                        <button
                          onClick={(e) => { e.stopPropagation(); openRoleModal(props); }}
                          className="e-btn e-flat e-small"
                          title="Edit Role Template"
                        >
                          <span className="e-btn-icon e-icons e-edit" />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleDeleteRole(props.Id); }}
                          className="e-btn e-flat e-small"
                          title="Delete Role Template"
                          style={{ color: '#dc3545' }}
                        >
                          <span className="e-btn-icon e-icons e-delete" />
                        </button>
                      </>
                    )}
                  </div>
                )} />
              </ColumnsDirective>
              <Inject services={[Toolbar, Resize, Selection]} />
            </GridComponent>
            {showPermsFor && (
              <div style={{ marginTop: '20px', border: '1px solid #e9ecef', borderRadius: '6px', padding: '16px' }}>
                <h4 style={{ margin: '0 0 12px', fontSize: '14px', fontWeight: 600 }}>
                  <span className="e-icons e-lock" style={{ marginRight: '6px', fontSize: '14px' }} />
                  Permissions: {roleTemplates.find((r) => r.Id === showPermsFor)?.Name}
                </h4>
                <PermissionMatrixEditor roleTemplateId={showPermsFor} onSaved={fetchRoleTemplates} />
              </div>
            )}
          </>
        )}

        {/* ── Audit Log Tab ── */}
        {activeTab === 'audit' && (
          <GridComponent
            dataSource={auditData}
            height={400}
            toolbar={['Search']}
            allowFiltering={true}
            filterSettings={{ type: 'Excel' }}
            allowResizing={true}
          >
            <ColumnsDirective>
              <ColumnDirective field='Email' headerText='Email' width='220' />
              <ColumnDirective field='DisplayName' headerText='Name' width='180' />
              <ColumnDirective field='Action' headerText='Action' width='100' />
              <ColumnDirective field='InvitedBy' headerText='Invited By' width='180' />
              <ColumnDirective field='InvitedAt' headerText='Invited At' width='170' type='dateTime' format='MM/dd/yyyy hh:mm a' />
              <ColumnDirective field='LastLoginAt' headerText='Last Login' width='170' type='dateTime' format='MM/dd/yyyy hh:mm a' />
              <ColumnDirective field='Status' headerText='Status' width='110' />
            </ColumnsDirective>
            <Inject services={[Toolbar, Filter, Resize]} />
          </GridComponent>
        )}

        {/* ── Role Template Modal ── */}
        {showRoleModal && (
          <div className="subscription-modal-overlay" onClick={() => setShowRoleModal(false)}>
            <div className="subscription-modal" onClick={(e) => e.stopPropagation()}>
              <h3>{editingRole ? 'Edit Role Template' : 'New Role Template'}</h3>
              <form onSubmit={handleSaveRole}>
                <div style={{ marginBottom: '12px' }}>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '4px' }}>Name *</label>
                  <input
                    type="text" required value={roleForm.name}
                    onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #e0e0e0', borderRadius: '4px', fontSize: '14px', boxSizing: 'border-box' }}
                  />
                </div>
                <div style={{ marginBottom: '12px' }}>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '4px' }}>Description</label>
                  <textarea
                    value={roleForm.description}
                    onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
                    rows={3}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #e0e0e0', borderRadius: '4px', fontSize: '14px', boxSizing: 'border-box', resize: 'vertical' }}
                  />
                </div>
                <div style={{ marginBottom: '16px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 500 }}>
                    <input
                      type="checkbox" checked={roleForm.isDefault}
                      onChange={(e) => setRoleForm({ ...roleForm, isDefault: e.target.checked })}
                      style={{ marginRight: '6px' }}
                    />
                    Default template for new project members
                  </label>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
                  <button type="button" className="e-btn e-flat" onClick={() => setShowRoleModal(false)}>Cancel</button>
                  <button type="submit" className="e-btn e-primary">
                    <span className="e-btn-icon e-icons e-save" style={{ marginRight: 4 }} />
                    {editingRole ? 'Update' : 'Create'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default Members;

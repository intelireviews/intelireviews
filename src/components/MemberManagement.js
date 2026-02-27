import React, { useState, useEffect, useCallback } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Inject, Toolbar, Filter, Resize, Selection } from '@syncfusion/ej2-react-grids';
import PermissionMatrixEditor from './PermissionMatrixEditor';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const MEMBERS_API = `${API_BASE_URL}/api/members`;
const ROLES_API = `${API_BASE_URL}/api/role-templates`;
const COMPANIES_API = `${API_BASE_URL}/api/companies`;

function MemberManagement() {
  const [activeSection, setActiveSection] = useState('members');
  const [notification, setNotification] = useState(null);
  const [members, setMembers] = useState([]);
  const [roleTemplates, setRoleTemplates] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);

  // Invite form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteCompanyId, setInviteCompanyId] = useState('');
  const [inviteMemberType, setInviteMemberType] = useState('guest');
  const [inviting, setInviting] = useState(false);

  // Role template modal
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [roleForm, setRoleForm] = useState({ name: '', description: '', isDefault: false });
  const [showPermsFor, setShowPermsFor] = useState(null);

  // Audit: using members as read-only for now (last login, invite info)
  const [auditData, setAuditData] = useState([]);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  const fetchMembers = useCallback(async () => {
    try {
      const res = await fetch(MEMBERS_API, { headers: await getAuthHeaders() });
      if (res.ok) setMembers(await res.json());
    } catch (_) {}
  }, []);

  const fetchRoleTemplates = useCallback(async () => {
    try {
      const res = await fetch(ROLES_API, { headers: await getAuthHeaders() });
      if (res.ok) setRoleTemplates(await res.json());
    } catch (_) {}
  }, []);

  const fetchCompanies = useCallback(async () => {
    try {
      const res = await fetch(COMPANIES_API, { headers: await getAuthHeaders() });
      if (res.ok) setCompanies(await res.json());
    } catch (_) {}
  }, []);

  const fetchAuditData = useCallback(async () => {
    try {
      const res = await fetch(MEMBERS_API, { headers: await getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        setAuditData(data.filter((m) => m.InvitedAt || m.LastLoginAt).map((m) => ({
          Email: m.Email,
          DisplayName: m.DisplayName,
          Action: m.InvitedAt && !m.LastLoginAt ? 'Invited' : 'Active',
          InvitedBy: m.InvitedBy || '-',
          InvitedAt: m.InvitedAt,
          LastLoginAt: m.LastLoginAt,
          Status: m.Status,
        })));
      }
    } catch (_) {}
  }, []);

  useEffect(() => {
    Promise.all([fetchMembers(), fetchRoleTemplates(), fetchCompanies(), fetchAuditData()])
      .finally(() => setLoading(false));
  }, [fetchMembers, fetchRoleTemplates, fetchCompanies, fetchAuditData]);

  useEffect(() => {
    const interval = setInterval(() => {
      fetchMembers();
      fetchRoleTemplates();
      fetchAuditData();
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchMembers, fetchRoleTemplates, fetchAuditData]);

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
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to invite');
      }
      showNotification(`Member ${inviteEmail} added successfully`, 'success');
      setInviteEmail('');
      fetchMembers();
      fetchAuditData();
    } catch (err) {
      showNotification(err.message);
    } finally {
      setInviting(false);
    }
  };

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

  const tabStyle = (tab) => ({
    fontWeight: activeSection === tab ? 600 : 400,
    borderBottom: activeSection === tab ? '2px solid #1976d2' : 'none',
    background: 'none', border: 'none', padding: '8px 16px', cursor: 'pointer',
    fontSize: '14px', color: activeSection === tab ? '#1976d2' : '#666',
  });

  const statusTemplate = (props) => {
    const s = props.Status;
    const isActive = s === 'active';
    const isPending = s === 'pending_invitation';
    const bg = isActive ? '#e8f5e9' : isPending ? '#fff3e0' : '#ffebee';
    const color = isActive ? '#2e7d32' : isPending ? '#e65100' : '#c62828';
    const dot = isActive ? '#4caf50' : isPending ? '#ff9800' : '#ef5350';
    const label = isActive ? 'Active' : isPending ? 'Pending' : 'Inactive';
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '2px 8px', borderRadius: '4px', backgroundColor: bg, color, fontSize: '12px', fontWeight: 500 }}>
        <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: dot }} />
        {label}
      </span>
    );
  };

  if (loading) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading member management...</p>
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
          <button onClick={() => setActiveSection('members')} style={tabStyle('members')}>Members</button>
          <button onClick={() => setActiveSection('roles')} style={tabStyle('roles')}>Role Templates</button>
          <button onClick={() => setActiveSection('audit')} style={tabStyle('audit')}>Audit Log</button>
        </div>

        {activeSection === 'members' && (
          <>
            <div style={{ background: '#f8f9fa', border: '1px solid #e9ecef', borderRadius: '6px', padding: '16px', marginBottom: '16px' }}>
              <h4 style={{ margin: '0 0 12px', fontSize: '14px', fontWeight: 600 }}>Invite Member</h4>
              <form onSubmit={handleInvite} style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', color: '#666', marginBottom: '4px' }}>Email *</label>
                  <input
                    type="email" required value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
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
                    {companies.map((c) => <option key={c.Id} value={c.Id}>{c.CompanyName}</option>)}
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
              dataSource={members}
              height={400}
              allowFiltering={true}
              filterSettings={{ type: 'Excel' }}
              toolbar={['Search']}
              allowResizing={true}
            >
              <ColumnsDirective>
                <ColumnDirective field='Email' headerText='Email' width='220' />
                <ColumnDirective field='DisplayName' headerText='Name' width='180' />
                <ColumnDirective field='CompanyName' headerText='Company' width='180' />
                <ColumnDirective field='AccountRole' headerText='Role' width='130' />
                <ColumnDirective field='MemberType' headerText='Type' width='100' />
                <ColumnDirective field='Status' headerText='Status' width='110' template={statusTemplate} />
                <ColumnDirective field='LastLoginAt' headerText='Last Login' width='170' type='dateTime' format='MM/dd/yyyy hh:mm a' />
              </ColumnsDirective>
              <Inject services={[Toolbar, Filter, Resize]} />
            </GridComponent>
          </>
        )}

        {activeSection === 'roles' && (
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

        {activeSection === 'audit' && (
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

export default MemberManagement;

import React, { useRef, useState, useEffect, useCallback } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection } from '@syncfusion/ej2-react-grids';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const MEMBERS_API = `${API_BASE_URL}/api/members`;
const ROLES_API = `${API_BASE_URL}/api/role-templates`;

function ProjectMemberAssignment({ projectId }) {
  const gridRef = useRef(null);
  const [assignments, setAssignments] = useState([]);
  const [allMembers, setAllMembers] = useState([]);
  const [roleTemplates, setRoleTemplates] = useState([]);
  const [, setLoading] = useState(true);
  const [notification, setNotification] = useState(null);
  const [isEditing, setIsEditing] = useState(false);

  // Bulk invite
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkEmails, setBulkEmails] = useState('');
  const [bulkRoleId, setBulkRoleId] = useState('');
  const [bulkInviting, setBulkInviting] = useState(false);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  const fetchAssignments = useCallback(async () => {
    if (!projectId) return;
    try {
      setLoading(true);
      const res = await fetch(`${MEMBERS_API}/by-project/${projectId}`, { headers: await getAuthHeaders() });
      if (!res.ok) throw new Error('Failed to load project members');
      setAssignments(await res.json());
    } catch (err) {
      showNotification(err.message);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  const fetchMembers = useCallback(async () => {
    if (!projectId) return;
    try {
      const res = await fetch(`${MEMBERS_API}/for-project/${projectId}`, { headers: await getAuthHeaders() });
      if (res.ok) setAllMembers(await res.json());
    } catch (_) {}
  }, [projectId]);

  const fetchRoles = useCallback(async () => {
    try {
      const res = await fetch(ROLES_API, { headers: await getAuthHeaders() });
      if (res.ok) setRoleTemplates(await res.json());
    } catch (_) {}
  }, []);

  useEffect(() => {
    Promise.all([fetchMembers(), fetchRoles()]).then(() => fetchAssignments());
  }, [fetchMembers, fetchRoles, fetchAssignments]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (!isEditing) fetchAssignments();
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchAssignments, isEditing]);

  const filterSettings = { type: 'Excel' };
  const toolbar = [
    'Add', 'Edit', 'Delete', 'Update', 'Cancel',
    { text: 'Bulk Invite', tooltipText: 'Bulk invite members to this project', id: 'bulkInvite', prefixIcon: 'e-people' },
  ];
  const editSettings = { allowEditing: true, allowAdding: true, allowDeleting: true };

  const handleActionBegin = (args) => {
    if (args.requestType === 'beginEdit' || args.requestType === 'add') setIsEditing(true);
  };

  const handleActionComplete = async (args) => {
    if (args.requestType === 'save' || args.requestType === 'cancel' || args.requestType === 'delete') {
      setIsEditing(false);
    }
    if (args.requestType === 'save') {
      try {
        const memberId = args.data.MemberId;
        const roleId = args.data.RoleTemplateId;
        if (!memberId || !roleId) throw new Error('Member and role are required');

        if (args.action === 'add') {
          const res = await fetch(`${MEMBERS_API}/${memberId}/projects`, {
            method: 'POST',
            headers: await getAuthHeaders(),
            body: JSON.stringify({ projectId: parseInt(projectId, 10), roleTemplateId: roleId }),
          });
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to assign');
          }
        } else if (args.action === 'edit') {
          const res = await fetch(`${MEMBERS_API}/${memberId}/projects/${projectId}`, {
            method: 'PUT',
            headers: await getAuthHeaders(),
            body: JSON.stringify({ roleTemplateId: roleId }),
          });
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to update');
          }
        }
        await fetchAssignments();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchAssignments();
      }
    } else if (args.requestType === 'delete') {
      try {
        for (const record of args.data) {
          const res = await fetch(`${MEMBERS_API}/${record.MemberId}/projects/${projectId}`, {
            method: 'DELETE',
            headers: await getAuthHeaders(),
          });
          if (!res.ok) throw new Error('Failed to remove');
        }
        await fetchAssignments();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchAssignments();
      }
    }
  };

  const handleToolbarClick = (args) => {
    if (args.item.id === 'bulkInvite') {
      setBulkEmails('');
      setBulkRoleId(roleTemplates.find((r) => r.IsDefault)?.Id || (roleTemplates[0] && roleTemplates[0].Id) || '');
      setShowBulkModal(true);
    }
  };

  const handleBulkInvite = async (e) => {
    e.preventDefault();
    const emails = bulkEmails.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
    if (emails.length === 0) { showNotification('Enter at least one email'); return; }
    if (!bulkRoleId) { showNotification('Select a role'); return; }
    setBulkInviting(true);
    try {
      const res = await fetch(`${MEMBERS_API}/bulk-invite`, {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({
          emails,
          projectId: parseInt(projectId, 10),
          roleTemplateId: parseInt(bulkRoleId, 10),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Bulk invite failed');
      }
      const result = await res.json();
      const success = result.results.filter((r) => r.success).length;
      const failed = result.results.filter((r) => !r.success).length;
      showNotification(`${success} invited, ${failed} failed`, failed > 0 ? 'error' : 'success');
      setShowBulkModal(false);
      fetchAssignments();
    } catch (err) {
      showNotification(err.message);
    } finally {
      setBulkInviting(false);
    }
  };

  if (!projectId) {
    return (
      <div style={{ textAlign: 'center', padding: '60px 0', color: '#666' }}>
        Select a project from the sidebar to manage member assignments.
      </div>
    );
  }

  const memberDropdown = allMembers.map((m) => ({ Id: m.Id, Label: `${m.DisplayName} (${m.Email})` }));
  const roleDropdown = roleTemplates.map((r) => ({ Id: r.Id, Label: r.Name }));

  const dropdownsReady = memberDropdown.length > 0 && roleDropdown.length > 0;

  function makeIntSelectEdit(options) {
    let selectEl = null;
    return {
      create: () => {
        selectEl = document.createElement('select');
        selectEl.style.cssText = 'width:100%;padding:6px 8px;border:1px solid #e0e0e0;border-radius:4px;font-size:13px;background:#fff;';
        options.forEach((opt) => {
          const o = document.createElement('option');
          o.value = String(opt.Id);
          o.textContent = opt.Label;
          selectEl.appendChild(o);
        });
        return selectEl;
      },
      read: () => { const v = selectEl.value; return v ? parseInt(v, 10) : null; },
      destroy: () => { selectEl = null; },
      write: (args) => { selectEl.value = args.rowData[args.column.field] != null ? String(args.rowData[args.column.field]) : ''; },
    };
  }

  const memberEdit = makeIntSelectEdit(memberDropdown);
  const roleEdit = makeIntSelectEdit(roleDropdown);

  return (
    <div>
      {notification && (
        <div className={`notification-banner ${notification.type}`}>
          <span>{notification.message}</span>
          <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
        </div>
      )}
      {!dropdownsReady ? (
        <div style={{ textAlign: 'center', padding: '40px 0', color: '#666' }}>Loading project team data...</div>
      ) : (
        <>
          <GridComponent
            ref={gridRef}
            dataSource={assignments}
            height='100%'
            allowSorting={true}
            editSettings={editSettings}
            allowFiltering={true}
            filterSettings={filterSettings}
            toolbar={toolbar}
            toolbarClick={handleToolbarClick}
            actionBegin={handleActionBegin}
            actionComplete={handleActionComplete}
            allowResizing={true}
            allowSelection={true}
            selectionSettings={{ type: 'Single' }}
          >
            <ColumnsDirective>
              <ColumnDirective field='Id' headerText='ID' width='70' isPrimaryKey={true} visible={false} />
              <ColumnDirective
                field='MemberId' headerText='Member' width='250'
                template={(props) => {
                  const m = memberDropdown.find((d) => d.Id === props.MemberId);
                  return m ? m.Label : (props.MemberName || props.MemberId);
                }}
                edit={memberEdit}
              />
              <ColumnDirective
                field='RoleTemplateId' headerText='Role' width='180'
                template={(props) => {
                  const r = roleDropdown.find((d) => d.Id === props.RoleTemplateId);
                  return r ? r.Label : (props.RoleName || props.RoleTemplateId);
                }}
                edit={roleEdit}
              />
              <ColumnDirective field='AddedBy' headerText='Added By' width='160' allowEditing={false} />
              <ColumnDirective field='AddedAt' headerText='Added' width='170' type='dateTime' format='MM/dd/yyyy hh:mm a' allowEditing={false} />
            </ColumnsDirective>
            <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection]} />
          </GridComponent>

          {showBulkModal && (
            <div className="subscription-modal-overlay" onClick={() => setShowBulkModal(false)}>
              <div className="subscription-modal" onClick={(e) => e.stopPropagation()}>
                <h3>Bulk Invite Members</h3>
                <form onSubmit={handleBulkInvite}>
                  <div style={{ marginBottom: '12px' }}>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '4px' }}>
                      Email addresses (one per line or comma-separated) *
                    </label>
                    <textarea
                      value={bulkEmails}
                      onChange={(e) => setBulkEmails(e.target.value)}
                      rows={5}
                      required
                      placeholder="user1@example.com&#10;user2@example.com"
                      style={{ width: '100%', padding: '8px 12px', border: '1px solid #e0e0e0', borderRadius: '4px', fontSize: '14px', boxSizing: 'border-box', resize: 'vertical' }}
                    />
                  </div>
                  <div style={{ marginBottom: '16px' }}>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '4px' }}>Role Template *</label>
                    <select
                      value={bulkRoleId}
                      onChange={(e) => setBulkRoleId(e.target.value)}
                      required
                      style={{ width: '100%', padding: '8px 12px', border: '1px solid #e0e0e0', borderRadius: '4px', fontSize: '14px', boxSizing: 'border-box' }}
                    >
                      <option value="">-- Select Role --</option>
                      {roleTemplates.map((r) => <option key={r.Id} value={r.Id}>{r.Name}</option>)}
                    </select>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
                    <button type="button" className="e-btn e-flat" onClick={() => setShowBulkModal(false)}>Cancel</button>
                    <button type="submit" className="e-btn e-primary" disabled={bulkInviting}>
                      <span className="e-btn-icon e-icons e-people" style={{ marginRight: 4 }} />
                      {bulkInviting ? 'Inviting...' : 'Invite All'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default ProjectMemberAssignment;

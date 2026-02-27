import React, { useRef, useState, useEffect, useCallback } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection } from '@syncfusion/ej2-react-grids';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const API_URL = `${API_BASE_URL}/api/members`;
const COMPANIES_API = `${API_BASE_URL}/api/companies`;

function MemberDirectory() {
  const gridRef = useRef(null);
  const [membersData, setMembersData] = useState([]);
  const [companiesData, setCompaniesData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notification, setNotification] = useState(null);
  const [isEditing, setIsEditing] = useState(false);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  const fetchMembers = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch(API_URL, { headers: await getAuthHeaders() });
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      const data = await response.json();
      setMembersData(data);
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

  useEffect(() => {
    fetchMembers();
    fetchCompanies();
  }, [fetchMembers, fetchCompanies]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (!isEditing && !error) fetchMembers();
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchMembers, isEditing, error]);

  const filterSettings = { type: 'Excel' };
  const toolbar = ['Add', 'Edit', 'Delete', 'Update', 'Cancel'];
  const editSettings = { allowEditing: true, allowAdding: true, allowDeleting: true };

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
          const response = await fetch(API_URL, {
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
          const response = await fetch(`${API_URL}/${args.data.Id}`, {
            method: 'PUT',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              displayName: args.data.DisplayName,
              firstName: args.data.FirstName,
              lastName: args.data.LastName,
              companyId: args.data.CompanyId || null,
              accountRole: args.data.AccountRole,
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
      try {
        for (const record of args.data) {
          const response = await fetch(`${API_URL}/${record.Id}`, {
            method: 'DELETE',
            headers: await getAuthHeaders(),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to deactivate member');
          }
        }
        await fetchMembers();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchMembers();
      }
    }
  };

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

  const accountRoleParams = { params: { dataSource: [
    { value: 'member', text: 'Member' },
    { value: 'project_admin', text: 'Project Admin' },
    { value: 'account_admin', text: 'Account Admin' },
  ], fields: { value: 'value', text: 'text' } } };

  const statusParams = { params: { dataSource: [
    { value: 'active', text: 'Active' },
    { value: 'inactive', text: 'Inactive' },
    { value: 'pending_invitation', text: 'Pending' },
  ], fields: { value: 'value', text: 'text' } } };

  const memberTypeParams = { params: { dataSource: [
    { value: 'internal', text: 'Internal' },
    { value: 'guest', text: 'Guest' },
  ], fields: { value: 'value', text: 'text' } } };

  return (
    <div className='control-pane'>
      <div className='control-section'>
        {notification && (
          <div className={`notification-banner ${notification.type}`}>
            <span>{notification.message}</span>
            <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
          </div>
        )}
        <GridComponent
          ref={gridRef}
          dataSource={membersData}
          height='100%'
          allowSorting={true}
          editSettings={editSettings}
          allowFiltering={true}
          filterSettings={filterSettings}
          toolbar={toolbar}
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
              foreignKeyValue='CompanyName' foreignKeyField='Id' dataSource={companiesData}
              editType='dropdownedit'
            />
            <ColumnDirective field='AccountRole' headerText='Role' width='130' template={roleTemplate} editType='dropdownedit' edit={accountRoleParams} />
            <ColumnDirective field='MemberType' headerText='Type' width='100' template={memberTypeTemplate} editType='dropdownedit' edit={memberTypeParams} />
            <ColumnDirective field='Status' headerText='Status' width='110' textAlign='Center' template={statusTemplate} editType='dropdownedit' edit={statusParams} />
            <ColumnDirective field='LastLoginAt' headerText='Last Login' width='170' type='dateTime' format='MM/dd/yyyy hh:mm a' allowEditing={false} />
            <ColumnDirective field='ModifiedAt' headerText='Modified' width='170' type='dateTime' format='MM/dd/yyyy hh:mm a' allowEditing={false} />
          </ColumnsDirective>
          <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection]} />
        </GridComponent>
      </div>
    </div>
  );
}

export default MemberDirectory;

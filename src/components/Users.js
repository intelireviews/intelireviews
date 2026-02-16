import React, { useRef, useState, useEffect, useCallback } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection, ForeignKey } from '@syncfusion/ej2-react-grids';
import API_BASE_URL from '../config/api';
import { getCurrentUser, getAuthHeaders } from '../utils/auth';

const API_URL = `${API_BASE_URL}/api/users`;
const COMPANIES_API_URL = `${API_BASE_URL}/api/companies`;

// getCurrentUser imported from utils/auth

function Users() {
  const gridRef = useRef(null);
  const [usersData, setUsersData] = useState([]);
  const [companiesData, setCompaniesData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notification, setNotification] = useState(null);
  const [isEditing, setIsEditing] = useState(false);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  const apiHeaders = {
    'Content-Type': 'application/json',
    'x-username': getCurrentUser(),
  };

  const fetchCompanies = useCallback(async () => {
    try {
      const response = await fetch(COMPANIES_API_URL, {
        headers: { 'x-username': getCurrentUser() },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const data = await response.json();
      setCompaniesData(data);
    } catch (err) {
      // Error handled silently
    }
  }, []);

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch(API_URL, {
        headers: { 'x-username': getCurrentUser() },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const data = await response.json();
      setUsersData(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCompanies();
    fetchUsers();
  }, [fetchCompanies, fetchUsers]);

  // Auto-refresh every 30 seconds (pauses during editing)
  useEffect(() => {
    const interval = setInterval(() => {
      if (!isEditing) {
        fetchUsers();
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchUsers, isEditing]);

  const filterSettings = { type: 'Excel' };
  const toolbar = [
    'Add', 
    'Edit', 
    { text: 'Copy', tooltipText: 'Copy Selected User', id: 'copyUser', prefixIcon: 'e-copy' },
    'Delete', 
    'Update', 
    'Cancel'
  ];
  const editSettings = { allowEditing: true, allowAdding: true, allowDeleting: true };

  // Active status template
  const activeTemplate = (props) => {
    const isActive = props.IsActive;
    return (
      <span style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '2px 8px',
        borderRadius: '4px',
        backgroundColor: isActive ? '#e8f5e9' : '#ffebee',
        color: isActive ? '#2e7d32' : '#c62828',
        fontSize: '12px',
        fontWeight: 500
      }}>
        <span style={{
          width: '8px',
          height: '8px',
          borderRadius: '50%',
          backgroundColor: isActive ? '#4caf50' : '#ef5350'
        }} />
        {isActive ? 'Active' : 'Inactive'}
      </span>
    );
  };

  // Admin status template
  const adminTemplate = (props) => {
    const isAdmin = props.IsAdmin;
    return (
      <span style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '2px 8px',
        borderRadius: '4px',
        backgroundColor: isAdmin ? '#e3f2fd' : '#f5f5f5',
        color: isAdmin ? '#1565c0' : '#757575',
        fontSize: '12px',
        fontWeight: 500
      }}>
        {isAdmin ? 'Admin' : 'User'}
      </span>
    );
  };

  // Full name template
  const fullNameTemplate = (props) => {
    const firstName = props.FirstName || '';
    const lastName = props.LastName || '';
    return <span>{`${firstName} ${lastName}`.trim() || '-'}</span>;
  };

  // Boolean edit params
  const booleanParams = {
    params: {
      checked: true
    }
  };

  // Company dropdown params
  const companyEditParams = {
    params: {
      dataSource: companiesData,
      fields: { text: 'CompanyName', value: 'Id' },
      query: null,
      allowFiltering: true
    }
  };

  const handleActionBegin = (args) => {
    if (args.requestType === 'beginEdit' || args.requestType === 'add') {
      setIsEditing(true);
    }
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
            headers: apiHeaders,
            body: JSON.stringify({
              Username: args.data.Username,
              Email: args.data.Email,
              FirstName: args.data.FirstName,
              LastName: args.data.LastName,
              CompanyId: args.data.CompanyId,
              IsActive: args.data.IsActive,
              IsAdmin: args.data.IsAdmin,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to create user');
          }
        } else if (args.action === 'edit') {
          const response = await fetch(`${API_URL}/${args.data.Id}`, {
            method: 'PUT',
            headers: apiHeaders,
            body: JSON.stringify({
              Username: args.data.Username,
              Email: args.data.Email,
              FirstName: args.data.FirstName,
              LastName: args.data.LastName,
              CompanyId: args.data.CompanyId,
              IsActive: args.data.IsActive,
              IsAdmin: args.data.IsAdmin,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to update user');
          }
        }
        await fetchUsers();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchUsers();
      }
    } else if (args.requestType === 'delete') {
      try {
        const deletedRecords = args.data;
        for (const record of deletedRecords) {
          const response = await fetch(`${API_URL}/${record.Id}`, {
            method: 'DELETE',
            headers: { 'x-username': getCurrentUser() },
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to delete user');
          }
        }
        await fetchUsers();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchUsers();
      }
    }
  };

  const handleToolbarClick = async (args) => {
    if (args.item.id === 'copyUser') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length > 0) {
        const selected = selectedRecords[0];
        try {
          const response = await fetch(API_URL, {
            method: 'POST',
            headers: apiHeaders,
            body: JSON.stringify({
              Username: `${selected.Username}_copy`,
              Email: selected.Email ? `copy_${selected.Email}` : null,
              FirstName: selected.FirstName,
              LastName: selected.LastName,
              CompanyId: selected.CompanyId,
              IsActive: selected.IsActive,
              IsAdmin: selected.IsAdmin,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to copy user');
          }
          await fetchUsers();
        } catch (err) {
          showNotification(err.message, 'error');
        }
      } else {
        showNotification('Please select a user to copy.', 'error');
      }
    }
  };

  if (loading && usersData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading users from database...</p>
        </div>
      </div>
    );
  }

  if (error && usersData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '400px', gap: '16px' }}>
          <p style={{ fontSize: '16px', color: '#d32f2f' }}>Failed to connect to database: {error}</p>
          <button onClick={fetchUsers} style={{ padding: '8px 24px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #1976d2', backgroundColor: '#1976d2', color: '#fff' }}>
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
        <GridComponent 
          ref={gridRef}
          dataSource={usersData} 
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
            <ColumnDirective 
              field='Id' 
              headerText='ID' 
              width='70' 
              textAlign='Right' 
              isPrimaryKey={true}
              visible={false}
            />
            <ColumnDirective 
              field='Username' 
              headerText='Username' 
              width='140' 
              validationRules={{ required: true }}
            />
            <ColumnDirective 
              field='FirstName' 
              headerText='First Name' 
              width='120' 
            />
            <ColumnDirective 
              field='LastName' 
              headerText='Last Name' 
              width='120' 
            />
            <ColumnDirective 
              field='Email' 
              headerText='Email' 
              width='200' 
            />
            <ColumnDirective 
              field='CompanyId' 
              headerText='Company' 
              width='160' 
              foreignKeyValue='CompanyName'
              foreignKeyField='Id'
              dataSource={companiesData}
              editType='dropdownedit'
              edit={companyEditParams}
            />
            <ColumnDirective 
              field='IsActive' 
              headerText='Status' 
              width='100' 
              textAlign='Center'
              template={activeTemplate}
              editType='booleanedit'
              edit={booleanParams}
              displayAsCheckBox={false}
            />
            <ColumnDirective 
              field='IsAdmin' 
              headerText='Role' 
              width='90' 
              textAlign='Center'
              template={adminTemplate}
              editType='booleanedit'
              edit={booleanParams}
              displayAsCheckBox={false}
            />
            <ColumnDirective 
              field='ModifiedBy' 
              headerText='Modified By' 
              width='120' 
              allowEditing={false}
            />
            <ColumnDirective 
              field='ModifiedDate' 
              headerText='Modified Date' 
              width='160' 
              type='dateTime'
              format='MM/dd/yyyy hh:mm a'
              allowEditing={false}
            />
          </ColumnsDirective>
          <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection, ForeignKey]}/>
        </GridComponent>
      </div>
    </div>
  );
}

export default Users;

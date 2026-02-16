import React, { useRef, useState, useEffect, useCallback } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection } from '@syncfusion/ej2-react-grids';
import API_BASE_URL from '../config/api';
import { getCurrentUser, getAuthHeaders } from '../utils/auth';

const API_URL = `${API_BASE_URL}/api/companies`;

// getCurrentUser imported from utils/auth

function Companies() {
  const gridRef = useRef(null);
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
      setLoading(true);
      setError(null);
      const response = await fetch(API_URL, {
        headers: { 'x-username': getCurrentUser() },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const data = await response.json();
      setCompaniesData(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCompanies();
  }, [fetchCompanies]);

  // Auto-refresh every 30 seconds (pauses during editing)
  useEffect(() => {
    const interval = setInterval(() => {
      if (!isEditing) {
        fetchCompanies();
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchCompanies, isEditing]);

  const filterSettings = { type: 'Excel' };
  const toolbar = [
    'Add', 
    'Edit', 
    { text: 'Copy', tooltipText: 'Copy Selected Company', id: 'copyCompany', prefixIcon: 'e-copy' },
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

  // Boolean edit params for IsActive
  const booleanParams = {
    params: {
      checked: true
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
              CompanyName: args.data.CompanyName,
              CompanyCode: args.data.CompanyCode,
              Address: args.data.Address,
              City: args.data.City,
              State: args.data.State,
              ZipCode: args.data.ZipCode,
              Country: args.data.Country,
              Phone: args.data.Phone,
              Email: args.data.Email,
              Website: args.data.Website,
              IsActive: args.data.IsActive,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to create company');
          }
        } else if (args.action === 'edit') {
          const response = await fetch(`${API_URL}/${args.data.Id}`, {
            method: 'PUT',
            headers: apiHeaders,
            body: JSON.stringify({
              CompanyName: args.data.CompanyName,
              CompanyCode: args.data.CompanyCode,
              Address: args.data.Address,
              City: args.data.City,
              State: args.data.State,
              ZipCode: args.data.ZipCode,
              Country: args.data.Country,
              Phone: args.data.Phone,
              Email: args.data.Email,
              Website: args.data.Website,
              IsActive: args.data.IsActive,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to update company');
          }
        }
        await fetchCompanies();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchCompanies();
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
            throw new Error(err.error || 'Failed to delete company');
          }
        }
        await fetchCompanies();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchCompanies();
      }
    }
  };

  const handleToolbarClick = async (args) => {
    if (args.item.id === 'copyCompany') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length > 0) {
        const selected = selectedRecords[0];
        try {
          const response = await fetch(API_URL, {
            method: 'POST',
            headers: apiHeaders,
            body: JSON.stringify({
              CompanyName: `${selected.CompanyName} (Copy)`,
              CompanyCode: selected.CompanyCode ? `${selected.CompanyCode}_COPY` : null,
              Address: selected.Address,
              City: selected.City,
              State: selected.State,
              ZipCode: selected.ZipCode,
              Country: selected.Country,
              Phone: selected.Phone,
              Email: selected.Email,
              Website: selected.Website,
              IsActive: selected.IsActive,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to copy company');
          }
          await fetchCompanies();
        } catch (err) {
          showNotification(err.message, 'error');
        }
      } else {
        showNotification('Please select a company to copy.', 'error');
      }
    }
  };

  if (loading && companiesData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading companies from database...</p>
        </div>
      </div>
    );
  }

  if (error && companiesData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '400px', gap: '16px' }}>
          <p style={{ fontSize: '16px', color: '#d32f2f' }}>Failed to connect to database: {error}</p>
          <button onClick={fetchCompanies} style={{ padding: '8px 24px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #1976d2', backgroundColor: '#1976d2', color: '#fff' }}>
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
          dataSource={companiesData} 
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
              field='CompanyName' 
              headerText='Company Name' 
              width='200' 
              validationRules={{ required: true }}
            />
            <ColumnDirective 
              field='CompanyCode' 
              headerText='Code' 
              width='100' 
            />
            <ColumnDirective 
              field='City' 
              headerText='City' 
              width='120' 
            />
            <ColumnDirective 
              field='State' 
              headerText='State' 
              width='80' 
            />
            <ColumnDirective 
              field='Country' 
              headerText='Country' 
              width='100' 
            />
            <ColumnDirective 
              field='Phone' 
              headerText='Phone' 
              width='130' 
            />
            <ColumnDirective 
              field='Email' 
              headerText='Email' 
              width='200' 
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
          <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection]}/>
        </GridComponent>
      </div>
    </div>
  );
}

export default Companies;

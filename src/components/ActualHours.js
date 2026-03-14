import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection, VirtualScroll } from '@syncfusion/ej2-react-grids';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import ActualHoursUserFilterModal from './ActualHoursUserFilterModal';
import { useTimeControlFilter } from '../context/TimeControlFilterContext';

import './ActualHours.css';

const ACTUAL_HOURS_API = `${API_BASE_URL}/api/actual-hours`;

function ActualHours({ projectId }) {
  const gridRef = useRef(null);
  const { excludedUserEmails, setExcludedUserEmails } = useTimeControlFilter();
  const [actualHoursData, setActualHoursData] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [notification, setNotification] = useState(null);
  const [showUserFilterModal, setShowUserFilterModal] = useState(false);

  const filteredData = useMemo(() => {
    if (excludedUserEmails == null || excludedUserEmails.length === 0) return actualHoursData;
    const set = new Set(excludedUserEmails.map(e => String(e).toLowerCase()));
    return actualHoursData.filter(row => !set.has(String(row.UserEmail || '').toLowerCase()));
  }, [actualHoursData, excludedUserEmails]);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  const fetchActualHours = useCallback(async () => {
    if (!projectId) {
      setActualHoursData([]);
      setIsLoading(false);
      return;
    }
    try {
      setIsLoading(true);
      const url = `${ACTUAL_HOURS_API}?projectId=${projectId}`;
      const response = await fetch(url, { headers: await getAuthHeaders() });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      setActualHoursData(data);
    } catch (err) {
      showNotification('Failed to load time entries: ' + err.message);
      setActualHoursData([]);
    } finally {
      setIsLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    fetchActualHours();
  }, [fetchActualHours]);

  const handleActionBegin = (args) => {
    if (args.requestType === 'add' && projectId) {
      args.data = {
        ProjectId: projectId,
        WBSNumber: '',
        UserEmail: '',
        HoursDate: new Date().toISOString().slice(0, 10),
        HoursSpent: 0,
        ...args.data,
      };
    }
  };

  const handleToolbarClick = async (args) => {
    if (args.item?.id === 'Refresh') {
      await fetchActualHours();
      showNotification('Data refreshed.', 'success');
    }
    if (args.item?.id === 'FilterUsers') {
      setShowUserFilterModal(true);
    }
  };

  const formatDate = (val) => {
    if (!val) return null;
    if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val)) return val.slice(0, 10);
    const d = val instanceof Date ? val : new Date(val);
    return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  };

  const handleActionComplete = async (args) => {
    if (args.requestType === 'save' && (args.action === 'add' || args.action === 'edit')) {
      const row = args.rowData || args.data;
      if (!row) return;
      try {
        const headers = await getAuthHeaders();
        const hoursDate = formatDate(row.HoursDate);
        if (args.action === 'add') {
          const res = await fetch(ACTUAL_HOURS_API, {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              projectId: row.ProjectId || projectId,
              wbsNumber: row.WBSNumber,
              userEmail: row.UserEmail,
              hoursDate,
              hoursSpent: parseFloat(row.HoursSpent) || 0,
            }),
          });
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to add');
          }
          showNotification('Time entry added.', 'success');
        } else if (args.action === 'edit' && row.Id) {
          const res = await fetch(`${ACTUAL_HOURS_API}/${row.Id}`, {
            method: 'PATCH',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              wbsNumber: row.WBSNumber,
              userEmail: row.UserEmail,
              hoursDate,
              hoursSpent: parseFloat(row.HoursSpent) || 0,
            }),
          });
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Failed to update');
          }
          showNotification('Time entry updated.', 'success');
        }
        await fetchActualHours();
        gridRef.current?.refresh();
      } catch (err) {
        showNotification(err.message);
        await fetchActualHours();
      }
    }
    if (args.requestType === 'delete' && args.data) {
      const rows = Array.isArray(args.data) ? args.data : [args.data];
      for (const row of rows) {
        if (row.Id) {
          try {
            const headers = await getAuthHeaders();
            const res = await fetch(`${ACTUAL_HOURS_API}/${row.Id}`, {
              method: 'DELETE',
              headers,
            });
            if (!res.ok) throw new Error('Failed to delete');
          } catch (err) {
            showNotification(err.message);
            await fetchActualHours();
            return;
          }
        }
      }
      showNotification('Time entry deleted.', 'success');
      await fetchActualHours();
    }
  };

  const filterSettings = { type: 'Excel' };
  const toolbar = [
    'Add', 'Edit', 'Delete', 'Update', 'Cancel',
    { text: 'Refresh', tooltipText: 'Refresh data', id: 'Refresh', prefixIcon: 'e-refresh' },
    { text: 'Exclude Users', tooltipText: 'Exclude users from hours and capacity calculations', id: 'FilterUsers', prefixIcon: 'e-people' },
  ];
  const editSettings = { allowEditing: true, allowAdding: true, allowDeleting: true, mode: 'Normal' };

  if (!projectId) {
    return (
      <div className="control-pane">
        <div className="actual-hours-page">
          <div className="actual-hours-main control-section">
            <div className="notification-banner" style={{ padding: '12px 16px', background: '#f5f7fa', borderRadius: '4px', margin: '8px 0', color: '#555' }}>
              Select a project to view time control.
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="control-pane">
      <div className="actual-hours-page">
        <div className="actual-hours-main control-section">
          {notification && (
            <div
              className={`notification-banner ${notification.type === 'error' ? 'error' : 'success'}`}
              style={{
                padding: '8px 12px',
                marginBottom: '8px',
                borderRadius: '4px',
                background: notification.type === 'error' ? '#ffebee' : '#e8f5e9',
                color: notification.type === 'error' ? '#c62828' : '#2e7d32',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span>{notification.message}</span>
              <button
                type="button"
                className="close-btn"
                onClick={() => setNotification(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '18px', padding: '0 4px' }}
              >
                &times;
              </button>
            </div>
          )}
          {isLoading && (
            <div
              className="e-spinner-pane"
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(255,255,255,0.7)',
                zIndex: 1000,
              }}
            >
              <div className="e-spinner" style={{ width: '40px', height: '40px', border: '3px solid #e0e0e0', borderTopColor: '#1976d2', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
            </div>
          )}
          <GridComponent
            ref={gridRef}
            dataSource={filteredData}
            height="100%"
            enableVirtualization={true}
            enableVirtualMaskRow={true}
            pageSettings={{ pageSize: 50 }}
            rowHeight={36}
            allowSorting={true}
            allowFiltering={true}
            allowResizing={true}
            allowSelection={true}
            filterSettings={filterSettings}
            toolbar={toolbar}
            toolbarClick={handleToolbarClick}
            editSettings={editSettings}
            actionBegin={handleActionBegin}
            actionComplete={handleActionComplete}
          >
            <ColumnsDirective>
              <ColumnDirective field="Id" headerText="ID" width="60" visible={false} isPrimaryKey={true} />
              <ColumnDirective field="ProjectId" headerText="Project" width="80" visible={false} />
              <ColumnDirective field="WBSNumber" headerText="WBS Number" width="120" validationRules={{ required: true }} />
              <ColumnDirective field="UserEmail" headerText="User Email" width="200" validationRules={{ required: true }} />
              <ColumnDirective field="HoursDate" headerText="Date" width="120" type="date" format="yMd" validationRules={{ required: true }} />
              <ColumnDirective field="HoursSpent" headerText="Hours Spent" width="120" textAlign="Right" editType="numericedit" format="N2" validationRules={{ required: true, min: 0 }} />
            </ColumnsDirective>
            <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection, VirtualScroll]} />
          </GridComponent>

          <ActualHoursUserFilterModal
            isOpen={showUserFilterModal}
            onClose={() => setShowUserFilterModal(false)}
            actualHoursData={actualHoursData}
            excludedUserEmails={excludedUserEmails}
            onApply={async (emails) => {
              try {
                await setExcludedUserEmails(emails);
                if (emails == null || emails.length === 0) {
                  showNotification('No users excluded.', 'success');
                } else {
                  showNotification(`${emails.length} user${emails.length !== 1 ? 's' : ''} excluded from calculations.`, 'success');
                }
              } catch (err) {
                showNotification(err.message || 'Failed to save filter.');
              }
            }}
          />
        </div>
      </div>
    </div>
  );
}

export default ActualHours;

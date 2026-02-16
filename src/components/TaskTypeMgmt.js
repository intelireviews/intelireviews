import React, { useRef, useState, useEffect, useCallback } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection } from '@syncfusion/ej2-react-grids';
import { DropDownList } from '@syncfusion/ej2-dropdowns';
import API_BASE_URL from '../config/api';
import { getCurrentUser, getAuthHeaders } from '../utils/auth';

const API_URL = `${API_BASE_URL}/api/task-types`;
const STATUSES_API_URL = `${API_BASE_URL}/api/statuses`;
const PROJECTS_API_URL = `${API_BASE_URL}/api/projects`;

function TaskTypeMgmt({ projectId }) {
  const gridRef = useRef(null);
  const statusesRef = useRef([]);
  const [taskTypeData, setTaskTypeData] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [notification, setNotification] = useState(null);
  const [showCopyModal, setShowCopyModal] = useState(false);
  const [projects, setProjects] = useState([]);
  const [selectedSourceProject, setSelectedSourceProject] = useState('');
  const [copyLoading, setCopyLoading] = useState(false);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  const apiHeaders = {
    'Content-Type': 'application/json',
    'x-username': getCurrentUser(),
  };

  const fetchTaskTypes = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const url = projectId ? `${API_URL}?projectId=${projectId}` : API_URL;
      const response = await fetch(url, {
        headers: { 'x-username': getCurrentUser() },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const data = await response.json();
      // Convert boolean DocumentLinkable to 'Yes'/'No' string for grid editing
      const mapped = data.map(tt => ({
        ...tt,
        DocumentLinkable: (tt.DocumentLinkable === true || tt.DocumentLinkable === 1) ? 'Yes' : 'No'
      }));
      setTaskTypeData(mapped);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  const fetchStatuses = useCallback(async () => {
    try {
      const response = await fetch(STATUSES_API_URL);
      if (response.ok) {
        const data = await response.json();
        const names = data.map(s => s.Name);
        setStatuses(names);
        statusesRef.current = names;
      }
    } catch (err) {
      // Error handled silently
    }
  }, []);

  const fetchProjects = useCallback(async () => {
    try {
      const response = await fetch(PROJECTS_API_URL);
      if (response.ok) {
        const data = await response.json();
        setProjects(data);
      }
    } catch (err) {
      // Error handled silently
    }
  }, []);

  const handleCopyFromProject = async () => {
    if (!selectedSourceProject) {
      showNotification('Please select a source project.', 'error');
      return;
    }
    setCopyLoading(true);
    try {
      const response = await fetch(`${API_URL}/copy-from-project`, {
        method: 'POST',
        headers: apiHeaders,
        body: JSON.stringify({
          sourceProjectId: parseInt(selectedSourceProject),
          targetProjectId: projectId,
        }),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Failed to copy task types');
      }
      const result = await response.json();
      showNotification(`Successfully copied ${result.copiedCount} task type(s) from the selected project.`, 'success');
      setShowCopyModal(false);
      setSelectedSourceProject('');
      await fetchTaskTypes();
    } catch (err) {
      showNotification(err.message, 'error');
    } finally {
      setCopyLoading(false);
    }
  };

  useEffect(() => {
    if (projectId) {
      fetchTaskTypes();
    }
    fetchStatuses();
    fetchProjects();
  }, [fetchTaskTypes, fetchStatuses, fetchProjects, projectId]);

  // Auto-refresh every 30 seconds (paused during editing)
  useEffect(() => {
    const interval = setInterval(() => {
      if (!isEditing) {
        fetchTaskTypes();
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchTaskTypes, isEditing]);

  const filterSettings = { type: 'Excel' };
  const toolbar = [
    'Add',
    'Edit',
    { text: 'Copy', tooltipText: 'Copy Selected Task Type', id: 'copyTaskType', prefixIcon: 'e-copy' },
    { text: 'Copy from Project', tooltipText: 'Copy all task types from another project', id: 'copyFromProject', prefixIcon: 'e-copy' },
    'Delete',
    'Update',
    'Cancel'
  ];
  const editSettings = { allowEditing: true, allowAdding: true, allowDeleting: true };

  const kpiEdit = {
    create: () => {
      const input = document.createElement('input');
      return input;
    },
    read: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        return element.ej2_instances[0].value;
      }
      return '';
    },
    destroy: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        element.ej2_instances[0].destroy();
      }
    },
    write: (args) => {
      new DropDownList({
        dataSource: ['Yes', 'No'],
        value: args.rowData[args.column.field] || 'Yes',
        placeholder: 'Select',
        floatLabelType: 'Never'
      }).appendTo(args.element);
    }
  };

  const docLinkableEdit = {
    create: () => {
      const input = document.createElement('input');
      return input;
    },
    read: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        return element.ej2_instances[0].value;
      }
      return '';
    },
    destroy: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        element.ej2_instances[0].destroy();
      }
    },
    write: (args) => {
      new DropDownList({
        dataSource: ['Yes', 'No'],
        value: args.rowData[args.column.field] || 'No',
        placeholder: 'Select',
        floatLabelType: 'Never'
      }).appendTo(args.element);
    }
  };

  const statusEdit = {
    create: () => document.createElement('input'),
    read: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        return element.ej2_instances[0].value;
      }
      return '';
    },
    destroy: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        element.ej2_instances[0].destroy();
      }
    },
    write: (args) => {
      new DropDownList({
        dataSource: statusesRef.current,
        value: args.rowData[args.column.field] || statusesRef.current[0] || 'Active',
        placeholder: 'Select Status',
        floatLabelType: 'Never'
      }).appendTo(args.element);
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
              Name: args.data.Name,
              KPIRelevance: args.data.KPIRelevance || 'Yes',
              DocumentLinkable: args.data.DocumentLinkable != null ? args.data.DocumentLinkable : 'No',
              State: args.data.State || 'Active',
              ProjectId: projectId || null,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to create task type');
          }
        } else if (args.action === 'edit') {
          const response = await fetch(`${API_URL}/${args.data.Id}`, {
            method: 'PUT',
            headers: apiHeaders,
            body: JSON.stringify({
              Name: args.data.Name,
              KPIRelevance: args.data.KPIRelevance || 'Yes',
              DocumentLinkable: args.data.DocumentLinkable != null ? args.data.DocumentLinkable : 'No',
              State: args.data.State,
              ProjectId: projectId || null,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to update task type');
          }
        }
        await fetchTaskTypes();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchTaskTypes();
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
            throw new Error(err.error || 'Failed to delete task type');
          }
        }
        await fetchTaskTypes();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchTaskTypes();
      }
    }
  };

  const handleToolbarClick = async (args) => {
    if (args.item.id === 'copyFromProject') {
      setSelectedSourceProject('');
      setShowCopyModal(true);
      return;
    }
    if (args.item.id === 'copyTaskType') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length > 0) {
        const selected = selectedRecords[0];
        try {
          const response = await fetch(API_URL, {
            method: 'POST',
            headers: apiHeaders,
            body: JSON.stringify({
              Name: `${selected.Name} (Copy)`,
              KPIRelevance: selected.KPIRelevance,
              DocumentLinkable: selected.DocumentLinkable,
              State: selected.State,
              ProjectId: projectId || null,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to copy task type');
          }
          await fetchTaskTypes();
        } catch (err) {
          showNotification(err.message, 'error');
        }
      } else {
        showNotification('Please select a task type to copy.', 'error');
      }
    }
  };

  if (loading && taskTypeData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading task types from database...</p>
        </div>
      </div>
    );
  }

  if (error && taskTypeData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '400px', gap: '16px' }}>
          <p style={{ fontSize: '16px', color: '#d32f2f' }}>Failed to connect to database: {error}</p>
          <button onClick={fetchTaskTypes} style={{ padding: '8px 24px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #1976d2', backgroundColor: '#1976d2', color: '#fff' }}>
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
          dataSource={taskTypeData}
          height='100%'
          allowSorting={true}
          sortSettings={{ columns: [{ field: 'Name', direction: 'Ascending' }] }}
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
              width='80'
              textAlign='Right'
              isPrimaryKey={true}
              visible={false}
            />
            <ColumnDirective
              field='Name'
              headerText='Name'
              width='180'
              validationRules={{ required: true }}
            />
            <ColumnDirective
              field='KPIRelevance'
              headerText='KPI Relevance'
              width='120'
              textAlign='Center'
              editType='dropdownedit'
              edit={kpiEdit}
            />
            <ColumnDirective
              field='DocumentLinkable'
              headerText='Doc Linkable'
              width='120'
              textAlign='Center'
              editType='dropdownedit'
              edit={docLinkableEdit}
            />
            <ColumnDirective
              field='State'
              headerText='State'
              width='100'
              editType='dropdownedit'
              edit={statusEdit}
            />
            <ColumnDirective
              field='ModifiedBy'
              headerText='Modified By'
              width='130'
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
          <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection]} />
        </GridComponent>
      </div>

      {/* Copy from Project Modal */}
      {showCopyModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex',
          justifyContent: 'center', alignItems: 'center', zIndex: 10000
        }}>
          <div style={{
            backgroundColor: '#fff', borderRadius: '8px', padding: '24px',
            width: '440px', maxWidth: '90vw', boxShadow: '0 8px 32px rgba(0,0,0,0.2)'
          }}>
            <h3 style={{ margin: '0 0 8px 0', fontSize: '16px', fontWeight: 600 }}>
              Copy Task Types from Another Project
            </h3>
            <p style={{ margin: '0 0 16px 0', fontSize: '13px', color: '#666' }}>
              This will copy all task types from the selected project into the current project.
              The current project must have no existing task types.
            </p>
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 500 }}>
                Source Project
              </label>
              <select
                value={selectedSourceProject}
                onChange={(e) => setSelectedSourceProject(e.target.value)}
                style={{
                  width: '100%', padding: '8px 10px', fontSize: '13px',
                  border: '1px solid #ccc', borderRadius: '4px'
                }}
              >
                <option value="">-- Select a project --</option>
                {projects
                  .filter(p => p.Id !== projectId)
                  .map(p => (
                    <option key={p.Id} value={p.Id}>
                      {p.Plant} - {p.ProjectNumber}
                    </option>
                  ))}
              </select>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                onClick={() => { setShowCopyModal(false); setSelectedSourceProject(''); }}
                style={{
                  padding: '8px 20px', fontSize: '13px', border: '1px solid #ccc',
                  borderRadius: '4px', backgroundColor: '#fff', cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleCopyFromProject}
                disabled={copyLoading || !selectedSourceProject}
                style={{
                  padding: '8px 20px', fontSize: '13px', border: 'none',
                  borderRadius: '4px', backgroundColor: '#1976d2', color: '#fff',
                  cursor: copyLoading || !selectedSourceProject ? 'not-allowed' : 'pointer',
                  opacity: copyLoading || !selectedSourceProject ? 0.6 : 1
                }}
              >
                {copyLoading ? 'Copying...' : 'Copy Task Types'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default TaskTypeMgmt;

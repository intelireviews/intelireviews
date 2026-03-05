import React, { useState, useRef, useEffect, useCallback } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection, Group } from '@syncfusion/ej2-react-grids';
import { DropDownList } from '@syncfusion/ej2-dropdowns';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const TASKS_API = `${API_BASE_URL}/api/tasks`;
const TASK_TYPES_API = `${API_BASE_URL}/api/task-types`;
const WBS_API = `${API_BASE_URL}/api/wbs-items`;
const PRODUCT_TYPES_API = `${API_BASE_URL}/api/product-types`;

function Tasks({ projectId }) {
  const gridRef = useRef(null);
  const taskTypesRef = useRef([]);
  const wbsItemsRef = useRef([]);
  const productTypesRef = useRef([]);

  const [tasksData, setTasksData] = useState([]);
  const [taskTypes, setTaskTypes] = useState([]);
  const [wbsItems, setWbsItems] = useState([]);
  const [productTypes, setProductTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [notification, setNotification] = useState(null);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  // Fetch tasks filtered by projectId
  const fetchTasks = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const url = projectId ? `${TASKS_API}?projectId=${projectId}` : TASKS_API;
      const response = await fetch(url, { headers: await getAuthHeaders() });
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      const data = await response.json();
      setTasksData(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  // Fetch task types for dropdown (filtered by project)
  const fetchTaskTypes = useCallback(async () => {
    try {
      const url = projectId ? `${TASK_TYPES_API}?projectId=${projectId}` : TASK_TYPES_API;
      const response = await fetch(url, { headers: await getAuthHeaders() });
      if (response.ok) {
        const data = await response.json();
        setTaskTypes(data);
        taskTypesRef.current = data;
      }
    } catch (err) {
      // Error handled silently
    }
  }, [projectId]);

  // Fetch product types for dropdown
  const fetchProductTypes = useCallback(async () => {
    try {
      const response = await fetch(PRODUCT_TYPES_API, { headers: await getAuthHeaders() });
      if (response.ok) {
        const data = await response.json();
        setProductTypes(data);
        productTypesRef.current = data;
      }
    } catch (err) {
      // Error handled silently
    }
  }, []);

  // Fetch WBS items for dropdown (filtered by project)
  const fetchWbsItems = useCallback(async () => {
    try {
      const url = projectId ? `${WBS_API}?projectId=${projectId}` : WBS_API;
      const response = await fetch(url, { headers: await getAuthHeaders() });
      if (response.ok) {
        const data = await response.json();
        setWbsItems(data);
        wbsItemsRef.current = data;
      }
    } catch (err) {
      // Error handled silently
    }
  }, [projectId]);

  useEffect(() => {
    fetchTasks();
    fetchTaskTypes();
    fetchWbsItems();
    fetchProductTypes();
  }, [fetchTasks, fetchTaskTypes, fetchWbsItems, fetchProductTypes]);

  // Auto-refresh every 30 seconds (paused during editing)
  useEffect(() => {
    const interval = setInterval(() => {
      if (!isEditing) {
        fetchTasks();
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchTasks, isEditing]);

  const filterSettings = { type: 'Excel' };
  const groupSettings = {
    columns: ['ProductType'],
    showDropArea: true,
    showGroupedColumn: false
  };
  const toolbar = [
    'Add', 'Edit',
    { text: 'Copy', tooltipText: 'Copy Selected Task', id: 'copyTask', prefixIcon: 'e-copy' },
    'Delete', 'Update', 'Cancel',
    { text: 'Spread Hours', tooltipText: 'Smart spread hours to linked documents (preserves overrides)', id: 'spreadHours' },
    { text: 'Re-spread All', tooltipText: 'Reset all overrides and spread hours evenly', id: 'respreadHours' },
    { text: 'Expand All', tooltipText: 'Expand All Groups', id: 'expandAll', prefixIcon: 'e-expand' },
    { text: 'Collapse All', tooltipText: 'Collapse All Groups', id: 'collapseAll', prefixIcon: 'e-collapse-2' }
  ];
  const editSettings = { allowEditing: true, allowAdding: true, allowDeleting: true };

  // WBS dropdown editor
  const wbsEdit = {
    create: () => document.createElement('input'),
    read: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        return element.ej2_instances[0].value;
      }
      return null;
    },
    destroy: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        element.ej2_instances[0].destroy();
      }
    },
    write: (args) => {
      new DropDownList({
        dataSource: wbsItemsRef.current.map(w => ({ WBSId: w.WBSId, WBSNumber: w.WBSNumber })),
        fields: { text: 'WBSNumber', value: 'WBSId' },
        value: args.rowData.WBSId,
        placeholder: 'Select WBS',
        floatLabelType: 'Never',
        change: (e) => {
          if (args.rowData) {
            args.rowData.WBSId = e.value;
            const match = wbsItemsRef.current.find(w => w.WBSId === e.value);
            if (match) args.rowData.WBSNumber = match.WBSNumber;
          }
        }
      }).appendTo(args.element);
    }
  };

  // TaskType dropdown editor
  const taskTypeEdit = {
    create: () => document.createElement('input'),
    read: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        return element.ej2_instances[0].value;
      }
      return null;
    },
    destroy: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        element.ej2_instances[0].destroy();
      }
    },
    write: (args) => {
      new DropDownList({
        dataSource: taskTypesRef.current.map(t => ({ Id: t.Id, Name: t.Name })),
        fields: { text: 'Name', value: 'Id' },
        value: args.rowData.TaskTypeId,
        placeholder: 'Select Task Type',
        floatLabelType: 'Never',
        change: (e) => {
          if (args.rowData) {
            args.rowData.TaskTypeId = e.value;
            const match = taskTypesRef.current.find(t => t.Id === e.value);
            if (match) {
              args.rowData.TaskType = match.Name;
              // Default KPI Relevance from task type
              args.rowData.KPIRelevance = match.KPIRelevance || 'Yes';
            }
          }
        }
      }).appendTo(args.element);
    }
  };

  // ProductType dropdown editor
  const productTypeEdit = {
    create: () => document.createElement('input'),
    read: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        return element.ej2_instances[0].value;
      }
      return null;
    },
    destroy: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        element.ej2_instances[0].destroy();
      }
    },
    write: (args) => {
      new DropDownList({
        dataSource: productTypesRef.current.map(p => ({ Id: p.Id, Name: p.Name })),
        fields: { text: 'Name', value: 'Id' },
        value: args.rowData.ProductTypeId,
        placeholder: 'Select Product Type',
        floatLabelType: 'Never',
        change: (e) => {
          if (args.rowData) {
            args.rowData.ProductTypeId = e.value;
            const match = productTypesRef.current.find(p => p.Id === e.value);
            if (match) args.rowData.ProductType = match.Name;
          }
        }
      }).appendTo(args.element);
    }
  };

  // KPI Relevance dropdown editor
  const kpiEdit = {
    create: () => document.createElement('input'),
    read: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        return element.ej2_instances[0].value;
      }
      return 'Yes';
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

  // Schedule Relevance dropdown editor (Yes/No - controls visibility in schedule view)
  const scheduleRelevanceEdit = {
    create: () => document.createElement('input'),
    read: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        return element.ej2_instances[0].value;
      }
      return 'Yes';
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

  // Calculate status: On Time, Late, or Finished
  const calculateStatus = (task) => {
    const currentFinish = task.CurrentFinishDate ? new Date(task.CurrentFinishDate) : null;
    if (currentFinish) return 'Finished';

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const baselineFinish = task.BaselineFinishDate ? new Date(task.BaselineFinishDate) : null;
    if (baselineFinish) {
      baselineFinish.setHours(0, 0, 0, 0);
      if (today > baselineFinish) return 'Late';
    }
    return 'On Time';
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
        const d = args.data;
        if (args.action === 'add') {
          const response = await fetch(TASKS_API, {
            method: 'POST',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              ProjectId: projectId || 1,
              WBSId: d.WBSId || null,
              TaskTypeId: d.TaskTypeId || null,
              ProductTypeId: d.ProductTypeId || null,
              Description: d.Description,
              BaselineStartDate: d.BaselineStartDate,
              BaselineFinishDate: d.BaselineFinishDate,
              CurrentStartDate: d.CurrentStartDate,
              CurrentFinishDate: d.CurrentFinishDate,
              BaselineHours: d.BaselineHours,
              ReplannedHours: d.ReplannedHours,
              CurrentHours: d.CurrentHours,
              KPIRelevance: d.KPIRelevance || 'Yes',
              ScheduleRelevance: d.ScheduleRelevance || 'Yes',
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to create task');
          }
        } else if (args.action === 'edit') {
          const response = await fetch(`${TASKS_API}/${d.Id}`, {
            method: 'PUT',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              WBSId: d.WBSId || null,
              TaskTypeId: d.TaskTypeId || null,
              ProductTypeId: d.ProductTypeId || null,
              Description: d.Description,
              BaselineStartDate: d.BaselineStartDate,
              BaselineFinishDate: d.BaselineFinishDate,
              CurrentStartDate: d.CurrentStartDate,
              CurrentFinishDate: d.CurrentFinishDate,
              BaselineHours: d.BaselineHours,
              ReplannedHours: d.ReplannedHours,
              CurrentHours: d.CurrentHours,
              KPIRelevance: d.KPIRelevance,
              ScheduleRelevance: d.ScheduleRelevance,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to update task');
          }
        }
        await fetchTasks();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchTasks();
      }
    } else if (args.requestType === 'delete') {
      try {
        const deletedRecords = args.data;
        for (const record of deletedRecords) {
          const response = await fetch(`${TASKS_API}/${record.Id}`, {
            method: 'DELETE',
            headers: await getAuthHeaders(),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to delete task');
          }
        }
        await fetchTasks();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchTasks();
      }
    }
  };

  const handleToolbarClick = async (args) => {
    if (args.item.id === 'spreadHours') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length === 0) {
        showNotification('Please select a task to spread hours.', 'error');
        return;
      }
      const task = selectedRecords[0];
      try {
        const response = await fetch(`${TASKS_API}/${task.Id}/spread-hours`, {
          method: 'POST', headers: await getAuthHeaders(),
        });
        if (!response.ok) {
          const err = await response.json();
          throw new Error(err.error || 'Failed to spread hours');
        }
        showNotification('Hours spread successfully (overrides preserved).', 'success');
        await fetchTasks();
      } catch (err) {
        showNotification(err.message, 'error');
      }
    } else if (args.item.id === 'respreadHours') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length === 0) {
        showNotification('Please select a task to re-spread hours.', 'error');
        return;
      }
      const task = selectedRecords[0];
      if (!window.confirm(`Re-spread all hours for "${task.Description}"?\n\nThis will reset ALL document hour overrides and spread the active budget evenly.`)) {
        return;
      }
      try {
        const response = await fetch(`${TASKS_API}/${task.Id}/respread-hours`, {
          method: 'POST', headers: await getAuthHeaders(),
        });
        if (!response.ok) {
          const err = await response.json();
          throw new Error(err.error || 'Failed to re-spread hours');
        }
        showNotification('Hours re-spread successfully (all overrides reset).', 'success');
        await fetchTasks();
      } catch (err) {
        showNotification(err.message, 'error');
      }
    } else if (args.item.id === 'expandAll') {
      if (gridRef.current?.groupModule) gridRef.current.groupModule.expandAll();
    } else if (args.item.id === 'collapseAll') {
      if (gridRef.current?.groupModule) gridRef.current.groupModule.collapseAll();
    } else if (args.item.id === 'copyTask') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length > 0) {
        const selected = selectedRecords[0];
        try {
          const response = await fetch(TASKS_API, {
            method: 'POST',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              ProjectId: projectId || selected.ProjectId,
              WBSId: selected.WBSId,
              TaskTypeId: selected.TaskTypeId,
              ProductTypeId: selected.ProductTypeId,
              Description: `${selected.Description} (Copy)`,
              BaselineStartDate: selected.BaselineStartDate,
              BaselineFinishDate: selected.BaselineFinishDate,
              CurrentStartDate: null,
              CurrentFinishDate: null,
              BaselineHours: selected.BaselineHours,
              ReplannedHours: selected.ReplannedHours,
              CurrentHours: 0,
              KPIRelevance: selected.KPIRelevance,
              ScheduleRelevance: selected.ScheduleRelevance || 'Yes',
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to copy task');
          }
          await fetchTasks();
          showNotification('Task copied successfully!', 'success');
        } catch (err) {
          showNotification(err.message, 'error');
        }
      } else {
        showNotification('Please select a task to copy.', 'error');
      }
    }
  };

  if (loading && tasksData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading tasks from database...</p>
        </div>
      </div>
    );
  }

  if (error && tasksData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '400px', gap: '16px' }}>
          <p style={{ fontSize: '16px', color: '#d32f2f' }}>Failed to connect to database: {error}</p>
          <button onClick={fetchTasks} style={{ padding: '8px 24px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #1976d2', backgroundColor: '#1976d2', color: '#fff' }}>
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
          dataSource={tasksData}
          height='100%'
          allowSorting={true}
          editSettings={editSettings}
          allowFiltering={true}
          filterSettings={filterSettings}
          allowGrouping={true}
          groupSettings={groupSettings}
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
              width='60'
              textAlign='Right'
              isPrimaryKey={true}
              visible={false}
            />
            <ColumnDirective
              field='ProductTypeId'
              headerText='Product Type'
              width='150'
              editType='dropdownedit'
              edit={productTypeEdit}
              template={(props) => props.ProductType || ''}
              visible={false}
            />
            <ColumnDirective
              field='ProductType'
              visible={false}
            />
            <ColumnDirective
              field='TaskTypeId'
              headerText='Task Type'
              width='150'
              editType='dropdownedit'
              edit={taskTypeEdit}
              template={(props) => props.TaskType || ''}
              validationRules={{ required: true }}
            />
            <ColumnDirective
              field='WBSId'
              headerText='WBS Number'
              width='130'
              editType='dropdownedit'
              edit={wbsEdit}
              template={(props) => props.WBSNumber || ''}
              validationRules={{ required: true }}
            />
            <ColumnDirective
              field='Description'
              headerText='Description'
              width='200'
              validationRules={{ required: true, minLength: 3 }}
              clipMode='EllipsisWithTooltip'
            />
            <ColumnDirective
              field='BaselineHours'
              headerText='Baseline Hours'
              width='120'
              textAlign='Right'
              editType='numericedit'
              validationRules={{ required: true, min: 0 }}
              format='N2'
            />
            <ColumnDirective
              field='ReplannedHours'
              headerText='Replanned Hours'
              width='130'
              textAlign='Right'
              editType='numericedit'
              validationRules={{ min: 0 }}
              format='N2'
            />
            <ColumnDirective
              field='CurrentHours'
              headerText='Current Hours'
              width='120'
              textAlign='Right'
              editType='numericedit'
              validationRules={{ min: 0 }}
              format='N2'
            />
            <ColumnDirective
              field='LinkedDocCount'
              headerText='Docs'
              width='70'
              textAlign='Center'
              allowEditing={false}
              template={(props) => {
                const count = props.LinkedDocCount || 0;
                return (
                  <span title={`${count} linked document${count !== 1 ? 's' : ''}`} style={{ fontWeight: count > 0 ? '600' : 'normal', color: count > 0 ? '#1976d2' : '#999' }}>
                    {count}
                  </span>
                );
              }}
            />
            <ColumnDirective
              field='ProjectId'
              visible={false}
            />
            <ColumnDirective
              field='WBSNumber'
              visible={false}
            />
            <ColumnDirective
              field='TaskType'
              visible={false}
            />
            <ColumnDirective
              field='BaselineStartDate'
              headerText='Baseline Start'
              width='120'
              type='date'
              format='yyyy/MM/dd'
              textAlign='Right'
              editType='datepickeredit'
              validationRules={{ required: true }}
            />
            <ColumnDirective
              field='BaselineFinishDate'
              headerText='Baseline Finish'
              width='120'
              type='date'
              format='yyyy/MM/dd'
              textAlign='Right'
              editType='datepickeredit'
              validationRules={{ required: true }}
            />
            <ColumnDirective
              field='CurrentStartDate'
              headerText='Current Start'
              width='120'
              type='date'
              format='yyyy/MM/dd'
              textAlign='Right'
              editType='datepickeredit'
            />
            <ColumnDirective
              field='CurrentFinishDate'
              headerText='Current Finish'
              width='120'
              type='date'
              format='yyyy/MM/dd'
              textAlign='Right'
              editType='datepickeredit'
            />
            <ColumnDirective
              field='KPIRelevance'
              headerText='KPI Relevance'
              width='130'
              textAlign='Center'
              editType='dropdownedit'
              edit={kpiEdit}
              template={(props) => {
                const taskType = taskTypesRef.current.find(t => t.Id === props.TaskTypeId);
                const defaultKpi = taskType ? taskType.KPIRelevance : null;
                const isOverridden = defaultKpi && props.KPIRelevance !== defaultKpi;
                return (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    {props.KPIRelevance}
                    {isOverridden && (
                      <span title={`Default: ${defaultKpi}`} style={{ fontSize: '10px', color: '#ff9800', fontWeight: 'bold' }}>&#9873;</span>
                    )}
                    {!isOverridden && defaultKpi && (
                      <span title="Default from Task Type" style={{ fontSize: '10px', color: '#4caf50' }}>&#10003;</span>
                    )}
                  </span>
                );
              }}
            />
            <ColumnDirective
              field='ScheduleRelevance'
              headerText='Schedule Relevant'
              width='130'
              textAlign='Center'
              editType='dropdownedit'
              edit={scheduleRelevanceEdit}
              template={(props) => props.ScheduleRelevance || 'Yes'}
            />
            <ColumnDirective
              field='HasSubmittalDateConflict'
              headerText='Alert'
              width='40'
              textAlign='Center'
              allowEditing={false}
              allowFiltering={false}
              allowSorting={false}
              template={(props) => {
                if (props.HasSubmittalDateConflict === 1 || props.HasSubmittalDateConflict === true) {
                  const conflictDate = props.EarliestConflictDate
                    ? new Date(props.EarliestConflictDate).toISOString().split('T')[0]
                    : '';
                  return (
                    <span
                      title={`Task finishes after submittal required date${conflictDate ? ': ' + conflictDate : ''}`}
                      style={{ fontSize: '16px', color: '#ff9800', cursor: 'help' }}
                    >&#9888;</span>
                  );
                }
                return null;
              }}
            />
            <ColumnDirective
              field='EarliestConflictDate'
              visible={false}
            />
            <ColumnDirective
              field='Status'
              headerText='Status'
              width='110'
              allowEditing={false}
              template={(props) => {
                const status = calculateStatus(props);
                const color = status === 'Finished' ? '#28a745' : status === 'Late' ? '#dc3545' : '#007bff';
                return <span style={{ color, fontWeight: 600 }}>{status}</span>;
              }}
            />
          </ColumnsDirective>
          <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection, Group]} />
        </GridComponent>
      </div>
    </div>
  );
}

export default Tasks;

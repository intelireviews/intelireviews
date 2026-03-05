import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, DetailRow, Selection } from '@syncfusion/ej2-react-grids';
import { DropDownList } from '@syncfusion/ej2-dropdowns';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const API_URL = `${API_BASE_URL}/api/projects`;
const PROJECT_TYPES_API_URL = `${API_BASE_URL}/api/project-types`;
const COMPANIES_API_URL = `${API_BASE_URL}/api/companies`;

function Projects() {
  const gridRef = useRef(null);
  const projectTypesRef = useRef([]);
  const companiesRef = useRef([]);
  const [projects, setProjects] = useState([]);
  const [projectTypes, setProjectTypes] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [initialLoadDone, setInitialLoadDone] = useState(false);
  const [error, setError] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const isEditingRef = useRef(false);
  const expandedRowsRef = useRef(new Set());
  const [notification, setNotification] = useState(null);

  const showNotification = useCallback((message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  }, []);

  const fetchProjects = useCallback(async () => {
    try {
      setError(null);
      const response = await fetch(API_URL, {
        headers: await getAuthHeaders(),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const data = await response.json();
      // Keep only grid-relevant fields to prevent Syncfusion auto-generating extra columns (include ModifiedBy/ModifiedDate for optimistic locking)
      const cleaned = data.map(p => ({
        Id: p.Id,
        ProjectNumber: p.ProjectNumber,
        Plant: p.Plant,
        Engineer: p.Engineer,
        Customer: p.Customer,
        State: p.State,
        Manager: p.Manager,
        ContractNumber: p.ContractNumber,
        ResubmittalTime: p.ResubmittalTime,
        ReviewTime: p.ReviewTime,
        DocumentNumberPrefix: p.DocumentNumberPrefix,
        ProjectTypeId: p.ProjectTypeId,
        ProjectType: p.ProjectType,
        CompanyId: p.CompanyId,
        Company: p.Company,
        ScheduleReplannedColor: p.ScheduleReplannedColor ?? '',
        ScheduleBaselineColor: p.ScheduleBaselineColor ?? '',
        ModifiedBy: p.ModifiedBy,
        ModifiedDate: p.ModifiedDate,
        Outage: (p.Outage || []).map(o => ({
          Id: o.Id,
          OutageNumber: o.OutageNumber,
          UnitNumber: o.UnitNumber,
          BaselineStartDate: o.BaselineStartDate,
          BaselineFinishDate: o.BaselineFinishDate,
          CurrentStartDate: o.CurrentStartDate,
          CurrentFinishDate: o.CurrentFinishDate,
          Description: o.Description,
          ModifiedBy: o.ModifiedBy,
          ModifiedDate: o.ModifiedDate,
        })),
      }));
      setProjects(cleaned);
      if (!initialLoadDone) setInitialLoadDone(true);
    } catch (err) {
      setError(err.message);
      if (!initialLoadDone) setInitialLoadDone(true);
    }
  }, [initialLoadDone]);

  const fetchProjectTypes = useCallback(async () => {
    try {
      const response = await fetch(PROJECT_TYPES_API_URL, { headers: await getAuthHeaders() });
      if (response.ok) {
        const data = await response.json();
        // Only include active project types
        const activeTypes = data.filter(pt => pt.Status === 'Active');
        setProjectTypes(activeTypes);
        projectTypesRef.current = activeTypes;
      }
    } catch (err) {
      // Error handled silently
    }
  }, []);

  const fetchCompanies = useCallback(async () => {
    try {
      const response = await fetch(COMPANIES_API_URL, { headers: await getAuthHeaders() });
      if (response.ok) {
        const data = await response.json();
        const active = data.filter(c => c.IsActive !== false);
        setCompanies(active);
        companiesRef.current = active;
      }
    } catch (err) {
      // Error handled silently
    }
  }, []);

  useEffect(() => {
    fetchProjects();
    fetchProjectTypes();
    fetchCompanies();
  }, [fetchProjects, fetchProjectTypes, fetchCompanies]);

  // Auto-refresh every 30 seconds (pauses during editing)
  useEffect(() => {
    const interval = setInterval(() => {
      if (!isEditingRef.current) {
        fetchProjects();
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchProjects]);

  const requiredRule = useMemo(() => ({ required: true }), []);
  const filterSettings = useMemo(() => ({ type: 'Excel' }), []);
  const toolbar = useMemo(() => [
    'Add',
    'Edit',
    { text: 'Copy', tooltipText: 'Copy Selected Project', id: 'copyProject', prefixIcon: 'e-copy' },
    'Delete',
    'Update',
    'Cancel',
    { text: 'Expand All', tooltipText: 'Expand All', id: 'expandAll', prefixIcon: 'e-expand' },
    { text: 'Collapse All', tooltipText: 'Collapse All', id: 'collapseAll', prefixIcon: 'e-collapse-2' }
  ], []);
  const editSettings = useMemo(() => ({ allowEditing: true, allowAdding: true, allowDeleting: true }), []);
  const selectionSettings = useMemo(() => ({ type: 'Single' }), []);

  const projectTypeEdit = useMemo(() => ({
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
        dataSource: projectTypesRef.current.map(pt => pt.Name),
        value: args.rowData.ProjectType || '',
        placeholder: 'Select Project Type',
        floatLabelType: 'Never'
      }).appendTo(args.element);
    }
  }), []);

  const companyEdit = useMemo(() => ({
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
        dataSource: companiesRef.current.map(c => c.CompanyName),
        value: args.rowData.Company || '',
        placeholder: 'Select Company',
        floatLabelType: 'Never'
      }).appendTo(args.element);
    }
  }), []);

  // Track detail row expand/collapse to preserve state across refreshes
  const handleDetailExpand = (args) => {
    if (args.data && args.data.Id) {
      expandedRowsRef.current.add(args.data.Id);
    }
  };

  const handleDataBound = () => {
    if (gridRef.current) {
      // Force hide spinner in case it gets stuck
      gridRef.current.hideSpinner();
      if (expandedRowsRef.current.size > 0) {
        const rows = gridRef.current.getDataRows();
        const dataSource = gridRef.current.getCurrentViewRecords();
        for (let i = 0; i < dataSource.length; i++) {
          if (expandedRowsRef.current.has(dataSource[i].Id)) {
            gridRef.current.detailRowModule.expand(rows[i]);
          }
        }
      }
    }
  };

  const handleActionBegin = (args) => {
    // Track detail row collapse
    if (args.requestType === 'detailCollapse' && args.data && args.data.Id) {
      expandedRowsRef.current.delete(args.data.Id);
    }
    if (args.requestType === 'beginEdit' || args.requestType === 'add') {
      setIsEditing(true);
      isEditingRef.current = true;
    }
    // Check for duplicate project number
    if (args.requestType === 'save' && args.data) {
      const projectNumber = args.data.ProjectNumber;
      const isDuplicate = projects.some(
        p => p.ProjectNumber === projectNumber && (args.action === 'add' || (args.action === 'edit' && p.Id !== args.data.Id))
      );
      if (isDuplicate) {
        args.cancel = true;
        showNotification(`Project number '${projectNumber}' already exists.`, 'error');
      }
    }
  };

  const handleActionComplete = async (args) => {
    if (args.requestType === 'save' || args.requestType === 'cancel' || args.requestType === 'delete') {
      setIsEditing(false);
      isEditingRef.current = false;
    }

    if (args.requestType === 'save') {
      try {
        // Lookup ProjectTypeId from ProjectType name
        const projectTypeName = args.data.ProjectType;
        const projectTypeObj = projectTypesRef.current.find(pt => pt.Name === projectTypeName);
        const projectTypeId = projectTypeObj ? projectTypeObj.Id : null;

        // Lookup CompanyId from Company name
        const companyName = args.data.Company;
        const companyObj = companiesRef.current.find(c => c.CompanyName === companyName);
        const companyId = companyObj ? companyObj.Id : null;

        if (args.action === 'add') {
          const response = await fetch(API_URL, {
            method: 'POST',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              ProjectNumber: args.data.ProjectNumber,
              Plant: args.data.Plant,
              Engineer: args.data.Engineer,
              Customer: args.data.Customer,
              State: args.data.State || 'Active',
              Manager: args.data.Manager,
              ContractNumber: args.data.ContractNumber,
              ResubmittalTime: args.data.ResubmittalTime,
              ReviewTime: args.data.ReviewTime,
              DocumentNumberPrefix: args.data.DocumentNumberPrefix,
              ProjectTypeId: projectTypeId,
              CompanyId: companyId,
              ScheduleReplannedColor: args.data.ScheduleReplannedColor || null,
              ScheduleBaselineColor: args.data.ScheduleBaselineColor || null,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to create project');
          }
        } else if (args.action === 'edit') {
          const response = await fetch(`${API_URL}/${args.data.Id}`, {
            method: 'PUT',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              ProjectNumber: args.data.ProjectNumber,
              Plant: args.data.Plant,
              Engineer: args.data.Engineer,
              Customer: args.data.Customer,
              State: args.data.State,
              Manager: args.data.Manager,
              ContractNumber: args.data.ContractNumber,
              ResubmittalTime: args.data.ResubmittalTime,
              ReviewTime: args.data.ReviewTime,
              DocumentNumberPrefix: args.data.DocumentNumberPrefix,
              ProjectTypeId: projectTypeId,
              CompanyId: companyId,
              ScheduleReplannedColor: args.data.ScheduleReplannedColor || null,
              ScheduleBaselineColor: args.data.ScheduleBaselineColor || null,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to update project');
          }
        }
        await fetchProjects();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchProjects();
      }
    } else if (args.requestType === 'delete') {
      try {
        const deletedRecords = args.data;
        for (const record of deletedRecords) {
          const response = await fetch(`${API_URL}/${record.Id}`, {
            method: 'DELETE',
            headers: await getAuthHeaders(),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to delete project');
          }
        }
        await fetchProjects();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchProjects();
      }
    }
  };

  const handleToolbarClick = async (args) => {
    if (args.item.id === 'copyProject') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length > 0) {
        const selected = selectedRecords[0];
        try {
          const response = await fetch(API_URL, {
            method: 'POST',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              ProjectNumber: selected.ProjectNumber + '-COPY',
              Plant: selected.Plant,
              Engineer: selected.Engineer,
              Customer: selected.Customer,
              State: selected.State,
              Manager: selected.Manager,
              ContractNumber: selected.ContractNumber,
              ResubmittalTime: selected.ResubmittalTime,
              ReviewTime: selected.ReviewTime,
              DocumentNumberPrefix: selected.DocumentNumberPrefix,
              ProjectTypeId: selected.ProjectTypeId,
              CompanyId: selected.CompanyId,
              ScheduleReplannedColor: selected.ScheduleReplannedColor || null,
              ScheduleBaselineColor: selected.ScheduleBaselineColor || null,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to copy project');
          }
          await fetchProjects();
        } catch (err) {
          showNotification(err.message, 'error');
        }
      } else {
        showNotification('Please select a project to copy.', 'error');
      }
    } else if (args.item.id === 'expandAll') {
      if (gridRef.current) {
        const rows = gridRef.current.getDataRows();
        for (let i = 0; i < rows.length; i++) {
          gridRef.current.detailRowModule.expand(i);
        }
      }
    } else if (args.item.id === 'collapseAll') {
      if (gridRef.current) {
        const rows = gridRef.current.getDataRows();
        for (let i = 0; i < rows.length; i++) {
          gridRef.current.detailRowModule.collapse(i);
        }
      }
    }
  };

  const detailTemplate = useCallback((props) => {
    const outageGridRef = React.createRef();

    const handleOutageActionBegin = (args) => {
      // Pause auto-refresh while editing outages
      if (args.requestType === 'beginEdit' || args.requestType === 'add') {
        setIsEditing(true);
        isEditingRef.current = true;
      }
      if (args.requestType === 'save') {
        const outageNum = Number(args.data.OutageNumber);
        // Validate outage number >= 1
        if (!outageNum || outageNum < 1 || !Number.isInteger(outageNum)) {
          args.cancel = true;
          showNotification('Outage number must be a whole number equal to or greater than 1.', 'error');
          return;
        }
        // Check for duplicate outage number within the same project
        const existingOutages = props.Outage || [];
        const isDuplicate = existingOutages.some(
          o => Number(o.OutageNumber) === outageNum && (args.action === 'add' || (args.action === 'edit' && Number(args.previousData.OutageNumber) !== outageNum))
        );
        if (isDuplicate) {
          args.cancel = true;
          showNotification(`Outage number ${outageNum} already exists in this project.`, 'error');
          return;
        }
      }
    };

    const handleOutageActionComplete = async (args) => {
      // Resume auto-refresh when outage editing is done
      if (args.requestType === 'save' || args.requestType === 'cancel' || args.requestType === 'delete') {
        setIsEditing(false);
        isEditingRef.current = false;
      }
      if (args.requestType === 'save') {
        try {
          if (args.action === 'add') {
            const response = await fetch(`${API_URL}/${props.Id}/outages`, {
              method: 'POST',
              headers: await getAuthHeaders(),
              body: JSON.stringify({
                OutageNumber: args.data.OutageNumber,
                UnitNumber: args.data.UnitNumber,
                BaselineStartDate: args.data.BaselineStartDate,
                BaselineFinishDate: args.data.BaselineFinishDate,
                CurrentStartDate: args.data.CurrentStartDate,
                CurrentFinishDate: args.data.CurrentFinishDate,
                Description: args.data.Description,
              }),
            });
            if (!response.ok) {
              const err = await response.json();
              throw new Error(err.error || 'Failed to create outage');
            }
          } else if (args.action === 'edit') {
            const response = await fetch(`${API_URL}/${props.Id}/outages/${args.data.Id}`, {
              method: 'PUT',
              headers: await getAuthHeaders(),
              body: JSON.stringify({
                OutageNumber: args.data.OutageNumber,
                UnitNumber: args.data.UnitNumber,
                BaselineStartDate: args.data.BaselineStartDate,
                BaselineFinishDate: args.data.BaselineFinishDate,
                CurrentStartDate: args.data.CurrentStartDate,
                CurrentFinishDate: args.data.CurrentFinishDate,
                Description: args.data.Description,
              }),
            });
            if (!response.ok) {
              const err = await response.json();
              throw new Error(err.error || 'Failed to update outage');
            }
          }
          await fetchProjects();
        } catch (err) {
          showNotification(err.message, 'error');
          await fetchProjects();
        }
      } else if (args.requestType === 'delete') {
        try {
          const deletedRecords = args.data;
          for (const record of deletedRecords) {
            const response = await fetch(`${API_URL}/${props.Id}/outages/${record.Id}`, {
              method: 'DELETE',
              headers: await getAuthHeaders(),
            });
            if (!response.ok) {
              const err = await response.json();
              throw new Error(err.error || 'Failed to delete outage');
            }
          }
          await fetchProjects();
        } catch (err) {
          showNotification(err.message, 'error');
          await fetchProjects();
        }
      }
    };

    return (
      <div className="outage-detail">
        <div className="outage-header">
          <h4>Outage Information</h4>
        </div>
        <GridComponent
          ref={outageGridRef}
          dataSource={props.Outage}
          height={200}
          allowSorting={true}
          allowFiltering={true}
          filterSettings={{ type: 'Excel' }}
          allowResizing={true}
          editSettings={{
            allowAdding: true,
            allowEditing: true,
            allowDeleting: true,
            mode: 'Normal'
          }}
          toolbar={['Add', 'Edit', 'Delete', 'Update', 'Cancel']}
          actionBegin={handleOutageActionBegin}
          actionComplete={handleOutageActionComplete}
          allowSelection={true}
          selectionSettings={{ type: 'Single' }}
        >
          <ColumnsDirective>
            <ColumnDirective field='Id' headerText='ID' width='80' isPrimaryKey={true} visible={false} />
            <ColumnDirective field='OutageNumber' headerText='Outage' width='80' editType='numericedit' validationRules={{ required: true, min: 1 }} />
            <ColumnDirective field='UnitNumber' headerText='Unit Number' width='120' />
            <ColumnDirective field='BaselineStartDate' headerText='Baseline Start' width='150' type='date' format='yMd' editType='datepickeredit' validationRules={{ required: true }} />
            <ColumnDirective field='BaselineFinishDate' headerText='Baseline Finish' width='150' type='date' format='yMd' editType='datepickeredit' validationRules={{ required: true }} />
            <ColumnDirective field='CurrentStartDate' headerText='Current Start' width='150' type='date' format='yMd' editType='datepickeredit' validationRules={{ required: true }} />
            <ColumnDirective field='CurrentFinishDate' headerText='Current Finish' width='150' type='date' format='yMd' editType='datepickeredit' validationRules={{ required: true }} />
            <ColumnDirective field='Description' headerText='Description' width='200' editType='textboxedit' />
          </ColumnsDirective>
          <Inject services={[Sort, Filter, Resize, Edit, Toolbar, Selection]} />
        </GridComponent>
      </div>
    );
  }, [fetchProjects, showNotification]);

  if (!initialLoadDone) {
    return <div className="control-pane"><div className="control-section"><p>Loading projects...</p></div></div>;
  }

  if (error && projects.length === 0) {
    return (
      <div className="control-pane">
        <div className="control-section">
          <p style={{ color: 'red' }}>Error loading projects: {error}</p>
          <button onClick={fetchProjects}>Retry</button>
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
          dataSource={projects}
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
          detailTemplate={detailTemplate}
          detailDataBound={handleDetailExpand}
          dataBound={handleDataBound}
          allowSelection={true}
          selectionSettings={selectionSettings}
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
              field='ProjectNumber'
              headerText='Project Number'
              width='150'
              validationRules={requiredRule}
            />
            <ColumnDirective
              field='ProjectType'
              headerText='Project Type'
              width='130'
              editType='dropdownedit'
              edit={projectTypeEdit}
            />
            <ColumnDirective
              field='Company'
              headerText='Company'
              width='160'
              editType='dropdownedit'
              edit={companyEdit}
              validationRules={requiredRule}
            />
            <ColumnDirective
              field='Plant'
              headerText='Plant'
              width='100'
              validationRules={requiredRule}
            />
            <ColumnDirective
              field='Engineer'
              headerText='Engineer'
              width='120'
            />
            <ColumnDirective
              field='Customer'
              headerText='Customer'
              width='150'
            />
            <ColumnDirective
              field='State'
              headerText='State'
              width='120'
              defaultValue='Active'
              validationRules={requiredRule}
            />
            <ColumnDirective
              field='Manager'
              headerText='Manager'
              width='120'
            />
            <ColumnDirective
              field='ContractNumber'
              headerText='Customer Contract Number'
              width='180'
            />
            <ColumnDirective
              field='DocumentNumberPrefix'
              headerText='Doc Number Prefix'
              width='150'
              editType='textboxedit'
              allowEditing={true}
              validationRules={requiredRule}
            />
            <ColumnDirective
              field='ResubmittalTime'
              headerText='Resubmittal Time (Days)'
              width='180'
              textAlign='Right'
              editType='numericedit'
              validationRules={requiredRule}
            />
            <ColumnDirective
              field='ReviewTime'
              headerText='Review Time (Days)'
              width='150'
              textAlign='Right'
              editType='numericedit'
              validationRules={requiredRule}
            />
            <ColumnDirective
              field='ScheduleReplannedColor'
              headerText='Schedule Replanned Color'
              width='180'
              editType='textboxedit'
              placeholder='e.g. #4a90d9 or rgba(74,144,217,1)'
            />
            <ColumnDirective
              field='ScheduleBaselineColor'
              headerText='Schedule Baseline Color'
              width='180'
              editType='textboxedit'
              placeholder='e.g. rgba(255,107,107,0.8)'
            />
          </ColumnsDirective>
          <Inject services={[Sort, Toolbar, Filter, Edit, Resize, DetailRow, Selection]} />
        </GridComponent>
      </div>
    </div>
  );
}

export default Projects;

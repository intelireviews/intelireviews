import React from 'react';
import { GanttComponent, Inject, Selection, ColumnsDirective, ColumnDirective, Edit, Toolbar, Filter, Sort, Resize, DayMarkers } from '@syncfusion/ej2-react-gantt';

function Schedule({ projectId }) {
  // Resource data for assignment
  const resources = [
    { resourceId: 1, resourceName: 'John Smith', role: 'Project Manager' },
    { resourceId: 2, resourceName: 'Jane Doe', role: 'Structural Engineer' },
    { resourceId: 3, resourceName: 'Mike Brown', role: 'HVAC Engineer' },
    { resourceId: 4, resourceName: 'Sarah Wilson', role: 'Electrical Engineer' },
    { resourceId: 5, resourceName: 'David Lee', role: 'Quality Inspector' },
    { resourceId: 6, resourceName: 'Lisa Chen', role: 'Safety Officer' },
    { resourceId: 7, resourceName: 'Tom Anderson', role: 'Site Supervisor' },
    { resourceId: 8, resourceName: 'Mark Taylor', role: 'Materials Coordinator' }
  ];

  // Schedule data organized by Contract Sections with Submittals under each section
  // Includes baseline dates for tracking changes and variances
  const submittalScheduleData = [
    { 
      TaskID: 1, 
      TaskName: "Section 1 - General Requirements", 
      ProjectId: 1,
      StartDate: new Date("01/15/2024"), 
      EndDate: new Date("02/15/2024"), 
      Duration: 22, 
      Progress: 45, 
      ContractSection: "00100",
      SectionName: "General Requirements",
      Status: "In Progress",
      Priority: "High",
      // Baseline dates for tracking original plan
      BaselineStartDate: new Date("01/15/2024"),
      BaselineEndDate: new Date("02/10/2024"),
      BaselineDuration: 20,
      // Change tracking
      LastModified: new Date("01/20/2024"),
      ModifiedBy: "Project Manager",
      ChangeReason: "Extended due to client review requirements",
      // Resource assignment
      resources: [1], // Project Manager
      work: 160 // Calculated from sum of submittal document work hours
    },
    { 
      TaskID: 2, 
      TaskName: "SUB-001 - Project Management Plan", 
      ProjectId: 1,
      StartDate: new Date("01/15/2024"), 
      EndDate: new Date("01/22/2024"), 
      Duration: 5, 
      Progress: 60, 
      SubmittalNumber: "SUB-001",
      ContractSection: "00100",
      Status: "Under Review",
      Priority: "High",
      Category: "Management",
      ParentId: 1,
      Predecessor: "",
      // Baseline dates
      BaselineStartDate: new Date("01/15/2024"),
      BaselineEndDate: new Date("01/20/2024"),
      BaselineDuration: 4,
      // Change tracking
      LastModified: new Date("01/18/2024"),
      ModifiedBy: "Project Manager",
      ChangeReason: "Client requested additional documentation",
      // Resource assignment
      resources: [1], // Project Manager
      work: 40 // Calculated from sum of submittal document work hours
    },
    { 
      TaskID: 3, 
      TaskName: "SUB-002 - Safety Program", 
      ProjectId: 1,
      StartDate: new Date("01/25/2024"), 
      EndDate: new Date("02/01/2024"), 
      Duration: 5, 
      Progress: 40, 
      SubmittalNumber: "SUB-002",
      ContractSection: "00100",
      Status: "Pending Review",
      Priority: "High",
      Category: "Safety",
      ParentId: 1,
      Predecessor: "2",
      // Resource assignment
      resources: [6], // Safety Officer
      work: 40 // Calculated from sum of submittal document work hours
    },
    { 
      TaskID: 4, 
      TaskName: "SUB-003 - Quality Control Plan", 
      ProjectId: 1,
      StartDate: new Date("02/05/2024"), 
      EndDate: new Date("02/15/2024"), 
      Duration: 8, 
      Progress: 30, 
      SubmittalNumber: "SUB-003",
      ContractSection: "00100",
      Status: "Not Started",
      Priority: "Medium",
      Category: "Quality",
      ParentId: 1,
      Predecessor: "3",
      // Resource assignment
      resources: [5], // Quality Inspector
      work: 64 // 8 days * 8 hours
    },
    { 
      TaskID: 5, 
      TaskName: "Section 2 - Site Work", 
      ProjectId: 2,
      StartDate: new Date("02/01/2024"), 
      EndDate: new Date("03/15/2024"), 
      Duration: 32, 
      Progress: 25, 
      ContractSection: "02000",
      SectionName: "Site Work",
      Status: "In Progress",
      Priority: "High",
      // Resource assignment
      resources: [7], // Site Supervisor
      work: 256 // 32 days * 8 hours
    },
    { 
      TaskID: 6, 
      TaskName: "SUB-004 - Soil Compaction Test Results", 
      ProjectId: 2,
      StartDate: new Date("02/01/2024"), 
      EndDate: new Date("02/08/2024"), 
      Duration: 5, 
      Progress: 50, 
      SubmittalNumber: "SUB-004",
      ContractSection: "02000",
      Status: "Under Review",
      Priority: "High",
      Category: "Test Report",
      ParentId: 5,
      Predecessor: "4",
      // Resource assignment
      resources: [5], // Quality Inspector
      work: 40 // 5 days * 8 hours
    },
    { 
      TaskID: 7, 
      TaskName: "SUB-005 - Excavation Plan", 
      ProjectId: 2,
      StartDate: new Date("02/10/2024"), 
      EndDate: new Date("02/17/2024"), 
      Duration: 5, 
      Progress: 35, 
      SubmittalNumber: "SUB-005",
      ContractSection: "02000",
      Status: "Pending Review",
      Priority: "High",
      Category: "Drawing",
      ParentId: 5,
      Predecessor: "6",
      // Resource assignment
      resources: [2], // Structural Engineer
      work: 40 // 5 days * 8 hours
    },
    { 
      TaskID: 8, 
      TaskName: "SUB-006 - Utility Relocation Plan", 
      ProjectId: 2,
      StartDate: new Date("02/20/2024"), 
      EndDate: new Date("03/01/2024"), 
      Duration: 8, 
      Progress: 20, 
      SubmittalNumber: "SUB-006",
      ContractSection: "02000",
      Status: "Not Started",
      Priority: "Medium",
      Category: "Drawing",
      ParentId: 5,
      Predecessor: "7",
      // Resource assignment
      resources: [4], // Electrical Engineer
      work: 64 // 8 days * 8 hours
    },
    { 
      TaskID: 9, 
      TaskName: "Section 3 - Concrete", 
      ProjectId: 3,
      StartDate: new Date("02/15/2024"), 
      EndDate: new Date("04/15/2024"), 
      Duration: 44, 
      Progress: 15, 
      ContractSection: "03000",
      SectionName: "Concrete",
      Status: "In Progress",
      Priority: "High"
    },
    { 
      TaskID: 10, 
      TaskName: "SUB-007 - Concrete Mix Design", 
      ProjectId: 3,
      StartDate: new Date("02/15/2024"), 
      EndDate: new Date("02/22/2024"), 
      Duration: 5, 
      Progress: 40, 
      SubmittalNumber: "SUB-007",
      ContractSection: "03000",
      Status: "Under Review",
      Priority: "High",
      Category: "Material",
      ParentId: 9,
      Predecessor: "8"
    },
    { 
      TaskID: 11, 
      TaskName: "SUB-008 - Steel Reinforcement Schedule", 
      ProjectId: 3,
      StartDate: new Date("02/25/2024"), 
      EndDate: new Date("03/04/2024"), 
      Duration: 7, 
      Progress: 25, 
      SubmittalNumber: "SUB-008",
      ContractSection: "03000",
      Status: "Pending Review",
      Priority: "High",
      Category: "Drawing",
      ParentId: 9,
      Predecessor: "10"
    },
    { 
      TaskID: 12, 
      TaskName: "SUB-009 - Concrete Test Results", 
      ProjectId: 3,
      StartDate: new Date("03/10/2024"), 
      EndDate: new Date("03/17/2024"), 
      Duration: 5, 
      Progress: 10, 
      SubmittalNumber: "SUB-009",
      ContractSection: "03000",
      Status: "Not Started",
      Priority: "Medium",
      Category: "Test Report",
      ParentId: 9,
      Predecessor: "11"
    },
    { 
      TaskID: 13, 
      TaskName: "Section 4 - Masonry", 
      ProjectId: 1,
      StartDate: new Date("03/01/2024"), 
      EndDate: new Date("04/30/2024"), 
      Duration: 44, 
      Progress: 5, 
      ContractSection: "04000",
      SectionName: "Masonry",
      Status: "Not Started",
      Priority: "Medium"
    },
    { 
      TaskID: 14, 
      TaskName: "SUB-010 - Masonry Samples", 
      ProjectId: 1,
      StartDate: new Date("03/01/2024"), 
      EndDate: new Date("03/08/2024"), 
      Duration: 5, 
      Progress: 0, 
      SubmittalNumber: "SUB-010",
      ContractSection: "04000",
      Status: "Not Started",
      Priority: "Medium",
      Category: "Sample",
      ParentId: 13,
      Predecessor: "12"
    },
    { 
      TaskID: 15, 
      TaskName: "SUB-011 - Mortar Mix Design", 
      ProjectId: 1,
      StartDate: new Date("03/15/2024"), 
      EndDate: new Date("03/22/2024"), 
      Duration: 5, 
      Progress: 0, 
      SubmittalNumber: "SUB-011",
      ContractSection: "04000",
      Status: "Not Started",
      Priority: "Medium",
      Category: "Material",
      ParentId: 13,
      Predecessor: "14"
    }
  ];

  // Filter schedule data by projectId
  const filteredScheduleData = projectId 
    ? submittalScheduleData.filter(task => task.ProjectId === projectId)
    : submittalScheduleData;

  const taskFields = {
    id: 'TaskID',
    name: 'TaskName',
    startDate: 'StartDate',
    endDate: 'EndDate',
    duration: 'Duration',
    progress: 'Progress',
    dependency: 'Predecessor',
    parentID: 'ParentId',
    baselineStartDate: 'BaselineStartDate',
    baselineEndDate: 'BaselineEndDate',
    baselineDuration: 'BaselineDuration',
    work: 'work',
    resourceInfo: 'resources'
  };

  const resourceFields = {
    id: 'resourceId',
    name: 'resourceName',
    unit: 'unit'
  };

  const labelSettings = {
    leftLabel: 'TaskName'
  };

  const splitterSettings = {
    columnIndex: 2
  };

  const editSettings = {
    allowAdding: true,
    allowEditing: true,
    allowDeleting: true,
    allowTaskbarEditing: true,
    mode: 'Auto'
  };

  const cellEdit = (args) => {
    // Make work field read-only since it's calculated from submittal documents
    if (args?.column?.field === 'work') {
      args.cancel = true;
    }
  };

  // Audit fields (read-only in edit dialog): Last Modified, Modified By
  const AUDIT_FIELDS = ['LastModified', 'ModifiedBy'];
  // Omit Dependency tab to avoid Syncfusion bug: renderPredecessorTab sets .edit on undefined
  const editDialogFields = [
    { type: 'General', headerText: 'General', fields: ['TaskID', 'TaskName', 'StartDate', 'EndDate', 'Duration', 'Progress'] },
    { type: 'Resources', headerText: 'Resources', fields: ['resources'] },
    {
      type: 'Custom',
      headerText: 'Custom Columns',
      fields: ['ProjectId', 'ContractSection', 'SubmittalNumber', 'Status', 'LastModified', 'ModifiedBy', 'ChangeReason']
    }
  ];
  const actionComplete = (args) => {
    if (args.requestType === 'openEditDialog') {
      setTimeout(() => {
        const dialog = document.querySelector('.e-gantt-dialog, [id*="gantt"][id*="dialog"]');
        AUDIT_FIELDS.forEach((field) => {
          const el =
            document.getElementById(`SubmittalScheduleGantt_${field}`) ||
            document.getElementById(`Editing${field}`) ||
            (dialog?.querySelector(`[id$="_${field}"], [id$="-${field}"]`) ?? null);
          if (el) {
            const inst = el.ej2_instances?.[0];
            if (inst) inst.enabled = false;
            else {
              const input = el.querySelector?.('input') || (el.tagName === 'INPUT' ? el : null);
              if (input) {
                input.readOnly = true;
                input.disabled = true;
              }
            }
          }
        });
      }, 0);
    }
  };

  const toolbar = ['Add', 'Edit', 'Update', 'Delete', 'Cancel', 'ExpandAll', 'CollapseAll'];

  const projectStartDate = new Date('01/01/2024');
  const projectEndDate = new Date('03/31/2024');

  return (
    <div className='control-pane'>
      <div className='control-section'>
            <GanttComponent 
              id='SubmittalScheduleGantt' 
              dataSource={filteredScheduleData} 
              taskFields={taskFields} 
              resourceFields={resourceFields}
              resources={resources}
              splitterSettings={splitterSettings} 
              labelSettings={labelSettings} 
              height='100%' 
              taskbarHeight={25} 
              rowHeight={46}
              renderBaseline={true}
              baselineColor='rgba(255, 107, 107, 0.6)'
              projectStartDate={projectStartDate} 
              projectEndDate={projectEndDate}
              allowSorting={true}
              allowFiltering={true}
              allowResizing={true}
              enableVirtualization={false}
              editSettings={editSettings}
              toolbar={toolbar}
              treeColumnIndex={1}
              workUnit="Hour"
              cellEdit={cellEdit}
              editDialogFields={editDialogFields}
              actionComplete={actionComplete}
            >
          <ColumnsDirective>
            <ColumnDirective field='TaskID' width='80' />
            <ColumnDirective field='TaskName' headerText='Task Name' width='250' clipMode='EllipsisWithTooltip' />
            <ColumnDirective field='ProjectId' headerText='Project ID' width='100' />
            <ColumnDirective field='resources' headerText='Resources' width='150' />
            <ColumnDirective field='work' headerText='Work (Hours)*' width='120' allowEditing={false} />
            <ColumnDirective field='BaselineStartDate' headerText='Baseline Start' width='120' />
            <ColumnDirective field='BaselineEndDate' headerText='Baseline End' width='120' />
            <ColumnDirective field='StartDate' headerText='Replanned Start' width='120' />
            <ColumnDirective field='EndDate' headerText='Replanned End' width='120' />
            <ColumnDirective field='Duration' headerText='Duration' width='100' />
            <ColumnDirective field='Progress' headerText='Progress' width='100' />
            <ColumnDirective field='Predecessor' headerText='Dependencies' width='120' />
            <ColumnDirective field='ContractSection' headerText='Contract Section' width='120' />
            <ColumnDirective field='SubmittalNumber' headerText='Submittal #' width='120' />
            <ColumnDirective field='Status' headerText='Status' width='120' />
            <ColumnDirective field='LastModified' headerText='Last Modified' width='120' />
            <ColumnDirective field='ModifiedBy' headerText='Modified By' width='120' />
            <ColumnDirective field='ChangeReason' headerText='Change Reason' width='200' />
          </ColumnsDirective>
          <Inject services={[Selection, Edit, Toolbar, Filter, Sort, Resize, DayMarkers]} />
        </GanttComponent>
        <div style={{ marginTop: '10px', fontSize: '12px', color: '#666' }}>
          <p><strong>Note:</strong> Work hours marked with * are calculated automatically as the sum of work hours from associated submittal documents. These values cannot be edited directly in the schedule.</p>
        </div>
      </div>
    </div>
  );
}

export default Schedule;

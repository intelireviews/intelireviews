import React, { useState, useEffect } from 'react';
import { GanttComponent, Inject, Selection, DayMarkers, Toolbar, Edit, Filter, Sort, Resize } from '@syncfusion/ej2-react-gantt';
import { DatePickerComponent } from '@syncfusion/ej2-react-calendars';
import { useTimeControlFilter } from '../context/TimeControlFilterContext';

function Capacity({ projectId }) {
  const { excludedUserEmails } = useTimeControlFilter();
  const [startDate, setStartDate] = useState(new Date('2024-01-01'));
  const [endDate, setEndDate] = useState(new Date('2024-12-31'));
  const [capacityData, setCapacityData] = useState([]);
  const [resources, setResources] = useState([]);

  // Generate capacity data for Gantt chart
  useEffect(() => {
    generateCapacityData();
  }, [startDate, endDate, excludedUserEmails]);

  const generateCapacityData = () => {
    // Sample team members - in real app this would come from a users/team API
    const allTeamMembers = [
      { resourceId: 1, resourceName: 'John Smith', role: 'Project Manager', email: 'john.smith@example.com' },
      { resourceId: 2, resourceName: 'Jane Doe', role: 'Structural Engineer', email: 'jane.doe@example.com' },
      { resourceId: 3, resourceName: 'Mike Brown', role: 'HVAC Engineer', email: 'mike.brown@example.com' },
      { resourceId: 4, resourceName: 'Sarah Wilson', role: 'Electrical Engineer', email: 'sarah.wilson@example.com' },
      { resourceId: 5, resourceName: 'David Lee', role: 'Quality Inspector', email: 'david.lee@example.com' },
      { resourceId: 6, resourceName: 'Lisa Chen', role: 'Safety Officer', email: 'lisa.chen@example.com' },
      { resourceId: 7, resourceName: 'Tom Anderson', role: 'Site Supervisor', email: 'tom.anderson@example.com' },
      { resourceId: 8, resourceName: 'Mark Taylor', role: 'Materials Coordinator', email: 'mark.taylor@example.com' }
    ];

    const excludedSet = excludedUserEmails && excludedUserEmails.length > 0
      ? new Set(excludedUserEmails.map(e => String(e).toLowerCase()))
      : null;
    const teamMembers = excludedSet
      ? allTeamMembers.filter(m => !excludedSet.has(String(m.email || '').toLowerCase()))
      : allTeamMembers;

    setResources(teamMembers);

    // Sample Project Tasks data - in real app this would come from Tasks API
    const projectTasks = [
      {
        TaskType: 'Shop Support',
        AssignedTo: 'John Smith',
        BaselineStartDate: '2024-01-15',
        BaselineFinishDate: '2024-02-15',
        CurrentStartDate: '2024-01-15',
        CurrentFinishDate: '2024-02-20',
        PlannedHours: 80,
        CurrentHours: 85
      },
      {
        TaskType: 'Site Support',
        AssignedTo: 'Jane Doe',
        BaselineStartDate: '2024-02-01',
        BaselineFinishDate: '2024-03-01',
        CurrentStartDate: '2024-02-01',
        CurrentFinishDate: '2024-03-05',
        PlannedHours: 120,
        CurrentHours: 110
      },
      {
        TaskType: 'As-built',
        AssignedTo: 'Mike Brown',
        BaselineStartDate: '2024-03-01',
        BaselineFinishDate: '2024-04-01',
        CurrentStartDate: '2024-03-01',
        CurrentFinishDate: '2024-04-01',
        PlannedHours: 60,
        CurrentHours: 65
      }
    ];

    // Sample Documents data - in real app this would come from Documents API
    const documents = [
      {
        DocNumber: 'DOC-001',
        DocTitle: 'Structural Drawings',
        AssignedTo: 'Jane Doe',
        PlannedHours: 40,
        BaselineStartDate: '2024-01-20',
        BaselineFinishDate: '2024-02-10',
        ActualStartDate: '2024-01-20',
        ActualFinishDate: '2024-02-12'
      },
      {
        DocNumber: 'DOC-002',
        DocTitle: 'HVAC Specifications',
        AssignedTo: 'Mike Brown',
        PlannedHours: 30,
        BaselineStartDate: '2024-02-01',
        BaselineFinishDate: '2024-02-20',
        ActualStartDate: '2024-02-01',
        ActualFinishDate: '2024-02-18'
      }
    ];

    // Sample actual hours from external reporting system - in real app this would come from time tracking API
    const actualHours = {
      'John Smith': {
        '2024-01': 75,
        '2024-02': 85,
        '2024-03': 90
      },
      'Jane Doe': {
        '2024-01': 35,
        '2024-02': 110,
        '2024-03': 95
      },
      'Mike Brown': {
        '2024-01': 20,
        '2024-02': 45,
        '2024-03': 65
      }
    };

    // Calculate monthly capacity for each team member
    const tasks = [];
    let taskId = 1;

    teamMembers.forEach(member => {
      const currentDate = new Date(startDate);
      const endDateObj = new Date(endDate);
      
      // Generate monthly capacity blocks
      while (currentDate < endDateObj) {
        const monthStart = new Date(currentDate);
        const monthEnd = new Date(currentDate);
        monthEnd.setMonth(monthEnd.getMonth() + 1);
        
        const monthKey = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}`;
        
        // Calculate planned hours from Project Tasks and Documents
        let plannedHours = 0;
        
        // Add hours from Project Tasks
        projectTasks.forEach(task => {
          if (task.AssignedTo === member.resourceName) {
            const taskStart = new Date(task.CurrentStartDate);
            const taskEnd = new Date(task.CurrentFinishDate);
            
            // Check if task overlaps with this month
            if (taskStart < monthEnd && taskEnd > monthStart) {
              // Calculate proportion of task hours for this month
              const overlapStart = new Date(Math.max(taskStart.getTime(), monthStart.getTime()));
              const overlapEnd = new Date(Math.min(taskEnd.getTime(), monthEnd.getTime()));
              const overlapDays = Math.ceil((overlapEnd - overlapStart) / (1000 * 60 * 60 * 24));
              const totalTaskDays = Math.ceil((taskEnd - taskStart) / (1000 * 60 * 60 * 24));
              const proportion = overlapDays / totalTaskDays;
              plannedHours += Math.round(task.CurrentHours * proportion);
            }
          }
        });
        
        // Add hours from Documents
        documents.forEach(doc => {
          if (doc.AssignedTo === member.resourceName) {
            const docStart = new Date(doc.ActualStartDate);
            const docEnd = new Date(doc.ActualFinishDate);
            
            // Check if document overlaps with this month
            if (docStart < monthEnd && docEnd > monthStart) {
              // Calculate proportion of document hours for this month
              const overlapStart = new Date(Math.max(docStart.getTime(), monthStart.getTime()));
              const overlapEnd = new Date(Math.min(docEnd.getTime(), monthEnd.getTime()));
              const overlapDays = Math.ceil((overlapEnd - overlapStart) / (1000 * 60 * 60 * 24));
              const totalDocDays = Math.ceil((docEnd - docStart) / (1000 * 60 * 60 * 24));
              const proportion = overlapDays / totalDocDays;
              plannedHours += Math.round(doc.PlannedHours * proportion);
            }
          }
        });
        
        // Get actual hours from external reporting system
        const actualHoursForMonth = actualHours[member.resourceName]?.[monthKey] || 0;
        
        // Calculate capacity percentage and status
        const capacityPercentage = Math.round((plannedHours / 160) * 100);
        const utilization = Math.round((actualHoursForMonth / 160) * 100);
        const progress = plannedHours > 0 ? Math.min(100, Math.round((actualHoursForMonth / plannedHours) * 100)) : 0;
        
        let status = 'Optimal';
        if (actualHoursForMonth > plannedHours * 1.1) status = 'Overallocated';
        else if (actualHoursForMonth < plannedHours * 0.8) status = 'Underutilized';
        
        tasks.push({
          TaskID: taskId++,
          TaskName: `${currentDate.toLocaleString('default', { month: 'long', year: 'numeric' })} - ${member.resourceName}`,
          StartDate: monthStart,
          EndDate: monthEnd,
          Duration: Math.ceil((monthEnd - monthStart) / (1000 * 60 * 60 * 24)),
          Progress: progress,
          resourceId: member.resourceId,
          PlannedHours: plannedHours,
          ActualHours: actualHoursForMonth,
          CapacityPercentage: capacityPercentage,
          Utilization: utilization,
          Status: status,
          Source: plannedHours > 0 ? 'Project Tasks + Documents' : 'No assignments'
        });
        
        currentDate.setMonth(currentDate.getMonth() + 1);
      }
    });

    setCapacityData(tasks);
  };

  const taskFields = {
    id: 'TaskID',
    name: 'TaskName',
    startDate: 'StartDate',
    endDate: 'EndDate',
    duration: 'Duration',
    progress: 'Progress',
    resourceInfo: 'resourceId'
  };

  const resourceFields = {
    id: 'resourceId',
    name: 'resourceName'
  };

  const labelSettings = {
    leftLabel: 'TaskName'
  };

  const splitterSettings = {
    columnIndex: 2
  };

  const editSettings = {
    allowAdding: false,
    allowEditing: false,
    allowDeleting: false,
    allowTaskbarEditing: false,
    mode: 'Auto'
  };

  const toolbar = ['ExpandAll', 'CollapseAll'];

  return (
    <div className='control-pane'>
      <div className='control-section'>
        {/* Date Period Selector */}
        <div className="capacity-controls" style={{ marginBottom: '20px', padding: '15px', background: '#f8f9fa', border: '1px solid #e9ecef', borderRadius: '4px' }}>
          <h3 style={{ margin: '0 0 15px 0', fontSize: '16px', color: '#495057' }}>Resource Capacity Planning</h3>
          {excludedUserEmails && excludedUserEmails.length > 0 && (
            <div style={{ marginBottom: '12px', fontSize: '13px', color: '#666' }}>
              Showing {resources.length} user{resources.length !== 1 ? 's' : ''} ({excludedUserEmails.length} excluded from Time Control)
            </div>
          )}
          <div style={{ display: 'flex', gap: '20px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
              <label style={{ fontSize: '14px', fontWeight: '500', color: '#495057' }}>Start Date:</label>
              <DatePickerComponent
                value={startDate}
                change={(e) => setStartDate(e.value)}
                format="MMM dd, yyyy"
                placeholder="Select start date"
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
              <label style={{ fontSize: '14px', fontWeight: '500', color: '#495057' }}>End Date:</label>
              <DatePickerComponent
                value={endDate}
                change={(e) => setEndDate(e.value)}
                format="MMM dd, yyyy"
                placeholder="Select end date"
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
              <label style={{ fontSize: '14px', fontWeight: '500', color: '#495057' }}>Period:</label>
              <div style={{ padding: '8px 12px', background: '#e9ecef', borderRadius: '4px', fontSize: '14px', color: '#495057' }}>
                {Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24 * 30))} months
              </div>
            </div>
          </div>
        </div>

        {/* Capacity Gantt Chart */}
        <GanttComponent 
          dataSource={capacityData} 
          resources={resources}
          resourceFields={resourceFields}
          taskFields={taskFields}
          labelSettings={labelSettings}
          splitterSettings={splitterSettings}
          height='100%' 
          allowSorting={true}
          allowFiltering={true}
          allowResizing={true}
          editSettings={editSettings}
          toolbar={toolbar}
          projectStartDate={startDate}
          projectEndDate={endDate}
          viewType="ResourceView"
          enableVirtualization={false}
          allowSelection={true}
        >
          <Inject services={[Selection, DayMarkers, Toolbar, Edit, Filter, Sort, Resize]} />
        </GanttComponent>
        
        {/* Legend */}
        <div style={{ marginTop: '10px', fontSize: '12px', color: '#666' }}>
          <p><strong>Legend:</strong> Each bar represents monthly capacity calculated from Project Tasks and Documents assigned to each team member.</p>
          <p><strong>Planned Hours:</strong> Calculated from Project Tasks (Current Hours) + Documents (Planned Hours) based on date overlaps</p>
          <p><strong>Actual Hours:</strong> From external time reporting system</p>
          <p><strong>Status:</strong> Green = Optimal (80-110%), Orange = Underutilized (&lt;80%), Red = Overallocated (&gt;110%)</p>
        </div>
      </div>
    </div>
  );
}

export default Capacity;

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { GanttComponent, Inject, Selection, ColumnsDirective, ColumnDirective, Edit, Toolbar, Filter, Sort, Resize, DayMarkers } from '@syncfusion/ej2-react-gantt';
import { DatePickerComponent } from '@syncfusion/ej2-react-calendars';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import { toWeekdayDate, toWeekdayISO } from '../utils/dateUtils';

class GanttErrorBoundary extends React.Component {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    // Prevent app crash; parent can remount via onReload
  }
  render() {
    if (this.state.hasError) {
      const onReload = this.props.onReload;
      return (
        <div style={{ padding: '24px', textAlign: 'center', backgroundColor: '#fff8e1', borderRadius: 8, border: '1px solid #ffc107' }}>
          <p style={{ margin: '0 0 12px', color: '#333' }}>The schedule view encountered an error.</p>
          <button type="button" onClick={() => onReload && onReload()} style={{ padding: '8px 16px', cursor: 'pointer' }}>
            Reload schedule
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const TASKS_API = `${API_BASE_URL}/api/tasks`;
const DOCUMENTS_API = `${API_BASE_URL}/api/documents`;
const SUBMITTALS_API = `${API_BASE_URL}/api/submittals`;
const DESIGN_REVIEWS_API = `${API_BASE_URL}/api/design-reviews`;
const SCHEDULE_LINKS_API = `${API_BASE_URL}/api/schedule/task-submittal-links`;
const CONTRACT_SECTIONS_API = `${API_BASE_URL}/api/contract-sections`;
const FUNCTIONS_API = `${API_BASE_URL}/api/functions`;

// Same placeholder resources as current schedule (assignable later)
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

function parseDate(val) {
  if (val == null) return null;
  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d;
}

function daysBetween(start, end) {
  if (!start || !end) return 0;
  const ms = end.getTime() - start.getTime();
  return Math.max(0, Math.ceil(ms / (24 * 60 * 60 * 1000)));
}

function toISODate(date) {
  if (!date) return null;
  const d = date instanceof Date ? date : new Date(date);
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

const DEFAULT_REPLANNED_COLOR = '#4a90d9';
const DEFAULT_BASELINE_COLOR = 'rgba(255, 107, 107, 0.8)';
const DESIGN_REVIEW_COLOR = '#2e7d32';

function ScheduleUnified({ projectId, project }) {
  const replannedColor = (project?.ScheduleReplannedColor?.trim() || DEFAULT_REPLANNED_COLOR);
  const baselineColor = (project?.ScheduleBaselineColor?.trim() || DEFAULT_BASELINE_COLOR);
  const [tasks, setTasks] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [submittals, setSubmittals] = useState([]);
  const [designReviews, setDesignReviews] = useState([]);
  const [links, setLinks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [viewFilter, setViewFilter] = useState('all'); // 'all' | 'documents' | 'submittals' | 'designReviews' | 'documentsFollowSubmittals'
  const [contractSectionGroup, setContractSectionGroup] = useState(''); // grouping dropdown: '' = All, or SectionName (submittals only)
  const [groupByContractSection, setGroupByContractSection] = useState(false); // when true and section !== All, show section as parent with submittals as children
  const [filterFunctionId, setFilterFunctionId] = useState(''); // filter: '' = All, or function Id to show only that function's tasks/submittals
  const [contractSections, setContractSections] = useState([]);
  const [functions, setFunctions] = useState([]);
  const [notification, setNotification] = useState(null);
  const [scheduleRangeStart, setScheduleRangeStart] = useState(null); // user-selected start (ISO string or null)
  const [scheduleRangeEnd, setScheduleRangeEnd] = useState(null);   // user-selected end (ISO string or null)
  const [ganttKey, setGanttKey] = useState(0); // bump to remount Gantt after error boundary catch
  const taskIdToSourceRef = useRef({});
  const ganttRef = useRef(null);

  const fetchData = useCallback(async () => {
    if (!projectId) {
      setTasks([]);
      setDocuments([]);
      setSubmittals([]);
      setDesignReviews([]);
      setLinks([]);
      setContractSections([]);
      setFunctions([]);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const headers = await getAuthHeaders();
      const [tasksRes, documentsRes, submittalsRes, designReviewsRes, linksRes, sectionsRes, functionsRes] = await Promise.all([
        fetch(`${TASKS_API}?projectId=${projectId}&scheduleRelevant=1`, { headers }),
        fetch(`${DOCUMENTS_API}?projectId=${projectId}`, { headers }),
        fetch(`${SUBMITTALS_API}?projectId=${projectId}`, { headers }),
        fetch(`${DESIGN_REVIEWS_API}?projectId=${projectId}`, { headers }),
        fetch(`${SCHEDULE_LINKS_API}?projectId=${projectId}`, { headers }),
        fetch(`${CONTRACT_SECTIONS_API}?projectId=${projectId}`, { headers }),
        fetch(`${FUNCTIONS_API}?projectId=${projectId}`, { headers })
      ]);
      if (!tasksRes.ok) throw new Error(`Tasks: ${tasksRes.status}`);
      if (!documentsRes.ok) throw new Error(`Documents: ${documentsRes.status}`);
      if (!submittalsRes.ok) throw new Error(`Submittals: ${submittalsRes.status}`);
      if (!designReviewsRes.ok) throw new Error(`Design reviews: ${designReviewsRes.status}`);
      const [tasksData, documentsData, submittalsData, designReviewsData, linksData, sectionsData, functionsData] = await Promise.all([
        tasksRes.json(),
        documentsRes.json(),
        submittalsRes.json(),
        designReviewsRes.json(),
        linksRes.ok ? linksRes.json() : Promise.resolve([]),
        sectionsRes.ok ? sectionsRes.json() : Promise.resolve([]),
        functionsRes.ok ? functionsRes.json() : Promise.resolve([])
      ]);
      setTasks(Array.isArray(tasksData) ? tasksData : []);
      setDocuments(Array.isArray(documentsData) ? documentsData : []);
      setSubmittals(Array.isArray(submittalsData) ? submittalsData : []);
      setDesignReviews(Array.isArray(designReviewsData) ? designReviewsData : []);
      setLinks(Array.isArray(linksData) ? linksData : []);
      setContractSections(Array.isArray(sectionsData) ? sectionsData : []);
      setFunctions(Array.isArray(functionsData) ? functionsData : []);
    } catch (err) {
      setError(err.message);
      setTasks([]);
      setDocuments([]);
      setSubmittals([]);
      setDesignReviews([]);
      setLinks([]);
      setContractSections([]);
      setFunctions([]);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const taskIdsWithLinks = React.useMemo(() => {
    const set = new Set();
    links.forEach(({ taskId }) => set.add(taskId));
    return set;
  }, [links]);

  const submittalIdsWithLinks = React.useMemo(() => {
    const set = new Set();
    links.forEach(({ submittalItemId }) => set.add(submittalItemId));
    return set;
  }, [links]);

  const linkMap = React.useMemo(() => {
    const byTask = new Map();
    links.forEach(({ taskId, submittalItemId }) => {
      if (!byTask.has(taskId)) byTask.set(taskId, []);
      byTask.get(taskId).push(submittalItemId);
    });
    return byTask;
  }, [links]);

  const ganttRows = React.useMemo(() => {
    const rows = [];
    let taskIdSeq = 1;
    const taskIdToGanttId = new Map(); // for links: task-submittal (documents inherit task links via TaskId)
    const documentIdToGanttId = new Map();
    const submittalIdToGanttId = new Map();

    // Documents (with dates) - primary schedule entities for engineering
    documents.forEach((d) => {
      const start = parseDate(d.CurrentStartDate || d.BaselineStartDate);
      const end = parseDate(d.CurrentFinishDate || d.BaselineFinishDate);
      if (!start && !end) return; // skip docs with no dates
      const startDate = toWeekdayDate(start || end || new Date()) || new Date();
      const endDate = toWeekdayDate(end || start || new Date()) || new Date();
      const duration = daysBetween(startDate, endDate) || 1;
      const work = d.PlannedHours != null ? Number(d.PlannedHours) : null;
      const taskName = [d.DocNumber, d.RevInternal, d.DocTitle].filter(Boolean).join(' - ') || `Doc ${d.Id}`;
      const ganttId = taskIdSeq++;
      documentIdToGanttId.set(d.Id, ganttId);
      if (d.TaskId) taskIdToGanttId.set(d.TaskId, ganttId); // for links: doc's task
      rows.push({
        TaskID: ganttId,
        TaskName: taskName,
        ProjectId: d.ProjectId,
        StartDate: startDate,
        EndDate: endDate,
        Duration: duration,
        Progress: 0,
        Predecessor: '',
        ParentId: null,
        resources: [],
        work: work,
        BaselineStartDate: parseDate(d.BaselineStartDate),
        BaselineEndDate: parseDate(d.BaselineFinishDate),
        BaselineDuration: daysBetween(parseDate(d.BaselineStartDate), parseDate(d.BaselineFinishDate)) || null,
        ContractSection: null,
        SubmittalNumber: null,
        Status: d.DocumentStatus || null,
        Priority: null,
        Category: null,
        FunctionId: null,
        FunctionName: null,
        LastModified: d.ModifiedDate ? parseDate(d.ModifiedDate) : null,
        ModifiedBy: d.ModifiedBy || null,
        ChangeReason: null,
        Type: 'Document',
        SourceType: 'Document',
        SourceId: d.Id,
        TaskId: d.TaskId,
        FunctionId: (() => {
          if (d.TaskId) {
            const linkedTask = tasks.find((t) => t.Id === d.TaskId);
            return linkedTask?.FunctionId != null ? linkedTask.FunctionId : null;
          }
          return null;
        })()
      });
    });

    const submittalGanttIdStart = taskIdSeq;
    submittals.forEach((si, idx) => {
      const requiredDate = parseDate(si.ActualRequiredDate || si.BaselineRequiredDate);
      const reviewDue = parseDate(si.ReviewDueDate);
      const endDate = toWeekdayDate(requiredDate || reviewDue || new Date()) || new Date();
      const startDate = new Date(endDate.getTime());
      const ganttId = submittalGanttIdStart + idx;
      submittalIdToGanttId.set(si.Id, ganttId);
      const baselineEnd = toWeekdayDate(parseDate(si.BaselineRequiredDate)) || parseDate(si.BaselineRequiredDate);
      rows.push({
        TaskID: ganttId,
        TaskName: (si.SubmittalNumber || '') + (si.Description ? ` - ${si.Description}` : ''),
        ProjectId: si.ProjectId,
        StartDate: startDate,
        EndDate: endDate,
        Duration: 0,
        Progress: 0,
        Predecessor: '',
        ParentId: null,
        resources: [],
        work: null,
        BaselineStartDate: baselineEnd,
        BaselineEndDate: baselineEnd,
        BaselineDuration: 0,
        ContractSection: si.ContractSection,
        SubmittalNumber: si.SubmittalNumber,
        Status: si.SubmittalStatus || si.ReturnStatus || null,
        Priority: si.Priority || null,
        Category: si.SubmittalType || null,
        FunctionId: si.FunctionId != null ? si.FunctionId : null,
        FunctionName: si.FunctionName || null,
        LastModified: si.ModifiedDate ? parseDate(si.ModifiedDate) : null,
        ModifiedBy: si.ModifiedBy || null,
        ChangeReason: null,
        Type: 'Submittal',
        SourceType: 'Submittal',
        SourceId: si.Id
      });
    });
    const designReviewGanttIdStart = submittalGanttIdStart + submittals.length;
    designReviews.forEach((dr, idx) => {
      const dueDate = parseDate(dr.DueDate);
      const milestoneDate = toWeekdayDate(dueDate || new Date()) || new Date();
      const taskName = [dr.ReviewNumber, dr.Title].filter(Boolean).join(' - ') || `Design Review ${dr.Id}`;
      rows.push({
        TaskID: designReviewGanttIdStart + idx,
        TaskName: taskName,
        ProjectId: dr.ProjectId,
        StartDate: milestoneDate,
        EndDate: milestoneDate,
        Duration: 0,
        Progress: 0,
        Predecessor: '',
        ParentId: null,
        resources: [],
        work: null,
        BaselineStartDate: null,
        BaselineEndDate: null,
        BaselineDuration: 0,
        ContractSection: null,
        SubmittalNumber: null,
        Status: dr.Status || null,
        Priority: null,
        Category: dr.ReviewTypeName || null,
        FunctionId: null,
        FunctionName: null,
        LastModified: dr.ModifiedDate ? parseDate(dr.ModifiedDate) : null,
        ModifiedBy: dr.ModifiedBy || null,
        ChangeReason: null,
        Type: 'DesignReview',
        SourceType: 'DesignReview',
        SourceId: dr.Id
      });
    });

    linkMap.forEach((submittalIds, taskId) => {
      const taskGanttId = taskIdToGanttId.get(taskId);
      if (taskGanttId == null) return;
      const predIds = submittalIds
        .map((siId) => submittalIdToGanttId.get(siId))
        .filter((id) => id != null);
      if (predIds.length === 0) return;
      const taskRow = rows.find((r) => r.TaskID === taskGanttId);
      if (taskRow) taskRow.Predecessor = predIds.join(',');
    });

    // Add root row so every task has a parent (avoids Syncfusion Edit.updateParentProgress null.childRecords)
    let minStart = Infinity;
    let maxEnd = 0;
    rows.forEach((r) => {
      if (r.StartDate && r.StartDate.getTime) minStart = Math.min(minStart, r.StartDate.getTime());
      if (r.EndDate && r.EndDate.getTime) maxEnd = Math.max(maxEnd, r.EndDate.getTime());
    });
    const rootStart = minStart !== Infinity ? new Date(minStart) : new Date();
    const rootEnd = maxEnd !== 0 ? new Date(maxEnd) : new Date(rootStart.getTime() + 30 * 24 * 60 * 60 * 1000);
    rows.forEach((r) => { r.ParentId = 0; });
    const root = {
      TaskID: 0,
      TaskName: 'Schedule',
      ProjectId: projectId || null,
      StartDate: rootStart,
      EndDate: rootEnd,
      Duration: daysBetween(rootStart, rootEnd) || 1,
      Progress: 0,
      Predecessor: '',
      ParentId: null,
      resources: [],
      work: null,
      BaselineStartDate: rootStart,
      BaselineEndDate: rootEnd,
      BaselineDuration: null,
      ContractSection: null,
      SubmittalNumber: null,
      Status: null,
      Priority: null,
      Category: null,
      FunctionId: null,
      FunctionName: null,
      LastModified: null,
      ModifiedBy: null,
      ChangeReason: null,
      Type: 'Root',
      SourceType: 'Root',
      SourceId: null
    };
    rows.unshift(root);

    return { rows, taskIdToGanttId, documentIdToGanttId, submittalIdToGanttId };
  }, [documents, tasks, submittals, designReviews, linkMap, projectId]);

  const filteredRows = React.useMemo(() => {
    const { rows } = ganttRows;
    const isRoot = (r) => r.TaskID === 0;
    let filtered;
    if (viewFilter === 'all') filtered = rows;
    else if (viewFilter === 'documents') filtered = rows.filter((r) => isRoot(r) || r.Type === 'Document');
    else if (viewFilter === 'submittals') filtered = rows.filter((r) => isRoot(r) || r.Type === 'Submittal');
    else if (viewFilter === 'designReviews') filtered = rows.filter((r) => isRoot(r) || r.Type === 'DesignReview');
    else if (viewFilter === 'documentsFollowSubmittals') {
      const taskIdsToShow = taskIdsWithLinks;
      const submittalIdsToShow = submittalIdsWithLinks;
      filtered = rows.filter(
        (r) =>
          isRoot(r) ||
          (r.Type === 'Document' && r.TaskId != null && taskIdsToShow.has(r.TaskId)) ||
          (r.Type === 'Submittal' && submittalIdsToShow.has(r.SourceId))
      );
    } else filtered = rows;

    // Contract section grouping (dropdown): only affects submittals – show only submittals in selected section
    if (contractSectionGroup) {
      filtered = filtered.filter(
        (r) =>
          isRoot(r) ||
          r.Type === 'Document' ||
          r.Type === 'DesignReview' ||
          (r.Type === 'Submittal' && (r.ContractSection || '') === contractSectionGroup)
      );
    }

    // Function filter: remove tasks and submittals that don't belong to the selected function
    if (filterFunctionId !== '' && filterFunctionId != null) {
      const fid = Number(filterFunctionId);
      filtered = filtered.filter(
        (r) => isRoot(r) || r.Type === 'DesignReview' || (r.FunctionId != null && r.FunctionId === fid)
      );
    }

    return filtered;
  }, [ganttRows, viewFilter, taskIdsWithLinks, submittalIdsWithLinks, contractSectionGroup, filterFunctionId]);

  // When view is "Submittals only" and "Group by section" is on, build hierarchy: root -> section row(s) -> submittals
  const displayRows = React.useMemo(() => {
    const useGrouping = groupByContractSection && viewFilter === 'submittals';
    if (!useGrouping) return filteredRows;

    const isRoot = (r) => r.TaskID === 0;
    const rootRow = filteredRows.find(isRoot);
    const childRows = filteredRows.filter((r) => !isRoot(r));
    if (!rootRow || childRows.length === 0) return filteredRows;

    // Group submittals by contract section (one parent per section when filter is "All", or single parent when a section is selected)
    const sectionKey = (r) => (r.ContractSection || '').trim() || '(Blank)';
    const groups = new Map();
    childRows.forEach((r) => {
      const key = sectionKey(r);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    });
    const orderedSections = [...groups.keys()].sort((a, b) => (a === '(Blank)' ? 1 : b === '(Blank)' ? -1 : a.localeCompare(b)));

    const out = [rootRow];
    orderedSections.forEach((sectionName, idx) => {
      const sectionChildren = groups.get(sectionName);
      if (!sectionChildren.length) return;
      const sectionTaskId = -1 - idx;
      let minStart = Infinity;
      let maxEnd = 0;
      sectionChildren.forEach((r) => {
        if (r.StartDate && r.StartDate.getTime) minStart = Math.min(minStart, r.StartDate.getTime());
        if (r.EndDate && r.EndDate.getTime) maxEnd = Math.max(maxEnd, r.EndDate.getTime());
      });
      const sectionStart = minStart !== Infinity ? new Date(minStart) : new Date();
      const sectionEnd = maxEnd !== 0 ? new Date(maxEnd) : new Date(sectionStart.getTime() + 24 * 60 * 60 * 1000);
      const sectionRow = {
        TaskID: sectionTaskId,
        TaskName: `⌄ ${sectionName}`,
        ProjectId: rootRow.ProjectId,
        StartDate: sectionStart,
        EndDate: sectionEnd,
        Duration: daysBetween(sectionStart, sectionEnd) || 1,
        Progress: 0,
        Predecessor: '',
        ParentId: 0,
        resources: [],
        work: null,
        BaselineStartDate: null,
        BaselineEndDate: null,
        BaselineDuration: null,
        ContractSection: sectionName === '(Blank)' ? null : sectionName,
        SubmittalNumber: null,
        Status: null,
        Priority: null,
        Category: null,
        FunctionId: null,
        FunctionName: null,
        LastModified: null,
        ModifiedBy: null,
        ChangeReason: null,
        Type: 'Section',
        SourceType: 'Section',
        SourceId: null
      };
      out.push(sectionRow);
      sectionChildren.forEach((r) => out.push({ ...r, ParentId: sectionTaskId }));
    });
    return out;
  }, [filteredRows, groupByContractSection, viewFilter]);

  // Full data range: always span ALL tasks and submittals (ganttRows.rows), so "Use full data range"
  // picks both and view filters only control which rows are shown, not the range extent.
  const { dataStartDate, dataEndDate } = React.useMemo(() => {
    const rows = ganttRows.rows;
    let min = Infinity;
    let max = 0;
    rows.forEach((r) => {
      if (r.StartDate && r.StartDate.getTime && !isNaN(r.StartDate.getTime())) min = Math.min(min, r.StartDate.getTime());
      if (r.EndDate && r.EndDate.getTime && !isNaN(r.EndDate.getTime())) max = Math.max(max, r.EndDate.getTime());
    });
    const start = min === Infinity ? new Date() : new Date(min);
    let end = max === 0 ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000) : new Date(max);
    if (end.getTime() <= start.getTime()) end = new Date(start.getTime() + 30 * 24 * 60 * 60 * 1000);
    return { dataStartDate: start, dataEndDate: end };
  }, [ganttRows]);

  let projectStartDate = scheduleRangeStart ? parseDate(scheduleRangeStart) : dataStartDate;
  let projectEndDate = scheduleRangeEnd ? parseDate(scheduleRangeEnd) : dataEndDate;
  if (projectStartDate && projectEndDate && !isNaN(projectStartDate.getTime()) && !isNaN(projectEndDate.getTime()) && projectEndDate.getTime() < projectStartDate.getTime()) {
    projectEndDate = new Date(projectStartDate.getTime());
  }
  const rangeStart = projectStartDate && !isNaN(projectStartDate.getTime()) ? projectStartDate.getTime() : null;
  const rangeEnd = projectEndDate && !isNaN(projectEndDate.getTime()) ? projectEndDate.getTime() : null;

  const rowsInRange = React.useMemo(() => {
    if (rangeStart == null || rangeEnd == null || rangeEnd < rangeStart) return displayRows;
    return displayRows.filter((r) => {
      if (r.TaskID === 0) return true;
      const s = r.StartDate && r.StartDate.getTime ? r.StartDate.getTime() : null;
      const e = r.EndDate && r.EndDate.getTime ? r.EndDate.getTime() : null;
      if (s == null && e == null) return true;
      if (s != null && e != null) return e >= rangeStart && s <= rangeEnd;
      if (s != null) return s <= rangeEnd;
      return e >= rangeStart;
    });
  }, [displayRows, rangeStart, rangeEnd]);

  useEffect(() => {
    const map = {};
    displayRows.forEach((r) => {
      if (r.TaskID != null && r.TaskID !== 0 && (r.Type === 'Document' || r.Type === 'Submittal')) {
        map[r.TaskID] = { Type: r.Type, SourceId: r.SourceId };
      }
    });
    taskIdToSourceRef.current = map;
  }, [displayRows]);

  useEffect(() => {
    setScheduleRangeStart(null);
    setScheduleRangeEnd(null);
  }, [projectId]);

  // Re-sync Gantt (and its Splitter) with the DOM after data/range change. Defer so panes exist
  // and getPaneDetails does not run with stale refs (avoids Syncfusion getPaneDetails null error).
  useEffect(() => {
    if (!rowsInRange?.length) return;
    const t = setTimeout(() => {
      try {
        if (ganttRef.current?.refresh) ganttRef.current.refresh();
      } catch (_) {}
    }, 50);
    return () => clearTimeout(t);
  }, [rowsInRange.length, rangeStart, rangeEnd]);

  const showNotif = useCallback((message, type) => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 5000);
  }, []);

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

  const labelSettings = { leftLabel: 'TaskName' };
  const splitterSettings = { columnIndex: 2, position: '280px', minimum: '200px' };
  const editSettings = {
    allowAdding: false,
    allowEditing: true,
    allowDeleting: true,
    allowTaskbarEditing: true,
    mode: 'Auto'
  };

  const cellEdit = (args) => {
    if (args?.column?.field === 'work') args.cancel = true;
    if (args?.column?.field === 'Duration' && args?.data?.Type === 'Submittal') args.cancel = true;
  };

  const queryTaskbarInfo = (args) => {
    if (args?.data?.Type === 'Submittal' && args?.taskbarElement) {
      args.taskbarElement.classList.add('e-preventEdit');
    }
    if (args) {
      args.taskbarBgColor = args?.data?.Type === 'DesignReview' ? DESIGN_REVIEW_COLOR : replannedColor;
      args.baselineColor = baselineColor;
      // Zero-duration items (e.g. submittals) render as milestones (diamonds); use same replanned color
      args.milestoneColor = args?.data?.Type === 'DesignReview' ? DESIGN_REVIEW_COLOR : replannedColor;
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
      fields: ['Type', 'ProjectId', 'ContractSection', 'FunctionName', 'SubmittalNumber', 'Status', 'LastModified', 'ModifiedBy', 'ChangeReason']
    }
  ];
  const actionBegin = (args) => {
    const rowType = args?.data?.Type;
    const isSectionRow = args.data && (rowType === 'Section' || (typeof args.data.TaskID === 'number' && args.data.TaskID < 0));
    const isReadOnlyRow = rowType === 'DesignReview' || isSectionRow;
    if (args.requestType === 'delete' && isReadOnlyRow) args.cancel = true;
    if ((args.requestType === 'openEditDialog' || args.requestType === 'beginEdit') && isReadOnlyRow) args.cancel = true;
  };

  const actionComplete = (args) => {
    if (args.requestType === 'openEditDialog') {
      const isSubmittal = args?.data?.Type === 'Submittal';
      const readOnlyFields = [...AUDIT_FIELDS];
      if (isSubmittal) readOnlyFields.push('Duration');
      const disableField = (el) => {
        if (!el) return;
        const inst = el.ej2_instances?.[0];
        if (inst) {
          inst.enabled = false;
          if (inst.readonly !== undefined) inst.readonly = true;
        }
        const input = el.querySelector?.('input') || (el.tagName === 'INPUT' ? el : null);
        if (input) {
          input.readOnly = true;
          input.disabled = true;
        }
        el.querySelectorAll?.('input, button').forEach((n) => {
          n.setAttribute('readonly', 'readonly');
          n.setAttribute('disabled', 'disabled');
        });
      };
      const runDisable = () => {
        const dialog = document.querySelector('.e-gantt-dialog, [id*="gantt"][id*="dialog"]');
        readOnlyFields.forEach((field) => {
          const byId =
            document.getElementById(`UnifiedScheduleGantt_${field}`) ||
            document.getElementById(`Editing${field}`) ||
            document.querySelector(`[id*="gantt"][id*="${field}"]`);
          if (byId) {
            disableField(byId);
          }
          if (dialog) {
            const inDialog = dialog.querySelector(`[id$="_${field}"], [id$="-${field}"], [id*="${field}"]`);
            if (inDialog) disableField(inDialog);
            if (field === 'Duration' && isSubmittal) {
              const rows = dialog.querySelectorAll('.e-tabcontent .e-row, .e-edit-dialog .e-row, .e-dlg-content .e-row');
              rows.forEach((row) => {
                const label = row.querySelector('.e-label, label, [class*="label"]');
                if (label && /duration/i.test((label.textContent || '').trim())) {
                  row.querySelectorAll('input, .e-numerictextbox, .e-input-group').forEach((n) => {
                    disableField(n);
                    n.closest?.('.e-input-group') && disableField(n.closest('.e-input-group'));
                  });
                  row.style.display = 'none';
                }
              });
            }
          }
        });
      };
      setTimeout(runDisable, 0);
      setTimeout(runDisable, 150);
      setTimeout(runDisable, 350);
      return;
    }
    if (args.requestType === 'recordUpdate' || args.requestType === 'save') {
      const modifiedRecord = args.modifiedRecord || args.data;
      if (!modifiedRecord || modifiedRecord.TaskID === 0) return;
      const source = taskIdToSourceRef.current[modifiedRecord.TaskID] || { Type: modifiedRecord.Type, SourceId: modifiedRecord.SourceId };
      if (!source || !source.SourceId) return;
      const startISO = toWeekdayISO(modifiedRecord.StartDate);
      const endISO = toWeekdayISO(modifiedRecord.EndDate);
      if (!startISO || !endISO) return;
      if (source.Type === 'Document') {
        (async () => {
          try {
            const payload = { CurrentStartDate: startISO, CurrentFinishDate: endISO };
            const headers = await getAuthHeaders();
            const res = await fetch(`${DOCUMENTS_API}/${source.SourceId}`, {
              method: 'PATCH',
              headers: { ...headers, 'Content-Type': 'application/json' },
              body: JSON.stringify(payload)
            });
            if (res.ok) {
              showNotif('Document schedule updated.', 'success');
              fetchData();
            } else {
              const errBody = await res.text();
              let msg = errBody;
              try {
                const j = JSON.parse(errBody);
                if (j.error) msg = j.error;
              } catch (_) {}
              showNotif(msg || 'Failed to update document', 'error');
            }
          } catch (err) {
            showNotif(err.message || 'Failed to update document', 'error');
          }
        })();
      } else if (source.Type === 'Submittal') {
        const sub = submittals.find((s) => s.Id === source.SourceId);
        if (!sub) return;
        const requiredDateISO = toWeekdayISO(modifiedRecord.EndDate);
        (async () => {
          try {
            const payload = {
              ProjectId: sub.ProjectId,
              SubmittalNumber: sub.SubmittalNumber || '',
              SubmittalType: sub.SubmittalType || '',
              ItemNumber: sub.ItemNumber || '',
              SubmittalRevision: sub.SubmittalRevision != null ? sub.SubmittalRevision : 0,
              SubmittalStatusId: sub.SubmittalStatusId,
              Description: sub.Description || '',
              ContractSection: sub.ContractSection || '',
              ParagraphName: sub.ParagraphName || '',
              ParagraphDescription: sub.ParagraphDescription || '',
              Priority: sub.Priority || '',
              BaselineRequiredDate: toISODate(sub.BaselineRequiredDate),
              ActualRequiredDate: requiredDateISO,
              SubmittedDate: toISODate(sub.SubmittedDate),
              ReviewDueDate: toISODate(sub.ReviewDueDate),
              Predecessor: sub.Predecessor || '',
              Lag: sub.Lag || '',
              Remarks: sub.Remarks || '',
              HasVariance: !!sub.HasVariance,
              VarianceRemarks: sub.VarianceRemarks || '',
              ReviewIntent: sub.ReviewIntent || '',
              TransmittalNumber: sub.TransmittalNumber || '',
              ReturnStatusId: sub.ReturnStatusId,
              ReturnStatusDate: sub.ReturnStatusDate,
              ReturnStatusBy: sub.ReturnStatusBy || '',
              ReturnStatusComments: sub.ReturnStatusComments || '',
              FunctionId: sub.FunctionId
            };
            const headers = await getAuthHeaders();
            const res = await fetch(`${SUBMITTALS_API}/${source.SourceId}`, {
              method: 'PUT',
              headers: { ...headers, 'Content-Type': 'application/json' },
              body: JSON.stringify(payload)
            });
            if (res.ok) {
              showNotif('Schedule updated.', 'success');
              fetchData();
            } else {
              const errBody = await res.text();
              let msg = errBody;
              try {
                const j = JSON.parse(errBody);
                if (j.error) msg = j.error;
              } catch (_) {}
              showNotif(msg || 'Failed to update submittal date. It may be locked for this status.', 'error');
            }
          } catch (err) {
            showNotif(err.message || 'Failed to update submittal', 'error');
          }
        })();
      }
    }
  };

  const toolbar = ['Add', 'Edit', 'Update', 'Cancel', 'ExpandAll', 'CollapseAll'];

  if (!projectId) {
    return (
      <div className="control-pane">
        <div className="control-section" style={{ padding: '20px' }}>
          <p>Select a project to view the unified schedule.</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="control-pane">
        <div className="control-section" style={{ padding: '20px' }}>
          <p>Loading schedule…</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="control-pane">
        <div className="control-section" style={{ padding: '20px' }}>
          <p style={{ color: '#c00' }}>Error: {error}</p>
        </div>
      </div>
    );
  }

  const formatScheduleDate = (d) => (d && d.toLocaleDateString) ? d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

  const handleResetRange = () => {
    setScheduleRangeStart(null);
    setScheduleRangeEnd(null);
  };

  const scheduleRangeStartDate = scheduleRangeStart != null ? parseDate(scheduleRangeStart) : dataStartDate;
  const scheduleRangeEndDate = scheduleRangeEnd != null ? parseDate(scheduleRangeEnd) : dataEndDate;

  const periodLabel = (() => {
    const s = scheduleRangeStartDate && !isNaN(scheduleRangeStartDate.getTime()) ? scheduleRangeStartDate : null;
    const e = scheduleRangeEndDate && !isNaN(scheduleRangeEndDate.getTime()) ? scheduleRangeEndDate : null;
    if (!s || !e || e < s) return '—';
    const months = (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth());
    if (months <= 0) return '0 months';
    return months === 1 ? '1 month' : `${months} months`;
  })();

  const controlHeight = 36;
  const labelHeight = 20;
  const rowGap = 6;
  const labelStyle = { fontSize: '13px', fontWeight: '500', color: '#495057', marginBottom: '6px', display: 'block' };
  const capacityLabelStyle = { fontSize: '14px', fontWeight: '500', color: '#495057', lineHeight: 1, minHeight: labelHeight };
  const selectStyle = {
    padding: '0 10px',
    minWidth: '160px',
    height: controlHeight,
    boxSizing: 'border-box',
    border: '1px solid #ced4da',
    borderRadius: '4px',
    background: '#fff',
    fontSize: '13px',
    color: '#495057',
    cursor: 'pointer'
  };
  const toolbarBtnStyle = {
    height: controlHeight,
    boxSizing: 'border-box',
    padding: '0 14px',
    border: '1px solid #ced4da',
    borderRadius: '4px',
    background: '#fff',
    fontSize: '13px',
    fontWeight: '500',
    color: '#495057',
    cursor: 'pointer'
  };
  const periodBoxStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '0 12px',
    height: controlHeight,
    boxSizing: 'border-box',
    background: '#e9ecef',
    border: '1px solid #dee2e6',
    borderRadius: '4px',
    fontSize: '14px',
    color: '#495057'
  };
  const controlColumnStyle = { display: 'flex', flexDirection: 'column', gap: rowGap };

  return (
    <div className="control-pane">
      <div className="control-section">
        {/* Dates block — aligned controls with consistent height */}
        <div style={{ marginBottom: '20px', padding: '15px', background: '#f8f9fa', border: '1px solid #e9ecef', borderRadius: '4px' }}>
          <div style={{ display: 'flex', gap: '20px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={controlColumnStyle}>
              <label style={capacityLabelStyle}>Start Date:</label>
              <div style={{ minHeight: controlHeight, display: 'flex', alignItems: 'center' }}>
                <DatePickerComponent
                  value={scheduleRangeStartDate}
                  change={(e) => setScheduleRangeStart(e.value ? toISODate(e.value) : null)}
                  format="MMM dd, yyyy"
                  placeholder="Select start date"
                  cssClass="e-small"
                />
              </div>
            </div>
            <div style={controlColumnStyle}>
              <label style={capacityLabelStyle}>End Date:</label>
              <div style={{ minHeight: controlHeight, display: 'flex', alignItems: 'center' }}>
                <DatePickerComponent
                  value={scheduleRangeEndDate}
                  change={(e) => setScheduleRangeEnd(e.value ? toISODate(e.value) : null)}
                  format="MMM dd, yyyy"
                  placeholder="Select end date"
                  cssClass="e-small"
                />
              </div>
            </div>
            <div style={controlColumnStyle}>
              <label style={capacityLabelStyle}>Period:</label>
              <div style={periodBoxStyle}>
                {periodLabel}
              </div>
            </div>
            <div style={controlColumnStyle}>
              <label style={capacityLabelStyle}> </label>
              <button type="button" onClick={handleResetRange} style={toolbarBtnStyle} title="Reset to full data range">
                Reset range
              </button>
            </div>
            <span style={{ width: '1px', alignSelf: 'stretch', background: '#dee2e6', margin: '0 4px', minHeight: controlHeight + labelHeight + rowGap }} aria-hidden />
            <div style={controlColumnStyle}>
              <label style={capacityLabelStyle}>View</label>
              <select
                value={viewFilter}
                onChange={(e) => setViewFilter(e.target.value)}
                style={selectStyle}
              >
                <option value="all">All (Documents, Submittals & Design Reviews)</option>
                <option value="documents">Documents only</option>
                <option value="submittals">Submittals only</option>
                <option value="designReviews">Design reviews only</option>
                <option value="documentsFollowSubmittals">Documents that follow submittals</option>
              </select>
            </div>
            <div style={controlColumnStyle}>
              <label style={capacityLabelStyle}>Contract section</label>
              <select
                value={contractSectionGroup}
                onChange={(e) => {
                  const value = e.target.value;
                  setContractSectionGroup(value);
                  if (value) setViewFilter('submittals');
                }}
                style={selectStyle}
                title="Filter by contract section (submittals only)"
              >
                <option value="">All</option>
                {[...new Set(contractSections.map((cs) => cs.SectionName).filter(Boolean))].sort().map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </div>
            {viewFilter === 'submittals' && (
              <div style={controlColumnStyle}>
                <label style={capacityLabelStyle}>Group by section</label>
                <div style={{ display: 'flex', alignItems: 'center', minHeight: controlHeight }}>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={groupByContractSection}
                    title="Show contract sections as expandable headers with submittals nested underneath"
                    onClick={() => setGroupByContractSection((v) => !v)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      border: 'none',
                      background: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      fontSize: '13px',
                      color: '#495057'
                    }}
                  >
                  <span
                    style={{
                      position: 'relative',
                      width: 44,
                      height: 24,
                      borderRadius: 12,
                      backgroundColor: groupByContractSection ? '#4a90d9' : '#ced4da',
                      transition: 'background-color 0.2s ease',
                      flexShrink: 0
                    }}
                  >
                    <span
                      style={{
                        position: 'absolute',
                        top: 2,
                        left: groupByContractSection ? 22 : 2,
                        width: 20,
                        height: 20,
                        borderRadius: '50%',
                        backgroundColor: '#fff',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                        transition: 'left 0.2s ease'
                      }}
                    />
                  </span>
                  <span style={{ fontWeight: '500' }}>{groupByContractSection ? 'On' : 'Off'}</span>
                </button>
                </div>
              </div>
            )}
            <div style={controlColumnStyle}>
              <label style={capacityLabelStyle}>Function</label>
              <select
                value={filterFunctionId}
                onChange={(e) => setFilterFunctionId(e.target.value)}
                style={selectStyle}
                title="Show only tasks and submittals for this function"
              >
                <option value="">All</option>
                {functions.filter((f) => f.Status !== 'Inactive').map((f) => (
                  <option key={f.Id} value={String(f.Id)}>{f.FunctionName || `Function ${f.Id}`}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
        {notification && (
          <div style={{
            marginBottom: '12px',
            padding: '10px 14px',
            borderRadius: '6px',
            backgroundColor: notification.type === 'error' ? '#ffebee' : '#e8f5e9',
            color: notification.type === 'error' ? '#c62828' : '#2e7d32',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px'
          }}>
            <span>{notification.message}</span>
            <button type="button" onClick={() => setNotification(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '18px', lineHeight: 1 }} aria-label="Dismiss">&times;</button>
          </div>
        )}
        <div style={{ height: '65vh', minHeight: 480, position: 'relative', border: '1px solid #e9ecef', borderRadius: '6px' }} aria-hidden="false">
          <GanttErrorBoundary key={ganttKey} onReload={() => setGanttKey((k) => k + 1)}>
          <GanttComponent
            ref={ganttRef}
            id="UnifiedScheduleGantt"
            dataSource={rowsInRange}
            taskFields={taskFields}
            resourceFields={resourceFields}
            resources={resources}
            splitterSettings={splitterSettings}
            labelSettings={labelSettings}
            height="100%"
          taskbarHeight={25}
          rowHeight={46}
          renderBaseline={true}
          baselineColor={baselineColor}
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
          queryTaskbarInfo={queryTaskbarInfo}
          editDialogFields={editDialogFields}
          actionBegin={actionBegin}
          actionComplete={actionComplete}
        >
          <ColumnsDirective>
            <ColumnDirective field="TaskID" width="80" />
            <ColumnDirective field="TaskName" headerText="Task Name" width="250" clipMode="EllipsisWithTooltip" />
            <ColumnDirective field="Type" headerText="Type" width="90" />
            <ColumnDirective field="ProjectId" headerText="Project ID" width="100" />
            <ColumnDirective field="resources" headerText="Resources" width="150" />
            <ColumnDirective field="work" headerText="Work (Hours)*" width="120" allowEditing={false} />
            <ColumnDirective field="BaselineStartDate" headerText="Baseline Start" width="120" />
            <ColumnDirective field="BaselineEndDate" headerText="Baseline End" width="120" />
            <ColumnDirective field="StartDate" headerText="Replanned Start" width="120" />
            <ColumnDirective field="EndDate" headerText="Replanned End" width="120" />
            <ColumnDirective field="Duration" headerText="Duration" width="100" />
            <ColumnDirective field="Progress" headerText="Progress" width="100" />
            <ColumnDirective field="Predecessor" headerText="Dependencies" width="120" />
            <ColumnDirective field="ContractSection" headerText="Contract Section" width="120" />
            <ColumnDirective field="FunctionName" headerText="Function" width="120" />
            <ColumnDirective field="SubmittalNumber" headerText="Submittal #" width="120" />
            <ColumnDirective field="Status" headerText="Status" width="120" />
            <ColumnDirective field="LastModified" headerText="Last Modified" width="120" />
            <ColumnDirective field="ModifiedBy" headerText="Modified By" width="120" />
            <ColumnDirective field="ChangeReason" headerText="Change Reason" width="200" />
          </ColumnsDirective>
          <Inject services={[Selection, Edit, Toolbar, Filter, Sort, Resize, DayMarkers]} />
        </GanttComponent>
          </GanttErrorBoundary>
        </div>
        <div style={{ marginTop: '10px', fontSize: '12px', color: '#666' }}>
          <p><strong>Chart:</strong> The main bar is the <strong>replanned</strong> (current) schedule; the red bar is the <strong>baseline</strong> (original plan). Columns show Baseline Start/End and Replanned Start/End.</p>
          <p><strong>Note:</strong> Work hours marked with * are from task hours or will be calculated from submittal documents. Resources and predecessors can be assigned later.</p>
        </div>
      </div>
    </div>
  );
}

export default ScheduleUnified;

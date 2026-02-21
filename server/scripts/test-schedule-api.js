/**
 * Test schedule APIs and data shape used by Unified Schedule.
 * Run from repo root: node server/scripts/test-schedule-api.js
 * Optional: API_PORT=5001 if backend runs on 5001.
 */
const port = process.env.API_PORT || process.env.PORT || 5000;
const BASE = `http://localhost:${port}`;

async function request(method, path) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json', 'x-username': 'test-script' }
  };
  const res = await fetch(`${BASE}${path}`, opts);
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch (_) {}
  return { ok: res.ok, status: res.status, json, text };
}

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

function buildGanttRows(tasks, submittals, links, projectId) {
  const rows = [];
  let taskIdSeq = 1;
  const taskIdToGanttId = new Map();
  const submittalIdToGanttId = new Map();
  const byTask = new Map();
  (links || []).forEach(({ taskId, submittalItemId }) => {
    if (!byTask.has(taskId)) byTask.set(taskId, []);
    byTask.get(taskId).push(submittalItemId);
  });

  (tasks || []).forEach((t) => {
    const start = parseDate(t.CurrentStartDate || t.BaselineStartDate);
    const end = parseDate(t.CurrentFinishDate || t.BaselineFinishDate);
    const startDate = start || end || new Date();
    const endDate = end || start || new Date();
    const duration = daysBetween(startDate, endDate) || 1;
    const work = t.CurrentHours != null ? Number(t.CurrentHours) : (t.BaselineHours != null ? Number(t.BaselineHours) : null);
    const taskName = [t.WBSNumber, t.TaskType, t.Description].filter(Boolean).join(' - ') || `Task ${t.Id}`;
    const ganttId = taskIdSeq++;
    taskIdToGanttId.set(t.Id, ganttId);
    rows.push({
      TaskID: ganttId,
      TaskName: taskName,
      ProjectId: t.ProjectId,
      StartDate: startDate,
      EndDate: endDate,
      Duration: duration,
      Progress: 0,
      Predecessor: '',
      ParentId: null,
      resources: [],
      work: work,
      BaselineStartDate: parseDate(t.BaselineStartDate),
      BaselineEndDate: parseDate(t.BaselineFinishDate),
      BaselineDuration: daysBetween(parseDate(t.BaselineStartDate), parseDate(t.BaselineFinishDate)) || null,
      ContractSection: null,
      SubmittalNumber: null,
      Status: null,
      Type: 'Task',
      SourceId: t.Id
    });
  });

  const submittalGanttIdStart = taskIdSeq;
  (submittals || []).forEach((si, idx) => {
    const requiredDate = parseDate(si.ActualRequiredDate || si.BaselineRequiredDate);
    const endDate = requiredDate || new Date();
    const startDate = requiredDate ? new Date(requiredDate.getTime() - 24 * 60 * 60 * 1000) : endDate;
    const ganttId = submittalGanttIdStart + idx;
    submittalIdToGanttId.set(si.Id, ganttId);
    rows.push({
      TaskID: ganttId,
      TaskName: (si.SubmittalNumber || '') + (si.Description ? ` - ${si.Description}` : ''),
      ProjectId: si.ProjectId,
      StartDate: startDate,
      EndDate: endDate,
      Duration: 1,
      Progress: 0,
      Predecessor: '',
      ParentId: null,
      resources: [],
      work: null,
      BaselineStartDate: parseDate(si.BaselineRequiredDate),
      BaselineEndDate: parseDate(si.BaselineRequiredDate),
      ContractSection: si.ContractSection,
      SubmittalNumber: si.SubmittalNumber,
      Status: si.SubmittalStatus || si.ReturnStatus || null,
      Type: 'Submittal',
      SourceId: si.Id
    });
  });

  byTask.forEach((submittalIds, taskId) => {
    const taskGanttId = taskIdToGanttId.get(taskId);
    if (taskGanttId == null) return;
    const predIds = submittalIds
      .map((siId) => submittalIdToGanttId.get(siId))
      .filter((id) => id != null);
    if (predIds.length === 0) return;
    const taskRow = rows.find((r) => r.TaskID === taskGanttId);
    if (taskRow) taskRow.Predecessor = predIds.join(',');
  });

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
    Type: 'Root',
    SourceId: null
  };
  rows.unshift(root);
  return rows;
}

async function main() {
  const projectId = 1;
  console.log('Schedule API test — projectId=', projectId, 'base=', BASE, '\n');

  const [tasksRes, submittalsRes, linksRes] = await Promise.all([
    request('GET', `/api/tasks?projectId=${projectId}`),
    request('GET', `/api/submittals?projectId=${projectId}`),
    request('GET', `/api/schedule/task-submittal-links?projectId=${projectId}`)
  ]);

  if (!tasksRes.ok) {
    console.error('GET /api/tasks failed:', tasksRes.status, tasksRes.text?.slice(0, 200));
    process.exit(1);
  }
  if (!submittalsRes.ok) {
    console.error('GET /api/submittals failed:', submittalsRes.status, submittalsRes.text?.slice(0, 200));
    process.exit(1);
  }
  if (!linksRes.ok) {
    console.error('GET /api/schedule/task-submittal-links failed:', linksRes.status, linksRes.text?.slice(0, 200));
    process.exit(1);
  }

  const tasks = Array.isArray(tasksRes.json) ? tasksRes.json : [];
  const submittals = Array.isArray(submittalsRes.json) ? submittalsRes.json : [];
  const links = Array.isArray(linksRes.json) ? linksRes.json : [];

  console.log('Tasks:', tasks.length);
  console.log('Submittals:', submittals.length);
  console.log('Task-submittal links:', links.length);

  const rows = buildGanttRows(tasks, submittals, links, projectId);
  console.log('Gantt rows built:', rows.length, '(including root)');

  const hasValidDates = rows.every((r) => {
    const s = r.StartDate && r.StartDate.getTime && !isNaN(r.StartDate.getTime());
    const e = r.EndDate && r.EndDate.getTime && !isNaN(r.EndDate.getTime());
    return s && e;
  });
  if (!hasValidDates) {
    console.error('Some rows have invalid dates');
    process.exit(1);
  }

  const rootRow = rows.find((r) => r.TaskID === 0);
  if (!rootRow || rootRow.ParentId !== null) {
    console.error('Root row missing or wrong ParentId');
    process.exit(1);
  }
  const children = rows.filter((r) => r.TaskID !== 0);
  if (children.some((r) => r.ParentId !== 0)) {
    console.error('Some child has ParentId !== 0');
    process.exit(1);
  }

  console.log('All schedule API and Gantt shape checks passed.');
}

main().catch((err) => {
  console.error('Error:', err.message || err);
  process.exit(1);
});

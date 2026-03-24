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

function buildGanttRows(documents, submittals, links, projectId) {
  const rows = [];
  let taskIdSeq = 1;
  const documentIdToGanttId = new Map();
  const submittalIdToGanttId = new Map();
  const byDocument = new Map();
  (links || []).forEach(({ documentId, submittalItemId }) => {
    if (!byDocument.has(documentId)) byDocument.set(documentId, []);
    byDocument.get(documentId).push(submittalItemId);
  });

  (documents || []).forEach((d) => {
    const start = parseDate(d.CurrentStartDate || d.BaselineStartDate);
    const end = parseDate(d.CurrentFinishDate || d.BaselineFinishDate);
    if (!start && !end) return;
    const startDate = start || end || new Date();
    const endDate = end || start || new Date();
    const duration = daysBetween(startDate, endDate) || 1;
    const work = d.PlannedHours != null ? Number(d.PlannedHours) : null;
    const taskName = [d.DocNumber, d.RevInternal, d.DocTitle].filter(Boolean).join(' - ') || `Doc ${d.Id}`;
    const ganttId = taskIdSeq++;
    documentIdToGanttId.set(d.Id, ganttId);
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
      Type: 'Document',
      SourceId: d.Id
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

  byDocument.forEach((submittalIds, docId) => {
    const docGanttId = documentIdToGanttId.get(docId);
    if (docGanttId == null) return;
    const predIds = submittalIds
      .map((siId) => submittalIdToGanttId.get(siId))
      .filter((id) => id != null);
    if (predIds.length === 0) return;
    const docRow = rows.find((r) => r.TaskID === docGanttId);
    if (docRow) docRow.Predecessor = predIds.join(',');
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

  const [documentsRes, submittalsRes, linksRes] = await Promise.all([
    request('GET', `/api/documents?projectId=${projectId}`),
    request('GET', `/api/submittals?projectId=${projectId}`),
    request('GET', `/api/schedule/task-submittal-links?projectId=${projectId}`)
  ]);

  if (!documentsRes.ok) {
    console.error('GET /api/documents failed:', documentsRes.status, documentsRes.text?.slice(0, 200));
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

  const documents = Array.isArray(documentsRes.json) ? documentsRes.json : [];
  const submittals = Array.isArray(submittalsRes.json) ? submittalsRes.json : [];
  const links = Array.isArray(linksRes.json) ? linksRes.json : [];

  console.log('Documents:', documents.length);
  console.log('Submittals:', submittals.length);
  console.log('Document-submittal links:', links.length);

  const rows = buildGanttRows(documents, submittals, links, projectId);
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

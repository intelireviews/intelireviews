/**
 * Test ECR API routes and database.
 * Run from repo root: node server/scripts/test-ecr-api.js
 * Requires: backend running on http://localhost:5000 (npm run dev:server)
 * Optional: API_PORT=5001 to use a different port.
 * Uses x-username header for dev auth.
 * Tests workflow: Draft -> POST submit -> Pending Response -> POST approve/reject -> Approved/Rejected.
 * Manual UI checklist: see docs/local-dev.md "ECR workflow manual testing".
 */
const port = process.env.API_PORT || process.env.PORT || 5000;
const BASE = `http://localhost:${port}`;

async function request(method, path, body = null) {
  const opts = {
    method,
    headers: {
      'Content-Type': 'application/json',
      'x-username': 'test-script'
    }
  };
  if (body && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${path}`, opts);
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch (_) {}
  return { ok: res.ok, status: res.status, json, text };
}

async function main() {
  console.log('ECR API test — ensure backend is running (npm run dev:server)\n');

  // 1) Get a valid project
  const projectsRes = await request('GET', '/api/projects');
  if (!projectsRes.ok) {
    console.error('GET /api/projects failed:', projectsRes.status, projectsRes.json || projectsRes.text);
    process.exit(1);
  }
  const projects = projectsRes.json;
  if (!projects || projects.length === 0) {
    console.error('No projects in database. Create a project first.');
    process.exit(1);
  }
  const projectId = projects[0].Id;
  console.log('Using ProjectId:', projectId);

  // 2) Get a valid document for this project
  const docsRes = await request('GET', `/api/documents?projectId=${projectId}`);
  if (!docsRes.ok) {
    console.error('GET /api/documents failed:', docsRes.status, docsRes.json || docsRes.text);
    process.exit(1);
  }
  const documents = docsRes.json;
  let documentId = null;
  if (documents && documents.length > 0) {
    documentId = documents[0].Id;
    console.log('Using DocumentId:', documentId, 'DocNumber:', documents[0].DocNumber);
  } else {
    console.log('No documents in project; will use DocumentId 1 (must exist in DB or FK will fail)');
    documentId = 1;
  }

  // 3) GET /api/ecrs (list) — creates table on first use
  console.log('\n--- GET /api/ecrs?projectId=' + projectId + ' ---');
  const listRes = await request('GET', `/api/ecrs?projectId=${projectId}`);
  if (!listRes.ok) {
    console.error('FAIL:', listRes.status, listRes.json || listRes.text);
    process.exit(1);
  }
  console.log('OK:', Array.isArray(listRes.json) ? listRes.json.length + ' ECR(s)' : listRes.json);

  // 4) POST /api/ecrs (create) — single document for workflow tests
  console.log('\n--- POST /api/ecrs (create, single doc) ---');
  const createBody = {
    ProjectId: projectId,
    DocumentId: documentId,
    RequestDate: new Date().toISOString().split('T')[0],
    Status: 'Draft'
  };
  const createRes = await request('POST', '/api/ecrs', createBody);
  if (!createRes.ok) {
    console.error('FAIL:', createRes.status, createRes.json || createRes.text);
    process.exit(1);
  }
  const created = createRes.json;
  const docLabel = created.Documents && created.Documents.length > 0 ? created.Documents[0].DocNumber : '—';
  console.log('OK: created ECR Id=', created.Id, 'Documents=', created.Documents?.length || 0, 'first DocNumber=', docLabel);

  // 5) POST /api/ecrs/:id/submit (workflow: Draft -> Pending Response; POST used for compatibility)
  console.log('\n--- POST /api/ecrs/' + created.Id + '/submit ---');
  const submitRes = await request('POST', `/api/ecrs/${created.Id}/submit`, { ApproverEmail: 'engineer@example.com' });
  if (!submitRes.ok) {
    console.error('FAIL:', submitRes.status, submitRes.json || submitRes.text);
    process.exit(1);
  }
  const afterSubmit = submitRes.json;
  if ((afterSubmit.Status || '').trim() !== 'Pending Response') {
    console.error('FAIL: expected Status Pending Response, got', afterSubmit.Status);
    process.exit(1);
  }
  if ((afterSubmit.ApproverEmail || '').trim() !== 'engineer@example.com') {
    console.error('FAIL: expected ApproverEmail engineer@example.com, got', afterSubmit.ApproverEmail);
    process.exit(1);
  }
  console.log('OK: Status=', afterSubmit.Status, 'ApproverEmail=', afterSubmit.ApproverEmail);

  // 6) POST /api/ecrs/:id/approve (workflow: Pending Response -> Approved)
  console.log('\n--- POST /api/ecrs/' + created.Id + '/approve ---');
  const approveRes = await request('POST', `/api/ecrs/${created.Id}/approve`);
  if (!approveRes.ok) {
    console.error('FAIL:', approveRes.status, approveRes.json || approveRes.text);
    process.exit(1);
  }
  const afterApprove = approveRes.json;
  if ((afterApprove.Status || '').trim() !== 'Approved') {
    console.error('FAIL: expected Status Approved, got', afterApprove.Status);
    process.exit(1);
  }
  console.log('OK: Status=', afterApprove.Status);

  // 7) Create second ECR for reject workflow
  console.log('\n--- POST /api/ecrs (create second, for reject) ---');
  const createRes2 = await request('POST', '/api/ecrs', createBody);
  if (!createRes2.ok) {
    console.error('FAIL:', createRes2.status, createRes2.json || createRes2.text);
    process.exit(1);
  }
  const created2 = createRes2.json;
  console.log('OK: created ECR Id=', created2.Id);

  console.log('\n--- POST /api/ecrs/' + created2.Id + '/submit ---');
  const submitRes2 = await request('POST', `/api/ecrs/${created2.Id}/submit`);
  if (!submitRes2.ok) {
    console.error('FAIL:', submitRes2.status, submitRes2.json || submitRes2.text);
    process.exit(1);
  }
  console.log('OK: submitted');

  console.log('\n--- POST /api/ecrs/' + created2.Id + '/reject ---');
  const rejectRes = await request('POST', `/api/ecrs/${created2.Id}/reject`);
  if (!rejectRes.ok) {
    console.error('FAIL:', rejectRes.status, rejectRes.json || rejectRes.text);
    process.exit(1);
  }
  const afterReject = rejectRes.json;
  if ((afterReject.Status || '').trim() !== 'Rejected') {
    console.error('FAIL: expected Status Rejected, got', afterReject.Status);
    process.exit(1);
  }
  console.log('OK: Status=', afterReject.Status);

  // 8) GET /api/ecrs/:id
  console.log('\n--- GET /api/ecrs/' + created.Id + ' ---');
  const getRes = await request('GET', `/api/ecrs/${created.Id}`);
  if (!getRes.ok) {
    console.error('FAIL:', getRes.status, getRes.json || getRes.text);
    process.exit(1);
  }
  console.log('OK:', getRes.json.Status);

  // 9) PUT /api/ecrs/:id (update fields; workflow ECR is already Approved)
  console.log('\n--- PUT /api/ecrs/' + created.Id + ' ---');
  const updateRes = await request('PUT', `/api/ecrs/${created.Id}`, {
    ChangeType: 'Material',
    RequesterType: 'Internal',
    RequestedByPerson: 'Test User',
    Status: 'Approved',
    RequestDate: createBody.RequestDate,
    DueDate: null
  });
  if (!updateRes.ok) {
    console.error('FAIL:', updateRes.status, updateRes.json || updateRes.text);
    process.exit(1);
  }
  console.log('OK: updated');

  // 10) DELETE both ECRs
  console.log('\n--- DELETE /api/ecrs/' + created.Id + ' ---');
  const delRes = await request('DELETE', `/api/ecrs/${created.Id}`);
  if (!delRes.ok) {
    console.error('FAIL:', delRes.status, delRes.json || delRes.text);
    process.exit(1);
  }
  console.log('OK: deleted');
  console.log('\n--- DELETE /api/ecrs/' + created2.Id + ' ---');
  const delRes2 = await request('DELETE', `/api/ecrs/${created2.Id}`);
  if (!delRes2.ok) {
    console.error('FAIL:', delRes2.status, delRes2.json || delRes2.text);
    process.exit(1);
  }
  console.log('OK: deleted');

  // 11) List again
  const listAfter = await request('GET', `/api/ecrs?projectId=${projectId}`);
  console.log('\n--- GET /api/ecrs (after deletes) ---');
  console.log('OK:', Array.isArray(listAfter.json) ? listAfter.json.length + ' ECR(s)' : listAfter.json);

  // 4b) Optional: multi-doc create
  if (documents && documents.length >= 2) {
    console.log('\n--- POST /api/ecrs (create, multiple docs) ---');
    const createBodyMulti = {
      ProjectId: projectId,
      DocumentIds: [documents[0].Id, documents[1].Id],
      RequestDate: new Date().toISOString().split('T')[0],
      Status: 'Draft'
    };
    const createResMulti = await request('POST', '/api/ecrs', createBodyMulti);
    if (createResMulti.ok && createResMulti.json && createResMulti.json.Documents && createResMulti.json.Documents.length === 2) {
      console.log('OK: created ECR with', createResMulti.json.Documents.length, 'documents');
      await request('DELETE', `/api/ecrs/${createResMulti.json.Id}`);
    } else {
      console.log('Note: multi-doc create returned', createResMulti.json?.Documents?.length ?? 0, 'documents');
    }
  }

  console.log('\nAll ECR API and DB checks passed.');
}

main().catch((err) => {
  console.error('Error:', err.message || err);
  process.exit(1);
});

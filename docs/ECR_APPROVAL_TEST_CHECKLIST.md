# ECR Approval Flow – Manual Test Checklist

Use this checklist to verify the ECR approval flow works correctly. The design intent:

- **Approval Workflow tab**: Used only to START the workflow (Submit for Approval).
- **Section II - Responder**: The place where approve/reject decisions are made.

---

## Prerequisites

- Backend server running (`npm run dev:server` or equivalent).
- Frontend running (`npm start`).
- Valid project with at least one project member.
- User has permission to create/edit ECRs.

---

## Test Cases

### 1. Start Workflow

- [ ] Create a new ECR or open an existing Draft ECR.
- [ ] Click **Submit for Approval** (footer button; visible when status is not Pending Response).
- [ ] In the dialog, select approver(s) and start the workflow.
- [ ] Verify:
  - [ ] ECR status changes to **Pending Response**.
  - [ ] Modal switches to Approval Workflow tab (or navigate there).
  - [ ] Workflow shows **In Progress**.
  - [ ] Steps are listed (e.g., waiting or awaiting decision).
- [ ] Go to **Section II - Responder** tab.

---

### 2. Approve via Section II

- [ ] With an ECR in **Pending Response**, open it and go to **Section II - Responder**.
- [ ] Verify **Approve** and **Reject** buttons appear in the footer.
- [ ] Verify **Approver Comments** field (textarea + Expand Editor) is visible.
- [ ] Click **Approve** (comments not required for approve).
- [ ] Verify:
  - [ ] ECR status becomes **Approved**.
  - [ ] Success notification: "ECR approved."
  - [ ] In **Approval Workflow** tab: workflow status shows **Approved**, steps completed/skipped.
  - [ ] In **Audit Trail**: entry shows "Approved" action.

---

### 3. Reject via Section II (with comments)

- [ ] Create a new Draft ECR, submit for approval (or use another Pending Response ECR).
- [ ] Go to **Section II - Responder**.
- [ ] Leave the **Approver Comments** field empty.
- [ ] Click **Reject** → verify error: "Comments are required when rejecting."
- [ ] Enter rejection comments in **Approver Comments** (e.g., "Needs revision per section 4.2").
- [ ] Click **Reject**.
- [ ] Verify:
  - [ ] ECR status becomes **Rejected**.
  - [ ] Success notification: "ECR rejected."
  - [ ] In **Approval Workflow** tab: workflow status shows **Rejected**.
  - [ ] In **Audit Trail**: rejection comments appear in the details.
  - [ ] Creator receives notification including the rejection comments (if applicable).
  - [ ] Reopen the ECR and verify rejection comments are visible in **Approver Comments** (persisted).

---

### 4. Approval Workflow Tab – No Approve/Reject for ECR

- [ ] Open an ECR with status **Pending Response** and an active workflow.
- [ ] Go to **Approval Workflow** tab.
- [ ] Verify:
  - [ ] **No** Approver Comments / decision panel with Approve/Reject buttons (decisions are made in Section II).
  - [ ] Instead, a note: "Approve or Reject this ECR from the **Section II - Responder** tab."
  - [ ] Workflow status, steps, and "Cancel Workflow" (if applicable) remain visible.
- [ ] Ensure RFI/Document entities still show the normal workflow decision panel (no change for them).

---

### 5. Edge Cases

#### 5a. Approve when no workflow exists (direct submit)

- [ ] If your setup supports direct submit (e.g., Draft → Pending Response via `/api/ecrs/:id/submit` without starting a workflow):
  - [ ] Submit an ECR without starting a workflow.
  - [ ] Approve via Section II.
  - [ ] Verify ECR status becomes Approved without errors.

#### 5b. Reject when no workflow exists

- [ ] Same as 5a but reject instead.
- [ ] Verify ECR status becomes Rejected, rejection comments are saved, and visible in **Approver Comments** when reopening.

#### 5c. Cancel Workflow

- [ ] Start workflow on a Draft ECR (status becomes Pending Response).
- [ ] Go to Approval Workflow tab.
- [ ] Click **Cancel Workflow**.
- [ ] Verify ECR status returns to Draft (or expected state) and workflow is cancelled.

---

## Database Verification (Optional)

For deeper verification, query SQL Server:

```sql
-- After approving via Section II:
SELECT Status FROM dbo.EngineeringChangeRequests WHERE Id = <ecrId>;
-- Expect: Approved

SELECT Status, CompletedDate FROM dbo.ApprovalWorkflows 
WHERE EntityType = 'ECR' AND EntityId = <ecrId>;
-- Expect: Status = 'Approved', CompletedDate set

SELECT Status, Decision FROM dbo.ApprovalWorkflowSteps 
WHERE WorkflowId = (SELECT Id FROM dbo.ApprovalWorkflows WHERE EntityType = 'ECR' AND EntityId = <ecrId>);
-- Expect: Steps Approved or Skipped

-- After rejecting with comments:
SELECT Status, ResponderComments FROM dbo.EngineeringChangeRequests WHERE Id = <ecrId>;
-- Expect: Status = 'Rejected', ResponderComments contains the rejection comments
```

---

## Sign-off

| Tester     | Date       | Pass/Fail |
|-----------|------------|-----------|
|            |            |           |

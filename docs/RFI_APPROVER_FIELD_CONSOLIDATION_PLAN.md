# RFI Approver Input Field Consolidation Plan

Mirror the ECR consolidation: move Approve/Reject to Section II - Responder, use a unified Approver Comments field (textarea + Expand Editor), and align with ECR patterns.

---

## Current State

### RFI vs ECR

| Aspect | ECR | RFI |
|--------|-----|-----|
| Approve/Reject location | Section II - Responder | Approval Workflow tab |
| Decision API | `/api/ecrs/:id/approve` and `/api/ecrs/:id/reject` | `/api/workflows/:id/steps/:stepId/decide` |
| Approver input field | Single unified (Approver Comments) | "Your Decision Required" textarea in ApprovalWorkflowPanel |
| Entity comment column | `ResponderComments` on ECR | None on RFI; step has `DecisionComments` |

### RFI Section II - Responder (current)

- **Response** (OfficialResponse): RichTextPreview with Expand Editor – formal RFI answer
- Attachments from Responder
- Answered By, Date Answered
- No Approve/Reject or decision comments

### RFI Approval Workflow tab (current)

- `ApprovalWorkflowPanel` with "Your Decision Required" textarea + Approve/Reject
- Decisions call workflow step decide API
- Comments stored only in `ApprovalWorkflowSteps.DecisionComments`

---

## Implementation Plan

### 1. Backend: Add ResponderComments to RFIs (optional persistence)

**File**: [server/routes/rfis.js](E:/Inteliplanning/server/routes/rfis.js)

- Add migration: `ALTER TABLE dbo.RFIs ADD ResponderComments NVARCHAR(MAX) NULL` if column missing
- Include `ResponderComments` in SELECT, INSERT, and PATCH
- For PATCH, support `ResponderComments` in the update

### 2. Backend: Persist decision comments to RFI on workflow decide

**File**: [server/routes/workflows.js](E:/Inteliplanning/server/routes/workflows.js)

In the step decide handler (around lines 715–731), after updating the step:

- If `workflow.EntityType === 'RFI'` and `comments` is provided, run:
  ```sql
  UPDATE dbo.RFIs SET ResponderComments = @comments, ModifiedBy = @username, ModifiedDate = GETDATE() WHERE Id = @entityId
  ```
- Ensures comments are visible when reopening the RFI in Section II

### 3. ApprovalWorkflowPanel: Hide decision UI for RFI

**File**: [src/components/ApprovalWorkflowPanel.js](E:/Inteliplanning/src/components/ApprovalWorkflowPanel.js)

- Change condition from `entityType !== 'ECR'` to `entityType !== 'ECR' && entityType !== 'RFI'`
- For RFI, show the same note as ECR: "Approve or Reject this RFI from the **Section II - Responder** tab."

### 4. RFI.js: Fetch workflow when modal is open

**File**: [src/components/RFI.js](E:/Inteliplanning/src/components/RFI.js)

- Add state: `workflow`, `workflowLoading`
- When `modalOpen && selectedRFI?.Id`, fetch workflow:
  ```
  GET /api/workflows?entityType=RFI&entityId={selectedRFI.Id}
  ```
- Derive `activeStep` from `workflow?.Steps?.find(s => s.Status === 'InProgress')`
- `showApproveReject = activeStep && workflow?.Status === 'InProgress'`

### 5. RFI.js: Add Approver Comments to Section II

**File**: [src/components/RFI.js](E:/Inteliplanning/src/components/RFI.js)

In the responder tab (around line 1982), insert before "Attachments from Responder":

- **Label**: "Approver Comments"
- **Layout**: Same as ECR:
  - Inline textarea for direct text
  - "Expand Editor" button (reuse `SyncfusionRichTextEditorModal` with a new editor field)
- **State**: Use `editedRFI.ApproverComments` or a dedicated `approverComments` state
- **Help text**: "Add your decision notes. Required when rejecting. Use Expand for rich formatting."
- **Visibility**: Always visible in Section II (or only when workflow has active step – plan assumes always for consistency with ECR)

Data handling options:

- **A**: New `ResponderComments` on RFI – bind to `editedRFI.ResponderComments`, sync with Save and with workflow decide
- **B**: Local state only – send to workflow decide API, optionally PATCH RFI after decide
- **Plan assumption**: Use `editedRFI.ResponderComments` once backend supports it; RFI PATCH and workflow decide both update it

### 6. RFI.js: Add Approve/Reject to footer

**File**: [src/components/RFI.js](E:/Inteliplanning/src/components/RFI.js)

In the modal footer (around line 2266):

- Add Approve/Reject buttons when:
  - `selectedRFI?.Id`
  - `activeTab === 'responder'`
  - `showApproveReject` (workflow InProgress with active step)
- Styling: Same as ECR (`ecr-btn-approve`, `ecr-btn-reject`)
- `handleApprove`: `POST /api/workflows/{workflow.Id}/steps/{activeStep.Id}/decide` with `{ decision: 'Approved', comments: approverComments || null }`
- `handleReject`: Same URL, `{ decision: 'Rejected', comments }`; validate non-empty before submit
- On success: refresh RFI, refresh workflow, clear approver comments

### 7. RFI.js: Editor panel for Approver Comments

**File**: [src/components/RFI.js](E:/Inteliplanning/src/components/RFI.js)

- Extend `editorPanel` to support `field: 'ResponderComments'` (or `ApproverComments`)
- Or add `approverEditorOpen` and a separate modal for Approver Comments
- Reuse `SyncfusionRichTextEditorModal` pattern used for Question, SuggestedAnswer, OfficialResponse

### 8. RFI deep links

When opening via `?rfiId=X&workflowId=Y&workflowStepId=Z`:

- Optionally switch to Section II - Responder instead of Approval Workflow tab so the user lands where decisions are made

---

## Visual Layout Proposal

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Edit RFI-007                                                             │
├─────────────────────────────────────────────────────────────────────────┤
│ [Section I] [Section II - Responder ✓] [Approval Workflow] [History] …  │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│  Response (OfficialResponse)                                             │
│  ┌─────────────────────────────────────────────────────────────────┐   │
│  │ [RichTextPreview or empty]                              [Expand]  │   │
│  └─────────────────────────────────────────────────────────────────┘   │
│                                                                         │
│  Approver Comments                                                      │
│  ┌─────────────────────────────────────────────────────────────────┐   │
│  │ No content. Add comments (required for reject) or click Expand. │   │
│  │                                                                  │   │
│  └─────────────────────────────────────────────────────────────────┘   │
│  Add your decision notes. Required when rejecting. Use Expand for       │
│  rich formatting.                                        [Expand Editor] │
│                                                                         │
│  Attachments from Responder                                              │
│  ...                                                                     │
│                                                                         │
│  Answered By: [select]    Date Answered: [date]                         │
│                                                                         │
├─────────────────────────────────────────────────────────────────────────┤
│  [Print]        [Approve] [Reject]  [Cancel]  [Save]                     │
└─────────────────────────────────────────────────────────────────────────┘
```

**Changes**:

- Approver Comments block added between Response and Attachments
- Same UX as ECR: textarea + Expand Editor
- Approve/Reject in footer when workflow has active step

---

## Data Flow (RFI)

```mermaid
flowchart TB
    subgraph ui [Section II - Responder]
        Response[Response - OfficialResponse]
        ApproverComments[Approver Comments]
        Textarea[Direct Text]
        Expand[Expand Editor]
        ApproverComments --> Textarea
        ApproverComments --> Expand
    end

    subgraph state [React State]
        EditedRFI[editedRFI.ResponderComments]
        Workflow[workflow + activeStep]
    end

    subgraph api [API]
        PatchRFI[PATCH /api/rfis/:id]
        Decide[POST /api/workflows/:id/steps/:stepId/decide]
    end

    subgraph db [Database]
        RFI[RFIs.ResponderComments]
        Step[ApprovalWorkflowSteps.DecisionComments]
    end

    Textarea --> EditedRFI
    Expand --> EditedRFI
    EditedRFI --> PatchRFI
    EditedRFI --> Decide
    PatchRFI --> RFI
    Decide --> Step
    Decide --> RFI
```

---

## Files to Modify

| File | Changes |
|------|---------|
| [server/routes/rfis.js](E:/Inteliplanning/server/routes/rfis.js) | Add ResponderComments column, SELECT/INSERT/PATCH support |
| [server/routes/workflows.js](E:/Inteliplanning/server/routes/workflows.js) | Update RFI ResponderComments when step decide has comments |
| [src/components/ApprovalWorkflowPanel.js](E:/Inteliplanning/src/components/ApprovalWorkflowPanel.js) | Hide decision UI for RFI, show Section II note |
| [src/components/RFI.js](E:/Inteliplanning/src/components/RFI.js) | Fetch workflow, add Approver Comments in Section II, Approve/Reject in footer, editor for Approver Comments |

---

## Database Migration

- Add `ResponderComments NVARCHAR(MAX) NULL` to `dbo.RFIs` if not present
- No other schema changes

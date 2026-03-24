# Engineering Schedule – Linking Documents and Submittals from the Database

## Current state (unified schedule)

| Piece | Source | Used in schedule? |
|-------|--------|--------------------|
| **Engineering documents** | `GET /api/documents?projectId=X` — Gantt rows use document dates, task type, WBS from `Documents` | Yes |
| **Submittals** | `GET /api/submittals?projectId=X` | Yes |
| **Document ↔ submittal links** | Schedule API returns `{ documentId, submittalItemId }[]` for documents linked to submittals (replaces legacy task-based links) | Yes — filters and Gantt predecessors |

There is no separate Engineering Budget / `ProjectTasks` layer. **Documents** carry `TaskTypeId`, `WBSId`, hours, and dates. A document can link to a **SubmittalItem** via **SubmittalDocuments** (`DocumentId`, `SubmittalItemId`). So: **Document → Submittal** defines “engineering work planned to follow” a submittal when that document is linked to both the schedule row and the submittal.

*Note:* Older sections below describe a tasks+submittals design; the app now uses **document** rows in the Gantt instead of task rows.

---

## Options for the schedule

1. **Two separate schedules**  
   - One Gantt for **tasks** (from DB).  
   - One Gantt for **submittals** (from DB).

2. **One combined schedule with a filter**  
   - Single Gantt with both tasks and submittals.  
   - Filter: e.g. “All” | “Tasks only” | “Submittals only” | “Tasks that follow submittals” (tasks that have at least one document linked to a submittal, and optionally only when task is planned to follow submittal dates).

3. **Task-follows-submittal visibility**  
   - When documents are linked to submittals and to tasks, show that relationship (e.g. filter “Tasks that follow submittals”, or dependency lines from submittal bar to task bar).

---

## What is needed to link the engineering schedule with DB data

### 1. Backend – data for the Gantt

**Tasks (for a tasks-only or combined schedule):**

- **Existing:** `GET /api/tasks?projectId=X` returns: `Id`, `BaselineStartDate`, `BaselineFinishDate`, `CurrentStartDate`, `CurrentFinishDate`, `WBSNumber`, `TaskType`, `Description`, `LinkedDocCount`, `HasSubmittalDateConflict`, `EarliestConflictDate`, etc.
- **Gap:** The schedule (Syncfusion Gantt) expects rows with: `TaskID`, `TaskName`, `StartDate`, `EndDate`, `Duration`, `Progress`, optional `ParentId`, `Predecessor`.
- **Needed:** Either:
  - **Option A:** Front-end maps existing task API response to Gantt shape (e.g. `Id` → `TaskID`, `Description` or `WBSNumber + TaskType` → `TaskName`, `CurrentStartDate`/`CurrentFinishDate` or baseline → `StartDate`/`EndDate`, compute `Duration`). If you want hierarchy, you need WBS parent/child (e.g. from `GET /api/wbs-items`) to set `ParentId`.
  - **Option B:** New endpoint e.g. `GET /api/schedule/tasks?projectId=X` that returns the same tasks in Gantt-ready shape (including computed `Duration`, optional `ParentId` from WBS).

**Submittals (for a submittals-only or combined schedule):**

- **Existing:** `GET /api/submittals?projectId=X` returns: `Id`, `SubmittalNumber`, `Description`, `BaselineRequiredDate`, `ActualRequiredDate`, `ContractSection`, `SubmittalStatus`, etc.
- **Gap:** Gantt needs `TaskID`, `TaskName`, `StartDate`, `EndDate`, `Duration`. Submittals often have a single required date; you can treat that as end date and derive start (e.g. start = required date − N days) or use same date for both and duration 1.
- **Needed:** Either front-end maps submittals to Gantt rows, or a new endpoint e.g. `GET /api/schedule/submittals?projectId=X` that returns submittals in Gantt shape. Optional: group by `ContractSection` with parent rows (either built in backend or in front-end).

**Task–submittal links (for “task follows submittal” and filters):**

- **Existing:** The tasks API already returns `HasSubmittalDateConflict` and `EarliestConflictDate` for tasks that have documents linked to submittals (via `SubmittalDocuments`).
- **Needed for filtering / dependency display:**
  - Either add to tasks API: list of **linked submittal IDs** (or submittal numbers) per task (from `Documents` → `SubmittalDocuments` → `SubmittalItems`).
  - Or add a small endpoint e.g. `GET /api/schedule/task-submittal-links?projectId=X` returning `{ taskId, submittalItemId }[]` (and optionally required dates) so the UI can:
    - Filter to “Tasks that follow submittals” (tasks that appear in this list).
    - Optionally draw predecessor lines from submittal bar to task bar in the Gantt.

### 2. Front-end – Schedule component(s)

**Replace mock data:**

- **Submittals schedule:** Load submittals from `GET /api/submittals?projectId=X` (or from a new schedule/submittals endpoint) and map to the Gantt `dataSource` (e.g. `TaskID`, `TaskName`, `StartDate`, `EndDate`, `Duration`). Remove or keep the hardcoded `submittalScheduleData` as fallback only.

**Tasks schedule:**

- Either a second tab/view that loads `GET /api/tasks?projectId=X` and maps to Gantt (same Gantt component, different data and mapping), or the same component with a “mode” (tasks vs submittals).

**Combined schedule with filter:**

- **Data:** One array = tasks (mapped to Gantt rows) + submittals (mapped to Gantt rows). Add a `Type` field (e.g. `'Task'` | `'Submittal'`) and, for tasks, optional `LinkedSubmittalIds` or use the task–submittal links endpoint.
- **Filter UI:** e.g. dropdown or tabs: “All” | “Tasks only” | “Submittals only” | “Tasks that follow submittals”.
  - “Tasks that follow submittals”: show only tasks that have at least one document linked to a submittal (and optionally only when task end ≥ submittal required date); optionally show the linked submittal rows as well.
- **Optional:** Use task–submittal links to draw **predecessor** from submittal to task in the Gantt (so the bar for the task is “planned to follow” the submittal bar when documents are linked).

**Gantt configuration:**

- Use the same Syncfusion Gantt; ensure `taskFields.id` and `taskFields.parentID` match your mapped fields (e.g. `TaskID`, `ParentId`). For a combined list, a “Type” column helps. For dependencies (task follows submittal), set `Predecessor` on the task row to the submittal row’s `TaskID` when you have a link.

### 3. Summary checklist

| Item | Purpose |
|------|--------|
| Map tasks API → Gantt shape (or add `GET /api/schedule/tasks`) | Tasks schedule from DB |
| Map submittals API → Gantt shape (or add `GET /api/schedule/submittals`) | Submittals schedule from DB |
| Replace hardcoded `submittalScheduleData` in `Schedule.js` with API-driven submittal data | Submittals schedule uses real data |
| Add view/mode or second Gantt for “Tasks” | Two schedules: tasks + submittals |
| Build combined list (tasks + submittals) and add `Type` (Task/Submittal) | One schedule with both |
| Add filter: All / Tasks only / Submittals only / Tasks that follow submittals | Filter combined view |
| Expose task–submittal links (in tasks API or `GET /api/schedule/task-submittal-links`) | Know which tasks have docs linked to submittals |
| Use links to filter “Tasks that follow submittals” and optionally set Gantt `Predecessor` | See task planned to follow submittal when documents are linked |

---

## Suggested implementation order

1. **Submittals in schedule:** Load submittals from API in `Schedule.js`, map to Gantt format, replace (or fallback to) mock data. Keeps one “submittals” Gantt.
2. **Tasks in schedule:** Add a “Tasks” view (tab or second Gantt) that loads tasks from API and maps to Gantt format (with WBS hierarchy if desired).
3. **Combined view + filter:** Merge tasks and submittals into one list with `Type`, add filter (All / Tasks / Submittals / Tasks that follow submittals).
4. **Task–submittal links:** Backend: add linked submittal IDs to tasks or add `task-submittal-links` endpoint; front-end: use for filter and optionally for Gantt predecessors so “task follows submittal” is visible when documents are linked.

This gives you two schedules (tasks and submittals) and the option of one combined schedule with a filter and visibility of tasks planned to follow submittals when documents are linked.

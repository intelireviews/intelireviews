# Engineering Capacity Calculations (People + Hours)

## Current Data Model

The app already has the foundational fields for capacity planning:

| Table / Field | Purpose |
|---------------|---------|
| `Documents.ResourceMemberId` | Person (resource) assigned to the document |
| `Documents.PlannedHours` | Estimated hours for the document |
| `Documents.HoursOverridden` | Whether hours were manually changed on the document |
| `Documents.TaskTypeId` | KPI-relevant, document-linkable task type (EVA) |
| `Documents.WBSId` | WBS item for the document (EVA) |
| `Documents.BaselinePlannedHours` | Baseline planned hours per document |
| `Documents.CurrentStartDate`, `CurrentFinishDate` | Current/replanned planned dates (on document) |
| `Members` | People (via ProjectMembers per project) |

## How Capacity Calculations Would Work

### 1. By-resource hour totals (simple aggregation)

**Query:** Sum `PlannedHours` across documents where `ResourceMemberId = X` (optionally filtered by project, date range, status).

```
SELECT m.Id, m.DisplayName, m.Email,
       ISNULL(SUM(d.PlannedHours), 0) AS TotalAssignedHours,
       COUNT(d.Id) AS DocumentCount
FROM dbo.Members m
LEFT JOIN dbo.Documents d ON d.ResourceMemberId = m.Id AND d.ProjectId = @projectId
WHERE m.Id IN (SELECT MemberId FROM dbo.ProjectMembers WHERE ProjectId = @projectId)
GROUP BY m.Id, m.DisplayName, m.Email
ORDER BY TotalAssignedHours DESC;
```

This answers: **"How many hours does each person have assigned?"**

### 2. Capacity vs allocation (utilization)

To answer **"Is this person over capacity?"**, you need:

- **Allocated hours** = sum of `Documents.PlannedHours` for that resource (above).
- **Available capacity** = hours the person can work in the period (e.g. per week, per month).

**Options for capacity:**

- **Option A – Fixed FTE:** Add a `Members` or `ProjectMembers` field (e.g. `AvailableHoursPerWeek`) for standard capacity.
- **Option B – Time period table:** Table like `MemberCapacity` with `MemberId`, `WeekStart`, `AvailableHours` (handles absences, part-time, etc.).
- **Option C – Simple constant:** Use a constant (e.g. 40 hrs/week) for rough calculations.

**Utilization** = AllocatedHours / AvailableCapacity (e.g. 1.2 = 20% overallocated).

### 3. Time-bounded capacity (planned vs actual)

If you add dates (e.g. `Documents.BaselineStartDate`, `BaselineFinishDate`, or phase/period):

- Sum hours by resource **and by week/month**.
- Compare allocated hours per period to available capacity per period.
- Identify overloaded weeks and underutilized people.

### 4. Suggested API endpoints

| Endpoint | Purpose |
|----------|---------|
| `GET /api/documents/capacity-summary?projectId=X` | Per-resource totals: hours, doc count |
| `GET /api/documents/capacity-by-period?projectId=X&period=week` | Hours by resource and period |
| `GET /api/members/:id/workload?projectId=X` | Workload for one member |

### 5. Suggested UI

- **Capacity dashboard:** Table or chart showing each resource, allocated hours, capacity, utilization.
- **Resource workload view:** List of documents assigned to a person with hours.
- **Overload alerts:** Highlight resources above 100% utilization.

## What’s Already in Place

- Assigning resources to documents (Resource column).
- Planned hours per document (no task-level spread; hours are edited per document).
- Task type and WBS on each document for EVA / KPI alignment.
- Project members (people) via `ProjectMembers`.

## What’s Missing

- A notion of **available capacity** per person (or per period).
- Time period grouping (e.g. by week) for documents.
- API routes and UI for capacity reports.
- Optional: `ActualHours` on documents for tracking vs planned.

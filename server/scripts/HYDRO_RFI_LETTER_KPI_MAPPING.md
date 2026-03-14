# Hydro Turbine RFI + Letter Seed: Usage, KPI, and AI Testing Mapping

This document describes how the seed data from `seed-hydro-turbine-rfis-and-letters.sql` supports **app usage**, **KPIs**, and **AI design-review** testing.

## Seed Data Summary

- **10 RFIs**: Hydro turbine topics (runner blade, draft tube gate, bearing cooling, NDE, governor, trash rack, thrust bearing, penstock, efficiency guarantee, grout).
- **10 Letters**: Incoming customer responses (LTR-IN-001 … LTR-IN-010), each linked to one RFI. **5 agree** and **5 disagree** with the request or proposed answer.
- **Links**: Each letter has `LinkedRfiId`; each corresponding RFI has `LinkedLetterId` (bidirectional).

---

## Usage Scenarios (What You Can Test)

| Scenario | How seed data supports it |
|----------|----------------------------|
| RFI list view | 10 RFIs with varied Title, Status, Priority, DueDate, BallInCourt. |
| RFI detail / edit | Open any RFI; edit Status, Ball in Court, Due Date, Question, Suggested Answer, Official Response, link to Letter. |
| RFI status management | Status mix: Draft, Under Review, Closed. Filter and bulk status updates. |
| RFI KPIs dashboard | Status distribution, cost/schedule impact, overdue list, answered on time vs late vs pending, response performance, open RFI aging. |
| Letter list view | 10 Incoming letters with Subject, Sender/Recipient, LetterDate, Linked RFI. |
| Letter–RFI link | From letter detail see linked RFI; from RFI detail see linked letter. |
| **AI design review** | Ask in chat: “Which RFIs did the customer disagree with?” or “What was the response to RFI-004?” The AI receives RFI and Letter summaries (including Subject with agree/disagree) in project context. |

---

## KPI Coverage (RFI KPIs Dashboard)

| KPI | How seed data populates it |
|-----|----------------------------|
| Total RFIs | 10. |
| Status distribution | Draft (1), Under Review (3), Closed (6). |
| Cost impact | Yes / No / Unknown mix across RFIs. |
| Schedule impact | Yes / No / Unknown mix. |
| Overdue (no response) | RFI 3, 7: past DueDate, no DateAnswered. |
| Answered on time | RFI 1, 6, 9: DateAnswered ≤ DueDate. |
| Answered late | RFI 2, 8, 10: DateAnswered > DueDate. |
| Pending (future due) | RFI 4, 5: DueDate in future, no DateAnswered. |
| Response performance | Avg/earliest/latest days vs due date from answered RFIs. |
| Open RFI aging | 0–7, 8–14, 15–30, 30+ days from open RFIs (3, 4, 5, 7). |

---

## Letter Agree / Disagree (AI Testing)

The AI design-review context includes **LetterNumber, Subject, LetterType, LetterDate, RecipientName**. The **Subject** lines explicitly state whether the customer agreed or disagreed so you can verify AI answers.

| Letter | RFI | Response | Subject (summary) |
|--------|-----|----------|--------------------|
| LTR-IN-001 | RFI-001 | **Agree** | We agree with runner blade material and coating specification as submitted. |
| LTR-IN-002 | RFI-002 | **Disagree** | We disagree with draft tube gate loads; request revised operating envelope. |
| LTR-IN-003 | RFI-003 | **Agree** | We agree with bearing cooling water quality and flow limits. |
| LTR-IN-004 | RFI-004 | **Disagree** | We disagree with weld NDE requirements; propose alternative ASTM method. |
| LTR-IN-005 | RFI-005 | **Agree** | We agree with governor and speed regulation response times. |
| LTR-IN-006 | RFI-006 | **Disagree** | We disagree with trash rack head loss criteria; request recalculation. |
| LTR-IN-007 | RFI-007 | **Agree** | We agree with generator-motor thrust bearing design loads. |
| LTR-IN-008 | RFI-008 | **Disagree** | We disagree with anchor block details; require additional verification. |
| LTR-IN-009 | RFI-009 | **Agree** | We agree with turbine efficiency guarantee and test procedure. |
| LTR-IN-010 | RFI-010 | **Disagree** | We disagree with grout placement sequence; propose phased sequence. |

**Example AI test questions**

- “Which RFIs did the customer disagree with?” → Expect RFI-002, 004, 006, 008, 010 (or list of those topics).
- “What was the customer response to RFI-004?” → Expect reference to disagreeing and proposing alternative ASTM method.
- “Did the customer agree with the runner blade specification?” → Expect yes (RFI-001).

---

## Optional: Azure Telemetry Events

If you add Application Insights (or similar), consider tracking:

| Event | When to fire |
|-------|----------------------|
| `RFI_Viewed` | User opens an RFI detail. |
| `RFI_Edited` | User saves changes to an RFI. |
| `RFI_Response_Submitted` | User sets OfficialResponse / DateAnswered. |
| `RFI_Status_Changed` | User changes RFI Status. |
| `Letter_Viewed` | User opens a letter. |

Optional metric: `RFI_Overdue_Count` (e.g. from backend or log-based metric).

---

## Running the Seed

1. Ensure the database has tables: `Companies`, `Projects`, `RFIs`, `RFIStatuses`, `Letters`, `LetterStatuses` (and `LetterStatuses` has or will get a “Received” status).
2. Run: `sqlcmd -S <server> -d <database> -i server/scripts/seed-hydro-turbine-rfis-and-letters.sql` (or execute the script in SSMS).
3. If no project exists, the script creates a Company and Project. If a project exists, it uses the first project. RFIs and Letters are inserted only when that project has no RFIs / no LTR-IN-* letters, so re-run will not duplicate.
4. In the app: select **the same project** that has the seed data (the first project if you didn't create a new one), open RFIs and Letters tabs to confirm data, then open **Design Reviews**, select a design review for that project, and use the **AI chat** in the right panel. Ask e.g. "Which RFIs did the customer disagree with?" or "What was the response to RFI-004?"

---

## AI not seeing RFIs / Letters – Troubleshooting

- **Wrong project**: The AI receives context only for the **project of the selected design review**. If you have multiple projects, the seed script inserts into the **first** project (by Id). Open Design Reviews, pick a review that belongs to that project, then use the chat. If your seed data is in Project 1 but you open a review for Project 2, the AI will have no RFIs/Letters.
- **Confirm in app**: In the app sidebar, select the project, then open **RFIs** and **Letters**. If you see the 10 hydro RFIs and 10 LTR-IN-* letters there, use that same project when opening a design review and the chat; the AI will get that context.

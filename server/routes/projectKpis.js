const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Prorate planned hours across months based on start/finish dates.
 * Returns a map: { 'YYYY-MM': hours, ... }
 */
function prorateHoursToMonths(plannedHours, startDate, finishDate, fromMonth, toMonth) {
  const result = {};
  if (plannedHours == null || plannedHours <= 0) return result;

  const [fromY, fromM] = fromMonth.split('-').map(Number);
  const [toY, toM] = toMonth.split('-').map(Number);

  if (!startDate || !finishDate) {
    const key = `${fromY}-${String(fromM).padStart(2, '0')}`;
    result[key] = plannedHours;
    return result;
  }

  const start = new Date(startDate);
  const finish = new Date(finishDate);
  start.setHours(0, 0, 0, 0);
  finish.setHours(23, 59, 59, 999);

  const totalStart = start.getTime();
  const totalEnd = finish.getTime();
  const totalDays = Math.max(1, Math.ceil((totalEnd - totalStart) / (1000 * 60 * 60 * 24)));

  for (let y = fromY; y <= toY; y++) {
    const mStart = (y === fromY ? fromM : 1);
    const mEnd = (y === toY ? toM : 12);
    for (let m = mStart; m <= mEnd; m++) {
      const monthStart = new Date(y, m - 1, 1);
      const monthEnd = new Date(y, m, 0);
      monthEnd.setHours(23, 59, 59, 999);
      const overlapStart = new Date(Math.max(monthStart.getTime(), totalStart));
      const overlapEnd = new Date(Math.min(monthEnd.getTime(), totalEnd));
      if (overlapStart <= overlapEnd) {
        const overlapMs = overlapEnd - overlapStart;
        const daysInMonth = Math.max(1, Math.ceil(overlapMs / (1000 * 60 * 60 * 24)));
        const fraction = daysInMonth / totalDays;
        const key = `${y}-${String(m).padStart(2, '0')}`;
        result[key] = (result[key] || 0) + plannedHours * fraction;
      }
    }
  }
  return result;
}

/**
 * GET /api/project-kpis?projectId=X&fromMonth=YYYY-MM&toMonth=YYYY-MM
 * Returns SPI, CPI, and supporting KPI data for the project dashboard.
 */
router.get('/', requirePermission('documents', 'view'), async (req, res) => {
  try {
    const { projectId, fromMonth, toMonth, useBaseline, useBaselineHours, useBaselineSchedule, reportStartDate } = req.query;
    const baselineHours = useBaselineHours === 'true' || (useBaseline === 'true' && useBaselineHours === undefined);
    const baselineSchedule = useBaselineSchedule === 'true' || (useBaseline === 'true' && useBaselineSchedule === undefined);
    if (!projectId) {
      return res.status(400).json({ error: 'projectId is required' });
    }
    const projId = parseInt(projectId, 10);
    if (isNaN(projId)) {
      return res.status(400).json({ error: 'projectId must be a number' });
    }

    const pool = await getPool();

    const now = new Date();
    const defaultFrom = `${now.getFullYear()}-01`;
    const defaultTo = `${now.getFullYear()}-12`;
    const from = fromMonth || defaultFrom;
    const to = toMonth || defaultTo;

    const [fromY, fromM] = from.split('-').map(Number);
    const [toY, toM] = to.split('-').map(Number);

    let allMonthKeys = [];
    for (let y = fromY; y <= toY; y++) {
      const mStart = y === fromY ? fromM : 1;
      const mEnd = y === toY ? toM : 12;
      for (let m = mStart; m <= mEnd; m++) {
        allMonthKeys.push(`${y}-${String(m).padStart(2, '0')}`);
      }
    }

    // If reportStartDate is set, only include months from that date onward
    let reportStartKey = null;
    if (reportStartDate && /^\d{4}-\d{2}/.test(reportStartDate)) {
      reportStartKey = reportStartDate.substring(0, 7); // 'YYYY-MM'
    }
    const monthKeys = reportStartKey
      ? allMonthKeys.filter(k => k >= reportStartKey)
      : allMonthKeys;
    if (monthKeys.length === 0 && allMonthKeys.length > 0) {
      monthKeys.push(allMonthKeys[allMonthKeys.length - 1]);
    }

    // 1. Project info
    let project = null;
    try {
      let projRes;
      try {
        projRes = await pool.request()
          .input('ProjectId', sql.Int, projId)
          .query(`SELECT Id, ProjectNumber, Name, Plant, Customer, StartDate, FinishDate FROM dbo.Projects WHERE Id = @ProjectId`);
      } catch (schemaErr) {
        if (schemaErr.message && schemaErr.message.includes('Invalid column name')) {
          projRes = await pool.request()
            .input('ProjectId', sql.Int, projId)
            .query(`
              SELECT p.Id, p.ProjectNumber,
                ISNULL(p.Plant, ISNULL(p.Customer, p.ProjectNumber)) AS Name,
                (SELECT MIN(d.BaselineStartDate) FROM dbo.Documents d WHERE d.ProjectId = p.Id) AS StartDate,
                (SELECT MAX(d.BaselineFinishDate) FROM dbo.Documents d WHERE d.ProjectId = p.Id) AS FinishDate
              FROM dbo.Projects p WHERE p.Id = @ProjectId
            `);
        } else throw schemaErr;
      }
      if (projRes.recordset.length > 0) {
        const r = projRes.recordset[0];
        const projNum = r.ProjectNumber || '';
        const name = String(r.Name || '').trim() || r.Plant || r.Customer || projNum;
        project = {
          Id: r.Id,
          ProjectNumber: projNum,
          Name: name,
          StartDate: r.StartDate ? new Date(r.StartDate).toISOString().split('T')[0] : null,
          FinishDate: r.FinishDate ? new Date(r.FinishDate).toISOString().split('T')[0] : null
        };
      }
    } catch (err) {
      console.warn('projectKpis: project query failed:', err.message);
    }

    // 2. Documents with WBS join (schema-adaptive)
    let docsRows = [];
    try {
      try {
        const docsResult = await pool.request()
          .input('ProjectId', sql.Int, projId)
          .query(`
            SELECT d.Id, d.PlannedHours, d.BaselinePlannedHours,
                   d.BaselineStartDate, d.BaselineFinishDate,
                   d.CurrentStartDate, d.CurrentFinishDate,
                   d.DateReleased, d.WBSId,
                   w.WBSNumber,
                   ds.StatusName AS DocumentStatus
            FROM dbo.Documents d
            LEFT JOIN dbo.WBSItems w ON d.WBSId = w.WBSId
            LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
            WHERE d.ProjectId = @ProjectId
              AND (ds.StatusName IS NULL OR ds.StatusName NOT IN (N'Obsolete', N'Cancelled'))
          `);
        docsRows = docsResult.recordset || [];
      } catch (schemaErr) {
        if (schemaErr.message && schemaErr.message.includes('Invalid column name')) {
          const docsResult = await pool.request()
            .input('ProjectId', sql.Int, projId)
            .query(`
              SELECT d.Id, d.PlannedHours, d.BaselineStartDate, d.BaselineFinishDate,
                     d.ActualStartDate, d.ActualFinishDate, d.DateReleased, d.WBSId,
                     w.WBSNumber,
                     ds.StatusName AS DocumentStatus
              FROM dbo.Documents d
              LEFT JOIN dbo.WBSItems w ON d.WBSId = w.WBSId
              LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
              WHERE d.ProjectId = @ProjectId
                AND (ds.StatusName IS NULL OR ds.StatusName NOT IN (N'Obsolete', N'Cancelled'))
            `);
          docsRows = (docsResult.recordset || []).map(r => ({
            ...r,
            BaselinePlannedHours: r.PlannedHours,
            CurrentStartDate: r.ActualStartDate ?? r.BaselineStartDate,
            CurrentFinishDate: r.ActualFinishDate ?? r.BaselineFinishDate
          }));
        } else throw schemaErr;
      }
    } catch (err) {
      console.warn('projectKpis: Documents query failed:', err.message);
    }

    // 3. Actual hours by WBS and month
    const actualByWbsMonth = {};  // 'WBSNumber|YYYY-MM' -> hours
    const actualByMonth = {};
    for (const k of allMonthKeys) actualByMonth[k] = 0;
    try {
      const actualResult = await pool.request()
        .input('ProjectId', sql.Int, projId)
        .input('FromDate', sql.Date, `${fromY}-${String(fromM).padStart(2, '0')}-01`)
        .input('ToDate', sql.Date, `${toY}-${String(toM).padStart(2, '0')}-01`)
        .query(`
          SELECT WBSNumber, YEAR(HoursDate) AS y, MONTH(HoursDate) AS m, SUM(HoursSpent) AS totalHours
          FROM dbo.ActualHours
          WHERE ProjectId = @ProjectId
            AND HoursDate >= @FromDate
            AND HoursDate <= EOMONTH(@ToDate)
          GROUP BY WBSNumber, YEAR(HoursDate), MONTH(HoursDate)
        `);
      for (const row of (actualResult.recordset || [])) {
        const monthKey = `${row.y}-${String(row.m).padStart(2, '0')}`;
        const wbsKey = `${row.WBSNumber}|${monthKey}`;
        actualByWbsMonth[wbsKey] = (actualByWbsMonth[wbsKey] || 0) + (row.totalHours || 0);
        if (actualByMonth[monthKey] !== undefined) {
          actualByMonth[monthKey] += row.totalHours || 0;
        }
      }
    } catch (err) {
      if (err.message && !err.message.includes('Invalid object name')) {
        console.warn('projectKpis: ActualHours query failed:', err.message);
      }
    }

    // 4. Planned hours proration (baseline and replanned) by month
    const plannedBaselineByMonth = {};
    const plannedReplannedByMonth = {};
    for (const k of allMonthKeys) {
      plannedBaselineByMonth[k] = 0;
      plannedReplannedByMonth[k] = 0;
    }

    let totalPlannedBaseline = 0;
    let totalPlannedReplanned = 0;

    for (const row of docsRows) {
      const baselineHours = row.BaselinePlannedHours ?? row.PlannedHours ?? 0;
      const replannedHours = row.PlannedHours ?? row.BaselinePlannedHours ?? 0;
      totalPlannedBaseline += baselineHours;
      totalPlannedReplanned += replannedHours;

      const baselineProrated = prorateHoursToMonths(baselineHours, row.BaselineStartDate, row.BaselineFinishDate, from, to);
      const replannedProrated = prorateHoursToMonths(replannedHours, row.CurrentStartDate ?? row.BaselineStartDate, row.CurrentFinishDate ?? row.BaselineFinishDate, from, to);

      for (const [monthKey, hrs] of Object.entries(baselineProrated)) {
        if (plannedBaselineByMonth[monthKey] !== undefined) plannedBaselineByMonth[monthKey] += hrs;
      }
      for (const [monthKey, hrs] of Object.entries(replannedProrated)) {
        if (plannedReplannedByMonth[monthKey] !== undefined) plannedReplannedByMonth[monthKey] += hrs;
      }
    }

    // 5. CPI: Earned Value = PlannedHours of released documents, by release month
    const isReleased = (doc) => {
      const status = (doc.DocumentStatus || '').toLowerCase().trim();
      return status === 'released' || status === 'in revision';
    };

    const plannedByMonthForCpi = baselineHours ? plannedBaselineByMonth : plannedReplannedByMonth;

    const earnedByMonth = {};
    for (const k of allMonthKeys) earnedByMonth[k] = 0;

    for (const doc of docsRows) {
      if (!isReleased(doc) || !doc.DateReleased) continue;
      const d = new Date(doc.DateReleased);
      const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const hours = baselineHours
        ? (doc.BaselinePlannedHours ?? doc.PlannedHours ?? 0)
        : (doc.PlannedHours ?? doc.BaselinePlannedHours ?? 0);
      if (earnedByMonth[monthKey] !== undefined) {
        earnedByMonth[monthKey] += hours;
      } else if (allMonthKeys.length > 0 && monthKey < allMonthKeys[0]) {
        earnedByMonth[allMonthKeys[0]] = (earnedByMonth[allMonthKeys[0]] || 0) + hours;
      }
    }

    // Build CPI monthly data — accumulate pre-report-start months into initial cumulative
    let cumPlanned = 0, cumActual = 0, cumEarned = 0;
    const preReportMonths = allMonthKeys.filter(k => !monthKeys.includes(k));
    for (const k of preReportMonths) {
      cumPlanned += plannedByMonthForCpi[k] || 0;
      cumActual += actualByMonth[k] || 0;
      cumEarned += earnedByMonth[k] || 0;
    }
    cumPlanned = Math.round(cumPlanned * 100) / 100;
    cumActual = Math.round(cumActual * 100) / 100;
    cumEarned = Math.round(cumEarned * 100) / 100;

    const cpiByMonth = monthKeys.map(monthKey => {
      const [y, m] = monthKey.split('-').map(Number);
      const plannedMonthly = Math.round((plannedByMonthForCpi[monthKey] || 0) * 100) / 100;
      const actualMonthly = Math.round((actualByMonth[monthKey] || 0) * 100) / 100;
      const earnedMonthly = Math.round((earnedByMonth[monthKey] || 0) * 100) / 100;
      cumPlanned += plannedMonthly;
      cumActual += actualMonthly;
      cumEarned += earnedMonthly;
      return {
        month: monthKey,
        label: `${MONTH_LABELS[m - 1]} ${y}`,
        plannedMonthly,
        actualMonthly,
        earnedMonthly,
        cumPlanned: Math.round(cumPlanned * 100) / 100,
        cumActual: Math.round(cumActual * 100) / 100,
        cumEarned: Math.round(cumEarned * 100) / 100,
        cpi: cumActual > 0 ? Math.round((cumEarned / cumActual) * 100) / 100 : null
      };
    });

    const currentCpi = cumActual > 0 ? Math.round((cumEarned / cumActual) * 100) / 100 : null;

    // 6. SPI: documents due vs released (all releases counted in cumulative curve;
    //    on-time vs late tracked separately for the SPI ratio)
    const dueByMonth = {};
    const releasedByMonth = {};
    for (const k of allMonthKeys) {
      dueByMonth[k] = 0;
      releasedByMonth[k] = 0;
    }

    let totalDue = 0;
    let totalReleasedOnTime = 0;
    let totalReleasedLate = 0;

    for (const doc of docsRows) {
      const dueDate = baselineSchedule
        ? (doc.BaselineFinishDate ?? doc.CurrentFinishDate)
        : (doc.CurrentFinishDate ?? doc.BaselineFinishDate);
      if (!dueDate) continue;
      const due = new Date(dueDate);
      const dueKey = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}`;

      if (dueByMonth[dueKey] !== undefined) {
        dueByMonth[dueKey] += 1;
      } else if (allMonthKeys.length > 0 && dueKey < allMonthKeys[0]) {
        dueByMonth[allMonthKeys[0]] = (dueByMonth[allMonthKeys[0]] || 0) + 1;
      }

      if (isReleased(doc) && doc.DateReleased) {
        const rel = new Date(doc.DateReleased);
        const relKey = `${rel.getFullYear()}-${String(rel.getMonth() + 1).padStart(2, '0')}`;
        if (releasedByMonth[relKey] !== undefined) {
          releasedByMonth[relKey] += 1;
        } else if (allMonthKeys.length > 0 && relKey < allMonthKeys[0]) {
          releasedByMonth[allMonthKeys[0]] = (releasedByMonth[allMonthKeys[0]] || 0) + 1;
        }

        rel.setHours(0, 0, 0, 0);
        due.setHours(0, 0, 0, 0);
        if (rel <= due) {
          totalReleasedOnTime++;
        } else {
          totalReleasedLate++;
        }
      }
    }

    // Accumulate pre-report-start months into initial cumulative for SPI
    let cumDue = 0, cumReleased = 0;
    for (const k of preReportMonths) {
      cumDue += dueByMonth[k] || 0;
      cumReleased += releasedByMonth[k] || 0;
    }

    const spiByMonth = monthKeys.map(monthKey => {
      const [y, m] = monthKey.split('-').map(Number);
      const dueMonthly = dueByMonth[monthKey] || 0;
      const releasedMonthly = releasedByMonth[monthKey] || 0;
      cumDue += dueMonthly;
      cumReleased += releasedMonthly;
      return {
        month: monthKey,
        label: `${MONTH_LABELS[m - 1]} ${y}`,
        dueMonthly,
        releasedMonthly,
        cumDue,
        cumReleased,
        spi: cumDue > 0 ? Math.round((cumReleased / cumDue) * 100) / 100 : null
      };
    });

    totalDue = docsRows.filter(d => baselineSchedule
      ? (d.BaselineFinishDate ?? d.CurrentFinishDate)
      : (d.CurrentFinishDate ?? d.BaselineFinishDate)
    ).length;
    const currentSpi = totalDue > 0
      ? Math.round((totalReleasedOnTime / totalDue) * 100) / 100
      : null;

    // 7. Document completion (kept for KPI cards)
    const docLinksMap = new Map();
    try {
      const linksResult = await pool.request()
        .input('ProjectId', sql.Int, projId)
        .query(`
          SELECT sd.DocumentId, sd.SubmittalItemId, si.ReturnStatusId,
                 srs.ResubmittalRequired,
                 si.ReturnStatusDate, si.DateTransmitted
          FROM dbo.SubmittalDocuments sd
          JOIN dbo.SubmittalItems si ON sd.SubmittalItemId = si.Id
          LEFT JOIN dbo.SubmittalReturnStatus srs ON si.ReturnStatusId = srs.Id
          LEFT JOIN dbo.SubmittalStatus ss ON si.SubmittalStatusId = ss.Id
          WHERE sd.DocumentId IN (SELECT Id FROM dbo.Documents WHERE ProjectId = @ProjectId)
            AND (sd.IsRemoved IS NULL OR sd.IsRemoved = 0)
            AND (ss.StatusName IS NULL OR ss.StatusName != 'Obsolete')
        `);
      for (const row of (linksResult.recordset || [])) {
        if (!docLinksMap.has(row.DocumentId)) {
          docLinksMap.set(row.DocumentId, []);
        }
        const raw = String(row.ResubmittalRequired || '').trim().toLowerCase();
        const noResubmittal = ['no', 'false', '0', ''].includes(raw);
        docLinksMap.get(row.DocumentId).push({
          ResubmittalRequired: !noResubmittal,
          ReturnStatusDate: row.ReturnStatusDate,
          DateTransmitted: row.DateTransmitted
        });
      }
    } catch (err) {
      console.warn('projectKpis: document links query failed:', err.message);
    }

    let releasedCount = 0;
    let fullyCompleteCount = 0;
    for (const doc of docsRows) {
      const links = docLinksMap.get(doc.Id) || [];
      if (!isReleased(doc)) continue;
      releasedCount++;
      if (links.length > 0 && links.every(l => !l.ResubmittalRequired)) {
        fullyCompleteCount++;
      }
    }

    const totalDocs = docsRows.length;
    const weightedCompletion = releasedCount * 0.75 + fullyCompleteCount * 0.25;
    const completionPct = totalDocs > 0
      ? Math.round((weightedCompletion / totalDocs) * 1000) / 10
      : 0;

    // 8. Submittal status counts
    let submittalStatusCounts = {};
    try {
      const statusRes = await pool.request()
        .input('ProjectId', sql.Int, projId)
        .query(`
          SELECT ss.StatusName, COUNT(*) AS cnt
          FROM dbo.SubmittalItems si
          LEFT JOIN dbo.SubmittalStatus ss ON si.SubmittalStatusId = ss.Id
          WHERE si.ProjectId = @ProjectId
          GROUP BY ss.StatusName
        `);
      submittalStatusCounts = (statusRes.recordset || []).reduce((acc, r) => {
        acc[r.StatusName || 'Unknown'] = r.cnt;
        return acc;
      }, {});
    } catch (err) {
      console.warn('projectKpis: submittal status counts failed:', err.message);
    }

    const totalActualHours = Object.values(actualByMonth).reduce((s, v) => s + v, 0);

    // Due counts by baseline vs replanned schedule
    const totalDueBaseline = docsRows.filter(d => d.BaselineFinishDate ?? d.CurrentFinishDate).length;
    const totalDueReplanned = docsRows.filter(d => d.CurrentFinishDate ?? d.BaselineFinishDate).length;

    res.json({
      project: project || { Id: projId, ProjectNumber: '', Name: '', StartDate: null, FinishDate: null },
      cpi: {
        current: currentCpi,
        totalEarned: Math.round(cumEarned * 100) / 100,
        totalActual: Math.round(totalActualHours * 100) / 100,
        totalPlanned: Math.round((baselineHours ? totalPlannedBaseline : totalPlannedReplanned) * 100) / 100,
        byMonth: cpiByMonth
      },
      spi: {
        current: currentSpi,
        totalDue,
        totalDueBaseline,
        totalDueReplanned,
        totalReleased: totalReleasedOnTime + totalReleasedLate,
        totalOnTime: totalReleasedOnTime,
        totalLate: totalReleasedLate,
        byMonth: spiByMonth
      },
      kpiCards: {
        engineeringHours: {
          plannedBaseline: Math.round(totalPlannedBaseline * 100) / 100,
          plannedReplanned: Math.round(totalPlannedReplanned * 100) / 100,
          actual: Math.round(totalActualHours * 100) / 100,
          earned: Math.round(cumEarned * 100) / 100
        },
        documentCompletion: {
          released: releasedCount,
          fullyComplete: fullyCompleteCount,
          total: totalDocs,
          completionPct
        },
        submittalStatus: submittalStatusCounts
      }
    });
  } catch (err) {
    console.error('GET /api/project-kpis error:', err);
    res.status(500).json({ error: 'Failed to fetch project KPIs' });
  }
});

module.exports = router;

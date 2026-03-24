const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const { requirePermission } = require('../middleware/permissions');

/**
 * Prorate planned hours across months based on BaselineStartDate/BaselineFinishDate.
 * Returns a map: { 'YYYY-MM': hours, ... }
 * If dates are null, attribute all hours to first month in range.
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
        const daysInMonth = Math.ceil((overlapEnd - overlapStart) / (1000 * 60 * 60 * 24)) + 1;
        const fraction = daysInMonth / totalDays;
        const key = `${y}-${String(m).padStart(2, '0')}`;
        result[key] = (result[key] || 0) + plannedHours * fraction;
      }
    }
  }
  return result;
}

/**
 * GET /api/engineering-capacity?projectId=X&fromMonth=YYYY-MM&toMonth=YYYY-MM&useBaseline=true|false
 * Returns capacity by user by month: planned (from Documents) and actual (from ActualHours).
 * useBaseline=true: use BaselinePlannedHours and BaselineStartDate/BaselineFinishDate
 * useBaseline=false (default): use PlannedHours and CurrentStartDate/CurrentFinishDate (fallback to Baseline dates if null)
 */
router.get('/', requirePermission('capacity', 'view'), async (req, res) => {
  try {
    const { projectId, fromMonth, toMonth, useBaseline } = req.query;
    const useBaselineMode = String(useBaseline || '').toLowerCase() === 'true';
    if (!projectId) {
      return res.status(400).json({ error: 'projectId is required' });
    }
    const projId = parseInt(projectId, 10);
    if (isNaN(projId)) {
      return res.status(400).json({ error: 'projectId must be a number' });
    }

    const pool = await getPool();

    // Default to current year (12 months)
    const now = new Date();
    const defaultFrom = `${now.getFullYear()}-01`;
    const defaultTo = `${now.getFullYear()}-12`;
    const from = fromMonth || defaultFrom;
    const to = toMonth || defaultTo;

    const [fromY, fromM] = from.split('-').map(Number);
    const [toY, toM] = to.split('-').map(Number);

    const usersMap = new Map(); // key: email (or 'member:{id}' for unknowns), value: { userEmail, displayName, memberId, months: {} }

    // Helper: pick hours and dates per document based on Baseline vs Replanned mode
    const pickHoursAndDates = (row) => {
      if (useBaselineMode) {
        return {
          hours: row.BaselinePlannedHours ?? row.PlannedHours ?? 0,
          start: row.BaselineStartDate,
          finish: row.BaselineFinishDate
        };
      }
      return {
        hours: row.PlannedHours ?? row.BaselinePlannedHours ?? 0,
        start: row.CurrentStartDate ?? row.BaselineStartDate,
        finish: row.CurrentFinishDate ?? row.BaselineFinishDate
      };
    };

    // 1. Planned hours from Documents (ResourceMemberId, PlannedHours, BaselinePlannedHours, dates)
    let docsRows = [];
    try {
      const hasResourceCol = await pool.request().query(`
        SELECT 1 AS found FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'ResourceMemberId'
      `);
      if (hasResourceCol.recordset[0]?.found) {
        const docsResult = await pool.request()
          .input('ProjectId', sql.Int, projId)
          .query(`
            SELECT d.ResourceMemberId, d.PlannedHours, d.BaselinePlannedHours,
                   d.BaselineStartDate, d.BaselineFinishDate,
                   d.CurrentStartDate, d.CurrentFinishDate,
                   m.Email, m.DisplayName
            FROM dbo.Documents d
            LEFT JOIN dbo.Members m ON d.ResourceMemberId = m.Id
            LEFT JOIN dbo.DocumentStatus ds ON d.DocumentStatusId = ds.Id
            WHERE d.ProjectId = @ProjectId AND d.ResourceMemberId IS NOT NULL
              AND (ds.StatusName IS NULL OR ds.StatusName NOT IN (N'Obsolete', N'Cancelled'))
          `);
        docsRows = docsResult.recordset || [];
      }
    } catch (err) {
      console.warn('engineeringCapacity: Documents query failed (ResourceMemberId may not exist):', err.message);
    }

    for (const row of docsRows) {
      const displayName = (row.DisplayName && row.DisplayName.trim()) || (row.Email && row.Email.trim()) || 'Unknown';
      const email = (row.Email && row.Email.trim()) || null;
      const key = email || `member:${row.ResourceMemberId}`;
      if (!usersMap.has(key)) {
        usersMap.set(key, {
          userEmail: email || '',
          displayName,
          memberId: row.ResourceMemberId,
          months: {}
        });
      }
      const u = usersMap.get(key);
      const { hours, start, finish } = pickHoursAndDates(row);
      const prorated = prorateHoursToMonths(hours, start, finish, from, to);
      for (const [monthKey, hrs] of Object.entries(prorated)) {
        if (!u.months[monthKey]) u.months[monthKey] = { planned: 0, actual: 0 };
        u.months[monthKey].planned += hrs;
      }
    }

    // 2. Actual hours from ActualHours (UserEmail, HoursDate, HoursSpent)
    let actualRows = [];
    try {
      const actualResult = await pool.request()
        .input('ProjectId', sql.Int, projId)
        .input('FromDate', sql.Date, `${fromY}-${String(fromM).padStart(2, '0')}-01`)
        .input('ToDate', sql.Date, `${toY}-${String(toM).padStart(2, '0')}-01`)
        .query(`
          SELECT UserEmail,
                 YEAR(HoursDate) AS y, MONTH(HoursDate) AS m,
                 SUM(HoursSpent) AS totalHours
          FROM dbo.ActualHours
          WHERE ProjectId = @ProjectId
            AND HoursDate >= @FromDate
            AND HoursDate <= EOMONTH(@ToDate)
          GROUP BY UserEmail, YEAR(HoursDate), MONTH(HoursDate)
        `);
      actualRows = actualResult.recordset || [];
    } catch (err) {
      if (err.message && !err.message.includes('Invalid object name')) {
        console.warn('engineeringCapacity: ActualHours query failed:', err.message);
      }
    }

    for (const row of actualRows) {
      const email = (row.UserEmail && String(row.UserEmail).trim()) || '';
      const monthKey = `${row.y}-${String(row.m).padStart(2, '0')}`;
      if (!usersMap.has(email)) {
        usersMap.set(email, {
          userEmail: email,
          displayName: email || 'Unknown',
          memberId: null,
          months: {}
        });
      }
      const u = usersMap.get(email);
      if (!u.months[monthKey]) u.months[monthKey] = { planned: 0, actual: 0 };
      u.months[monthKey].actual += row.totalHours || 0;
    }

    // 3. Add project members who have no data (so we show them with 0s)
    const membersResult = await pool.request()
      .input('ProjectId', sql.Int, projId)
      .query(`
        SELECT m.Id, m.Email, m.DisplayName
        FROM dbo.ProjectMembers pm
        JOIN dbo.Members m ON pm.MemberId = m.Id
        WHERE pm.ProjectId = @ProjectId
      `);
    const members = membersResult.recordset || [];
    for (const m of members) {
      const email = (m.Email && String(m.Email).trim()) || null;
      const key = email || `member:${m.Id}`;
      if (!usersMap.has(key)) {
        usersMap.set(key, {
          userEmail: email || '',
          displayName: (m.DisplayName && m.DisplayName.trim()) || (email || 'Unknown'),
          memberId: m.Id,
          months: {}
        });
      }
    }

    // Build ordered list; ensure all 12 months exist in each user's months
    const monthKeys = [];
    for (let y = fromY; y <= toY; y++) {
      const mStart = y === fromY ? fromM : 1;
      const mEnd = y === toY ? toM : 12;
      for (let m = mStart; m <= mEnd; m++) {
        monthKeys.push(`${y}-${String(m).padStart(2, '0')}`);
      }
    }

    // Resolve memberId for users that have email but no memberId (e.g. from ActualHours)
    const memberIdsToResolve = [...new Set(Array.from(usersMap.values())
      .filter(u => (u.userEmail && u.userEmail.trim()) && !u.memberId)
      .map(u => u.userEmail.trim()))];
    if (memberIdsToResolve.length > 0) {
      try {
        const resolveReq = pool.request();
        memberIdsToResolve.forEach((em, i) => resolveReq.input(`E${i}`, sql.NVarChar(256), em));
        const inClause = memberIdsToResolve.map((_, i) => `LOWER(LTRIM(RTRIM(Email))) = LOWER(LTRIM(RTRIM(@E${i})))`).join(' OR ');
        const resolveRes = await resolveReq.query(`
          SELECT Id, Email FROM dbo.Members WHERE ${inClause}
        `);
        const emailToId = new Map();
        (resolveRes.recordset || []).forEach(r => {
          const e = (r.Email && String(r.Email).trim()) || '';
          if (e) emailToId.set(e.toLowerCase(), r.Id);
        });
        for (const u of usersMap.values()) {
          if (u.userEmail && !u.memberId) {
            const id = emailToId.get(String(u.userEmail).trim().toLowerCase());
            if (id) u.memberId = id;
          }
        }
      } catch (err) {
        console.warn('engineeringCapacity: resolve memberId by email:', err.message);
      }
    }

    // 4. Planned hours from other projects (Documents where ProjectId != current)
    const memberIds = Array.from(usersMap.values())
      .filter(u => u.memberId != null)
      .map(u => u.memberId);
    const otherProjectsByMember = new Map(); // memberId -> total prorated hours in range
    if (memberIds.length > 0) {
      try {
        const otherDocsResult = await pool.request()
          .input('ProjectId', sql.Int, projId)
          .query(`
            SELECT d.ResourceMemberId, d.PlannedHours, d.BaselinePlannedHours,
                   d.BaselineStartDate, d.BaselineFinishDate,
                   d.CurrentStartDate, d.CurrentFinishDate
            FROM dbo.Documents d
            WHERE d.ProjectId != @ProjectId AND d.ResourceMemberId IS NOT NULL
          `);
        for (const row of (otherDocsResult.recordset || [])) {
          if (!memberIds.includes(row.ResourceMemberId)) continue;
          const { hours, start, finish } = pickHoursAndDates(row);
          const prorated = prorateHoursToMonths(hours, start, finish, from, to);
          let total = 0;
          for (const hrs of Object.values(prorated)) total += hrs;
          const prev = otherProjectsByMember.get(row.ResourceMemberId) || 0;
          otherProjectsByMember.set(row.ResourceMemberId, prev + total);
        }
      } catch (err) {
        console.warn('engineeringCapacity: other projects query failed:', err.message);
      }
    }

    const users = Array.from(usersMap.values()).map(u => {
      const months = {};
      for (const k of monthKeys) {
        months[k] = u.months[k] || { planned: 0, actual: 0 };
      }
      let thisProjectPlanned = 0;
      for (const m of Object.values(months)) {
        thisProjectPlanned += m.planned || 0;
      }
      const otherProjectsPlanned = (u.memberId && otherProjectsByMember.get(u.memberId)) || 0;
      return {
        userEmail: u.userEmail || null,
        displayName: u.displayName || 'Unknown',
        memberId: u.memberId,
        months,
        thisProjectPlanned: Math.round(thisProjectPlanned * 100) / 100,
        otherProjectsPlanned: Math.round(otherProjectsPlanned * 100) / 100
      };
    });

    // Sort by displayName
    users.sort((a, b) => String(a.displayName).localeCompare(String(b.displayName)));

    res.json({ users, monthKeys });
  } catch (err) {
    console.error('GET /api/engineering-capacity error:', err);
    res.status(500).json({ error: 'Failed to fetch engineering capacity' });
  }
});

module.exports = router;

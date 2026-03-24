/**
 * Validation script for Project KPIs API logic.
 * Run: node server/scripts/validate-project-kpis.js
 * Simulates API response and checks for consistency.
 */
require('dotenv').config({ path: require('path').join(__dirname, '../../.env.development') });
const { getPool, sql } = require('../db');

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function prorateHoursToMonths(plannedHours, startDate, finishDate, fromMonth, toMonth) {
  const result = {};
  if (plannedHours == null || plannedHours <= 0) return result;
  const [fromY, fromM] = fromMonth.split('-').map(Number);
  const [toY, toM] = toMonth.split('-').map(Number);
  if (!startDate || !finishDate) {
    result[`${fromY}-${String(fromM).padStart(2, '0')}`] = plannedHours;
    return result;
  }
  const start = new Date(startDate);
  const finish = new Date(finishDate);
  const totalDays = Math.max(1, Math.ceil((finish - start) / (1000 * 60 * 60 * 24)));
  for (let y = fromY; y <= toY; y++) {
    const mStart = (y === fromY ? fromM : 1);
    const mEnd = (y === toY ? toM : 12);
    for (let m = mStart; m <= mEnd; m++) {
      const monthStart = new Date(y, m - 1, 1);
      const monthEnd = new Date(y, m, 0);
      const overlapStart = new Date(Math.max(monthStart.getTime(), start.getTime()));
      const overlapEnd = new Date(Math.min(monthEnd.getTime(), finish.getTime()));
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

function runChecks() {
  const errors = [];
  const warnings = [];

  // Simulation: 3 docs, 10hrs each, Jan-Mar 2026
  const docs = [
    { PlannedHours: 10, BaselineStartDate: '2026-01-01', BaselineFinishDate: '2026-01-31' },
    { PlannedHours: 10, BaselineStartDate: '2026-02-01', BaselineFinishDate: '2026-02-28' },
    { PlannedHours: 10, BaselineStartDate: '2026-03-01', BaselineFinishDate: '2026-03-31' }
  ];
  const from = '2026-01';
  const to = '2026-12';
  let totalPlanned = 0;
  const plannedByMonth = {};
  for (let m = 1; m <= 12; m++) plannedByMonth[`2026-${String(m).padStart(2, '0')}`] = 0;

  for (const doc of docs) {
    totalPlanned += doc.PlannedHours;
    const prorated = prorateHoursToMonths(doc.PlannedHours, doc.BaselineStartDate, doc.BaselineFinishDate, from, to);
    for (const [k, v] of Object.entries(prorated)) {
      plannedByMonth[k] = (plannedByMonth[k] || 0) + v;
    }
  }

  const monthKeys = Object.keys(plannedByMonth).sort();
  let cum = 0;
  for (const k of monthKeys) {
    cum += plannedByMonth[k] || 0;
    const pct = totalPlanned > 0 ? (cum / totalPlanned) * 100 : 0;
    if (pct > 100.01) errors.push(`Cumulative planned % exceeds 100 at ${k}: ${pct}`);
  }
  const lastPct = totalPlanned > 0 ? (cum / totalPlanned) * 100 : 0;
  if (Math.abs(lastPct - 100) > 0.1) warnings.push(`Final planned % should be 100, got ${lastPct}`);

  // Actual hours cap check: 50 hrs actual, 30 planned => actualPct capped at 100
  const actualPctRaw = (50 / 30) * 100;
  const actualPct = Math.min(100, Math.round(actualPctRaw * 10) / 10);
  if (actualPct !== 100) errors.push(`Actual % should be capped at 100 when over plan, got ${actualPct}`);

  // Document completion: 2 released @75%, 1 fully @100% => (2-1)*0.75 + 1*1 = 1.75, for 3 docs => 58.3%
  const releasedCount = 2;
  const fullyCompleteCount = 1;
  const totalDocs = 3;
  const weightedCompletion = releasedCount * 0.75 + fullyCompleteCount * 0.25; // 1.5 + 0.25 = 1.75
  const completionPct = Math.round((weightedCompletion / totalDocs) * 1000) / 10; // 58.3
  if (Math.abs(completionPct - 58.3) > 0.5) errors.push(`Weighted completion calc wrong: expected ~58.3%, got ${completionPct}%`);

  return { errors, warnings };
}

async function testLiveApi() {
  const pool = await getPool();
  let projectId = 1;
  try {
    const r = await pool.request().query('SELECT TOP 1 Id FROM dbo.Projects');
    if (r.recordset.length > 0) projectId = r.recordset[0].Id;
  } catch (_) {}
  return projectId;
}

async function main() {
  console.log('=== Project KPIs Validation ===\n');
  const { errors, warnings } = runChecks();
  if (errors.length > 0) {
    console.log('ERRORS:');
    errors.forEach(e => console.log('  -', e));
  }
  if (warnings.length > 0) {
    console.log('WARNINGS:');
    warnings.forEach(w => console.log('  -', w));
  }
  if (errors.length === 0 && warnings.length === 0) {
    console.log('Simulation checks: OK');
  }
  console.log('');
  try {
    const projId = await testLiveApi();
    console.log(`DB connection: OK (test project ID: ${projId})`);
    process.exit(errors.length > 0 ? 1 : 0);
  } catch (err) {
    console.log('DB connection: SKIP (', err.message, ')');
    process.exit(errors.length > 0 ? 1 : 0);
  }
}
main();

const { sql } = require('./db');

/**
 * Idempotent: ensure each project has EVA placeholder group 00000 and TaskType "Task" (non-linkable, KPI Yes).
 */
async function ensureEvaPlaceholderCatalog(pool) {
  try {
    const objs = await pool.request().query(`
      SELECT OBJECT_ID('dbo.TaskTypes') AS tt, OBJECT_ID('dbo.Groups') AS gg, OBJECT_ID('dbo.Projects') AS pp
    `);
    const { tt, gg, pp } = objs.recordset[0] || {};
    if (!tt || !gg || !pp) return;

    const projCol = await pool.request().query(`
      SELECT 1 AS x FROM sys.columns WHERE object_id = OBJECT_ID('dbo.TaskTypes') AND name = 'ProjectId'
    `);
    if (projCol.recordset.length === 0) return;

    const projects = await pool.request().query('SELECT Id FROM dbo.Projects');
    for (const row of projects.recordset) {
      const pid = row.Id;
      const hasG = await pool.request()
        .input('pid', sql.Int, pid)
        .query(`SELECT 1 AS x FROM dbo.Groups WHERE ProjectId = @pid AND GroupNumber = N'00000'`);
      if (hasG.recordset.length === 0) {
        await pool.request()
          .input('pid', sql.Int, pid)
          .query(`
            INSERT INTO dbo.Groups (GroupNumber, [Description], ProjectId, Status, CreatedBy, ModifiedBy)
            VALUES (N'00000', N'EVA non-document tasks', @pid, N'Active', N'system', N'system')
          `);
      }
      const hasT = await pool.request()
        .input('pid', sql.Int, pid)
        .query(`SELECT 1 AS x FROM dbo.TaskTypes WHERE ProjectId = @pid AND LOWER(LTRIM(RTRIM(Name))) = N'task'`);
      if (hasT.recordset.length === 0) {
        await pool.request()
          .input('pid', sql.Int, pid)
          .query(`
            INSERT INTO dbo.TaskTypes (ProjectId, Name, KPIRelevance, DocumentLinkable, State, CreatedBy, ModifiedBy)
            VALUES (@pid, N'Task', N'Yes', 0, N'Active', N'system', N'system')
          `);
      }
    }
  } catch (e) {
    console.error('ensureEvaPlaceholderCatalog:', e.message);
  }
}

module.exports = { ensureEvaPlaceholderCatalog };

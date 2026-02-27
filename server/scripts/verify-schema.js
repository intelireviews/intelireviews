const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env.azure') });
}
const { getPool } = require('../db');

async function run() {
  const pool = await getPool();

  const r = await pool.request().query(`
    SELECT 'Members' AS T, COUNT(*) AS Cnt FROM dbo.Members
    UNION ALL SELECT 'RoleTemplates', COUNT(*) FROM dbo.RoleTemplates
    UNION ALL SELECT 'RoleTemplatePermissions', COUNT(*) FROM dbo.RoleTemplatePermissions
    UNION ALL SELECT 'ProjectMembers', COUNT(*) FROM dbo.ProjectMembers
    UNION ALL SELECT 'MarketplaceEvents', COUNT(*) FROM dbo.MarketplaceEvents
    UNION ALL SELECT 'SyncState', COUNT(*) FROM dbo.SyncState
  `);
  console.table(r.recordset);

  const c = await pool.request().query('SELECT TOP 1 AzureTenantId, CompanyType, Industry FROM dbo.Companies');
  console.log('Companies new columns:', c.recordset);

  const rt = await pool.request().query('SELECT Id, Name, IsSystem FROM dbo.RoleTemplates ORDER BY Id');
  console.table(rt.recordset);

  process.exit(0);
}
run().catch(e => { console.error(e); process.exit(1); });

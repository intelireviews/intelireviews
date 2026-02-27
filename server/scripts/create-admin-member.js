const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env.azure') });
}
const { getPool, sql } = require('../db');

async function run() {
  const pool = await getPool();

  // Show current members
  const current = await pool.request().query('SELECT Id, Email, DisplayName, AccountRole, MemberType, Status FROM dbo.Members');
  console.log('Current members:');
  console.table(current.recordset);

  // Get first company
  const companies = await pool.request().query('SELECT TOP 1 Id, CompanyName FROM dbo.Companies');
  const companyId = companies.recordset.length > 0 ? companies.recordset[0].Id : null;
  console.log('Company:', companies.recordset[0]);

  // Create admin member for gabrielarecalcatti@gmail.com
  const email = 'gabrielarecalcatti@gmail.com';
  const existing = await pool.request()
    .input('email', sql.NVarChar(256), email)
    .query('SELECT Id FROM dbo.Members WHERE Email = @email');

  if (existing.recordset.length > 0) {
    console.log('Member already exists, updating to account_admin...');
    await pool.request()
      .input('email', sql.NVarChar(256), email)
      .query("UPDATE dbo.Members SET AccountRole = 'account_admin', Status = 'active' WHERE Email = @email");
  } else {
    console.log('Creating new admin member...');
    await pool.request()
      .input('email', sql.NVarChar(256), email)
      .input('displayName', sql.NVarChar(256), 'Gabriela Recalcatti')
      .input('firstName', sql.NVarChar(100), 'Gabriela')
      .input('lastName', sql.NVarChar(100), 'Recalcatti')
      .input('companyId', sql.Int, companyId)
      .input('oid', sql.NVarChar(100), 'pending-' + Date.now())
      .query(`
        INSERT INTO dbo.Members (AzureAdOid, Email, DisplayName, FirstName, LastName, CompanyId, AccountRole, MemberType, Status)
        VALUES (@oid, @email, @displayName, @firstName, @lastName, @companyId, 'account_admin', 'internal', 'active')
      `);
  }

  // Verify
  const result = await pool.request().query('SELECT Id, Email, DisplayName, AccountRole, MemberType, Status, CompanyId FROM dbo.Members');
  console.log('\nMembers after update:');
  console.table(result.recordset);

  process.exit(0);
}
run().catch(e => { console.error(e); process.exit(1); });

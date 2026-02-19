/**
 * One-time script: insert your Azure AD object ID into dbo.AppAdmin so you can use User Control.
 * Run from server folder: node scripts/seed-app-admin.js [your-oid]
 * Or set AZURE_AD_FIRST_ADMIN_OID in .env and run: node scripts/seed-app-admin.js
 *
 * To find your OID: sign in to the app, open DevTools → Network → any /api request → Authorization header
 * (decode the JWT at jwt.ms or check the "oid" claim). Or call GET /api/auth/me when logged in.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: require('path').join(__dirname, '..', '.env.azure') });
}

const oid = process.argv[2] || (process.env.AZURE_AD_FIRST_ADMIN_OID && process.env.AZURE_AD_FIRST_ADMIN_OID.trim());
if (!oid) {
  console.error('Usage: node scripts/seed-app-admin.js <your-azure-ad-oid>');
  console.error('   Or set AZURE_AD_FIRST_ADMIN_OID in .env and run without args.');
  process.exit(1);
}

async function main() {
  const { getPool, sql } = require('../db');
  const pool = await getPool();
  try {
    const tableCheck = await pool.request().query("SELECT 1 FROM sys.tables WHERE name = 'AppAdmin'");
    if (tableCheck.recordset.length === 0) {
      await pool.request().query(`
        CREATE TABLE dbo.AppAdmin (
          AzureAdOid NVARCHAR(100) PRIMARY KEY
        );
      `);
      console.log('Created table dbo.AppAdmin.');
    }
    await pool.request()
      .input('oid', sql.NVarChar(100), oid)
      .query('INSERT INTO dbo.AppAdmin (AzureAdOid) VALUES (@oid)');
    console.log('Done. Added OID to AppAdmin. You can now use User Control.');
  } catch (err) {
    if (err.message && err.message.includes('PRIMARY KEY') && err.message.includes('duplicate')) {
      console.log('This OID is already an admin. No change.');
    } else {
      console.error(err.message);
      process.exit(1);
    }
  } finally {
    await pool.close();
  }
}

main();

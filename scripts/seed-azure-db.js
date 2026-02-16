#!/usr/bin/env node
/**
 * Seed Azure SQL Database with required initial data.
 *
 * The app auto-seeds some lookup tables (DocumentStatus, SubmittalStatus,
 * RFIStatuses, TaskTypes, SubmittalTypes, ProductTypes, Groups) when routes
 * are first accessed. This script populates the tables that are NOT auto-seeded:
 *   - Companies, ProjectTypes, Statuses, DocumentTypes, Projects
 *
 * Usage:
 *   node scripts/seed-azure-db.js
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', 'server', '.env') });
require('dotenv').config({ path: require('path').join(__dirname, '..', 'server', '.env.azure') });

const sql = require('mssql');

const config = {
  user: process.env.DB_AZURE_USER || process.env.DB_USER,
  password: process.env.DB_AZURE_PASSWORD || process.env.DB_PASSWORD,
  server: process.env.DB_AZURE_SERVER || process.env.DB_SERVER,
  database: process.env.DB_AZURE_NAME || process.env.DB_NAME,
  options: {
    encrypt: true,
    trustServerCertificate: false,
    enableArithAbort: true,
  },
};

async function tableExists(pool, tableName) {
  const r = await pool.request().query(`
    SELECT 1 FROM sys.tables WHERE name = '${tableName.replace(/'/g, "''")}' AND schema_id = SCHEMA_ID('dbo')
  `);
  return r.recordset.length > 0;
}

async function rowCount(pool, tableName) {
  const r = await pool.request().query(`SELECT COUNT(*) AS cnt FROM dbo.[${tableName}]`);
  return r.recordset[0].cnt;
}

async function seedTable(pool, tableName, columns, rows) {
  const exists = await tableExists(pool, tableName);
  if (!exists) {
    console.log(`  ${tableName}: TABLE NOT FOUND (run schema first)`);
    return;
  }
  const count = await rowCount(pool, tableName);
  if (count > 0) {
    console.log(`  ${tableName}: already has ${count} rows, skipping`);
    return;
  }

  const colList = columns.map(c => `[${c}]`).join(', ');
  const batches = [];
  batches.push(`SET IDENTITY_INSERT dbo.[${tableName}] ON`);
  for (const row of rows) {
    const values = row.map(v => {
      if (v === null) return 'NULL';
      if (typeof v === 'string') return `N'${v.replace(/'/g, "''")}'`;
      return v;
    });
    batches.push(`INSERT INTO dbo.[${tableName}] (${colList}) VALUES (${values.join(', ')})`);
  }
  batches.push(`SET IDENTITY_INSERT dbo.[${tableName}] OFF`);

  await pool.request().query(batches.join(';\n'));
  console.log(`  ${tableName}: ${rows.length} rows seeded`);
}

async function main() {
  if (!config.server || config.server === 'RECALCATTI') {
    console.error('ERROR: Azure SQL credentials not found. Ensure server/.env.azure exists.');
    process.exit(1);
  }

  console.log(`Connecting to ${config.server}/${config.database}...`);
  const pool = await sql.connect(config);
  console.log('Connected.\n');

  // ── Companies ──────────────────────────────────────────
  console.log('Seeding tables...');
  await seedTable(pool, 'Companies',
    ['Id', 'CompanyName', 'CompanyCode', 'Address', 'City', 'State', 'ZipCode', 'Country', 'Phone', 'Email', 'Website', 'IsActive', 'CreatedBy', 'ModifiedBy'],
    [
      [1, 'InteliPlanning Corp', 'INTL', '123 Main St', 'Houston', 'TX', '77001', 'USA', '713-555-0100', 'info@inteliplanning.com', 'https://inteliplanning.com', 1, 'system', 'system'],
      [2, 'Acme Engineering', 'ACME', '456 Industrial Blvd', 'Dallas', 'TX', '75201', 'USA', '214-555-0200', 'info@acme-eng.com', null, 1, 'system', 'system'],
      [3, 'Global Industries', 'GLOB', '789 Commerce Dr', 'Chicago', 'IL', '60601', 'USA', '312-555-0300', 'contact@globalind.com', null, 1, 'system', 'system'],
    ]
  );

  // ── ProjectTypes ───────────────────────────────────────
  await seedTable(pool, 'ProjectTypes',
    ['Id', 'Name', 'Status', 'CreatedBy', 'ModifiedBy'],
    [
      [1, 'Construction', 'Active', 'system', 'system'],
      [2, 'Engineering', 'Active', 'system', 'system'],
      [3, 'Maintenance', 'Active', 'system', 'system'],
      [4, 'Renovation', 'Active', 'system', 'system'],
    ]
  );

  // ── Statuses (generic) ────────────────────────────────
  await seedTable(pool, 'Statuses',
    ['Id', 'Name'],
    [
      [1, 'Active'],
      [2, 'Inactive'],
      [3, 'Completed'],
      [4, 'On Hold'],
      [5, 'Cancelled'],
    ]
  );

  // ── DocumentTypes ─────────────────────────────────────
  await seedTable(pool, 'DocumentTypes',
    ['Id', 'Type', 'TypeDescription', 'ADMSType', 'ADMSTypeDescription', 'State', 'CreatedBy', 'ModifiedBy'],
    [
      [1, 'DRW', 'Drawing', 'DRW', 'Drawing', 'Active', 'system', 'system'],
      [2, 'SPE', 'Specification', 'SPE', 'Specification', 'Active', 'system', 'system'],
      [3, 'REP', 'Report', 'REP', 'Report', 'Active', 'system', 'system'],
      [4, 'CAL', 'Calculation', 'CAL', 'Calculation', 'Active', 'system', 'system'],
      [5, 'MAN', 'Manual', 'MAN', 'Manual', 'Active', 'system', 'system'],
      [6, 'COR', 'Correspondence', 'COR', 'Correspondence', 'Active', 'system', 'system'],
      [7, 'PLN', 'Plan', 'PLN', 'Plan', 'Active', 'system', 'system'],
      [8, 'SCH', 'Schedule', 'SCH', 'Schedule', 'Active', 'system', 'system'],
      [9, 'PRO', 'Procedure', 'PRO', 'Procedure', 'Active', 'system', 'system'],
      [10, 'DAT', 'Data Sheet', 'DAT', 'Data Sheet', 'Active', 'system', 'system'],
    ]
  );

  // ── DocumentStatus (auto-seeded by route, but seed here too) ──
  await seedTable(pool, 'DocumentStatus',
    ['Id', 'StatusName', 'Description', 'Color', 'State', 'CreatedBy', 'ModifiedBy'],
    [
      [1, 'In Progress', 'Document is being worked on', '#FFFF00', 'Active', 'system', 'system'],
      [2, 'Released', 'Document has been released', '#00FF00', 'Active', 'system', 'system'],
      [3, 'In Revision', 'Document is under revision', '#FF8000', 'Active', 'system', 'system'],
      [4, 'Cancelled', 'Document has been cancelled', '#9E9E9E', 'Active', 'system', 'system'],
      [5, 'Obsolete', 'Document is obsolete', '#808080', 'Active', 'system', 'system'],
    ]
  );

  // ── SubmittalStatus (auto-seeded by route, but seed here too) ──
  await seedTable(pool, 'SubmittalStatus',
    ['Id', 'StatusName', 'Description', 'Color', 'State', 'CreatedBy', 'ModifiedBy'],
    [
      [1, 'Released', 'Submittal released', '#4CAF50', 'Active', 'system', 'system'],
      [2, 'Submitted', 'Submittal submitted', '#2196F3', 'Active', 'system', 'system'],
      [3, 'Transmitted', 'Submittal transmitted', '#0080C0', 'Active', 'system', 'system'],
      [4, 'Pending', 'Submittal pending', '#FFC107', 'Active', 'system', 'system'],
      [5, 'Obsolete', 'Submittal obsolete', '#9E9E9E', 'Active', 'system', 'system'],
    ]
  );

  // ── ProductTypes (auto-seeded, but seed General here) ──
  await seedTable(pool, 'ProductTypes',
    ['Id', 'ProductTypeCode', 'Name', 'WBSNumber', 'Status', 'CreatedBy', 'ModifiedBy'],
    [
      [1, 'GEN0', 'General', '00-000', 'Active', 'system', 'system'],
    ]
  );

  // ── Projects (needs CompanyId) ────────────────────────
  await seedTable(pool, 'Projects',
    ['Id', 'ProjectNumber', 'Plant', 'Engineer', 'Customer', 'State', 'Manager', 'ContractNumber', 'ResubmittalTime', 'ReviewTime', 'CreatedBy', 'ModifiedBy', 'ProjectTypeId', 'CompanyId', 'DocumentNumberPrefix'],
    [
      [1, 'PRJ-001', 'Sample Plant', 'John Engineer', 'Sample Customer', 'Active', 'Jane Manager', 'CTR-2025-001', 14, 21, 'system', 'system', 1, 1, 'SP'],
    ]
  );

  await pool.close();
  console.log('\nSeed complete. The app will auto-seed remaining lookup data (RFIStatuses, TaskTypes, SubmittalTypes, Groups) when routes are first accessed.');
}

main().catch(err => {
  console.error('Seed failed:', err);
  process.exit(1);
});

#!/usr/bin/env node
'use strict';

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env.azure') });
}
require('dotenv').config({ path: path.join(__dirname, '..', '.env.azure') });

const { getPool } = require('../db');

async function main() {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT d.Id, d.DocNumber, d.DocTitle, d.RevInternal, d.ResourceMemberId,
           m.DisplayName AS ResourceName, m.Email AS ResourceEmail
    FROM dbo.Documents d
    LEFT JOIN dbo.Members m ON d.ResourceMemberId = m.Id
    WHERE d.ResourceMemberId IS NOT NULL
    ORDER BY d.Id
  `);

  const rows = result.recordset || [];
  console.log(`\nDocuments with assigned resources (Azure SQL): ${rows.length} found\n`);
  if (rows.length === 0) {
    console.log('No documents have a resource assigned yet.\n');
    process.exit(0);
    return;
  }

  console.table(rows.map((r) => ({
    Id: r.Id,
    DocNumber: r.DocNumber,
    Rev: r.RevInternal,
    Resource: r.ResourceName || r.ResourceEmail || `Member #${r.ResourceMemberId}`,
  })));
  console.log('');
  process.exit(0);
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});

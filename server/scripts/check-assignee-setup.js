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

  // Check ResourceMemberId column exists (renamed from AssigneeMemberId)
  const colCheck = await pool.request().query(`
    SELECT 1 AS found FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Documents') AND name = 'ResourceMemberId'
  `);
  console.log('ResourceMemberId column exists:', colCheck.recordset[0]?.found ? 'YES' : 'NO');

  // Count ProjectMembers per project
  const pmCount = await pool.request().query(`
    SELECT ProjectId, COUNT(*) AS MemberCount FROM dbo.ProjectMembers GROUP BY ProjectId
  `);
  console.log('\nProjectMembers per project:', pmCount.recordset?.length || 0, 'projects');
  pmCount.recordset?.slice(0, 5).forEach(r => console.log(`  Project ${r.ProjectId}: ${r.MemberCount} members`));

  // Get first document and its project
  const doc = await pool.request().query(`
    SELECT TOP 1 Id, DocNumber, ProjectId FROM dbo.Documents ORDER BY Id
  `);
  if (doc.recordset.length > 0) {
    const d = doc.recordset[0];
    console.log(`\nSample document: Id=${d.Id}, DocNumber=${d.DocNumber}, ProjectId=${d.ProjectId}`);
    const members = await pool.request().input('projectId', require('mssql').Int, d.ProjectId)
      .query('SELECT MemberId, m.DisplayName FROM dbo.ProjectMembers pm JOIN dbo.Members m ON pm.MemberId = m.Id WHERE pm.ProjectId = @projectId');
    console.log(`  Project ${d.ProjectId} has ${members.recordset?.length || 0} members in ProjectMembers`);
    if (members.recordset?.length > 0) {
      console.log('  First member:', members.recordset[0].MemberId, members.recordset[0].DisplayName);
    }
  }

  process.exit(0);
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});

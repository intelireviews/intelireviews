/**
 * Data Restore Script
 * Restores recoverable data after database was emptied.
 * Run once: node server/restore-data.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const { getPool, sql } = require('./db');

async function restore() {
  console.log('Connecting to database...');
  const pool = await getPool();
  console.log('Connected. Starting data restore...\n');

  // =====================================================
  // 1. STATUSES (Active/Inactive - used by all dropdowns)
  // =====================================================
  console.log('--- Restoring Statuses ---');
  const statusCount = (await pool.request().query('SELECT COUNT(*) as cnt FROM dbo.Statuses')).recordset[0].cnt;
  if (statusCount === 0) {
    await pool.request().query(`
      SET IDENTITY_INSERT dbo.Statuses ON;
      INSERT INTO dbo.Statuses (Id, Name) VALUES (1, 'Active');
      INSERT INTO dbo.Statuses (Id, Name) VALUES (2, 'Inactive');
      SET IDENTITY_INSERT dbo.Statuses OFF;
    `);
    console.log('  Inserted 2 statuses: Active, Inactive');
  } else {
    console.log(`  Skipped (${statusCount} rows already exist)`);
  }

  // =====================================================
  // 2. COMPANIES
  // =====================================================
  console.log('--- Restoring Companies ---');
  const companyCount = (await pool.request().query('SELECT COUNT(*) as cnt FROM dbo.Companies')).recordset[0].cnt;
  if (companyCount === 0) {
    await pool.request().query(`
      SET IDENTITY_INSERT dbo.Companies ON;
      INSERT INTO dbo.Companies (Id, CompanyName, CompanyCode, City, State, Country, IsActive, CreatedBy, ModifiedBy)
      VALUES (1, 'Acme Corporation', 'ACME', 'New York', 'NY', 'USA', 1, 'system', 'system');
      INSERT INTO dbo.Companies (Id, CompanyName, CompanyCode, City, State, Country, IsActive, CreatedBy, ModifiedBy)
      VALUES (2, 'TechStart Inc', 'TECH', 'San Francisco', 'CA', 'USA', 1, 'system', 'system');
      INSERT INTO dbo.Companies (Id, CompanyName, CompanyCode, City, State, Country, IsActive, CreatedBy, ModifiedBy)
      VALUES (3, 'Global Industries', 'GLOB', 'Chicago', 'IL', 'USA', 1, 'system', 'system');
      SET IDENTITY_INSERT dbo.Companies OFF;
    `);
    console.log('  Inserted 3 companies: Acme Corporation, TechStart Inc, Global Industries');
  } else {
    console.log(`  Skipped (${companyCount} rows already exist)`);
  }

  // =====================================================
  // 3. PROJECTS
  // =====================================================
  console.log('--- Restoring Projects ---');
  const existingProjects = (await pool.request().query('SELECT Id, ProjectNumber FROM dbo.Projects')).recordset;
  console.log(`  Found ${existingProjects.length} existing projects`);
  
  const proj1Exists = existingProjects.some(p => p.Id === 1);
  const proj2Exists = existingProjects.some(p => p.Id === 2);

  if (!proj1Exists) {
    await pool.request().query(`
      SET IDENTITY_INSERT dbo.Projects ON;
      INSERT INTO dbo.Projects (Id, ProjectNumber, Plant, Engineer, Customer, State, Manager, ContractNumber, ResubmittalTime, ReviewTime, DocumentNumberPrefix, CompanyId, CreatedBy, ModifiedBy)
      VALUES (1, 'C-49-841128-058', 'Barkley', 'Test', 'USACE', 'Active', 'Test', 'C-49', 14, 21, 'BRK', 1, 'system', 'system');
      SET IDENTITY_INSERT dbo.Projects OFF;
    `);
    console.log('  Inserted Project 1: Barkley (C-49-841128-058)');
  } else {
    console.log('  Project 1 already exists');
  }

  if (!proj2Exists) {
    await pool.request().query(`
      SET IDENTITY_INSERT dbo.Projects ON;
      INSERT INTO dbo.Projects (Id, ProjectNumber, Plant, Engineer, Customer, State, Manager, ContractNumber, ResubmittalTime, ReviewTime, DocumentNumberPrefix, CompanyId, CreatedBy, ModifiedBy)
      VALUES (2, 'C-49-840029-001', 'Camino', 'Test', 'USACE', 'Active', 'Test', 'C-49', 14, 21, 'CAM', 1, 'system', 'system');
      SET IDENTITY_INSERT dbo.Projects OFF;
    `);
    console.log('  Inserted Project 2: Camino (C-49-840029-001)');
  } else {
    console.log('  Project 2 already exists');
  }
  
  // Refresh project list for FK checks below
  const projectIds = (await pool.request().query('SELECT Id FROM dbo.Projects')).recordset.map(p => p.Id);
  console.log(`  Active project IDs: ${projectIds.join(', ')}`);

  // =====================================================
  // 4. TASK TYPES (for Project 1 - from API snapshot)
  // =====================================================
  console.log('--- Restoring TaskTypes ---');
  const ttCount = (await pool.request().query('SELECT COUNT(*) as cnt FROM dbo.TaskTypes')).recordset[0].cnt;
  if (ttCount === 0) {
    const taskTypes = [
      { name: 'Shop Support', kpi: 'No', linkable: 0 },
      { name: 'Site Support', kpi: 'No', linkable: 0 },
      { name: 'Site Visits', kpi: 'No', linkable: 0 },
      { name: 'Shop Visits', kpi: 'No', linkable: 0 },
      { name: 'NCRs', kpi: 'No', linkable: 0 },
      { name: 'As-built', kpi: 'Yes', linkable: 0 },
      { name: 'O&M Manuals', kpi: 'Yes', linkable: 1 },
      { name: 'Calculation', kpi: 'Yes', linkable: 1 },
      { name: 'Design', kpi: 'Yes', linkable: 1 },
      { name: 'Disposition Reports', kpi: 'Yes', linkable: 1 },
    ];
    for (const pid of projectIds) {
      for (const tt of taskTypes) {
        await pool.request()
          .input('Name', sql.NVarChar(100), tt.name)
          .input('KPI', sql.NVarChar(10), tt.kpi)
          .input('Linkable', sql.Bit, tt.linkable)
          .input('PID', sql.Int, pid)
          .query(`INSERT INTO dbo.TaskTypes (ProjectId, Name, KPIRelevance, DocumentLinkable, State, CreatedBy, ModifiedBy)
                  VALUES (@PID, @Name, @KPI, @Linkable, 'Active', 'system', 'system')`);
      }
    }
    console.log(`  Inserted ${taskTypes.length} task types for ${projectIds.length} project(s)`);
  } else {
    console.log(`  Skipped (${ttCount} rows already exist)`);
  }

  // =====================================================
  // 5. PRODUCT TYPES (seed + standard types)
  // =====================================================
  console.log('--- Restoring ProductTypes ---');
  const ptCount = (await pool.request().query('SELECT COUNT(*) as cnt FROM dbo.ProductTypes')).recordset[0].cnt;
  if (ptCount === 0) {
    const productTypes = [
      { code: 'GEN0', name: 'General', wbs: '00-000' },
      { code: 'TRB1', name: 'Turbine', wbs: '10-000' },
      { code: 'GEN2', name: 'Generator', wbs: '20-000' },
    ];
    for (const pt of productTypes) {
      await pool.request()
        .input('Code', sql.NVarChar(20), pt.code)
        .input('Name', sql.NVarChar(100), pt.name)
        .input('WBS', sql.NVarChar(20), pt.wbs)
        .query(`INSERT INTO dbo.ProductTypes (ProductTypeCode, Name, WBSNumber, Status, CreatedBy, ModifiedBy)
                VALUES (@Code, @Name, @WBS, 'Active', 'system', 'system')`);
    }
    console.log(`  Inserted ${productTypes.length} product types`);
  } else {
    console.log(`  Skipped (${ptCount} rows already exist)`);
  }

  // =====================================================
  // 6. GROUPS (for Project 1)
  // =====================================================
  console.log('--- Restoring Groups ---');
  const grpCount = (await pool.request().query('SELECT COUNT(*) as cnt FROM dbo.Groups')).recordset[0].cnt;
  if (grpCount === 0) {
    await pool.request().query(`
      INSERT INTO dbo.Groups (GroupNumber, [Description], ProjectId, Status, CreatedBy, ModifiedBy)
      VALUES ('15200', 'Runner', 1, 'Active', 'system', 'system');
    `);
    console.log('  Inserted 1 group: 15200 Runner (Project 1)');
  } else {
    console.log(`  Skipped (${grpCount} rows already exist)`);
  }

  // =====================================================
  // 7. DOCUMENT STATUS (from code seeds)
  // =====================================================
  console.log('--- Restoring DocumentStatus ---');
  const dsCount = (await pool.request().query('SELECT COUNT(*) as cnt FROM dbo.DocumentStatus')).recordset[0].cnt;
  if (dsCount === 0) {
    const docStatuses = [
      { name: 'In Progress', description: 'Document is being worked on', color: '#FFFF00' },
      { name: 'Released', description: 'Document has been released', color: '#00FF00' },
      { name: 'In Revision', description: 'Document is in revision', color: '#FF8000' },
      { name: 'Cancelled', description: 'Document has been cancelled', color: '#9E9E9E' },
      { name: 'Obsolete', description: 'Superseded by a newer revision', color: '#808080' },
    ];
    for (const ds of docStatuses) {
      await pool.request()
        .input('Name', sql.NVarChar(100), ds.name)
        .input('Desc', sql.NVarChar(500), ds.description)
        .input('Color', sql.NVarChar(20), ds.color)
        .query(`INSERT INTO dbo.DocumentStatus (StatusName, Description, Color, CreatedBy, ModifiedBy)
                VALUES (@Name, @Desc, @Color, 'system', 'system')`);
    }
    console.log(`  Inserted ${docStatuses.length} document statuses`);
  } else {
    console.log(`  Skipped (${dsCount} rows already exist)`);
  }

  // =====================================================
  // 8. SUBMITTAL STATUS (workflow statuses from code seeds)
  // =====================================================
  console.log('--- Restoring SubmittalStatus ---');
  const ssCount = (await pool.request().query('SELECT COUNT(*) as cnt FROM dbo.SubmittalStatus')).recordset[0].cnt;
  if (ssCount === 0) {
    const subStatuses = [
      { name: 'Released', description: 'Submittal has been released', color: '#4CAF50' },
      { name: 'Submitted', description: 'Submittal has been submitted for review', color: '#2196F3' },
      { name: 'Transmitted', description: 'Submittal has been transmitted', color: '#0080C0' },
      { name: 'Pending', description: 'Submittal is pending action', color: '#FFC107' },
      { name: 'Obsolete', description: 'Submittal is no longer applicable', color: '#9E9E9E' },
    ];
    for (const ss of subStatuses) {
      await pool.request()
        .input('Name', sql.NVarChar(100), ss.name)
        .input('Desc', sql.NVarChar(500), ss.description)
        .input('Color', sql.NVarChar(20), ss.color)
        .query(`INSERT INTO dbo.SubmittalStatus (StatusName, Description, Color, CreatedBy, ModifiedBy)
                VALUES (@Name, @Desc, @Color, 'system', 'system')`);
    }
    console.log(`  Inserted ${subStatuses.length} submittal workflow statuses`);
  } else {
    console.log(`  Skipped (${ssCount} rows already exist)`);
  }

  // =====================================================
  // 9. SUBMITTAL TYPES (USACE codes for Project 1, from code seeds)
  // =====================================================
  console.log('--- Restoring SubmittalTypes ---');
  const stCount = (await pool.request().query('SELECT COUNT(*) as cnt FROM dbo.SubmittalTypes')).recordset[0].cnt;
  if (stCount === 0) {
    const subTypes = [
      { code: 'SD-01', name: 'Preconstruction', desc: 'Preconstruction submittal documents' },
      { code: 'SD-02', name: 'Shop Drawings', desc: 'Shop drawings and fabrication details' },
      { code: 'SD-03', name: 'Product Data', desc: 'Product data sheets and specifications' },
      { code: 'SD-04', name: 'Samples', desc: 'Physical samples of materials' },
      { code: 'SD-05', name: 'Design Data', desc: 'Design calculations and data' },
      { code: 'SD-06', name: 'Test Reports', desc: 'Test reports and certifications' },
      { code: 'SD-07', name: 'Certificates', desc: 'Certificates of compliance' },
      { code: 'SD-08', name: "Manufacturer's Instructions", desc: 'Manufacturer installation and operation instructions' },
      { code: 'SD-09', name: "Manufacturer's Field Reports", desc: 'Manufacturer field service reports' },
      { code: 'SD-10', name: 'O&M Data', desc: 'Operations and Maintenance data' },
      { code: 'SD-11', name: 'Closeout', desc: 'Closeout documentation' },
    ];
    for (const pid of projectIds) {
      for (const st of subTypes) {
        await pool.request()
          .input('ProjectId', sql.Int, pid)
          .input('Type', sql.NVarChar(100), `${st.code} - ${st.name}`)
          .input('Desc', sql.NVarChar(500), st.desc)
          .query(`INSERT INTO dbo.SubmittalTypes (ProjectId, SubmittalType, Description, State, CreatedBy, ModifiedBy)
                  VALUES (@ProjectId, @Type, @Desc, 'Active', 'system', 'system')`);
      }
    }
    console.log(`  Inserted ${subTypes.length} submittal types for ${projectIds.length} project(s)`);
  } else {
    console.log(`  Skipped (${stCount} rows already exist)`);
  }

  // =====================================================
  // 10. SUBMITTAL RETURN STATUS (USACE codes for Project 1, from API snapshot)
  // =====================================================
  console.log('--- Restoring SubmittalReturnStatus ---');
  const srsCount = (await pool.request().query('SELECT COUNT(*) as cnt FROM dbo.SubmittalReturnStatus')).recordset[0].cnt;
  if (srsCount === 0) {
    const returnStatuses = [
      { name: 'A - Approved as submitted', desc: 'Approved as submitted.', color: '#00FF00', icon: 'check', resub: 'No' },
      { name: 'B - Approved except as noted', desc: 'Approved, except as noted on drawings. Resubmission not required.', color: '#00FF00', icon: 'check', resub: 'No' },
      { name: 'C - Approved - Resubmit', desc: 'Approved, except as noted on drawings. Refer to attached comments. Resubmission required.', color: '#FF0000', icon: 'error', resub: 'Yes' },
      { name: 'D - Returned separately', desc: 'Will be returned by separate correspondence.', color: '#00FF00', icon: 'check', resub: 'No' },
      { name: 'E - Disapproved', desc: 'Disapproved. Refer to attached comments.', color: '#F44336', icon: 'error', resub: 'Yes' },
      { name: 'F - Receipt acknowledged', desc: 'Receipt acknowledged.', color: '#00FF00', icon: 'check', resub: 'No' },
      { name: 'G - Other action required', desc: 'Other action required (Specify).', color: '#FFFF00', icon: 'warning', resub: 'Yes' },
      { name: 'K - Government concurs', desc: 'Government concurs with intermediate design. (For D-B contracts)', color: '#00FF00', icon: 'check', resub: 'No' },
      { name: 'Pending', desc: 'Return Status Pending', color: '#FF0000', icon: 'error', resub: 'Yes' },
      { name: 'R - Release for construction', desc: 'Design submittal is acceptable for release for construction. (For D-B contracts)', color: '#00FF00', icon: 'check', resub: 'No' },
      { name: 'X - Non-compliant', desc: 'Receipt acknowledged, does not comply with contract requirements, as noted.', color: '#FF0000', icon: 'error', resub: 'Yes' },
    ];
    for (const pid of projectIds) {
      for (const rs of returnStatuses) {
        await pool.request()
          .input('StatusName', sql.NVarChar(100), rs.name)
          .input('StatusDescription', sql.NVarChar(500), rs.desc)
          .input('Color', sql.NVarChar(20), rs.color)
          .input('Icon', sql.NVarChar(50), rs.icon)
          .input('ResubmittalRequired', sql.NVarChar(10), rs.resub)
          .input('ProjectId', sql.Int, pid)
          .input('State', sql.NVarChar(50), 'Active')
          .query(`INSERT INTO dbo.SubmittalReturnStatus (StatusName, StatusDescription, Color, Icon, ResubmittalRequired, ProjectId, State, CreatedBy, ModifiedBy)
                  VALUES (@StatusName, @StatusDescription, @Color, @Icon, @ResubmittalRequired, @ProjectId, @State, 'system', 'system')`);
      }
    }
    console.log(`  Inserted ${returnStatuses.length} return statuses for ${projectIds.length} project(s)`);
  } else {
    console.log(`  Skipped (${srsCount} rows already exist)`);
  }

  // =====================================================
  // 11. RFI STATUSES (for Projects 1 & 2, from code seeds)
  // =====================================================
  console.log('--- Restoring RFIStatuses ---');
  const rfiCount = (await pool.request().query('SELECT COUNT(*) as cnt FROM dbo.RFIStatuses')).recordset[0].cnt;
  if (rfiCount === 0) {
    const rfiStatuses = [
      { name: 'Draft', color: '#FFFF00', order: 1, icon: 'draft' },
      { name: 'Waiting for Submission', color: '#00FFFF', order: 2, icon: 'waiting' },
      { name: 'Under Review', color: '#FF0000', order: 3, icon: 'review' },
      { name: 'Closed', color: '#80FF80', order: 4, icon: 'check' },
    ];
    for (const pid of projectIds) {
      for (const rs of rfiStatuses) {
        await pool.request()
          .input('StatusName', sql.NVarChar(100), rs.name)
          .input('DisplayOrder', sql.Int, rs.order)
          .input('Color', sql.NVarChar(20), rs.color)
          .input('Icon', sql.NVarChar(50), rs.icon)
          .input('ProjectId', sql.Int, pid)
          .query(`INSERT INTO dbo.RFIStatuses (StatusName, DisplayOrder, Color, Icon, ProjectId, State, CreatedBy, ModifiedBy)
                  VALUES (@StatusName, @DisplayOrder, @Color, @Icon, @ProjectId, 'Active', 'system', 'system')`);
      }
    }
    console.log(`  Inserted ${rfiStatuses.length} RFI statuses for ${projectIds.length} project(s)`);
  } else {
    console.log(`  Skipped (${rfiCount} rows already exist)`);
  }

  // =====================================================
  // SUMMARY
  // =====================================================
  console.log('\n========================================');
  console.log('DATA RESTORE COMPLETE');
  console.log('========================================');
  console.log('\nRecovered:');
  console.log('  - Statuses (Active/Inactive)');
  console.log('  - Companies (3)');
  console.log('  - Projects (2: Barkley, Camino)');
  console.log('  - TaskTypes (10 per project)');
  console.log('  - ProductTypes (3: General, Turbine, Generator)');
  console.log('  - Groups (1: 15200 Runner for Project 1)');
  console.log('  - DocumentStatus (5)');
  console.log('  - SubmittalStatus (5 workflow statuses)');
  console.log('  - SubmittalTypes (11 USACE codes per project)');
  console.log('  - SubmittalReturnStatus (11 USACE return codes per project)');
  console.log('  - RFIStatuses (4 per project)');
  console.log('\nNOT recoverable (no data captured):');
  console.log('  - DocumentTypes (user-created data)');
  console.log('  - ContractSections (user-created data)');
  console.log('  - WBSItems (user-created data)');
  console.log('  - Documents, SubmittalItems, RFIs (user data)');
  console.log('  - ProjectTypes (user-created data)');
  console.log('  - Users / UserProjects');

  process.exit(0);
}

restore().catch(err => {
  console.error('RESTORE FAILED:', err);
  process.exit(1);
});

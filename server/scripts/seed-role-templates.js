/**
 * Seeds the 6 default system role templates with full permission matrices.
 * Safe to re-run -- skips templates that already exist by name + IsSystem=1.
 *
 * Usage: node server/scripts/seed-role-templates.js
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env.azure') });
}
const { getPool, sql } = require('../db');

const MODULES = [
  'documents', 'tasks', 'ecr', 'submittals', 'contracts',
  'rfis', 'letters', 'schedule', 'capacity', 'kpis',
  'project_setup', 'company_admin', 'member_admin', 'subscription_admin',
];

const TEMPLATES = [
  {
    name: 'Account Admin',
    description: 'Full access to all modules and administration',
    isDefault: false,
    permissions: {
      documents: 'admin', tasks: 'admin', ecr: 'admin', submittals: 'admin',
      contracts: 'admin', rfis: 'admin', letters: 'admin', schedule: 'admin',
      capacity: 'admin', kpis: 'admin', project_setup: 'admin',
      company_admin: 'admin', member_admin: 'admin', subscription_admin: 'admin',
    },
  },
  {
    name: 'Project Manager',
    description: 'Full project access with schedule and KPI visibility',
    isDefault: true,
    permissions: {
      documents: 'admin', tasks: 'admin', ecr: 'admin', submittals: 'admin',
      contracts: 'admin', rfis: 'admin', letters: 'admin', schedule: 'admin',
      capacity: 'view', kpis: 'admin', project_setup: 'admin',
      company_admin: 'none', member_admin: 'none', subscription_admin: 'none',
    },
  },
  {
    name: 'Document Controller',
    description: 'Manages documents and submittals with view access to other modules',
    isDefault: false,
    permissions: {
      documents: 'admin', tasks: 'view', ecr: 'edit', submittals: 'admin',
      contracts: 'view', rfis: 'view', letters: 'view', schedule: 'view',
      capacity: 'none', kpis: 'view', project_setup: 'edit',
      company_admin: 'none', member_admin: 'none', subscription_admin: 'none',
    },
  },
  {
    name: 'Engineer',
    description: 'Edit access to engineering modules with view access to contracts',
    isDefault: false,
    permissions: {
      documents: 'edit', tasks: 'edit', ecr: 'edit', submittals: 'edit',
      contracts: 'view', rfis: 'edit', letters: 'edit', schedule: 'view',
      capacity: 'view', kpis: 'view', project_setup: 'none',
      company_admin: 'none', member_admin: 'none', subscription_admin: 'none',
    },
  },
  {
    name: 'Reviewer',
    description: 'Read-only access to all project modules',
    isDefault: false,
    permissions: {
      documents: 'view', tasks: 'view', ecr: 'view', submittals: 'view',
      contracts: 'view', rfis: 'view', letters: 'view', schedule: 'view',
      capacity: 'none', kpis: 'view', project_setup: 'none',
      company_admin: 'none', member_admin: 'none', subscription_admin: 'none',
    },
  },
  {
    name: 'External Collaborator',
    description: 'Limited access for external partners and subcontractors',
    isDefault: false,
    permissions: {
      documents: 'view', tasks: 'none', ecr: 'none', submittals: 'view',
      contracts: 'none', rfis: 'view', letters: 'view', schedule: 'none',
      capacity: 'none', kpis: 'none', project_setup: 'none',
      company_admin: 'none', member_admin: 'none', subscription_admin: 'none',
    },
  },
];

async function seed() {
  const pool = await getPool();

  for (const tmpl of TEMPLATES) {
    const existing = await pool.request()
      .input('name', sql.NVarChar(100), tmpl.name)
      .query('SELECT Id FROM dbo.RoleTemplates WHERE Name = @name AND IsSystem = 1');

    let roleId;
    if (existing.recordset.length > 0) {
      roleId = existing.recordset[0].Id;
      console.log(`Role template "${tmpl.name}" already exists (Id=${roleId}), updating permissions`);
    } else {
      const result = await pool.request()
        .input('name', sql.NVarChar(100), tmpl.name)
        .input('description', sql.NVarChar(500), tmpl.description)
        .input('isDefault', sql.Bit, tmpl.isDefault ? 1 : 0)
        .query(`
          INSERT INTO dbo.RoleTemplates (Name, Description, IsDefault, IsSystem, CompanyId)
          OUTPUT INSERTED.Id
          VALUES (@name, @description, @isDefault, 1, NULL)
        `);
      roleId = result.recordset[0].Id;
      console.log(`Created role template "${tmpl.name}" (Id=${roleId})`);
    }

    for (const mod of MODULES) {
      const level = tmpl.permissions[mod] || 'none';
      await pool.request()
        .input('roleId', sql.Int, roleId)
        .input('module', sql.NVarChar(50), mod)
        .input('level', sql.NVarChar(20), level)
        .query(`
          MERGE dbo.RoleTemplatePermissions AS t
          USING (SELECT @roleId AS RoleTemplateId, @module AS Module) AS s
            ON t.RoleTemplateId = s.RoleTemplateId AND t.Module = s.Module
          WHEN MATCHED THEN UPDATE SET AccessLevel = @level
          WHEN NOT MATCHED THEN INSERT (RoleTemplateId, Module, AccessLevel) VALUES (@roleId, @module, @level);
        `);
    }
  }

  console.log('Seed complete: 6 system role templates with 14 module permissions each');
  process.exit(0);
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});

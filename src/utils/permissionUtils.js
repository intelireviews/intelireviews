/**
 * Permission utilities for role-based UI visibility.
 * Aligns with server/middleware/permissions.js (LEVEL_HIERARCHY) and RoleTemplatePermissions.
 */

export const LEVEL_HIERARCHY = { none: 0, view: 1, create: 2, edit: 3, admin: 4 };
const MIN_VIEW = LEVEL_HIERARCHY.view;

/**
 * Build a per-module maximum access level from /api/members/me permissions.
 * @param {Array<{ ProjectId: number, Module: string, AccessLevel: string }>} permissions
 * @param {number|null} selectedProjectId - If set, use only this project's permissions; else max across all projects.
 * @returns {Record<string, string>} module -> 'none' | 'view' | 'create' | 'edit' | 'admin'
 */
export function buildModuleAccess(permissions, selectedProjectId) {
  const map = {};
  if (!permissions || !Array.isArray(permissions)) return map;

  for (const p of permissions) {
    const projectId = p.ProjectId != null ? Number(p.ProjectId) : null;
    if (selectedProjectId != null && projectId !== selectedProjectId) continue;
    const module = p.Module;
    const level = (p.AccessLevel || 'none').toLowerCase();
    const current = map[module];
    const currentRank = LEVEL_HIERARCHY[current] ?? -1;
    const newRank = LEVEL_HIERARCHY[level] ?? -1;
    if (newRank > currentRank) map[module] = level;
  }
  return map;
}

/**
 * Tab key -> backend module name(s). Contract Sections API uses project_config; seed uses contracts.
 * Use array to allow either module to grant access.
 */
export const TAB_TO_MODULES = {
  mytasks: ['tasks'],
  documents: ['documents'],
  pdfviewer: ['documents'],
  tasks: ['tasks'],
  ecr: ['ecr'],
  designreviews: ['designreviews'],
  designreviewtypes: ['designreviews'],
  submittals: ['submittals'],
  contracts: ['contracts', 'project_config'],
  rfis: ['rfis'],
  letters: ['letters'],
  schedule: ['schedule'],
  capacity: ['capacity'],
  actualHours: ['capacity'],
  scheduleUnified: ['schedule'],
  engineeringCapacity: ['capacity'],
  kpis: ['kpis'],
  rfikpis: ['kpis'],
  submittalkpis: ['kpis'],
  letterkpis: ['kpis'],
  documentrevisionkpis: ['kpis'],
  ecrkpis: ['kpis'],
  tasktypemgmt: ['project_setup'],
  wbs: ['project_setup'],
  groups: ['project_setup'],
  functions: ['project_setup'],
  submittalstatuses: ['project_setup'],
  submittaltype: ['project_setup'],
  letterstatusmgmt: ['project_setup'],
  projects: ['projects', 'project_setup'],
  documenttype: ['project_setup'],
  producttype: ['project_setup'],
  submittalstatusmgmt: ['project_setup'],
  documentstatusmgmt: ['project_setup'],
  ecrstatusmgmt: ['project_setup'],
  designreviewtypes: ['project_setup'],
  companies: ['company_admin'],
  members: ['member_admin'],
  systemmonitor: ['subscription_admin'],
};

/**
 * Whether the user can view a tab (at least view access for one of its modules).
 * @param {string} tabKey - activeTab value
 * @param {Record<string, string>} moduleAccess - from buildModuleAccess
 * @param {boolean} isAccountAdmin
 */
export function canViewTab(tabKey, moduleAccess, isAccountAdmin) {
  if (isAccountAdmin) return true;
  const modules = TAB_TO_MODULES[tabKey];
  if (!modules) return true; // unknown tab: allow (e.g. legacy)
  const arr = Array.isArray(modules) ? modules : [modules];
  for (const mod of arr) {
    const level = moduleAccess[mod] || 'none';
    const rank = LEVEL_HIERARCHY[level] ?? 0;
    if (rank >= MIN_VIEW) return true;
  }
  return false;
}

/** Tab keys in display order for picking first allowed tab. */
export const ALL_TAB_KEYS_ORDERED = [
  'mytasks',
  'documents',
  'tasks',
  'ecr',
  'designreviews',
  'submittals',
  'contracts',
  'rfis',
  'letters',
  'schedule',
  'capacity',
  'scheduleUnified',
  'engineeringCapacity',
  'kpis',
  'rfikpis',
  'submittalkpis',
  'letterkpis',
  'documentrevisionkpis',
  'ecrkpis',
  'tasktypemgmt',
  'wbs',
  'groups',
  'functions',
  'submittalstatuses',
  'submittaltype',
  'designreviewtypes',
  'letterstatusmgmt',
  'projects',
  'documenttype',
  'producttype',
  'submittalstatusmgmt',
  'documentstatusmgmt',
  'ecrstatusmgmt',
  'companies',
  'members',
  'systemmonitor',
  'pdfviewer',
];

/**
 * First tab key the user can view, or fallback.
 * @param {Record<string, string>} moduleAccess
 * @param {boolean} isAccountAdmin
 * @param {string} fallback - e.g. 'documents'
 */
export function getFirstAllowedTab(moduleAccess, isAccountAdmin, fallback = 'documents') {
  for (const tab of ALL_TAB_KEYS_ORDERED) {
    if (canViewTab(tab, moduleAccess, isAccountAdmin)) return tab;
  }
  return fallback;
}

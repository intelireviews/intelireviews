/**
 * Centralized application constants.
 * These values are currently hardcoded but should eventually be database-driven.
 * Having them in one file makes future migration to the API/DB straightforward.
 */

export const PRIORITY_OPTIONS = ['Low', 'Normal', 'High', 'Urgent'];

export const SUBMITTAL_PRIORITY_OPTIONS = ['Low', 'Medium', 'High', 'Critical'];

export const COST_IMPACT_OPTIONS = ['Yes', 'No', 'Unknown', '-'];

export const SCHEDULE_IMPACT_OPTIONS = ['Yes', 'No', 'Unknown', '-'];

export const REVIEW_INTENT_OPTIONS = ['For Information', 'For Approval'];

export const YES_NO_OPTIONS = ['Yes', 'No'];

export const ACTIVE_INACTIVE_OPTIONS = ['Active', 'Inactive'];

export const RFI_ICON_OPTIONS = [
  { value: 'e-circle-check', text: 'Check Circle' },
  { value: 'e-circle-close', text: 'Close Circle' },
  { value: 'e-clock', text: 'Clock' },
  { value: 'e-circle-info', text: 'Info Circle' },
  { value: 'e-warning', text: 'Warning' },
  { value: 'e-arrow-right', text: 'Arrow Right' },
  { value: 'e-send', text: 'Send' },
  { value: 'e-undo', text: 'Undo' },
];

export const SUBMITTAL_ICON_OPTIONS = [
  { value: 'e-circle-check', text: 'Check Circle' },
  { value: 'e-circle-close', text: 'Close Circle' },
  { value: 'e-clock', text: 'Clock' },
  { value: 'e-circle-info', text: 'Info' },
  { value: 'e-warning', text: 'Warning' },
  { value: 'e-arrow-right', text: 'Arrow Right' },
  { value: 'e-send', text: 'Send' },
  { value: 'e-undo', text: 'Undo' },
];

export const COLOR_PALETTE = [
  '#28a745', '#dc3545', '#ffc107', '#17a2b8',
  '#6f42c1', '#e83e8c', '#fd7e14', '#20c997',
  '#6c757d', '#007bff', '#343a40', '#f8f9fa',
];

export const DEFAULT_STATUS = 'Active';

/** Hardcoded RFI statuses (Draft → Under Review → Closed; rejected workflow goes back to Draft) */
export const RFI_STATUSES = [
  { name: 'Draft', color: '#FFFF00', order: 1, icon: 'draft', iconClass: 'e-edit' },
  { name: 'Under Review', color: '#FF0000', order: 2, icon: 'review', iconClass: 'e-description' },
  { name: 'Closed', color: '#80FF80', order: 3, icon: 'check', iconClass: 'e-circle-check' },
];

import { HR_ROLES, TL_ROLES } from '../leave-roles.js';

const DIRECT_ADMIN_ROLE_CODES = new Set([...TL_ROLES, ...HR_ROLES]);

function normaliseRole(value) {
  return String(value || '').trim().toUpperCase();
}

/**
 * Team Leaders and HR are senior approvers, so their own requests skip the
 * TL/HR stages and enter the existing Admin approval queue directly.
 * Employees and interns retain the normal TL -> HR -> Admin workflow.
 */
export function initialEmployeeRequestStatus(empRole) {
  return DIRECT_ADMIN_ROLE_CODES.has(normaliseRole(empRole))
    ? 'PENDING_ADMIN'
    : 'PENDING_TL';
}

import { HR_ROLES, TL_ROLES, MANAGER_ROLES } from '../leave-roles.js';

const DIRECT_ADMIN_ROLE_CODES = new Set([
  ...TL_ROLES,
  ...HR_ROLES,
  ...MANAGER_ROLES,
]);

/**
 * Checks whether an actor or role qualifies as a Team Leader, HR, or Management,
 * which means their requests skip subordinate review and go directly to Admin approval.
 */
export function isDirectAdminApprover(roleOrActor, department = '') {
  let role = '';
  let dept = '';

  if (roleOrActor && typeof roleOrActor === 'object') {
    role = String(roleOrActor.emp_role || '').trim();
    dept = String(roleOrActor.department || department || '').trim();
  } else {
    role = String(roleOrActor || '').trim();
    dept = String(department || '').trim();
  }

  const rUpper = role.toUpperCase();
  // Normalize spaces, dots, hyphens: "TEAM LEADER" -> "TEAM_LEADER", "SR. HR" -> "SR_HR"
  const rNorm = rUpper.replace(/[\s\.-]+/g, '_').replace(/_+/g, '_');
  const dUpper = dept.toUpperCase();

  // 1. Exact or normalized role code match
  if (DIRECT_ADMIN_ROLE_CODES.has(rNorm) || DIRECT_ADMIN_ROLE_CODES.has(rUpper)) {
    return true;
  }

  // 2. Team Leader role variations
  if (
    rNorm === 'TL' ||
    rNorm === 'TEAM_LEADER' ||
    rNorm === 'TEAM_LEAD' ||
    rUpper.includes('LEADER') ||
    rUpper.includes('LEAD') ||
    rNorm.startsWith('TL_') ||
    rNorm.endsWith('_TL') ||
    rNorm.includes('_TL_')
  ) {
    return true;
  }

  // 3. HR role variations
  if (
    rNorm === 'HR' ||
    rNorm === 'SR_HR' ||
    rNorm === 'HR_TL' ||
    rUpper === 'HUMAN RESOURCE' ||
    rNorm.startsWith('HR_') ||
    rNorm.endsWith('_HR') ||
    rNorm.includes('_HR_')
  ) {
    return true;
  }

  // 4. Department is HR / Human Resource
  if (dUpper === 'HR' || dUpper.includes('HUMAN RESOURCE') || dUpper.includes('HR')) {
    return true;
  }

  // 5. Manager / Management / Admin / Head
  if (
    rNorm === 'ADMIN' ||
    rNorm === 'MANAGER' ||
    rUpper.includes('ADMIN') ||
    rUpper.includes('MANAGER') ||
    rUpper.includes('HEAD')
  ) {
    return true;
  }

  return false;
}

/**
 * Team Leaders and HR are senior approvers, so their own requests skip the
 * TL/HR stages and enter the existing Admin approval queue directly (PENDING_ADMIN).
 * Regular employees and interns retain the normal TL -> HR -> Admin workflow (PENDING_TL).
 */
export function initialEmployeeRequestStatus(roleOrActor, department = '') {
  return isDirectAdminApprover(roleOrActor, department) ? 'PENDING_ADMIN' : 'PENDING_TL';
}

/**
 * Resolves the initial approval status for an employee request:
 * - TL/HR/Managers -> PENDING_ADMIN
 * - Employees/Interns with an assigned TL or matching department TL -> PENDING_TL
 * - Employees/Interns with NO TL in their department (e.g. Video Editing) -> PENDING_HR directly
 */
export async function resolveEmployeeInitialStatus(db, actor, baseStatus = initialEmployeeRequestStatus(actor)) {
  if (baseStatus !== 'PENDING_TL' || !db?.employees?.findFirst) return baseStatus;
  if (actor?.team_leader_id) return 'PENDING_TL';

  const rawDept = typeof actor?.department === 'string' ? actor.department.trim() : '';
  const empDept = rawDept && rawDept !== '—' ? rawDept : '';
  const rawTeam = typeof actor?.phone === 'string' ? actor.phone.trim() : '';
  const empTeam = rawTeam && rawTeam.toLowerCase() !== 'none' && rawTeam !== '—' ? rawTeam : '';

  if (empTeam) {
    const teamTl = await db.employees.findFirst({
      where: {
        status: 'ACTIVE',
        emp_role: { in: TL_ROLES },
        id: { not: actor.id },
        phone: { equals: empTeam, mode: 'insensitive' },
      },
      select: { id: true },
    });
    return teamTl ? 'PENDING_TL' : 'PENDING_HR';
  }

  const role = String(actor?.emp_role || '').toUpperCase();
  const impliedDept =
    empDept ||
    (['BDA_INTERN', 'BDE_FULLTIME', 'SR_BDE'].includes(role)
      ? 'Sales'
      : ['LGA_INTERN', 'LGE_FULLTIME', 'SR_LGE'].includes(role)
        ? 'Marketing'
        : '');

  if (impliedDept) {
    const tlRoles =
      impliedDept.toLowerCase() === 'sales'
        ? ['TL_SALES', 'SR_TL_SALES', 'TEAM_LEADER']
        : impliedDept.toLowerCase() === 'marketing'
          ? ['TL_MARKETING', 'SR_TL_MARKETING', 'TEAM_LEADER']
          : impliedDept.toLowerCase() === 'hr'
            ? ['HR_TL', 'TEAM_LEADER']
            : TL_ROLES;

    const deptCondition =
      impliedDept.toLowerCase() === 'sales' || impliedDept.toLowerCase() === 'marketing'
        ? { OR: [{ department: { equals: impliedDept, mode: 'insensitive' } }, { department: null }] }
        : { department: { equals: impliedDept, mode: 'insensitive' } };

    const deptTl = await db.employees.findFirst({
      where: {
        status: 'ACTIVE',
        emp_role: { in: tlRoles },
        id: { not: actor.id },
        AND: [
          {
            OR: [
              { phone: null },
              { phone: '' },
              { phone: { equals: 'None', mode: 'insensitive' } },
              { phone: '—' },
            ],
          },
          deptCondition,
        ],
      },
      select: { id: true },
    });
    return deptTl ? 'PENDING_TL' : 'PENDING_HR';
  }

  const generalTl = await db.employees.findFirst({
    where: {
      status: 'ACTIVE',
      emp_role: 'TEAM_LEADER',
      department: null,
      OR: [{ phone: null }, { phone: '' }, { phone: { equals: 'None', mode: 'insensitive' } }, { phone: '—' }],
      id: { not: actor.id },
    },
    select: { id: true },
  });
  return generalTl ? 'PENDING_TL' : 'PENDING_HR';
}

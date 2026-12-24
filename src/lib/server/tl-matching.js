import { TL_ROLES, HR_ROLES, MANAGER_ROLES } from '../leave-roles.js';

function norm(val) {
  return typeof val === 'string' ? val.trim().toLowerCase() : '';
}

function cleanTeam(val) {
  const s = typeof val === 'string' ? val.trim() : '';
  if (!s || s.toLowerCase() === 'none' || s === '—') return null;
  return s;
}

function roleImpliedDepartment(role) {
  if (['TL_SALES', 'SR_TL_SALES'].includes(role)) return 'Sales';
  if (['TL_MARKETING', 'SR_TL_MARKETING'].includes(role)) return 'Marketing';
  if (role === 'HR_TL') return 'HR';
  return null;
}

/**
 * Builds the Prisma where clause for filtering employees whose requests
 * this TL (or Manager/HR) can view.
 *
 * Strict team isolation:
 * 1. Direct assignment (employee.team_leader_id === actor.id) always matches.
 * 2. If TL belongs to a named team (actor.phone), ONLY match employees in that same team
 *    who are not assigned to a different team_leader_id.
 * 3. Otherwise, if TL has a department (or role-implied dept), match employees in that
 *    department who do not belong to a different named team or different team_leader_id.
 * 4. General TL without team/dept sees only direct reports or completely unassigned employees.
 * 5. Self-exclusion: an employee never reviews their own requests (id != actor.id).
 */
export function buildTLEmployeeFilter(actor) {
  if (!actor) return { id: '00000000-0000-0000-0000-000000000000' };

  // Management and Admins have global review visibility
  if (MANAGER_ROLES.includes(actor.emp_role)) {
    return { id: { not: actor.id } };
  }

  const conditions = [
    // 1. Explicit direct report assignment
    { team_leader_id: actor.id },
  ];

  const actorTeam = cleanTeam(actor.phone);
  const actorDept = cleanTeam(actor.department);
  const effectiveDept = actorDept || roleImpliedDepartment(actor.emp_role);

  if (!actorTeam && !effectiveDept) {
    // General TEAM_LEADER with no department/team scope has org-wide TL visibility (excluding self).
    return { id: { not: actor.id } };
  }

  if (actorTeam) {
    // Strict named-team match: do not leak other teams from the same department.
    conditions.push({
      AND: [
        { phone: { equals: actorTeam, mode: 'insensitive' } },
        { OR: [{ team_leader_id: null }, { team_leader_id: actor.id }] },
      ],
    });
  } else if (effectiveDept) {
    // Department-level TL (no named team): match unassigned-team employees in the same department.
    conditions.push({
      AND: [
        { department: { equals: effectiveDept, mode: 'insensitive' } },
        { OR: [{ team_leader_id: null }, { team_leader_id: actor.id }] },
        {
          OR: [
            { phone: null },
            { phone: '' },
            { phone: { equals: 'None', mode: 'insensitive' } },
            { phone: '—' },
            { phone: { equals: effectiveDept, mode: 'insensitive' } },
          ],
        },
      ],
    });
  }

  return {
    OR: conditions,
    id: { not: actor.id },
  };
}

/**
 * Checks whether this TL (or Manager/HR) is authorized to review/action
 * an employee's request.
 */
export function canTLReviewEmployee(actor, employee) {
  if (!actor || !employee) return false;
  // Cannot review own requests
  if (employee.id === actor.id) return false;

  // Management and Admins can review all
  if (MANAGER_ROLES.includes(actor.emp_role)) return true;

  // Pure HR roles (HR, SR_HR) can act as fallback reviewer if needed
  if (HR_ROLES.includes(actor.emp_role) && !TL_ROLES.includes(actor.emp_role)) return true;

  // 1. Direct assignment always allowed
  if (employee.team_leader_id && employee.team_leader_id === actor.id) return true;

  // If employee is explicitly assigned to a different TL, block cross-TL review
  if (employee.team_leader_id && employee.team_leader_id !== actor.id) return false;

  const actorTeam = norm(cleanTeam(actor.phone));
  const empTeam = norm(cleanTeam(employee.phone));
  const actorDept = norm(cleanTeam(actor.department));
  const empDept = norm(cleanTeam(employee.department));
  const effectiveDept = actorDept || norm(roleImpliedDepartment(actor.emp_role));

  // 2. Named team TL: must match the exact same team
  if (actorTeam) {
    return Boolean(empTeam && actorTeam === empTeam);
  }

  // 3. Department-level TL (no named team): employee must be in same dept and not in another named team
  if (effectiveDept) {
    if (empTeam && empTeam !== effectiveDept) return false;
    return empDept === effectiveDept;
  }

  // 4. General TL with no team/dept can review employees not assigned to another TL
  return true;
}

/**
 * Builds the Prisma where clause for HR roles (HR, HR_TL, SR_HR) and Managers
 * at the PENDING_HR stage. HR reviews requests across all departments (excluding self).
 */
export function buildHREmployeeFilter(actor) {
  if (!actor) return { id: '00000000-0000-0000-0000-000000000000' };
  if (MANAGER_ROLES.includes(actor.emp_role) || HR_ROLES.includes(actor.emp_role)) {
    return { id: { not: actor.id } };
  }
  return { id: '00000000-0000-0000-0000-000000000000' };
}

/**
 * Checks whether this HR user (HR, HR_TL, SR_HR) or Manager is authorized to
 * review/action an employee's request at the PENDING_HR stage.
 */
export function canHRReviewEmployee(actor, employee) {
  if (!actor || !employee) return false;
  if (employee.id === actor.id) return false;
  if (MANAGER_ROLES.includes(actor.emp_role) || HR_ROLES.includes(actor.emp_role)) return true;
  return false;
}

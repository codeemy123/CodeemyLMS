import { TL_ROLES, HR_ROLES, MANAGER_ROLES } from '../leave-roles.js';

function norm(val) {
  return typeof val === 'string' ? val.trim().toLowerCase() : '';
}

/**
 * Builds the Prisma where clause for filtering employees whose requests
 * this TL (or Manager/HR) can view.
 *
 * Scenarios supported:
 * 1. Direct assignment (employee.team_leader_id === actor.id).
 * 2. Team Name matching (employee.phone matches actor.phone or actor.department).
 * 3. Department matching (employee.department matches actor.department or actor.phone).
 * 4. Role-based matching (e.g. Sales Intern -> Sales TL, Marketing Intern -> Marketing TL).
 * 5. General TL / unassigned TL: sees all pending TL requests across the company.
 * 6. Self-exclusion: an employee never reviews their own requests (id != actor.id).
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

  const actorTeam = actor.phone && actor.phone !== 'None' ? actor.phone.trim() : null;
  const actorDept = actor.department?.trim() || null;
  const role = actor.emp_role;

  // 2. Team Name match (stored in phone)
  if (actorTeam) {
    conditions.push({ phone: { equals: actorTeam, mode: 'insensitive' } });
    conditions.push({ department: { equals: actorTeam, mode: 'insensitive' } });
  }

  // 3. Department match
  if (actorDept) {
    conditions.push({ department: { equals: actorDept, mode: 'insensitive' } });
    conditions.push({ phone: { equals: actorDept, mode: 'insensitive' } });
  }

  // 4. Role-based TL matches
  if (['TL_SALES', 'SR_TL_SALES'].includes(role)) {
    conditions.push({ department: { equals: 'Sales', mode: 'insensitive' } });
    conditions.push({ phone: { equals: 'Sales', mode: 'insensitive' } });
    conditions.push({
      AND: [
        { emp_role: { in: ['BDA_INTERN', 'BDE_FULLTIME', 'SR_BDE', 'TRAINING_INTERN', 'PROBATION', 'INTERN'] } },
        { OR: [{ department: { equals: 'Sales', mode: 'insensitive' } }, { department: null }] },
      ],
    });
  }

  if (['TL_MARKETING', 'SR_TL_MARKETING'].includes(role)) {
    conditions.push({ department: { equals: 'Marketing', mode: 'insensitive' } });
    conditions.push({ phone: { equals: 'Marketing', mode: 'insensitive' } });
    conditions.push({
      AND: [
        { emp_role: { in: ['LGA_INTERN', 'LGE_FULLTIME', 'SR_LGE', 'TRAINING_INTERN', 'PROBATION', 'INTERN'] } },
        { OR: [{ department: { equals: 'Marketing', mode: 'insensitive' } }, { department: null }] },
      ],
    });
  }

  if (role === 'HR_TL') {
    conditions.push({ department: { equals: 'HR', mode: 'insensitive' } });
    conditions.push({ phone: { equals: 'HR', mode: 'insensitive' } });
    conditions.push({
      AND: [
        { emp_role: { in: ['TRAINING_INTERN', 'PROBATION', 'INTERN'] } },
        { OR: [{ department: { equals: 'HR', mode: 'insensitive' } }, { department: null }] },
      ],
    });
  }

  // 5. If the TL has no department and no specific team (e.g. general TEAM_LEADER):
  // They are a general Team Leader for the organisation and can review all pending TL leaves!
  const hasSpecificScope = Boolean(
    actorTeam ||
    actorDept ||
    ['TL_SALES', 'SR_TL_SALES', 'TL_MARKETING', 'SR_TL_MARKETING', 'HR_TL'].includes(role)
  );

  if (!hasSpecificScope) {
    return { id: { not: actor.id } };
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

  // HR roles can act as fallback reviewer if needed
  if (HR_ROLES.includes(actor.emp_role)) return true;

  // 1. Direct assignment
  if (employee.team_leader_id && employee.team_leader_id === actor.id) return true;

  const actorTeam = norm(actor.phone && actor.phone !== 'None' ? actor.phone : '');
  const actorDept = norm(actor.department);
  const empTeam = norm(employee.phone && employee.phone !== 'None' ? employee.phone : '');
  const empDept = norm(employee.department);
  const empRole = norm(employee.emp_role);
  const actorRole = actor.emp_role;

  // If both actor and employee belong to specific different named teams,
  // they cannot cross-review each other (unless direct team_leader_id match above)
  if (actorTeam && empTeam && actorTeam !== 'none' && empTeam !== 'none' && actorTeam !== empTeam) {
    return false;
  }

  // 2. Team match
  if (actorTeam && (actorTeam === empTeam || actorTeam === empDept)) return true;
  if (empTeam && (empTeam === actorDept || empTeam === actorTeam)) return true;

  // 3. Department match
  if (actorDept && (actorDept === empDept || actorDept === empTeam)) return true;

  // 4. Role-based TL matches
  if (['TL_SALES', 'SR_TL_SALES'].includes(actorRole)) {
    if (empDept === 'sales' || empTeam === 'sales') return true;
    if (['bda_intern', 'bde_fulltime', 'sr_bde'].includes(empRole)) return true;
    if (['training_intern', 'probation', 'intern'].includes(empRole) && (!empDept || empDept === 'sales')) return true;
  }

  if (['TL_MARKETING', 'SR_TL_MARKETING'].includes(actorRole)) {
    if (empDept === 'marketing' || empTeam === 'marketing') return true;
    if (['lga_intern', 'lge_fulltime', 'sr_lge'].includes(empRole)) return true;
    if (['training_intern', 'probation', 'intern'].includes(empRole) && (!empDept || empDept === 'marketing')) return true;
  }

  if (actorRole === 'HR_TL') {
    if (empDept === 'hr' || empTeam === 'hr') return true;
    if (['training_intern', 'probation', 'intern'].includes(empRole) && (!empDept || empDept === 'hr')) return true;
  }

  // 5. General TL with no department/team restrictions can review any employee
  const hasSpecificScope = Boolean(
    actorTeam ||
    actorDept ||
    ['TL_SALES', 'SR_TL_SALES', 'TL_MARKETING', 'SR_TL_MARKETING', 'HR_TL'].includes(actorRole)
  );
  if (!hasSpecificScope) return true;

  return false;
}

/**
 * Builds the Prisma where clause for HR_TL (or Manager) filtering at the PENDING_HR stage.
 * Only HR_TL (and Managers) can review HR-stage requests, scoped by their assigned department.
 */
export function buildHREmployeeFilter(actor) {
  if (!actor) return { id: '00000000-0000-0000-0000-000000000000' };
  if (MANAGER_ROLES.includes(actor.emp_role)) {
    return { id: { not: actor.id } };
  }
  if (actor.emp_role !== 'HR_TL') {
    return { id: '00000000-0000-0000-0000-000000000000' };
  }

  const actorDept = actor.department?.trim() || null;
  if (!actorDept || actorDept.toLowerCase() === 'all') {
    return { id: { not: actor.id } };
  }

  const conditions = [
    { team_leader_id: actor.id },
    { department: { equals: actorDept, mode: 'insensitive' } },
  ];
  const actorTeam = actor.phone && actor.phone !== 'None' ? actor.phone.trim() : null;
  if (actorTeam) {
    conditions.push({ phone: { equals: actorTeam, mode: 'insensitive' } });
  }

  return {
    OR: conditions,
    id: { not: actor.id },
  };
}

/**
 * Checks whether this HR_TL (or Manager) is authorized to review/action
 * an employee's request at the PENDING_HR stage (department-scoped).
 */
export function canHRReviewEmployee(actor, employee) {
  if (!actor || !employee) return false;
  if (employee.id === actor.id) return false;
  if (MANAGER_ROLES.includes(actor.emp_role)) return true;
  if (actor.emp_role !== 'HR_TL') return false;

  const actorDept = norm(actor.department);
  if (!actorDept || actorDept === 'all') return true;

  if (employee.team_leader_id && employee.team_leader_id === actor.id) return true;
  if (norm(employee.department) === actorDept) return true;

  const actorTeam = norm(actor.phone && actor.phone !== 'None' ? actor.phone : '');
  const empTeam = norm(employee.phone && employee.phone !== 'None' ? employee.phone : '');
  if (actorTeam && empTeam && actorTeam === empTeam) return true;

  return false;
}

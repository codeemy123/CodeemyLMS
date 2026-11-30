import { leaveAdminAuthenticated } from '@/lib/server/leave-auth';
import { assertOrigin, ApiError, jsonBody } from '@/lib/server/api';
import { MANAGER_ROLES } from '@/lib/leave-roles';
import {
  getDynamicTeams,
  getDynamicDepartments,
  getDynamicRoles,
  getDynamicAttendanceIps,
  setSetting,
  PROTECTED_ROLE_VALUES,
} from '@/lib/server/organization-settings';

export const runtime = 'nodejs';

const IP_V4_REGEX = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

export const GET = leaveAdminAuthenticated(async (_req, _ctx, _actor, db) => {
  const [teams, departments, roles, attendanceIps, employees] = await Promise.all([
    getDynamicTeams(),
    getDynamicDepartments(),
    getDynamicRoles(),
    getDynamicAttendanceIps(),
    db.employees.findMany({
      where: { status: { not: 'DELETED' } },
      select: { department: true, phone: true, emp_role: true },
    }),
  ]);

  // Compute counts for teams, departments, and roles
  const teamCounts = {};
  const deptCounts = {};
  const roleCounts = {};

  for (const emp of employees) {
    const t = emp.phone || 'None';
    teamCounts[t] = (teamCounts[t] || 0) + 1;

    const d = emp.department || 'No Department';
    deptCounts[d] = (deptCounts[d] || 0) + 1;

    const r = emp.emp_role;
    roleCounts[r] = (roleCounts[r] || 0) + 1;
  }

  return {
    teams: teams.map(t => ({ name: t, count: teamCounts[t] || 0 })),
    departments: departments.map(d => ({ name: d, count: deptCounts[d] || 0 })),
    roles: roles.map(r => ({ ...r, count: roleCounts[r.value] || 0 })),
    attendanceIps,
  };
}, MANAGER_ROLES);

export const POST = leaveAdminAuthenticated(async (request, _ctx, _actor, db) => {
  assertOrigin(request);
  const body = await jsonBody(request);
  const { type, action } = body;

  if (!type || !action) throw new ApiError(400, 'Type and action are required.');

  // ══════════════════════════════════════════════════════════════════
  // 1. TEAM MANAGEMENT
  // ══════════════════════════════════════════════════════════════════
  if (type === 'team') {
    const currentTeams = await getDynamicTeams();

    if (action === 'add') {
      const name = (body.name || '').trim();
      if (!name) throw new ApiError(400, 'Team name cannot be empty.');
      if (name.length > 20) throw new ApiError(400, 'Team name must be 20 characters or less.');
      if (currentTeams.some(t => t.toLowerCase() === name.toLowerCase())) {
        throw new ApiError(409, `Team "${name}" already exists.`);
      }
      const updated = [...currentTeams, name];
      await setSetting('teams', updated);
      return { success: true, message: `Team "${name}" added successfully.`, teams: updated };
    }

    if (action === 'edit') {
      const oldName = (body.oldName || '').trim();
      const newName = (body.newName || '').trim();
      if (!oldName || !newName) throw new ApiError(400, 'Old and new team names are required.');
      if (oldName === 'None') throw new ApiError(400, 'Default team "None" cannot be renamed.');
      if (newName.length > 20) throw new ApiError(400, 'Team name must be 20 characters or less.');
      if (!currentTeams.includes(oldName)) throw new ApiError(404, `Team "${oldName}" not found.`);
      if (oldName !== newName && currentTeams.some(t => t.toLowerCase() === newName.toLowerCase())) {
        throw new ApiError(409, `Team "${newName}" already exists.`);
      }

      const updated = currentTeams.map(t => (t === oldName ? newName : t));
      await setSetting('teams', updated);

      // Automatically update assigned employees in database!
      const res = await db.employees.updateMany({
        where: { phone: oldName },
        data: { phone: newName },
      });

      return {
        success: true,
        message: `Team renamed to "${newName}". Updated ${res.count} assigned employee(s).`,
        teams: updated,
      };
    }

    if (action === 'delete') {
      const name = (body.name || '').trim();
      if (!name) throw new ApiError(400, 'Team name is required.');
      if (name === 'None') throw new ApiError(400, 'Default team "None" cannot be deleted.');

      const assignedCount = await db.employees.count({
        where: { phone: name, status: { not: 'DELETED' } },
      });

      // If assigned employees exist and no reassign target was supplied, return warning
      if (assignedCount > 0 && body.reassignTo === undefined) {
        return {
          warning: true,
          count: assignedCount,
          message: `${assignedCount} employee(s) are assigned to team "${name}". Please choose a team to reassign them to.`,
        };
      }

      // Reassign if specified
      if (assignedCount > 0 && body.reassignTo) {
        const target = body.reassignTo.trim();
        await db.employees.updateMany({
          where: { phone: name },
          data: { phone: target },
        });
      }

      const updated = currentTeams.filter(t => t !== name);
      await setSetting('teams', updated);

      return {
        success: true,
        message: `Team "${name}" deleted. Reassigned ${assignedCount} employee(s) to "${body.reassignTo || 'None'}".`,
        teams: updated,
      };
    }

    throw new ApiError(400, 'Invalid team action.');
  }

  // ══════════════════════════════════════════════════════════════════
  // 2. DEPARTMENT MANAGEMENT
  // ══════════════════════════════════════════════════════════════════
  if (type === 'department') {
    const currentDepts = await getDynamicDepartments();

    if (action === 'add') {
      const name = (body.name || '').trim();
      if (!name) throw new ApiError(400, 'Department name cannot be empty.');
      if (name.length > 100) throw new ApiError(400, 'Department name must be 100 characters or less.');
      if (currentDepts.some(d => d.toLowerCase() === name.toLowerCase())) {
        throw new ApiError(409, `Department "${name}" already exists.`);
      }
      const updated = [...currentDepts, name];
      await setSetting('departments', updated);
      return { success: true, message: `Department "${name}" added successfully.`, departments: updated };
    }

    if (action === 'edit') {
      const oldName = (body.oldName || '').trim();
      const newName = (body.newName || '').trim();
      if (!oldName || !newName) throw new ApiError(400, 'Old and new department names are required.');
      if (newName.length > 100) throw new ApiError(400, 'Department name must be 100 characters or less.');
      if (!currentDepts.includes(oldName)) throw new ApiError(404, `Department "${oldName}" not found.`);
      if (oldName !== newName && currentDepts.some(d => d.toLowerCase() === newName.toLowerCase())) {
        throw new ApiError(409, `Department "${newName}" already exists.`);
      }

      const updated = currentDepts.map(d => (d === oldName ? newName : d));
      await setSetting('departments', updated);

      // Automatically update assigned employees in database!
      const res = await db.employees.updateMany({
        where: { department: oldName },
        data: { department: newName },
      });

      return {
        success: true,
        message: `Department renamed to "${newName}". Updated ${res.count} assigned employee(s).`,
        departments: updated,
      };
    }

    if (action === 'delete') {
      const name = (body.name || '').trim();
      if (!name) throw new ApiError(400, 'Department name is required.');

      const assignedCount = await db.employees.count({
        where: { department: name, status: { not: 'DELETED' } },
      });

      if (assignedCount > 0 && body.reassignTo === undefined) {
        return {
          warning: true,
          count: assignedCount,
          message: `${assignedCount} employee(s) are assigned to department "${name}". Please choose a department to reassign them to.`,
        };
      }

      if (assignedCount > 0 && body.reassignTo) {
        const target = body.reassignTo === 'None' || body.reassignTo === '' ? null : body.reassignTo.trim();
        await db.employees.updateMany({
          where: { department: name },
          data: { department: target },
        });
      }

      const updated = currentDepts.filter(d => d !== name);
      await setSetting('departments', updated);

      return {
        success: true,
        message: `Department "${name}" deleted. Reassigned ${assignedCount} employee(s).`,
        departments: updated,
      };
    }

    throw new ApiError(400, 'Invalid department action.');
  }

  // ══════════════════════════════════════════════════════════════════
  // 3. ROLE MANAGEMENT
  // ══════════════════════════════════════════════════════════════════
  if (type === 'role') {
    const currentRoles = await getDynamicRoles();

    if (action === 'add') {
      const value = (body.value || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
      const label = (body.label || '').trim();
      const tier = (body.tier || 'EMPLOYEE').toUpperCase();

      if (!value) throw new ApiError(400, 'Role code is required.');
      if (value.length > 20) throw new ApiError(400, 'Role code must be 20 characters or less.');
      if (!label) throw new ApiError(400, 'Role label is required.');
      if (!['EMPLOYEE', 'TL', 'HR', 'MANAGER', 'ADMIN'].includes(tier)) {
        throw new ApiError(400, 'Invalid role tier. Must be EMPLOYEE, TL, HR, MANAGER, or ADMIN.');
      }
      if (currentRoles.some(r => r.value === value)) {
        throw new ApiError(409, `Role "${value}" already exists.`);
      }

      const newRole = { value, label, tier, protected: false };
      const updated = [...currentRoles, newRole];
      await setSetting('roles', updated);
      return { success: true, message: `Role "${label}" added.`, roles: updated };
    }

    if (action === 'edit') {
      const value = (body.value || '').trim().toUpperCase();
      const label = (body.label || '').trim();
      if (!value || !label) throw new ApiError(400, 'Role value and label are required.');

      const existing = currentRoles.find(r => r.value === value);
      if (!existing) throw new ApiError(404, `Role "${value}" not found.`);

      const updated = currentRoles.map(r => (r.value === value ? { ...r, label } : r));
      await setSetting('roles', updated);
      return { success: true, message: `Role "${value}" label updated to "${label}".`, roles: updated };
    }

    if (action === 'delete') {
      const value = (body.value || '').trim().toUpperCase();
      if (!value) throw new ApiError(400, 'Role code is required.');

      if (PROTECTED_ROLE_VALUES.includes(value)) {
        throw new ApiError(400, `System role "${value}" is protected by policy and cannot be deleted.`);
      }

      const assignedCount = await db.employees.count({
        where: { emp_role: value, status: { not: 'DELETED' } },
      });

      if (assignedCount > 0 && !body.reassignTo) {
        return {
          warning: true,
          count: assignedCount,
          message: `${assignedCount} employee(s) have role "${value}". Please choose a replacement role.`,
        };
      }

      if (assignedCount > 0 && body.reassignTo) {
        await db.employees.updateMany({
          where: { emp_role: value },
          data: { emp_role: body.reassignTo },
        });
      }

      const updated = currentRoles.filter(r => r.value !== value);
      await setSetting('roles', updated);
      return { success: true, message: `Role "${value}" deleted successfully.`, roles: updated };
    }

    throw new ApiError(400, 'Invalid role action.');
  }

  // ══════════════════════════════════════════════════════════════════
  // 4. ATTENDANCE IP MANAGEMENT
  // ══════════════════════════════════════════════════════════════════
  if (type === 'attendance_ip') {
    const currentIps = await getDynamicAttendanceIps();

    if (action === 'add') {
      const ip = (body.ip || '').trim();
      const label = (body.label || 'Office Wi-Fi').trim();

      if (!ip) throw new ApiError(400, 'IP address cannot be empty.');
      if (!IP_V4_REGEX.test(ip)) throw new ApiError(400, `"${ip}" is not a valid IPv4 address.`);

      if (currentIps.some(item => (typeof item === 'string' ? item : item.ip) === ip)) {
        throw new ApiError(409, `IP address "${ip}" is already in the allowed list.`);
      }

      const updated = [...currentIps, { ip, label }];
      await setSetting('attendance_ips', updated);
      return { success: true, message: `Allowed IP "${ip}" added.`, attendanceIps: updated };
    }

    if (action === 'edit') {
      const oldIp = (body.oldIp || '').trim();
      const newIp = (body.newIp || body.ip || '').trim();
      const label = (body.label || 'Office Wi-Fi').trim();

      if (!oldIp || !newIp) throw new ApiError(400, 'IP address is required.');
      if (!IP_V4_REGEX.test(newIp)) throw new ApiError(400, `"${newIp}" is not a valid IPv4 address.`);

      const updated = currentIps.map(item => {
        const itemIp = typeof item === 'string' ? item : item.ip;
        if (itemIp === oldIp) return { ip: newIp, label };
        return item;
      });

      await setSetting('attendance_ips', updated);
      return { success: true, message: `IP updated to "${newIp}".`, attendanceIps: updated };
    }

    if (action === 'delete') {
      const ip = (body.ip || '').trim();
      if (!ip) throw new ApiError(400, 'IP address is required.');

      if (currentIps.length <= 1 && !body.confirmed) {
        return {
          warning: true,
          count: 1,
          message: 'Warning: This is the only allowed attendance IP. Deleting it will block all attendance marking in production until a new IP is added. Are you sure?',
        };
      }

      const updated = currentIps.filter(item => (typeof item === 'string' ? item : item.ip) !== ip);
      await setSetting('attendance_ips', updated);
      return { success: true, message: `Allowed IP "${ip}" deleted.`, attendanceIps: updated };
    }

    throw new ApiError(400, 'Invalid attendance IP action.');
  }

  throw new ApiError(400, 'Invalid configuration type.');
}, MANAGER_ROLES);

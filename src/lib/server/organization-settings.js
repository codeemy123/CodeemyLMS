import { getPrisma } from '../prisma.js';
import {
  EMPLOYEE_TEAMS as DEFAULT_TEAMS,
  LEAVE_DEPARTMENTS as DEFAULT_DEPARTMENTS,
  LEAVE_ROLES as DEFAULT_ROLES,
} from '../leave-roles.js';

const DEFAULT_ATTENDANCE_IPS = [
  { ip: '103.114.211.213', label: 'Company Main Wi-Fi (codeemy_5G / 2.4G)' },
];

export const PROTECTED_ROLE_VALUES = [
  'ADMIN',
  'MANAGER',
  'HR',
  'HR_TL',
  'SR_HR',
  'TL_SALES',
  'TL_MARKETING',
  'SR_TL_SALES',
  'SR_TL_MARKETING',
  'SALES_HEAD',
  'MARKETING_HEAD',
  'BRANCH_MANAGER',
  'GENERAL_MANAGER',
  'TRAINING_INTERN',
  'EMPLOYEE',
  'TEAM_LEADER',
];

export async function getSetting(key, defaultValue = null) {
  try {
    const db = getPrisma();
    if (!db?.leave_organization_settings) return defaultValue;
    const row = await db.leave_organization_settings.findUnique({
      where: { key },
    });
    if (row?.value !== undefined && row.value !== null) {
      return row.value;
    }
  } catch {
    // Fall back gracefully if table does not exist or during DB transition
  }
  return defaultValue;
}

export async function setSetting(key, value) {
  const db = getPrisma();
  return await db.leave_organization_settings.upsert({
    where: { key },
    create: { key, value },
    update: { value, updated_at: new Date() },
  });
}

export async function getDynamicTeams() {
  const teams = await getSetting('teams', DEFAULT_TEAMS);
  if (!Array.isArray(teams) || teams.length === 0) return DEFAULT_TEAMS;
  if (!teams.includes('None')) return ['None', ...teams];
  return teams;
}

export async function getDynamicDepartments() {
  const depts = await getSetting('departments', DEFAULT_DEPARTMENTS);
  if (!Array.isArray(depts) || depts.length === 0) return DEFAULT_DEPARTMENTS;
  return depts;
}

export async function getDynamicAttendanceIps() {
  const ips = await getSetting('attendance_ips', DEFAULT_ATTENDANCE_IPS);
  if (!Array.isArray(ips) || ips.length === 0) return DEFAULT_ATTENDANCE_IPS;
  return ips;
}

export async function getDynamicRoles() {
  const roles = await getSetting('roles', null);
  if (!Array.isArray(roles) || roles.length === 0) {
    return DEFAULT_ROLES.map(r => ({
      ...r,
      protected: PROTECTED_ROLE_VALUES.includes(r.value),
    }));
  }
  return roles;
}

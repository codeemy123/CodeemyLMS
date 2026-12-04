import { TL_ROLES } from '../leave-roles.js';
import { ApiError } from './api.js';

/**
 * Returns today's date formatted as 'YYYY-MM-DD' in Indian Standard Time (Asia/Kolkata).
 */
export function getTodayISTString() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

/**
 * Returns a Date object representing midnight UTC of today's IST date.
 */
export function getTodayISTDate() {
  const istStr = getTodayISTString();
  return new Date(`${istStr}T00:00:00.000Z`);
}

/**
 * Determines whether an actor belongs to Sales or Marketing,
 * and whether they are a TL or Employee.
 * Returns null if not in Sales or Marketing.
 */
export function getLogoutReportType(actor) {
  if (!actor) return null;
  const dept = (actor.department || '').trim().toLowerCase();
  const team = (actor.team_name || actor.phone || '').trim().toLowerCase();
  const role = (actor.emp_role || '').trim().toUpperCase();

  const isTL = TL_ROLES.includes(role);

  const isSales =
    dept.includes('sales') ||
    team.includes('sales') ||
    ['TL_SALES', 'SR_TL_SALES', 'BDA_INTERN', 'BDE_FULLTIME', 'SR_BDE'].includes(role);

  const isMarketing =
    dept.includes('market') ||
    team.includes('market') ||
    ['TL_MARKETING', 'SR_TL_MARKETING', 'LGA_INTERN', 'LGE_FULLTIME', 'SR_LGE'].includes(role);

  if (isSales) {
    return isTL ? 'SALES_TL' : 'SALES_EMP';
  }
  if (isMarketing) {
    return isTL ? 'MKT_TL' : 'MKT_EMP';
  }

  return null;
}

/**
 * Checks if a report was submitted within the last 24 hours.
 */
export function isWithin24Hours(createdAt) {
  if (!createdAt) return false;
  const created = new Date(createdAt).getTime();
  const now = Date.now();
  const diffHours = (now - created) / (1000 * 60 * 60);
  return diffHours <= 24;
}

export function parseRequiredNumber(val, fieldName) {
  if (val === undefined || val === null || val === '') {
    throw new ApiError(400, `${fieldName} is required (0 is accepted).`);
  }
  const n = Number(val);
  if (isNaN(n) || n < 0) {
    throw new ApiError(400, `${fieldName} must be a valid non-negative number.`);
  }
  return n;
}

export function parseRequiredString(val, fieldName) {
  if (typeof val !== 'string' || !val.trim()) {
    throw new ApiError(400, `${fieldName} is required and cannot be empty.`);
  }
  return val.trim();
}

/**
 * Normalizes and validates the report payload.
 * Empty reports are rejected. Valid zero values are accepted.
 */
export function validateReportPayload(reportType, body) {
  if (!body || typeof body !== 'object') {
    throw new ApiError(400, 'Report submission body is required.');
  }

  const metrics = typeof body.metrics === 'object' && body.metrics !== null ? body.metrics : {};

  if (reportType === 'SALES_EMP') {
    const totalBookings = parseRequiredNumber(metrics.totalBookings, 'Total Bookings');
    const bookedRevenue = parseRequiredNumber(metrics.bookedRevenue, 'Booked Revenue');
    const creditedRevenue = parseRequiredNumber(metrics.creditedRevenue, 'Credited Revenue');
    const pendingCount = parseRequiredNumber(metrics.pendingCount, 'Pending Count');
    const pendingRevenue = parseRequiredNumber(metrics.pendingRevenue, 'Pending Revenue');

    const totalRevenue = (metrics.totalRevenue !== undefined && metrics.totalRevenue !== null && metrics.totalRevenue !== '')
      ? parseRequiredNumber(metrics.totalRevenue, 'Total Revenue')
      : bookedRevenue + creditedRevenue;

    const employeeConfirmation = Boolean(metrics.employeeConfirmation);
    if (!employeeConfirmation) {
      throw new ApiError(400, 'Employee confirmation is required. Please check the confirmation box.');
    }

    return {
      totalBookings,
      bookedRevenue,
      creditedRevenue,
      pendingCount,
      pendingRevenue,
      totalRevenue,
      employeeConfirmation: true,
      tlVerification: metrics.tlVerification ? String(metrics.tlVerification).trim() : '',
    };
  }

  if (reportType === 'SALES_TL') {
    const teamName = parseRequiredString(metrics.teamName, 'Team Name');
    const roleDesignation = parseRequiredString(metrics.roleDesignation, 'Role / Designation');
    const todayTeamCount = parseRequiredNumber(metrics.todayTeamCount, "Today's Team Count (Present)");
    const totalBookedCount = parseRequiredNumber(metrics.totalBookedCount, 'Total Booked Count');
    const totalBookedRevenue = parseRequiredNumber(metrics.totalBookedRevenue, 'Total Booked Revenue');
    const totalCreditedRevenue = parseRequiredNumber(metrics.totalCreditedRevenue, 'Total Credited Revenue');
    const totalPendingCount = parseRequiredNumber(metrics.totalPendingCount, 'Total Pending Count');
    const totalPendingRevenue = parseRequiredNumber(metrics.totalPendingRevenue, 'Total Pending Revenue');

    const totalRevenue = (metrics.totalRevenue !== undefined && metrics.totalRevenue !== null && metrics.totalRevenue !== '')
      ? parseRequiredNumber(metrics.totalRevenue, 'Total Revenue')
      : totalBookedRevenue + totalCreditedRevenue;

    return {
      teamName,
      roleDesignation,
      todayTeamCount,
      totalBookedCount,
      totalBookedRevenue,
      totalCreditedRevenue,
      totalPendingCount,
      totalPendingRevenue,
      totalRevenue,
    };
  }

  if (reportType === 'MKT_EMP') {
    const employeeId = parseRequiredString(metrics.employeeId, 'Employee ID');
    const todayTarget = parseRequiredString(metrics.todayTarget, "Today's Target");
    const totalLeadCount = parseRequiredNumber(metrics.totalLeadCount, 'Total Lead Count');
    const whatsappEmail = parseRequiredString(metrics.whatsappEmail, 'WhatsApp / Email Leads');
    const todayLag = parseRequiredString(metrics.todayLag, "Today's Lag / Shortfall");

    const collegeVisits = Array.isArray(metrics.collegeVisits)
      ? metrics.collegeVisits
          .map((cv, idx) => ({
            sno: idx + 1,
            collegeName: String(cv.collegeName || '').trim(),
            contactDetails: String(cv.contactDetails || '').trim(),
          }))
          .filter((cv) => cv.collegeName !== '')
      : [];

    const rawCollegeCount =
      metrics.totalCollegeCount === '' || metrics.totalCollegeCount === undefined || metrics.totalCollegeCount === null
        ? collegeVisits.length
        : metrics.totalCollegeCount;
    const totalCollegeCount = parseRequiredNumber(rawCollegeCount, 'Total College Count');
    const collegeNamesText = String(metrics.collegeNames || '').trim();

    if (totalCollegeCount > 0 && collegeVisits.length === 0 && !collegeNamesText) {
      throw new ApiError(400, 'Please enter at least one college name in College Names or the College Visit details table.');
    }

    const employeeSignature = parseRequiredString(metrics.employeeSignature, 'Employee Signature / Confirmation');

    return {
      employeeId,
      todayTarget,
      totalCollegeCount,
      collegeNames: collegeNamesText || collegeVisits.map((c) => c.collegeName).join(', '),
      whatsappEmail,
      totalLeadCount,
      todayLag,
      collegeVisits,
      employeeSignature,
      tlVerification: metrics.tlVerification ? String(metrics.tlVerification).trim() : '',
    };
  }

  if (reportType === 'MKT_TL') {
    const roleDesignation = parseRequiredString(metrics.roleDesignation, 'Role / Designation');
    const totalTeamCount = parseRequiredNumber(metrics.totalTeamCount, 'Total Team Count');
    const todayOutLeads = parseRequiredNumber(metrics.todayOutLeads, "Today's Out Leads");
    const totalCollegeCount = parseRequiredNumber(metrics.totalCollegeCount, 'Total College Count');
    const totalWhatsappLeads = parseRequiredNumber(metrics.totalWhatsappLeads, 'Total WhatsApp Leads');
    const totalEmailLeads = parseRequiredNumber(metrics.totalEmailLeads, 'Total Email Leads');
    const overallTodayGeneratedLeads = parseRequiredNumber(metrics.overallTodayGeneratedLeads, 'Overall Today Generated Leads');

    return {
      roleDesignation,
      totalTeamCount,
      todayOutLeads,
      totalCollegeCount,
      totalWhatsappLeads,
      totalEmailLeads,
      overallTodayGeneratedLeads,
    };
  }

  return metrics;
}

'use client';
import { useState } from 'react';
import { Plus, Trash2, AlertCircle, CheckCircle, ShieldAlert } from 'lucide-react';

const REPORT_TITLES = {
  SALES_EMP: 'Sales Employee – Daily Logout Report',
  SALES_TL: 'Daily Sales TL – Logout Report',
  MKT_EMP: 'Daily Marketing Employee – Logout Report',
  MKT_TL: 'Daily Marketing TL – Logout Report',
};

export default function LogoutReportModal({
  actor,
  reportType,
  existingReport = null,
  isEnforcedLogout = false,
  isReadOnly = false,
  onClose,
  onSuccess,
}) {
  const initialMetrics = existingReport?.metrics || {};

  // Form states based on reportType
  // 1. Sales Employee
  const [salesEmp, setSalesEmp] = useState({
    totalBookings: initialMetrics.totalBookings ?? '',
    bookedRevenue: initialMetrics.bookedRevenue ?? '',
    creditedRevenue: initialMetrics.creditedRevenue ?? '',
    pendingCount: initialMetrics.pendingCount ?? '',
    pendingRevenue: initialMetrics.pendingRevenue ?? '',
    totalRevenue: initialMetrics.totalRevenue ?? '',
    employeeConfirmation: initialMetrics.employeeConfirmation ?? true,
    tlVerification: initialMetrics.tlVerification ?? '',
  });

  // 2. Sales TL
  const [salesTL, setSalesTL] = useState({
    teamName: initialMetrics.teamName ?? (actor?.team_name || actor?.phone || ''),
    roleDesignation: initialMetrics.roleDesignation ?? (actor?.emp_role || 'Team Leader'),
    todayTeamCount: initialMetrics.todayTeamCount ?? '',
    totalBookedCount: initialMetrics.totalBookedCount ?? '',
    totalBookedRevenue: initialMetrics.totalBookedRevenue ?? '',
    totalCreditedRevenue: initialMetrics.totalCreditedRevenue ?? '',
    totalPendingCount: initialMetrics.totalPendingCount ?? '',
    totalPendingRevenue: initialMetrics.totalPendingRevenue ?? '',
    totalRevenue: initialMetrics.totalRevenue ?? '',
  });

  // 3. Marketing Employee
  const [mktEmp, setMktEmp] = useState({
    employeeId: initialMetrics.employeeId ?? (actor?.id ? String(actor.id).slice(0, 8).toUpperCase() : ''),
    todayTarget: initialMetrics.todayTarget ?? '',
    totalCollegeCount: initialMetrics.totalCollegeCount ?? (initialMetrics.collegeVisits?.length || ''),
    collegeNames: initialMetrics.collegeNames ?? '',
    whatsappEmail: initialMetrics.whatsappEmail ?? '',
    totalLeadCount: initialMetrics.totalLeadCount ?? '',
    todayLag: initialMetrics.todayLag ?? '',
    collegeVisits: Array.isArray(initialMetrics.collegeVisits) && initialMetrics.collegeVisits.length > 0
      ? initialMetrics.collegeVisits
      : [{ collegeName: '', contactDetails: '' }],
    employeeSignature: initialMetrics.employeeSignature ?? (actor?.full_name || ''),
    tlVerification: initialMetrics.tlVerification ?? '',
  });

  // 4. Marketing TL
  const [mktTL, setMktTL] = useState({
    roleDesignation: initialMetrics.roleDesignation ?? (actor?.emp_role || 'Marketing Team Leader'),
    totalTeamCount: initialMetrics.totalTeamCount ?? '',
    todayOutLeads: initialMetrics.todayOutLeads ?? '',
    totalCollegeCount: initialMetrics.totalCollegeCount ?? '',
    totalWhatsappLeads: initialMetrics.totalWhatsappLeads ?? '',
    totalEmailLeads: initialMetrics.totalEmailLeads ?? '',
    overallTodayGeneratedLeads: initialMetrics.overallTodayGeneratedLeads ?? '',
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Helpers for Marketing Employee College Visits
  function handleAddCollege() {
    setMktEmp((prev) => ({
      ...prev,
      collegeVisits: [...prev.collegeVisits, { collegeName: '', contactDetails: '' }],
    }));
  }

  function handleCollegeChange(index, field, value) {
    setMktEmp((prev) => {
      const updated = [...prev.collegeVisits];
      updated[index] = { ...updated[index], [field]: value };
      return {
        ...prev,
        collegeVisits: updated,
        totalCollegeCount: updated.filter((c) => c.collegeName.trim() !== '').length,
      };
    });
  }

  function handleRemoveCollege(index) {
    setMktEmp((prev) => {
      const updated = prev.collegeVisits.filter((_, i) => i !== index);
      return {
        ...prev,
        collegeVisits: updated.length > 0 ? updated : [{ collegeName: '', contactDetails: '' }],
        totalCollegeCount: updated.filter((c) => c.collegeName.trim() !== '').length,
      };
    });
  }

  // Auto total revenue calculation for Sales Emp
  function handleSalesEmpRevenueChange(field, val) {
    const next = { ...salesEmp, [field]: val };
    const b = Number(field === 'bookedRevenue' ? val : next.bookedRevenue) || 0;
    const c = Number(field === 'creditedRevenue' ? val : next.creditedRevenue) || 0;
    next.totalRevenue = b + c;
    setSalesEmp(next);
  }

  // Auto total revenue calculation for Sales TL
  function handleSalesTLRevenueChange(field, val) {
    const next = { ...salesTL, [field]: val };
    const b = Number(field === 'totalBookedRevenue' ? val : next.totalBookedRevenue) || 0;
    const c = Number(field === 'totalCreditedRevenue' ? val : next.totalCreditedRevenue) || 0;
    next.totalRevenue = b + c;
    setSalesTL(next);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      // Client-side mandatory validation (empty rejected, 0 allowed)
      if (reportType === 'SALES_EMP') {
        if (
          salesEmp.totalBookings === '' ||
          salesEmp.bookedRevenue === '' ||
          salesEmp.creditedRevenue === '' ||
          salesEmp.pendingCount === '' ||
          salesEmp.pendingRevenue === ''
        ) {
          throw new Error('Please fill in all sales performance fields. (0 is allowed).');
        }
        if (!salesEmp.employeeConfirmation) {
          throw new Error('Please check the confirmation box to certify today’s sales figures.');
        }
      } else if (reportType === 'SALES_TL') {
        if (!salesTL.teamName.trim() || !salesTL.roleDesignation.trim()) {
          throw new Error('Team Name and Role / Designation are required.');
        }
        if (
          salesTL.todayTeamCount === '' ||
          salesTL.totalBookedCount === '' ||
          salesTL.totalBookedRevenue === '' ||
          salesTL.totalCreditedRevenue === '' ||
          salesTL.totalPendingCount === '' ||
          salesTL.totalPendingRevenue === ''
        ) {
          throw new Error('Please fill in all team performance fields. (0 is allowed).');
        }
      } else if (reportType === 'MKT_EMP') {
        if (
          !mktEmp.employeeId.trim() ||
          !mktEmp.todayTarget.trim() ||
          !mktEmp.whatsappEmail.trim() ||
          !mktEmp.todayLag.trim() ||
          !mktEmp.employeeSignature.trim()
        ) {
          throw new Error('Please fill in all required marketing employee fields.');
        }
        if (mktEmp.totalLeadCount === '') {
          throw new Error('Total Lead Count is required (0 is allowed).');
        }
        const collegeCount = Number(mktEmp.totalCollegeCount) || 0;
        const validVisits = mktEmp.collegeVisits.filter((c) => c.collegeName.trim() !== '');
        if (collegeCount > 0 && validVisits.length === 0) {
          throw new Error('Please enter at least one College Name in the College Visit table.');
        }
      } else if (reportType === 'MKT_TL') {
        if (!mktTL.roleDesignation.trim()) {
          throw new Error('Role / Designation is required.');
        }
        if (
          mktTL.totalTeamCount === '' ||
          mktTL.todayOutLeads === '' ||
          mktTL.totalCollegeCount === '' ||
          mktTL.totalWhatsappLeads === '' ||
          mktTL.totalEmailLeads === '' ||
          mktTL.overallTodayGeneratedLeads === ''
        ) {
          throw new Error('Please fill in all marketing team fields. (0 is allowed).');
        }
      }

      let metrics = {};
      if (reportType === 'SALES_EMP') metrics = salesEmp;
      else if (reportType === 'SALES_TL') metrics = salesTL;
      else if (reportType === 'MKT_EMP') metrics = mktEmp;
      else if (reportType === 'MKT_TL') metrics = mktTL;

      const url = existingReport && existingReport.id
        ? `/api/leave/reports/${existingReport.id}`
        : '/api/leave/reports/logout';
      const method = existingReport && existingReport.id ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportType, metrics }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit logout report.');
      }

      // Execute onSuccess callback (e.g. session logout) only after DB write succeeds
      if (onSuccess) {
        await onSuccess(data.report);
      }
    } catch (err) {
      // Submission or logout failed: DO NOT log out. Preserve form state and show error.
      setError(err.message || 'Network error occurred. Report not saved. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const title = REPORT_TITLES[reportType] || 'Daily Logout Report';
  const todayFormatted = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div className="ess-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget && !isEnforcedLogout) onClose(); }}>
      <div className="ess-modal" style={{ maxWidth: 680, maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>
        {/* Header */}
        <div className="ess-modal-header" style={{ flexShrink: 0 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h2>{title}</h2>
              {isReadOnly && (
                <span style={{ fontSize: 11, background: '#e2e8f0', color: '#475569', padding: '2px 8px', borderRadius: 12 }}>
                  Read Only
                </span>
              )}
            </div>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
              Date: <strong>{todayFormatted}</strong> &bull; Submitter: <strong>{actor?.full_name || 'Staff'}</strong>
            </p>
          </div>
          {!isEnforcedLogout && (
            <button type="button" className="ess-modal-close" onClick={onClose}>✕</button>
          )}
        </div>

        {/* Mandatory warning banner if enforced logout */}
        {isEnforcedLogout && (
          <div style={{
            background: '#fffbeb',
            borderBottom: '1px solid #fef3c7',
            padding: '10px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 13,
            color: '#b45309',
          }}>
            <ShieldAlert size={18} style={{ flexShrink: 0 }} />
            <span>
              <strong>Mandatory Checkout Submission:</strong> Sales & Marketing staff must complete and submit today&apos;s report to log out.
            </span>
          </div>
        )}

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} style={{ overflowY: 'auto', padding: '16px 24px', flex: 1 }}>
          {error && (
            <div className="ess-error" style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          {/* ═════════ FORM A: SALES EMPLOYEE ═════════ */}
          {reportType === 'SALES_EMP' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="ess-field">
                  <span>Total Bookings</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={salesEmp.totalBookings}
                    onChange={(e) => setSalesEmp({ ...salesEmp, totalBookings: e.target.value })}
                    required
                  />
                </label>
                <label className="ess-field">
                  <span>Pending Count</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={salesEmp.pendingCount}
                    onChange={(e) => setSalesEmp({ ...salesEmp, pendingCount: e.target.value })}
                    required
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="ess-field">
                  <span>Booked Revenue (₹)</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={salesEmp.bookedRevenue}
                    onChange={(e) => handleSalesEmpRevenueChange('bookedRevenue', e.target.value)}
                    required
                  />
                </label>
                <label className="ess-field">
                  <span>Credited Revenue (₹)</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={salesEmp.creditedRevenue}
                    onChange={(e) => handleSalesEmpRevenueChange('creditedRevenue', e.target.value)}
                    required
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="ess-field">
                  <span>Pending Revenue (₹)</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={salesEmp.pendingRevenue}
                    onChange={(e) => setSalesEmp({ ...salesEmp, pendingRevenue: e.target.value })}
                    required
                  />
                </label>
                <label className="ess-field">
                  <span>Total Revenue (₹)</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={salesEmp.totalRevenue}
                    onChange={(e) => setSalesEmp({ ...salesEmp, totalRevenue: e.target.value })}
                    required
                    style={{ background: '#f8fafc', fontWeight: 700 }}
                  />
                </label>
              </div>

              <div style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
                padding: '12px 14px',
                marginTop: 6,
              }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: isReadOnly ? 'default' : 'pointer', fontSize: 13, color: '#334155' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(salesEmp.employeeConfirmation)}
                    disabled={isReadOnly}
                    onChange={(e) => setSalesEmp({ ...salesEmp, employeeConfirmation: e.target.checked })}
                    required
                  />
                  <span>
                    <strong>Employee Confirmation:</strong> I hereby certify that today&apos;s bookings and revenue reported are accurate.
                  </span>
                </label>
              </div>

              {existingReport?.tl_status && (
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                  <strong>TL Verification:</strong> {existingReport.tl_status} {existingReport.tl_note && `(${existingReport.tl_note})`}
                </div>
              )}
            </div>
          )}

          {/* ═════════ FORM B: SALES TL ═════════ */}
          {reportType === 'SALES_TL' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="ess-field">
                  <span>TL Name</span>
                  <input type="text" value={actor?.full_name || ''} disabled readOnly style={{ background: '#f8fafc' }} />
                </label>
                <label className="ess-field">
                  <span>Team Name</span>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={salesTL.teamName}
                    onChange={(e) => setSalesTL({ ...salesTL, teamName: e.target.value })}
                    required
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="ess-field">
                  <span>Role / Designation</span>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={salesTL.roleDesignation}
                    onChange={(e) => setSalesTL({ ...salesTL, roleDesignation: e.target.value })}
                    required
                  />
                </label>
                <label className="ess-field">
                  <span>Today&apos;s Team Count (Present)</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={salesTL.todayTeamCount}
                    onChange={(e) => setSalesTL({ ...salesTL, todayTeamCount: e.target.value })}
                    required
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="ess-field">
                  <span>Total Booked Count</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={salesTL.totalBookedCount}
                    onChange={(e) => setSalesTL({ ...salesTL, totalBookedCount: e.target.value })}
                    required
                  />
                </label>
                <label className="ess-field">
                  <span>Total Pending Count</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={salesTL.totalPendingCount}
                    onChange={(e) => setSalesTL({ ...salesTL, totalPendingCount: e.target.value })}
                    required
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="ess-field">
                  <span>Total Booked Revenue (₹)</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={salesTL.totalBookedRevenue}
                    onChange={(e) => handleSalesTLRevenueChange('totalBookedRevenue', e.target.value)}
                    required
                  />
                </label>
                <label className="ess-field">
                  <span>Total Credited Revenue (₹)</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={salesTL.totalCreditedRevenue}
                    onChange={(e) => handleSalesTLRevenueChange('totalCreditedRevenue', e.target.value)}
                    required
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="ess-field">
                  <span>Total Pending Revenue (₹)</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={salesTL.totalPendingRevenue}
                    onChange={(e) => setSalesTL({ ...salesTL, totalPendingRevenue: e.target.value })}
                    required
                  />
                </label>
                <label className="ess-field">
                  <span>Total Revenue (₹)</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={salesTL.totalRevenue}
                    onChange={(e) => setSalesTL({ ...salesTL, totalRevenue: e.target.value })}
                    required
                    style={{ background: '#f8fafc', fontWeight: 700 }}
                  />
                </label>
              </div>
            </div>
          )}

          {/* ═════════ FORM C: MARKETING EMPLOYEE ═════════ */}
          {reportType === 'MKT_EMP' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="ess-field">
                  <span>Employee Name</span>
                  <input type="text" value={actor?.full_name || ''} disabled readOnly style={{ background: '#f8fafc' }} />
                </label>
                <label className="ess-field">
                  <span>Employee ID</span>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={mktEmp.employeeId}
                    onChange={(e) => setMktEmp({ ...mktEmp, employeeId: e.target.value })}
                    required
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="ess-field">
                  <span>Today&apos;s Target</span>
                  <input
                    type="text"
                    placeholder="e.g. 50 leads"
                    disabled={isReadOnly}
                    value={mktEmp.todayTarget}
                    onChange={(e) => setMktEmp({ ...mktEmp, todayTarget: e.target.value })}
                    required
                  />
                </label>
                <label className="ess-field">
                  <span>Total Lead Count</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={mktEmp.totalLeadCount}
                    onChange={(e) => setMktEmp({ ...mktEmp, totalLeadCount: e.target.value })}
                    required
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="ess-field">
                  <span>WhatsApp / Email Leads</span>
                  <input
                    type="text"
                    placeholder="e.g. 25 WA / 15 Email"
                    disabled={isReadOnly}
                    value={mktEmp.whatsappEmail}
                    onChange={(e) => setMktEmp({ ...mktEmp, whatsappEmail: e.target.value })}
                    required
                  />
                </label>
                <label className="ess-field">
                  <span>Today&apos;s Lag / Shortfall</span>
                  <input
                    type="text"
                    placeholder="e.g. 10 leads lag or Nil"
                    disabled={isReadOnly}
                    value={mktEmp.todayLag}
                    onChange={(e) => setMktEmp({ ...mktEmp, todayLag: e.target.value })}
                    required
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12 }}>
                <label className="ess-field">
                  <span>Total College Count</span>
                  <input
                    type="number"
                    min="0"
                    disabled={isReadOnly}
                    value={mktEmp.totalCollegeCount}
                    onChange={(e) => setMktEmp({ ...mktEmp, totalCollegeCount: e.target.value })}
                  />
                </label>
                <label className="ess-field">
                  <span>College Names</span>
                  <input
                    type="text"
                    placeholder="e.g. Loyola, SRM, Anna Univ"
                    disabled={isReadOnly}
                    value={mktEmp.collegeNames}
                    onChange={(e) => setMktEmp({ ...mktEmp, collegeNames: e.target.value })}
                  />
                </label>
              </div>

              {/* Dynamic College Visit / Contact Details Table */}
              <div style={{ marginTop: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>
                    College Visit / Contact Details
                  </span>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={handleAddCollege}
                      className="ess-btn secondary sm"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}
                    >
                      <Plus size={13} /> Add College
                    </button>
                  )}
                </div>

                <div className="ess-table-wrap" style={{ border: '1px solid #e2e8f0', borderRadius: 8 }}>
                  <table className="ess-table" style={{ fontSize: 13 }}>
                    <thead>
                      <tr>
                        <th style={{ width: 50 }}>S.No</th>
                        <th>College Name</th>
                        <th>Contact Details</th>
                        {!isReadOnly && <th style={{ width: 44 }}></th>}
                      </tr>
                    </thead>
                    <tbody>
                      {mktEmp.collegeVisits.map((cv, idx) => (
                        <tr key={idx}>
                          <td style={{ textAlign: 'center', fontWeight: 600 }}>{idx + 1}</td>
                          <td>
                            <input
                              type="text"
                              placeholder="College Name"
                              disabled={isReadOnly}
                              value={cv.collegeName}
                              onChange={(e) => handleCollegeChange(idx, 'collegeName', e.target.value)}
                              style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              placeholder="Phone / Email / Person"
                              disabled={isReadOnly}
                              value={cv.contactDetails}
                              onChange={(e) => handleCollegeChange(idx, 'contactDetails', e.target.value)}
                              style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                            />
                          </td>
                          {!isReadOnly && (
                            <td style={{ textAlign: 'center' }}>
                              <button
                                type="button"
                                onClick={() => handleRemoveCollege(idx)}
                                style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', padding: 4 }}
                                title="Remove row"
                              >
                                <Trash2 size={15} />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12, marginTop: 6 }}>
                <label className="ess-field">
                  <span>Employee Signature / Confirmation</span>
                  <input
                    type="text"
                    placeholder="Enter full name to sign"
                    disabled={isReadOnly}
                    value={mktEmp.employeeSignature}
                    onChange={(e) => setMktEmp({ ...mktEmp, employeeSignature: e.target.value })}
                    required
                  />
                </label>
              </div>
            </div>
          )}

          {/* ═════════ FORM D: MARKETING TL ═════════ */}
          {reportType === 'MKT_TL' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="ess-field">
                  <span>TL Name</span>
                  <input type="text" value={actor?.full_name || ''} disabled readOnly style={{ background: '#f8fafc' }} />
                </label>
                <label className="ess-field">
                  <span>Role / Designation</span>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={mktTL.roleDesignation}
                    onChange={(e) => setMktTL({ ...mktTL, roleDesignation: e.target.value })}
                    required
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="ess-field">
                  <span>Total Team Count</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={mktTL.totalTeamCount}
                    onChange={(e) => setMktTL({ ...mktTL, totalTeamCount: e.target.value })}
                    required
                  />
                </label>
                <label className="ess-field">
                  <span>Today&apos;s Out Leads</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={mktTL.todayOutLeads}
                    onChange={(e) => setMktTL({ ...mktTL, todayOutLeads: e.target.value })}
                    required
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="ess-field">
                  <span>Total College Count</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={mktTL.totalCollegeCount}
                    onChange={(e) => setMktTL({ ...mktTL, totalCollegeCount: e.target.value })}
                    required
                  />
                </label>
                <label className="ess-field">
                  <span>Overall Today Generated Leads</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={mktTL.overallTodayGeneratedLeads}
                    onChange={(e) => setMktTL({ ...mktTL, overallTodayGeneratedLeads: e.target.value })}
                    required
                    style={{ background: '#f8fafc', fontWeight: 700 }}
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="ess-field">
                  <span>Total WhatsApp Leads</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={mktTL.totalWhatsappLeads}
                    onChange={(e) => setMktTL({ ...mktTL, totalWhatsappLeads: e.target.value })}
                    required
                  />
                </label>
                <label className="ess-field">
                  <span>Total Email Leads</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    disabled={isReadOnly}
                    value={mktTL.totalEmailLeads}
                    onChange={(e) => setMktTL({ ...mktTL, totalEmailLeads: e.target.value })}
                    required
                  />
                </label>
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="ess-form-actions" style={{ marginTop: 20, paddingTop: 14, borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            {isEnforcedLogout ? (
              <button
                type="button"
                className="ess-btn secondary"
                onClick={onClose}
                disabled={submitting}
              >
                Cancel &amp; Stay Logged In
              </button>
            ) : (
              <button
                type="button"
                className="ess-btn secondary"
                onClick={onClose}
                disabled={submitting}
              >
                {isReadOnly ? 'Close' : 'Cancel'}
              </button>
            )}

            {!isReadOnly && (
              <button
                type="submit"
                className="ess-btn primary"
                disabled={submitting}
                style={{ minWidth: 140 }}
              >
                {submitting ? 'Saving Report…' : (isEnforcedLogout ? 'Submit & Sign Out' : 'Submit Report')}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

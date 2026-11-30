'use client';
import { useState, useEffect, useCallback } from 'react';
import { FileText, Calendar, CheckCircle2, Clock, Edit3, Eye, Filter, RefreshCw, AlertCircle } from 'lucide-react';
import LogoutReportModal from './logout-report-modal';

function fmtDate(d) {
  if (!d) return '—';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function fmtDateTime(d) {
  if (!d) return '—';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

const TYPE_BADGES = {
  SALES_EMP: { label: 'Sales Employee', bg: '#dbeafe', color: '#1d4ed8' },
  SALES_TL:  { label: 'Sales TL', bg: '#fef3c7', color: '#b45309' },
  MKT_EMP:   { label: 'Marketing Emp', bg: '#e0e7ff', color: '#4338ca' },
  MKT_TL:    { label: 'Marketing TL', bg: '#fce7f3', color: '#be185d' },
};

function ReportTypeBadge({ type }) {
  const b = TYPE_BADGES[type] || { label: type, bg: '#f1f5f9', color: '#475569' };
  return (
    <span style={{
      background: b.bg,
      color: b.color,
      padding: '3px 9px',
      borderRadius: 14,
      fontSize: 11,
      fontWeight: 700,
      display: 'inline-block',
      whiteSpace: 'nowrap',
    }}>
      {b.label}
    </span>
  );
}

function renderMetricsSummary(report) {
  const m = report.metrics || {};
  if (report.report_type === 'SALES_EMP') {
    return (
      <div style={{ fontSize: 12 }}>
        <div>Bookings: <strong>{m.totalBookings || 0}</strong> &bull; Total Rev: <strong>₹{(Number(m.totalRevenue) || 0).toLocaleString('en-IN')}</strong></div>
        <div style={{ color: '#64748b', fontSize: 11 }}>Booked: ₹{m.bookedRevenue || 0} | Credited: ₹{m.creditedRevenue || 0}</div>
      </div>
    );
  }
  if (report.report_type === 'SALES_TL') {
    return (
      <div style={{ fontSize: 12 }}>
        <div>Team Present: <strong>{m.todayTeamCount || 0}</strong> &bull; Total Rev: <strong>₹{(Number(m.totalRevenue) || 0).toLocaleString('en-IN')}</strong></div>
        <div style={{ color: '#64748b', fontSize: 11 }}>Booked: {m.totalBookedCount || 0} (₹{m.totalBookedRevenue || 0})</div>
      </div>
    );
  }
  if (report.report_type === 'MKT_EMP') {
    return (
      <div style={{ fontSize: 12 }}>
        <div>Total Leads: <strong>{m.totalLeadCount || 0}</strong> &bull; Target: <strong>{m.todayTarget || '—'}</strong></div>
        <div style={{ color: '#64748b', fontSize: 11 }}>Colleges: {m.totalCollegeCount || 0} | Shortfall: {m.todayLag || 'Nil'}</div>
      </div>
    );
  }
  if (report.report_type === 'MKT_TL') {
    return (
      <div style={{ fontSize: 12 }}>
        <div>Gen Leads: <strong>{m.overallTodayGeneratedLeads || 0}</strong> &bull; Team: <strong>{m.totalTeamCount || 0}</strong></div>
        <div style={{ color: '#64748b', fontSize: 11 }}>WA: {m.totalWhatsappLeads || 0} | Email: {m.totalEmailLeads || 0}</div>
      </div>
    );
  }
  return <span style={{ fontSize: 12, color: '#64748b' }}>Custom report</span>;
}

/* ════════════════════════════════════════════════════════════════
   EMPLOYEE / TL SELF-SERVICE VIEW
════════════════════════════════════════════════════════════════ */
export function SelfLogoutReportsView({ actor }) {
  const [reports, setReports] = useState([]);
  const [todayStatus, setTodayStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeModal, setActiveModal] = useState(null); // { reportType, existingReport, isReadOnly }

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [todayRes, myRes] = await Promise.all([
        fetch('/api/leave/reports/today', { cache: 'no-store' }),
        fetch('/api/leave/reports/my', { cache: 'no-store' }),
      ]);
      const todayData = todayRes.ok ? await todayRes.json() : null;
      const myData = myRes.ok ? await myRes.json() : { reports: [] };
      setTodayStatus(todayData);
      setReports(myData.reports || []);
    } catch (e) {
      console.error('Error fetching logout reports:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  function handleOpenCreate() {
    if (!todayStatus?.reportType) return;
    setActiveModal({
      reportType: todayStatus.reportType,
      existingReport: todayStatus.report || null,
      isReadOnly: false,
    });
  }

  function handleOpenEdit(report) {
    setActiveModal({
      reportType: report.report_type,
      existingReport: report,
      isReadOnly: false,
    });
  }

  function handleOpenView(report) {
    setActiveModal({
      reportType: report.report_type,
      existingReport: report,
      isReadOnly: true,
    });
  }

  return (
    <div>
      {/* Today Banner */}
      {todayStatus?.required && (
        <div style={{
          background: todayStatus.submitted ? '#f0fdf4' : '#fffbeb',
          border: `1px solid ${todayStatus.submitted ? '#bbf7d0' : '#fef3c7'}`,
          borderRadius: 12,
          padding: '16px 20px',
          marginBottom: 20,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {todayStatus.submitted ? (
              <CheckCircle2 size={24} color="#16a34a" />
            ) : (
              <AlertCircle size={24} color="#d97706" />
            )}
            <div>
              <div style={{ fontWeight: 700, fontSize: 14, color: todayStatus.submitted ? '#166534' : '#92400e' }}>
                {todayStatus.submitted ? "Today's Logout Report Submitted" : "Today's Logout Report Pending"}
              </div>
              <div style={{ fontSize: 12, color: todayStatus.submitted ? '#15803d' : '#b45309', marginTop: 2 }}>
                {todayStatus.submitted
                  ? (todayStatus.canEdit ? "You can still update today's report within the 24-hour edit window." : "24-hour edit window has expired.")
                  : "Sales & Marketing members must submit this report before signing out."}
              </div>
            </div>
          </div>
          <div>
            {todayStatus.submitted ? (
              todayStatus.canEdit && (
                <button
                  type="button"
                  className="ess-btn secondary sm"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  onClick={handleOpenCreate}
                >
                  <Edit3 size={13} /> Edit Today&apos;s Report
                </button>
              )
            ) : (
              <button
                type="button"
                className="ess-btn primary sm"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                onClick={handleOpenCreate}
              >
                <FileText size={13} /> Submit Today&apos;s Report
              </button>
            )}
          </div>
        </div>
      )}

      {/* History Section */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <h2 className="ess-section-title" style={{ margin: 0 }}>Logout Reports History</h2>
        <button
          type="button"
          className="ess-btn secondary sm"
          onClick={load}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
        >
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {loading ? (
        <div className="ess-loading">Loading reports…</div>
      ) : reports.length === 0 ? (
        <div className="ess-empty">
          <FileText size={40} color="#94a3b8" />
          <p>No logout reports submitted yet.</p>
        </div>
      ) : (
        <div className="ess-table-wrap">
          <table className="ess-table">
            <thead>
              <tr>
                <th>Report Date</th>
                <th>Report Type</th>
                <th>Performance Summary</th>
                <th>Submitted Date &amp; Time</th>
                <th>24h Edit Window</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((r) => (
                <tr key={r.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <strong style={{ color: '#1e293b' }}>{fmtDate(r.report_date)}</strong>
                  </td>
                  <td>
                    <ReportTypeBadge type={r.report_type} />
                  </td>
                  <td>{renderMetricsSummary(r)}</td>
                  <td style={{ whiteSpace: 'nowrap', fontSize: 12, color: '#475569' }}>
                    {fmtDateTime(r.created_at)}
                  </td>
                  <td>
                    {r.canEdit ? (
                      <span style={{ color: '#16a34a', background: '#dcfce7', padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 600 }}>
                        Active (Editable)
                      </span>
                    ) : (
                      <span style={{ color: '#64748b', background: '#f1f5f9', padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 600 }}>
                        Locked (Expired)
                      </span>
                    )}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="ess-btn secondary sm"
                        onClick={() => handleOpenView(r)}
                        style={{ padding: '4px 8px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        <Eye size={12} /> View
                      </button>
                      {r.canEdit && (
                        <button
                          type="button"
                          className="ess-btn primary sm"
                          onClick={() => handleOpenEdit(r)}
                          style={{ padding: '4px 8px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          <Edit3 size={12} /> Edit
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal */}
      {activeModal && (
        <LogoutReportModal
          actor={actor}
          reportType={activeModal.reportType}
          existingReport={activeModal.existingReport}
          isReadOnly={activeModal.isReadOnly}
          onClose={() => setActiveModal(null)}
          onSuccess={() => {
            setActiveModal(null);
            load();
          }}
        />
      )}
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════
   ADMIN / MANAGEMENT REVIEW VIEW
════════════════════════════════════════════════════════════════ */
export function AdminLogoutReportsView() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [department, setDepartment] = useState('');
  const [reportType, setReportType] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedReport, setSelectedReport] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (department) params.set('department', department);
      if (reportType) params.set('reportType', reportType);
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);

      const res = await fetch(`/api/leave/reports/admin?${params.toString()}`, { cache: 'no-store' });
      const data = res.ok ? await res.json() : { reports: [] };
      setReports(data.reports || []);
    } catch (e) {
      console.error('Error fetching admin logout reports:', e);
    } finally {
      setLoading(false);
    }
  }, [department, reportType, fromDate, toDate]);

  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 4px', color: '#1e293b' }}>
            Daily Logout Reports (Sales &amp; Marketing)
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>
            Review end-of-day checkout submissions, performance metrics, and college visits.
          </p>
        </div>
        <button
          type="button"
          className="ess-btn secondary sm"
          onClick={load}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
        >
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {/* Filter Controls */}
      <div style={{
        background: '#fff',
        border: '1px solid #e2e8f0',
        borderRadius: 10,
        padding: '12px 16px',
        marginBottom: 16,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 12,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#475569', fontWeight: 600 }}>
          <Filter size={15} /> Filters:
        </div>

        <select
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
          style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
        >
          <option value="">All Departments</option>
          <option value="Sales">Sales</option>
          <option value="Marketing">Marketing</option>
        </select>

        <select
          value={reportType}
          onChange={(e) => setReportType(e.target.value)}
          style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
        >
          <option value="">All Report Types</option>
          <option value="SALES_EMP">Sales Employee</option>
          <option value="SALES_TL">Sales TL</option>
          <option value="MKT_EMP">Marketing Employee</option>
          <option value="MKT_TL">Marketing TL</option>
        </select>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#64748b' }}>
          <span>From:</span>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12 }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#64748b' }}>
          <span>To:</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12 }}
          />
        </div>

        {(department || reportType || fromDate || toDate) && (
          <button
            type="button"
            className="ess-btn secondary sm"
            onClick={() => {
              setDepartment('');
              setReportType('');
              setFromDate('');
              setToDate('');
            }}
            style={{ fontSize: 12 }}
          >
            Clear Filters
          </button>
        )}
      </div>

      {loading ? (
        <div className="ess-loading">Loading reports…</div>
      ) : reports.length === 0 ? (
        <div className="ess-empty">
          <FileText size={40} color="#94a3b8" />
          <p>No logout reports found matching your criteria.</p>
        </div>
      ) : (
        <div className="ess-table-wrap">
          <table className="ess-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Employee / Submitter</th>
                <th>Report Type</th>
                <th>Performance Highlights</th>
                <th>Submitted At</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((r) => (
                <tr key={r.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <strong style={{ color: '#1e293b' }}>{fmtDate(r.report_date)}</strong>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, color: '#1e293b' }}>{r.employee?.full_name || 'Staff'}</div>
                    <div style={{ fontSize: 11, color: '#64748b' }}>
                      {r.employee?.department || '—'} &bull; {r.employee?.phone || 'General'}
                    </div>
                  </td>
                  <td>
                    <ReportTypeBadge type={r.report_type} />
                  </td>
                  <td>{renderMetricsSummary(r)}</td>
                  <td style={{ whiteSpace: 'nowrap', fontSize: 12, color: '#475569' }}>
                    {fmtDateTime(r.created_at)}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="ess-btn secondary sm"
                      onClick={() => setSelectedReport(r)}
                      style={{ padding: '4px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    >
                      <Eye size={12} /> View Full Report
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* View Modal */}
      {selectedReport && (
        <LogoutReportModal
          actor={selectedReport.employee}
          reportType={selectedReport.report_type}
          existingReport={selectedReport}
          isReadOnly={true}
          onClose={() => setSelectedReport(null)}
          onSuccess={() => setSelectedReport(null)}
        />
      )}
    </div>
  );
}

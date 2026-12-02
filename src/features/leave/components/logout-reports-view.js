'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { FileText, Calendar, CheckCircle2, Clock, Edit3, Eye, Filter, RefreshCw, AlertCircle, Download, Trash2, Search } from 'lucide-react';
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

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatMetricsPlain(report) {
  const m = report.metrics || {};
  if (report.report_type === 'SALES_EMP') {
    return `Bookings: ${m.totalBookings || 0} | Total Rev: ₹${m.totalRevenue || 0} | Booked: ₹${m.bookedRevenue || 0} | Credited: ₹${m.creditedRevenue || 0}`;
  }
  if (report.report_type === 'SALES_TL') {
    return `Team Present: ${m.todayTeamCount || 0} | Total Rev: ₹${m.totalRevenue || 0} | Booked: ${m.totalBookedCount || 0} (₹${m.totalBookedRevenue || 0})`;
  }
  if (report.report_type === 'MKT_EMP') {
    return `Total Leads: ${m.totalLeadCount || 0} | Target: ${m.todayTarget || '—'} | Colleges: ${m.totalCollegeCount || 0} | Shortfall: ${m.todayLag || 'Nil'}`;
  }
  if (report.report_type === 'MKT_TL') {
    return `Gen Leads: ${m.overallTodayGeneratedLeads || 0} | Team: ${m.totalTeamCount || 0} | WA: ${m.totalWhatsappLeads || 0} | Email: ${m.totalEmailLeads || 0}`;
  }
  return JSON.stringify(m);
}

function downloadLogoutReportsPdf(list, heading = 'Daily Logout Reports (Sales & Marketing)') {
  if (!list || list.length === 0) return;
  const win = window.open('', '_blank', 'width=980,height=740');
  if (!win) {
    window.alert('Please allow pop-ups in your browser to download the PDF report.');
    return;
  }
  const rowsHtml = list
    .map(
      (r, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${escapeHtml(fmtDate(r.report_date))}</td>
        <td><strong>${escapeHtml(r.employee?.full_name || 'Staff')}</strong><br/><small>${escapeHtml(r.employee?.department || '—')} · ${escapeHtml(r.employee?.phone || 'General')}</small></td>
        <td>${escapeHtml(TYPE_BADGES[r.report_type]?.label || r.report_type)}</td>
        <td>${escapeHtml(formatMetricsPlain(r))}</td>
        <td>${escapeHtml(fmtDateTime(r.created_at))}</td>
      </tr>`,
    )
    .join('');

  win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(heading)}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #0f172a; padding: 24px; }
    h1 { font-size: 20px; margin: 0 0 4px; color: #1e1b4b; }
    p { margin: 0 0 16px; color: #475569; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 700; }
    small { color: #64748b; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <h1>CodeEmy Technologies — ${escapeHtml(heading)}</h1>
  <p>Generated on ${escapeHtml(new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }))} · Total Records: ${list.length}</p>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Date</th>
        <th>Employee / Team</th>
        <th>Type</th>
        <th>Metrics Summary</th>
        <th>Submitted At</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`);
  win.document.close();
}

/* ════════════════════════════════════════════════════════════════
   ADMIN / MANAGEMENT REVIEW VIEW
════════════════════════════════════════════════════════════════ */
export function AdminLogoutReportsView() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [department, setDepartment] = useState('');
  const [reportType, setReportType] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState('newest'); // newest | oldest | name
  const [modalState, setModalState] = useState(null); // { report, isReadOnly }

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (department) params.set('department', department);
      if (reportType) params.set('reportType', reportType);
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);

      const res = await fetch(`/api/leave/reports/admin?${params.toString()}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Could not load logout reports.');
        setReports([]);
      } else {
        setReports(data.reports || []);
      }
    } catch (e) {
      console.error('Error fetching admin logout reports:', e);
      setError('Network error while loading logout reports.');
    } finally {
      setLoading(false);
    }
  }, [department, reportType, fromDate, toDate]);

  useEffect(() => { load(); }, [load]);

  const orderedReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = reports.filter((r) => {
      if (!q) return true;
      return (
        String(r.employee?.full_name || '').toLowerCase().includes(q) ||
        String(r.employee?.department || '').toLowerCase().includes(q) ||
        String(r.employee?.phone || '').toLowerCase().includes(q) ||
        String(r.report_type || '').toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sortOrder === 'name') {
        return String(a.employee?.full_name || '').localeCompare(String(b.employee?.full_name || ''));
      }
      const ta = new Date(a.report_date || a.created_at).getTime();
      const tb = new Date(b.report_date || b.created_at).getTime();
      return sortOrder === 'oldest' ? ta - tb : tb - ta;
    });
  }, [reports, searchQuery, sortOrder]);

  async function handleDelete(report) {
    if (!window.confirm(`Delete logout report for ${report.employee?.full_name || 'Staff'} (${fmtDate(report.report_date)})?`)) {
      return;
    }
    try {
      const res = await fetch(`/api/leave/reports/${report.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.error || 'Could not delete report.');
        return;
      }
      await load();
    } catch {
      setError('Network error while deleting report.');
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 4px', color: '#1e293b' }}>
            Daily Logout Reports (Sales &amp; Marketing)
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>
            Review, edit, or download PDF of end-of-day checkout submissions and performance metrics.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="ess-btn primary sm"
            disabled={orderedReports.length === 0}
            onClick={() => downloadLogoutReportsPdf(orderedReports)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <Download size={13} /> Download PDF
          </button>
          <button
            type="button"
            className="ess-btn secondary sm"
            onClick={load}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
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
        gap: 10,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#475569', fontWeight: 600 }}>
          <Filter size={15} /> Filters:
        </div>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 10px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff' }}>
          <Search size={13} color="#64748b" />
          <input
            type="text"
            placeholder="Search employee / team..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ border: 0, outline: 'none', fontSize: 12, width: 150 }}
          />
        </label>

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

        <select
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value)}
          style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
          aria-label="Sort order"
        >
          <option value="newest">Order: Newest First</option>
          <option value="oldest">Order: Oldest First</option>
          <option value="name">Order: Name (A–Z)</option>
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

        {(department || reportType || fromDate || toDate || searchQuery) && (
          <button
            type="button"
            className="ess-btn secondary sm"
            onClick={() => {
              setDepartment('');
              setReportType('');
              setFromDate('');
              setToDate('');
              setSearchQuery('');
            }}
            style={{ fontSize: 12 }}
          >
            Clear Filters
          </button>
        )}
      </div>

      {error && (
        <div className="ess-error" role="alert" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      {loading ? (
        <div className="ess-loading">Loading reports…</div>
      ) : orderedReports.length === 0 ? (
        <div className="ess-empty">
          <FileText size={40} color="#94a3b8" />
          <p>No logout reports found matching your criteria.</p>
        </div>
      ) : (
        <div className="ess-table-wrap">
          <table className="ess-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Date</th>
                <th>Employee / Submitter</th>
                <th>Report Type</th>
                <th>Performance Highlights</th>
                <th>Submitted At</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {orderedReports.map((r, idx) => (
                <tr key={r.id}>
                  <td>{idx + 1}</td>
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
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="ess-btn secondary sm"
                        onClick={() => setModalState({ report: r, isReadOnly: true })}
                        style={{ padding: '4px 8px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        <Eye size={12} /> View
                      </button>
                      <button
                        type="button"
                        className="ess-btn primary sm"
                        onClick={() => setModalState({ report: r, isReadOnly: false })}
                        style={{ padding: '4px 8px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        <Edit3 size={12} /> Edit
                      </button>
                      <button
                        type="button"
                        className="ess-btn secondary sm"
                        onClick={() => downloadLogoutReportsPdf([r], `Logout Report — ${r.employee?.full_name || 'Staff'}`)}
                        style={{ padding: '4px 8px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        title="Download PDF"
                      >
                        <Download size={12} /> PDF
                      </button>
                      <button
                        type="button"
                        className="ess-btn secondary sm"
                        onClick={() => handleDelete(r)}
                        style={{ padding: '4px 8px', fontSize: 12, color: '#dc2626', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        title="Delete report"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* View / Edit Modal */}
      {modalState && (
        <LogoutReportModal
          actor={modalState.report.employee}
          reportType={modalState.report.report_type}
          existingReport={modalState.report}
          isReadOnly={modalState.isReadOnly}
          onClose={() => setModalState(null)}
          onSuccess={() => {
            setModalState(null);
            load();
          }}
        />
      )}
    </div>
  );
}

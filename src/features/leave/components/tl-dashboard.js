'use client';
import { useState, useEffect, useCallback } from 'react';
import { CheckCircle2, MapPin, Calendar, Clock, ShieldCheck, UserCheck } from 'lucide-react';
import { ApplyLeaveForm, ApplyPermissionForm, ApplyAttendanceForm, fmt, fmtDateTime } from './leave-apply-modals';
import LogoutReportModal from './logout-report-modal';
import { SelfLogoutReportsView, AdminLogoutReportsView } from './logout-reports-view';
import AttendanceTopbarWidget from './attendance-topbar-widget';
import ProfileMenu from './profile-menu';
import { useDashboardNavigation } from '../hooks/use-dashboard-navigation';
import { LeaveDocumentBadge, LeaveDocumentPreview } from './leave-document-preview';

function StatusBadge({ status }) {
  const MAP = {
    PENDING_TL:    { label: 'Waiting TL',    color: '#f59e0b', bg: '#fef3c7' },
    PENDING_HR:    { label: 'Waiting HR',    color: '#3b82f6', bg: '#dbeafe' },
    PENDING_ADMIN: { label: 'Waiting Admin', color: '#8b5cf6', bg: '#ede9fe' },
    APPROVED:      { label: '✅ Approved',   color: '#10b981', bg: '#d1fae5' },
    REJECTED:      { label: '❌ Rejected',   color: '#ef4444', bg: '#fee2e2' },
  };
  const s = MAP[status] || { label: status, color: '#6b7280', bg: '#f3f4f6' };
  return (
    <span style={{ background: s.bg, color: s.color, padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700 }}>
      {s.label}
    </span>
  );
}

/* ─── Generic Action Modal (works for Leave, Permission/OD, Attendance) ─── */
function ActionModal({ title, details, documentUrl, apiUrl, allowAttDecision = false, initialAttStatus = 'PRESENT', onClose, onDone }) {
  const [action, setAction] = useState('');
  const [attDecision, setAttDecision] = useState(initialAttStatus || 'PRESENT');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (!action) { setError('Select Approve or Reject.'); return; }
    setBusy(true); setError('');
    try {
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          note,
          ...(allowAttDecision ? { att_status: action === 'REJECT' ? 'ABSENT' : attDecision } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'Failed.'); setBusy(false); return; }
      onDone();
    } catch { setError('Network error.'); setBusy(false); }
  }

  return (
    <div className="ess-modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="ess-modal">
        <div className="ess-modal-header">
          <h2>{title}</h2>
          <button type="button" className="ess-modal-close" onClick={onClose}>✕</button>
        </div>
        <div style={{ padding: '16px 24px' }}>
          {details.map(d => (
            <div key={d.label} className="ess-detail-row">
              <span>{d.label}</span>
              <span>{d.value}</span>
            </div>
          ))}
          <LeaveDocumentPreview url={documentUrl} />
          {allowAttDecision && (
            <label className="ess-field" style={{ marginTop: 14 }}>
              <span>Attendance Decision</span>
              <select
                value={attDecision}
                onChange={(e) => setAttDecision(e.target.value)}
                style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
              >
                <option value="PRESENT">Present</option>
                <option value="HALF_DAY">Half Day</option>
                <option value="ABSENT">Absent</option>
              </select>
            </label>
          )}
          <div className="ess-review-actions" style={{ marginTop: 16 }}>
            <button className={`ess-action-btn approve ${action === 'APPROVE' ? 'selected' : ''}`} onClick={() => setAction('APPROVE')}>✔ Approve</button>
            <button className={`ess-action-btn reject ${action === 'REJECT' ? 'selected' : ''}`} onClick={() => setAction('REJECT')}>✕ Reject</button>
          </div>
          <label className="ess-field" style={{ marginTop: 10 }}>
            <span>Note (optional)</span>
            <textarea rows={3} value={note} onChange={e => setNote(e.target.value)} className="ess-field textarea" />
          </label>
          {error && <p className="ess-error" style={{ marginTop: 8 }}>{error}</p>}
          <div className="ess-form-actions" style={{ marginTop: 14 }}>
            <button type="button" className="ess-btn secondary" onClick={onClose}>Cancel</button>
            <button type="button" className="ess-btn primary" onClick={submit} disabled={busy || !action}>
              {busy ? 'Saving…' : 'Submit Review'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Team Attendance Pie Chart ─── */
function TeamPieChart({ records }) {
  const total = records.length;
  const counts = {
    Present:  records.filter(r => r.att_status === 'PRESENT').length,
    'Half Day': records.filter(r => r.att_status === 'HALF_DAY').length,
    Absent:   records.filter(r => r.att_status === 'ABSENT').length,
    'Week Off': records.filter(r => r.att_status === 'WEEK_OFF' || r.week_off).length,
  };
  const colors = ['#10b981', '#f59e0b', '#ef4444', '#94a3b8'];
  const data = Object.entries(counts).map(([label, value], i) => ({ label, value, color: colors[i] }));
  const r = 60, cx = 80, cy = 80, circ = 2 * Math.PI * r;
  if (total === 0) return <div className="ess-empty">No attendance data for this month.</div>;
  let offset = 0;
  const slices = data.map(d => {
    const pct = d.value / total;
    const dash = pct * circ;
    const s = { ...d, dash, offset };
    offset += dash;
    return s;
  });
  return (
    <div className="ess-pie-wrap" style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
      <svg width={160} height={160} viewBox="0 0 160 160" style={{ transform: 'rotate(-90deg)' }}>
        {slices.map((s, i) => (
          <circle key={i} cx={cx} cy={cy} r={r} fill="none"
            stroke={s.color} strokeWidth={28}
            strokeDasharray={`${s.dash} ${circ - s.dash}`}
            strokeDashoffset={-s.offset} />
        ))}
      </svg>
      <div className="ess-pie-legend">
        {data.map(d => (
          <div key={d.label} className="ess-pie-legend-item">
            <span style={{ background: d.color, width: 12, height: 12, borderRadius: 3, display: 'inline-block', marginRight: 6 }} />
            <strong>{d.label}:</strong> {d.value} ({total > 0 ? Math.round((d.value / total) * 100) : 0}%)
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─── TL Dashboard ─── */
export default function TLDashboard({ actor }) {
  const [tab, setTab] = useState('leave');
  const [mySubTab, setMySubTab] = useState('leaves');
  const [reportSubTab, setReportSubTab] = useState('team');
  const [leaves, setLeaves] = useState([]);
  const [permRecords, setPermRecords] = useState([]);
  const [attRecords, setAttRecords] = useState([]);
  const [musterRecords, setMusterRecords] = useState([]);
  const [overviewDate, setOverviewDate] = useState(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()),
  );
  const [teamOverview, setTeamOverview] = useState({ summary: {}, employees: [] });
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [myLeaves, setMyLeaves] = useState([]);
  const [attRefreshKey, setAttRefreshKey] = useState(0);
  const [myPerms, setMyPerms] = useState([]);
  const [myAtt, setMyAtt] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // { type, item }
  const [reportModal, setReportModal] = useState(null); // { open, reportType, existingReport, isEnforcedLogout }

  const { navigateTo: setTabNav, openModal } = useDashboardNavigation({
    view: tab,
    setView: setTab,
    defaultView: 'leave',
    modal,
    setModal,
    reportModal,
    setReportModal,
  });

  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [lr, pr, ar, mr, myL, myP, myA] = await Promise.all([
        fetch('/api/leave/pending/tl', { cache: 'no-store' }).then(r => r.ok ? r.json() : { leaves: [] }),
        fetch('/api/leave/permission/pending/tl', { cache: 'no-store' }).then(r => r.ok ? r.json() : { records: [] }),
        fetch('/api/leave/attendance/pending/tl', { cache: 'no-store' }).then(r => r.ok ? r.json() : { records: [] }),
        fetch(`/api/leave/attendance/muster?month=${thisMonth}`, { cache: 'no-store' }).then(r => r.ok ? r.json() : { muster: [] }),
        fetch('/api/leave/my', { cache: 'no-store' }).then(r => r.ok ? r.json() : { leaves: [] }),
        fetch('/api/leave/permission/my', { cache: 'no-store' }).then(r => r.ok ? r.json() : { records: [] }),
        fetch('/api/leave/attendance/my', { cache: 'no-store' }).then(r => r.ok ? r.json() : { records: [] }),
      ]);
      setLeaves(lr.leaves || []);
      setPermRecords(pr.records || []);
      setAttRecords(ar.records || []);
      setMusterRecords((mr.muster || []).flatMap(m => m.days || []));
      setMyLeaves(myL.leaves || []);
      setMyPerms(myP.records || []);
      setMyAtt(myA.records || []);
    } finally { setLoading(false); }
  }, [thisMonth]);

  useEffect(() => { load(); }, [load]);

  const loadTeamOverview = useCallback(async (dateStr) => {
    setOverviewLoading(true);
    try {
      const res = await fetch(`/api/leave/attendance/overview?date=${encodeURIComponent(dateStr)}`, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setTeamOverview({ summary: json.summary || {}, employees: json.employees || [] });
      }
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTeamOverview(overviewDate);
  }, [overviewDate, loadTeamOverview]);

  async function signout() {
    try {
      const res = await fetch('/api/leave/reports/today', { cache: 'no-store' });
      if (res.ok) {
        const todayData = await res.json();
        if (todayData.required && !todayData.submitted) {
          // Mandatory logout report intercepted for TL!
          setReportModal({
            open: true,
            reportType: todayData.reportType,
            existingReport: null,
            isEnforcedLogout: true,
          });
          return;
        }
      }
    } catch (err) {
      console.error('TL logout report check error:', err);
    }
    await fetch('/api/leave/session', { method: 'DELETE' });
    window.location.replace('/leave/login');
  }

  function openLeaveModal(item) { openModal({ type: 'leave', item }); }
  function openPermModal(item) { openModal({ type: 'perm', item }); }
  function openAttModal(item) { openModal({ type: 'att', item }); }

  return (
    <div className="ess-shell">
      <header className="ess-topbar">
        <div className="ess-topbar-brand">
          <img
            src="/codeemy-logo-light.png"
            onError={(e) => { e.currentTarget.src = '/codeemy-technologies.png'; }}
            alt="CodeEmy Technologies"
            height={32}
          />
        </div>
        <div className="ess-topbar-right">
          <AttendanceTopbarWidget
            actor={actor}
            onCheckInClick={() => {
              setTabNav('att');
              openModal({ type: 'apply-att' });
            }}
            onRequestReportModal={(reportConfig) => {
              openModal(null);
              setReportModal(reportConfig);
            }}
            onAttendanceUpdated={load}
            refreshTrigger={attRefreshKey}
          />
          <ProfileMenu actor={actor} fallbackRole="Team Leader" onSignout={signout} />
        </div>
      </header>

      <div className="ess-dashboard-content">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
              {tab !== 'leave' && (
                <button
                  type="button"
                  className="ess-back-btn"
                  onClick={() => setTabNav('leave')}
                  title="Back to Leave Requests"
                >
                  ← Back
                </button>
              )}
              <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', margin: 0 }}>Team Approval Dashboard</h1>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>
              Department: <strong>{actor.department || 'All'}</strong> &bull; Team: <strong>{actor.team_name || actor.phone || 'General'}</strong>
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="ess-btn primary sm"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}
              onClick={() => openModal({ type: 'apply-leave' })}
            >
              <Calendar size={14} /> + Apply Leave
            </button>
            <button
              type="button"
              className="ess-btn secondary sm"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}
              onClick={() => openModal({ type: 'apply-perm' })}
            >
              <Clock size={14} /> + Perm / OD
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="ess-tabs">
          <button className={`ess-tab ${tab === 'leave' ? 'active' : ''}`} onClick={() => setTabNav('leave')}>
            Leave Requests {leaves.length > 0 && <span style={{ background: '#f59e0b', color: '#fff', borderRadius: 10, padding: '1px 7px', fontSize: 11, marginLeft: 6 }}>{leaves.length}</span>}
          </button>
          <button className={`ess-tab ${tab === 'perm' ? 'active' : ''}`} onClick={() => setTabNav('perm')}>
            Permission / OD {permRecords.length > 0 && <span style={{ background: '#3b82f6', color: '#fff', borderRadius: 10, padding: '1px 7px', fontSize: 11, marginLeft: 6 }}>{permRecords.length}</span>}
          </button>
          <button className={`ess-tab ${tab === 'att' ? 'active' : ''}`} onClick={() => setTabNav('att')}>
            Attendance {attRecords.length > 0 && <span style={{ background: '#8b5cf6', color: '#fff', borderRadius: 10, padding: '1px 7px', fontSize: 11, marginLeft: 6 }}>{attRecords.length}</span>}
          </button>
          <button className={`ess-tab ${tab === 'overview' ? 'active' : ''}`} onClick={() => setTabNav('overview')}>
            Attendance Overview
          </button>
          <button className={`ess-tab ${tab === 'my' ? 'active' : ''}`} onClick={() => setTabNav('my')}>
            My Requests {myLeaves.length > 0 && <span style={{ background: '#6366f1', color: '#fff', borderRadius: 10, padding: '1px 7px', fontSize: 11, marginLeft: 6 }}>{myLeaves.length}</span>}
          </button>
          <button className={`ess-tab ${tab === 'reports' ? 'active' : ''}`} onClick={() => setTabNav('reports')}>
            Logout Reports
          </button>
        </div>

        {loading ? <div className="ess-loading">Loading…</div> : (
          <>
            {/* Leave Tab */}
            {tab === 'leave' && (
              leaves.length === 0 ? (
                <div className="ess-empty"><CheckCircle2 size={40} color="#10b981" /><p>No pending leave requests from your team.</p></div>
              ) : (
                <div className="ess-table-wrap">
                  <table className="ess-table">
                    <thead><tr>
                      <th>Employee</th><th>Leave Type</th><th>Subject</th><th>Leave Dates</th><th>Applied Date &amp; Time</th><th>Doc</th><th>Action</th>
                    </tr></thead>
                    <tbody>
                      {leaves.map(l => (
                        <tr key={l.id}>
                          <td><strong>{l.employee?.full_name}</strong><div style={{ fontSize: 11, color: '#64748b' }}>{l.employee?.department || '—'}</div></td>
                          <td><span className="ess-type-chip">{l.leave_type}</span></td>
                          <td>{l.subject}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <div>{fmt(l.from_date)} → {fmt(l.to_date)}</div>
                            <div style={{ fontSize: 11, color: '#6366f1', marginTop: 2 }}>🕒 Applied: {fmtDateTime(l.created_at)}</div>
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}><strong style={{ fontSize: 13, color: '#1e293b' }}>{fmtDateTime(l.created_at)}</strong></td>
                          <td><LeaveDocumentBadge url={l.document_url} /></td>
                          <td><button className="ess-btn primary sm" onClick={() => openLeaveModal(l)}>Review →</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {/* Permission/OD Tab */}
            {tab === 'perm' && (
              permRecords.length === 0 ? (
                <div className="ess-empty"><CheckCircle2 size={40} color="#10b981" /><p>No pending Permission/OD requests.</p></div>
              ) : (
                <div className="ess-table-wrap">
                  <table className="ess-table">
                    <thead><tr>
                      <th>Employee</th><th>Type</th><th>Day Type</th><th>From</th><th>To</th><th>Applied Date &amp; Time</th><th>From Time</th><th>To Time</th><th>Reason</th><th>Action</th>
                    </tr></thead>
                    <tbody>
                      {permRecords.map(r => (
                        <tr key={r.id}>
                          <td><strong>{r.employee?.full_name}</strong><div style={{ fontSize: 11, color: '#64748b' }}>{r.employee?.department || '—'}</div></td>
                          <td><span className="ess-type-chip od">{r.od_type === 'ON_DUTY' ? 'OD' : 'Perm'}</span></td>
                          <td>{r.day_type}</td>
                          <td>{fmt(r.from_date)}</td>
                          <td>{fmt(r.to_date)}</td>
                          <td style={{ whiteSpace: 'nowrap' }}><strong style={{ fontSize: 12, color: '#1e293b' }}>{fmtDateTime(r.created_at)}</strong></td>
                          <td>{r.from_time || '—'}</td>
                          <td>{r.to_time || '—'}</td>
                          <td style={{ maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.reason}</td>
                          <td><button className="ess-btn primary sm" onClick={() => openPermModal(r)}>Review →</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {/* Attendance Tab */}
            {tab === 'att' && (
              attRecords.length === 0 ? (
                <div className="ess-empty"><CheckCircle2 size={40} color="#10b981" /><p>No pending attendance requests.</p></div>
              ) : (
                <div className="ess-table-wrap">
                  <table className="ess-table">
                    <thead><tr>
                      <th>Employee</th><th>Date</th><th>Applied Date &amp; Time</th><th>Shift</th><th>Shift In</th><th>Shift Out</th><th>Att Status</th><th>Reason</th><th>Action</th>
                    </tr></thead>
                    <tbody>
                      {attRecords.map(r => (
                        <tr key={r.id}>
                          <td><strong>{r.employee?.full_name}</strong><div style={{ fontSize: 11, color: '#64748b' }}>{r.employee?.department || '—'}</div></td>
                          <td>{fmt(r.att_date)}</td>
                          <td style={{ whiteSpace: 'nowrap' }}><strong style={{ fontSize: 12, color: '#1e293b' }}>{fmtDateTime(r.created_at)}</strong></td>
                          <td>{r.shift}</td>
                          <td>{r.shift_in || '—'}</td>
                          <td>{r.shift_out || '—'}</td>
                          <td><span className={`ess-att-chip ${r.att_status?.toLowerCase()}`}>{r.att_status}</span></td>
                          <td>{r.reason}</td>
                          <td><button className="ess-btn primary sm" onClick={() => openAttModal(r)}>Review →</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {/* Attendance Overview Pie Chart + Daily Team Login/Logout */}
            {tab === 'overview' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                  <h3 style={{ fontSize: 16, fontWeight: 700, color: '#1e293b', margin: 0 }}>
                    Team Daily Login &amp; Attendance — {overviewDate}
                  </h3>
                  <input
                    type="date"
                    value={overviewDate}
                    onChange={(e) => e.target.value && setOverviewDate(e.target.value)}
                    style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, fontWeight: 600 }}
                  />
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {[
                    { label: 'Team Total', value: teamOverview.summary?.total || 0, color: '#0f172a' },
                    { label: 'Present', value: teamOverview.summary?.present || 0, color: '#10b981' },
                    { label: 'Half Day', value: teamOverview.summary?.half_day || 0, color: '#f59e0b' },
                    { label: 'Absent', value: teamOverview.summary?.absent || 0, color: '#ef4444' },
                    { label: 'On Leave', value: teamOverview.summary?.on_leave || 0, color: '#6366f1' },
                  ].map((c) => (
                    <div key={c.label} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '10px 16px', minWidth: 110 }}>
                      <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>{c.label}</div>
                      <div style={{ fontSize: 20, fontWeight: 700, color: c.color }}>{c.value}</div>
                    </div>
                  ))}
                </div>

                {overviewLoading ? (
                  <div className="ess-loading">Loading team attendance…</div>
                ) : (teamOverview.employees || []).length === 0 ? (
                  <div className="ess-empty"><p>No team members found for your team.</p></div>
                ) : (
                  <div className="ess-table-wrap">
                    <table className="ess-table">
                      <thead><tr>
                        <th>Employee</th><th>Login (Shift In)</th><th>Logout (Shift Out)</th><th>Att Status</th><th>Approval Status</th>
                      </tr></thead>
                      <tbody>
                        {teamOverview.employees.map((row) => (
                          <tr key={row.employee.id}>
                            <td>
                              <strong>{row.employee.full_name}</strong>
                              <div style={{ fontSize: 11, color: '#64748b' }}>
                                {row.employee.department} {row.employee.team_name && row.employee.team_name !== '—' ? `· ${row.employee.team_name}` : ''}
                              </div>
                            </td>
                            <td>{row.attendance?.shift_in || '—'}</td>
                            <td>{row.attendance?.shift_out || '—'}</td>
                            <td><span className={`ess-att-chip ${row.effective_status?.toLowerCase()}`}>{row.effective_status}</span></td>
                            <td>{row.attendance?.status ? <StatusBadge status={row.attendance.status} /> : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div>
                  <h3 style={{ fontSize: 16, fontWeight: 700, color: '#1e293b', marginBottom: 14 }}>
                    Team Monthly Attendance Overview — {thisMonth}
                  </h3>
                  <div className="ess-chart-card" style={{ maxWidth: 520, background: '#fff', padding: 20, borderRadius: 12, border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,.04)' }}>
                    <TeamPieChart records={musterRecords} />
                  </div>
                </div>
              </div>
            )}

            {/* My Requests (TL's own applications, reviewed by Admin) */}
            {tab === 'my' && (
              <div>
                <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                  <button className={`ess-btn ${mySubTab === 'leaves' ? 'primary' : 'secondary'} sm`} onClick={() => setMySubTab('leaves')}>
                    My Leaves ({myLeaves.length})
                  </button>
                  <button className={`ess-btn ${mySubTab === 'perms' ? 'primary' : 'secondary'} sm`} onClick={() => setMySubTab('perms')}>
                    My Perm/OD ({myPerms.length})
                  </button>
                  <button className={`ess-btn ${mySubTab === 'att' ? 'primary' : 'secondary'} sm`} onClick={() => setMySubTab('att')}>
                    My Attendance ({myAtt.length})
                  </button>
                </div>

                <div style={{ background: '#f8fafc', padding: 10, borderRadius: 8, border: '1px solid #e2e8f0', marginBottom: 14, fontSize: 12, color: '#475569' }}>
                  <ShieldCheck size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4, color: '#6366f1' }} />
                  As a Team Leader, your requests are submitted directly for <strong>Admin Approval</strong>.
                </div>

                {mySubTab === 'leaves' && (
                  myLeaves.length === 0 ? (
                    <div className="ess-empty">No personal leaves applied yet. Click &quot;+ Apply Leave&quot; above to apply.</div>
                  ) : (
                    <div className="ess-table-wrap">
                      <table className="ess-table">
                        <thead><tr>
                          <th>Applied At</th><th>Leave Type</th><th>Dates</th><th>Subject</th><th>Status</th>
                        </tr></thead>
                        <tbody>
                          {myLeaves.map(l => (
                            <tr key={l.id}>
                              <td>{fmtDateTime(l.created_at)}</td>
                              <td><span className="ess-type-chip">{l.leave_type}</span></td>
                              <td>{fmt(l.from_date)} → {fmt(l.to_date)}</td>
                              <td>{l.subject}</td>
                              <td><StatusBadge status={l.status} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                )}

                {mySubTab === 'perms' && (
                  myPerms.length === 0 ? (
                    <div className="ess-empty">No personal permission requests yet. Click &quot;+ Perm / OD&quot; above to apply.</div>
                  ) : (
                    <div className="ess-table-wrap">
                      <table className="ess-table">
                        <thead><tr>
                          <th>Applied At</th><th>Type</th><th>Day Type</th><th>Dates</th><th>Reason</th><th>Status</th>
                        </tr></thead>
                        <tbody>
                          {myPerms.map(p => (
                            <tr key={p.id}>
                              <td>{fmtDateTime(p.created_at)}</td>
                              <td><span className="ess-type-chip od">{p.od_type}</span></td>
                              <td>{p.day_type}</td>
                              <td>{fmt(p.from_date)} → {fmt(p.to_date)}</td>
                              <td>{p.reason}</td>
                              <td><StatusBadge status={p.status} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                )}

                {mySubTab === 'att' && (
                  myAtt.length === 0 ? (
                    <div className="ess-empty">No personal attendance check-ins yet. Click &quot;📍 Check In&quot; above to check in.</div>
                  ) : (
                    <div className="ess-table-wrap">
                      <table className="ess-table">
                        <thead><tr>
                          <th>Date</th><th>Shift</th><th>Shift In</th><th>Shift Out</th><th>Att Status</th><th>Approval Status</th>
                        </tr></thead>
                        <tbody>
                          {myAtt.map(a => (
                            <tr key={a.id}>
                              <td>{fmt(a.att_date)}</td>
                              <td>{a.shift}</td>
                              <td>{a.shift_in || '—'}</td>
                              <td>{a.shift_out || '—'}</td>
                              <td><span className={`ess-att-chip ${a.att_status?.toLowerCase()}`}>{a.att_status}</span></td>
                              <td><StatusBadge status={a.status} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                )}
              </div>
            )}

            {/* Logout Reports Tab */}
            {tab === 'reports' && (
              <div>
                <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                  <button
                    type="button"
                    className={`ess-btn ${reportSubTab === 'team' ? 'primary' : 'secondary'} sm`}
                    onClick={() => setReportSubTab('team')}
                  >
                    Team Logout Reports
                  </button>
                  <button
                    type="button"
                    className={`ess-btn ${reportSubTab === 'my' ? 'primary' : 'secondary'} sm`}
                    onClick={() => setReportSubTab('my')}
                  >
                    My Logout Reports
                  </button>
                </div>
                {reportSubTab === 'team' ? <AdminLogoutReportsView /> : <SelfLogoutReportsView actor={actor} />}
              </div>
            )}
          </>
        )}
      </div>

      {/* Review Modals for Team Members */}
      {modal?.type === 'leave' && (
        <ActionModal
          title={`Review Leave — ${modal.item.employee?.full_name}`}
          documentUrl={modal.item.document_url}
          apiUrl={`/api/leave/${modal.item.id}/tl-action`}
          details={[
            { label: 'Applied At', value: fmtDateTime(modal.item.created_at) },
            { label: 'Leave Type', value: modal.item.leave_type },
            { label: 'From', value: fmt(modal.item.from_date) },
            { label: 'To', value: fmt(modal.item.to_date) },
            { label: 'Subject', value: modal.item.subject },
            { label: 'Reason', value: modal.item.reason },
          ]}
          onClose={() => setModal(null)}
          onDone={() => { setModal(null); load(); }}
        />
      )}
      {modal?.type === 'perm' && (
        <ActionModal
          title={`Review Permission/OD — ${modal.item.employee?.full_name}`}
          apiUrl={`/api/leave/permission/${modal.item.id}/action`}
          details={[
            { label: 'Type', value: modal.item.od_type },
            { label: 'Day Type', value: modal.item.day_type },
            { label: 'From', value: fmt(modal.item.from_date) },
            { label: 'To', value: fmt(modal.item.to_date) },
            { label: 'From Time', value: modal.item.from_time || '—' },
            { label: 'To Time', value: modal.item.to_time || '—' },
            { label: 'Reason', value: modal.item.reason },
          ]}
          onClose={() => setModal(null)}
          onDone={() => { setModal(null); load(); }}
        />
      )}
      {modal?.type === 'att' && (
        <ActionModal
          title={`Review Attendance — ${modal.item.employee?.full_name}`}
          apiUrl={`/api/leave/attendance/${modal.item.id}/action`}
          allowAttDecision
          initialAttStatus={modal.item.att_status || 'PRESENT'}
          details={[
            { label: 'Date', value: fmt(modal.item.att_date) },
            { label: 'Shift', value: modal.item.shift },
            { label: 'Shift In', value: modal.item.shift_in || '—' },
            { label: 'Shift Out', value: modal.item.shift_out || '—' },
            { label: 'Att Status', value: modal.item.att_status },
            { label: 'Reason', value: modal.item.reason },
          ]}
          onClose={() => setModal(null)}
          onDone={() => { setModal(null); load(); loadTeamOverview(overviewDate); }}
        />
      )}

      {/* TL Self-Service Modals */}
      {modal?.type === 'apply-leave' && (
        <ApplyLeaveForm onClose={() => setModal(null)} onSuccess={() => { setModal(null); load(); }} />
      )}
      {modal?.type === 'apply-perm' && (
        <ApplyPermissionForm onClose={() => setModal(null)} onSuccess={() => { setModal(null); load(); }} />
      )}
      {modal?.type === 'apply-att' && (
        <ApplyAttendanceForm onClose={() => setModal(null)} onSuccess={() => { setModal(null); setAttRefreshKey((k) => k + 1); load(); }} />
      )}

      {/* Logout Report Modal */}
      {reportModal?.open && (
        <LogoutReportModal
          actor={actor}
          reportType={reportModal.reportType}
          existingReport={reportModal.existingReport}
          isEnforcedLogout={reportModal.isEnforcedLogout}
          onClose={() => setReportModal(null)}
          onSuccess={async () => {
            if (reportModal.isEnforcedLogout) {
              const res = await fetch('/api/leave/session', { method: 'DELETE' });
              if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error(data.error || 'Failed to complete sign out after report submission. Please retry.');
              }
              window.location.assign('/leave/login');
            } else {
              setReportModal(null);
              load();
            }
          }}
        />
      )}
    </div>
  );
}

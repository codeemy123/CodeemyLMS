'use client';
import { useState, useEffect, useCallback } from 'react';
import { CheckCircle2, MapPin, Calendar, Clock, ShieldCheck } from 'lucide-react';
import EmployeesManager from './employees-manager';
import { ApplyLeaveForm, ApplyPermissionForm, ApplyAttendanceForm, fmt, fmtDateTime } from './leave-apply-modals';
import LogoutReportModal from './logout-report-modal';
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

/* ─── Generic Action Modal ─── */
function ActionModal({ title, details, documentUrl, apiUrl, onClose, onDone }) {
  const [action, setAction] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (!action) { setError('Select Approve or Reject.'); return; }
    setBusy(true); setError('');
    try {
      const res = await fetch(apiUrl, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, note }),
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
            <div key={d.label} className="ess-detail-row"><span>{d.label}</span><span>{d.value}</span></div>
          ))}
          <LeaveDocumentPreview url={documentUrl} />
          <div className="ess-review-actions" style={{ marginTop: 16 }}>
            <button className={`ess-action-btn approve ${action === 'APPROVE' ? 'selected' : ''}`} onClick={() => setAction('APPROVE')}>✔ Approve</button>
            <button className={`ess-action-btn reject ${action === 'REJECT' ? 'selected' : ''}`} onClick={() => setAction('REJECT')}>✕ Reject</button>
          </div>
          <label className="ess-field" style={{ marginTop: 10 }}>
            <span>HR Note (optional)</span>
            <textarea rows={3} value={note} onChange={e => setNote(e.target.value)} />
          </label>
          {error && <p className="ess-error" style={{ marginTop: 8 }}>{error}</p>}
          <div className="ess-form-actions" style={{ marginTop: 14 }}>
            <button type="button" className="ess-btn secondary" onClick={onClose}>Cancel</button>
            <button type="button" className="ess-btn primary" onClick={submit} disabled={busy || !action}>
              {busy ? 'Saving…' : 'Submit HR Review'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Team Pie Chart ─── */
function TeamPieChart({ records }) {
  const total = records.length;
  const counts = {
    Present: records.filter(r => r.att_status === 'PRESENT').length,
    'Half Day': records.filter(r => r.att_status === 'HALF_DAY').length,
    Absent: records.filter(r => r.att_status === 'ABSENT').length,
    'Week Off': records.filter(r => r.att_status === 'WEEK_OFF' || r.week_off).length,
  };
  const colors = ['#10b981', '#f59e0b', '#ef4444', '#94a3b8'];
  const data = Object.entries(counts).map(([label, value], i) => ({ label, value, color: colors[i] }));
  if (total === 0) return <div className="ess-empty">No attendance data.</div>;
  const r = 60, cx = 80, cy = 80, circ = 2 * Math.PI * r;
  let offset = 0;
  const slices = data.map(d => { const pct = d.value / total; const dash = pct * circ; const s = { ...d, dash, offset }; offset += dash; return s; });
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

export default function HRDashboard({ actor }) {
  const [tab, setTab] = useState('pending');
  const [mySubTab, setMySubTab] = useState('leaves');
  const [leaves, setLeaves] = useState([]);
  const [allLeaves, setAllLeaves] = useState([]);
  const [permRecords, setPermRecords] = useState([]);
  const [attRecords, setAttRecords] = useState([]);
  const [musterRecords, setMusterRecords] = useState([]);
  const [myLeaves, setMyLeaves] = useState([]);
  const [myPerms, setMyPerms] = useState([]);
  const [myAtt, setMyAtt] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [reportModal, setReportModal] = useState(null);
  const [attRefreshKey, setAttRefreshKey] = useState(0);

  const { navigateTo: setTabNav, openModal } = useDashboardNavigation({
    view: tab,
    setView: setTab,
    defaultView: 'pending',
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
      const [pRes, aRes, prRes, arRes, mrRes, myL, myP, myA] = await Promise.all([
        fetch('/api/leave/pending/hr', { cache: 'no-store' }),
        fetch('/api/leave/all', { cache: 'no-store' }),
        fetch('/api/leave/permission/pending/hr', { cache: 'no-store' }),
        fetch('/api/leave/attendance/pending/hr', { cache: 'no-store' }),
        fetch(`/api/leave/attendance/muster?month=${thisMonth}`, { cache: 'no-store' }),
        fetch('/api/leave/my', { cache: 'no-store' }),
        fetch('/api/leave/permission/my', { cache: 'no-store' }),
        fetch('/api/leave/attendance/my', { cache: 'no-store' }),
      ]);
      if (pRes.ok) { const d = await pRes.json(); setLeaves(d.leaves || []); }
      if (aRes.ok) { const d = await aRes.json(); setAllLeaves(d.leaves || []); }
      if (prRes.ok) { const d = await prRes.json(); setPermRecords(d.records || []); }
      if (arRes.ok) { const d = await arRes.json(); setAttRecords(d.records || []); }
      if (mrRes.ok) { const d = await mrRes.json(); setMusterRecords((d.muster || []).flatMap(m => m.days || [])); }
      if (myL.ok) { const d = await myL.json(); setMyLeaves(d.leaves || []); }
      if (myP.ok) { const d = await myP.json(); setMyPerms(d.records || []); }
      if (myA.ok) { const d = await myA.json(); setMyAtt(d.records || []); }
    } finally { setLoading(false); }
  }, [thisMonth]);

  useEffect(() => { load(); }, [load]);

  async function signout() {
    await fetch('/api/leave/session', { method: 'DELETE' });
    window.location.replace('/leave/login');
  }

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
          <ProfileMenu
            actor={actor}
            fallbackRole="HR"
            roleBadgeStyle={{ background: 'rgba(219,39,119,.3)', color: '#fff' }}
            onSignout={signout}
          />
        </div>
      </header>

      <div className="ess-dashboard-content">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
              {tab !== 'pending' && (
                <button
                  type="button"
                  className="ess-back-btn"
                  onClick={() => setTabNav('pending')}
                  title="Back to Leave Requests"
                >
                  ← Back
                </button>
              )}
              <h1 style={{ fontSize: 22, fontWeight: 700, color: '#1e293b', margin: 0 }}>HR Approval Dashboard</h1>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>
              Human Resources Portal &bull; Active Reviews &amp; Company Overview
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

        <div className="ess-tabs">
          <button className={`ess-tab ${tab === 'pending' ? 'active' : ''}`} onClick={() => setTabNav('pending')}>
            Leave Requests {leaves.length > 0 && <span style={{ background: '#db2777', color: '#fff', borderRadius: 10, padding: '1px 7px', fontSize: 11, marginLeft: 6 }}>{leaves.length}</span>}
          </button>
          <button className={`ess-tab ${tab === 'perm' ? 'active' : ''}`} onClick={() => setTabNav('perm')}>
            Permission / OD {permRecords.length > 0 && <span style={{ background: '#3b82f6', color: '#fff', borderRadius: 10, padding: '1px 7px', fontSize: 11, marginLeft: 6 }}>{permRecords.length}</span>}
          </button>
          <button className={`ess-tab ${tab === 'att' ? 'active' : ''}`} onClick={() => setTabNav('att')}>
            Attendance {attRecords.length > 0 && <span style={{ background: '#8b5cf6', color: '#fff', borderRadius: 10, padding: '1px 7px', fontSize: 11, marginLeft: 6 }}>{attRecords.length}</span>}
          </button>
          <button className={`ess-tab ${tab === 'all' ? 'active' : ''}`} onClick={() => setTabNav('all')}>All Leave Requests</button>
          <button className={`ess-tab ${tab === 'muster' ? 'active' : ''}`} onClick={() => setTabNav('muster')}>Attendance Overview</button>
          <button className={`ess-tab ${tab === 'employees' ? 'active' : ''}`} onClick={() => setTabNav('employees')}>Employees &amp; Teams</button>
          <button className={`ess-tab ${tab === 'my' ? 'active' : ''}`} onClick={() => setTabNav('my')}>
            My Requests {myLeaves.length > 0 && <span style={{ background: '#6366f1', color: '#fff', borderRadius: 10, padding: '1px 7px', fontSize: 11, marginLeft: 6 }}>{myLeaves.length}</span>}
          </button>
        </div>

        {loading && tab !== 'employees' ? <div className="ess-loading">Loading…</div> : (
          <>
            {/* Pending Leave */}
            {tab === 'pending' && (
              leaves.length === 0 ? (
                <div className="ess-empty"><CheckCircle2 size={40} color="#10b981" /><p>No pending HR leave reviews.</p></div>
              ) : (
                <div className="ess-table-wrap">
                  <table className="ess-table">
                    <thead><tr>
                      <th>Employee</th><th>Type</th><th>Subject</th><th>Dates</th><th>Applied Date &amp; Time</th><th>Doc</th><th>Current Status</th><th>TL Approved</th><th>TL Note</th><th>Action</th>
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
                          <td style={{ whiteSpace: 'nowrap' }}><strong style={{ fontSize: 12, color: '#1e293b' }}>{fmtDateTime(l.created_at)}</strong></td>
                          <td><LeaveDocumentBadge url={l.document_url} /></td>
                          <td><StatusBadge status={l.status} /></td>
                          <td>{l.tl_reviewed_at ? `✅ ${fmt(l.tl_reviewed_at)} by ${l.tl_reviewer?.full_name || 'TL'}` : '⏳ Pending TL'}</td>
                          <td>{l.tl_note || '—'}</td>
                          <td>
                            <button
                              className="ess-btn primary sm"
                              onClick={() => openModal({ type: 'leave', item: l })}
                            >
                              HR Review →
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {/* Permission / OD */}
            {tab === 'perm' && (
              permRecords.length === 0 ? (
                <div className="ess-empty"><CheckCircle2 size={40} color="#10b981" /><p>No pending Permission/OD reviews.</p></div>
              ) : (
                <div className="ess-table-wrap">
                  <table className="ess-table">
                    <thead><tr>
                      <th>Employee</th><th>Type</th><th>Day Type</th><th>From</th><th>To</th><th>Applied Date &amp; Time</th><th>From Time</th><th>To Time</th><th>TL Action</th><th>Action</th>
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
                          <td>{r.tl_action ? `✔ ${r.tl_action}` : (r.status === 'APPROVED' ? '✅ Approved' : '—')}</td>
                          <td><button className="ess-btn primary sm" onClick={() => openModal({ type: 'perm', item: r })}>HR Review →</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {/* Attendance */}
            {tab === 'att' && (
              attRecords.length === 0 ? (
                <div className="ess-empty"><CheckCircle2 size={40} color="#10b981" /><p>No pending attendance reviews.</p></div>
              ) : (
                <div className="ess-table-wrap">
                  <table className="ess-table">
                    <thead><tr>
                      <th>Employee</th><th>Date</th><th>Applied Date &amp; Time</th><th>Shift</th><th>In / Out</th><th>Att Status</th><th>TL Action</th><th>Action</th>
                    </tr></thead>
                    <tbody>
                      {attRecords.map(r => (
                        <tr key={r.id}>
                          <td><strong>{r.employee?.full_name}</strong><div style={{ fontSize: 11, color: '#64748b' }}>{r.employee?.department || '—'}</div></td>
                          <td>{fmt(r.att_date)}</td>
                          <td style={{ whiteSpace: 'nowrap' }}><strong style={{ fontSize: 12, color: '#1e293b' }}>{fmtDateTime(r.created_at)}</strong></td>
                          <td>{r.shift}</td>
                          <td>{r.shift_in || '—'} → {r.shift_out || '—'}</td>
                          <td><span className={`ess-att-chip ${r.att_status?.toLowerCase()}`}>{r.att_status}</span></td>
                          <td>{r.tl_action ? `✔ ${r.tl_action}` : (r.status === 'APPROVED' ? '✅ Approved' : '—')}</td>
                          <td><button className="ess-btn primary sm" onClick={() => openModal({ type: 'att', item: r })}>HR Review →</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {/* All Leave Requests */}
            {tab === 'all' && (
              allLeaves.length === 0 ? (
                <div className="ess-empty">No leave records found.</div>
              ) : (
                <div className="ess-table-wrap">
                  <table className="ess-table">
                    <thead><tr>
                      <th>Employee</th><th>Type</th><th>Subject</th><th>Dates</th><th>Applied Date &amp; Time</th><th>Doc</th><th>Status</th>
                    </tr></thead>
                    <tbody>
                      {allLeaves.map(l => (
                        <tr key={l.id}>
                          <td><strong>{l.employee?.full_name}</strong><div style={{ fontSize: 11, color: '#64748b' }}>{l.employee?.department || '—'}</div></td>
                          <td><span className="ess-type-chip">{l.leave_type}</span></td>
                          <td>{l.subject}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <div>{fmt(l.from_date)} → {fmt(l.to_date)}</div>
                            <div style={{ fontSize: 11, color: '#6366f1', marginTop: 2 }}>🕒 Applied: {fmtDateTime(l.created_at)}</div>
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}><strong style={{ fontSize: 12, color: '#1e293b' }}>{fmtDateTime(l.created_at)}</strong></td>
                          <td><LeaveDocumentBadge url={l.document_url} /></td>
                          <td><StatusBadge status={l.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {/* Attendance Overview Pie */}
            {tab === 'muster' && (
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: '#1e293b', marginBottom: 14 }}>
                  Company Monthly Attendance Overview — {thisMonth}
                </h3>
                <div className="ess-chart-card" style={{ maxWidth: 520, background: '#fff', padding: 20, borderRadius: 12, border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,.04)' }}>
                  <TeamPieChart records={musterRecords} />
                </div>
              </div>
            )}

            {/* Employees & Teams */}
            {tab === 'employees' && <EmployeesManager />}

            {/* My Requests (HR's own applications, reviewed by Admin) */}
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
                  As HR personnel, your personal requests are submitted directly for <strong>Admin Approval</strong>.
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
          </>
        )}
      </div>

      {/* Review Modals */}
      {modal?.type === 'leave' && (
        <ActionModal
          title={`HR Review Leave — ${modal.item.employee?.full_name}`}
          documentUrl={modal.item.document_url}
          apiUrl={`/api/leave/${modal.item.id}/hr-action`}
          details={[
            { label: 'Applied At', value: fmtDateTime(modal.item.created_at) },
            { label: 'Leave Type', value: modal.item.leave_type },
            { label: 'From', value: fmt(modal.item.from_date) },
            { label: 'To', value: fmt(modal.item.to_date) },
            { label: 'Subject', value: modal.item.subject },
            { label: 'Reason', value: modal.item.reason },
            { label: 'TL Approved', value: modal.item.tl_reviewed_at ? `✅ ${fmt(modal.item.tl_reviewed_at)}` : '—' },
            { label: 'TL Note', value: modal.item.tl_note || '—' },
          ]}
          onClose={() => setModal(null)}
          onDone={() => { setModal(null); load(); }}
        />
      )}
      {modal?.type === 'perm' && (
        <ActionModal
          title={`HR Review Permission/OD — ${modal.item.employee?.full_name}`}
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
          title={`HR Review Attendance — ${modal.item.employee?.full_name}`}
          apiUrl={`/api/leave/attendance/${modal.item.id}/action`}
          details={[
            { label: 'Date', value: fmt(modal.item.att_date) },
            { label: 'Shift', value: modal.item.shift },
            { label: 'In / Out', value: `${modal.item.shift_in || '—'} → ${modal.item.shift_out || '—'}` },
            { label: 'Att Status', value: modal.item.att_status },
            { label: 'Reason', value: modal.item.reason },
          ]}
          onClose={() => setModal(null)}
          onDone={() => { setModal(null); load(); }}
        />
      )}

      {/* HR Self-Service Modals */}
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

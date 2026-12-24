'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { Calendar, Search, RefreshCw, Users, CheckCircle2, XCircle, Clock, Briefcase, FileText } from 'lucide-react';
import { LEAVE_ROLE_LABELS } from '@/lib/leave-roles';

function getTodayIST() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

const ATT_STATUS_META = {
  PRESENT:  { label: 'Present',   color: '#10b981', bg: '#d1fae5' },
  HALF_DAY: { label: 'Half Day',  color: '#f59e0b', bg: '#fef3c7' },
  ABSENT:   { label: 'Absent',    color: '#ef4444', bg: '#fee2e2' },
  ON_LEAVE: { label: 'On Leave',  color: '#6366f1', bg: '#e0e7ff' },
  WEEK_OFF: { label: 'Week Off',  color: '#64748b', bg: '#f1f5f9' },
};

const APPROVAL_META = {
  PENDING_TL:    { label: 'Waiting TL',    color: '#d97706', bg: '#fef3c7' },
  PENDING_HR:    { label: 'Waiting HR',    color: '#2563eb', bg: '#dbeafe' },
  PENDING_ADMIN: { label: 'Waiting Admin', color: '#7c3aed', bg: '#ede9fe' },
  APPROVED:      { label: 'Approved',      color: '#059669', bg: '#d1fae5' },
  REJECTED:      { label: 'Rejected',      color: '#dc2626', bg: '#fee2e2' },
};

function DailyPieChart({ summary }) {
  const items = [
    { label: 'Present',  value: summary.present || 0,  color: '#10b981' },
    { label: 'Half Day', value: summary.half_day || 0, color: '#f59e0b' },
    { label: 'Absent',   value: summary.absent || 0,   color: '#ef4444' },
    { label: 'On Leave', value: summary.on_leave || 0, color: '#6366f1' },
    { label: 'Week Off', value: summary.week_off || 0, color: '#94a3b8' },
  ];
  const total = items.reduce((s, d) => s + d.value, 0);

  if (total === 0) {
    return (
      <div className="ess-pie-wrap">
        <svg width={160} height={160} viewBox="0 0 160 160">
          <circle cx={80} cy={80} r={60} fill="none" stroke="#e2e8f0" strokeWidth={28} />
        </svg>
        <div className="ess-pie-legend">
          {items.map((d) => (
            <div key={d.label} className="ess-pie-legend-item">
              <span style={{ background: d.color }} />
              {d.label} (0)
            </div>
          ))}
        </div>
      </div>
    );
  }

  const r = 60, cx = 80, cy = 80, circ = 2 * Math.PI * r;
  let offset = 0;
  const slices = items
    .filter((d) => d.value > 0)
    .map((d) => {
      const pct = d.value / total;
      const dash = pct * circ;
      const slice = { ...d, dash, offset };
      offset += dash;
      return slice;
    });

  return (
    <div className="ess-pie-wrap">
      <svg width={160} height={160} viewBox="0 0 160 160" style={{ transform: 'rotate(-90deg)', flexShrink: 0 }}>
        {slices.map((s) => (
          <circle
            key={s.label}
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={s.color}
            strokeWidth={28}
            strokeDasharray={`${s.dash} ${circ - s.dash}`}
            strokeDashoffset={-s.offset}
          />
        ))}
      </svg>
      <div className="ess-pie-legend">
        {items.map((d) => {
          const pct = total > 0 ? Math.round((d.value / total) * 100) : 0;
          return (
            <div key={d.label} className="ess-pie-legend-item">
              <span style={{ background: d.color }} />
              {d.label}: <strong>{d.value}</strong> ({pct}%)
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function AdminAttendanceOverview() {
  const todayIST = getTodayIST();
  const [selectedDate, setSelectedDate] = useState(todayIST);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [teamFilter, setTeamFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [data, setData] = useState({ date: todayIST, summary: { total: 0, present: 0, half_day: 0, absent: 0, week_off: 0, on_leave: 0, permission: 0, od: 0 }, employees: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (dateStr) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/leave/attendance/overview?date=${encodeURIComponent(dateStr)}`, { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to load daily attendance.');
        return;
      }
      setData(json);
    } catch {
      setError('Network error loading attendance overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(selectedDate);
  }, [selectedDate, load]);

  const teams = useMemo(() => {
    const set = new Set();
    let hasUnassigned = false;
    for (const row of data.employees || []) {
      const t = (row.employee?.team_name || '').trim();
      if (t && t !== '—' && t !== 'None') {
        set.add(t);
      } else {
        hasUnassigned = true;
      }
    }
    const list = Array.from(set).sort();
    if (hasUnassigned) list.push('__UNASSIGNED__');
    return list;
  }, [data.employees]);

  const departments = useMemo(() => {
    const set = new Set();
    for (const row of data.employees || []) {
      if (row.employee?.department && row.employee.department !== '—') {
        set.add(row.employee.department);
      }
    }
    return Array.from(set).sort();
  }, [data.employees]);

  const scopedEmployees = useMemo(() => {
    return (data.employees || []).filter((row) => {
      if (teamFilter !== 'ALL') {
        const t = (row.employee?.team_name || '').trim();
        if (teamFilter === '__UNASSIGNED__') {
          if (t && t !== '—' && t !== 'None') return false;
        } else if (t !== teamFilter) {
          return false;
        }
      }
      if (deptFilter !== 'ALL' && row.employee?.department !== deptFilter) return false;
      return true;
    });
  }, [data.employees, teamFilter, deptFilter]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedEmployees.filter((row) => {
      if (statusFilter === 'PRESENT' && row.effective_status !== 'PRESENT') return false;
      if (statusFilter === 'ABSENT' && row.effective_status !== 'ABSENT') return false;
      if (statusFilter === 'HALF_DAY' && row.effective_status !== 'HALF_DAY') return false;
      if (statusFilter === 'ON_LEAVE' && row.effective_status !== 'ON_LEAVE') return false;
      if (statusFilter === 'WEEK_OFF' && row.effective_status !== 'WEEK_OFF') return false;
      if (statusFilter === 'PERMISSION' && !row.has_permission) return false;
      if (statusFilter === 'OD' && !row.has_od) return false;

      if (q) {
        const haystack = [
          row.employee?.full_name,
          row.employee?.email,
          row.employee?.department,
          row.employee?.team_name,
          LEAVE_ROLE_LABELS[row.employee?.emp_role] || row.employee?.emp_role,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [scopedEmployees, statusFilter, search]);

  const s = useMemo(() => {
    if (teamFilter === 'ALL' && deptFilter === 'ALL' && data.summary) {
      return data.summary;
    }
    const summary = {
      total: scopedEmployees.length,
      present: 0,
      half_day: 0,
      absent: 0,
      week_off: 0,
      on_leave: 0,
      permission: 0,
      od: 0,
    };
    for (const row of scopedEmployees) {
      if (row.effective_status === 'PRESENT') summary.present += 1;
      else if (row.effective_status === 'HALF_DAY') summary.half_day += 1;
      else if (row.effective_status === 'WEEK_OFF') summary.week_off += 1;
      else if (row.effective_status === 'ON_LEAVE') summary.on_leave += 1;
      else summary.absent += 1;
      if (row.has_permission) summary.permission += 1;
      if (row.has_od) summary.od += 1;
    }
    return summary;
  }, [teamFilter, deptFilter, data.summary, scopedEmployees]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Top Filter Bar */}
      <div
        style={{
          background: '#fff',
          borderRadius: 12,
          padding: '16px 20px',
          boxShadow: '0 1px 4px rgba(0,0,0,.07)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>
            Daily Attendance Overview — {selectedDate}
            {teamFilter !== 'ALL'
              ? ` · ${teamFilter === '__UNASSIGNED__' ? 'Unassigned Team' : teamFilter}`
              : ''}
          </h3>
          <p style={{ margin: '2px 0 0', fontSize: 12, color: '#64748b' }}>
            Select any date and team to inspect daily attendance, permissions, OD, and leave status per employee.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 8, padding: '6px 10px', fontSize: 13 }}>
            <Calendar size={15} color="#475569" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              style={{ border: 'none', background: 'transparent', fontSize: 13, fontWeight: 600, color: '#1e293b', outline: 'none' }}
            />
          </label>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 8, padding: '6px 10px', fontSize: 13 }}>
            <Users size={15} color="#475569" />
            <select
              aria-label="Filter by team"
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              style={{ border: 'none', background: 'transparent', fontSize: 13, fontWeight: 600, color: '#1e293b', outline: 'none', cursor: 'pointer' }}
            >
              <option value="ALL">All Teams</option>
              {teams.map((t) => (
                <option key={t} value={t}>
                  {t === '__UNASSIGNED__' ? 'Unassigned' : t}
                </option>
              ))}
            </select>
          </label>

          {selectedDate !== todayIST && (
            <button
              type="button"
              className="ess-btn secondary sm"
              onClick={() => setSelectedDate(todayIST)}
            >
              Today
            </button>
          )}

          <button
            type="button"
            className="ess-btn secondary sm"
            onClick={() => load(selectedDate)}
            disabled={loading}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
        </div>
      </div>

      {error && <div className="ess-error">{error}</div>}

      {/* Daily Pie Chart + KPI Summary Cards */}
      <div className="ess-dashboard-row" style={{ alignItems: 'stretch' }}>
        <div className="ess-chart-card" style={{ margin: 0 }}>
          <div className="ess-chart-header">
            <span>Daily Attendance Breakdown</span>
            <span style={{ fontSize: 12, color: '#64748b', fontWeight: 500 }}>{selectedDate}</span>
          </div>
          {loading ? <div className="ess-loading">Loading…</div> : <DailyPieChart summary={s} />}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))',
            gap: 12,
            flex: 1,
          }}
        >
          {[
            { key: 'ALL',        label: 'Total Staff',   value: s.total || 0,      color: '#0f172a', icon: Users },
            { key: 'PRESENT',    label: 'Present',       value: s.present || 0,    color: '#10b981', icon: CheckCircle2 },
            { key: 'ABSENT',     label: 'Absent',        value: s.absent || 0,     color: '#ef4444', icon: XCircle },
            { key: 'HALF_DAY',   label: 'Half Day',      value: s.half_day || 0,   color: '#f59e0b', icon: Clock },
            { key: 'PERMISSION', label: 'Permission',    value: s.permission || 0, color: '#0284c7', icon: Clock },
            { key: 'OD',         label: 'On Duty (OD)',  value: s.od || 0,         color: '#7c3aed', icon: Briefcase },
            { key: 'ON_LEAVE',   label: 'On Leave',      value: s.on_leave || 0,   color: '#6366f1', icon: FileText },
          ].map((card) => {
            const Icon = card.icon;
            const active = statusFilter === card.key;
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => setStatusFilter(card.key)}
                className="ess-stat-card"
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  border: active ? `2px solid ${card.color}` : '1px solid #e2e8f0',
                  background: active ? '#f8fafc' : '#fff',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span className="ess-stat-label" style={{ margin: 0 }}>{card.label}</span>
                  <Icon size={16} color={card.color} />
                </div>
                <div className="ess-stat-value" style={{ color: card.color, fontSize: 24 }}>{card.value}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter Pills + Search + Department */}
      <div
        style={{
          background: '#fff',
          borderRadius: 12,
          padding: '14px 18px',
          boxShadow: '0 1px 4px rgba(0,0,0,.07)',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {[
              { key: 'ALL', label: `All (${s.total || 0})` },
              { key: 'PRESENT', label: `Present (${s.present || 0})` },
              { key: 'ABSENT', label: `Absent (${s.absent || 0})` },
              { key: 'HALF_DAY', label: `Half Day (${s.half_day || 0})` },
              { key: 'PERMISSION', label: `Permission (${s.permission || 0})` },
              { key: 'OD', label: `OD (${s.od || 0})` },
              { key: 'ON_LEAVE', label: `On Leave (${s.on_leave || 0})` },
            ].map((pill) => (
              <button
                key={pill.key}
                type="button"
                onClick={() => setStatusFilter(pill.key)}
                style={{
                  padding: '5px 12px',
                  borderRadius: 20,
                  fontSize: 12,
                  fontWeight: 600,
                  border: statusFilter === pill.key ? '1px solid #4f46e5' : '1px solid #e2e8f0',
                  background: statusFilter === pill.key ? '#4f46e5' : '#f8fafc',
                  color: statusFilter === pill.key ? '#fff' : '#475569',
                  cursor: 'pointer',
                }}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
              <Search size={14} color="#64748b" style={{ position: 'absolute', left: 10 }} />
              <input
                type="text"
                placeholder="Search name, email, team…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{
                  padding: '6px 10px 6px 30px',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  fontSize: 13,
                  minWidth: 210,
                }}
              />
            </div>

            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              style={{
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                fontSize: 13,
                background: '#fff',
              }}
            >
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Employee-by-Employee Table */}
        {loading ? (
          <div className="ess-loading">Loading employee attendance list…</div>
        ) : filteredEmployees.length === 0 ? (
          <div className="ess-empty">No employees match the selected filters for {selectedDate}.</div>
        ) : (
          <div className="ess-table-wrap">
            <table className="ess-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Role</th>
                  <th>Team &amp; Department</th>
                  <th>Status</th>
                  <th>Check-In / Out</th>
                  <th>Permission / OD / Leave</th>
                  <th>Approval</th>
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.map((row) => {
                  const emp = row.employee;
                  const meta = ATT_STATUS_META[row.effective_status] || ATT_STATUS_META.ABSENT;
                  const att = row.attendance;
                  const approvalMeta = att?.status ? APPROVAL_META[att.status] : null;

                  return (
                    <tr key={emp.id}>
                      <td>
                        <strong style={{ color: '#0f172a', display: 'block' }}>{emp.full_name}</strong>
                        <small style={{ color: '#64748b' }}>{emp.email}</small>
                      </td>
                      <td>{LEAVE_ROLE_LABELS[emp.emp_role] || emp.emp_role}</td>
                      <td>
                        <div style={{ fontWeight: 600, color: '#334155', fontSize: 13 }}>{emp.department}</div>
                        <small style={{ color: '#64748b' }}>
                          Team: {emp.team_name}
                          {emp.team_leader && emp.team_leader !== '—' ? ` · TL: ${emp.team_leader}` : ''}
                        </small>
                      </td>
                      <td>
                        <span
                          style={{
                            background: meta.bg,
                            color: meta.color,
                            padding: '3px 10px',
                            borderRadius: 20,
                            fontSize: 12,
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td>
                        {att ? (
                          <div>
                            <span style={{ fontWeight: 600, color: '#1e293b' }}>
                              {att.shift_in || '—'} → {att.shift_out || 'Active'}
                            </span>
                            <div style={{ fontSize: 11, color: '#64748b' }}>{att.shift || 'GENERAL'}</div>
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>Not checked in</span>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {row.permissions?.map((p) => (
                            <span
                              key={p.id}
                              style={{
                                display: 'inline-block',
                                background: p.od_type === 'ON_DUTY' ? '#ede9fe' : '#e0f2fe',
                                color: p.od_type === 'ON_DUTY' ? '#6d28d9' : '#0369a1',
                                padding: '2px 8px',
                                borderRadius: 6,
                                fontSize: 11,
                                fontWeight: 600,
                              }}
                            >
                              {p.od_type === 'ON_DUTY' ? 'OD' : 'Permission'}
                              {p.from_time && p.to_time ? ` (${p.from_time}–${p.to_time})` : ` (${p.day_type})`}
                            </span>
                          ))}
                          {row.leave && (
                            <span
                              style={{
                                display: 'inline-block',
                                background: '#eef2ff',
                                color: '#4338ca',
                                padding: '2px 8px',
                                borderRadius: 6,
                                fontSize: 11,
                                fontWeight: 600,
                              }}
                            >
                              {row.leave.leave_type} Leave: {row.leave.subject}
                            </span>
                          )}
                          {(!row.permissions || row.permissions.length === 0) && !row.leave && (
                            <span style={{ color: '#94a3b8' }}>—</span>
                          )}
                        </div>
                      </td>
                      <td>
                        {approvalMeta ? (
                          <span
                            style={{
                              background: approvalMeta.bg,
                              color: approvalMeta.color,
                              padding: '2px 9px',
                              borderRadius: 20,
                              fontSize: 11,
                              fontWeight: 600,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {approvalMeta.label}
                          </span>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

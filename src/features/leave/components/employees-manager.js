'use client';
import { useState, useEffect, useCallback } from 'react';
import { UserPlus, Users, Edit3, Trash2, X, Check } from 'lucide-react';
import {
  LEAVE_ROLES as ROLES,
  LEGACY_LEAVE_ROLES as LEGACY_ROLES,
  LEAVE_DEPARTMENTS as DEPARTMENTS,
  EMPLOYEE_TEAMS as TEAMS,
  TL_ROLES,
  MANAGER_ROLES,
} from '@/lib/leave-roles';

export default function EmployeesManager() {
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [editingEmp, setEditingEmp] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    empRole: 'TRAINING_INTERN',
    department: '',
    teamName: 'None',
  });
  const [editForm, setEditForm] = useState({
    id: '',
    fullName: '',
    email: '',
    empRole: '',
    department: '',
    teamName: 'None',
    status: 'ACTIVE',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/leave/employees', { cache: 'no-store' });
      if (r.ok) {
        const d = await r.json();
        setEmployees(d.employees || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function addEmployee(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setActionError('');
    setNotice('');
    try {
      const res = await fetch('/api/leave/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to add employee.');
        setBusy(false);
        return;
      }
      setAdding(false);
      setNotice(
        `Added ${data.employee?.full_name || form.fullName}. They can sign in directly with Google using ${data.employee?.email || form.email}.`,
      );
      setForm({
        fullName: '',
        email: '',
        empRole: 'TRAINING_INTERN',
        department: '',
        teamName: 'None',
      });
      load();
    } catch {
      setError('Network error.');
    } finally {
      setBusy(false);
    }
  }

  async function updateEmployee(id, patch) {
    setActionError('');
    setNotice('');
    try {
      const res = await fetch(`/api/leave/employees/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(data.error || 'Failed to update employee.');
        return false;
      }
      load();
      return true;
    } catch {
      setActionError('Network error while updating employee.');
      return false;
    }
  }

  function startEdit(emp) {
    setEditingEmp(emp);
    setEditForm({
      id: emp.id,
      fullName: emp.full_name || '',
      email: emp.email || '',
      empRole: emp.emp_role || 'EMPLOYEE',
      department: emp.department || '',
      teamName: emp.team_name || emp.phone || 'None',
      status: emp.status || 'ACTIVE',
    });
    setError('');
  }

  async function saveEdit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const ok = await updateEmployee(editForm.id, {
      fullName: editForm.fullName,
      email: editForm.email,
      empRole: editForm.empRole,
      department: editForm.department,
      teamName: editForm.teamName,
      status: editForm.status,
    });
    setBusy(false);
    if (ok) {
      setNotice(`Updated employee ${editForm.fullName} successfully.`);
      setEditingEmp(null);
    } else {
      setError('Failed to update employee.');
    }
  }

  async function deleteEmployee(emp) {
    if (!window.confirm(`Are you sure you want to delete ${emp.full_name} (${emp.email})? This action cannot be undone.`)) {
      return;
    }
    setDeletingId(emp.id);
    setActionError('');
    setNotice('');
    try {
      const res = await fetch(`/api/leave/employees/${emp.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(data.error || 'Failed to delete employee.');
      } else {
        setNotice(data.message || `Deleted ${emp.full_name}.`);
        load();
      }
    } catch {
      setActionError('Network error while deleting employee.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <p style={{ color: '#64748b', margin: 0, fontSize: 14 }}>
          Manage employees with their Department, Role, Team, and Status. Active employees can sign in
          directly with Google.
        </p>
        <button className="leave-btn primary sm" onClick={() => setAdding(true)}>
          <UserPlus size={15} /> Add Employee
        </button>
      </div>

      {notice && (
        <div
          role="status"
          style={{
            marginBottom: 14,
            padding: '10px 14px',
            borderRadius: 8,
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#065f46',
            fontSize: 13,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>{notice}</span>
          <button
            onClick={() => setNotice('')}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#065f46' }}
          >
            ✕
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          style={{
            marginBottom: 14,
            padding: '10px 14px',
            borderRadius: 8,
            background: '#fef2f2',
            border: '1px solid #fca5a5',
            color: '#991b1b',
            fontSize: 13,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>{actionError}</span>
          <button
            onClick={() => setActionError('')}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#991b1b' }}
          >
            ✕
          </button>
        </div>
      )}

      {loading ? (
        <div className="leave-loading">Loading employees…</div>
      ) : employees.length === 0 ? (
        <div className="leave-empty">
          <Users size={40} color="#cbd5e1" />
          <p>No employees added yet.</p>
        </div>
      ) : (
        <div className="leave-table-wrap">
          <table className="leave-table">
            <thead>
              <tr>
                <th>Name &amp; Email</th>
                <th>Department</th>
                <th>Role</th>
                <th>Team Name</th>
                <th>Status</th>
                <th>Login</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {employees.map(emp => {
                const isAllowed = emp.status === 'ACTIVE';
                const currentTeam = emp.team_name || emp.phone || 'None';
                return (
                  <tr key={emp.id}>
                    <td>
                      <strong>{emp.full_name}</strong>
                      <br />
                      <small style={{ color: '#64748b' }}>{emp.email}</small>
                    </td>
                    <td>
                      <select
                        value={emp.department || ''}
                        onChange={e => updateEmployee(emp.id, { department: e.target.value })}
                        style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, background: '#fff' }}
                      >
                        <option value="">No department</option>
                        {emp.department && !DEPARTMENTS.includes(emp.department) && (
                          <option value={emp.department}>{emp.department}</option>
                        )}
                        {DEPARTMENTS.map(d => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        value={emp.emp_role}
                        onChange={e => updateEmployee(emp.id, { empRole: e.target.value })}
                        style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, background: '#fff' }}
                      >
                        {LEGACY_ROLES[emp.emp_role] && (
                          <option value={emp.emp_role}>{LEGACY_ROLES[emp.emp_role]}</option>
                        )}
                        {ROLES.map(r => (
                          <option key={r.value} value={r.value}>{r.label}</option>
                        ))}
                        {!LEGACY_ROLES[emp.emp_role] && (
                          <option value="ADMIN">Admin (Full Access)</option>
                        )}
                      </select>
                    </td>
                    <td>
                      <select
                        value={currentTeam}
                        onChange={e => updateEmployee(emp.id, { teamName: e.target.value })}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 8,
                          border: '1.5px solid #6366f1',
                          background: '#f5f3ff',
                          color: '#312e81',
                          fontSize: 13,
                          fontWeight: 600,
                        }}
                      >
                        {TEAMS.map(team => (
                          <option key={team} value={team}>{team}</option>
                        ))}
                        {!TEAMS.includes(currentTeam) && currentTeam !== 'None' && (
                          <option value={currentTeam}>{currentTeam}</option>
                        )}
                      </select>
                    </td>
                    <td>
                      <select
                        value={emp.status}
                        onChange={e => updateEmployee(emp.id, { status: e.target.value })}
                        style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, background: '#fff' }}
                      >
                        <option value="ACTIVE">Active</option>
                        <option value="INACTIVE">Inactive</option>
                      </select>
                    </td>
                    <td>
                      <span
                        style={{
                          fontSize: 12,
                          padding: '4px 12px',
                          borderRadius: 999,
                          background: isAllowed ? '#dcfce7' : '#fee2e2',
                          color: isAllowed ? '#166534' : '#991b1b',
                          fontWeight: 700,
                          display: 'inline-block',
                        }}
                      >
                        {isAllowed ? 'Allowed' : 'Blocked'}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => startEdit(emp)}
                          className="leave-btn sm secondary"
                          title="Edit Employee"
                          style={{ padding: '5px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          <Edit3 size={13} /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteEmployee(emp)}
                          disabled={deletingId === emp.id}
                          className="leave-btn sm"
                          title="Delete Employee"
                          style={{
                            padding: '5px 10px',
                            fontSize: 12,
                            background: '#fee2e2',
                            color: '#991b1b',
                            border: '1px solid #fecaca',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            cursor: deletingId === emp.id ? 'not-allowed' : 'pointer',
                          }}
                        >
                          <Trash2 size={13} /> {deletingId === emp.id ? '…' : 'Delete'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Add Employee Modal ── */}
      {adding && (
        <div
          className="leave-modal-overlay"
          onClick={e => e.target === e.currentTarget && setAdding(false)}
        >
          <div className="leave-modal">
            <div className="leave-modal-header">
              <h2>Add Employee</h2>
              <button type="button" className="leave-modal-close" onClick={() => setAdding(false)}>
                ✕
              </button>
            </div>
            <form onSubmit={addEmployee} className="leave-form">
              <label className="leave-field">
                <span>Full Name</span>
                <input
                  type="text"
                  required
                  value={form.fullName}
                  onChange={e => setForm(f => ({ ...f, fullName: e.target.value }))}
                  placeholder="Ravi Kumar"
                />
              </label>
              <label className="leave-field">
                <span>Company / Google Email</span>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                  placeholder="ravi@gmail.com"
                />
              </label>
              <div className="leave-field-row">
                <label className="leave-field">
                  <span>Role</span>
                  <select
                    value={form.empRole}
                    onChange={e => setForm(f => ({ ...f, empRole: e.target.value }))}
                  >
                    {ROLES.map(r => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                    <option value="ADMIN">Admin (Full Access)</option>
                  </select>
                </label>
                <label className="leave-field">
                  <span>Department</span>
                  <select
                    value={form.department}
                    onChange={e => setForm(f => ({ ...f, department: e.target.value }))}
                  >
                    <option value="">Select Department…</option>
                    {DEPARTMENTS.map(d => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="leave-field">
                <span>Team Name</span>
                <select
                  value={form.teamName}
                  onChange={e => setForm(f => ({ ...f, teamName: e.target.value }))}
                >
                  {TEAMS.map(team => (
                    <option key={team} value={team}>{team}</option>
                  ))}
                </select>
              </label>
              <p style={{ margin: '0 0 12px', fontSize: 12.5, color: '#64748b', lineHeight: 1.5 }}>
                Once added, the employee can sign in directly with <strong>Continue with Google</strong> using
                their registered email.
              </p>
              {error && (
                <p className="leave-error" role="alert">{error}</p>
              )}
              <div className="leave-form-actions">
                <button
                  type="button"
                  className="leave-btn secondary"
                  onClick={() => setAdding(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="leave-btn primary" disabled={busy}>
                  {busy ? 'Adding…' : 'Add Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Edit Employee Modal ── */}
      {editingEmp && (
        <div
          className="leave-modal-overlay"
          onClick={e => e.target === e.currentTarget && setEditingEmp(null)}
        >
          <div className="leave-modal">
            <div className="leave-modal-header">
              <h2>Edit Employee: {editingEmp.full_name}</h2>
              <button type="button" className="leave-modal-close" onClick={() => setEditingEmp(null)}>
                ✕
              </button>
            </div>
            <form onSubmit={saveEdit} className="leave-form">
              <label className="leave-field">
                <span>Full Name</span>
                <input
                  type="text"
                  required
                  value={editForm.fullName}
                  onChange={e => setEditForm(f => ({ ...f, fullName: e.target.value }))}
                />
              </label>
              <label className="leave-field">
                <span>Company / Google Email</span>
                <input
                  type="email"
                  required
                  value={editForm.email}
                  onChange={e => setEditForm(f => ({ ...f, email: e.target.value }))}
                />
              </label>
              <div className="leave-field-row">
                <label className="leave-field">
                  <span>Role</span>
                  <select
                    value={editForm.empRole}
                    onChange={e => setEditForm(f => ({ ...f, empRole: e.target.value }))}
                  >
                    {ROLES.map(r => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                    <option value="ADMIN">Admin (Full Access)</option>
                  </select>
                </label>
                <label className="leave-field">
                  <span>Department</span>
                  <select
                    value={editForm.department}
                    onChange={e => setEditForm(f => ({ ...f, department: e.target.value }))}
                  >
                    <option value="">Select Department…</option>
                    {DEPARTMENTS.map(d => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="leave-field-row">
                <label className="leave-field">
                  <span>Team Name</span>
                  <select
                    value={editForm.teamName}
                    onChange={e => setEditForm(f => ({ ...f, teamName: e.target.value }))}
                  >
                    {TEAMS.map(team => (
                      <option key={team} value={team}>{team}</option>
                    ))}
                    {!TEAMS.includes(editForm.teamName) && editForm.teamName !== 'None' && (
                      <option value={editForm.teamName}>{editForm.teamName}</option>
                    )}
                  </select>
                </label>
                <label className="leave-field">
                  <span>Status</span>
                  <select
                    value={editForm.status}
                    onChange={e => setEditForm(f => ({ ...f, status: e.target.value }))}
                  >
                    <option value="ACTIVE">Active (Login Allowed)</option>
                    <option value="INACTIVE">Inactive (Login Blocked)</option>
                  </select>
                </label>
              </div>
              {error && (
                <p className="leave-error" role="alert">{error}</p>
              )}
              <div className="leave-form-actions">
                <button
                  type="button"
                  className="leave-btn secondary"
                  onClick={() => setEditingEmp(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="leave-btn primary" disabled={busy}>
                  {busy ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

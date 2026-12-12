'use client';
import { useState, useEffect, useCallback } from 'react';
import {
  UserPlus,
  Users,
  Edit3,
  Trash2,
  Plus,
  Shield,
  Building2,
  Layers,
  Wifi,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import {
  LEGACY_LEAVE_ROLES as LEGACY_ROLES,
  EMPLOYEE_TEAMS as DEFAULT_TEAMS,
  EMPLOYEE_TEAMS as TEAMS,
  LEAVE_DEPARTMENTS as DEFAULT_DEPARTMENTS,
  LEAVE_ROLES as DEFAULT_ROLES,
} from '@/lib/leave-roles';

export default function EmployeesManager() {
  const [activeTab, setActiveTab] = useState('employees'); // 'employees' | 'teams' | 'departments' | 'roles' | 'ips'

  // Data states
  const [employees, setEmployees] = useState([]);
  const [teams, setTeams] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [roles, setRoles] = useState([]);
  const [attendanceIps, setAttendanceIps] = useState([]);
  const [loading, setLoading] = useState(true);

  // Notifications
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);

  // Modals & form states
  const [addingEmp, setAddingEmp] = useState(false);
  const [editingEmp, setEditingEmp] = useState(null);
  const [deletingEmp, setDeletingEmp] = useState(null);

  // Organization settings action modals
  const [dialogState, setDialogState] = useState(null); // { type, action, item, reassignList }

  // Forms
  const [empForm, setEmpForm] = useState({
    fullName: '',
    email: '',
    password: '',
    empRole: 'TRAINING_INTERN',
    department: '',
    teamName: 'None',
  });

  const [editForm, setEditForm] = useState({
    id: '',
    fullName: '',
    email: '',
    password: '',
    empRole: '',
    department: '',
    teamName: 'None',
    status: 'ACTIVE',
  });

  // Simple item form (for Team / Dept / Role / IP)
  const [itemForm, setItemForm] = useState({
    name: '',
    oldName: '',
    reassignTo: 'None',
    ip: '',
    label: '',
    oldIp: '',
    roleValue: '',
    roleLabel: '',
    roleTier: 'EMPLOYEE',
  });

  // Load all data
  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [empRes, setRes] = await Promise.all([
        fetch('/api/leave/employees', { cache: 'no-store' }),
        fetch('/api/leave/settings', { cache: 'no-store' }),
      ]);

      if (empRes.ok) {
        const empData = await empRes.json();
        setEmployees(empData.employees || []);
      }

      if (setRes.ok) {
        const setData = await setRes.json();
        setTeams(setData.teams || DEFAULT_TEAMS.map(t => ({ name: t, count: 0 })));
        setDepartments(setData.departments || DEFAULT_DEPARTMENTS.map(d => ({ name: d, count: 0 })));
        setRoles(setData.roles || DEFAULT_ROLES.map(r => ({ ...r, count: 0 })));
        setAttendanceIps(setData.attendanceIps || []);
      }
    } catch {
      setActionError('Failed to load employee & organization data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // ══════════════════════════════════════════════════════════════════
  // EMPLOYEE HANDLERS
  // ══════════════════════════════════════════════════════════════════
  async function addEmployee(e) {
    e.preventDefault();
    setBusy(true);
    setActionError('');
    setNotice('');
    try {
      const res = await fetch('/api/leave/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(empForm),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error || 'Failed to add employee.');
        return;
      }
      setAddingEmp(false);
      setNotice(`Added employee "${data.employee?.full_name || empForm.fullName}". Email & Password sign-in enabled.`);
      setEmpForm({
        fullName: '',
        email: '',
        password: '',
        empRole: 'TRAINING_INTERN',
        department: '',
        teamName: 'None',
      });
      loadAll();
    } catch {
      setActionError('Network error while adding employee.');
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
      loadAll();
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
      password: '',
      empRole: emp.emp_role || 'EMPLOYEE',
      department: emp.department || '',
      teamName: emp.team_name || emp.phone || 'None',
      status: emp.status || 'ACTIVE',
    });
  }

  async function saveEdit(e) {
    e.preventDefault();
    setBusy(true);
    const ok = await updateEmployee(editForm.id, {
      fullName: editForm.fullName,
      email: editForm.email,
      ...(editForm.password?.trim() ? { password: editForm.password.trim() } : {}),
      empRole: editForm.empRole,
      department: editForm.department,
      teamName: editForm.teamName,
      status: editForm.status,
    });
    setBusy(false);
    if (ok) {
      setNotice(`Updated employee "${editForm.fullName}".`);
      setEditingEmp(null);
    }
  }

  function deleteEmployee(emp) {
    setDeletingEmp(emp);
  }

  async function confirmDeleteEmployee() {
    if (!deletingEmp) return;
    setBusy(true);
    setActionError('');
    setNotice('');
    try {
      const res = await fetch(`/api/leave/employees/${deletingEmp.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(data.error || 'Failed to delete employee.');
      } else {
        setNotice(data.message || `Deleted ${deletingEmp.full_name}.`);
        setDeletingEmp(null);
        loadAll();
      }
    } catch {
      setActionError('Network error while deleting employee.');
    } finally {
      setBusy(false);
    }
  }

  // ══════════════════════════════════════════════════════════════════
  // SETTINGS API CALLER (Team / Dept / Role / IP)
  // ══════════════════════════════════════════════════════════════════
  async function callSettingsApi(payload) {
    setBusy(true);
    setActionError('');
    setNotice('');
    try {
      const res = await fetch('/api/leave/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error || 'Action failed.');
        return null;
      }
      if (data.warning) {
        return data; // Warning with count & reassignment prompt
      }
      setNotice(data.message || 'Success.');
      setDialogState(null);
      loadAll();
      return data;
    } catch {
      setActionError('Network error.');
      return null;
    } finally {
      setBusy(false);
    }
  }

  // Team list for dropdowns
  const fallbackTeams = TEAMS.map(t => t);
  const teamList = teams.length > 0 ? teams.map(t => (typeof t === 'string' ? t : t.name)) : fallbackTeams;
  const deptList = departments.map(d => (typeof d === 'string' ? d : d.name));

  return (
    <div>
      {/* ── Sub Navigation Tabs ── */}
      <div className="ess-subtabs" style={{ display: 'flex', gap: 6, borderBottom: '2px solid #e2e8f0', marginBottom: 20, overflowX: 'auto', flexWrap: 'nowrap', WebkitOverflowScrolling: 'touch' }}>
        <button
          type="button"
          onClick={() => setActiveTab('employees')}
          style={{
            padding: '10px 18px',
            fontSize: 13,
            fontWeight: 700,
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'employees' ? '2.5px solid #6366f1' : '2.5px solid transparent',
            color: activeTab === 'employees' ? '#6366f1' : '#64748b',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexShrink: 0,
            whiteSpace: 'nowrap',
          }}
        >
          <Users size={16} /> Employees ({employees.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('teams')}
          style={{
            padding: '10px 18px',
            fontSize: 13,
            fontWeight: 700,
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'teams' ? '2.5px solid #6366f1' : '2.5px solid transparent',
            color: activeTab === 'teams' ? '#6366f1' : '#64748b',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexShrink: 0,
            whiteSpace: 'nowrap',
          }}
        >
          <Layers size={16} /> Team Names ({teams.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('departments')}
          style={{
            padding: '10px 18px',
            fontSize: 13,
            fontWeight: 700,
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'departments' ? '2.5px solid #6366f1' : '2.5px solid transparent',
            color: activeTab === 'departments' ? '#6366f1' : '#64748b',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexShrink: 0,
            whiteSpace: 'nowrap',
          }}
        >
          <Building2 size={16} /> Departments ({departments.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('roles')}
          style={{
            padding: '10px 18px',
            fontSize: 13,
            fontWeight: 700,
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'roles' ? '2.5px solid #6366f1' : '2.5px solid transparent',
            color: activeTab === 'roles' ? '#6366f1' : '#64748b',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexShrink: 0,
            whiteSpace: 'nowrap',
          }}
        >
          <Shield size={16} /> Roles ({roles.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('ips')}
          style={{
            padding: '10px 18px',
            fontSize: 13,
            fontWeight: 700,
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'ips' ? '2.5px solid #6366f1' : '2.5px solid transparent',
            color: activeTab === 'ips' ? '#6366f1' : '#64748b',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexShrink: 0,
            whiteSpace: 'nowrap',
          }}
        >
          <Wifi size={16} /> Wi-Fi Attendance IPs ({attendanceIps.length})
        </button>
      </div>

      {/* ── Global Alerts ── */}
      {notice && (
        <div
          role="status"
          style={{
            marginBottom: 16,
            padding: '10px 16px',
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
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CheckCircle2 size={16} /> {notice}
          </span>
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
            marginBottom: 16,
            padding: '10px 16px',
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
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={16} /> {actionError}
          </span>
          <button
            onClick={() => setActionError('')}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#991b1b' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB 1: EMPLOYEES
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'employees' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
            <p style={{ color: '#64748b', margin: 0, fontSize: 14 }}>
              Active employees sign in directly with Google. Team names and departments update dynamically.
            </p>
            <button className="leave-btn primary sm" onClick={() => setAddingEmp(true)}>
              <UserPlus size={15} /> Add Employee
            </button>
          </div>

          {loading ? (
            <div className="leave-loading">Loading employees…</div>
          ) : employees.length === 0 ? (
            <div className="leave-empty">
              <Users size={40} color="#cbd5e1" />
              <p>No employees found.</p>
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
                            {deptList.map(d => (
                              <option key={d} value={d}>{d}</option>
                            ))}
                            {emp.department && !deptList.includes(emp.department) && (
                              <option value={emp.department}>{emp.department}</option>
                            )}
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
                            {roles.map(r => (
                              <option key={r.value} value={r.value}>{r.label}</option>
                            ))}
                            {!LEGACY_ROLES[emp.emp_role] && !roles.some(r => r.value === emp.emp_role) && (
                              <option value={emp.emp_role}>{emp.emp_role}</option>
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
                            {teamList.map(team => (
                              <option key={team} value={team}>{team}</option>
                            ))}
                            {!teamList.includes(currentTeam) && (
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
                              onClick={() => setDeletingEmp(emp)}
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
                                cursor: 'pointer',
                              }}
                            >
                              <Trash2 size={13} /> Delete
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
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB 2: TEAMS MANAGEMENT
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'teams' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
            <p style={{ color: '#64748b', margin: 0, fontSize: 14 }}>
              Dynamic team names stored in database. Renaming a team automatically updates all assigned employees.
            </p>
            <button
              className="leave-btn primary sm"
              onClick={() => {
                setItemForm({ name: '', oldName: '', reassignTo: 'None' });
                setDialogState({ type: 'team', action: 'add' });
              }}
            >
              <Plus size={15} /> Add New Team
            </button>
          </div>

          <div className="leave-table-wrap">
            <table className="leave-table">
              <thead>
                <tr>
                  <th>Team Name</th>
                  <th>Assigned Employees</th>
                  <th style={{ width: 160 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {teams.map(t => {
                  const tName = typeof t === 'string' ? t : t.name;
                  const count = typeof t === 'object' ? t.count : 0;
                  const isDefault = tName === 'None';
                  return (
                    <tr key={tName}>
                      <td>
                        <strong style={{ fontSize: 14, color: '#1e293b' }}>{tName}</strong>
                        {isDefault && (
                          <span style={{ marginLeft: 8, fontSize: 11, background: '#f1f5f9', color: '#64748b', padding: '2px 8px', borderRadius: 4 }}>
                            System Default
                          </span>
                        )}
                      </td>
                      <td>
                        <span style={{ fontWeight: 600, color: count > 0 ? '#4338ca' : '#94a3b8' }}>
                          {count} employee(s)
                        </span>
                      </td>
                      <td>
                        {!isDefault && (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="leave-btn sm secondary"
                              onClick={() => {
                                setItemForm({ name: tName, oldName: tName, reassignTo: 'None' });
                                setDialogState({ type: 'team', action: 'edit', item: tName });
                              }}
                            >
                              <Edit3 size={13} /> Edit
                            </button>
                            <button
                              type="button"
                              className="leave-btn sm"
                              style={{ background: '#fee2e2', color: '#991b1b', border: '1px solid #fecaca' }}
                              onClick={async () => {
                                const res = await callSettingsApi({ type: 'team', action: 'delete', name: tName });
                                if (res?.warning) {
                                  // Warning prompt with reassignment
                                  setItemForm({ name: tName, reassignTo: 'None' });
                                  setDialogState({
                                    type: 'team',
                                    action: 'delete_reassign',
                                    item: tName,
                                    count: res.count,
                                    message: res.message,
                                    reassignList: teamList.filter(x => x !== tName),
                                  });
                                }
                              }}
                            >
                              <Trash2 size={13} /> Delete
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB 3: DEPARTMENTS MANAGEMENT
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'departments' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
            <p style={{ color: '#64748b', margin: 0, fontSize: 14 }}>
              Dynamic departments. Renaming a department automatically updates all assigned employees.
            </p>
            <button
              className="leave-btn primary sm"
              onClick={() => {
                setItemForm({ name: '', oldName: '', reassignTo: 'None' });
                setDialogState({ type: 'department', action: 'add' });
              }}
            >
              <Plus size={15} /> Add Department
            </button>
          </div>

          <div className="leave-table-wrap">
            <table className="leave-table">
              <thead>
                <tr>
                  <th>Department Name</th>
                  <th>Assigned Employees</th>
                  <th style={{ width: 160 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {departments.map(d => {
                  const dName = typeof d === 'string' ? d : d.name;
                  const count = typeof d === 'object' ? d.count : 0;
                  return (
                    <tr key={dName}>
                      <td>
                        <strong style={{ fontSize: 14, color: '#1e293b' }}>{dName}</strong>
                      </td>
                      <td>
                        <span style={{ fontWeight: 600, color: count > 0 ? '#4338ca' : '#94a3b8' }}>
                          {count} employee(s)
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="leave-btn sm secondary"
                            onClick={() => {
                              setItemForm({ name: dName, oldName: dName, reassignTo: 'None' });
                              setDialogState({ type: 'department', action: 'edit', item: dName });
                            }}
                          >
                            <Edit3 size={13} /> Edit
                          </button>
                          <button
                            type="button"
                            className="leave-btn sm"
                            style={{ background: '#fee2e2', color: '#991b1b', border: '1px solid #fecaca' }}
                            onClick={async () => {
                              const res = await callSettingsApi({ type: 'department', action: 'delete', name: dName });
                              if (res?.warning) {
                                setItemForm({ name: dName, reassignTo: 'None' });
                                setDialogState({
                                  type: 'department',
                                  action: 'delete_reassign',
                                  item: dName,
                                  count: res.count,
                                  message: res.message,
                                  reassignList: deptList.filter(x => x !== dName),
                                });
                              }
                            }}
                          >
                            <Trash2 size={13} /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB 4: ROLES MANAGEMENT
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'roles' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
            <p style={{ color: '#64748b', margin: 0, fontSize: 14 }}>
              System roles define approval workflows (TL, HR, Manager, Admin) and are protected from deletion.
            </p>
            <button
              className="leave-btn primary sm"
              onClick={() => {
                setItemForm({ roleValue: '', roleLabel: '', roleTier: 'EMPLOYEE' });
                setDialogState({ type: 'role', action: 'add' });
              }}
            >
              <Plus size={15} /> Add Custom Role
            </button>
          </div>

          <div className="leave-table-wrap">
            <table className="leave-table">
              <thead>
                <tr>
                  <th>Role Code</th>
                  <th>Display Label</th>
                  <th>Tier</th>
                  <th>Assigned</th>
                  <th>Status</th>
                  <th style={{ width: 140 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {roles.map(r => (
                  <tr key={r.value}>
                    <td>
                      <code>{r.value}</code>
                    </td>
                    <td>
                      <strong>{r.label}</strong>
                    </td>
                    <td>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 4,
                          background:
                            r.tier === 'ADMIN'
                              ? '#fef3c7'
                              : r.tier === 'MANAGER'
                              ? '#ede9fe'
                              : r.tier === 'HR'
                              ? '#fce7f3'
                              : r.tier === 'TL'
                              ? '#e0e7ff'
                              : '#f1f5f9',
                          color:
                            r.tier === 'ADMIN'
                              ? '#92400e'
                              : r.tier === 'MANAGER'
                              ? '#6d28d9'
                              : r.tier === 'HR'
                              ? '#be185d'
                              : r.tier === 'TL'
                              ? '#3730a3'
                              : '#475569',
                        }}
                      >
                        {r.tier}
                      </span>
                    </td>
                    <td>{r.count || 0}</td>
                    <td>
                      {r.protected ? (
                        <span style={{ fontSize: 11, color: '#059669', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Shield size={12} /> System Protected
                        </span>
                      ) : (
                        <span style={{ fontSize: 11, color: '#64748b' }}>Custom Role</span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="leave-btn sm secondary"
                          onClick={() => {
                            setItemForm({ roleValue: r.value, roleLabel: r.label });
                            setDialogState({ type: 'role', action: 'edit', item: r });
                          }}
                        >
                          <Edit3 size={13} /> Edit
                        </button>
                        {!r.protected && (
                          <button
                            type="button"
                            className="leave-btn sm"
                            style={{ background: '#fee2e2', color: '#991b1b', border: '1px solid #fecaca' }}
                            onClick={async () => {
                              const res = await callSettingsApi({ type: 'role', action: 'delete', value: r.value });
                              if (res?.warning) {
                                setDialogState({
                                  type: 'role',
                                  action: 'delete_reassign',
                                  item: r,
                                  count: res.count,
                                  message: res.message,
                                  reassignList: roles.filter(x => x.value !== r.value).map(x => x.value),
                                });
                              }
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB 5: WI-FI ATTENDANCE IPS
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'ips' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <p style={{ color: '#64748b', margin: 0, fontSize: 14 }}>
                Employees must be connected to one of these Public IP addresses to submit daily attendance.
              </p>
              <small style={{ color: '#94a3b8' }}>
                All other features (Login, Leave Apply, History, Dashboard) work from any network.
              </small>
            </div>
            <button
              className="leave-btn primary sm"
              onClick={() => {
                setItemForm({ ip: '', label: 'Office Wi-Fi' });
                setDialogState({ type: 'attendance_ip', action: 'add' });
              }}
            >
              <Plus size={15} /> Add Allowed IP
            </button>
          </div>

          <div className="leave-table-wrap">
            <table className="leave-table">
              <thead>
                <tr>
                  <th>Static Public IP</th>
                  <th>Network Description / Wi-Fi Label</th>
                  <th style={{ width: 160 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {attendanceIps.map(item => {
                  const ipStr = typeof item === 'string' ? item : item.ip;
                  const label = typeof item === 'object' ? item.label : 'Company Wi-Fi';
                  return (
                    <tr key={ipStr}>
                      <td>
                        <code style={{ fontSize: 14, fontWeight: 700, color: '#1e293b' }}>{ipStr}</code>
                      </td>
                      <td>
                        <span style={{ fontSize: 13, color: '#475569' }}>{label}</span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="leave-btn sm secondary"
                            onClick={() => {
                              setItemForm({ ip: ipStr, oldIp: ipStr, label });
                              setDialogState({ type: 'attendance_ip', action: 'edit', item: ipStr });
                            }}
                          >
                            <Edit3 size={13} /> Edit
                          </button>
                          <button
                            type="button"
                            className="leave-btn sm"
                            style={{ background: '#fee2e2', color: '#991b1b', border: '1px solid #fecaca' }}
                            onClick={async () => {
                              const res = await callSettingsApi({ type: 'attendance_ip', action: 'delete', ip: ipStr });
                              if (res?.warning) {
                                if (window.confirm(res.message)) {
                                  await callSettingsApi({ type: 'attendance_ip', action: 'delete', ip: ipStr, confirmed: true });
                                }
                              }
                            }}
                          >
                            <Trash2 size={13} /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          MODAL: ADD EMPLOYEE
          ══════════════════════════════════════════════════════════════════ */}
      {addingEmp && (
        <div className="leave-modal-overlay" onClick={e => e.target === e.currentTarget && setAddingEmp(false)}>
          <div className="leave-modal">
            <div className="leave-modal-header">
              <h2>Add Employee</h2>
              <button type="button" className="leave-modal-close" onClick={() => setAddingEmp(false)}>✕</button>
            </div>
            <form onSubmit={addEmployee} className="leave-form">
              <label className="leave-field">
                <span>Full Name</span>
                <input
                  type="text"
                  required
                  value={empForm.fullName}
                  onChange={e => setEmpForm(f => ({ ...f, fullName: e.target.value }))}
                  placeholder="Ravi Kumar"
                />
              </label>
              <label className="leave-field">
                <span>Company / Google Email</span>
                <input
                  type="email"
                  required
                  value={empForm.email}
                  onChange={e => setEmpForm(f => ({ ...f, email: e.target.value }))}
                  placeholder="ravi@gmail.com"
                />
              </label>
              <label className="leave-field">
                <span>Login Password</span>
                <input
                  type="password"
                  required
                  minLength={6}
                  maxLength={128}
                  value={empForm.password}
                  onChange={e => setEmpForm(f => ({ ...f, password: e.target.value }))}
                  placeholder="Min 6 characters"
                />
              </label>
              <div className="leave-field-row">
                <label className="leave-field">
                  <span>Role</span>
                  <select
                    value={empForm.empRole}
                    onChange={e => setEmpForm(f => ({ ...f, empRole: e.target.value }))}
                  >
                    {roles.map(r => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                    <option value="ADMIN">Admin (Full Access)</option>
                  </select>
                </label>
                <label className="leave-field">
                  <span>Department</span>
                  <select
                    value={empForm.department}
                    onChange={e => setEmpForm(f => ({ ...f, department: e.target.value }))}
                  >
                    <option value="">Select Department…</option>
                    {deptList.map(d => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="leave-field">
                <span>Team Name</span>
                <select
                  value={empForm.teamName}
                  onChange={e => setEmpForm(f => ({ ...f, teamName: e.target.value }))}
                >
                  {teamList.map(team => (
                    <option key={team} value={team}>{team}</option>
                  ))}
                </select>
              </label>
              <div className="leave-form-actions">
                <button type="button" className="leave-btn secondary" onClick={() => setAddingEmp(false)}>Cancel</button>
                <button type="submit" className="leave-btn primary" disabled={busy}>
                  {busy ? 'Adding…' : 'Add Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          MODAL: EDIT EMPLOYEE
          ══════════════════════════════════════════════════════════════════ */}
      {editingEmp && (
        <div className="leave-modal-overlay" onClick={e => e.target === e.currentTarget && setEditingEmp(null)}>
          <div className="leave-modal">
            <div className="leave-modal-header">
              <h2>Edit Employee: {editingEmp.full_name}</h2>
              <button type="button" className="leave-modal-close" onClick={() => setEditingEmp(null)}>✕</button>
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
              <label className="leave-field">
                <span>New Password (optional)</span>
                <input
                  type="password"
                  minLength={6}
                  maxLength={128}
                  value={editForm.password}
                  onChange={e => setEditForm(f => ({ ...f, password: e.target.value }))}
                  placeholder="Leave blank to keep existing"
                />
              </label>
              <div className="leave-field-row">
                <label className="leave-field">
                  <span>Role</span>
                  <select
                    value={editForm.empRole}
                    onChange={e => setEditForm(f => ({ ...f, empRole: e.target.value }))}
                  >
                    {roles.map(r => (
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
                    {deptList.map(d => (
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
                    {teamList.map(team => (
                      <option key={team} value={team}>{team}</option>
                    ))}
                    {!teamList.includes(editForm.teamName) && editForm.teamName !== 'None' && (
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
              <div className="leave-form-actions">
                <button type="button" className="leave-btn secondary" onClick={() => setEditingEmp(null)}>Cancel</button>
                <button type="submit" className="leave-btn primary" disabled={busy}>
                  {busy ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          MODAL: DELETE EMPLOYEE CONFIRMATION (Soft-delete protection)
          ══════════════════════════════════════════════════════════════════ */}
      {deletingEmp && (
        <div className="leave-modal-overlay" onClick={e => e.target === e.currentTarget && setDeletingEmp(null)}>
          <div className="leave-modal" style={{ maxWidth: 440 }}>
            <div className="leave-modal-header">
              <h2>Confirm Employee Deletion</h2>
              <button type="button" className="leave-modal-close" onClick={() => setDeletingEmp(null)}>✕</button>
            </div>
            <div style={{ padding: '20px 24px' }}>
              <p style={{ margin: '0 0 12px', fontSize: 14, color: '#1e293b' }}>
                Are you sure you want to delete <strong>{deletingEmp.full_name}</strong> ({deletingEmp.email})?
              </p>
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: 12, fontSize: 13, color: '#166534', marginBottom: 20 }}>
                ✓ Safe Deletion: All historical attendance records, approved leaves, and audit logs are safely preserved.
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button type="button" className="leave-btn secondary" onClick={() => setDeletingEmp(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="leave-btn danger"
                  disabled={busy}
                  onClick={confirmDeleteEmployee}
                >
                  {busy ? 'Deleting…' : 'Yes, Delete Employee'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          DYNAMIC SETTINGS MODALS (Add / Edit / Reassign Delete)
          ══════════════════════════════════════════════════════════════════ */}
      {dialogState && (
        <div className="leave-modal-overlay" onClick={e => e.target === e.currentTarget && setDialogState(null)}>
          <div className="leave-modal" style={{ maxWidth: 460 }}>
            <div className="leave-modal-header">
              <h2>
                {dialogState.action === 'add' && `Add New ${dialogState.type === 'team' ? 'Team' : dialogState.type === 'department' ? 'Department' : dialogState.type === 'role' ? 'Role' : 'Allowed IP'}`}
                {dialogState.action === 'edit' && `Edit ${dialogState.type === 'team' ? 'Team' : dialogState.type === 'department' ? 'Department' : dialogState.type === 'role' ? 'Role' : 'Allowed IP'}`}
                {dialogState.action === 'delete_reassign' && `Reassign Employees & Delete`}
              </h2>
              <button type="button" className="leave-modal-close" onClick={() => setDialogState(null)}>✕</button>
            </div>

            <div style={{ padding: '20px 24px' }}>
              {/* Add / Edit Team */}
              {dialogState.type === 'team' && dialogState.action !== 'delete_reassign' && (
                <form
                  onSubmit={e => {
                    e.preventDefault();
                    if (dialogState.action === 'add') {
                      callSettingsApi({ type: 'team', action: 'add', name: itemForm.name });
                    } else {
                      callSettingsApi({ type: 'team', action: 'edit', oldName: itemForm.oldName, newName: itemForm.name });
                    }
                  }}
                  className="leave-form"
                  style={{ padding: 0 }}
                >
                  <label className="leave-field">
                    <span>Team Name</span>
                    <input
                      type="text"
                      required
                      maxLength={20}
                      value={itemForm.name}
                      onChange={e => setItemForm(f => ({ ...f, name: e.target.value }))}
                      placeholder="e.g. Phoenix, Spartans, Titans"
                    />
                  </label>
                  <div className="leave-form-actions">
                    <button type="button" className="leave-btn secondary" onClick={() => setDialogState(null)}>Cancel</button>
                    <button type="submit" className="leave-btn primary" disabled={busy}>
                      {busy ? 'Saving…' : 'Save Team'}
                    </button>
                  </div>
                </form>
              )}

              {/* Add / Edit Department */}
              {dialogState.type === 'department' && dialogState.action !== 'delete_reassign' && (
                <form
                  onSubmit={e => {
                    e.preventDefault();
                    if (dialogState.action === 'add') {
                      callSettingsApi({ type: 'department', action: 'add', name: itemForm.name });
                    } else {
                      callSettingsApi({ type: 'department', action: 'edit', oldName: itemForm.oldName, newName: itemForm.name });
                    }
                  }}
                  className="leave-form"
                  style={{ padding: 0 }}
                >
                  <label className="leave-field">
                    <span>Department Name</span>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={itemForm.name}
                      onChange={e => setItemForm(f => ({ ...f, name: e.target.value }))}
                      placeholder="e.g. Creative Media, QA Engineering"
                    />
                  </label>
                  <div className="leave-form-actions">
                    <button type="button" className="leave-btn secondary" onClick={() => setDialogState(null)}>Cancel</button>
                    <button type="submit" className="leave-btn primary" disabled={busy}>
                      {busy ? 'Saving…' : 'Save Department'}
                    </button>
                  </div>
                </form>
              )}

              {/* Add / Edit Role */}
              {dialogState.type === 'role' && dialogState.action !== 'delete_reassign' && (
                <form
                  onSubmit={e => {
                    e.preventDefault();
                    if (dialogState.action === 'add') {
                      callSettingsApi({
                        type: 'role',
                        action: 'add',
                        value: itemForm.roleValue,
                        label: itemForm.roleLabel,
                        tier: itemForm.roleTier,
                      });
                    } else {
                      callSettingsApi({
                        type: 'role',
                        action: 'edit',
                        value: itemForm.roleValue,
                        label: itemForm.roleLabel,
                      });
                    }
                  }}
                  className="leave-form"
                  style={{ padding: 0 }}
                >
                  {dialogState.action === 'add' ? (
                    <>
                      <label className="leave-field">
                        <span>Role Code (UPPERCASE)</span>
                        <input
                          type="text"
                          required
                          maxLength={20}
                          value={itemForm.roleValue}
                          onChange={e => setItemForm(f => ({ ...f, roleValue: e.target.value.toUpperCase().replace(/\s+/g, '_') }))}
                          placeholder="e.g. TECH_LEAD, DESIGN_LEAD"
                        />
                      </label>
                      <label className="leave-field">
                        <span>Display Label</span>
                        <input
                          type="text"
                          required
                          value={itemForm.roleLabel}
                          onChange={e => setItemForm(f => ({ ...f, roleLabel: e.target.value }))}
                          placeholder="e.g. 24. Tech Lead"
                        />
                      </label>
                      <label className="leave-field">
                        <span>Approval Tier</span>
                        <select
                          value={itemForm.roleTier}
                          onChange={e => setItemForm(f => ({ ...f, roleTier: e.target.value }))}
                        >
                          <option value="EMPLOYEE">Employee (Standard applicant)</option>
                          <option value="TL">Team Leader (1st tier approval)</option>
                          <option value="HR">HR (2nd tier approval)</option>
                          <option value="MANAGER">Manager / Management (Final approval)</option>
                          <option value="ADMIN">Admin (Full administrative control)</option>
                        </select>
                      </label>
                    </>
                  ) : (
                    <label className="leave-field">
                      <span>Display Label for {itemForm.roleValue}</span>
                      <input
                        type="text"
                        required
                        value={itemForm.roleLabel}
                        onChange={e => setItemForm(f => ({ ...f, roleLabel: e.target.value }))}
                      />
                    </label>
                  )}
                  <div className="leave-form-actions">
                    <button type="button" className="leave-btn secondary" onClick={() => setDialogState(null)}>Cancel</button>
                    <button type="submit" className="leave-btn primary" disabled={busy}>
                      {busy ? 'Saving…' : 'Save Role'}
                    </button>
                  </div>
                </form>
              )}

              {/* Add / Edit Attendance IP */}
              {dialogState.type === 'attendance_ip' && (
                <form
                  onSubmit={e => {
                    e.preventDefault();
                    if (dialogState.action === 'add') {
                      callSettingsApi({ type: 'attendance_ip', action: 'add', ip: itemForm.ip, label: itemForm.label });
                    } else {
                      callSettingsApi({
                        type: 'attendance_ip',
                        action: 'edit',
                        oldIp: itemForm.oldIp,
                        newIp: itemForm.ip,
                        label: itemForm.label,
                      });
                    }
                  }}
                  className="leave-form"
                  style={{ padding: 0 }}
                >
                  <label className="leave-field">
                    <span>Static Public IPv4 Address</span>
                    <input
                      type="text"
                      required
                      pattern="^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$"
                      value={itemForm.ip}
                      onChange={e => setItemForm(f => ({ ...f, ip: e.target.value.trim() }))}
                      placeholder="e.g. 103.114.211.213"
                    />
                  </label>
                  <label className="leave-field">
                    <span>Wi-Fi / Location Label</span>
                    <input
                      type="text"
                      required
                      value={itemForm.label}
                      onChange={e => setItemForm(f => ({ ...f, label: e.target.value }))}
                      placeholder="e.g. Headquarters (codeemy_5G)"
                    />
                  </label>
                  <div className="leave-form-actions">
                    <button type="button" className="leave-btn secondary" onClick={() => setDialogState(null)}>Cancel</button>
                    <button type="submit" className="leave-btn primary" disabled={busy}>
                      {busy ? 'Saving…' : 'Save IP'}
                    </button>
                  </div>
                </form>
              )}

              {/* Delete with Reassignment Warning Dialog */}
              {dialogState.action === 'delete_reassign' && (
                <div>
                  <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: 12, marginBottom: 16 }}>
                    <p style={{ margin: 0, fontSize: 13, color: '#92400e', fontWeight: 600 }}>
                      ⚠️ {dialogState.message}
                    </p>
                  </div>
                  <label className="leave-field" style={{ marginBottom: 20 }}>
                    <span>Reassign assigned employees to:</span>
                    <select
                      value={itemForm.reassignTo}
                      onChange={e => setItemForm(f => ({ ...f, reassignTo: e.target.value }))}
                    >
                      <option value="None">None (Unassigned)</option>
                      {dialogState.reassignList?.map(x => (
                        <option key={x} value={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                    <button type="button" className="leave-btn secondary" onClick={() => setDialogState(null)}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="leave-btn danger"
                      disabled={busy}
                      onClick={() => {
                        if (dialogState.type === 'team') {
                          callSettingsApi({
                            type: 'team',
                            action: 'delete',
                            name: itemForm.name,
                            reassignTo: itemForm.reassignTo,
                          });
                        } else if (dialogState.type === 'department') {
                          callSettingsApi({
                            type: 'department',
                            action: 'delete',
                            name: itemForm.name,
                            reassignTo: itemForm.reassignTo,
                          });
                        } else if (dialogState.type === 'role') {
                          callSettingsApi({
                            type: 'role',
                            action: 'delete',
                            value: dialogState.item?.value,
                            reassignTo: itemForm.reassignTo,
                          });
                        }
                      }}
                    >
                      {busy ? 'Reassigning & Deleting…' : 'Confirm Reassign & Delete'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

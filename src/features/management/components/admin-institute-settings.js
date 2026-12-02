'use client';
import { useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, Building2, Globe, Mail, Plus, ShieldCheck, Tag, Trash2, Users } from 'lucide-react';
import { api } from '@/features/database/api';
import { useWorkspace } from '@/features/workspace/context/workspace-context';

export function AdminInstituteProfile() {
  const { actor, go } = useWorkspace();
  const [stats, setStats] = useState({ courses: 0, mentors: 0, students: 0 });

  useEffect(() => {
    Promise.all([
      api('/api/courses').catch(() => ({ courses: [] })),
      api('/api/people').catch(() => ({ users: [] })),
    ]).then(([cRes, pRes]) => {
      const users = pRes.users || [];
      setStats({
        courses: (cRes.courses || []).length,
        mentors: users.filter((u) => u.role === 'MENTOR').length,
        students: users.filter((u) => u.role === 'STUDENT').length,
      });
    });
  }, []);

  return (
    <div className="institute-grid">
      <section className="card institute-card">
        <div className="institute-card-head">
          <span className="institute-icon">
            <Building2 size={22} />
          </span>
          <div>
            <h2>CodeEmy Technologies</h2>
            <p>Primary LMS Organization Profile</p>
          </div>
        </div>
        <div className="institute-rows">
          <div className="institute-row">
            <span><Mail size={15} /> Official Admin Email</span>
            <strong>{actor?.email || 'info.codeemy@gmail.com'}</strong>
          </div>
          <div className="institute-row">
            <span><Globe size={15} /> Portal Domain</span>
            <strong>https://lerno.codeemy.in</strong>
          </div>
          <div className="institute-row">
            <span><ShieldCheck size={15} /> Workspace Mode</span>
            <strong>PostgreSQL + Firebase Auth</strong>
          </div>
        </div>
        <div className="institute-actions">
          <button type="button" className="btn" onClick={() => go('Profile')}>
            Edit Admin Profile
          </button>
          <button type="button" className="btn secondary" onClick={() => go('Manage Users')}>
            Open Manage Users
          </button>
        </div>
      </section>

      <section className="card institute-card">
        <div className="institute-card-head">
          <span className="institute-icon blue">
            <Users size={22} />
          </span>
          <div>
            <h2>Organization Summary</h2>
            <p>Live counts from your database</p>
          </div>
        </div>
        <div className="institute-stat-list">
          <button type="button" className="institute-stat-item" onClick={() => go('Courses')}>
            <span>Total Courses</span>
            <strong>{stats.courses}</strong>
          </button>
          <button type="button" className="institute-stat-item" onClick={() => go('Mentors')}>
            <span>Teachers / Mentors</span>
            <strong>{stats.mentors}</strong>
          </button>
          <button type="button" className="institute-stat-item" onClick={() => go('Students')}>
            <span>Active Students</span>
            <strong>{stats.students}</strong>
          </button>
        </div>
      </section>
    </div>
  );
}

const CORE_ROLES = [
  { id: 'role-student', name: 'Student', type: 'Student', userRoleKey: 'STUDENT', system: true, permissions: 'Courses, Study Materials, Assessments, Projects, Certificates' },
  { id: 'role-teacher', name: 'Teacher', type: 'Teacher', userRoleKey: 'MENTOR', system: true, permissions: 'Assigned Courses, Live Classes, Attendance, Assignments, Feedback' },
  { id: 'role-admin', name: 'Admin', type: 'Admin', userRoleKey: 'ADMIN', system: true, permissions: 'Full Organization, Courses, Users, Roles, Certificates, Reports' },
  { id: 'role-institute-admin', name: 'InstituteAdmin', type: 'Institute Admin', userRoleKey: 'ADMIN', system: true, permissions: 'Institute Profile, Manage Users, Achievers, Certificates' },
];

const STORAGE_KEY = 'codeemy_lms_custom_roles_v1';

export function AdminManageRoles() {
  const { go } = useWorkspace();
  const [users, setUsers] = useState([]);
  const [customRoles, setCustomRoles] = useState([]);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: '', type: 'Teacher', permissions: '' });
  const [sortField, setSortField] = useState('index');
  const [sortAsc, setSortAsc] = useState(true);
  const [activeRole, setActiveRole] = useState(null);

  useEffect(() => {
    api('/api/people')
      .then((res) => setUsers(res.users || []))
      .catch(() => {});
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setCustomRoles(parsed);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  function persistCustom(next) {
    setCustomRoles(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }

  function handleCreate(e) {
    e.preventDefault();
    const name = form.name.trim();
    const type = form.type.trim() || 'Custom';
    if (!name) return;
    const created = {
      id: `custom-${Date.now()}`,
      name,
      type,
      userRoleKey: type === 'Admin' ? 'ADMIN' : type === 'Student' ? 'STUDENT' : 'MENTOR',
      system: false,
      permissions: form.permissions.trim() || 'Standard workspace access',
    };
    persistCustom([...customRoles, created]);
    setForm({ name: '', type: 'Teacher', permissions: '' });
    setCreating(false);
    setActiveRole(created);
  }

  function handleDelete(roleId) {
    persistCustom(customRoles.filter((r) => r.id !== roleId));
    if (activeRole?.id === roleId) setActiveRole(null);
  }

  const allRoles = useMemo(() => {
    const combined = [...CORE_ROLES, ...customRoles];
    if (sortField === 'index') return combined;
    return [...combined].sort((a, b) => {
      const av = String(a[sortField] || '').toLowerCase();
      const bv = String(b[sortField] || '').toLowerCase();
      if (av < bv) return sortAsc ? -1 : 1;
      if (av > bv) return sortAsc ? 1 : -1;
      return 0;
    });
  }, [customRoles, sortField, sortAsc]);

  function toggleSort(field) {
    if (sortField === field) setSortAsc((v) => !v);
    else {
      setSortField(field);
      setSortAsc(true);
    }
  }

  return (
    <div className="users-hub">
      <div className="users-hub-banner">
        <h2>Role Management</h2>
        <div className="users-hub-banner-actions">
          <button
            type="button"
            className="users-banner-btn primary"
            onClick={() => setCreating((v) => !v)}
          >
            <Plus size={15} />
            <span>Create Role</span>
          </button>
        </div>
      </div>

      <div className="users-hub-body">
        {creating && (
          <form className="users-create-card" onSubmit={handleCreate}>
            <div className="users-create-head">
              <h3>Create New Role</h3>
              <small>Define a role name, type, and permissions for your organization.</small>
            </div>
            <div className="users-create-grid-3">
              <label className="users-create-field">
                <span>Role Name<em className="users-required">*</em></span>
                <input
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Coordinator"
                  required
                />
              </label>
              <label className="users-create-field">
                <span>Role Type<em className="users-required">*</em></span>
                <select
                  value={form.type}
                  onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
                  required
                >
                  <option value="Student">Student</option>
                  <option value="Teacher">Teacher</option>
                  <option value="Admin">Admin</option>
                  <option value="Institute Admin">Institute Admin</option>
                </select>
              </label>
              <label className="users-create-field">
                <span>Permissions Summary</span>
                <input
                  value={form.permissions}
                  onChange={(e) => setForm((f) => ({ ...f, permissions: e.target.value }))}
                  placeholder="e.g. View courses & reports"
                />
              </label>
            </div>
            <div className="users-edit-actions">
              <button type="button" className="btn secondary" onClick={() => setCreating(false)}>
                Cancel
              </button>
              <button type="submit" className="btn">
                Save Role
              </button>
            </div>
          </form>
        )}

        {activeRole && (
          <div className="users-edit-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h3 style={{ margin: '0 0 4px' }}>{activeRole.name} ({activeRole.type})</h3>
              <p style={{ margin: 0, fontSize: 13, color: '#475569' }}>
                <strong>Permissions:</strong> {activeRole.permissions} ·{' '}
                <strong>Users:</strong> {users.filter((u) => u.role === activeRole.userRoleKey).length}
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn secondary" onClick={() => go('Manage Users')}>
                Manage Users
              </button>
              <button type="button" className="btn secondary" onClick={() => setActiveRole(null)}>
                Close
              </button>
            </div>
          </div>
        )}

        <div className="users-table-wrap">
          <table className="users-table roles-table">
            <thead>
              <tr>
                <th style={{ width: 70 }}>NO.</th>
                <th>
                  <button type="button" className="users-sort-btn" onClick={() => toggleSort('name')}>
                    ROLE NAME <ArrowUpDown size={13} />
                  </button>
                </th>
                <th>
                  <button type="button" className="users-sort-btn" onClick={() => toggleSort('type')}>
                    ROLE TYPE <ArrowUpDown size={13} />
                  </button>
                </th>
                <th style={{ width: 120, textAlign: 'center' }}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {allRoles.map((r, idx) => (
                <tr key={r.id} className={idx % 2 === 0 ? 'roles-row-alt' : ''}>
                  <td>{idx + 1}</td>
                  <td style={{ fontWeight: r.system && r.name !== 'Student' && r.name !== 'Admin' ? 700 : 600, color: '#0f172a' }}>
                    {r.name}
                  </td>
                  <td style={{ fontWeight: r.type === 'Teacher' || r.type === 'Institute Admin' ? 600 : 400 }}>
                    {r.type}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      {r.name !== 'InstituteAdmin' && (
                        <button
                          type="button"
                          className="materials-action-btn"
                          title={`View ${r.name} permissions`}
                          onClick={() => setActiveRole(r)}
                        >
                          <Tag size={15} />
                        </button>
                      )}
                      {!r.system && (
                        <button
                          type="button"
                          className="materials-action-btn"
                          style={{ color: '#dc2626' }}
                          title={`Delete ${r.name}`}
                          onClick={() => handleDelete(r.id)}
                        >
                          <Trash2 size={15} />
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
    </div>
  );
}

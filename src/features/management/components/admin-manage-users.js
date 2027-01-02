'use client';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  GraduationCap,
  Layers,
  Menu,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { api } from '@/features/database/api';
import { useWorkspace } from '@/features/workspace/context/workspace-context';

const ROLE_TABS = [
  { key: 'ADMIN', label: 'Admins', roleName: 'Admin', icon: ShieldCheck },
  { key: 'MENTOR', label: 'Teachers', roleName: 'Teacher', icon: UserCheck },
  { key: 'STUDENT', label: 'Students', roleName: 'Student', icon: GraduationCap },
];

function formatDateDMY(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' });
}

export default function AdminManageUsers() {
  const { actor, go, approvalCount } = useWorkspace();
  const [activeTab, setActiveTab] = useState('ADMIN');
  const [users, setUsers] = useState([]);
  const [batches, setBatches] = useState([]);
  const [pendingCount, setPendingCount] = useState(approvalCount || 0);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [query, setQuery] = useState('');
  const [sortField, setSortField] = useState('full_name');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [actionMenuId, setActionMenuId] = useState(null);
  const [editingUser, setEditingUser] = useState(null);
  const [editForm, setEditForm] = useState({ full_name: '', phone: '', status: 'ACTIVE', password: '' });
  const [creatingRole, setCreatingRole] = useState(null); // 'ADMIN' | 'MENTOR' | 'STUDENT' | null
  const [createForm, setCreateForm] = useState({
    fullName: '',
    gender: '',
    email: '',
    phone: '',
    password: '',
    role: 'STUDENT',
  });
  const [mappingUser, setMappingUser] = useState(null);
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [replaceExistingBatch, setReplaceExistingBatch] = useState(false);
  const [saving, setSaving] = useState(false);

  async function loadUsers() {
    setLoading(true);
    setMessage('');
    try {
      const [pplRes, batchRes, appRes] = await Promise.all([
        api('/api/people'),
        api('/api/batches').catch(() => ({ batches: [] })),
        api('/api/admin/approvals').catch(() => ({ count: 0 })),
      ]);
      setUsers(pplRes.users || []);
      setBatches(batchRes.batches || []);
      if (typeof appRes.count === 'number') {
        setPendingCount(appRes.count);
      } else if (Array.isArray(appRes.requests)) {
        setPendingCount(appRes.requests.length);
      }
    } catch (e) {
      setMessage(e.message || 'Could not load users.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  const teacherBatchesMap = useMemo(() => {
    const map = new Map();
    for (const b of batches) {
      if (!b.mentor_id) continue;
      if (!map.has(b.mentor_id)) map.set(b.mentor_id, []);
      map.get(b.mentor_id).push(b.name);
    }
    return map;
  }, [batches]);

  const studentBatchesMap = useMemo(() => {
    const map = new Map();
    for (const b of batches) {
      for (const m of b.batch_members || []) {
        if (!map.has(m.student_id)) map.set(m.student_id, []);
        map.get(m.student_id).push(b.name);
      }
    }
    return map;
  }, [batches]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = users.filter((u) => {
      if (u.role !== activeTab) return false;
      if (!q) return true;
      return (
        String(u.full_name || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q) ||
        String(u.phone || '').toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const av = String(a[sortField] || '').toLowerCase();
      const bv = String(b[sortField] || '').toLowerCase();
      if (av < bv) return sortAsc ? -1 : 1;
      if (av > bv) return sortAsc ? 1 : -1;
      return 0;
    });
  }, [users, activeTab, query, sortField, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedUsers = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  function toggleSort(field) {
    if (sortField === field) setSortAsc((v) => !v);
    else {
      setSortField(field);
      setSortAsc(true);
    }
  }

  async function toggleAccess(user) {
    if (user.id === actor?.id) {
      setMessage('You cannot disable your own active Admin account.');
      return;
    }
    const nextStatus = user.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    setMessage('');
    setStatusNote('');
    try {
      await api(`/api/admin/records/people/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setStatusNote(
        `${user.full_name} is now ${nextStatus === 'ACTIVE' ? 'Enabled' : 'Disabled'}.`,
      );
      await loadUsers();
    } catch (e) {
      setMessage(e.message || 'Could not update user access.');
    }
  }

  async function deleteUser(user) {
    if (user.id === actor?.id) {
      setMessage('You cannot delete your own active Admin account.');
      return;
    }
    if (!window.confirm(`Remove "${user.full_name}" from active users?`)) return;
    setMessage('');
    setStatusNote('');
    try {
      await api(`/api/admin/records/people/${user.id}`, { method: 'DELETE' });
      setActionMenuId(null);
      setStatusNote(`${user.full_name} has been removed.`);
      await loadUsers();
    } catch (e) {
      setMessage(e.message || 'Could not remove user.');
    }
  }

  async function saveEdit(e) {
    e.preventDefault();
    if (!editingUser) return;
    setSaving(true);
    setMessage('');
    setStatusNote('');
    try {
      const { password: newPassword, ...recordPatch } = editForm;
      await api(`/api/admin/records/people/${editingUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify(recordPatch),
      });
      if (newPassword && newPassword.trim()) {
        await api('/api/admin/accounts', {
          method: 'PATCH',
          body: JSON.stringify({ userId: editingUser.id, password: newPassword.trim() }),
        });
      }
      setEditingUser(null);
      setStatusNote(newPassword?.trim() ? 'User and password updated successfully.' : 'User updated successfully.');
      await loadUsers();
    } catch (err) {
      setMessage(err.message || 'Could not save user.');
    } finally {
      setSaving(false);
    }
  }

  async function createUser(e) {
    e.preventDefault();
    if (!creatingRole) return;
    setSaving(true);
    setMessage('');
    setStatusNote('');
    try {
      const targetRole = createForm.role || creatingRole;
      const cleanPhone = createForm.phone.trim()
        ? createForm.phone.trim().startsWith('+')
          ? createForm.phone.trim()
          : `(+91)${createForm.phone.trim()}`
        : '';
      await api('/api/admin/accounts', {
        method: 'POST',
        body: JSON.stringify({
          role: targetRole,
          fullName: createForm.fullName,
          gender: createForm.gender,
          email: createForm.email,
          phone: cleanPhone,
          password: createForm.password,
        }),
      });
      const label = targetRole === 'ADMIN' ? 'Admin' : targetRole === 'MENTOR' ? 'Teacher' : 'Student';
      setCreatingRole(null);
      setCreateForm({ fullName: '', gender: '', email: '', phone: '', password: '', role: activeTab });
      setStatusNote(`${label} added! They can now sign in with ${createForm.email} and the password you set.`);
      await loadUsers();
    } catch (err) {
      setMessage(err.message || 'Could not create user.');
    } finally {
      setSaving(false);
    }
  }

  const mappingUserCurrentBatches = useMemo(() => {
    if (!mappingUser) return [];
    if (mappingUser.role === 'MENTOR') {
      return batches.filter((b) => b.mentor_id === mappingUser.id);
    }
    return batches.filter((b) =>
      (b.batch_members || []).some((m) => m.student_id === mappingUser.id),
    );
  }, [batches, mappingUser]);

  async function removeBatchMapping(batch) {
    if (!mappingUser || !batch) return;
    setSaving(true);
    setMessage('');
    setStatusNote('');
    try {
      const payload =
        mappingUser.role === 'MENTOR'
          ? { action: 'remove', batchId: batch.id, unassignMentor: true }
          : { action: 'remove', batchId: batch.id, studentId: mappingUser.id };
      await api('/api/batches', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setStatusNote(`Removed ${mappingUser.full_name} from ${batch.name}.`);
      await loadUsers();
    } catch (err) {
      setMessage(err.message || 'Could not remove batch mapping.');
    } finally {
      setSaving(false);
    }
  }

  async function saveBatchMapping(e) {
    e.preventDefault();
    if (!mappingUser || !selectedBatchId) return;
    setSaving(true);
    setMessage('');
    setStatusNote('');
    try {
      const payload =
        mappingUser.role === 'MENTOR'
          ? {
              batchId: selectedBatchId,
              mentorId: mappingUser.id,
              replaceExisting: replaceExistingBatch,
            }
          : {
              batchId: selectedBatchId,
              studentId: mappingUser.id,
              replaceExisting: replaceExistingBatch,
            };
      await api('/api/batches', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      const mappedName = mappingUser.full_name;
      setMappingUser(null);
      setSelectedBatchId('');
      setReplaceExistingBatch(false);
      setStatusNote(
        replaceExistingBatch
          ? `${mappedName} switched to selected batch only.`
          : `${mappedName} mapped to batch successfully.`,
      );
      await loadUsers();
    } catch (err) {
      setMessage(err.message || 'Could not map user to batch.');
    } finally {
      setSaving(false);
    }
  }

  const currentRoleLabel =
    ROLE_TABS.find((t) => t.key === activeTab)?.roleName || 'User';

  return (
    <div className="users-hub" onClick={() => setActionMenuId(null)}>
      {/* Blue Header Banner */}
      <div className="users-hub-banner">
        <h2>Users</h2>
        <div className="users-hub-banner-actions">
          <button
            type="button"
            className="users-banner-btn primary"
            onClick={() => {
              setEditingUser(null);
              setMappingUser(null);
              setCreatingRole(activeTab);
              setCreateForm({ fullName: '', gender: '', email: '', phone: '', password: '', role: activeTab });
            }}
          >
            <Plus size={15} />
            <span>
              Create {activeTab === 'ADMIN' ? 'Admin' : activeTab === 'MENTOR' ? 'Teacher' : 'Student'}
            </span>
          </button>
        </div>
      </div>

      <div className="users-hub-body">
        {/* Role Tab Cards */}
        <div className="users-role-tabs">
          {ROLE_TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            const count = users.filter((u) => u.role === t.key).length;
            return (
              <button
                key={t.key}
                type="button"
                className={`users-role-tab ${active ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab(t.key);
                  setPage(1);
                  setEditingUser(null);
                  setMappingUser(null);
                  setCreatingRole(null);
                }}
              >
                <Icon size={18} />
                <span>{t.label}</span>
                <small className="users-role-count">{count}</small>
              </button>
            );
          })}
        </div>

        {/* Search Input */}
        <div className="users-search-row">
          <label className="users-search-box">
            <Search size={15} />
            <input
              type="text"
              placeholder="Search...."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              aria-label="Search users"
            />
          </label>
        </div>

        {message && (
          <p role="alert" style={{ color: '#dc2626', fontSize: 13, margin: '0 0 12px' }}>
            {message}
          </p>
        )}
        {statusNote && (
          <p role="status" style={{ color: '#059669', fontSize: 13, fontWeight: 600, margin: '0 0 12px' }}>
            {statusNote}
          </p>
        )}

        {/* Inline Create User Card (Matches clean Name / Gender / Email / Phone +91 / Role layout) */}
        {creatingRole && (
          <form className="users-create-card" onSubmit={createUser}>
            <div className="users-create-head">
              <h3>
                Create {createForm.role === 'ADMIN' ? 'Admin' : createForm.role === 'MENTOR' ? 'Teacher' : 'Student'}
              </h3>
              <small>User can sign in directly using their registered email.</small>
            </div>
            <div className="users-create-grid-3">
              <label className="users-create-field">
                <span>Name<em className="users-required">*</em></span>
                <input
                  value={createForm.fullName}
                  onChange={(e) => setCreateForm((f) => ({ ...f, fullName: e.target.value }))}
                  placeholder="Your Name"
                  required
                />
              </label>
              <label className="users-create-field">
                <span>Gender<em className="users-required">*</em></span>
                <select
                  value={createForm.gender}
                  onChange={(e) => setCreateForm((f) => ({ ...f, gender: e.target.value }))}
                  required
                >
                  <option value="">Select Gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </label>
              <label className="users-create-field">
                <span>Email<em className="users-required">*</em></span>
                <input
                  type="email"
                  value={createForm.email}
                  onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="email@example.com"
                  required
                />
              </label>
            </div>
            <div className="users-create-grid-2">
              <label className="users-create-field">
                <span>Phone Number<em className="users-required">*</em></span>
                <div className="users-phone-wrap">
                  <span className="users-phone-prefix">🇮🇳 +91</span>
                  <input
                    type="tel"
                    value={createForm.phone}
                    onChange={(e) => setCreateForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="9876543210"
                    required
                  />
                </div>
              </label>
              <label className="users-create-field">
                <span>Role<em className="users-required">*</em></span>
                <select
                  value={createForm.role}
                  onChange={(e) => setCreateForm((f) => ({ ...f, role: e.target.value }))}
                  required
                >
                  <option value="ADMIN">Admin</option>
                  <option value="MENTOR">Teacher</option>
                  <option value="STUDENT">Student</option>
                </select>
              </label>
            </div>
            <label className="users-create-field">
              <span>Password<em className="users-required">*</em> <small style={{ color: '#64748b', fontWeight: 400 }}>(User will sign in with this email &amp; password)</small></span>
              <input
                type="password"
                minLength={6}
                maxLength={128}
                value={createForm.password}
                onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
                placeholder="Min 6 characters"
                required
              />
            </label>
            <div className="users-edit-actions">
              <button type="button" className="btn secondary" onClick={() => setCreatingRole(null)}>
                Cancel
              </button>
              <button type="submit" className="btn" disabled={saving}>
                {saving ? 'Creating…' : 'Create User'}
              </button>
            </div>
          </form>
        )}

        {/* Inline Edit Card */}
        {editingUser && (
          <form className="users-edit-card" onSubmit={saveEdit}>
            <h3>Edit {editingUser.full_name}</h3>
            <div className="users-edit-grid">
              <label>
                Full Name
                <input
                  value={editForm.full_name}
                  onChange={(e) => setEditForm((f) => ({ ...f, full_name: e.target.value }))}
                  required
                />
              </label>
              <label>
                Phone Number
                <input
                  value={editForm.phone}
                  onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                />
              </label>
              <label>
                Status
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value }))}
                >
                  <option value="ACTIVE">ACTIVE (Enable)</option>
                  <option value="INACTIVE">INACTIVE (Disable)</option>
                  <option value="SUSPENDED">SUSPENDED (Disable)</option>
                </select>
              </label>
              <label>
                New Password (optional)
                <input
                  type="password"
                  minLength={6}
                  maxLength={128}
                  value={editForm.password}
                  onChange={(e) => setEditForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder="Leave blank to keep existing"
                />
              </label>
            </div>
            <div className="users-edit-actions">
              <button type="button" className="btn secondary" onClick={() => setEditingUser(null)}>
                Cancel
              </button>
              <button type="submit" className="btn" disabled={saving}>
                {saving ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}

        {/* Inline Map to Batch Card */}
        {mappingUser && (
          <form className="users-edit-card" onSubmit={saveBatchMapping}>
            <h3>
              Map {mappingUser.full_name} ({mappingUser.role === 'MENTOR' ? 'Teacher' : 'Student'}) to Batch
            </h3>
            {mappingUserCurrentBatches.length > 0 && (
              <div style={{ marginBottom: '12px' }}>
                <div style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px' }}>
                  Current Mapped Batches:
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {mappingUserCurrentBatches.map((b) => (
                    <span
                      key={b.id}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '4px 10px',
                        borderRadius: '6px',
                        background: 'var(--bg-soft, #f1f5f9)',
                        border: '1px solid var(--border, #cbd5e1)',
                        fontSize: '0.85rem',
                      }}
                    >
                      <span>
                        {b.name} {b.courses?.title ? `(${b.courses.title})` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeBatchMapping(b)}
                        disabled={saving}
                        title={`Remove ${b.name}`}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: '#dc2626',
                          fontWeight: 700,
                          cursor: 'pointer',
                          padding: '0 2px',
                        }}
                      >
                        ✕ Remove
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
            <div className="users-edit-grid" style={{ gridTemplateColumns: '1fr' }}>
              <label>
                Select Batch
                <select
                  value={selectedBatchId}
                  onChange={(e) => setSelectedBatchId(e.target.value)}
                  required
                >
                  <option value="">-- Choose Batch --</option>
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} {b.courses?.title ? `(${b.courses.title})` : ''}
                    </option>
                  ))}
                </select>
              </label>
              {mappingUserCurrentBatches.length > 0 && (
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    flexDirection: 'row',
                    cursor: 'pointer',
                    marginTop: '4px',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={replaceExistingBatch}
                    onChange={(e) => setReplaceExistingBatch(e.target.checked)}
                    style={{ width: 'auto' }}
                  />
                  <span>
                    Replace existing batch(es) — keep only this batch &amp; course
                  </span>
                </label>
              )}
            </div>
            <div className="users-edit-actions">
              <button
                type="button"
                className="btn secondary"
                onClick={() => {
                  setMappingUser(null);
                  setSelectedBatchId('');
                  setReplaceExistingBatch(false);
                }}
              >
                Cancel
              </button>
              <button type="submit" className="btn" disabled={saving}>
                {saving
                  ? 'Saving…'
                  : replaceExistingBatch
                    ? 'Switch to Selected Batch'
                    : 'Map to Batch'}
              </button>
            </div>
          </form>
        )}

        {/* Users Table */}
        <div className="users-table-wrap">
          <table className="users-table">
            <thead>
              <tr>
                <th style={{ width: 64 }}>No.</th>
                <th>
                  <button type="button" className="users-sort-btn" onClick={() => toggleSort('full_name')}>
                    Name <ArrowUpDown size={13} />
                  </button>
                </th>
                {activeTab === 'ADMIN' ? (
                  <>
                    <th>
                      <button type="button" className="users-sort-btn" onClick={() => toggleSort('email')}>
                        Email <ArrowUpDown size={13} />
                      </button>
                    </th>
                    <th>Role Name</th>
                    <th>
                      <button type="button" className="users-sort-btn" onClick={() => toggleSort('status')}>
                        CRM Access Control <ArrowUpDown size={13} />
                      </button>
                    </th>
                  </>
                ) : activeTab === 'MENTOR' ? (
                  <>
                    <th>
                      <button type="button" className="users-sort-btn" onClick={() => toggleSort('phone')}>
                        Phone Number <ArrowUpDown size={13} />
                      </button>
                    </th>
                    <th>
                      <button type="button" className="users-sort-btn" onClick={() => toggleSort('email')}>
                        Email <ArrowUpDown size={13} />
                      </button>
                    </th>
                    <th>Batches</th>
                    <th>
                      <button type="button" className="users-sort-btn" onClick={() => toggleSort('status')}>
                        Enable/Disable <ArrowUpDown size={13} />
                      </button>
                    </th>
                  </>
                ) : (
                  <>
                    <th>
                      <button type="button" className="users-sort-btn" onClick={() => toggleSort('phone')}>
                        Phone Number <ArrowUpDown size={13} />
                      </button>
                    </th>
                    <th>
                      <button type="button" className="users-sort-btn" onClick={() => toggleSort('email')}>
                        Email <ArrowUpDown size={13} />
                      </button>
                    </th>
                    <th>Batches</th>
                    <th>
                      <button type="button" className="users-sort-btn" onClick={() => toggleSort('created_at')}>
                        Date <ArrowUpDown size={13} />
                      </button>
                    </th>
                    <th>
                      <button type="button" className="users-sort-btn" onClick={() => toggleSort('status')}>
                        Enable/Disable <ArrowUpDown size={13} />
                      </button>
                    </th>
                  </>
                )}
                <th style={{ width: 90, textAlign: 'center' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={activeTab === 'STUDENT' ? 8 : activeTab === 'MENTOR' ? 7 : 6} className="users-empty-cell">
                    Loading users…
                  </td>
                </tr>
              ) : pagedUsers.length === 0 ? (
                <tr>
                  <td colSpan={activeTab === 'STUDENT' ? 8 : activeTab === 'MENTOR' ? 7 : 6} className="users-empty-cell">
                    No {currentRoleLabel.toLowerCase()}s found.
                  </td>
                </tr>
              ) : (
                pagedUsers.map((u, idx) => {
                  const rowNum = (safePage - 1) * pageSize + idx + 1;
                  const allowed = u.status === 'ACTIVE';
                  const mappedBatches =
                    activeTab === 'MENTOR'
                      ? teacherBatchesMap.get(u.id) || []
                      : studentBatchesMap.get(u.id) || [];

                  return (
                    <tr key={u.id}>
                      <td>{rowNum}</td>
                      <td className="users-name-cell">{u.full_name || '—'}</td>

                      {activeTab === 'ADMIN' ? (
                        <>
                          <td>{u.email || '—'}</td>
                          <td>Admin</td>
                          <td>
                            <button
                              type="button"
                              className={`users-access-toggle ${allowed ? 'allowed' : 'blocked'}`}
                              onClick={() => toggleAccess(u)}
                              title={u.id === actor?.id ? 'Current Admin account' : 'Click to toggle access'}
                            >
                              <span className="users-toggle-track">
                                <span className="users-toggle-thumb" />
                              </span>
                              <span>{allowed ? 'Allowed' : 'Disabled'}</span>
                            </button>
                          </td>
                        </>
                      ) : activeTab === 'MENTOR' ? (
                        <>
                          <td>{u.phone || '—'}</td>
                          <td>{u.email || '—'}</td>
                          <td>{mappedBatches.length ? mappedBatches.join(', ') : 'Unassigned'}</td>
                          <td>
                            <button
                              type="button"
                              className={`users-access-toggle ${allowed ? 'allowed' : 'blocked'}`}
                              onClick={() => toggleAccess(u)}
                              title="Click to Enable or Disable access"
                            >
                              <span className="users-toggle-track">
                                <span className="users-toggle-thumb" />
                              </span>
                              <span>{allowed ? 'Enable' : 'Disable'}</span>
                            </button>
                          </td>
                        </>
                      ) : (
                        <>
                          <td>{u.phone || '—'}</td>
                          <td>{u.email || '—'}</td>
                          <td>{mappedBatches.length ? mappedBatches.join(', ') : 'Unmapped'}</td>
                          <td>{formatDateDMY(u.created_at)}</td>
                          <td>
                            <button
                              type="button"
                              className={`users-access-toggle ${allowed ? 'allowed' : 'blocked'}`}
                              onClick={() => toggleAccess(u)}
                              title="Click to Enable or Disable access"
                            >
                              <span className="users-toggle-track">
                                <span className="users-toggle-thumb" />
                              </span>
                              <span>{allowed ? 'Enable' : 'Disable'}</span>
                            </button>
                          </td>
                        </>
                      )}

                      <td style={{ textAlign: 'center', position: 'relative' }}>
                        <button
                          type="button"
                          className="materials-action-btn"
                          aria-label={`Actions for ${u.full_name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActionMenuId((prev) => (prev === u.id ? null : u.id));
                          }}
                        >
                          <Menu size={16} />
                        </button>
                        {actionMenuId === u.id && (
                          <div className="materials-row-menu" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => {
                                setActionMenuId(null);
                                setMappingUser(null);
                                setEditingUser(u);
                                setEditForm({
                                  full_name: u.full_name || '',
                                  phone: u.phone || '',
                                  status: u.status || 'ACTIVE',
                                  password: '',
                                });
                              }}
                            >
                              <Pencil size={14} /> Edit
                            </button>
                            {(u.role === 'MENTOR' || u.role === 'STUDENT') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActionMenuId(null);
                                  setEditingUser(null);
                                  setMappingUser(u);
                                  setSelectedBatchId('');
                                }}
                              >
                                <Layers size={14} /> Map to Batch
                              </button>
                            )}
                            {u.id !== actor?.id && (
                              <button
                                type="button"
                                className="danger"
                                onClick={() => deleteUser(u)}
                              >
                                <Trash2 size={14} /> Delete
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="users-pagination">
          <span className="users-page-info">
            {safePage} of {totalPages} pages
          </span>
          <div className="users-page-controls">
            <select
              className="users-page-size"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              aria-label="Rows per page"
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={25}>25</option>
            </select>
            <button
              type="button"
              className="users-page-btn"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            <span className="users-page-num">{safePage}</span>
            <button
              type="button"
              className="users-page-btn"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

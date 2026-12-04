'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { Plus, Users, UserPlus, GraduationCap, BookOpen, Search, CheckCircle2, RefreshCw } from 'lucide-react';

function Modal({ title, onClose, children }) {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        padding: 16,
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        style={{
          background: '#fff',
          borderRadius: 14,
          width: '100%',
          maxWidth: 520,
          maxHeight: '90vh',
          overflowY: 'auto',
          boxShadow: '0 20px 50px rgba(0,0,0,0.2)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 20px',
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#0f172a' }}>{title}</h3>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', fontSize: 18, cursor: 'pointer', color: '#64748b' }}
          >
            ✕
          </button>
        </div>
        <div style={{ padding: 20 }}>{children}</div>
      </div>
    </div>
  );
}

export default function AdminBatchManager() {
  const [batches, setBatches] = useState([]);
  const [courses, setCourses] = useState([]);
  const [mentors, setMentors] = useState([]);
  const [students, setStudents] = useState([]);
  const [allMentors, setAllMentors] = useState([]);
  const [allStudents, setAllStudents] = useState([]);
  const [activeTab, setActiveTab] = useState('batches'); // 'batches' | 'mentors' | 'students'
  const [peopleSearch, setPeopleSearch] = useState('');
  const [togglingUserId, setTogglingUserId] = useState('');
  const [deletingUserId, setDeletingUserId] = useState('');
  const [editingUser, setEditingUser] = useState(null); // { id, role, fullName, email, domain, status }
  const [savingUserEdit, setSavingUserEdit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');

  // List & Side Panel state
  const [batchSearch, setBatchSearch] = useState('');
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [editName, setEditName] = useState('');
  const [editCourseId, setEditCourseId] = useState('');
  const [editMentorId, setEditMentorId] = useState('');
  const [editStudentIds, setEditStudentIds] = useState([]);
  const [editStudentSearch, setEditStudentSearch] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Modals: 'create-batch' | 'add-mentor' | 'add-student' | null
  const [modal, setModal] = useState(null);

  // Create Batch form
  const [newBatch, setNewBatch] = useState({ name: '', courseId: '', mentorId: '', studentIds: [] });
  const [newStudentSearch, setNewStudentSearch] = useState('');
  const [creatingBatch, setCreatingBatch] = useState(false);

  // Quick Add Mentor form
  const [mentorForm, setMentorForm] = useState({ fullName: '', email: '', password: '', expertise: '' });
  const [creatingMentor, setCreatingMentor] = useState(false);

  // Quick Add Student form
  const [studentForm, setStudentForm] = useState({ fullName: '', email: '', password: '', college: '', batchId: '' });
  const [creatingStudent, setCreatingStudent] = useState(false);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  const loadAll = useCallback(async (preferredBatchId) => {
    setLoading(true);
    setError('');
    try {
      const [bRes, cRes, pRes] = await Promise.all([
        fetch('/api/batches', { cache: 'no-store' }),
        fetch('/api/courses', { cache: 'no-store' }),
        fetch('/api/people', { cache: 'no-store' }),
      ]);
      const [bData, cData, pData] = await Promise.all([
        bRes.json().catch(() => ({})),
        cRes.json().catch(() => ({})),
        pRes.json().catch(() => ({})),
      ]);

      const nextBatches = bData.batches || [];
      const nextCourses = cData.courses || [];
      const allUsers = pData.users || [];
      const mentorsAll = allUsers.filter((u) => u.role === 'MENTOR');
      const studentsAll = allUsers.filter((u) => u.role === 'STUDENT');
      const activeMentors = mentorsAll.filter((u) => u.status === 'ACTIVE');
      const activeStudents = studentsAll.filter((u) => u.status === 'ACTIVE');

      setBatches(nextBatches);
      setCourses(nextCourses);
      setAllMentors(mentorsAll);
      setAllStudents(studentsAll);
      setMentors(activeMentors);
      setStudents(activeStudents);

      setNewBatch((prev) => ({
        ...prev,
        courseId: prev.courseId || nextCourses[0]?.id || '',
        mentorId: prev.mentorId || activeMentors[0]?.id || '',
      }));

      const targetId = preferredBatchId || selectedBatchId || nextBatches[0]?.id || '';
      if (targetId && nextBatches.some((b) => b.id === targetId)) {
        setSelectedBatchId(targetId);
      } else if (nextBatches[0]?.id) {
        setSelectedBatchId(nextBatches[0].id);
      }
    } catch {
      setError('Failed to load batches, courses, mentors, and students.');
    } finally {
      setLoading(false);
    }
  }, [selectedBatchId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const selectedBatch = useMemo(
    () => batches.find((b) => b.id === selectedBatchId) || null,
    [batches, selectedBatchId]
  );

  useEffect(() => {
    if (!selectedBatch) return;
    setEditName(selectedBatch.name || '');
    setEditCourseId(selectedBatch.course_id || '');
    setEditMentorId(selectedBatch.mentor_id || '');
    setEditStudentIds((selectedBatch.batch_members || []).map((m) => m.student_id));
  }, [selectedBatch]);

  const filteredBatches = useMemo(() => {
    const q = batchSearch.trim().toLowerCase();
    if (!q) return batches;
    return batches.filter((b) =>
      [b.name, b.courses?.title, b.users?.full_name]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [batches, batchSearch]);

  const filteredNewStudents = useMemo(() => {
    const q = newStudentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) => `${s.full_name} ${s.email}`.toLowerCase().includes(q));
  }, [students, newStudentSearch]);

  const filteredEditStudents = useMemo(() => {
    const q = editStudentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) => `${s.full_name} ${s.email}`.toLowerCase().includes(q));
  }, [students, editStudentSearch]);

  async function handleCreateBatch(e) {
    e.preventDefault();
    setError('');
    setCreatingBatch(true);
    try {
      const res = await fetch('/api/batches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newBatch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not create batch.');
      setModal(null);
      setNewBatch({
        name: '',
        courseId: courses[0]?.id || '',
        mentorId: mentors[0]?.id || '',
        studentIds: [],
      });
      showToast('Batch created successfully.');
      await loadAll(data.batch?.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreatingBatch(false);
    }
  }

  async function handleSaveBatch(e) {
    e.preventDefault();
    if (!selectedBatch) return;
    setError('');
    setSavingEdit(true);
    try {
      const res = await fetch('/api/batches', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          batchId: selectedBatch.id,
          name: editName,
          courseId: editCourseId,
          mentorId: editMentorId,
          studentIds: editStudentIds,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update batch.');
      showToast('Batch course, mentor & students updated.');
      await loadAll(selectedBatch.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleAddMentor(e) {
    e.preventDefault();
    setError('');
    setCreatingMentor(true);
    try {
      const res = await fetch('/api/admin/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: 'MENTOR',
          fullName: mentorForm.fullName,
          email: mentorForm.email,
          password: mentorForm.password || undefined,
          expertise: mentorForm.expertise,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not create mentor.');
      setMentorForm({ fullName: '', email: '', password: '', expertise: '' });
      setModal(null);
      showToast(`Mentor ${data.user?.full_name || ''} created and ready to assign.`);
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setCreatingMentor(false);
    }
  }

  async function handleAddStudent(e, keepOpen = false) {
    if (e?.preventDefault) e.preventDefault();
    setError('');
    setCreatingStudent(true);
    try {
      const res = await fetch('/api/admin/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: 'STUDENT',
          fullName: studentForm.fullName,
          email: studentForm.email,
          password: studentForm.password || undefined,
          college: studentForm.college,
          batchId: studentForm.batchId || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not create student.');
      setStudentForm((prev) => ({
        fullName: '',
        email: '',
        password: '',
        college: '',
        batchId: keepOpen ? prev.batchId : '',
      }));
      if (!keepOpen) setModal(null);
      showToast(`Student ${data.user?.full_name || ''} created.`);
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setCreatingStudent(false);
    }
  }

  async function handleToggleUserStatus(user) {
    const nextStatus = user.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setError('');
    setTogglingUserId(user.id);
    try {
      const res = await fetch('/api/admin/accounts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id, status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update status.');
      showToast(
        `${user.full_name} is now ${nextStatus} (${nextStatus === 'ACTIVE' ? 'portal access enabled' : 'portal access blocked'}).`
      );
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setTogglingUserId('');
    }
  }

  function openEditUserModal(user, isMentorTab) {
    setError('');
    setEditingUser({
      id: user.id,
      role: user.role,
      fullName: user.full_name || '',
      email: user.email || '',
      domain: isMentorTab
        ? user.mentor_profiles?.specialization || ''
        : user.student_profiles?.college_name || '',
      status: user.status || 'ACTIVE',
    });
  }

  async function handleSaveUserEdit(e) {
    e.preventDefault();
    if (!editingUser) return;
    setError('');
    setSavingUserEdit(true);
    try {
      const payload = {
        userId: editingUser.id,
        fullName: editingUser.fullName,
        email: editingUser.email,
        status: editingUser.status,
        ...(editingUser.role === 'MENTOR'
          ? { expertise: editingUser.domain }
          : { college: editingUser.domain }),
      };
      const res = await fetch('/api/admin/accounts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update user.');
      setEditingUser(null);
      showToast(`${data.user?.full_name || 'Account'} updated successfully.`);
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingUserEdit(false);
    }
  }

  async function handleDeleteUser(user) {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`Delete ${user.full_name} (${user.email}) permanently?`)
    ) {
      return;
    }
    setError('');
    setDeletingUserId(user.id);
    try {
      const res = await fetch(`/api/admin/accounts?userId=${encodeURIComponent(user.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not delete user.');
      showToast(`${user.full_name} deleted.`);
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingUserId('');
    }
  }

  const toggleId = (list, id) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Top Action Bar */}
      <div
        className="card"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '16px 20px',
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Batch Management</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
            Create batches, add mentors &amp; students directly here, and manage course or member updates on the side.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className="button primary"
            onClick={() => { setError(''); setModal('create-batch'); }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Plus size={16} /> Create Batch
          </button>
          <button
            type="button"
            className="button secondary"
            onClick={() => { setError(''); setModal('add-student'); }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <UserPlus size={16} /> Add Student
          </button>
          <button
            type="button"
            className="button secondary"
            onClick={() => { setError(''); setModal('add-mentor'); }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <GraduationCap size={16} /> Add Mentor
          </button>
          <button
            type="button"
            className="button secondary"
            onClick={() => loadAll()}
            disabled={loading}
            title="Refresh"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      {toast && (
        <div
          style={{
            background: '#d1fae5',
            color: '#065f46',
            padding: '10px 16px',
            borderRadius: 10,
            fontSize: 13,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <CheckCircle2 size={16} /> {toast}
        </div>
      )}

      {error && (
        <div
          style={{
            background: '#fee2e2',
            color: '#991b1b',
            padding: '10px 16px',
            borderRadius: 10,
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {error}
        </div>
      )}

      {/* Top Tabs */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {[
          { key: 'batches', label: `Batches (${batches.length})` },
          { key: 'mentors', label: `Mentors List (${allMentors.length})` },
          { key: 'students', label: `Students List (${allStudents.length})` },
        ].map((t) => {
          const isActive = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => { setActiveTab(t.key); setPeopleSearch(''); }}
              style={{
                padding: '8px 16px',
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 700,
                border: isActive ? '1px solid #4f46e5' : '1px solid #cbd5e1',
                background: isActive ? '#4f46e5' : '#fff',
                color: isActive ? '#fff' : '#334155',
                cursor: 'pointer',
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Main Split View: Batches List (Left) + Side Manage Panel (Right) */}
      {activeTab === 'batches' && (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: 18,
          alignItems: 'start',
        }}
      >
        {/* Left: Batches List */}
        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>All Batches ({batches.length})</h3>
            <div style={{ position: 'relative', flex: 1, maxWidth: 220 }}>
              <Search size={14} color="#64748b" style={{ position: 'absolute', left: 10, top: 10 }} />
              <input
                type="text"
                placeholder="Search batch or course…"
                value={batchSearch}
                onChange={(e) => setBatchSearch(e.target.value)}
                style={{ width: '100%', padding: '7px 10px 7px 30px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
              />
            </div>
          </div>

          {loading ? (
            <p style={{ color: '#64748b', fontSize: 13 }}>Loading batches…</p>
          ) : filteredBatches.length === 0 ? (
            <p style={{ color: '#64748b', fontSize: 13 }}>No batches found. Click &ldquo;Create Batch&rdquo; to add one.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {filteredBatches.map((b) => {
                const active = b.id === selectedBatchId;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBatchId(b.id)}
                    style={{
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: 10,
                      border: active ? '2px solid #4f46e5' : '1px solid #e2e8f0',
                      background: active ? '#eef2ff' : '#fff',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14, color: '#0f172a' }}>{b.name}</div>
                      <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
                        <BookOpen size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                        {b.courses?.title || 'No course'} · Mentor: <strong>{b.users?.full_name || 'Unassigned'}</strong>
                      </div>
                    </div>
                    <span
                      style={{
                        background: '#f1f5f9',
                        color: '#334155',
                        padding: '4px 10px',
                        borderRadius: 20,
                        fontSize: 12,
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <Users size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                      {(b.batch_members || []).length}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Side Manage Panel */}
        <div className="card" style={{ padding: 20 }}>
          {!selectedBatch ? (
            <p style={{ color: '#64748b', fontSize: 13 }}>Select a batch on the left to manage its course, mentor, and students.</p>
          ) : (
            <form onSubmit={handleSaveBatch} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: 10 }}>
                <h3 style={{ margin: 0, fontSize: 16 }}>Manage Batch: {selectedBatch.name}</h3>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: '#64748b' }}>
                  Update course, mentor, or add/remove students below.
                </p>
              </div>

              <label className="field">
                Batch Name
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                />
              </label>

              <label className="field">
                Course
                <select
                  value={editCourseId}
                  onChange={(e) => setEditCourseId(e.target.value)}
                  required
                >
                  <option value="">Select Course</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
              </label>

              <label className="field">
                Mentor
                <select
                  value={editMentorId}
                  onChange={(e) => setEditMentorId(e.target.value)}
                  required
                >
                  <option value="">Select Mentor</option>
                  {mentors.map((m) => (
                    <option key={m.id} value={m.id}>{m.full_name} ({m.email})</option>
                  ))}
                </select>
              </label>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>
                    Manage Students ({editStudentIds.length} selected)
                  </span>
                  <div style={{ display: 'flex', gap: 8, fontSize: 12 }}>
                    <button type="button" onClick={() => setEditStudentIds(students.map((s) => s.id))} style={{ background: 'none', border: 'none', color: '#4f46e5', cursor: 'pointer', fontWeight: 600 }}>
                      Select All
                    </button>
                    <button type="button" onClick={() => setEditStudentIds([])} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}>
                      Clear
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  placeholder="Filter students by name or email…"
                  value={editStudentSearch}
                  onChange={(e) => setEditStudentSearch(e.target.value)}
                  style={{ width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, marginBottom: 8 }}
                />
                <div style={{ maxHeight: 220, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 8, padding: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {filteredEditStudents.map((s) => (
                    <label key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 6px', fontSize: 13, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={editStudentIds.includes(s.id)}
                        onChange={() => setEditStudentIds((prev) => toggleId(prev, s.id))}
                      />
                      <span><strong>{s.full_name}</strong> <small style={{ color: '#64748b' }}>({s.email})</small></span>
                    </label>
                  ))}
                  {filteredEditStudents.length === 0 && (
                    <span style={{ fontSize: 12, color: '#94a3b8', padding: 6 }}>No students found.</span>
                  )}
                </div>
              </div>

              <div className="form-actions">
                <button type="submit" className="button primary" disabled={savingEdit}>
                  {savingEdit ? 'Updating…' : 'Update Batch'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
      )}

      {/* Mentors List & Students List Tabs */}
      {(activeTab === 'mentors' || activeTab === 'students') && (() => {
        const isMentorTab = activeTab === 'mentors';
        const sourceList = isMentorTab ? allMentors : allStudents;
        const q = peopleSearch.trim().toLowerCase();
        const filtered = sourceList.filter((u) => {
          const domain = isMentorTab
            ? u.mentor_profiles?.specialization || ''
            : u.student_profiles?.college_name || '';
          const haystack = `${u.full_name} ${u.email} ${domain}`.toLowerCase();
          return !q || haystack.includes(q);
        });

        return (
          <div className="card" style={{ padding: 20 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16 }}>
                  {isMentorTab ? 'Mentors List' : 'Students List'} ({filtered.length})
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: '#64748b' }}>
                  Toggle Active / Inactive to control portal login &amp; access. Inactive users cannot sign in.
                </p>
              </div>
              <div style={{ position: 'relative', minWidth: 240 }}>
                <Search size={14} color="#64748b" style={{ position: 'absolute', left: 10, top: 10 }} />
                <input
                  type="text"
                  placeholder={isMentorTab ? 'Search mentor, email, domain…' : 'Search student, email, college…'}
                  value={peopleSearch}
                  onChange={(e) => setPeopleSearch(e.target.value)}
                  style={{ width: '100%', padding: '7px 10px 7px 30px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
                />
              </div>
            </div>

            {loading ? (
              <p style={{ color: '#64748b', fontSize: 13 }}>Loading…</p>
            ) : filtered.length === 0 ? (
              <p style={{ color: '#64748b', fontSize: 13 }}>
                No {isMentorTab ? 'mentors' : 'students'} found.
              </p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                      <th style={{ padding: '10px 12px' }}>Name</th>
                      <th style={{ padding: '10px 12px' }}>Email</th>
                      <th style={{ padding: '10px 12px' }}>{isMentorTab ? 'Domain / Expertise' : 'College / Domain'}</th>
                      <th style={{ padding: '10px 12px' }}>Assigned Batches</th>
                      <th style={{ padding: '10px 12px' }}>Access Status</th>
                      <th style={{ padding: '10px 12px' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((u) => {
                      const domain = isMentorTab
                        ? u.mentor_profiles?.specialization || '—'
                        : u.student_profiles?.college_name || '—';
                      const userBatches = isMentorTab
                        ? batches.filter((b) => b.mentor_id === u.id)
                        : batches.filter((b) => (b.batch_members || []).some((m) => m.student_id === u.id));
                      const isActive = u.status === 'ACTIVE';

                      return (
                        <tr key={u.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '10px 12px', fontWeight: 700, color: '#0f172a' }}>{u.full_name}</td>
                          <td style={{ padding: '10px 12px', color: '#475569' }}>{u.email}</td>
                          <td style={{ padding: '10px 12px', color: '#334155' }}>{domain}</td>
                          <td style={{ padding: '10px 12px' }}>
                            {userBatches.length > 0 ? (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                                {userBatches.map((b) => (
                                  <span
                                    key={b.id}
                                    style={{
                                      background: '#eef2ff',
                                      color: '#4338ca',
                                      padding: '2px 8px',
                                      borderRadius: 12,
                                      fontSize: 11,
                                      fontWeight: 600,
                                    }}
                                  >
                                    {b.name}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span style={{ color: '#94a3b8' }}>Unassigned</span>
                            )}
                          </td>
                          <td style={{ padding: '10px 12px' }}>
                            <span
                              style={{
                                background: isActive ? '#d1fae5' : '#fee2e2',
                                color: isActive ? '#065f46' : '#991b1b',
                                padding: '3px 10px',
                                borderRadius: 20,
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              {isActive ? 'ACTIVE' : 'INACTIVE'}
                            </span>
                          </td>
                          <td style={{ padding: '10px 12px' }}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                              <button
                                type="button"
                                onClick={() => openEditUserModal(u, isMentorTab)}
                                style={{
                                  padding: '5px 10px',
                                  borderRadius: 8,
                                  fontSize: 12,
                                  fontWeight: 600,
                                  border: '1px solid #cbd5e1',
                                  background: '#fff',
                                  color: '#334155',
                                  cursor: 'pointer',
                                }}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={togglingUserId === u.id}
                                onClick={() => handleToggleUserStatus(u)}
                                style={{
                                  padding: '5px 10px',
                                  borderRadius: 8,
                                  fontSize: 12,
                                  fontWeight: 600,
                                  border: '1px solid',
                                  borderColor: isActive ? '#fca5a5' : '#6ee7b7',
                                  background: isActive ? '#fef2f2' : '#ecfdf5',
                                  color: isActive ? '#b91c1c' : '#047857',
                                  cursor: 'pointer',
                                }}
                              >
                                {togglingUserId === u.id
                                  ? 'Updating…'
                                  : isActive
                                    ? 'Set Inactive'
                                    : 'Set Active'}
                              </button>
                              <button
                                type="button"
                                disabled={deletingUserId === u.id}
                                onClick={() => handleDeleteUser(u)}
                                style={{
                                  padding: '5px 10px',
                                  borderRadius: 8,
                                  fontSize: 12,
                                  fontWeight: 600,
                                  border: '1px solid #fecaca',
                                  background: '#fff1f2',
                                  color: '#be123c',
                                  cursor: 'pointer',
                                }}
                              >
                                {deletingUserId === u.id ? 'Deleting…' : 'Delete'}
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
        );
      })()}

      {/* Modal 4: Edit Mentor / Student */}
      {editingUser && (
        <Modal
          title={editingUser.role === 'MENTOR' ? 'Edit Mentor' : 'Edit Student'}
          onClose={() => setEditingUser(null)}
        >
          <form onSubmit={handleSaveUserEdit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label className="field">
              Full Name
              <input
                type="text"
                value={editingUser.fullName}
                onChange={(e) => setEditingUser({ ...editingUser, fullName: e.target.value })}
                required
              />
            </label>
            <label className="field">
              Email
              <input
                type="email"
                value={editingUser.email}
                onChange={(e) => setEditingUser({ ...editingUser, email: e.target.value })}
                required
              />
            </label>
            <label className="field">
              {editingUser.role === 'MENTOR' ? 'Domain / Expertise' : 'College / Domain'}
              <input
                type="text"
                value={editingUser.domain}
                onChange={(e) => setEditingUser({ ...editingUser, domain: e.target.value })}
              />
            </label>
            <label className="field">
              Access Status
              <select
                value={editingUser.status}
                onChange={(e) => setEditingUser({ ...editingUser, status: e.target.value })}
              >
                <option value="ACTIVE">ACTIVE (Can Sign In)</option>
                <option value="INACTIVE">INACTIVE (Blocked)</option>
              </select>
            </label>
            <div className="form-actions" style={{ marginTop: 8 }}>
              <button type="button" className="button secondary" onClick={() => setEditingUser(null)}>Cancel</button>
              <button type="submit" className="button primary" disabled={savingUserEdit}>
                {savingUserEdit ? 'Updating…' : 'Update'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal 1: Create Batch */}
      {modal === 'create-batch' && (
        <Modal title="Create New Batch" onClose={() => setModal(null)}>
          <form onSubmit={handleCreateBatch} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label className="field">
              Batch Name
              <input
                type="text"
                placeholder="e.g. Digital Marketing - Dec 2026"
                value={newBatch.name}
                onChange={(e) => setNewBatch({ ...newBatch, name: e.target.value })}
                required
              />
            </label>
            <label className="field">
              Course (auto-loaded from Courses)
              <select
                value={newBatch.courseId}
                onChange={(e) => setNewBatch({ ...newBatch, courseId: e.target.value })}
                required
              >
                <option value="">Select Course</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Mentor
              <select
                value={newBatch.mentorId}
                onChange={(e) => setNewBatch({ ...newBatch, mentorId: e.target.value })}
                required
              >
                <option value="">Select Mentor</option>
                {mentors.map((m) => (
                  <option key={m.id} value={m.id}>{m.full_name} ({m.email})</option>
                ))}
              </select>
            </label>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 600 }}>Select Students ({newBatch.studentIds.length})</span>
                <button
                  type="button"
                  onClick={() => setNewBatch({ ...newBatch, studentIds: students.map((s) => s.id) })}
                  style={{ background: 'none', border: 'none', color: '#4f46e5', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}
                >
                  Select All
                </button>
              </div>
              <input
                type="text"
                placeholder="Search students…"
                value={newStudentSearch}
                onChange={(e) => setNewStudentSearch(e.target.value)}
                style={{ width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, marginBottom: 8 }}
              />
              <div style={{ maxHeight: 180, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 8, padding: 8 }}>
                {filteredNewStudents.map((s) => (
                  <label key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 6px', fontSize: 13, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={newBatch.studentIds.includes(s.id)}
                      onChange={() => setNewBatch({ ...newBatch, studentIds: toggleId(newBatch.studentIds, s.id) })}
                    />
                    <span><strong>{s.full_name}</strong> <small style={{ color: '#64748b' }}>({s.email})</small></span>
                  </label>
                ))}
              </div>
            </div>
            <div className="form-actions" style={{ marginTop: 8 }}>
              <button type="button" className="button secondary" onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className="button primary" disabled={creatingBatch}>
                {creatingBatch ? 'Creating…' : 'Create Batch'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal 2: Add Mentor */}
      {modal === 'add-mentor' && (
        <Modal title="Add Mentor" onClose={() => setModal(null)}>
          <form onSubmit={handleAddMentor} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label className="field">
              Full Name
              <input
                type="text"
                placeholder="e.g. Karthik"
                value={mentorForm.fullName}
                onChange={(e) => setMentorForm({ ...mentorForm, fullName: e.target.value })}
                required
              />
            </label>
            <label className="field">
              Email
              <input
                type="email"
                placeholder="e.g. karthik@codeemy.in"
                value={mentorForm.email}
                onChange={(e) => setMentorForm({ ...mentorForm, email: e.target.value })}
                required
              />
            </label>
            <label className="field">
              Expertise / Domain
              <input
                type="text"
                placeholder="e.g. Digital Marketing"
                value={mentorForm.expertise}
                onChange={(e) => setMentorForm({ ...mentorForm, expertise: e.target.value })}
                required
              />
            </label>
            <label className="field">
              Password <small style={{ color: '#64748b' }}>(optional — leave blank for Google Sign-In)</small>
              <input
                type="password"
                minLength={6}
                placeholder="Min 6 characters"
                value={mentorForm.password}
                onChange={(e) => setMentorForm({ ...mentorForm, password: e.target.value })}
              />
            </label>
            <div className="form-actions" style={{ marginTop: 8 }}>
              <button type="button" className="button secondary" onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className="button primary" disabled={creatingMentor}>
                {creatingMentor ? 'Creating…' : 'Create Mentor'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal 3: Add Student */}
      {modal === 'add-student' && (
        <Modal title="Add Student" onClose={() => setModal(null)}>
          <form onSubmit={handleAddStudent} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label className="field">
              Full Name
              <input
                type="text"
                placeholder="e.g. Priya"
                value={studentForm.fullName}
                onChange={(e) => setStudentForm({ ...studentForm, fullName: e.target.value })}
                required
              />
            </label>
            <label className="field">
              Email
              <input
                type="email"
                placeholder="e.g. priya@gmail.com"
                value={studentForm.email}
                onChange={(e) => setStudentForm({ ...studentForm, email: e.target.value })}
                required
              />
            </label>
            <label className="field">
              College
              <input
                type="text"
                placeholder="e.g. Anna University"
                value={studentForm.college}
                onChange={(e) => setStudentForm({ ...studentForm, college: e.target.value })}
              />
            </label>
            <label className="field">
              Assign to Existing Batch <small style={{ color: '#64748b' }}>(optional)</small>
              <select
                value={studentForm.batchId}
                onChange={(e) => setStudentForm({ ...studentForm, batchId: e.target.value })}
              >
                <option value="">None (assign later)</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} ({b.courses?.title || 'No course'})</option>
                ))}
              </select>
            </label>
            <label className="field">
              Password <small style={{ color: '#64748b' }}>(optional — leave blank for Google Sign-In)</small>
              <input
                type="password"
                minLength={6}
                placeholder="Min 6 characters"
                value={studentForm.password}
                onChange={(e) => setStudentForm({ ...studentForm, password: e.target.value })}
              />
            </label>
            <div className="form-actions" style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button type="button" className="button secondary" onClick={() => setModal(null)}>Cancel</button>
              <button
                type="button"
                className="button secondary"
                disabled={creatingStudent || !studentForm.fullName.trim() || !studentForm.email.trim()}
                onClick={() => handleAddStudent(null, true)}
              >
                {creatingStudent ? 'Saving…' : 'Save & Add Another'}
              </button>
              <button type="submit" className="button primary" disabled={creatingStudent}>
                {creatingStudent ? 'Creating…' : 'Create Student'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

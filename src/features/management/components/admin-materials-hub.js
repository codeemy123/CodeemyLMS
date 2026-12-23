'use client';
import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Bookmark,
  ChevronDown,
  Eye,
  FileText,
  Film,
  Link2,
  Menu,
  Pencil,
  Plus,
  Radio,
  Search,
  Trash2,
} from 'lucide-react';
import { api } from '@/features/database/api';
import { AdminRecordForm } from './admin-record-editor';
import MaterialPreviewModal from '@/components/ui/material-preview-modal';
import CompletedClassesTable from '@/features/database/completed-classes-table';

function formatDateTimeIST(dateVal) {
  if (!dateVal) return '—';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '—';
  return (
    d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    }) + ' IST'
  );
}

function formatDate(dateVal) {
  if (!dateVal) return '—';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

function formatBytes(bytesStr) {
  const n = Number(bytesStr);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function FileTypeIcon({ type, url }) {
  const lower = String(url || '').toLowerCase();
  if (type === 'VIDEO' || lower.endsWith('.mp4') || lower.endsWith('.webm')) {
    return <Film size={16} className="materials-file-icon video" />;
  }
  if (type === 'LINK') {
    return <Link2 size={16} className="materials-file-icon link" />;
  }
  return <FileText size={16} className="materials-file-icon pdf" />;
}

export default function AdminMaterialsHub() {
  const [tab, setTab] = useState('materials'); // materials | recordings | lectures
  const [resources, setResources] = useState([]);
  const [recordings, setRecordings] = useState([]);
  const [lessons, setLessons] = useState([]);
  const [courses, setCourses] = useState([]);
  const [modules, setModules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncingRecordings, setSyncingRecordings] = useState(false);
  const [syncNote, setSyncNote] = useState('');
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [actionMenuId, setActionMenuId] = useState(null);
  const [editorState, setEditorState] = useState(null); // { entity: 'resources' | 'lessons', record?: object }
  const [previewMaterial, setPreviewMaterial] = useState(null);

  async function loadAll() {
    setLoading(true);
    setMessage('');
    try {
      const [resData, recData, lesData, crsData, modData] = await Promise.all([
        api('/api/admin/records/resources').catch(() => ({ records: [] })),
        api('/api/class-recordings?all=1').catch(() => ({ recordings: [] })),
        api('/api/admin/records/lessons').catch(() => ({ records: [] })),
        api('/api/courses').catch(() => ({ courses: [] })),
        api('/api/admin/records/modules').catch(() => ({ records: [] })),
      ]);
      setResources(resData.records || []);
      setRecordings(recData.recordings || []);
      setLessons(lesData.records || []);
      setCourses(crsData.courses || []);
      setModules(modData.records || []);
    } catch (e) {
      setMessage(e.message || 'Could not load study materials.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  const courseMap = useMemo(() => {
    const map = new Map();
    for (const c of courses) map.set(c.id, c);
    return map;
  }, [courses]);

  const moduleCourseMap = useMemo(() => {
    const map = new Map();
    for (const m of modules) {
      if (m.id && m.course_id) map.set(m.id, m.course_id);
    }
    return map;
  }, [modules]);

  const rows = useMemo(() => {
    if (tab === 'materials') {
      return resources.map((r) => {
        const course = r.course_id ? courseMap.get(r.course_id) : null;
        return {
          id: r.id,
          entity: 'resources',
          title: r.title,
          url: r.file_url,
          type: r.resource_type || 'DOCUMENT',
          courseCount: course ? 1 : 0,
          courseTitle: course?.title || null,
          date: r.created_at,
          meta: r.resource_type || 'DOCUMENT',
          raw: r,
        };
      });
    }
    if (tab === 'recordings') {
      return recordings.map((rec, idx) => {
        const course = rec.course_id ? courseMap.get(rec.course_id) : null;
        const countLabel = rec.class_number ? `Class ${rec.class_number}` : `#${idx + 1}`;
        const batchCourse = [rec.batch_name, course?.title].filter(Boolean).join(' · ');
        const mentorBatch = [rec.mentor_name ? `Mentor: ${rec.mentor_name}` : null, batchCourse]
          .filter(Boolean)
          .join(' · ');
        return {
          id: rec.id,
          entity: 'recordings',
          title: `${countLabel} — ${rec.title || rec.class_title || 'Live Class Recording'}`,
          url: rec.url,
          type: 'VIDEO',
          courseCount: course ? 1 : 0,
          courseTitle: mentorBatch || course?.title || rec.batch_name || null,
          mentorName: rec.mentor_name || null,
          date: rec.class_start_at || rec.created_at,
          meta: rec.size ? `${rec.status || 'READY'} · ${formatBytes(rec.size)}` : (rec.status || 'RECORDING'),
          raw: rec,
        };
      });
    }
    return lessons.map((l) => {
      const courseId = moduleCourseMap.get(l.module_id);
      const course = courseId ? courseMap.get(courseId) : null;
      return {
        id: l.id,
        entity: 'lessons',
        title: l.title,
        url: l.video_url || l.resource_url,
        type: l.video_url ? 'VIDEO' : 'DOCUMENT',
        courseCount: course ? 1 : 0,
        courseTitle: course?.title || null,
        date: l.created_at,
        meta: l.duration_minutes ? `${l.duration_minutes} min` : (l.is_published ? 'Published' : 'Draft'),
        raw: l,
      };
    });
  }, [tab, resources, recordings, lessons, courseMap, moduleCourseMap]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        String(r.title || '').toLowerCase().includes(q) ||
        String(r.courseTitle || '').toLowerCase().includes(q) ||
        String(r.meta || '').toLowerCase().includes(q),
    );
  }, [rows, query]);

  const allVisibleSelected =
    filteredRows.length > 0 && filteredRows.every((r) => selectedIds.has(r.id));

  function toggleAll() {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredRows.map((r) => r.id)));
    }
  }

  function toggleOne(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleDelete(row) {
    if (row.entity !== 'resources' && row.entity !== 'lessons') return;
    if (!window.confirm(`Delete "${row.title}"?`)) return;
    try {
      await api(`/api/admin/records/${row.entity}/${row.id}`, { method: 'DELETE' });
      setActionMenuId(null);
      await loadAll();
    } catch (e) {
      setMessage(e.message || 'Delete failed.');
    }
  }

  const cards = [
    {
      key: 'materials',
      label: 'Study Materials',
      count: resources.length,
      emptyText: 'No Items',
      unit: 'items',
      icon: BookOpen,
    },
    {
      key: 'recordings',
      label: 'Live Class Recordings',
      count: recordings.length,
      emptyText: 'No Items',
      unit: 'Items',
      icon: Radio,
    },
    {
      key: 'lectures',
      label: 'Pre-Recorded Lectures',
      count: lessons.length,
      emptyText: 'No Items',
      unit: 'Items',
      icon: Bookmark,
    },
  ];

  return (
    <div className="materials-hub" onClick={() => { setAddMenuOpen(false); setActionMenuId(null); }}>
      {/* Top 3 Category Cards + Add Material */}
      <div className="materials-hub-head">
        <div className="materials-hub-tabs">
          {cards.map((card) => {
            const Icon = card.icon;
            const active = tab === card.key;
            return (
              <button
                key={card.key}
                type="button"
                className={`materials-tab-card ${active ? 'active' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setTab(card.key);
                  setSelectedIds(new Set());
                  setQuery('');
                }}
              >
                <span className="materials-tab-icon">
                  <Icon size={20} />
                </span>
                <span className="materials-tab-text">
                  <strong>{card.label}</strong>
                  <small>{card.count > 0 ? `${card.count} ${card.unit}` : card.emptyText}</small>
                </span>
              </button>
            );
          })}
        </div>

        <div className="materials-add-wrap" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="materials-add-btn"
            onClick={() => setAddMenuOpen((v) => !v)}
          >
            <Plus size={15} />
            <span>Add Material</span>
            <ChevronDown size={15} />
          </button>
          {addMenuOpen && (
            <div className="materials-dropdown">
              <button
                type="button"
                onClick={() => {
                  setAddMenuOpen(false);
                  setTab('materials');
                  setEditorState({ entity: 'resources', record: null });
                }}
              >
                <FileText size={15} /> Add Study Material
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddMenuOpen(false);
                  setTab('lectures');
                  setEditorState({ entity: 'lessons', record: null });
                }}
              >
                <Film size={15} /> Add Pre-Recorded Lecture
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Inline Create / Edit Form */}
      {editorState && (
        <section className="materials-editor-card">
          <div className="materials-editor-head">
            <h3>
              {editorState.record ? 'Edit' : 'Add'}{' '}
              {editorState.entity === 'lessons' ? 'Pre-Recorded Lecture' : 'Study Material'}
            </h3>
          </div>
          <AdminRecordForm
            entity={editorState.entity}
            record={editorState.record}
            onSaved={async () => {
              setEditorState(null);
              await loadAll();
            }}
            onCancel={() => setEditorState(null)}
          />
        </section>
      )}

      {/* Main Table Card */}
      <section className="materials-table-card">
        <div className="materials-toolbar">
          <label className="materials-search">
            <Search size={16} />
            <input
              type="text"
              placeholder="Search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search materials"
            />
          </label>
          {tab === 'recordings' && (
            <button
              type="button"
              className="button secondary"
              disabled={syncingRecordings}
              onClick={async () => {
                setSyncingRecordings(true);
                setSyncNote('');
                setMessage('');
                try {
                  const res = await api('/api/class-recordings', {
                    method: 'POST',
                    body: JSON.stringify({ action: 'auto_sync_all' }),
                  });
                  await loadAll();
                  setSyncNote(
                    `Checked ${res.checked || 0} class(es), matched ${res.matched || 0} new recording(s)${res.requeued ? `, re-queued ${res.requeued}` : ''}.${res.errors?.length ? ' Errors: ' + res.errors.join('; ') : ''}`,
                  );
                } catch (err) {
                  setMessage(err?.message || 'Sync failed.');
                } finally {
                  setSyncingRecordings(false);
                }
              }}
            >
              {syncingRecordings ? 'Syncing Zoom…' : 'Sync Zoom Recordings'}
            </button>
          )}
        </div>

        {syncNote && (
          <p role="status" style={{ color: '#0284c7', margin: '0 0 12px', fontSize: 13, fontWeight: 600 }}>
            {syncNote}
          </p>
        )}

        {message && (
          <p role="alert" style={{ color: '#dc2626', margin: '0 0 12px', fontSize: 13 }}>
            {message}
          </p>
        )}

        {tab === 'recordings' ? (
          <CompletedClassesTable
            rows={recordings
              .filter((rec) => {
                const q = query.trim().toLowerCase();
                if (!q) return true;
                return (
                  String(rec.class_title || rec.title || '').toLowerCase().includes(q) ||
                  String(rec.mentor_name || '').toLowerCase().includes(q) ||
                  String(rec.batch_name || '').toLowerCase().includes(q) ||
                  String(rec.course_title || '').toLowerCase().includes(q)
                );
              })
              .map((rec) => ({
                ...rec,
                class_type: 'Live Class',
              }))}
            loading={loading}
            emptyText="No completed class recordings found yet."
          />
        ) : (
        <div className="materials-table-wrap">
          <table className="materials-table">
            <thead>
              <tr>
                <th style={{ width: 42 }}>
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleAll}
                    aria-label="Select all"
                  />
                </th>
                <th>{tab === 'recordings' ? 'Class & Recording' : 'File'}</th>
                <th>{tab === 'recordings' ? 'Mentor · Batch / Course' : 'Course'}</th>
                <th>{tab === 'recordings' ? 'Date & Time' : 'Date'}</th>
                <th>{tab === 'recordings' ? 'Status / Size' : tab === 'lectures' ? 'Duration' : 'Type'}</th>
                <th style={{ width: 80, textAlign: 'center' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="materials-empty-cell">
                    Loading materials…
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="materials-empty-cell">
                    No items found. Click <strong>Add Material</strong> to upload or link one.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selectedIds.has(row.id)}
                        onChange={() => toggleOne(row.id)}
                        aria-label={`Select ${row.title}`}
                      />
                    </td>
                    <td>
                      <div className="materials-file-cell">
                        <FileTypeIcon type={row.type} url={row.url} />
                        {row.url ? (
                          <button
                            type="button"
                            className="materials-file-link"
                            style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}
                            onClick={() => setPreviewMaterial(row)}
                          >
                            {row.title}
                          </button>
                        ) : (
                          <span className="materials-file-title">{row.title}</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <span className="materials-course-link" title={row.courseTitle || 'Unmapped'}>
                        {tab === 'recordings'
                          ? (row.courseTitle || 'Unmapped')
                          : `${row.courseCount} Mapped Course${row.courseTitle ? ` · ${row.courseTitle}` : ''}`}
                      </span>
                    </td>
                    <td className="materials-date-cell">
                      {tab === 'recordings' ? formatDateTimeIST(row.date) : formatDate(row.date)}
                    </td>
                    <td className="materials-size-cell">{row.meta}</td>
                    <td style={{ textAlign: 'center', position: 'relative' }}>
                      <button
                        type="button"
                        className="materials-action-btn"
                        aria-label={`Actions for ${row.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setActionMenuId((prev) => (prev === row.id ? null : row.id));
                        }}
                      >
                        <Menu size={16} />
                      </button>
                      {actionMenuId === row.id && (
                        <div className="materials-row-menu" onClick={(e) => e.stopPropagation()}>
                          {row.url && (
                            <button
                              type="button"
                              onClick={() => {
                                setActionMenuId(null);
                                setPreviewMaterial(row);
                              }}
                            >
                              <Eye size={14} /> View File
                            </button>
                          )}
                          {(row.entity === 'resources' || row.entity === 'lessons') && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setActionMenuId(null);
                                  setEditorState({ entity: row.entity, record: row.raw });
                                }}
                              >
                                <Pencil size={14} /> Edit
                              </button>
                              <button
                                type="button"
                                className="danger"
                                onClick={() => handleDelete(row)}
                              >
                                <Trash2 size={14} /> Delete
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        )}
      </section>
      <MaterialPreviewModal
        material={previewMaterial}
        onClose={() => setPreviewMaterial(null)}
      />
    </div>
  );
}

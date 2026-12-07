'use client';
import { useEffect, useState } from 'react';
import { Clock, ArrowUpRight, ArrowLeft, BookOpen, ImagePlus, X, Pencil, Trash2, Users, ClipboardList, FileText } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/context/workspace-context';
import { api } from './api';
import { uploadFile } from '@/lib/uploads';
import CompletedClassesTable from './completed-classes-table';

function formatDuration(course) {
  if (course.level && course.level.trim()) return course.level.trim();
  if (course.duration_hours && Number(course.duration_hours) > 0) {
    return `${course.duration_hours} Hours`;
  }
  return 'Self-paced';
}

export default function DatabaseCourses() {
  const { role } = useWorkspace();
  const [courses, setCourses] = useState([]);
  const [message, setMessage] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [courseClasses, setCourseClasses] = useState([]);
  const [courseClassesLoading, setCourseClassesLoading] = useState(false);
  const [courseClassesError, setCourseClassesError] = useState('');
  const [busy, setBusy] = useState(false);

  async function openCourseView(course) {
    setViewing(course);
    setCourseClasses([]);
    setCourseClassesError('');
    setCourseClassesLoading(true);
    try {
      const data = await api('/api/class-recordings?courseId=' + encodeURIComponent(course.id));
      setCourseClasses(data.completedClasses || []);
    } catch (err) {
      setCourseClasses([]);
      setCourseClassesError(err?.message || 'Unable to load completed classes.');
    } finally {
      setCourseClassesLoading(false);
    }
  }

  // Thumbnail upload state for Create / Edit form
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [thumbnailPreview, setThumbnailPreview] = useState('');
  const [uploadingThumb, setUploadingThumb] = useState(false);

  async function refresh() {
    try {
      setCourses((await api('/api/courses')).courses || []);
      setLoaded(true);
    } catch (e) {
      setMessage(e.message);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  function startEdit(course) {
    setEditing(course);
    setThumbnailUrl(course.thumbnail || '');
    setThumbnailPreview(course.thumbnail || '');
    setMessage('');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function cancelEdit() {
    setEditing(null);
    setThumbnailUrl('');
    setThumbnailPreview('');
  }

  async function removeCourse(course) {
    if (typeof window !== 'undefined' && !window.confirm(`Remove course "${course.title}"?`)) {
      return;
    }
    setMessage('');
    try {
      await api('/api/admin/records/courses/' + course.id, { method: 'DELETE' });
      if (editing?.id === course.id) cancelEdit();
      await refresh();
      setMessage('Course removed.');
    } catch (e) {
      setMessage(e.message);
      if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  async function handleThumbnailPick(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingThumb(true);
    setMessage('');
    try {
      const localUrl = URL.createObjectURL(file);
      setThumbnailPreview(localUrl);
      const uploaded = await uploadFile(file);
      const url = uploaded?.data || uploaded?.download || uploaded?.url || uploaded?.fileUrl || '';
      if (!url) throw new Error('Could not get uploaded thumbnail URL.');
      setThumbnailUrl(url);
    } catch (err) {
      setMessage(err.message || 'Thumbnail upload failed.');
      setThumbnailPreview(editing?.thumbnail || '');
    } finally {
      setUploadingThumb(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {message && (
        <div
          role="status"
          style={{
            background: '#eef2ff',
            color: '#3730a3',
            padding: '10px 14px',
            borderRadius: 10,
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {message}
        </div>
      )}

      {role === 'Admin' && (
        <section className="card" style={{ padding: 24 }}>
          <h2 style={{ marginTop: 0 }}>{editing ? 'Edit Course' : 'Create Course'}</h2>
          <form
            className="auth-form"
            key={editing?.id || 'new'}
            onSubmit={async (event) => {
              event.preventDefault();
              const data = Object.fromEntries(new FormData(event.currentTarget));
              data.thumbnail = thumbnailUrl;
              setBusy(true);
              try {
                await api('/api/courses' + (editing ? '/' + editing.id : ''), {
                  method: editing ? 'PATCH' : 'POST',
                  body: JSON.stringify(data),
                });
                const wasEditing = Boolean(editing);
                cancelEdit();
                event.currentTarget.reset();
                await refresh();
                setMessage(wasEditing ? 'Course changes saved.' : 'Course created.');
              } catch (e) {
                setMessage(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
              <label>
                Title
                <input name="title" defaultValue={editing?.title || ''} required maxLength={255} placeholder="e.g. Digital Marketing" />
              </label>
              <label>
                Category
                <input name="category" defaultValue={editing?.category || ''} maxLength={150} placeholder="e.g. Marketing" />
              </label>
              <label>
                Duration
                <input name="level" defaultValue={editing?.level || ''} maxLength={50} placeholder="e.g. 3 Months" />
              </label>
              <label>
                Status
                <select name="status" defaultValue={editing?.status || 'PUBLISHED'}>
                  <option value="PUBLISHED">PUBLISHED</option>
                  <option value="DRAFT">DRAFT</option>
                  <option value="ARCHIVED">ARCHIVED</option>
                </select>
              </label>
            </div>

            <label>
              Course Thumbnail Image <small style={{ color: '#64748b' }}>(recommended 16:9 banner)</small>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginTop: 6 }}>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '8px 14px',
                    borderRadius: 8,
                    border: '1px dashed #94a3b8',
                    background: '#f8fafc',
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: 600,
                    color: '#334155',
                    margin: 0,
                  }}
                >
                  <ImagePlus size={16} />
                  {uploadingThumb ? 'Uploading…' : thumbnailPreview ? 'Change Image' : 'Upload Thumbnail'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleThumbnailPick}
                    disabled={uploadingThumb}
                    style={{ display: 'none' }}
                  />
                </label>

                {thumbnailPreview && (
                  <div style={{ position: 'relative', width: 140, height: 80, borderRadius: 8, overflow: 'hidden', border: '1px solid #cbd5e1' }}>
                    <img src={thumbnailPreview} alt="Course thumbnail preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    <button
                      type="button"
                      onClick={() => { setThumbnailUrl(''); setThumbnailPreview(''); }}
                      title="Remove thumbnail"
                      style={{
                        position: 'absolute',
                        top: 4,
                        right: 4,
                        background: 'rgba(15,23,42,0.75)',
                        color: '#fff',
                        border: 'none',
                        borderRadius: '50%',
                        width: 22,
                        height: 22,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <X size={13} />
                    </button>
                  </div>
                )}
              </div>
            </label>

            <label>
              Description
              <textarea
                name="description"
                rows={3}
                defaultValue={editing?.description || ''}
                placeholder="Write a clear course overview (first 3 lines appear on the card; full text appears on View)."
              />
            </label>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button type="submit" className="button primary" disabled={busy || uploadingThumb}>
                {busy ? 'Saving…' : editing ? 'Save Changes' : 'Create Course'}
              </button>
              {editing && (
                <button type="button" className="button secondary" onClick={cancelEdit}>
                  Cancel Edit
                </button>
              )}
            </div>
          </form>
        </section>
      )}

      {/* Professional Course Cards Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))',
          gap: 20,
        }}
      >
        {courses.map((course) => {
          const durationText = formatDuration(course);
          return (
            <article
              key={course.id}
              className="card"
              style={{
                padding: 0,
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                border: '1px solid #e2e8f0',
                borderRadius: 14,
                background: '#fff',
              }}
            >
              {/* Thumbnail Banner */}
              <div
                onClick={() => openCourseView(course)}
                style={{
                  position: 'relative',
                  width: '100%',
                  aspectRatio: '16 / 9',
                  background: course.thumbnail
                    ? '#f1f5f9'
                    : 'linear-gradient(135deg, #312e81 0%, #4f46e5 55%, #7c3aed 100%)',
                  overflow: 'hidden',
                  cursor: 'pointer',
                }}
              >
                {course.thumbnail ? (
                  <img
                    src={course.thumbnail}
                    alt={course.title}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                ) : (
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'rgba(255,255,255,0.85)',
                      gap: 6,
                      padding: 16,
                      textAlign: 'center',
                    }}
                  >
                    <BookOpen size={30} />
                    <span style={{ fontSize: 13, fontWeight: 700 }}>{course.category || 'Course'}</span>
                  </div>
                )}
                <span
                  style={{
                    position: 'absolute',
                    right: 10,
                    bottom: 10,
                    background: '#0284c7',
                    color: '#fff',
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '4px 10px',
                    borderRadius: 20,
                    boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
                  }}
                >
                  {course.activeBatchCount ?? course.batches?.length ?? 0} Active {(course.activeBatchCount ?? course.batches?.length ?? 0) === 1 ? 'Batch' : 'Batches'}
                </span>
              </div>

              {/* Card Body */}
              <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', flex: 1, gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#475569', fontWeight: 600 }}>
                  <Clock size={14} color="#4f46e5" />
                  <span>Duration - {durationText}</span>
                </div>

                <h3
                  onClick={() => openCourseView(course)}
                  style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a', lineHeight: 1.35, cursor: 'pointer' }}
                >
                  {course.title}
                </h3>

                <p
                  style={{
                    margin: 0,
                    fontSize: 13,
                    color: '#64748b',
                    lineHeight: 1.5,
                    display: '-webkit-box',
                    WebkitLineClamp: 3,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                    minHeight: '4.5em',
                  }}
                >
                  {course.description || 'Explore structured lessons, live classes, and guided practice in this program.'}
                </p>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '8px 0 2px',
                    fontSize: 12,
                    color: '#475569',
                    fontWeight: 600,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Users size={13} color="#0284c7" /> {course.studentCount ?? 0} Students
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <ClipboardList size={13} color="#0284c7" /> {course.quizCount ?? 0} Quiz
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <FileText size={13} color="#0284c7" /> {course.materialCount ?? 0} Study Material
                  </span>
                </div>

                {/* Card Footer */}
                <div
                  style={{
                    marginTop: 'auto',
                    paddingTop: 12,
                    borderTop: '1px solid #f1f5f9',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  {role === 'Admin' ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => startEdit(course)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '6px 10px',
                          borderRadius: 8,
                          border: '1px solid #cbd5e1',
                          background: '#fff',
                          color: '#334155',
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <Pencil size={12} /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => removeCourse(course)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '6px 10px',
                          borderRadius: 8,
                          border: '1px solid #fecaca',
                          background: '#fff1f2',
                          color: '#be123c',
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <Trash2 size={12} /> Remove
                      </button>
                    </div>
                  ) : (
                    <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>
                      {course.category || 'Program'}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => openCourseView(course)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '7px 14px',
                      borderRadius: 8,
                      border: '1px solid #bae6fd',
                      background: '#f0f9ff',
                      color: '#0284c7',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      marginLeft: 'auto',
                    }}
                  >
                    VIEW <ArrowUpRight size={14} />
                  </button>
                </div>
              </div>
            </article>
          );
        })}

        {loaded && !courses.length && (
          <div className="card" style={{ padding: 24, gridColumn: '1 / -1' }}>
            <p style={{ margin: 0, color: '#64748b' }}>No courses assigned yet.</p>
          </div>
        )}
      </div>

      {/* Course Full-Screen Details View */}
      {viewing && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            width: '100vw',
            height: '100vh',
            background: '#f8fafc',
            overflowY: 'auto',
            zIndex: 1000,
          }}
        >
          <div
            style={{
              position: 'sticky',
              top: 0,
              zIndex: 10,
              background: '#fff',
              borderBottom: '1px solid #e2e8f0',
              padding: '12px 24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
              <button
                type="button"
                onClick={() => setViewing(null)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '7px 14px',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  background: '#fff',
                  color: '#0f172a',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <ArrowLeft size={15} /> Back to Courses
              </button>
              <span style={{ fontSize: 16, fontWeight: 700, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {viewing.title}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setViewing(null)}
              aria-label="Close course view"
              style={{ background: '#f1f5f9', border: 'none', borderRadius: 8, width: 34, height: 34, cursor: 'pointer', fontSize: 16, color: '#475569', flexShrink: 0 }}
            >
              ✕
            </button>
          </div>

          <div
            style={{
              width: '100%',
              maxWidth: 1280,
              margin: '0 auto',
              padding: '24px 24px 48px',
              display: 'flex',
              flexDirection: 'column',
              gap: 20,
            }}
          >
            <div
              style={{
                background: '#fff',
                borderRadius: 16,
                border: '1px solid #e2e8f0',
                overflow: 'hidden',
                boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
              }}
            >
              {viewing.thumbnail && (
                <div style={{ width: '100%', maxHeight: 300, overflow: 'hidden', background: '#f1f5f9' }}>
                  <img src={viewing.thumbnail} alt={viewing.title} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                </div>
              )}

              <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {viewing.category && (
                    <span style={{ background: '#eef2ff', color: '#4338ca', padding: '3px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600 }}>
                      {viewing.category}
                    </span>
                  )}
                  <span style={{ background: '#f1f5f9', color: '#334155', padding: '3px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600 }}>
                    Duration: {formatDuration(viewing)}
                  </span>
                  <span style={{ background: '#ecfdf5', color: '#047857', padding: '3px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600 }}>
                    {viewing.status}
                  </span>
                </div>

                <h2 style={{ margin: 0, fontSize: 24, color: '#0f172a' }}>{viewing.title}</h2>

                <div style={{ fontSize: 14, color: '#334155', lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>
                  {viewing.description || 'No description provided.'}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, paddingTop: 4, fontSize: 13, color: '#475569', fontWeight: 600 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Users size={15} color="#0284c7" /> {viewing.studentCount ?? 0} Students
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <ClipboardList size={15} color="#0284c7" /> {viewing.quizCount ?? 0} Quiz
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <FileText size={15} color="#0284c7" /> {viewing.materialCount ?? 0} Study Material
                  </span>
                </div>

                <div style={{ background: '#f8fafc', borderRadius: 10, padding: 14, fontSize: 13, color: '#475569', display: 'flex', flexWrap: 'wrap', gap: 20 }}>
                  <div><strong>Mentor:</strong> {viewing.users?.full_name || 'Assigned via Batch'}</div>
                  {viewing.batches?.length > 0 && (
                    <div>
                      <strong>Batches:</strong> {viewing.batches.map((b) => b.name).join(', ')}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div style={{ background: '#fff', borderRadius: 16, border: '1px solid #e2e8f0', padding: 24 }}>
              <h3 style={{ margin: '0 0 14px', fontSize: 18, color: '#0f172a' }}>Completed Classes &amp; Recordings</h3>
              {courseClassesError && (
                <p style={{ margin: '0 0 12px', color: '#dc2626', fontSize: 13 }}>{courseClassesError}</p>
              )}
              <CompletedClassesTable
                rows={courseClasses}
                loading={courseClassesLoading}
                emptyText="No completed live classes recorded for this course yet."
              />
            </div>

            {viewing.course_modules?.length > 0 && (
              <div style={{ background: '#fff', borderRadius: 16, border: '1px solid #e2e8f0', padding: 24 }}>
                <h3 style={{ margin: '0 0 14px', fontSize: 18, color: '#0f172a' }}>Course Modules &amp; Lessons</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {viewing.course_modules.map((mod) => (
                    <div key={mod.id} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 12 }}>
                      <strong style={{ fontSize: 14, color: '#0f172a' }}>{mod.title}</strong>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
                        {mod.lessons.map((lesson) => (
                          <div key={lesson.id} style={{ fontSize: 13 }}>
                            {role === 'Student' ? (
                              <a href={'/student/progress?lesson=' + lesson.id} style={{ color: '#4f46e5', fontWeight: 600 }}>
                                ▶ {lesson.title}
                              </a>
                            ) : (
                              <span style={{ color: '#475569' }}>• {lesson.title}</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

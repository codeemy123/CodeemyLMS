'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, X } from 'lucide-react';
import { api } from './api';
import { useWorkspace } from '@/features/workspace/context/workspace-context';
import AnnouncementPoster from '@/components/ui/announcement-poster';

function normalizePreviewUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) return '';
  try {
    const parsed = new URL(url, 'https://local');
    const host = parsed.hostname.toLowerCase();
    // Convert Google Drive /view or ?id= links into embeddable /preview URLs
    if (host === 'drive.google.com') {
      const fileMatch = parsed.pathname.match(/\/file\/d\/([^/]+)/);
      const id = fileMatch?.[1] || parsed.searchParams.get('id');
      if (id) return `https://drive.google.com/file/d/${id}/preview`;
    }
    if (host === 'docs.google.com') {
      return url.replace(/\/(edit|view)(\?.*)?$/i, '/preview$2');
    }
    // Convert YouTube watch/short links into embeddable URLs
    if (host === 'youtu.be') {
      const id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      if (id) return `https://www.youtube.com/embed/${id}`;
    }
    if (host === 'www.youtube.com' || host === 'youtube.com' || host === 'm.youtube.com') {
      const v = parsed.searchParams.get('v');
      if (v) return `https://www.youtube.com/embed/${v}`;
      const shortsMatch = parsed.pathname.match(/^\/shorts\/([^/]+)/);
      if (shortsMatch?.[1]) return `https://www.youtube.com/embed/${shortsMatch[1]}`;
    }
  } catch {
    // Keep raw URL fallback
  }
  return url;
}

function materialPreviewKind(material) {
  const url = String(material?.file_url || '');
  let target = url.toLowerCase();
  try {
    const parsed = new URL(url, 'https://local');
    const key = parsed.searchParams.get('key');
    target = (key || parsed.pathname || url).toLowerCase();
  } catch {
    // Keep raw URL fallback
  }
  const type = String(material?.resource_type || '').toUpperCase();
  if (/\.(png|jpe?g|webp|gif|svg|avif)(\?|$)/i.test(target) || type === 'IMAGE') return 'image';
  if (/\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(target)) return 'video';
  if (type === 'VIDEO' && !/youtube\.com|youtu\.be|drive\.google\.com/i.test(url)) return 'video';
  if (/\.pdf(\?|$)/i.test(target)) return 'pdf';
  return 'other';
}

export default function DatabaseWorkflows({ kind, title, description }) {
  const { role } = useWorkspace();
  const [lessonId, setLessonId] = useState('');
  const [activeMaterial, setActiveMaterial] = useState(null);
  const [data, setData] = useState({ records: [] }),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  async function refresh() {
    try {
      const result = await api('/api/workflows/' + kind);
      setData(result);
      if (kind === 'progress')
        setLessonId(
          (previous) =>
            previous ||
            new URLSearchParams(window.location.search).get('lesson') ||
            result.records[0]?.id ||
            '',
        );
    } catch (e) {
      setMessage(e.message);
    }
  }
  useEffect(() => {
    refresh();
    if (kind === 'announcements') {
      const timer = setInterval(refresh, 30000);
      return () => clearInterval(timer);
    }
  }, [kind]);
  async function send(body) {
    setBusy(true);
    try {
      await api('/api/workflows/' + kind, { method: 'POST', body: JSON.stringify(body) });
      await refresh();
      setMessage('Saved successfully.');
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="database-workflows">
      {title && (
        <section className="card workflow-card workflow-intro">
          <h2>{title}</h2>
          <p>{description}</p>
        </section>
      )}
      {message && <p role="status">{message}</p>}
      {kind === 'queries' && role === 'Student' && (
        <section className="card workflow-card">
          <h2>{title || 'Ask your mentor'}</h2>
          <form
            className="auth-form"
            onSubmit={(e) => {
              e.preventDefault();
              send(Object.fromEntries(new FormData(e.currentTarget)));
            }}
          >
            <label>
              Course
              <select name="courseId" required>
                <option value="">Select your course</option>
                {data.courses?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Subject
              <input name="subject" required maxLength={255} />
            </label>
            <label>
              Batch
              <select name="batchId">
                <option value="">Use my only batch / course mentor</option>
                {data.batches?.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Question
              <textarea name="message" required maxLength={10000} />
            </label>
            <button disabled={busy}>Send to mentor</button>
          </form>
        </section>
      )}
      {kind === 'progress' && (
        <section className="card workflow-card">
          <h2>Your learning progress</h2>
          <p>
            {data.records.filter((r) => r.lesson_progress?.some((p) => p.is_completed)).length} of{' '}
            {data.records.length} published lessons completed
          </p>
          <label>
            Choose a lesson
            <select value={lessonId} onChange={(e) => setLessonId(e.target.value)}>
              {data.records.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.course_modules.title} / {r.title}
                </option>
              ))}
            </select>
          </label>
        </section>
      )}
      {data.records
        .filter((r) => kind !== 'progress' || r.id === lessonId)
        .map((r) => (
          <article
            className={
              'card workflow-card' + (kind === 'announcements' ? ' announcement-card' : '')
            }
            key={r.id}
          >
            <h2>{r.title || r.subject}</h2>
            {kind === 'performance' && (
              <>
                <p>{r.batch}</p>
                <p>
                  Lessons: {r.completed} / {r.lessons}
                </p>
                <p>Attendance: {r.attendance === null ? 'Not marked yet' : r.attendance + '%'}</p>
                <p>Evaluated submissions: {r.evaluated}</p>
              </>
            )}
            <p>{r.description || r.message}</p>
            {kind === 'announcements' && (
              <>
                <AnnouncementPoster record={r} />
                <p className="announcement-published">
                  {r.published_at
                    ? new Date(r.published_at).toLocaleString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                      }) + ' IST'
                    : ''}
                </p>
              </>
            )}
            {kind === 'materials' && (
              <div style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="btn primary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  onClick={() => setActiveMaterial(r)}
                >
                  <Eye size={16} /> View
                </button>
              </div>
            )}
            {kind === 'progress' && (
              <>
                <p>{r.course_modules.title}</p>
                {r.video_url && (
                  <video
                    controls
                    preload="metadata"
                    src={r.video_url}
                    onLoadedMetadata={(e) => {
                      e.currentTarget.currentTime =
                        r.lesson_progress?.[0]?.last_position_seconds || 0;
                    }}
                    onPause={(e) =>
                      role === 'Student' &&
                      send({ id: r.id, position: e.currentTarget.currentTime })
                    }
                    onEnded={() => role === 'Student' && send({ id: r.id, completed: true })}
                  />
                )}
                <p style={{ whiteSpace: 'pre-wrap' }}>{r.content}</p>
                {r.resource_url && (
                  <a href={r.resource_url} target="_blank" rel="noreferrer">
                    Lesson resource
                  </a>
                )}
                {role === 'Student' && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      send({ id: r.id, completed: !r.lesson_progress?.[0]?.is_completed })
                    }
                  >
                    {r.lesson_progress?.[0]?.is_completed ? 'Mark incomplete' : 'Mark complete'}
                  </button>
                )}
              </>
            )}
            {kind === 'queries' && (
              <>
                <p>
                  {r.users?.full_name} · {r.status}
                </p>
                {r.query_replies.map((reply) => (
                  <blockquote key={reply.id}>
                    <strong>{reply.users.full_name}</strong>
                    <p>{reply.message}</p>
                  </blockquote>
                ))}
                <form
                  className="auth-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    send({
                      action: 'reply',
                      id: r.id,
                      message: f.get('message'),
                      resolve: f.get('resolve') === 'on',
                    });
                  }}
                >
                  <label>
                    Reply
                    <textarea name="message" required maxLength={10000} />
                  </label>
                  {role !== 'Student' && (
                    <label>
                      <input type="checkbox" name="resolve" /> Mark resolved
                    </label>
                  )}
                  <button disabled={busy}>Send reply</button>
                </form>
              </>
            )}
            {kind === 'projects' && (
              <>
                <p style={{ whiteSpace: 'pre-wrap' }}>{r.instructions}</p>
                <p>Due: {r.due_date ? new Date(r.due_date).toLocaleString() : 'No deadline'}</p>
                {role === 'Student' && !r.project_submissions.length && (
                  <form
                    className="auth-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      send({ id: r.id, ...Object.fromEntries(new FormData(e.currentTarget)) });
                    }}
                  >
                    <label>
                      Repository URL
                      <input name="repositoryUrl" type="url" pattern="https://.*" />
                    </label>
                    <label>
                      Live URL
                      <input name="liveUrl" type="url" pattern="https://.*" />
                    </label>
                    <label>
                      Your work
                      <textarea name="description" required maxLength={20000} />
                    </label>
                    <button disabled={busy}>Submit project</button>
                  </form>
                )}
                {r.project_submissions.map((s) => (
                  <section key={s.id}>
                    <h3>{s.users.full_name}</h3>
                    <p>{s.description}</p>
                    {s.repository_url && (
                      <a href={s.repository_url} target="_blank" rel="noreferrer">
                        Repository
                      </a>
                    )}{' '}
                    {s.live_url && (
                      <a href={s.live_url} target="_blank" rel="noreferrer">
                        Live project
                      </a>
                    )}
                    <p>Score: {s.marks_awarded ?? 'Awaiting review'} / 100</p>
                    <p>{s.feedback}</p>
                    {role !== 'Student' && (
                      <form
                        className="auth-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const f = new FormData(e.currentTarget);
                          send({
                            action: 'evaluate',
                            id: s.id,
                            marks: Number(f.get('marks')),
                            feedback: f.get('feedback'),
                          });
                        }}
                      >
                        <label>
                          Marks
                          <input
                            name="marks"
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            required
                            defaultValue={s.marks_awarded ?? ''}
                          />
                        </label>
                        <label>
                          Feedback
                          <textarea name="feedback" defaultValue={s.feedback || ''} />
                        </label>
                        <button disabled={busy}>Save evaluation</button>
                      </form>
                    )}
                  </section>
                ))}
              </>
            )}
          </article>
        ))}
      {!data.records.length && (
        <section className="card empty">
          <h2>No records yet</h2>
          <p>Your assigned content will appear here when it is published.</p>
        </section>
      )}
      {activeMaterial && typeof document !== 'undefined' && (() => {
        const previewKind = materialPreviewKind(activeMaterial);
        const url = normalizePreviewUrl(activeMaterial.file_url);
        const pdfUrl = url ? `${url}${url.includes('#') ? '&' : '#'}toolbar=0&navpanes=0&scrollbar=1` : '';
        return createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={activeMaterial.title || 'Learning material preview'}
            onClick={() => setActiveMaterial(null)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.72)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 16,
              zIndex: 9999,
            }}
          >
            <div
              className="card"
              onClick={(e) => e.stopPropagation()}
              onContextMenu={(e) => e.preventDefault()}
              style={{
                width: '100%',
                maxWidth: 920,
                maxHeight: '90vh',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                padding: 20,
                overflow: 'hidden',
                background: '#fff',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>{activeMaterial.title}</h2>
                  {activeMaterial.description && (
                    <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
                      {activeMaterial.description}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="Close preview"
                  onClick={() => setActiveMaterial(null)}
                  style={{
                    border: '1px solid #e2e8f0',
                    background: '#fff',
                    borderRadius: 8,
                    padding: 6,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                  }}
                >
                  <X size={18} />
                </button>
              </div>
              <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
                {!url ? (
                  <p style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>
                    No file or preview URL is attached to this learning material.
                  </p>
                ) : previewKind === 'image' ? (
                  <img
                    src={url}
                    alt={activeMaterial.title}
                    draggable={false}
                    style={{
                      maxWidth: '100%',
                      maxHeight: '72vh',
                      objectFit: 'contain',
                      display: 'block',
                      margin: '0 auto',
                      borderRadius: 8,
                    }}
                  />
                ) : previewKind === 'video' ? (
                  <video
                    src={url}
                    controls
                    controlsList="nodownload noplaybackrate"
                    disablePictureInPicture
                    playsInline
                    style={{
                      width: '100%',
                      maxHeight: '72vh',
                      borderRadius: 8,
                      background: '#000',
                    }}
                  />
                ) : previewKind === 'pdf' ? (
                  <iframe
                    src={pdfUrl}
                    title={activeMaterial.title}
                    style={{
                      width: '100%',
                      height: '72vh',
                      border: 'none',
                      borderRadius: 8,
                      background: '#fff',
                    }}
                  />
                ) : (
                  <iframe
                    src={url}
                    title={activeMaterial.title}
                    allow="autoplay; fullscreen"
                    style={{
                      width: '100%',
                      height: '72vh',
                      border: 'none',
                      borderRadius: 8,
                      background: '#fff',
                    }}
                  />
                )}
              </div>
            </div>
          </div>,
          document.body,
        );
      })()}
    </div>
  );
}

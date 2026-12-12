'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, Printer, Send, Eye, RefreshCw, Ban, Edit3 } from 'lucide-react';
import CertificateTemplate, { CERTIFICATE_TEMPLATES } from '@/components/ui/certificate-template';

function todayDDMMYYYY() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed.');
  return data;
}

export default function CertificateStudio({ mode = 'ADMIN' }) {
  const isAdmin = mode === 'ADMIN';
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [certificates, setCertificates] = useState([]);
  const [students, setStudents] = useState([]);
  const [courses, setCourses] = useState([]);

  const [templateType, setTemplateType] = useState('COURSE');
  const [studentId, setStudentId] = useState('');
  const [courseId, setCourseId] = useState('');
  const [studentName, setStudentName] = useState('Krishna Kumar');
  const [domainTitle, setDomainTitle] = useState(CERTIFICATE_TEMPLATES.COURSE.defaultDomain);
  const [durationText, setDurationText] = useState(CERTIFICATE_TEMPLATES.COURSE.defaultDuration);
  const [issuedDateText, setIssuedDateText] = useState(todayDDMMYYYY());
  const [certificateNumber, setCertificateNumber] = useState('');
  const [bodyText, setBodyText] = useState(CERTIFICATE_TEMPLATES.COURSE.defaultBody);
  const [footerNote, setFooterNote] = useState(CERTIFICATE_TEMPLATES.COURSE.defaultFooter);

  const [previewCert, setPreviewCert] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const certsRes = await apiJson('/api/certificates');
      const list = certsRes.certificates || [];
      setCertificates(list);
      if (isAdmin) {
        const [pplRes, crsRes] = await Promise.all([
          apiJson('/api/people').catch(() => ({ users: [] })),
          apiJson('/api/courses').catch(() => ({ courses: [] })),
        ]);
        const studentList = (pplRes.users || []).filter((u) => u.role === 'STUDENT' && u.status === 'ACTIVE');
        const courseList = crsRes.courses || [];
        setStudents(studentList);
        setCourses(courseList);
        if (studentList.length && !studentId) {
          setStudentId(studentList[0].id);
          setStudentName(studentList[0].full_name || 'Student Name');
        }
        if (courseList.length && !courseId) {
          setCourseId(courseList[0].id);
          setDomainTitle(courseList[0].title || CERTIFICATE_TEMPLATES.COURSE.defaultDomain);
        }
      } else if (list.length > 0) {
        setPreviewCert(list[0]);
      }
    } catch (err) {
      setError(err.message || 'Unable to load certificates.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, studentId, courseId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function switchTemplate(nextType) {
    const prevPreset = CERTIFICATE_TEMPLATES[templateType];
    const nextPreset = CERTIFICATE_TEMPLATES[nextType];
    setTemplateType(nextType);
    if (!bodyText.trim() || bodyText === prevPreset.defaultBody) {
      setBodyText(nextPreset.defaultBody);
    }
    if (!footerNote.trim() || footerNote === prevPreset.defaultFooter) {
      setFooterNote(nextPreset.defaultFooter);
    }
    if (!durationText.trim() || durationText === prevPreset.defaultDuration) {
      setDurationText(nextPreset.defaultDuration);
    }
  }

  function handleStudentChange(nextId) {
    setStudentId(nextId);
    const s = students.find((u) => u.id === nextId);
    if (s?.full_name) setStudentName(s.full_name);
  }

  function handleCourseChange(nextId) {
    setCourseId(nextId);
    const c = courses.find((item) => item.id === nextId);
    if (c?.title) setDomainTitle(c.title);
  }

  function loadIntoEditor(cert) {
    const meta = cert.meta || {};
    const nextType = meta.templateType === 'INTERNSHIP' ? 'INTERNSHIP' : 'COURSE';
    const preset = CERTIFICATE_TEMPLATES[nextType];
    setTemplateType(nextType);
    setStudentId(cert.student_id);
    setCourseId(cert.course_id);
    setStudentName(meta.studentName || cert.users?.full_name || '');
    setDomainTitle(meta.domainTitle || cert.courses?.title || preset.defaultDomain);
    setDurationText(meta.durationText || preset.defaultDuration);
    setIssuedDateText(
      meta.issuedDateText || (cert.issued_at ? new Date(cert.issued_at).toLocaleDateString('en-GB') : todayDDMMYYYY()),
    );
    setCertificateNumber(cert.certificate_number || '');
    setBodyText(meta.bodyText || preset.defaultBody);
    setFooterNote(meta.footerNote || preset.defaultFooter);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleIssue(e) {
    e.preventDefault();
    if (!studentId || !courseId) {
      setError('Please select a Student and a Course / Program.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await apiJson('/api/certificates', {
        method: 'POST',
        body: JSON.stringify({
          action: 'issue',
          studentId,
          courseId,
          templateType,
          studentName: studentName.trim(),
          domainTitle: domainTitle.trim(),
          durationText: durationText.trim(),
          issuedDateText: issuedDateText.trim(),
          certificateNumber: certificateNumber.trim(),
          bodyText: bodyText.trim(),
          footerNote: footerNote.trim(),
        }),
      });
      setMessage(
        `Certificate issued to ${studentName} (${res.certificate?.certificate_number || 'Issued'})! Student can view & download it now.`,
      );
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not issue certificate.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeOrReissue(cert, action) {
    const reason =
      typeof window !== 'undefined'
        ? window.prompt(
            action === 'revoke' ? 'Reason for revoking this certificate:' : 'Reason for reissuing with a new ID:',
          )
        : '';
    if (!reason || !reason.trim()) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await apiJson('/api/certificates', {
        method: 'POST',
        body: JSON.stringify({ id: cert.id, action, reason: reason.trim() }),
      });
      setMessage(action === 'revoke' ? 'Certificate revoked.' : 'Certificate reissued with a new ID.');
      await loadData();
    } catch (err) {
      setError(err.message || 'Action failed.');
    } finally {
      setBusy(false);
    }
  }

  const activePreviewProps = useMemo(() => {
    if (!isAdmin && previewCert) {
      const meta = previewCert.meta || {};
      const type = meta.templateType === 'INTERNSHIP' ? 'INTERNSHIP' : 'COURSE';
      const preset = CERTIFICATE_TEMPLATES[type];
      return {
        templateType: type,
        studentName: meta.studentName || previewCert.users?.full_name || 'Student',
        domainTitle: meta.domainTitle || previewCert.courses?.title || preset.defaultDomain,
        durationText: meta.durationText || preset.defaultDuration,
        issuedDateText:
          meta.issuedDateText ||
          (previewCert.issued_at ? new Date(previewCert.issued_at).toLocaleDateString('en-GB') : ''),
        bodyText: meta.bodyText || preset.defaultBody,
        footerNote: meta.footerNote || preset.defaultFooter,
        certificateNumber: previewCert.certificate_number,
      };
    }
    return {
      templateType,
      studentName,
      domainTitle,
      durationText,
      issuedDateText,
      bodyText,
      footerNote,
      certificateNumber,
    };
  }, [
    isAdmin,
    previewCert,
    templateType,
    studentName,
    domainTitle,
    durationText,
    issuedDateText,
    bodyText,
    footerNote,
    certificateNumber,
  ]);

  if (!isAdmin) {
    return (
      <div className="stack" style={{ gap: 20 }}>
        <div className="card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Award size={20} color="#b48a32" /> My Certificates
              </h2>
              <p style={{ margin: '4px 0 0', color: '#64748b', fontSize: 13 }}>
                View, print, or save your verified CodeEmy Course &amp; Internship certificates as PDF.
              </p>
            </div>
            {previewCert && !previewCert.revoked && (
              <button
                type="button"
                className="button primary"
                onClick={() => window.print()}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Printer size={16} /> Print / Save PDF
              </button>
            )}
          </div>
          {error && <p className="auth-error" style={{ marginTop: 12 }}>{error}</p>}
        </div>

        {loading ? (
          <div className="card" style={{ padding: 24, color: '#64748b' }}>Loading certificates…</div>
        ) : certificates.length === 0 ? (
          <div className="card" style={{ padding: 24, color: '#64748b' }}>
            No certificates have been issued to your account yet.
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 340px) 1fr', gap: 20, alignItems: 'start' }}>
            <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <strong style={{ fontSize: 14 }}>Issued Certificates ({certificates.length})</strong>
              {certificates.map((cert) => {
                const selected = previewCert?.id === cert.id;
                const meta = cert.meta || {};
                return (
                  <button
                    key={cert.id}
                    type="button"
                    onClick={() => setPreviewCert(cert)}
                    style={{
                      textAlign: 'left',
                      padding: 12,
                      borderRadius: 10,
                      border: selected ? '2px solid #4f46e5' : '1px solid #e2e8f0',
                      background: selected ? '#eef2ff' : '#fff',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 13.5, color: '#0f172a' }}>
                      {meta.domainTitle || cert.courses?.title}
                    </div>
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 3 }}>
                      {meta.templateType === 'INTERNSHIP' ? 'Internship Certificate' : 'Course Completion'} · {cert.certificate_number}
                    </div>
                    {cert.revoked && (
                      <span style={{ display: 'inline-block', marginTop: 4, fontSize: 11, color: '#be123c', fontWeight: 700 }}>
                        REVOKED
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {previewCert && (
              <div className="card" style={{ padding: 20 }}>
                {previewCert.revoked ? (
                  <p style={{ color: '#be123c', fontWeight: 600 }}>This certificate has been revoked by Admin.</p>
                ) : (
                  <CertificateTemplate {...activePreviewProps} />
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="card" style={{ padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Award size={22} color="#b48a32" /> Certificate Studio &amp; Issue Center
            </h2>
            <p style={{ margin: '4px 0 0', color: '#64748b', fontSize: 13 }}>
              Choose Course Completion or Internship Completion template, edit content, preview live, and issue directly to a student.
            </p>
          </div>
          <button
            type="button"
            className="button secondary"
            onClick={() => window.print()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Printer size={15} /> Print / Save PDF
          </button>
        </div>
        {message && (
          <div style={{ marginTop: 12, padding: '10px 14px', borderRadius: 8, background: '#ecfdf5', color: '#047857', fontSize: 13, fontWeight: 600 }}>
            {message}
          </div>
        )}
        {error && (
          <div style={{ marginTop: 12, padding: '10px 14px', borderRadius: 8, background: '#fff1f2', color: '#be123c', fontSize: 13, fontWeight: 600 }}>
            {error}
          </div>
        )}
      </div>

      {/* Editor + Live Preview */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 20, alignItems: 'start' }}>
        <form className="card" onSubmit={handleIssue} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {Object.values(CERTIFICATE_TEMPLATES).map((tpl) => {
              const active = templateType === tpl.key;
              return (
                <button
                  key={tpl.key}
                  type="button"
                  onClick={() => switchTemplate(tpl.key)}
                  style={{
                    flex: 1,
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: active ? '2px solid #4f46e5' : '1px solid #cbd5e1',
                    background: active ? '#eef2ff' : '#fff',
                    color: active ? '#3730a3' : '#334155',
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  {tpl.label}
                </button>
              );
            })}
          </div>

          <label className="field">
            Select Student
            <select value={studentId} onChange={(e) => handleStudentChange(e.target.value)} required>
              <option value="">Choose student…</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} ({s.email})
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            Select Course / Program
            <select value={courseId} onChange={(e) => handleCourseChange(e.target.value)} required>
              <option value="">Choose course…</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            Student Name (on Certificate)
            <input
              type="text"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="e.g. Krishna Kumar"
              required
            />
          </label>

          <label className="field">
            Domain / Course Title (on Certificate)
            <input
              type="text"
              value={domainTitle}
              onChange={(e) => setDomainTitle(e.target.value)}
              placeholder="e.g. Full Stack Web Development"
              required
            />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label className="field">
              Duration
              <input
                type="text"
                value={durationText}
                onChange={(e) => setDurationText(e.target.value)}
                placeholder="e.g. 2 Months"
                required
              />
            </label>
            <label className="field">
              Issued On
              <input
                type="text"
                value={issuedDateText}
                onChange={(e) => setIssuedDateText(e.target.value)}
                placeholder="DD/MM/YYYY"
                required
              />
            </label>
          </div>

          <label className="field">
            Certificate ID <small style={{ color: '#64748b' }}>(optional — auto-generated if blank)</small>
            <input
              type="text"
              value={certificateNumber}
              onChange={(e) => setCertificateNumber(e.target.value)}
              placeholder="Auto-generated CE-..."
            />
          </label>

          <label className="field">
            Certificate Body Content
            <textarea
              rows={4}
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
            />
          </label>

          <label className="field">
            Footer Note
            <input
              type="text"
              value={footerNote}
              onChange={(e) => setFooterNote(e.target.value)}
            />
          </label>

          <button
            type="submit"
            className="button primary"
            disabled={busy || !studentId || !courseId}
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4 }}
          >
            <Send size={15} />
            {busy ? 'Issuing…' : 'Issue Certificate to Student'}
          </button>
        </form>

        <div className="card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <strong style={{ fontSize: 14, color: '#0f172a' }}>Live Certificate Preview</strong>
            <span style={{ fontSize: 12, color: '#64748b' }}>
              {CERTIFICATE_TEMPLATES[templateType]?.label}
            </span>
          </div>
          <CertificateTemplate {...activePreviewProps} />
        </div>
      </div>

      {/* Issued Certificates Table */}
      <div className="card" style={{ padding: 20 }}>
        <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Issued Certificates ({certificates.length})</h3>
        {loading ? (
          <p style={{ color: '#64748b', margin: 0 }}>Loading issued certificates…</p>
        ) : certificates.length === 0 ? (
          <p style={{ color: '#64748b', margin: 0 }}>No certificates issued yet.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                  <th style={{ padding: '10px 12px' }}>Student</th>
                  <th style={{ padding: '10px 12px' }}>Domain / Program</th>
                  <th style={{ padding: '10px 12px' }}>Template</th>
                  <th style={{ padding: '10px 12px' }}>Certificate ID</th>
                  <th style={{ padding: '10px 12px' }}>Issued On</th>
                  <th style={{ padding: '10px 12px' }}>Status</th>
                  <th style={{ padding: '10px 12px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {certificates.map((cert) => {
                  const meta = cert.meta || {};
                  return (
                    <tr key={cert.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '10px 12px', fontWeight: 600 }}>
                        {meta.studentName || cert.users?.full_name || '—'}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        {meta.domainTitle || cert.courses?.title || '—'}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        {meta.templateType === 'INTERNSHIP' ? 'Internship' : 'Course'}
                      </td>
                      <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: 12 }}>
                        {cert.certificate_number}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        {meta.issuedDateText || (cert.issued_at ? new Date(cert.issued_at).toLocaleDateString('en-GB') : '—')}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <span
                          style={{
                            padding: '2px 8px',
                            borderRadius: 12,
                            fontSize: 11,
                            fontWeight: 700,
                            background: cert.revoked ? '#ffe4e6' : '#dcfce7',
                            color: cert.revoked ? '#be123c' : '#15803d',
                          }}
                        >
                          {cert.revoked ? 'Revoked' : 'Issued'}
                        </span>
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="button secondary"
                            style={{ padding: '4px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                            onClick={() => loadIntoEditor(cert)}
                          >
                            <Edit3 size={12} /> Edit / Preview
                          </button>
                          <a
                            href={`/api/certificates/${cert.id}/download`}
                            target="_blank"
                            rel="noreferrer"
                            className="button secondary"
                            style={{ padding: '4px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}
                          >
                            <Eye size={12} /> PDF
                          </a>
                          <button
                            type="button"
                            className="button secondary"
                            style={{ padding: '4px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                            onClick={() => handleRevokeOrReissue(cert, 'reissue')}
                          >
                            <RefreshCw size={12} /> Reissue
                          </button>
                          {!cert.revoked && (
                            <button
                              type="button"
                              className="button secondary"
                              style={{ padding: '4px 10px', fontSize: 12, color: '#be123c', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                              onClick={() => handleRevokeOrReissue(cert, 'revoke')}
                            >
                              <Ban size={12} /> Revoke
                            </button>
                          )}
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
    </div>
  );
}

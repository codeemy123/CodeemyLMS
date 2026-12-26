'use client';
import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, CheckCircle2 } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/context/workspace-context';
import { api } from './api';
import DatabaseAssessments from './assessments';
import ContentProtectionGuard from '@/components/ui/content-protection-guard';

function makeMcqQuestion() {
  return {
    id: crypto.randomUUID(),
    questionType: 'MCQ',
    questionText: '',
    marks: 1,
    options: [
      { optionText: '', isCorrect: true },
      { optionText: '', isCorrect: false },
      { optionText: '', isCorrect: false },
      { optionText: '', isCorrect: false },
    ],
  };
}

function makeTextQuestion(type, defaultMarks) {
  return {
    id: crypto.randomUUID(),
    questionType: type,
    questionText: '',
    marks: defaultMarks,
    options: [],
  };
}

export default function QuizBuilder() {
  const { role } = useWorkspace();
  const isCreator = role === 'Admin' || role === 'Mentor';

  const [courses, setCourses] = useState([]);
  const [batches, setBatches] = useState([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [courseId, setCourseId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [endAt, setEndAt] = useState('');
  const [passingMarks, setPassingMarks] = useState('');
  const [questions, setQuestions] = useState(() => [makeMcqQuestion()]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!isCreator) return;
    Promise.all([api('/api/courses'), api('/api/batches')])
      .then(([c, b]) => {
        setCourses(c.courses || []);
        setBatches(b.batches || []);
      })
      .catch((e) => setError(e.message));
  }, [isCreator]);

  const courseBatches = useMemo(
    () => (courseId ? batches.filter((b) => b.course_id === courseId) : batches),
    [batches, courseId]
  );

  const totalMarks = useMemo(
    () => questions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0),
    [questions]
  );

  function updateQuestion(id, patch) {
    setQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  }

  function updateOption(qId, optIdx, textVal) {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        const nextOpts = q.options.map((o, idx) =>
          idx === optIdx ? { ...o, optionText: textVal } : o
        );
        return { ...q, options: nextOpts };
      })
    );
  }

  function setCorrectOption(qId, optIdx) {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        const nextOpts = q.options.map((o, idx) => ({
          ...o,
          isCorrect: idx === optIdx,
        }));
        return { ...q, options: nextOpts };
      })
    );
  }

  function removeQuestion(id) {
    setQuestions((prev) => (prev.length > 1 ? prev.filter((q) => q.id !== id) : prev));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await api('/api/assessments', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          courseId,
          batchId: batchId || null,
          durationMinutes: Number(durationMinutes) || 30,
          passingMarks: passingMarks === '' ? undefined : Number(passingMarks),
          endAt: endAt ? new Date(endAt).toISOString() : null,
          status: 'PUBLISHED',
          questions: questions.map((q) => ({
            questionType: q.questionType,
            questionText: q.questionText,
            marks: Number(q.marks),
            options: q.options,
          })),
        }),
      });
      setTitle('');
      setDescription('');
      setBatchId('');
      setEndAt('');
      setPassingMarks('');
      setQuestions([makeMcqQuestion()]);
      setMessage('Quiz created and published! Students can now attempt it, and evaluated scores will appear on the Leaderboard.');
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err.message || 'Could not create quiz.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ContentProtectionGuard enabled={role === 'Mentor'}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {isCreator && (
        <section className="card" style={{ padding: 24 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <div>
              <h2 style={{ margin: 0 }}>Create Quiz (MCQ, 2-Mark &amp; 5-Mark)</h2>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
                1-Mark MCQs are auto-graded. 2-Mark &amp; 5-Mark answers are evaluated by Mentor/Admin and update the Leaderboard.
              </p>
            </div>
            <span
              style={{
                background: '#eef2ff',
                color: '#4338ca',
                padding: '6px 14px',
                borderRadius: 20,
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              Questions: {questions.length} · Total Marks: {totalMarks}
            </span>
          </div>

          {message && (
            <div
              style={{
                background: '#d1fae5',
                color: '#065f46',
                padding: '10px 14px',
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 14,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <CheckCircle2 size={16} /> {message}
            </div>
          )}

          {error && (
            <div
              style={{
                background: '#fee2e2',
                color: '#991b1b',
                padding: '10px 14px',
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 14,
              }}
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="auth-form">
            <label>
              Quiz Title
              <input
                type="text"
                placeholder="e.g. Digital Marketing Weekly Quiz 1"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </label>

            <label>
              Description / Instructions
              <textarea
                rows={2}
                placeholder="Optional instructions for students"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
              <label>
                Course
                <select
                  value={courseId}
                  onChange={(e) => { setCourseId(e.target.value); setBatchId(''); }}
                  required
                >
                  <option value="">Choose course</option>
                  {courses.map((c) => (
                    <option value={c.id} key={c.id}>{c.title}</option>
                  ))}
                </select>
              </label>

              <label>
                Batch
                <select value={batchId} onChange={(e) => setBatchId(e.target.value)}>
                  <option value="">All course students</option>
                  {courseBatches.map((b) => (
                    <option value={b.id} key={b.id}>{b.name}</option>
                  ))}
                </select>
              </label>

              <label>
                Duration (minutes)
                <input
                  type="number"
                  min={5}
                  max={480}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  required
                />
              </label>

              <label>
                Passing Marks <small style={{ color: '#64748b' }}>(optional)</small>
                <input
                  type="number"
                  min={0}
                  max={totalMarks}
                  placeholder={String(Math.ceil(totalMarks * 0.4))}
                  value={passingMarks}
                  onChange={(e) => setPassingMarks(e.target.value)}
                />
              </label>

              <label>
                Deadline <small style={{ color: '#64748b' }}>(optional)</small>
                <input
                  type="datetime-local"
                  value={endAt}
                  onChange={(e) => setEndAt(e.target.value)}
                />
              </label>
            </div>

            {/* Questions Section */}
            <div style={{ marginTop: 18, borderTop: '1px solid #e2e8f0', paddingTop: 16 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontSize: 16 }}>Questions</h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => setQuestions((prev) => [...prev, makeMcqQuestion()])}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  >
                    <Plus size={14} /> 1-Mark MCQ
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => setQuestions((prev) => [...prev, makeTextQuestion('SHORT_ANSWER', 2)])}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  >
                    <Plus size={14} /> 2-Mark Short Answer
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => setQuestions((prev) => [...prev, makeTextQuestion('LONG_ANSWER', 5)])}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  >
                    <Plus size={14} /> 5-Mark Long Answer
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {questions.map((q, idx) => {
                  const isMcq = q.questionType === 'MCQ' || q.questionType === 'MULTIPLE_SELECT';
                  const typeLabel =
                    q.questionType === 'MCQ'
                      ? 'Multiple Choice (Auto-Graded)'
                      : q.questionType === 'SHORT_ANSWER'
                        ? 'Short Answer (2-Mark)'
                        : 'Long Answer (5-Mark)';

                  return (
                    <div
                      key={q.id}
                      style={{
                        border: '1px solid #cbd5e1',
                        borderRadius: 10,
                        padding: 16,
                        background: '#f8fafc',
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                        <span style={{ fontWeight: 700, fontSize: 13, color: '#1e293b' }}>
                          Q{idx + 1} · {typeLabel}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, margin: 0 }}>
                            Marks:
                            <input
                              type="number"
                              min={1}
                              max={100}
                              value={q.marks}
                              onChange={(e) => updateQuestion(q.id, { marks: e.target.value })}
                              style={{ width: 65, padding: '4px 8px' }}
                              required
                            />
                          </label>
                          {questions.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeQuestion(q.id)}
                              style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600 }}
                            >
                              <Trash2 size={14} /> Remove
                            </button>
                          )}
                        </div>
                      </div>

                      <textarea
                        rows={2}
                        placeholder={`Enter Question ${idx + 1} text…`}
                        value={q.questionText}
                        onChange={(e) => updateQuestion(q.id, { questionText: e.target.value })}
                        required
                        style={{ width: '100%', marginBottom: isMcq ? 10 : 0 }}
                      />

                      {isMcq && (() => {
                        const correctIdx = Math.max(0, q.options.findIndex((o) => o.isCorrect));
                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                              <span style={{ fontSize: 12, fontWeight: 600, color: '#475569' }}>
                                Options (select the correct answer below):
                              </span>
                              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#065f46', margin: 0 }}>
                                Correct Answer:
                                <select
                                  value={correctIdx}
                                  onChange={(e) => setCorrectOption(q.id, Number(e.target.value))}
                                  aria-label={`Correct answer for question ${idx + 1}`}
                                  style={{
                                    padding: '4px 10px',
                                    borderRadius: 6,
                                    border: '1px solid #10b981',
                                    background: '#ecfdf5',
                                    color: '#065f46',
                                    fontWeight: 700,
                                    fontSize: 12,
                                  }}
                                >
                                  {q.options.map((_, oIdx) => (
                                    <option key={oIdx} value={oIdx}>
                                      Option {oIdx + 1} ({String.fromCharCode(65 + oIdx)})
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                              {q.options.map((opt, oIdx) => (
                                <div
                                  key={oIdx}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 8,
                                    background: opt.isCorrect ? '#ecfdf5' : '#fff',
                                    border: opt.isCorrect ? '1.5px solid #10b981' : '1px solid #cbd5e1',
                                    borderRadius: 8,
                                    padding: '6px 10px',
                                  }}
                                >
                                  <input
                                    type="radio"
                                    name={`correct-${q.id}`}
                                    checked={opt.isCorrect}
                                    onChange={() => setCorrectOption(q.id, oIdx)}
                                    title={`Set Option ${oIdx + 1} (${String.fromCharCode(65 + oIdx)}) as correct answer`}
                                  />
                                  <span style={{ fontSize: 11, fontWeight: 700, color: '#64748b', minWidth: 16 }}>
                                    {oIdx + 1}.
                                  </span>
                                  <input
                                    type="text"
                                    placeholder={`Option ${oIdx + 1} (${String.fromCharCode(65 + oIdx)})`}
                                    value={opt.optionText}
                                    onChange={(e) => updateOption(q.id, oIdx, e.target.value)}
                                    required
                                    style={{ border: 'none', background: 'transparent', width: '100%', outline: 'none', fontSize: 13 }}
                                  />
                                  {opt.isCorrect && (
                                    <span
                                      style={{
                                        fontSize: 11,
                                        fontWeight: 700,
                                        color: '#065f46',
                                        background: '#d1fae5',
                                        padding: '2px 7px',
                                        borderRadius: 12,
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      ✓ Answer
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })()}

                      {!isMcq && (
                        <p style={{ margin: '8px 0 0', fontSize: 12, color: '#64748b' }}>
                          Written answer question ({q.marks} Marks) — students type their response and Mentor / Admin grades it after submission.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div style={{ marginTop: 16 }}>
              <button type="submit" className="button primary" disabled={busy}>
                {busy ? 'Publishing Quiz…' : `Create & Publish Quiz (${totalMarks} Marks)`}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Existing Assessments / Quizzes List, Attempt & Evaluation */}
      <DatabaseAssessments key={refreshKey} />
      </div>
    </ContentProtectionGuard>
  );
}

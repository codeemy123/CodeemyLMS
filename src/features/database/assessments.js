'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { useWorkspace } from '@/features/workspace/context/workspace-context';
import { AssessmentAccessRequest } from './assessment-access';
import ContentProtectionGuard from '@/components/ui/content-protection-guard';
export default function DatabaseAssessments() {
  const { role } = useWorkspace();
  const [list, setList] = useState([]),
    [session, setSession] = useState(null),
    [answers, setAnswers] = useState({}),
    [message, setMessage] = useState(''),
    [seconds, setSeconds] = useState(0),
    [busy, setBusy] = useState(false);
  const current = useRef(null),
    answerRef = useRef({}),
    saving = useRef(false);
  const [evaluation, setEvaluation] = useState(null);
  const [reopenRequests, setReopenRequests] = useState([]);
  const [locking, setLocking] = useState(false);
  const [editingScheduleId, setEditingScheduleId] = useState(null);
  const [scheduleEndAt, setScheduleEndAt] = useState('');
  const lockReason = useRef(null);
  const fullscreenActiveRef = useRef(false);
  current.current = session;
  answerRef.current = answers;
  async function refresh() {
    try {
      const [data, access] = await Promise.all([
        api('/api/assessments'),
        role === 'Student' ? api('/api/assessment-reopens') : Promise.resolve({ requests: [] }),
      ]);
      setList(data.assessments);
      setReopenRequests(access.requests);
    } catch (e) {
      setMessage(e.message);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  async function persist(submit = false, reason = 'submitted') {
    const active = current.current;
    if (!active || active.attempt.status !== 'IN_PROGRESS') return;
    if (submit && !lockReason.current) lockReason.current = reason;
    if (lockReason.current) {
      submit = true;
      reason = lockReason.current;
      setLocking(true);
    }
    if (saving.current) {
      if (!submit) return;
      await new Promise((resolve) => {
        const wait = setInterval(() => {
          if (!saving.current) {
            clearInterval(wait);
            resolve();
          }
        }, 50);
      });
      return persist(submit, reason);
    }
    saving.current = true;
    try {
      const result = await api('/api/assessment-attempts/' + active.attempt.id, {
        method: 'PATCH',
        body: JSON.stringify({
          submit,
          reason,
          answers: Object.entries(answerRef.current).map(([questionId, value]) => ({
            questionId,
            ...value,
          })),
        }),
      });
      setSession((s) => (s ? { ...s, ...result } : s));
      current.current = { ...active, ...result };
      if (result.attempt.status !== 'IN_PROGRESS') {
        lockReason.current = null;
        setLocking(false);
        setMessage('Assessment submitted.');
        fullscreenActiveRef.current = false;
        if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
          await document.exitFullscreen().catch(() => {});
        }
        await refresh();
      }
      return result;
    } catch (e) {
      setMessage(e.message);
    } finally {
      saving.current = false;
    }
  }
  useEffect(() => {
    if (session?.attempt.status !== 'IN_PROGRESS') return;
    const timer = setInterval(() => {
      const left = Math.max(
        0,
        Math.ceil(
          (new Date(current.current.deadline).getTime() -
            Date.now() -
            current.current.clockOffset) /
            1000,
        ),
      );
      setSeconds(left);
      if (!left) persist(true, 'timeout');
    }, 1000);
    const save = setInterval(() => persist(), 5000);
    const hidden = () => {
      if (document.hidden) persist(true, 'hidden');
    };
    const fullscreen = () => {
      if (fullscreenActiveRef.current && !document.fullscreenElement && !document.webkitFullscreenElement) {
        persist(true, 'fullscreen');
      }
    };
    const before = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    const pageExit = () => {
      if (current.current?.attempt.status === 'IN_PROGRESS')
        fetch('/api/assessment-attempts/' + current.current.attempt.id, {
          method: 'PATCH',
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ submit: true, reason: 'page_exit' }),
        }).catch(() => {});
    };
    const leave = async (e) => {
      e.preventDefault();
      setMessage('Submitting your assessment before leaving…');
      const result = await persist(true, 'navigation');
      if (result?.attempt.status !== 'IN_PROGRESS' && result?.attempt) e.detail.navigate();
    };
    const blur = () => persist(true, 'focus');
    const size = { width: window.innerWidth, height: window.innerHeight };
    const resize = () => {
      if (
        Math.abs(window.innerWidth - size.width) > 150 ||
        (Math.abs(window.innerHeight - size.height) > 150 &&
          !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName))
      )
        persist(true, 'resize');
    };
    document.addEventListener('visibilitychange', hidden);
    document.addEventListener('fullscreenchange', fullscreen);
    window.addEventListener('beforeunload', before);
    window.addEventListener('pagehide', pageExit);
    window.addEventListener('codeemy-assessment-leave', leave);
    window.addEventListener('blur', blur);
    window.addEventListener('resize', resize);
    return () => {
      clearInterval(timer);
      clearInterval(save);
      document.removeEventListener('visibilitychange', hidden);
      document.removeEventListener('fullscreenchange', fullscreen);
      window.removeEventListener('beforeunload', before);
      window.removeEventListener('pagehide', pageExit);
      window.removeEventListener('codeemy-assessment-leave', leave);
      window.removeEventListener('blur', blur);
      window.removeEventListener('resize', resize);
    };
  }, [session?.attempt.id, session?.attempt.status]);
  return (
    <ContentProtectionGuard enabled={role === 'Student' || role === 'Mentor'}>
      <section className="card workflow-card">
      <p role="status">{message}</p>
      {evaluation && (
        <form
          className="auth-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            try {
              await api('/api/assessment-attempts/' + evaluation.attempt.id + '/evaluation', {
                method: 'POST',
                body: JSON.stringify({
                  marks: evaluation.questions
                    .filter((q) => ['SHORT_ANSWER', 'LONG_ANSWER'].includes(q.question_type))
                    .map((q) => ({ questionId: q.id, score: Number(form.get(q.id)) })),
                }),
              });
              setEvaluation(null);
              await refresh();
            } catch (err) {
              setMessage(err.message);
            }
          }}
        >
          <h2>Written answer evaluation</h2>
          {evaluation.questions
            .filter((q) => ['SHORT_ANSWER', 'LONG_ANSWER'].includes(q.question_type))
            .map((q) => (
              <label key={q.id}>
                {q.question_text}
                <p>
                  {evaluation.attempt.answers.find((a) => a.question_id === q.id)?.answer_text ||
                    'No answer'}
                </p>
                <input
                  name={q.id}
                  type="number"
                  min="0"
                  max={Number(q.marks)}
                  step="0.01"
                  required
                  defaultValue={
                    evaluation.attempt.answers.find((a) => a.question_id === q.id)?.marks_awarded ??
                    0
                  }
                />
              </label>
            ))}
          <button>Save marks</button>
          <button type="button" onClick={() => setEvaluation(null)}>
            Cancel
          </button>
        </form>
      )}
      {session ? (
        <>
          <h2>
            {session.attempt.status === 'IN_PROGRESS'
              ? `Time remaining: ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
              : `Status: ${session.attempt.status}`}
          </h2>
          {session.attempt.status !== 'IN_PROGRESS' ? (
            <>
              <p>Score: {session.attempt.score ?? 'Awaiting evaluation'}</p>
              <p>This attempt is closed. Another attempt requires Admin approval.</p>
              <AssessmentAccessRequest
                attemptId={session.attempt.id}
                request={reopenRequests.find((r) => r.attemptId === session.attempt.id)}
                onSaved={refresh}
              />
              <button onClick={() => setSession(null)}>Back to assessments</button>
            </>
          ) : locking ? (
            <div className="assessment-access-box" role="status">
              <h3>Attempt locked</h3>
              <p>Saving your answers and closing this attempt. You cannot continue answering.</p>
              <button
                className="btn"
                onClick={() => persist(true, lockReason.current || 'submitted')}
              >
                Retry submission
              </button>
            </div>
          ) : (
            <>
              <p>
                Your answers save every 5 seconds. Leaving this tab or fullscreen submits the
                attempt. Reloading or re-entering closes this one-time attempt. Another attempt
                requires Admin approval.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 12 }}>
                {session.questions.map((q, i) => (
                  <fieldset
                    key={q.id}
                    style={{
                      border: '1px solid #cbd5e1',
                      borderRadius: 12,
                      padding: '16px 18px',
                      margin: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <legend style={{ fontWeight: 700, fontSize: 15, padding: '0 6px' }}>
                      {i + 1}. {q.question_text} ({q.marks} marks)
                    </legend>
                    {['SHORT_ANSWER', 'LONG_ANSWER'].includes(q.question_type) ? (
                      <textarea
                        aria-label={'Answer ' + (i + 1)}
                        rows={q.question_type === 'LONG_ANSWER' ? 5 : 3}
                        placeholder="Type your answer here..."
                        value={answers[q.id]?.answerText || ''}
                        onChange={(e) =>
                          setAnswers((a) => ({ ...a, [q.id]: { answerText: e.target.value } }))
                        }
                        style={{ width: '100%', padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }}
                      />
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {q.question_options.map((o) => {
                          const checked = answers[q.id]?.selectedOptionIds?.includes(o.id) || false;
                          return (
                            <label
                              key={o.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 10,
                                padding: '10px 12px',
                                borderRadius: 8,
                                border: checked ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                                cursor: 'pointer',
                              }}
                            >
                              <input
                                type={q.question_type === 'MULTIPLE_SELECT' ? 'checkbox' : 'radio'}
                                name={q.id}
                                checked={checked}
                                onChange={(e) =>
                                  setAnswers((a) => ({
                                    ...a,
                                    [q.id]: {
                                      selectedOptionIds:
                                        q.question_type === 'MULTIPLE_SELECT'
                                          ? e.target.checked
                                            ? [...(a[q.id]?.selectedOptionIds || []), o.id]
                                            : (a[q.id]?.selectedOptionIds || []).filter(
                                                (id) => id !== o.id,
                                              )
                                          : [o.id],
                                    },
                                  }))
                                }
                              />
                              <span>{o.option_text}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </fieldset>
                ))}
              </div>
              <div style={{ marginTop: 18 }}>
                <button className="btn" onClick={() => persist(true)}>
                  Submit assessment
                </button>
              </div>
            </>
          )}
        </>
      ) : (
        <>
          {list.map((a) => {
            const latest = a.assessment_attempts[0];
            const request = reopenRequests.find((r) => r.attemptId === latest?.id);
            const retry = request?.status === 'APPROVED' && !request.used;
            const outside = retry
              ? new Date() < new Date(request.openAt) || new Date() >= new Date(request.closeAt)
              : (a.start_at && new Date() < new Date(a.start_at)) ||
                (a.end_at && new Date() >= new Date(a.end_at));
            return (
              <article key={a.id} className="workflow-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h2 style={{ margin: 0 }}>{a.title}</h2>
                {a.description && (
                  <p style={{ margin: 0, whiteSpace: 'pre-line', lineHeight: 1.6 }}>{a.description}</p>
                )}
                <p style={{ margin: 0, fontWeight: 600 }}>
                  {a.batches?.name || 'Course assessment'} · {a.duration_minutes} minutes
                </p>
                <p style={{ margin: 0, fontSize: 13, opacity: 0.85 }}>
                  Available:{' '}
                  {a.start_at
                    ? new Date(a.start_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
                    : 'When published'}{' '}
                  →{' '}
                  {a.end_at
                    ? new Date(a.end_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
                    : 'No closing date'}{' '}
                  (IST)
                </p>
                {retry && (
                  <p>
                    Admin-approved window: {new Date(request.openAt).toLocaleString()} →{' '}
                    {new Date(request.closeAt).toLocaleString()}
                  </p>
                )}
                {role === 'Student' ? (
                  <>
                    <button
                      className="btn"
                      disabled={busy || ((!latest || retry) && outside)}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const el = document.documentElement;
                          const reqFs = el.requestFullscreen || el.webkitRequestFullscreen;
                          if ((!latest || retry) && !document.fullscreenElement && typeof reqFs === 'function') {
                            try {
                              await reqFs.call(el);
                              fullscreenActiveRef.current = Boolean(
                                document.fullscreenElement || document.webkitFullscreenElement,
                              );
                            } catch {
                              fullscreenActiveRef.current = false;
                            }
                          } else {
                            fullscreenActiveRef.current = Boolean(document.fullscreenElement);
                          }
                          const data = await api('/api/assessments/' + a.id + '/attempt', {
                            method: 'POST',
                            body: JSON.stringify({ reopen: Boolean(retry) }),
                          });
                          const nextAnswers = Object.fromEntries(
                            data.answers.map((v) => [
                              v.question_id,
                              {
                                answerText: v.answer_text || '',
                                selectedOptionIds: v.selected_option_ids,
                              },
                            ]),
                          );
                          setAnswers(nextAnswers);
                          setSeconds(
                            Math.max(
                              0,
                              Math.ceil(
                                (new Date(data.deadline).getTime() -
                                  new Date(data.serverTime).getTime()) /
                                  1000,
                              ),
                            ),
                          );
                          lockReason.current = null;
                          setLocking(false);
                          setSession({
                            ...data,
                            clockOffset: new Date(data.serverTime).getTime() - Date.now(),
                          });
                        } catch (e) {
                          setMessage(e.message);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {retry
                        ? 'Start approved attempt'
                        : latest
                          ? latest.status === 'IN_PROGRESS'
                            ? 'Close interrupted attempt'
                            : 'View result'
                          : outside
                            ? 'Outside access window'
                            : 'Start assessment'}
                    </button>
                    {latest && latest.status !== 'IN_PROGRESS' && (
                      <AssessmentAccessRequest
                        attemptId={latest.id}
                        request={request}
                        onSaved={refresh}
                      />
                    )}
                  </>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div>
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() => {
                          if (editingScheduleId === a.id) {
                            setEditingScheduleId(null);
                          } else {
                            setEditingScheduleId(a.id);
                            if (a.end_at) {
                              const d = new Date(a.end_at);
                              const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
                                .toISOString()
                                .slice(0, 16);
                              setScheduleEndAt(local);
                            } else {
                              setScheduleEndAt('');
                            }
                          }
                        }}
                      >
                        {editingScheduleId === a.id ? 'Close schedule' : 'Extend date & time'}
                      </button>
                    </div>
                    {editingScheduleId === a.id && (
                      <form
                        className="auth-form"
                        style={{ padding: 12, border: '1px solid #cbd5e1', borderRadius: 10 }}
                        onSubmit={async (e) => {
                          e.preventDefault();
                          setBusy(true);
                          try {
                            await api('/api/assessments', {
                              method: 'PATCH',
                              body: JSON.stringify({
                                id: a.id,
                                endAt: scheduleEndAt ? new Date(scheduleEndAt).toISOString() : null,
                              }),
                            });
                            setEditingScheduleId(null);
                            setMessage('Assessment deadline updated.');
                            await refresh();
                          } catch (err) {
                            setMessage(err.message);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        <label>
                          New Deadline (Date &amp; Time)
                          <input
                            type="datetime-local"
                            value={scheduleEndAt}
                            onChange={(e) => setScheduleEndAt(e.target.value)}
                          />
                        </label>
                        <button className="btn" disabled={busy}>
                          Save deadline
                        </button>
                      </form>
                    )}
                    <p style={{ margin: 0 }}>{a.assessment_attempts.length} attempts</p>
                    {a.assessment_attempts
                      .filter((t) => t.status !== 'IN_PROGRESS')
                      .map((t) => (
                        <p key={t.id} style={{ margin: 0 }}>
                          {t.users?.full_name ? <strong>{t.users.full_name} · </strong> : null}
                          Score: {t.score ?? 'Pending'} · {t.status}{' '}
                          <button
                            type="button"
                            className="btn secondary"
                            onClick={async () => {
                              try {
                                setEvaluation(
                                  await api('/api/assessment-attempts/' + t.id + '/evaluation'),
                                );
                              } catch (e) {
                                setMessage(e.message);
                              }
                            }}
                          >
                            Evaluate written answers
                          </button>
                        </p>
                      ))}
                  </div>
                )}
              </article>
            );
          })}
          {!list.length && <p>No assigned assessments yet.</p>}
        </>
      )}
      </section>
    </ContentProtectionGuard>
  );
}

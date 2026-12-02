'use client';
import { useState } from 'react';

export function fmt(d) {
  return d ? new Date(d).toLocaleDateString('en-IN') : '—';
}

export function fmtDateTime(d) {
  if (!d) return '—';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

const LEAVE_TYPES = ['SICK', 'CASUAL', 'EMERGENCY', 'OTHER'];

/* ─── Apply Leave Form ─── */
export function ApplyLeaveForm({ onClose, onSuccess }) {
  const [form, setForm] = useState({
    leaveType: 'SICK',
    fromDate: '',
    toDate: '',
    subject: '',
    reason: '',
    documentUrl: '',
  });
  const [uploading, setUploading] = useState(false);
  const [uploadedName, setUploadedName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const res = await fetch('/api/leave/upload', {
        method: 'POST',
        headers: {
          'x-file-name': encodeURIComponent(file.name),
          'content-type': file.type || 'application/octet-stream',
        },
        body: file,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Upload failed.');
        return;
      }
      setForm((f) => ({ ...f, documentUrl: data.url }));
      setUploadedName(file.name);
    } catch {
      setError('Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/leave/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed.');
        setBusy(false);
        return;
      }
      onSuccess();
    } catch {
      setError('Network error.');
      setBusy(false);
    }
  }

  return (
    <div className="ess-modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ess-modal">
        <div className="ess-modal-header">
          <h2>Apply Leave</h2>
          <button type="button" onClick={onClose} className="ess-modal-close">✕</button>
        </div>
        <form onSubmit={submit} className="ess-form">
          <div className="ess-form-row">
            <label className="ess-field">
              <span>Leave Type</span>
              <select
                value={form.leaveType}
                onChange={(e) => setForm((f) => ({ ...f, leaveType: e.target.value }))}
                required
              >
                {LEAVE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.charAt(0) + t.slice(1).toLowerCase()} Leave
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="ess-form-row two-col">
            <label className="ess-field">
              <span>From Date</span>
              <input
                type="date"
                value={form.fromDate}
                onChange={(e) => setForm((f) => ({ ...f, fromDate: e.target.value }))}
                required
              />
            </label>
            <label className="ess-field">
              <span>To Date</span>
              <input
                type="date"
                value={form.toDate}
                onChange={(e) => setForm((f) => ({ ...f, toDate: e.target.value }))}
                required
              />
            </label>
          </div>
          <label className="ess-field">
            <span>Subject</span>
            <input
              type="text"
              placeholder="Brief reason"
              value={form.subject}
              onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
              required
              maxLength={255}
            />
          </label>
          <label className="ess-field">
            <span>Detailed Reason</span>
            <textarea
              rows={3}
              value={form.reason}
              onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
              required
            />
          </label>
          <label className="ess-field">
            <span>Supporting Document <small>(optional)</small></span>
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={handleFileUpload}
              disabled={uploading}
            />
            {uploading && <small style={{ color: '#4f46e5' }}>Uploading…</small>}
            {uploadedName && !uploading && <small style={{ color: '#10b981' }}>✔ {uploadedName}</small>}
          </label>
          {error && <p className="ess-error">{error}</p>}
          <div className="ess-form-actions">
            <button type="button" className="ess-btn secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="ess-btn primary" disabled={busy || uploading}>
              {busy ? 'Submitting…' : 'Submit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ─── Apply Permission/OD Form ─── */
export function ApplyPermissionForm({ onClose, onSuccess }) {
  const [form, setForm] = useState({
    od_type: 'PERMISSION',
    day_type: 'HOURLY',
    session_type: '',
    from_date: '',
    to_date: '',
    from_time: '',
    to_time: '',
    from_location: '',
    to_location: '',
    reason: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/leave/permission/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed.');
        setBusy(false);
        return;
      }
      onSuccess();
    } catch {
      setError('Network error.');
      setBusy(false);
    }
  }

  return (
    <div className="ess-modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ess-modal">
        <div className="ess-modal-header">
          <h2>Apply Permission / OD</h2>
          <button type="button" onClick={onClose} className="ess-modal-close">✕</button>
        </div>
        <form onSubmit={submit} className="ess-form">
          <div className="ess-form-row two-col">
            <label className="ess-field">
              <span>Select Type</span>
              <select
                value={form.od_type}
                onChange={(e) => setForm((f) => ({ ...f, od_type: e.target.value }))}
                required
              >
                <option value="PERMISSION">Permission</option>
                <option value="ON_DUTY">On Duty (OD)</option>
              </select>
            </label>
            <label className="ess-field">
              <span>Day Type</span>
              <select
                value={form.day_type}
                onChange={(e) => setForm((f) => ({ ...f, day_type: e.target.value }))}
              >
                <option value="HOURLY">Hourly</option>
                <option value="HALF_DAY">Half Day</option>
                <option value="FULL_DAY">Full Day</option>
              </select>
            </label>
          </div>
          {form.day_type !== 'HOURLY' && (
            <label className="ess-field">
              <span>Session Type</span>
              <select
                value={form.session_type}
                onChange={(e) => setForm((f) => ({ ...f, session_type: e.target.value }))}
              >
                <option value="">Select Session</option>
                <option value="MORNING">Morning</option>
                <option value="AFTERNOON">Afternoon</option>
                <option value="FULL_DAY">Full Day</option>
              </select>
            </label>
          )}
          <div className="ess-form-row two-col">
            <label className="ess-field">
              <span>From Date</span>
              <input
                type="date"
                value={form.from_date}
                onChange={(e) => setForm((f) => ({ ...f, from_date: e.target.value }))}
                required
              />
            </label>
            <label className="ess-field">
              <span>To Date</span>
              <input
                type="date"
                value={form.to_date}
                onChange={(e) => setForm((f) => ({ ...f, to_date: e.target.value }))}
                required
              />
            </label>
          </div>
          {form.day_type === 'HOURLY' && (
            <div className="ess-form-row two-col">
              <label className="ess-field">
                <span>From Time</span>
                <input
                  type="time"
                  value={form.from_time}
                  onChange={(e) => setForm((f) => ({ ...f, from_time: e.target.value }))}
                />
              </label>
              <label className="ess-field">
                <span>To Time</span>
                <input
                  type="time"
                  value={form.to_time}
                  onChange={(e) => setForm((f) => ({ ...f, to_time: e.target.value }))}
                />
              </label>
            </div>
          )}
          {form.od_type === 'ON_DUTY' && (
            <div className="ess-form-row two-col">
              <label className="ess-field">
                <span>From Location</span>
                <input
                  type="text"
                  placeholder="Office / Client site"
                  value={form.from_location}
                  onChange={(e) => setForm((f) => ({ ...f, from_location: e.target.value }))}
                />
              </label>
              <label className="ess-field">
                <span>To Location</span>
                <input
                  type="text"
                  placeholder="Destination"
                  value={form.to_location}
                  onChange={(e) => setForm((f) => ({ ...f, to_location: e.target.value }))}
                />
              </label>
            </div>
          )}
          <label className="ess-field">
            <span>Reason</span>
            <textarea
              rows={3}
              value={form.reason}
              onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
              required
            />
          </label>
          {error && <p className="ess-error">{error}</p>}
          <div className="ess-form-actions">
            <button type="button" className="ess-btn secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="ess-btn primary" disabled={busy}>
              {busy ? 'Submitting…' : 'Submit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ─── Apply Attendance Form ─── */
export function ApplyAttendanceForm({ onClose, onSuccess }) {
  const getTodayIST = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const getNowIST = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }).format(new Date());

  const [form, setForm] = useState({
    att_date: getTodayIST(),
    week_off: false,
    shift: 'GENERAL',
    shift_in: getNowIST(),
    shift_out: '',
    att_status: 'PRESENT',
    reason: 'Office Check-In',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/leave/attendance/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed.');
        setBusy(false);
        return;
      }
      onSuccess();
    } catch {
      setError('Network error.');
      setBusy(false);
    }
  }

  return (
    <div className="ess-modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ess-modal">
        <div className="ess-modal-header">
          <h2>Mark Attendance / Check-In</h2>
          <button type="button" onClick={onClose} className="ess-modal-close">✕</button>
        </div>
        <form onSubmit={submit} className="ess-form">
          <div className="ess-form-row two-col">
            <label className="ess-field">
              <span>Date</span>
              <input
                type="date"
                value={form.att_date}
                onChange={(e) => setForm((f) => ({ ...f, att_date: e.target.value }))}
                required
              />
            </label>
            <label className="ess-field">
              <span>Week Off</span>
              <select
                value={form.week_off ? 'Yes' : 'No'}
                onChange={(e) => setForm((f) => ({ ...f, week_off: e.target.value === 'Yes' }))}
              >
                <option value="No">No</option>
                <option value="Yes">Yes</option>
              </select>
            </label>
          </div>
          <div className="ess-form-row two-col">
            <label className="ess-field">
              <span>Shift</span>
              <select
                value={form.shift}
                onChange={(e) => setForm((f) => ({ ...f, shift: e.target.value }))}
              >
                <option value="GENERAL">General</option>
                <option value="MORNING">Morning</option>
                <option value="EVENING">Evening</option>
                <option value="NIGHT">Night</option>
              </select>
            </label>
            <label className="ess-field">
              <span>Attendance Status</span>
              <select
                value={form.att_status}
                onChange={(e) => setForm((f) => ({ ...f, att_status: e.target.value }))}
              >
                <option value="PRESENT">Present</option>
                <option value="HALF_DAY">Half Day</option>
                <option value="ABSENT">Absent</option>
                <option value="WEEK_OFF">Week Off</option>
              </select>
            </label>
          </div>
          <div className="ess-form-row two-col">
            <label className="ess-field">
              <span>Shift In Time</span>
              <input
                type="time"
                value={form.shift_in}
                onChange={(e) => setForm((f) => ({ ...f, shift_in: e.target.value }))}
              />
            </label>
            <label className="ess-field">
              <span>Shift Out Time <small style={{ fontWeight: 400, color: '#64748b' }}>(leave blank if checking in now)</small></span>
              <input
                type="time"
                value={form.shift_out}
                onChange={(e) => setForm((f) => ({ ...f, shift_out: e.target.value }))}
              />
            </label>
          </div>
          <label className="ess-field">
            <span>Reason / Work Location</span>
            <textarea
              rows={3}
              value={form.reason}
              placeholder="e.g. Office check-in / Regular shift"
              onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
              required
            />
          </label>
          {error && <p className="ess-error">{error}</p>}
          <div className="ess-form-actions">
            <button type="button" className="ess-btn secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="ess-btn primary" disabled={busy}>
              {busy ? 'Submitting…' : 'Confirm Check-In'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

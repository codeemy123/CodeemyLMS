'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { MapPin, LogOut, Clock, CheckCircle2 } from 'lucide-react';

function parseStartTime(record) {
  if (!record) return Date.now();
  if (record.created_at) {
    const d = new Date(record.created_at).getTime();
    if (!isNaN(d) && d <= Date.now()) return d;
  }
  if (record.shift_in) {
    const str = String(record.shift_in).trim();
    const match = str.match(/(\d+):(\d+)(?::\d+)?\s*(AM|PM)?/i);
    if (match) {
      let hours = parseInt(match[1], 10);
      const minutes = parseInt(match[2], 10);
      const meridiem = match[3]?.toUpperCase();
      if (meridiem === 'PM' && hours < 12) hours += 12;
      if (meridiem === 'AM' && hours === 12) hours = 0;
      const d = new Date();
      d.setHours(hours, minutes, 0, 0);
      if (d.getTime() <= Date.now()) return d.getTime();
    }
  }
  return Date.now();
}

function formatElapsed(seconds) {
  if (!seconds || seconds < 0) seconds = 0;
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatWorkedTime(record) {
  if (!record || !record.shift_in || !record.shift_out) return 'Shift Done';
  const parseTime = (str) => {
    const match = String(str).match(/(\d+):(\d+)(?::\d+)?\s*(AM|PM)?/i);
    if (!match) return null;
    let h = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    const mer = match[3]?.toUpperCase();
    if (mer === 'PM' && h < 12) h += 12;
    if (mer === 'AM' && h === 12) h = 0;
    return h * 60 + m;
  };
  const inMins = parseTime(record.shift_in);
  const outMins = parseTime(record.shift_out);
  if (inMins !== null && outMins !== null && outMins >= inMins) {
    const diff = outMins - inMins;
    const h = Math.floor(diff / 60);
    const m = diff % 60;
    return `${h}h ${m}m`;
  }
  return 'Completed';
}

function isSalesOrMarketing(actor) {
  if (!actor) return false;
  const dept = (actor.department || '').trim().toLowerCase();
  const team = (actor.team_name || actor.phone || '').trim().toLowerCase();
  const role = (actor.emp_role || '').trim().toUpperCase();
  return (
    dept.includes('sales') ||
    team.includes('sales') ||
    dept.includes('market') ||
    team.includes('market') ||
    ['TL_SALES', 'SR_TL_SALES', 'BDA_INTERN', 'BDE_FULLTIME', 'SR_BDE', 'TL_MARKETING', 'SR_TL_MARKETING', 'LGA_INTERN', 'LGE_FULLTIME', 'SR_LGE'].includes(role)
  );
}

export default function AttendanceTopbarWidget({
  actor,
  onCheckInClick,
  onRequestReportModal,
  onAttendanceUpdated,
  refreshTrigger = 0,
}) {
  const [attData, setAttData] = useState({
    loading: true,
    hasCheckedIn: false,
    hasCheckedOut: false,
    record: null,
  });
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [checkOutModalOpen, setCheckOutModalOpen] = useState(false);
  const [checkOutBusy, setCheckOutBusy] = useState(false);
  const [checkOutError, setCheckOutError] = useState('');

  const fetchToday = useCallback(async () => {
    try {
      const res = await fetch('/api/leave/attendance/today', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setAttData({
          loading: false,
          hasCheckedIn: Boolean(data.hasCheckedIn),
          hasCheckedOut: Boolean(data.hasCheckedOut),
          record: data.record || null,
        });
      } else {
        setAttData(prev => ({ ...prev, loading: false }));
      }
    } catch {
      setAttData(prev => ({ ...prev, loading: false }));
    }
  }, []);

  useEffect(() => {
    fetchToday();
  }, [fetchToday, refreshTrigger]);

  // Handle popstate for checkout modal
  useEffect(() => {
    if (!checkOutModalOpen) return;
    const handlePopState = () => {
      setCheckOutModalOpen(false);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [checkOutModalOpen]);

  // Live timer interval
  useEffect(() => {
    if (!attData.hasCheckedIn || attData.hasCheckedOut || !attData.record) {
      setElapsedSeconds(0);
      return;
    }
    const startMs = parseStartTime(attData.record);
    const update = () => {
      const nowMs = Date.now();
      const diffSecs = Math.max(0, Math.floor((nowMs - startMs) / 1000));
      setElapsedSeconds(diffSecs);
    };
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [attData.hasCheckedIn, attData.hasCheckedOut, attData.record]);

  const handleCheckOutClick = async () => {
    setCheckOutError('');
    // If actor is Sales or Marketing, check if daily logout report is required
    if (isSalesOrMarketing(actor)) {
      try {
        const repRes = await fetch('/api/leave/reports/today', { cache: 'no-store' });
        if (repRes.ok) {
          const repData = await repRes.json();
          if (repData.required && !repData.submitted) {
            if (onRequestReportModal) {
              onRequestReportModal({
                open: true,
                reportType: repData.reportType,
                existingReport: null,
                isEnforcedLogout: false,
              });
              return;
            }
          }
        }
      } catch (err) {
        console.error('Failed to verify logout report:', err);
      }
    }
    // Open checkout confirmation
    if (typeof window !== 'undefined') {
      window.history.pushState({ isModalOpen: true, essCheckoutModal: true }, '', window.location.href);
    }
    setCheckOutModalOpen(true);
  };

  const confirmCheckOut = async () => {
    setCheckOutBusy(true);
    setCheckOutError('');
    try {
      const res = await fetch('/api/leave/attendance/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        setCheckOutError(data.error || 'Failed to check out.');
        setCheckOutBusy(false);
        return;
      }
      setCheckOutModalOpen(false);
      setCheckOutBusy(false);
      await fetchToday();
      if (onAttendanceUpdated) onAttendanceUpdated();
    } catch {
      setCheckOutError('Network error while checking out.');
      setCheckOutBusy(false);
    }
  };

  const currentISTTime = useMemo(() => {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date());
  }, [checkOutModalOpen]);

  const workedDurationFormatted = useMemo(() => {
    return formatWorkedTime(attData.record);
  }, [attData.record]);

  if (attData.loading) {
    return null;
  }

  return (
    <>
      {/* State 1: Not checked in yet */}
      {!attData.hasCheckedIn && (
        <button
          type="button"
          className="ess-checkin-btn"
          onClick={() => {
            onCheckInClick();
          }}
          title="Mark Attendance Check-In"
        >
          <MapPin size={13} />
          <span>Check In</span>
        </button>
      )}

      {/* State 2: Checked in, timer running */}
      {attData.hasCheckedIn && !attData.hasCheckedOut && (
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <div
            className="ess-timer-badge"
            title={`Checked in at ${attData.record?.shift_in || 'today'}`}
          >
            <span className="ess-timer-dot" />
            <Clock size={13} />
            <span>{formatElapsed(elapsedSeconds)}</span>
          </div>
          <button
            type="button"
            className="ess-checkout-btn"
            onClick={handleCheckOutClick}
            title="Record Shift Check-Out"
          >
            <LogOut size={13} />
            <span>Check Out</span>
          </button>
        </div>
      )}

      {/* State 3: Checked out for today */}
      {attData.hasCheckedIn && attData.hasCheckedOut && (
        <div
          className="ess-checked-out-badge"
          title={`Shift: ${attData.record?.shift_in || '—'} → ${attData.record?.shift_out || '—'}`}
        >
          <CheckCircle2 size={13} />
          <span>Checked Out ({workedDurationFormatted})</span>
        </div>
      )}

      {/* Check Out Confirmation Modal */}
      {checkOutModalOpen && (
        <div
          className="ess-modal-overlay"
          onClick={(e) => e.target === e.currentTarget && setCheckOutModalOpen(false)}
        >
          <div className="ess-modal" style={{ maxWidth: 420 }}>
            <div className="ess-modal-header">
              <h2>Confirm Shift Check-Out</h2>
              <button
                type="button"
                className="ess-modal-close"
                onClick={() => setCheckOutModalOpen(false)}
              >
                ✕
              </button>
            </div>
            <div className="ess-form" style={{ padding: '16px 20px' }}>
              <p style={{ margin: '0 0 16px', color: '#475569', fontSize: 13.5, lineHeight: 1.5 }}>
                Are you ready to check out for today? Your total shift duration will be recorded.
              </p>
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 10,
                  padding: '12px 16px',
                  marginBottom: 16,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '6px 0',
                    borderBottom: '1px solid #f1f5f9',
                    fontSize: 13,
                  }}
                >
                  <span style={{ color: '#64748b', fontWeight: 600 }}>Check-In Time:</span>
                  <strong style={{ color: '#0f172a' }}>{attData.record?.shift_in || '—'}</strong>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '6px 0',
                    borderBottom: '1px solid #f1f5f9',
                    fontSize: 13,
                  }}
                >
                  <span style={{ color: '#64748b', fontWeight: 600 }}>Check-Out Time:</span>
                  <strong style={{ color: '#e11d48' }}>{currentISTTime}</strong>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '6px 0',
                    fontSize: 13,
                  }}
                >
                  <span style={{ color: '#64748b', fontWeight: 600 }}>Total Working Time:</span>
                  <strong style={{ color: '#10b981' }}>{formatElapsed(elapsedSeconds)}</strong>
                </div>
              </div>
              {checkOutError && (
                <p className="ess-error" style={{ marginBottom: 12 }}>
                  {checkOutError}
                </p>
              )}
              <div className="ess-form-actions">
                <button
                  type="button"
                  className="ess-btn secondary"
                  onClick={() => setCheckOutModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="ess-btn danger"
                  onClick={confirmCheckOut}
                  disabled={checkOutBusy}
                  style={{ background: '#e11d48', borderColor: '#e11d48', color: '#fff' }}
                >
                  {checkOutBusy ? 'Checking Out…' : 'Confirm Check-Out'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

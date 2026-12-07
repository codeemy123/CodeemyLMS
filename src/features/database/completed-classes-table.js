'use client';
import { useState } from 'react';
import { Clapperboard, Play, Eye } from 'lucide-react';
import MaterialPreviewModal from '@/components/ui/material-preview-modal';

const IST = 'Asia/Kolkata';

function formatClassDate(startVal) {
  if (!startVal) return '—';
  const d = new Date(startVal);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    timeZone: IST,
  });
}

function formatTimeRange(startVal, endVal) {
  if (!startVal) return '';
  const s = new Date(startVal);
  if (Number.isNaN(s.getTime())) return '';
  const fmt = (d) =>
    d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: IST,
    });
  if (!endVal) return fmt(s);
  const e = new Date(endVal);
  if (Number.isNaN(e.getTime())) return fmt(s);
  return `${fmt(s)} - ${fmt(e)}`;
}

function formatDurationText(seconds, fallbackMinutes) {
  if (Number.isFinite(seconds) && seconds > 0) {
    const mins = Math.round(seconds / 60);
    if (mins < 1) return `${Math.round(seconds)} sec`;
    return `${mins} ${mins === 1 ? 'minute' : 'minutes'}`;
  }
  if (fallbackMinutes) {
    return `${fallbackMinutes} ${fallbackMinutes === 1 ? 'minute' : 'minutes'}`;
  }
  return '—';
}

export default function CompletedClassesTable({ rows = [], loading = false, emptyText = 'No completed classes recorded yet.' }) {
  const [activeVideo, setActiveVideo] = useState(null);
  const [videoDurations, setVideoDurations] = useState({});

  return (
    <>
      <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: 12, background: '#fff' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
              <th style={{ padding: '12px 16px', fontWeight: 600 }}>Class Name</th>
              <th style={{ padding: '12px 14px', fontWeight: 600 }}>Class Type</th>
              <th style={{ padding: '12px 14px', fontWeight: 600 }}>Teacher</th>
              <th style={{ padding: '12px 14px', fontWeight: 600 }}>Date</th>
              <th style={{ padding: '12px 14px', fontWeight: 600 }}>Duration</th>
              <th style={{ padding: '12px 16px', fontWeight: 600, textAlign: 'center' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>
                  Loading completed classes…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>
                  {emptyText}
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const hasVideo = Boolean(row.url);
                const timeRange = formatTimeRange(row.class_start_at, row.class_end_at);
                return (
                  <tr key={row.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div
                          onClick={() => hasVideo && setActiveVideo({ title: row.class_title || 'Class Recording', url: row.url, type: 'VIDEO' })}
                          style={{
                            width: 78,
                            height: 46,
                            borderRadius: 8,
                            background: hasVideo ? '#eef2ff' : '#f1f5f9',
                            border: hasVideo ? '1px solid #c7d2fe' : '1px solid #e2e8f0',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: hasVideo ? '#4338ca' : '#94a3b8',
                            fontSize: 9,
                            fontWeight: 700,
                            flexShrink: 0,
                            cursor: hasVideo ? 'pointer' : 'default',
                            gap: 2,
                          }}
                        >
                          {hasVideo ? <Play size={15} /> : <Clapperboard size={15} />}
                          <span>{hasVideo ? 'WATCH' : 'NO PREVIEW'}</span>
                        </div>
                        <div>
                          <div style={{ fontWeight: 700, color: '#0f172a', fontSize: 13 }}>
                            {row.class_title || row.title || 'Live Class'}
                          </div>
                          {row.batch_name && (
                            <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                              {row.batch_name}
                              {row.course_title ? ` · ${row.course_title}` : ''}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '4px 10px',
                          borderRadius: 16,
                          background: '#e0f2fe',
                          color: '#0284c7',
                          fontSize: 11,
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {row.class_type || 'Live Class'}
                      </span>
                    </td>
                    <td style={{ padding: '12px 14px', color: '#334155', fontWeight: 500 }}>
                      {row.mentor_name || 'Assigned Mentor'}
                    </td>
                    <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>
                        {formatClassDate(row.class_start_at || row.created_at)}
                      </div>
                      {timeRange && (
                        <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>{timeRange}</div>
                      )}
                    </td>
                    <td style={{ padding: '12px 14px', color: '#334155', whiteSpace: 'nowrap' }}>
                      {hasVideo && (
                        <video
                          preload="metadata"
                          muted
                          playsInline
                          src={row.url}
                          style={{ display: 'none' }}
                          onLoadedMetadata={(e) => {
                            const dur = e.currentTarget.duration;
                            if (Number.isFinite(dur) && dur > 0) {
                              setVideoDurations((prev) => (prev[row.id] === dur ? prev : { ...prev, [row.id]: dur }));
                            }
                          }}
                        />
                      )}
                      {formatDurationText(videoDurations[row.id], row.duration_minutes)}
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                      {hasVideo ? (
                        <button
                          type="button"
                          onClick={() => setActiveVideo({ title: row.class_title || 'Class Recording', url: row.url, type: 'VIDEO' })}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '6px 12px',
                            borderRadius: 8,
                            border: '1px solid #c7d2fe',
                            background: '#eef2ff',
                            color: '#4338ca',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          <Eye size={13} /> View
                        </button>
                      ) : (
                        <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600 }}>
                          {row.status === 'PROCESSING' || row.status === 'QUEUED'
                            ? 'Processing…'
                            : row.status === 'FAILED'
                              ? 'Retry in Live Classes'
                              : 'Pending'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <MaterialPreviewModal material={activeVideo} onClose={() => setActiveVideo(null)} />
    </>
  );
}

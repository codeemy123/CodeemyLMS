'use client';

import { useState } from 'react';

function isPdfUrl(url) {
  if (!url) return false;
  try {
    const parsed = new URL(url, 'http://localhost');
    const key = parsed.searchParams.get('key') || url;
    return /\.pdf($|\?)/i.test(key);
  } catch {
    return /\.pdf($|\?)/i.test(url);
  }
}

export function LeaveDocumentBadge({ url }) {
  if (!url) {
    return <span style={{ color: '#94a3b8' }}>—</span>;
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="ess-btn secondary sm"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        textDecoration: 'none',
        whiteSpace: 'nowrap',
        fontSize: 12,
        padding: '4px 10px',
      }}
    >
      📎 View Doc
    </a>
  );
}

export function LeaveDocumentPreview({ url }) {
  const [imgFailed, setImgFailed] = useState(false);
  if (!url) return null;
  const pdf = isPdfUrl(url);

  return (
    <div
      style={{
        marginTop: 12,
        padding: 12,
        borderRadius: 10,
        border: '1px solid #e2e8f0',
        background: '#f8fafc',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          marginBottom: !pdf && !imgFailed ? 10 : 0,
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
          📎 Attached Document / Medical Certificate
        </span>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="ess-btn secondary sm"
          style={{ textDecoration: 'none', fontSize: 12, padding: '4px 10px' }}
        >
          Open Full Size ↗
        </a>
      </div>
      {!pdf && !imgFailed && (
        <a href={url} target="_blank" rel="noreferrer" style={{ display: 'block' }}>
          <img
            src={url}
            alt="Leave supporting document"
            onError={() => setImgFailed(true)}
            style={{
              width: '100%',
              maxHeight: 240,
              objectFit: 'contain',
              borderRadius: 8,
              border: '1px solid #e2e8f0',
              background: '#ffffff',
            }}
          />
        </a>
      )}
    </div>
  );
}

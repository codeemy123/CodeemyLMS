'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export function normalizePreviewUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) return '';
  try {
    const parsed = new URL(url, 'https://local');
    const host = parsed.hostname.toLowerCase();
    if (host === 'drive.google.com') {
      const fileMatch = parsed.pathname.match(/\/file\/d\/([^/]+)/);
      const id = fileMatch?.[1] || parsed.searchParams.get('id');
      if (id) return `https://drive.google.com/file/d/${id}/preview`;
    }
    if (host === 'docs.google.com') {
      return url.replace(/\/(edit|view)(\?.*)?$/i, '/preview$2');
    }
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

export function materialPreviewKind(material) {
  const url = String(material?.file_url || material?.url || '');
  let target = url.toLowerCase();
  try {
    const parsed = new URL(url, 'https://local');
    const key = parsed.searchParams.get('key');
    target = (key || parsed.pathname || url).toLowerCase();
  } catch {
    // Keep raw URL fallback
  }
  const type = String(material?.resource_type || material?.type || '').toUpperCase();
  if (/\.(png|jpe?g|webp|gif|svg|avif)(\?|$)/i.test(target) || type === 'IMAGE') return 'image';
  if (/\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(target)) return 'video';
  if (type === 'VIDEO' && !/youtube\.com|youtu\.be|drive\.google\.com/i.test(url)) return 'video';
  if (/\.pdf(\?|$)/i.test(target)) return 'pdf';
  return 'other';
}

export default function MaterialPreviewModal({ material, onClose }) {
  const [probeError, setProbeError] = useState('');
  const rawUrl = material?.file_url || material?.url || '';
  const url = normalizePreviewUrl(rawUrl);
  const previewKind = materialPreviewKind(material);

  useEffect(() => {
    setProbeError('');
    if (!url || !url.startsWith('/api/storage/object')) return;
    const controller = new AbortController();
    fetch(url, {
      method: 'GET',
      headers: { Range: 'bytes=0-0' },
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok && res.status !== 206) {
          const text = await res.text().catch(() => '');
          let msg = text;
          try {
            const json = JSON.parse(text);
            if (json?.error) msg = json.error;
          } catch {
            // Plain text error
          }
          setProbeError(msg || `Unable to load file (HTTP ${res.status}).`);
        }
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          setProbeError('Network error while loading file.');
        }
      });
    return () => controller.abort();
  }, [url]);

  if (!material || typeof document === 'undefined') return null;

  const pdfUrl = url ? `${url}${url.includes('#') ? '&' : '#'}toolbar=0&navpanes=0&scrollbar=1` : '';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={material.title || 'Learning material preview'}
      onClick={onClose}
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
            <h2 style={{ margin: 0, fontSize: 18 }}>{material.title}</h2>
            {material.description && (
              <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
                {material.description}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close preview"
            onClick={onClose}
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
          ) : probeError ? (
            <p role="alert" style={{ padding: 24, textAlign: 'center', color: '#b91c1c', fontWeight: 600 }}>
              {probeError}
            </p>
          ) : previewKind === 'image' ? (
            <img
              src={url}
              alt={material.title}
              draggable={false}
              onError={() => setProbeError('Image could not be loaded.')}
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
              onError={() => setProbeError('Video could not be loaded.')}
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
              title={material.title}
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
              title={material.title}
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
}

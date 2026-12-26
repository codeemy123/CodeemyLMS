'use client';

import { useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';

export default function ContentProtectionGuard({ enabled = true, children }) {
  const [shielded, setShielded] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    if (!enabled) return undefined;

    const triggerShield = (durationMs = 2500) => {
      setShielded(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      if (durationMs > 0) {
        timerRef.current = setTimeout(() => {
          setShielded(false);
        }, durationMs);
      }
    };

    const handleKeyDown = (e) => {
      const key = String(e.key || '').toLowerCase();
      const mod = e.ctrlKey || e.metaKey;

      // Block PrintScreen and macOS / Windows screenshot shortcuts
      if (
        e.key === 'PrintScreen' ||
        (e.metaKey && e.shiftKey && ['3', '4', '5', 's'].includes(key)) ||
        (e.ctrlKey && e.shiftKey && key === 's')
      ) {
        e.preventDefault();
        e.stopPropagation();
        triggerShield(2500);
        try {
          navigator.clipboard?.writeText('').catch(() => {});
        } catch {
          // Ignore clipboard permission errors
        }
        return false;
      }

      // Block Copy, Cut, Print, Save, View Source, and DevTools shortcuts
      if (
        (mod && ['c', 'x', 'p', 's', 'u'].includes(key)) ||
        e.key === 'F12' ||
        (mod && e.shiftKey && ['i', 'j', 'c'].includes(key))
      ) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }
    };

    const handleKeyUp = (e) => {
      if (e.key === 'PrintScreen') {
        triggerShield(2500);
        try {
          navigator.clipboard?.writeText('').catch(() => {});
        } catch {
          // Ignore clipboard permission errors
        }
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        setShielded(true);
      } else {
        triggerShield(800);
      }
    };

    const handleBlur = () => setShielded(true);
    const handleFocus = () => triggerShield(400);
    const handlePointerDown = () => {
      if (!document.hidden) setShielded(false);
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp, true);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('pointerdown', handlePointerDown);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [enabled]);

  if (!enabled) return <>{children}</>;

  const blockEvent = (e) => {
    e.preventDefault();
    e.stopPropagation();
    return false;
  };

  return (
    <div
      className="protected-content-scope"
      onCopy={blockEvent}
      onCut={blockEvent}
      onContextMenu={blockEvent}
      onDragStart={blockEvent}
    >
      <div className={shielded ? 'protected-content-body is-blurred' : 'protected-content-body'}>
        {children}
      </div>
      {shielded && (
        <div className="protected-content-shield" role="alert">
          <div className="protected-content-shield-box">
            <ShieldAlert size={28} />
            <strong>Protected Content</strong>
            <span>Screenshots, printing, and copying are disabled on this page.</span>
          </div>
        </div>
      )}
    </div>
  );
}

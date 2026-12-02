'use client';
import { useState, useRef, useEffect } from 'react';
import { ChevronDown, LogOut, ShieldCheck, Users, Building2 } from 'lucide-react';
import { LEAVE_ROLE_LABELS } from '@/lib/leave-roles';

function getInitials(name) {
  if (!name || typeof name !== 'string') return 'U';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function ProfileMenu({ actor, fallbackRole = 'Employee', roleBadgeStyle, onSignout }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const displayName = actor?.full_name || 'User';
  const initials = getInitials(displayName);
  const roleLabel = LEAVE_ROLE_LABELS[actor?.emp_role] || fallbackRole;
  const teamLabel = actor?.team_name && actor.team_name !== 'None' ? actor.team_name : null;
  const deptLabel = actor?.department || null;

  return (
    <div className="ess-profile-menu" ref={wrapRef}>
      <button
        type="button"
        className={`ess-profile-trigger ${open ? 'open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <span className="ess-profile-avatar" aria-hidden="true">
          {initials}
          <span className="ess-profile-dot" />
        </span>
        <span className="ess-profile-meta">
          <span className="ess-topbar-name">{displayName}</span>
          <span className="ess-topbar-role" style={roleBadgeStyle}>{roleLabel}</span>
        </span>
        <ChevronDown size={14} className={`ess-profile-chevron ${open ? 'rotated' : ''}`} />
      </button>

      {open && (
        <div className="ess-profile-popover" role="menu">
          <div className="ess-profile-popover-head">
            <div className="ess-profile-avatar lg">{initials}</div>
            <div className="ess-profile-head-info">
              <div className="ess-profile-head-name">{displayName}</div>
              {actor?.email && <div className="ess-profile-head-email">{actor.email}</div>}
            </div>
          </div>

          <div className="ess-profile-details">
            <div className="ess-profile-detail-row">
              <span className="ess-profile-detail-label">
                <ShieldCheck size={14} /> Role
              </span>
              <span className="ess-profile-detail-value">
                <span className="ess-profile-pill role">{roleLabel}</span>
              </span>
            </div>

            <div className="ess-profile-detail-row">
              <span className="ess-profile-detail-label">
                <Users size={14} /> Team
              </span>
              <span className="ess-profile-detail-value">
                <span className={`ess-profile-pill ${teamLabel ? 'team' : 'muted'}`}>
                  {teamLabel || 'Unassigned'}
                </span>
              </span>
            </div>

            {deptLabel && (
              <div className="ess-profile-detail-row">
                <span className="ess-profile-detail-label">
                  <Building2 size={14} /> Department
                </span>
                <span className="ess-profile-detail-value">
                  <span className="ess-profile-pill dept">{deptLabel}</span>
                </span>
              </div>
            )}
          </div>

          <div className="ess-profile-divider" />

          <button
            type="button"
            className="ess-profile-signout"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onSignout();
            }}
          >
            <LogOut size={15} />
            <span>Sign Out</span>
          </button>
        </div>
      )}
    </div>
  );
}

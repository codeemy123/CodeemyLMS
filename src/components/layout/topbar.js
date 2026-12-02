'use client';
import { Bell, Menu, X, Search, ChevronDown } from 'lucide-react';
import { getNavigationPages } from '@/config/navigation';
import ThemeToggle from './theme-toggle';
import { useWorkspace } from '@/features/workspace/context/workspace-context';
export default function Topbar() {
  const { role, mobile, setMobile, read, notify, go, actor } = useWorkspace();
  const name = actor?.full_name || 'Account';
  return (
    <header className="topbar">
      <button
        className="mobile-menu"
        aria-label="Toggle navigation"
        onClick={() => setMobile((v) => !v)}
      >
        {mobile ? <X /> : <Menu />}
      </button>
      <div className="topbar-title">
        <button
          type="button"
          className="topbar-brand-btn"
          onClick={() => go('Dashboard')}
          aria-label="Go to Dashboard"
        >
          <img
            src="/codeemy-logo-transparent.png"
            alt=""
            className="topbar-brand-logo"
            width={920}
            height={360}
          />
          <img
            src="/codeemy-logo-light.png"
            alt=""
            className="topbar-brand-logo topbar-brand-logo-dark"
            width={920}
            height={360}
          />
        </button>
        <span className="header-divider">/</span>
        <span className="header-role">{role} workspace</span>
      </div>
      <div className="top-right">
        <form
          className="workspace-search"
          onSubmit={(e) => {
            e.preventDefault();
            const val = new FormData(e.currentTarget).get('search');
            const found = getNavigationPages(role).find(([n]) =>
              n.toLowerCase().includes(String(val).toLowerCase()),
            );
            found ? go(found[0]) : notify('No page found. Try courses, live classes or quiz.');
          }}
        >
          <Search size={16} aria-hidden="true" />
          <input
            className="global-search"
            name="search"
            aria-label="Search workspace pages"
            placeholder="Search your workspace…"
            required
          />
        </form>
        <ThemeToggle />
        <button
          className="notification-button"
          aria-label="Notifications"
          onClick={() => go('Notifications')}
        >
          <Bell size={19} />
          {!read && <i />}
        </button>
        <button className="user profile-button" onClick={() => go('Profile')}>
          <div className="avatar">
            {actor?.profile_image ? (
              <img
                className="profile-avatar-image"
                src={actor?.profile_image}
                alt="Your profile picture"
              />
            ) : (
              name
                .split(' ')
                .map((part) => part[0])
                .slice(0, 2)
                .join('')
            )}
          </div>
          <div>
            {actor?.full_name || name}
            <small>{role}</small>
          </div>
          <ChevronDown size={13} className="profile-chevron" />
        </button>
      </div>
    </header>
  );
}

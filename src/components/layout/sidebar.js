'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { ChevronDown, Landmark, LogOut } from 'lucide-react';
import { adminInstituteManager, adminLearningManager, navigation } from '@/config/navigation';
import { workspaceHref } from '@/lib/routes';
import { useWorkspace } from '@/features/workspace/context/workspace-context';
function NavigationLink({ onNavigate, children, eager = false, ...props }) {
  const [prefetch, setPrefetch] = useState(eager);
  return (
    <Link
      {...props}
      prefetch={prefetch}
      onMouseEnter={() => setPrefetch(true)}
      onFocus={() => setPrefetch(true)}
      onTouchStart={() => setPrefetch(true)}
      onNavigate={onNavigate}
    >
      {children}
    </Link>
  );
}
export default function Sidebar() {
  const { role, page, mobile, unreadCount, approvalCount, go, changeRole, signOut } =
    useWorkspace();
  const [learningOpen, setLearningOpen] = useState(true);
  const [instituteOpen, setInstituteOpen] = useState(true);
  return (
    <aside className={'sidebar ' + (mobile ? 'open' : '')}>
      <NavigationLink
        className="brand"
        href={workspaceHref(role, 'Dashboard')}
        onNavigate={(e) => {
          e.preventDefault();
          go('Dashboard');
        }}
      >
        <Image
          className="sidebar-logo"
          src="/codeemy-technologies.png"
          alt="CodeEmy Technologies"
          width={900}
          height={330}
          loading="eager"
          unoptimized
        />
      </NavigationLink>
      <div className="workspace">{role.toUpperCase()} WORKSPACE</div>
      <nav className="nav" aria-label={role + ' navigation'}>
        {navigation[role].map(([n, Icon]) => (
          <div key={n}>
            <NavigationLink
              eager={['My Courses', 'Courses', 'Assignments'].includes(n)}
              href={workspaceHref(role, n)}
              className={page === n ? 'active' : ''}
              aria-current={page === n ? 'page' : undefined}
              onNavigate={(e) => {
                e.preventDefault();
                go(n);
              }}
            >
              <Icon size={17} />
              {n}
              {n === 'Account Approvals' && approvalCount > 0 && (
                <span className="nav-count">{approvalCount}</span>
              )}
              {n === 'Notifications' && unreadCount > 0 && (
                <span className="nav-count">{unreadCount}</span>
              )}
            </NavigationLink>
            {role === 'Admin' && n === 'Courses' && (
              <div className="learning-manager">
                <button
                  type="button"
                  className="learning-manager-toggle"
                  aria-expanded={learningOpen}
                  onClick={() => setLearningOpen((open) => !open)}
                >
                  <span>Learning Manager</span>
                  <ChevronDown size={16} className={learningOpen ? 'open' : ''} />
                </button>
                {learningOpen && (
                  <div className="learning-manager-links">
                    {adminLearningManager.map(([label, ManagerIcon]) => (
                      <NavigationLink
                        key={label}
                        href={workspaceHref(role, label)}
                        className={page === label ? 'active' : ''}
                        aria-current={page === label ? 'page' : undefined}
                        onNavigate={(event) => {
                          event.preventDefault();
                          go(label);
                        }}
                      >
                        <ManagerIcon size={15} />
                        {label}
                      </NavigationLink>
                    ))}
                  </div>
                )}
              </div>
            )}
            {role === 'Admin' && n === 'Courses' && (
              <div className="learning-manager">
                <button
                  type="button"
                  className="learning-manager-toggle"
                  aria-expanded={instituteOpen}
                  onClick={() => setInstituteOpen((open) => !open)}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <Landmark size={15} />
                    <span>Institute Manager</span>
                  </span>
                  <ChevronDown size={16} className={instituteOpen ? 'open' : ''} />
                </button>
                {instituteOpen && (
                  <div className="learning-manager-links">
                    {adminInstituteManager.map(([label, ManagerIcon]) => (
                      <NavigationLink
                        key={label}
                        href={workspaceHref(role, label)}
                        className={page === label ? 'active' : ''}
                        aria-current={page === label ? 'page' : undefined}
                        onNavigate={(event) => {
                          event.preventDefault();
                          go(label);
                        }}
                      >
                        <ManagerIcon size={15} />
                        {label}
                      </NavigationLink>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <span className="workspace">{role} account</span>
        <button className="text-link" style={{ marginTop: 12 }} onClick={signOut}>
          <LogOut size={13} /> Sign out
        </button>
      </div>
    </aside>
  );
}

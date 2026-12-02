'use client';
import { useEffect, useState } from 'react';
import { Building2, Globe, GraduationCap, Mail, ShieldCheck, Users } from 'lucide-react';
import { api } from '@/features/database/api';
import { useWorkspace } from '@/features/workspace/context/workspace-context';

export function AdminInstituteProfile() {
  const { actor, go } = useWorkspace();
  const [stats, setStats] = useState({ courses: 0, mentors: 0, students: 0 });

  useEffect(() => {
    Promise.all([
      api('/api/courses').catch(() => ({ courses: [] })),
      api('/api/people').catch(() => ({ users: [] })),
    ]).then(([cRes, pRes]) => {
      const users = pRes.users || [];
      setStats({
        courses: (cRes.courses || []).length,
        mentors: users.filter((u) => u.role === 'MENTOR').length,
        students: users.filter((u) => u.role === 'STUDENT').length,
      });
    });
  }, []);

  return (
    <div className="institute-grid">
      <section className="card institute-card">
        <div className="institute-card-head">
          <span className="institute-icon">
            <Building2 size={22} />
          </span>
          <div>
            <h2>CodeEmy Technologies</h2>
            <p>Primary LMS Organization Profile</p>
          </div>
        </div>
        <div className="institute-rows">
          <div className="institute-row">
            <span><Mail size={15} /> Official Admin Email</span>
            <strong>{actor?.email || 'info.codeemy@gmail.com'}</strong>
          </div>
          <div className="institute-row">
            <span><Globe size={15} /> Portal Domain</span>
            <strong>https://lerno.codeemy.in</strong>
          </div>
          <div className="institute-row">
            <span><ShieldCheck size={15} /> Workspace Mode</span>
            <strong>PostgreSQL + Firebase Auth</strong>
          </div>
        </div>
        <div className="institute-actions">
          <button type="button" className="btn" onClick={() => go('Profile')}>
            Edit Admin Profile
          </button>
          <button type="button" className="btn secondary" onClick={() => go('Manage Users')}>
            Open Manage Users
          </button>
        </div>
      </section>

      <section className="card institute-card">
        <div className="institute-card-head">
          <span className="institute-icon blue">
            <Users size={22} />
          </span>
          <div>
            <h2>Organization Summary</h2>
            <p>Live counts from your database</p>
          </div>
        </div>
        <div className="institute-stat-list">
          <button type="button" className="institute-stat-item" onClick={() => go('Courses')}>
            <span>Total Courses</span>
            <strong>{stats.courses}</strong>
          </button>
          <button type="button" className="institute-stat-item" onClick={() => go('Mentors')}>
            <span>Teachers / Mentors</span>
            <strong>{stats.mentors}</strong>
          </button>
          <button type="button" className="institute-stat-item" onClick={() => go('Students')}>
            <span>Active Students</span>
            <strong>{stats.students}</strong>
          </button>
        </div>
      </section>
    </div>
  );
}

const LMS_ROLES = [
  {
    key: 'ADMIN',
    title: 'Admin',
    description: 'Full access to courses, batches, users, approvals, certificates, and reports.',
    icon: ShieldCheck,
  },
  {
    key: 'MENTOR',
    title: 'Teacher / Mentor',
    description: 'Manages assigned courses, live classes, attendance, assignments, and student feedback.',
    icon: Users,
  },
  {
    key: 'STUDENT',
    title: 'Student',
    description: 'Accesses enrolled courses, study materials, assessments, projects, and certificates.',
    icon: GraduationCap,
  },
];

export function AdminManageRoles() {
  const { go } = useWorkspace();
  const [users, setUsers] = useState([]);

  useEffect(() => {
    api('/api/people')
      .then((res) => setUsers(res.users || []))
      .catch(() => {});
  }, []);

  return (
    <div className="institute-roles-wrap">
      <div className="institute-roles-grid">
        {LMS_ROLES.map((roleInfo) => {
          const Icon = roleInfo.icon;
          const count = users.filter((u) => u.role === roleInfo.key).length;
          return (
            <section className="card institute-role-card" key={roleInfo.key}>
              <div className="institute-role-head">
                <span className="institute-icon">
                  <Icon size={20} />
                </span>
                <div>
                  <h3>{roleInfo.title}</h3>
                  <small>{count} assigned user{count === 1 ? '' : 's'}</small>
                </div>
              </div>
              <p>{roleInfo.description}</p>
              <button type="button" className="btn secondary" onClick={() => go('Manage Users')}>
                View {roleInfo.title}s
              </button>
            </section>
          );
        })}
      </div>
    </div>
  );
}

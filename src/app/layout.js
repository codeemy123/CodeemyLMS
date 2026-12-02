import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
});
import '@/styles/premium.css';
import '@/styles/auth-refined.css';
import '@/styles/workspace-blue.css';
import '@/styles/workspace-controls.css';
import '@/styles/legal.css';
import '@/styles/class-management.css';
import '@/styles/announcements.css';
import '@/styles/leave-management.css';
import '@/styles/ess.css';
export const metadata = {
  title: 'CodeEmy · Learning workspace',
  description: 'CodeEmy Edutech learning management workspace',
};
export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};
export default function RootLayout({ children }) {
  return (
    <html lang="en" className={jakarta.className}>
      <body>{children}</body>
    </html>
  );
}

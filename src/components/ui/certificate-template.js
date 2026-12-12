'use client';

export const CERTIFICATE_TEMPLATES = {
  COURSE: {
    key: 'COURSE',
    label: 'Course Completion',
    headingLine1: 'CERTIFICATE OF',
    headingLine2: 'COMPLETION',
    defaultDomain: 'Full Stack Web Development',
    defaultDuration: '2 Months',
    defaultBody:
      'This certifies that the above individual has demonstrated professional competence, technical excellence, and practical implementation skills in real-time projects conducted by Anapty CodeEmy Technologies Pvt. Ltd.\u2122',
    defaultFooter:
      'This certificate is issued for skill recognition purposes and can be verified using the QR code above.',
  },
  INTERNSHIP: {
    key: 'INTERNSHIP',
    label: 'Internship Completion',
    headingLine1: 'INTERNSHIP COMPLETION',
    headingLine2: 'CERTIFICATE',
    defaultDomain: 'Artificial Intelligence',
    defaultDuration: '3 Months',
    defaultBody:
      'This is to certify that the above individual has successfully completed the internship at Anapty CodeEmy Technologies Pvt. Ltd.\u2122 and gained hands-on experience and technical skills through real-time projects.',
    defaultFooter:
      'This certificate is issued upon successful completion of the internship program',
  },
};

function CodeEmyCube({ size = 48 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <polygon points="32,6 54,18 54,46 32,58 10,46 10,18" fill="#ffffff" />
      <polygon points="32,8 50,18 32,28 14,18" fill="#84cc16" />
      <polygon points="14,18 32,28 32,54 14,44" fill="#1e3a8a" />
      <polygon points="50,18 50,44 32,54 32,28" fill="#0ea5e9" />
      <polygon points="14,44 32,54 22,50 10,42" fill="#e11d48" />
      <polygon points="24,25 40,25 40,39 24,39" fill="#ffffff" />
      <polygon points="38,10 46,6 46,14" fill="#f59e0b" />
      <polygon points="48,14 56,10 54,19" fill="#22c55e" />
    </svg>
  );
}

function GoldFlourish() {
  return (
    <svg width="240" height="20" viewBox="0 0 240 20" aria-hidden="true" style={{ display: 'block', margin: '0 auto' }}>
      <line x1="0" y1="10" x2="72" y2="10" stroke="#c89d42" strokeWidth="1.2" />
      <path d="M78 10 C88 2, 100 18, 112 10 C104 4, 92 4, 84 10" fill="none" stroke="#c89d42" strokeWidth="1.5" />
      <circle cx="120" cy="10" r="3" fill="#c89d42" />
      <path d="M162 10 C152 2, 140 18, 128 10 C136 4, 148 4, 156 10" fill="none" stroke="#c89d42" strokeWidth="1.5" />
      <line x1="168" y1="10" x2="240" y2="10" stroke="#c89d42" strokeWidth="1.2" />
    </svg>
  );
}

function QrMatrix({ value = 'https://codeemy.in' }) {
  // Deterministic decorative QR-style grid seeded from certificate number/url
  const cells = [];
  let seed = 0;
  for (let i = 0; i < value.length; i++) seed = (seed * 31 + value.charCodeAt(i)) >>> 0;
  for (let r = 0; r < 11; r++) {
    for (let c = 0; c < 11; c++) {
      const inFinderTL = r < 3 && c < 3;
      const inFinderTR = r < 3 && c > 7;
      const inFinderBL = r > 7 && c < 3;
      const on =
        inFinderTL ||
        inFinderTR ||
        inFinderBL ||
        (((seed >> ((r * 11 + c) % 24)) ^ (r * 7 + c * 3)) & 1) === 1;
      if (on) cells.push(<rect key={`${r}-${c}`} x={c * 4 + 2} y={r * 4 + 2} width="3.4" height="3.4" fill="#111827" />);
    }
  }
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" aria-label="Verification QR code">
      <rect x="0" y="0" width="48" height="48" fill="#ffffff" />
      {cells}
    </svg>
  );
}

export default function CertificateTemplate({
  templateType = 'COURSE',
  studentName = 'Krishna Kumar',
  domainTitle = 'Full Stack Web Development',
  durationText = '2 Months',
  issuedDateText = '20/02/2026',
  bodyText = '',
  footerNote = '',
  certificateNumber = '',
  id = 'codeemy-certificate-sheet',
}) {
  const preset = CERTIFICATE_TEMPLATES[templateType] || CERTIFICATE_TEMPLATES.COURSE;
  const resolvedBody = bodyText?.trim() || preset.defaultBody;
  const resolvedFooter = footerNote?.trim() || preset.defaultFooter;
  const verifyValue = certificateNumber ? `https://codeemy.in/verify/${certificateNumber}` : 'https://codeemy.in';

  return (
    <>
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 0; }
          body * { visibility: hidden !important; }
          #${id}, #${id} * { visibility: visible !important; }
          #${id} {
            position: fixed !important;
            inset: 0 !important;
            width: 210mm !important;
            height: 297mm !important;
            margin: 0 !important;
            box-shadow: none !important;
            z-index: 99999 !important;
          }
        }
      `}</style>

      <div
        id={id}
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 740,
          aspectRatio: '210 / 297',
          margin: '0 auto',
          background: 'linear-gradient(160deg, #fcfbf7 0%, #f8f6ef 55%, #f5f2e8 100%)',
          border: '10px solid #8c8c8c',
          boxShadow: '0 20px 50px rgba(15, 23, 42, 0.16)',
          padding: 14,
          boxSizing: 'border-box',
          overflow: 'hidden',
          fontFamily: 'Georgia, "Times New Roman", serif',
          color: '#1f2937',
          userSelect: 'none',
        }}
      >
        {/* Subtle wavy background pattern */}
        <svg
          viewBox="0 0 700 990"
          preserveAspectRatio="none"
          aria-hidden="true"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.22, pointerEvents: 'none' }}
        >
          {Array.from({ length: 18 }).map((_, i) => (
            <path
              key={i}
              d={`M -40 ${50 + i * 55} Q 180 ${10 + i * 55}, 360 ${65 + i * 55} T 760 ${45 + i * 55}`}
              fill="none"
              stroke="#d4c49a"
              strokeWidth="1"
            />
          ))}
        </svg>

        {/* Inner gold frame */}
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            border: '2px solid #c89d42',
            padding: '22px 26px 18px',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* Right vertical gold/silver ribbon */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 0,
              right: 22,
              width: 84,
              height: '92%',
              background: 'linear-gradient(90deg, #c89d42 0%, #f6e29c 14%, #d1d5db 24%, #e5e7eb 76%, #f6e29c 86%, #c89d42 100%)',
              opacity: 0.72,
              clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 94%, 0 100%)',
              pointerEvents: 'none',
            }}
          />

          {/* Top Header: Brand + QR */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', position: 'relative', zIndex: 2 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <CodeEmyCube size={54} />
              <div>
                <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: '0.08em', color: '#1e293b', lineHeight: 1.15 }}>
                  ANAPTY<sup style={{ fontSize: 9 }}>TM</sup>
                </div>
                <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: '0.1em', color: '#1e293b', lineHeight: 1.15 }}>
                  CODEEMY
                </div>
                <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.08em', color: '#334155', marginTop: 2 }}>
                  TECHNOLOGIES PRIVATE LIMITED
                </div>
                <div style={{ fontSize: 9.5, fontStyle: 'italic', color: '#a17a26', marginTop: 3, borderTop: '1px dotted #94a3b8', paddingTop: 2 }}>
                  Ignite the Flame of Education
                </div>
              </div>
            </div>

            <div
              style={{
                background: '#ffffff',
                border: '1.5px solid #cbd5e1',
                padding: '6px 8px',
                textAlign: 'center',
                boxShadow: '0 2px 6px rgba(0,0,0,0.08)',
                marginRight: 6,
              }}
            >
              <QrMatrix value={verifyValue} />
              <div style={{ fontSize: 7.5, color: '#334155', fontFamily: 'sans-serif', marginTop: 2, lineHeight: 1.2 }}>
                Scan to Verify
                <br />
                <strong>codeemy.in</strong>
              </div>
            </div>
          </div>

          {/* Main Content Column (shifted slightly left of right ribbon) */}
          <div style={{ position: 'relative', zIndex: 2, paddingRight: 86, marginTop: 24, textAlign: 'center', flex: 1, display: 'flex', flexDirection: 'column' }}>
            <GoldFlourish />

            <h1
              style={{
                margin: '12px 0 10px',
                fontSize: templateType === 'INTERNSHIP' ? 23 : 26,
                fontWeight: 700,
                letterSpacing: '0.12em',
                color: '#b48a32',
                lineHeight: 1.25,
              }}
            >
              {preset.headingLine1}
              <br />
              {preset.headingLine2}
            </h1>

            <GoldFlourish />

            <p style={{ margin: '22px 0 8px', fontSize: 14, color: '#475569' }}>This is proudly presented to</p>

            <div
              style={{
                fontFamily: '"Brush Script MT", "Segoe Script", "Lucida Handwriting", cursive',
                fontSize: 38,
                fontWeight: 400,
                color: '#111827',
                lineHeight: 1.15,
                margin: '4px 0 8px',
                wordBreak: 'break-word',
              }}
            >
              {studentName || 'Student Name'}
            </div>

            <div style={{ width: '78%', height: 1, background: '#94a3b8', margin: '0 auto 14px' }} />

            <p style={{ margin: '0 0 10px', fontSize: 14, color: '#475569' }}>Has successfully completed the</p>

            <div
              style={{
                fontSize: 22,
                fontWeight: 700,
                color: '#0f2942',
                lineHeight: 1.25,
                margin: '0 0 10px',
                wordBreak: 'break-word',
              }}
            >
              {domainTitle || preset.defaultDomain}
            </div>

            <div style={{ width: '58%', height: 1, background: '#94a3b8', margin: '0 auto 14px' }} />

            <div style={{ fontSize: 13.5, color: '#334155', lineHeight: 1.65 }}>
              <div>
                Duration: <strong>{durationText || preset.defaultDuration}</strong>
              </div>
              <div>
                Issued on: <strong>{issuedDateText || '—'}</strong>
              </div>
              {certificateNumber && (
                <div style={{ fontSize: 11, color: '#64748b', fontFamily: 'sans-serif', marginTop: 2 }}>
                  Certificate ID: {certificateNumber}
                </div>
              )}
            </div>

            <p
              style={{
                margin: '16px auto 0',
                maxWidth: 460,
                fontSize: 13,
                lineHeight: 1.55,
                color: '#334155',
                textAlign: 'left',
              }}
            >
              {resolvedBody}
            </p>

            {/* Signatures */}
            <div
              style={{
                marginTop: 'auto',
                paddingTop: 22,
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 24,
                alignItems: 'end',
              }}
            >
              <div>
                <div style={{ fontFamily: '"Brush Script MT", cursive', fontSize: 24, color: '#1e293b', marginBottom: 2 }}>
                  M. Jeevithan
                </div>
                <div style={{ borderTop: '1px solid #475569', paddingTop: 5, fontFamily: 'sans-serif' }}>
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: '#0f172a' }}>JEEVITHAN M</div>
                  <div style={{ fontSize: 9.5, fontWeight: 700, color: '#334155' }}>Founder &amp; CEO</div>
                  <div style={{ fontSize: 8.5, color: '#64748b' }}>Anapty CodeEmy Technologies Pvt. Ltd.&trade;</div>
                </div>
              </div>

              <div>
                <div style={{ fontFamily: '"Brush Script MT", cursive', fontSize: 24, color: '#1e293b', marginBottom: 2 }}>
                  S. Krishna
                </div>
                <div style={{ borderTop: '1px solid #475569', paddingTop: 5, fontFamily: 'sans-serif' }}>
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: '#0f172a' }}>KRISHNA KUMAR S</div>
                  <div style={{ fontSize: 9.5, fontWeight: 700, color: '#334155' }}>Founder &amp; COO</div>
                  <div style={{ fontSize: 8.5, color: '#64748b' }}>Anapty CodeEmy Technologies Pvt. Ltd.&trade;</div>
                </div>
              </div>
            </div>
          </div>

          {/* Right-side Gold Badges */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              right: 12,
              top: '34%',
              width: 104,
              height: 104,
              borderRadius: '50%',
              background: 'radial-gradient(circle, #ffffff 55%, #f6e29c 62%, #c89d42 100%)',
              border: '3px dashed #d4af37',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 4px 12px rgba(0,0,0,0.14)',
              zIndex: 3,
            }}
          >
            <CodeEmyCube size={46} />
          </div>

          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              right: 12,
              bottom: '12%',
              width: 104,
              height: 104,
              borderRadius: '50%',
              background: 'radial-gradient(circle, #ffffff 58%, #f6e29c 64%, #c89d42 100%)',
              border: '3px dashed #d4af37',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 4px 12px rgba(0,0,0,0.14)',
              zIndex: 3,
              textAlign: 'center',
              padding: 6,
            }}
          >
            <CodeEmyCube size={28} />
            <span style={{ fontSize: 6.5, fontFamily: 'sans-serif', fontWeight: 700, color: '#1e293b', marginTop: 2, lineHeight: 1.1 }}>
              Anapty CodeEmy
              <br />
              Coimbatore
            </span>
          </div>

          {/* Footer Note & Bar */}
          <div style={{ position: 'relative', zIndex: 2, marginTop: 14, borderTop: '1px solid #cbd5e1', paddingTop: 8 }}>
            <div style={{ textAlign: 'center', fontSize: 10, color: '#475569', paddingRight: 40 }}>
              {resolvedFooter}
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                marginTop: 8,
                paddingTop: 6,
                borderTop: '1px solid #cbd5e1',
                fontSize: 10.5,
                color: '#1e293b',
              }}
            >
              <span>Website: www.codeemy.in</span>
              <span>Email: support@codeemy.in</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

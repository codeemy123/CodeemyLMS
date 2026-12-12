'use client';

export const CERTIFICATE_TEMPLATES = {
  COURSE: {
    key: 'COURSE',
    label: 'Course Completion',
    imageSrc: '/certificates/course-template.png',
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
    imageSrc: '/certificates/internship-template.png',
    defaultDomain: 'Artificial Intelligence',
    defaultDuration: '3 Months',
    defaultBody:
      'This is to certify that the above individual has successfully completed the internship at Anapty CodeEmy Technologies Pvt. Ltd.\u2122 and gained hands-on experience and technical skills through real-time projects.',
    defaultFooter:
      'This certificate is issued upon successful completion of the internship program',
  },
};

const MASK_BG = '#f8f6ef';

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

  return (
    <>
      <style>{`
        .ce-cert-sheet {
          position: relative;
          width: 100%;
          max-width: 740px;
          aspect-ratio: 210 / 297;
          margin: 0 auto;
          box-shadow: 0 20px 50px rgba(15, 23, 42, 0.16);
          overflow: hidden;
          background: #f8f6ef;
          container-type: inline-size;
          user-select: none;
        }
        @media print {
          @page { size: A4 portrait; margin: 0; }
          body * { visibility: hidden !important; }
          #${id}, #${id} * { visibility: visible !important; }
          #${id} {
            position: fixed !important;
            inset: 0 !important;
            width: 210mm !important;
            height: 297mm !important;
            max-width: none !important;
            margin: 0 !important;
            box-shadow: none !important;
            z-index: 99999 !important;
          }
        }
      `}</style>

      <div id={id} className="ce-cert-sheet">
        <img
          src={preset.imageSrc}
          alt={preset.label}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'fill',
            display: 'block',
            pointerEvents: 'none',
          }}
        />

        {/* Student Name Overlay */}
        <div
          style={{
            position: 'absolute',
            top: '38.4%',
            left: '9%',
            width: '64%',
            height: '6.6%',
            background: MASK_BG,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            fontFamily: '"Brush Script MT", "Segoe Script", "Lucida Handwriting", cursive',
            fontSize: 'clamp(22px, 5.4cqw, 44px)',
            color: '#111827',
            lineHeight: 1.08,
            padding: '0 8px',
            boxSizing: 'border-box',
          }}
        >
          {studentName || 'Student Name'}
        </div>

        {/* Domain / Course Title Overlay */}
        <div
          style={{
            position: 'absolute',
            top: '51.9%',
            left: '9%',
            width: '64%',
            height: '4.6%',
            background: MASK_BG,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            fontFamily: 'Georgia, "Times New Roman", serif',
            fontWeight: 700,
            fontSize: 'clamp(13px, 2.95cqw, 24px)',
            color: '#0f2942',
            lineHeight: 1.15,
            padding: '0 8px',
            boxSizing: 'border-box',
          }}
        >
          {domainTitle || preset.defaultDomain}
        </div>

        {/* Duration & Issued On Overlay */}
        <div
          style={{
            position: 'absolute',
            top: '58.5%',
            left: '14%',
            width: '54%',
            height: '5.1%',
            background: MASK_BG,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontSize: 'clamp(9.5px, 1.85cqw, 14.5px)',
            color: '#334155',
            lineHeight: 1.38,
          }}
        >
          <div>
            Duration: <strong style={{ color: '#1e293b' }}>{durationText || preset.defaultDuration}</strong>
          </div>
          <div>
            Issued on: <strong style={{ color: '#1e293b' }}>{issuedDateText || '—'}</strong>
          </div>
        </div>

        {/* Body Content Overlay */}
        <div
          style={{
            position: 'absolute',
            top: '64.5%',
            left: '9.5%',
            width: '63%',
            height: '9.8%',
            background: MASK_BG,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'flex-start',
            fontFamily: 'Georgia, "Times New Roman", serif',
            fontSize: 'clamp(9px, 1.75cqw, 13.5px)',
            color: '#334155',
            lineHeight: 1.48,
            textAlign: templateType === 'INTERNSHIP' ? 'left' : 'center',
            padding: '2px 6px',
            boxSizing: 'border-box',
          }}
        >
          <span>{resolvedBody}</span>
          {certificateNumber && (
            <span style={{ fontSize: 'clamp(7.5px, 1.2cqw, 9.5px)', color: '#64748b', fontFamily: 'sans-serif', marginTop: 3 }}>
              ID: {certificateNumber}
            </span>
          )}
        </div>

        {/* Footer Note Overlay */}
        <div
          style={{
            position: 'absolute',
            top: '88.35%',
            left: '7.5%',
            width: '68%',
            height: '2.15%',
            background: MASK_BG,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            fontFamily: 'Georgia, "Times New Roman", serif',
            fontSize: 'clamp(7px, 1.22cqw, 10px)',
            color: '#475569',
            padding: '0 4px',
            boxSizing: 'border-box',
          }}
        >
          {resolvedFooter}
        </div>
      </div>
    </>
  );
}

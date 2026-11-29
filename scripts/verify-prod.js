import { provisionEmployeeInvitationAccount } from '../src/lib/server/employee-firebase.js';
import { firebaseAuth } from '../src/lib/server/firebase.js';
import { getPrisma } from '../src/lib/prisma.js';
import nodemailer from 'nodemailer';

const TEST_EMAIL = process.env.TEST_EMAIL;
if (!TEST_EMAIL) {
  console.error('❌ TEST_EMAIL env var missing');
  process.exit(1);
}

async function firebaseCheck() {
  const uid = await provisionEmployeeInvitationAccount({
    email: TEST_EMAIL,
    fullName: 'CI verification',
  });
  console.log('✅ Firebase admin can create user → UID:', uid);
  await firebaseAuth().deleteUser(uid);
  console.log('🗑️ Temporary Firebase user deleted');
}

async function dbCheck() {
  const db = getPrisma();
  const result = await db.$queryRaw`SELECT 1 AS ok`;
  console.log('✅ DB connectivity OK →', result[0].ok);
}

async function emailCheck() {
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
  await transporter.sendMail({
    from: `"Codeemy LMS CI" <no-reply@codeemy.in>`,
    to: TEST_EMAIL,
    subject: 'Production connectivity test',
    text: 'If you see this message, SMTP settings are correct.',
  });
  console.log('✅ Test email sent – check inbox');
}

(async () => {
  try {
    await firebaseCheck();
    await dbCheck();
    await emailCheck();
    console.log('🎉 All pre‑deployment checks passed');
    process.exit(0);
  } catch (e) {
    console.error('❌ Verification error:', e.message);
    process.exit(1);
  }
})();

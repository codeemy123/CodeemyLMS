// scripts/verify-production.js
// This script is executed in the CI environment after the production deployment.
// It performs lightweight runtime checks that do NOT expose any secret values.
// 1. Verify that the Firebase Admin SDK can create and delete a temporary user.
// 2. Verify that the PostgreSQL connection works by running a simple SELECT.
// 3. Verify that the public API endpoint for the login page is reachable (HTTP 200).
// All errors cause the script to exit with a non‑zero code, which fails the workflow.

import { provisionEmployeeInvitationAccount } from "../src/lib/server/employee-firebase.js";
import { firebaseAuth } from "../src/lib/server/firebase.js";
import { getPrisma } from "../src/lib/prisma.js";
import https from "https";

(async () => {
  try {
    console.log("🔧 Starting production verification...");

    // ---------- Firebase admin check ----------
    const testEmail = "prod-verify-test@codeemy.com";
    console.log("✅ Attempting to create temporary Firebase user...");
    const uid = await provisionEmployeeInvitationAccount({
      email: testEmail,
      fullName: "Prod Verify Test",
    });
    console.log("✅ Temporary Firebase user created (uid=", uid, ")");
    // Clean up the user – this is safe even if the user already existed (delete will succeed or throw).
    try {
      await firebaseAuth().deleteUser(uid);
      console.log("🗑️  Temporary Firebase user deleted.");
    } catch (e) {
      console.warn("⚠️  Could not delete temporary Firebase user:", e.message);
    }

    // ---------- PostgreSQL connectivity ----------
    console.log("✅ Checking PostgreSQL connectivity...");
    const db = getPrisma();
    const result = await db.$queryRaw`SELECT 1 AS ok`;
    if (result[0]?.ok !== 1) throw new Error("Unexpected DB query result");
    console.log("✅ PostgreSQL connection OK.");

    // ---------- Public endpoint reachability ----------
    const url = "https://api.lerno.codeemy.in/leave/login";
    console.log(`✅ Checking reachability of ${url}`);
    await new Promise((resolve, reject) => {
      https
        .get(url, (res) => {
          if (res.statusCode === 200) {
            resolve();
          } else {
            reject(new Error(`HTTP ${res.statusCode}`));
          }
        })
        .on("error", reject);
    });
    console.log("✅ Endpoint reachable (HTTP 200).\nAll verification steps passed.");
    process.exit(0);
  } catch (err) {
    console.error("❌ Verification failed:", err);
    process.exit(1);
  }
})();

import test from 'node:test';
import assert from 'node:assert/strict';
import { isIOSBrowser, isMissingInitialStateError } from '../src/features/auth/google-browser.js';

test('isIOSBrowser detects iPhone, iPad and iPadOS desktop-mode user agents', () => {
  const originalNavigator = globalThis.navigator;
  try {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15',
        maxTouchPoints: 5,
      },
    });
    assert.equal(isIOSBrowser(), true);

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
        maxTouchPoints: 5,
      },
    });
    assert.equal(isIOSBrowser(), true);

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0.0.0',
        maxTouchPoints: 0,
      },
    });
    assert.equal(isIOSBrowser(), false);
  } finally {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: originalNavigator,
    });
  }
});

test('isMissingInitialStateError recognizes Firebase initial-state errors', () => {
  assert.equal(isMissingInitialStateError({ code: 'auth/missing-initial-state' }), true);
  assert.equal(
    isMissingInitialStateError({ message: 'Unable to process request due to missing initial state.' }),
    true,
  );
  assert.equal(isMissingInitialStateError({ code: 'auth/popup-closed-by-user' }), false);
});

test('next.config.mjs rewrites /__/auth/:path* to Firebase Hosting when FIREBASE_PROJECT_ID is set', async () => {
  const previous = process.env.FIREBASE_PROJECT_ID;
  try {
    process.env.FIREBASE_PROJECT_ID = 'codeemy-demo';
    const mod = await import(`../next.config.mjs?t=${Date.now()}`);
    const rules = await mod.default.rewrites();
    assert.deepEqual(rules, [
      {
        source: '/__/auth/:path*',
        destination: 'https://codeemy-demo.firebaseapp.com/__/auth/:path*',
      },
    ]);
  } finally {
    if (previous === undefined) delete process.env.FIREBASE_PROJECT_ID;
    else process.env.FIREBASE_PROJECT_ID = previous;
  }
});

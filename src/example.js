/**
 * example.js
 * ──────────────────────────────────────────────────────────────────────────
 * Runnable scenario + self-check for the clean-room band router.
 *
 *   node example.js
 *
 * It drives two action types through streams of outcomes and prints how their
 * bands move and how routing of a fixed confidence value shifts. It then
 * asserts the core invariants:
 *   - R6: success > target => bands LOOSEN (drop); failures => TIGHTEN (rise)
 *   - R7: low <= high, bands stay within clamps
 *   - R11: invalid confidence fails safe to REVIEW
 *
 * Copyright 2026 Gus IT LLC (Florida, USA). Licensed under AGPL-3.0-or-later.
 */

'use strict';

const assert = require('assert');
const { createBandRouter } = require('./band-router');

function feed(router, type, n, successRate) {
  let last = null;
  for (let i = 0; i < n; i++) {
    const success = Math.random() < successRate;
    const r = router.recordOutcome(type, { success });
    if (r && r.calibrated) last = r;
  }
  return last;
}

function show(router, type, c) {
  const d = router.route(type, c);
  const b = d.band;
  console.log(
    `  ${type.padEnd(6)} band=(${b.low.toFixed(3)}, ${b.high.toFixed(3)})  ` +
    `route(c=${c}) => ${d.route}`
  );
}

function main() {
  const router = createBandRouter({
    audit: (ev, type, detail) =>
      console.log(`  · recalibrate ${type}: ${detail.direction} ` +
        `${JSON.stringify(detail.from)} -> ${JSON.stringify(detail.to)} ` +
        `(sr=${detail.successRate})`),
  });

  console.log('\n[seed] both action types start at the conservative default band:');
  show(router, 'chat', 0.82);
  show(router, 'email', 0.80);

  console.log('\n[phase 1] chat performs well (~0.95 success) -> band should LOOSEN:');
  const chatSeed = router.getBand('chat');
  feed(router, 'chat', 60, 0.95);
  show(router, 'chat', 0.82);
  const chatAfter = router.getBand('chat');

  console.log('\n[phase 2] email stumbles (~0.65 success) -> band should TIGHTEN:');
  const emailSeed = router.getBand('email');
  feed(router, 'email', 60, 0.65);
  show(router, 'email', 0.80);
  const emailAfter = router.getBand('email');

  console.log('\n[checks]');

  // R6: chat loosened (bounds dropped), email tightened (bounds rose).
  assert(chatAfter.high <= chatSeed.high, 'chat high should not rise on success');
  assert(chatAfter.low <= chatSeed.low, 'chat low should not rise on success');
  assert(emailAfter.high >= emailSeed.high, 'email high should not drop on failure');
  console.log('  R6 OK: success loosened chat, failure tightened email');

  // R7: ordering + clamps for every known type.
  for (const [t, s] of Object.entries(router.getAllStatus())) {
    assert(s.band.low <= s.band.high, `${t}: low must be <= high`);
    assert(s.band.low >= 0.40 && s.band.high <= 0.98, `${t}: bands within clamps`);
  }
  console.log('  R7 OK: low <= high and within clamps for all types');

  // R11: invalid confidence -> REVIEW (fail safe).
  const bad = router.route('chat', NaN);
  assert(bad.route === 'REVIEW', 'NaN confidence must route to REVIEW');
  const missing = router.route('chat', undefined);
  assert(missing.route === 'REVIEW', 'missing confidence must route to REVIEW');
  console.log('  R11 OK: invalid/missing confidence fails safe to REVIEW');

  // Isolation (R1): email shock did not move chat's band.
  assert(router.getBand('chat').low === chatAfter.low, 'chat band unaffected by email');
  console.log('  R1 OK: per-action-type isolation held');

  console.log('\nAll self-checks passed.\n');
}

main();

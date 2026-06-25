/**
 * band-router.js
 * ──────────────────────────────────────────────────────────────────────────
 * Clean-room, dependency-free illustrative implementation of:
 *
 *   "Dynamic Confidence Bands per Action Type"
 *
 * Per-action-type confidence BANDS (low, high) — not a single threshold — with
 * rolling, human-free recalibration from a recency-weighted sliding window, and
 * an AUTO / ESCALATE / REVIEW routing trichotomy.
 *
 * This is ILLUSTRATIVE prior-art code, NOT production code. It reproduces no
 * proprietary source. No secrets, no I/O, no external dependencies.
 *
 * Copyright 2026 Gus IT LLC (Florida, USA). Licensed under AGPL-3.0-or-later.
 */

'use strict';

/** Routing outcomes of the trichotomy. */
const ROUTE = Object.freeze({
  AUTO: 'AUTO',
  ESCALATE: 'ESCALATE',
  REVIEW: 'REVIEW',
});

/** Default configuration. Every value is overridable (globally or per type). */
const DEFAULTS = Object.freeze({
  windowSize: 100,        // N: sliding-window length per action type
  recalcEvery: 20,        // M: outcomes between recomputes
  minSamples: 20,         // gate before the first recompute
  targetSuccessRate: 0.85,
  learningRate: 0.05,
  maxStep: 0.03,          // hysteresis: max per-recompute bound movement
  minWidth: 0.05,         // minimum (high - low): preserves an escalate zone
  lowMin: 0.40, lowMax: 0.90,
  highMin: 0.55, highMax: 0.98,
  alpha: 0.30,            // EWMA smoothing on success rate
  decay: 0.98,            // recency weighting per recorded outcome
  seedLow: 0.70, seedHigh: 0.85, // conservative default band for unseen types
});

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const round3 = (x) => Math.round(x * 1000) / 1000;

/** Limit movement from `from` toward `to` to at most `step`. */
function boundedStep(from, to, step) {
  const d = to - from;
  if (Math.abs(d) <= step) return to;
  return from + Math.sign(d) * step;
}

/** Keep low <= high and at least minWidth apart, without leaving clamps. */
function enforceOrdering(low, high, minWidth, cfg) {
  let lo = clamp(low, cfg.lowMin, cfg.lowMax);
  let hi = clamp(high, cfg.highMin, cfg.highMax);
  if (hi - lo < minWidth) {
    // widen symmetrically where possible, biased to keep the escalate zone
    const mid = (lo + hi) / 2;
    lo = clamp(mid - minWidth / 2, cfg.lowMin, cfg.lowMax);
    hi = clamp(mid + minWidth / 2, cfg.highMin, cfg.highMax);
    if (hi - lo < minWidth) hi = clamp(lo + minWidth, cfg.highMin, cfg.highMax);
  }
  return [lo, hi];
}

/**
 * Create a confidence band router.
 *
 * @param {object} [options]            global config (see DEFAULTS)
 * @param {function} [options.audit]    (event, actionType, detail) => void
 * @param {object}  [options.perType]   { [actionType]: partialConfig }
 */
function createBandRouter(options = {}) {
  const globalCfg = { ...DEFAULTS, ...options };
  const perType = options.perType || {};
  const audit = options.audit || (() => {});

  /** Map<actionType, BandState>  (BandState is per (implicit) agent scope). */
  const states = new Map();

  function cfgFor(actionType) {
    return { ...globalCfg, ...(perType[actionType] || {}) };
  }

  function stateFor(actionType) {
    if (!states.has(actionType)) {
      const cfg = cfgFor(actionType);
      states.set(actionType, {
        low: cfg.seedLow,
        high: cfg.seedHigh,
        window: [],          // [{ success: bool, weight: number }]
        sinceRecalc: 0,
        successRateEwma: cfg.targetSuccessRate,
        lastRecalc: null,
      });
    }
    return states.get(actionType);
  }

  // ── Routing trichotomy (pure) ──────────────────────────────────────────
  /**
   * Decide how to route an action of `actionType` with confidence `c`.
   * Missing / NaN confidence fails safe to REVIEW (R11).
   */
  function route(actionType, c) {
    const st = stateFor(actionType);
    const conf = typeof c === 'number' && Number.isFinite(c) ? c : null;
    if (conf === null) {
      return { route: ROUTE.REVIEW, band: bandOf(st), reason: 'invalid-confidence' };
    }
    if (conf > st.high) return { route: ROUTE.AUTO, band: bandOf(st) };
    if (conf < st.low) return { route: ROUTE.REVIEW, band: bandOf(st) };
    return { route: ROUTE.ESCALATE, band: bandOf(st) };
  }

  const bandOf = (st) => ({ low: round3(st.low), high: round3(st.high) });

  // ── Outcome recording + sliding window ─────────────────────────────────
  /**
   * Record the outcome of a completed action; recalibrate when due.
   * @returns {object|null} recalibration result if one occurred, else null
   */
  function recordOutcome(actionType, { success }) {
    const cfg = cfgFor(actionType);
    const st = stateFor(actionType);

    // recency-decay existing weights, then push the new outcome at weight 1
    for (const o of st.window) o.weight *= cfg.decay;
    st.window.push({ success: !!success, weight: 1 });
    if (st.window.length > cfg.windowSize) st.window.shift();

    st.sinceRecalc += 1;
    if (st.sinceRecalc >= cfg.recalcEvery) return recalibrate(actionType);
    return null;
  }

  // ── Rolling recalibration (human-free) ─────────────────────────────────
  function recalibrate(actionType) {
    const cfg = cfgFor(actionType);
    const st = stateFor(actionType);

    if (st.window.length < cfg.minSamples) {
      return { actionType, calibrated: false, reason: 'insufficient-samples', band: bandOf(st) };
    }

    let wCorrect = 0, wTotal = 0;
    for (const o of st.window) { wTotal += o.weight; if (o.success) wCorrect += o.weight; }
    const sr = wTotal > 0 ? wCorrect / wTotal : 0;

    // EWMA smoothing of the recent success rate
    st.successRateEwma = cfg.alpha * sr + (1 - cfg.alpha) * st.successRateEwma;

    // err > 0  => over target => loosen (lower bounds); err < 0 => tighten
    const err = st.successRateEwma - cfg.targetSuccessRate;
    const delta = -cfg.learningRate * err; // sign: more success => negative delta

    const fromLow = st.low, fromHigh = st.high;
    let newLow = boundedStep(st.low, st.low + delta, cfg.maxStep);
    let newHigh = boundedStep(st.high, st.high + delta, cfg.maxStep);
    [newLow, newHigh] = enforceOrdering(newLow, newHigh, cfg.minWidth, cfg);

    st.low = round3(newLow);
    st.high = round3(newHigh);
    st.sinceRecalc = 0;
    st.lastRecalc = Date.now();

    const result = {
      actionType,
      calibrated: true,
      from: { low: round3(fromLow), high: round3(fromHigh) },
      to: { low: st.low, high: st.high },
      successRate: round3(sr),
      successRateEwma: round3(st.successRateEwma),
      sampleCount: st.window.length,
      direction: err > 0 ? 'loosen' : err < 0 ? 'tighten' : 'hold',
    };
    audit('recalibrate', actionType, result);
    return result;
  }

  // ── Read / introspection (audit & explainability) ──────────────────────
  function getBand(actionType) { return bandOf(stateFor(actionType)); }

  function getStatus(actionType) {
    const st = stateFor(actionType);
    return {
      actionType,
      band: bandOf(st),
      sampleCount: st.window.length,
      successRateEwma: round3(st.successRateEwma),
      lastRecalc: st.lastRecalc,
    };
  }

  function getAllStatus() {
    const out = {};
    for (const t of states.keys()) out[t] = getStatus(t);
    return out;
  }

  return Object.freeze({
    ROUTE,
    route,
    recordOutcome,
    recalibrate,
    getBand,
    getStatus,
    getAllStatus,
  });
}

module.exports = { createBandRouter, ROUTE, DEFAULTS };

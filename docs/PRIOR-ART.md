# Prior-Art Landscape

This document expands the prior-art treatment in
[DEFENSIVE-PUBLICATION.md](../DEFENSIVE-PUBLICATION.md) §4–§5. It separates the
**well-trodden** ground (background we do not claim) from the **candidate-novel**
combination, gives the delta table, and closes with an honesty attestation.

## 1. Well-trodden (background — not claimed)

| Area | Representative concept | Why it is background |
|---|---|---|
| **Static confidence thresholds (HITL)** | "Automate above `T`, defer below `T`." | The dominant, decades-old baseline for human-in-the-loop automation. A single cutoff with binary routing. |
| **Adaptive thresholding / adaptive control** | Continuous adjustment of a setpoint from observed error (CFAR detectors, adaptive image binarization, classical adaptive control). | Moves one value continuously and emits a continuous control signal; not per-action-type, no `(low, high)` band, no discrete routing trichotomy. |
| **Conformal & selective prediction** | Calibrated prediction sets / a reject (abstain) option at a target error rate. | Calibrates *coverage of a prediction*, not *autonomy routing across agent action types*; no rolling per-type autonomy band. |
| **Bandits / RL for "when to act"** | Learn an act/defer policy from reward. | Heavyweight, opaque, slow to converge, hard to audit as a simple rule. |
| **SRE error budgets** | Tighten (freeze) when a budget burns, loosen on recovery. | Service-level deploy/alert gating, not per-action-type agent autonomy; no band, no trichotomy. |
| **Single-threshold agent calibration** | Learn one per-agent confidence threshold from human approve/reject. | The immediate predecessor: *one* threshold, *binary*, *per agent* — no per-type band, no escalate zone. |

## 2. Candidate-novel (the claimed combination)

1. **Per-action-type `(low, high)` bands** rather than a single point threshold.
2. **Auto / escalate / review routing trichotomy** keyed to the band (a third,
   in-between zone).
3. **Rolling, human-free recalibration** of each band from a sliding window of
   that type's outcomes — tighten on failure, loosen on success.
4. **Independent per-action-type calibration** (email, chat, task, tool,
   delegation each isolated).
5. The **emergent graduated-autonomy gradient**, bounded by clamps and hysteresis
   and made **auditable** via an append-only ledger + recalibration history.

Novelty is asserted in the **combination**, not in any single element.

## 3. Prior-art delta table

| Prior source | What it has | What it LACKS | What THIS adds |
|---|---|---|---|
| Static confidence threshold (HITL) | Single cutoff `T`; binary act/defer. | Per-type granularity; adaptation; an in-between zone. | Per-action-type **bands** that self-tune; an **escalate** zone. |
| Adaptive thresholding (control theory) | Continuous self-adjustment of one setpoint. | Per-type framing; a `(low, high)` band; discrete routing trichotomy. | Discrete **auto/escalate/review** routing over a self-tuned band, per action type. |
| Conformal / selective prediction | Calibrated abstain at a target error rate. | Autonomy routing across agent action types; rolling per-type band recalibration. | Consumes such a value; adds **per-type autonomy bands** recomputed from outcomes. |
| Bandits / RL autonomy | Learns when to act from reward. | Legibility; auditability; lightweight bounded bands. | An **auditable, rule-legible band** achieving earned autonomy without a policy net. |
| SRE error budgets | Tighten on burn / loosen on recovery (service-level). | Per-action-type agent autonomy; confidence bands; routing trichotomy. | The burn/recover intuition applied to **per-action-type autonomy bands** with routing. |
| Single-threshold agent calibration | One per-agent threshold learned from approve/reject. | Multiple action types; a `(low, high)` band; an escalate zone. | **Per-type bands** + **escalation** + emergent **graduated autonomy**. |

## 4. Honesty attestation

The searches behind this document are **directional, not exhaustive**. They
reflect a good-faith review of public techniques known to the author as of
**2026-06-25**. No representation is made that every relevant reference has been
located or cited. This disclosure exists to **add** dated material to the public
record so the described combination remains freely practiceable — not to
adjudicate the patentability of any particular later claim. Where prior art is
genuinely close (single-threshold calibration; adaptive control), we say so
plainly in §15 of the whitepaper.

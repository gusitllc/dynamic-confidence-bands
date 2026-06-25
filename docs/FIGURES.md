# Figures

All Mermaid figures from [DEFENSIVE-PUBLICATION.md](../DEFENSIVE-PUBLICATION.md),
collected with captions. They render on GitHub.

---

## Figure 1 — System architecture

The router consults per-action-type bands; all three routes feed outcomes back
to a ledger; the recalibrator updates bands from per-type sliding windows.

```mermaid
flowchart TB
  subgraph Agent["AI Agent Runtime"]
    DEC["Decision step<br/>(emits action + confidence c)"]
  end

  subgraph CBR["Confidence Band Router (this invention)"]
    RT["Router<br/>route(a, c)"]
    BS["Band Store<br/>B_a = (low_a, high_a) per action type"]
    RC["Recalibrator<br/>B_a = f(window W_a)"]
    LED["Outcome Ledger<br/>(sliding windows + audit)"]
  end

  subgraph Exec["Action Executors"]
    AUTOX["Auto-execute path"]
    ESCX["Escalation handler<br/>(time-boxed check)"]
    REVX["Human review queue"]
  end

  DEC -->|action a, confidence c| RT
  BS -->|current band| RT
  RT -->|c > high_a| AUTOX
  RT -->|low_a <= c <= high_a| ESCX
  RT -->|c < low_a| REVX

  AUTOX -->|outcome o| LED
  ESCX -->|outcome o| LED
  REVX -->|outcome o| LED

  LED -->|window W_a per type| RC
  RC -->|updated B_a| BS
  LED -.->|audit records| AUDIT[("Audit / Explainability")]
```

---

## Figure 2 — Recalibration state machine (single action type)

```mermaid
stateDiagram-v2
  [*] --> Seeded: new action type -> default band

  Seeded --> Collecting: route actions, record outcomes
  Collecting --> Collecting: sinceRecalc < M OR samples < minSamples
  Collecting --> Evaluating: sinceRecalc >= M AND samples >= minSamples

  Evaluating --> Loosening: successRate > target (err>0)
  Evaluating --> Tightening: successRate < target (err<0)
  Evaluating --> Holding: abs(err) ~ 0

  Loosening --> Clamped: bounds drop, capped by maxStep & clamps
  Tightening --> Clamped: bounds rise, capped by maxStep & clamps
  Holding --> Clamped: no material change

  Clamped --> Collecting: enforce low<=high & minWidth, reset sinceRecalc
```

---

## Figure 3 — Data model (ER-style)

`BAND_STATE` is the live control state; `OUTCOME` is the append-only ledger that
feeds windows; `RECALIBRATION` is the audit trail of band changes.

```mermaid
erDiagram
  ACTION_TYPE ||--|| BAND_STATE : "has one"
  ACTION_TYPE ||--o{ OUTCOME : "accumulates"
  ACTION_TYPE ||--o{ RECALIBRATION : "logs"

  ACTION_TYPE {
    string action_type PK "email|chat|task|tool|delegation|..."
    string agent_id     "owning agent/persona (scoped)"
    json   config_override "per-type parameter overrides"
  }

  BAND_STATE {
    string action_type FK
    string agent_id
    float  low_bound      "current low_a in [0,1]"
    float  high_bound     "current high_a in [0,1], >= low"
    float  success_rate_ewma
    int    since_recalc
    timestamp last_recalc
  }

  OUTCOME {
    bigint id PK
    string action_type FK
    string agent_id
    float  confidence     "c at decision time"
    string route          "AUTO|ESCALATE|REVIEW"
    bool   success        "graded outcome"
    float  weight         "recency weight at insert"
    timestamp ts
  }

  RECALIBRATION {
    bigint id PK
    string action_type FK
    string agent_id
    float  low_from
    float  high_from
    float  low_to
    float  high_to
    float  success_rate
    int    sample_count
    timestamp ts
  }
```

---

## Figure 4 — Worked-example sequence

The same confidence value is routed differently as each action type's band moves
independently.

```mermaid
sequenceDiagram
  participant Ag as Agent decision
  participant R as Router
  participant B as Band Store
  participant X as Executor
  participant L as Ledger
  participant C as Recalibrator

  Note over Ag,C: chat action, c = 0.82
  Ag->>R: route(chat, 0.82)
  R->>B: band(chat) = (0.70, 0.85)
  R-->>X: ESCALATE (0.70 <= 0.82 <= 0.85)
  X-->>L: outcome(chat, success=true)
  L-->>C: window(chat) reaches M outcomes
  C->>B: recalibrate chat -> (0.67, 0.82)  (loosen, success>target)

  Note over Ag,C: later chat action, c = 0.82
  Ag->>R: route(chat, 0.82)
  R->>B: band(chat) = (0.67, 0.82)
  R-->>X: AUTO once bands sink below c

  Note over Ag,C: email action, c = 0.80 after failures
  Ag->>R: route(email, 0.80)
  R->>B: band(email) = (0.74, 0.89)
  R-->>X: ESCALATE (0.74 <= 0.80 <= 0.89)
  X-->>L: outcome(email, success=false)
  L-->>C: window(email) reaches M outcomes
  C->>B: recalibrate email -> (0.77, 0.92) (tighten, success<target)
```

---

## Figure 5 — Routing trichotomy (zones over the confidence axis)

```mermaid
flowchart LR
  C["confidence c in [0,1]"] --> Q1{c < low_a?}
  Q1 -->|yes| REV["REVIEW<br/>(human gate)"]
  Q1 -->|no| Q2{c > high_a?}
  Q2 -->|yes| AUTO["AUTO<br/>(execute now)"]
  Q2 -->|no| ESC["ESCALATE<br/>(time-boxed check)"]
```

---

## Figure 6 — Autonomy gradient emerging across action types

```mermaid
flowchart TB
  subgraph G["Emergent graduated-autonomy gradient (per agent)"]
    chat["chat<br/>band sunk -> mostly AUTO"]
    task["task<br/>band mid -> mostly ESCALATE"]
    email["email<br/>band raised -> mostly REVIEW"]
  end
  OUT["observed outcomes<br/>(no manual tuning)"] --> chat
  OUT --> task
  OUT --> email
```

# Planned Open-Source Reference App — "Confidence Band Router"

This defensive publication is intended to seed **one small open-source reference
app**: a self-contained **Confidence Band Router** that any agent runtime can put
in front of its action executor. This document describes what it does, a minimal
architecture, how it maps to the invention, and a **generic** Kubernetes/AKS
deployment sketch (no internal cluster identifiers).

## 1. What it does

A stateless-routing, stateful-calibration sidecar/service that, given an
`(agent_id, action_type, confidence)` tuple, returns a routing decision —
`AUTO`, `ESCALATE`, or `REVIEW` — using the current **per-action-type band**, and
that learns from reported outcomes by **recalibrating bands without human
intervention**.

Two endpoints carry the whole mechanism:

| Endpoint | Purpose |
|---|---|
| `POST /route` | Body `{ agent_id, action_type, confidence }` → `{ route, band }`. Pure function of current band + confidence. |
| `POST /outcome` | Body `{ agent_id, action_type, confidence, route, success }` → records the outcome, slides the window, and recalibrates when due. |

Optional read endpoints support audit/explainability:

| Endpoint | Purpose |
|---|---|
| `GET /bands?agent_id=…` | Current bands per action type. |
| `GET /audit?agent_id=…&action_type=…` | Recalibration history (band transitions). |

## 2. Minimal architecture

```mermaid
flowchart LR
  AG["Agent runtime"] -->|POST /route| SVC["Confidence Band Router<br/>(this app)"]
  SVC -->|AUTO/ESCALATE/REVIEW| AG
  AG -->|POST /outcome| SVC
  SVC --> STORE[("Ledger + Band store<br/>(in-memory -> SQL)")]
  SVC -.->|/bands, /audit| OPS["Ops / dashboards"]
```

- **Core library:** the `src/band-router.js` engine from this repo (band store,
  routing trichotomy, recalibration).
- **Transport:** a thin HTTP wrapper (Node `http`, no framework required).
- **Store:** pluggable — in-memory ring buffer for the hot window; an optional
  SQL ledger (the `OUTCOME` / `BAND_STATE` / `RECALIBRATION` tables from the
  whitepaper §8) for durability and audit.

## 3. Mapping to the invention

| Invention element | App realization |
|---|---|
| Per-action-type bands (R1) | Band store keyed by `(agent_id, action_type)`. |
| Routing trichotomy (R2) | `POST /route` returns AUTO/ESCALATE/REVIEW. |
| Outcome recording (R3) | `POST /outcome` appends to the ledger. |
| Sliding window (R4) | Per-key ring buffer of last `N` outcomes. |
| Human-free recalibration (R5/R6) | Triggered on `/outcome` when `M` reached. |
| Clamps / hysteresis / min-samples (R7/R8) | Engine config; enforced before band write. |
| Auditability (R9) | `GET /audit` over `RECALIBRATION`. |
| Executor-agnostic (R10) | App knows nothing about the executor; only tuples. |
| Fail-safe (R11) | Missing/NaN confidence → REVIEW. |
| Configurable (R12) | Engine options via env / config map. |

## 4. Generic Kubernetes / AKS deployment sketch

> Generic and illustrative. **No internal cluster, namespace, registry, or host
> identifiers.** Replace every `REPLACE_*` placeholder with your own values.

**Container image** (multi-stage, distroless-style Node base):

```dockerfile
FROM node:22-slim
WORKDIR /app
COPY src/ ./src/
ENV PORT=8080 \
    CBR_WINDOW_SIZE=100 \
    CBR_RECALC_EVERY=20 \
    CBR_TARGET_SUCCESS=0.85 \
    CBR_LEARNING_RATE=0.05 \
    CBR_MAX_STEP=0.03
EXPOSE 8080
CMD ["node", "src/server.js"]
```

**Deployment + Service:**

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: confidence-band-router
spec:
  replicas: 2
  selector:
    matchLabels: { app: confidence-band-router }
  template:
    metadata:
      labels: { app: confidence-band-router }
    spec:
      containers:
        - name: cbr
          image: REPLACE_REGISTRY/confidence-band-router:1.0.0
          ports: [{ containerPort: 8080 }]
          envFrom:
            - configMapRef: { name: cbr-config }
          readinessProbe:
            httpGet: { path: /healthz, port: 8080 }
            initialDelaySeconds: 3
          livenessProbe:
            httpGet: { path: /healthz, port: 8080 }
            initialDelaySeconds: 10
          resources:
            requests: { cpu: "50m", memory: "64Mi" }
            limits:   { cpu: "250m", memory: "256Mi" }
---
apiVersion: v1
kind: Service
metadata:
  name: confidence-band-router
spec:
  selector: { app: confidence-band-router }
  ports:
    - port: 80
      targetPort: 8080
```

**ConfigMap (parameters, R12):**

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: cbr-config
data:
  CBR_WINDOW_SIZE: "100"
  CBR_RECALC_EVERY: "20"
  CBR_TARGET_SUCCESS: "0.85"
  CBR_LEARNING_RATE: "0.05"
  CBR_MAX_STEP: "0.03"
```

**Apply (generic):**

```bash
kubectl apply -f k8s/configmap.yaml
kubectl apply -f k8s/deployment.yaml
kubectl rollout status deployment/confidence-band-router
```

For durability, mount the SQL ledger via a standard `Secret`/connection-string
your platform already manages — kept out of this repo by design (no credentials).

## 5. Roadmap

1. **Library** — already present as `src/band-router.js`.
2. **HTTP service wrapper** — `src/server.js` (the two endpoints).
3. **Pluggable ledger** — in-memory → SQL adapter implementing the §8 schema.
4. **Dashboards** — read views over `RECALIBRATION` (why-was-this-auto-sent).
5. **Graded outcomes & per-tenant scoping** — richer `success` signals; isolation
   per tenant in addition to per `(agent, action_type)`.

This keeps the "ultimately one open-source app per article" plan concrete and
buildable directly from the clean-room core in this repository.

# Task 4 — Monitoring, Logging & Production Operations Strategy

End-to-end observability architecture, incident triage playbook, and production scaling strategy for **DevNotes**.

## 1. Full-Stack Observability Pipeline

```mermaid
flowchart LR
  subgraph Host["EC2 Host & Containers"]
    NE["node-exporter (:9100)"]
    CA["cadvisor (:8080)"]
    NGX["nginx (:8081/nginx_status + stdout JSON)"]
    PG["postgres:17 (:5432 + stdout)"]
    API["devnotes-api (:3000/metrics + Winston JSON)"]
  end

  NGX --> NEXP["nginx-exporter (:9113)"]
  PG --> PEXP["postgres-exporter (:9187)"]

  NE --> PROM["Prometheus (:9090, 15d TSDB)"]
  CA --> PROM
  NEXP --> PROM
  PEXP --> PROM
  API --> PROM
  PROM -->|"Evaluate alerts.yml"| ALERTS["Alert Rules"]

  NGX --> ALLOY["Grafana Alloy (5s Docker Discovery)"]
  PG --> ALLOY
  API --> ALLOY
  ALLOY -->|"devnotes_net only + service relabel"| LOKI["Loki (:3100, 7d Retention)"]

  PROM --> GRAF["Grafana (:3000, Auto-Provisioned)"]
  LOKI --> GRAF
```

## 2. Monitored Layers & Key Signals

| Layer | Collector | Key Telemetry & Probes |
|---|---|---|
| **Linux Host** | `node-exporter` | CPU utilization, available RAM, root disk (`/` on `gp3`) free percentage, network I/O |
| **Containers** | `cadvisor` | Per-container CPU, working-set memory (`container_memory_working_set_bytes`), restarts |
| **Web Edge** | `nginx-exporter` + Alloy | Active connections (`nginx_connections_active`), HTTP RPS, JSON access/error logs |
| **PostgreSQL 17** | `postgres-exporter` | `pg_up`, active connections (`pg_stat_database_numbackends`), commits/sec, DB logs |
| **DevNotes API** | `prom-client` + Winston | `devnotes_http_requests_total`, P95 request latency histogram, `devnotes_db_readiness_latency_ms`, structured JSON logs with `requestId` |

## 3. Troubleshooting Error Flow (`DRILL_500` Verification)

```mermaid
sequenceDiagram
  participant Op as "Operator (/status)"
  participant API as "devnotes-api"
  participant Alloy as "Grafana Alloy"
  participant Loki as "Loki"
  participant Graf as "Grafana"

  Op->>API: "POST /api/status/drill-500 (X-Request-Id)"
  API->>API: "Increment devnotes_drill_500_total + log Winston JSON error"
  API-->>Op: "HTTP 500 { code: DRILL_500, requestId, logql }"
  Alloy->>Loki: "Push stdout stream labeled service=devnotes-api"
  Op->>Graf: "Query {service=\"devnotes-api\"} |= \"DRILL_500\""
  Loki-->>Graf: "Exact correlated trace + Nginx edge entry via requestId"
```

### Standard LogQL Triage Queries
```logql
{service="devnotes-api"} |= "DRILL_500"
{service="devnotes-api"} | json | statusCode >= 500
{service="nginx"} | json | status >= 500
{service="devnotes-api"} | json | requestId="<req_id>"
```

## 4. Production Operations Scenario

### Alerting Thresholds ([`observability/prometheus/alerts.yml`](../observability/prometheus/alerts.yml))
- **`ServiceDown` (Critical, `1m`):** Any scrape job (`node`, `cadvisor`, `postgres`, `nginx`, `devnotes-api`, `prometheus`) reporting `up == 0`.
- **`LowDiskSpace` (Critical, `5m`):** Host `/` free space `< 15%` to prevent PostgreSQL WAL stalls or Loki write failures.
- **`HighCPUUsage` / `HighMemoryUsage` (Warning, `5m`):** Sustained utilization `> 85%` triggers capacity review before swap pressure degrades DB latency.
- **`High5xxErrorRate` (Warning, `2m`):** `sum(rate(devnotes_http_requests_total{status_code=~"5.."}[5m])) > 0.1` flags application or upstream regressions.

### SLI / SLO Targets & Incident Triage Flow
1. **SLIs:** API availability (`2xx/3xx/4xx` vs `5xx`), readiness probe latency (`devnotes_db_readiness_latency_ms`), and HTTPS edge latency P95.
2. **SLOs:** `99.9%` monthly HTTP availability; API P95 `< 250 ms`; backup job completion before `03:00 UTC`.
3. **Triage Workflow:**
   - **Alert fires (`High5xxErrorRate` or `ServiceDown`)** -> inspect `DevNotes Operations Overview` in Grafana (`Targets Up`, `Container Memory`, `API RPS by Status`).
   - **Correlate logs** -> copy `requestId` from Nginx JSON logs or `/status` error callout into Loki `{service=~"devnotes-api|nginx"} |= "<requestId>"`.
   - **Mitigate** -> if a recent release regressed, trigger [`scripts/deploy.sh`](../scripts/deploy.sh) rollback to the previous immutable SHA image tag; if resource saturation occurred, prune old logs/images or scale vertically.

### Retention & Horizontal Scaling Strategy
- **Data Retention:** Prometheus TSDB retains `15d`; Loki TSDB retains `168h` (7 days); Docker `json-file` caps local container logs at `10m x 3` per container; backups enforce `3d` local + `14d` S3 lifecycle expiration.
- **Scaling Beyond Single Node:**
  1. **Stateless Tier (`frontend`, `backend`):** Replace `/app/uploads` local Docker volume with S3 object storage (pre-signed uploads/downloads) so multiple `backend` replicas scale behind an AWS ALB or multi-upstream Nginx pool.
  2. **Database Tier:** Migrate single `postgres:17` container to Amazon RDS Multi-AZ with automated read replicas and PgBouncer connection pooling.
  3. **Observability Tier:** Move Prometheus/Loki to centralized object-storage-backed backends (Mimir/Thanos + Loki S3 backend) while running Alloy as a lightweight agent on every compute node.

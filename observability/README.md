# Observability & Edge Routing (`Nginx` + `Certbot` + `Prometheus` + `Loki` + `Alloy` + `Grafana`)

Production edge reverse proxy, TLS termination, metrics scraping, and centralized logging configuration for **DevNotes**.

## Components

| Directory | Purpose |
|---|---|
| [`nginx/`](nginx/nginx.conf) | Nginx `1.27-alpine` JSON structured logs, `stub_status` (`:8081`), auto HTTP/HTTPS template selection ([`docker-entrypoint-tls.sh`](nginx/docker-entrypoint-tls.sh)) |
| [`prometheus/`](prometheus/prometheus.yml) | Scrapes `prometheus`, `node-exporter`, `cadvisor`, `postgres-exporter`, `nginx-exporter`, and `backend:3000/metrics`; evaluates [`alerts.yml`](prometheus/alerts.yml) |
| [`loki/`](loki/loki-config.yml) | Single-binary Loki `3.4.2` with TSDB v13 schema and 7-day retention (`168h`) |
| [`alloy/`](alloy/config.alloy) | Grafana Alloy `v1.7.5` tailing Docker container stdout streams and relabeling `backend` -> `service="devnotes-api"` |
| [`grafana/`](grafana/provisioning/datasources/datasources.yml) | Auto-provisioned Prometheus & Loki datasources and `DevNotes Operations Overview` dashboard |

## Security Notes

- Only `nginx` publishes ports (`80`, `443`) to the host; Prometheus (`9090`), Loki (`3100`), Alloy (`12345`), Grafana (`3000`), and all exporters remain strictly internal on `devnotes_net`.
- Grafana and PostgreSQL Exporter credentials are mounted exclusively via Docker file secrets (`*_FILE` -> `/run/secrets/*`).

```mermaid
flowchart LR
  Nginx["Nginx :80/:443 + :8081"] -->|"Metrics"| NExp["nginx-exporter"]
  Targets["node + cadvisor + postgres-exporter + backend:3000/metrics"] --> Prom["Prometheus (15d)"]
  NExp --> Prom
  Logs["Container stdout (Nginx JSON, devnotes-api, Postgres)"] --> Alloy["Grafana Alloy"]
  Alloy --> Loki["Loki (7d)"]
  Prom --> Graf["Grafana (Auto-Provisioned Dashboards)"]
  Loki --> Graf
```

import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcryptjs';
import { getAdminSeedCredentials, resolveDatabaseUrl } from '../src/common/secrets';
import { NoteCategory, PrismaClient } from '../src/generated/prisma/client';

interface SeedNoteSpec {
  slug: string;
  title: string;
  category: NoteCategory;
  pinned: boolean;
  body: string;
}

const SEED_NOTES: SeedNoteSpec[] = [
  {
    slug: 'postgresql-17-backup-pitr-drill',
    title: 'PostgreSQL 17 automated backup and PITR drill',
    category: NoteCategory.RUNBOOK,
    pinned: true,
    body: `# PostgreSQL 17 Automated Backup & PITR Drill

Standardized recovery procedure for the primary DevNotes PostgreSQL 17 cluster and persistent attachment volume.

## Schedule
- Daily \`pg_dump -Fc\` compressed snapshot at \`02:00 UTC\`
- Tar gzip archive of \`/app/uploads\` persistent volume
- SHA-256 manifest verification and 3-day local retention pruning
- Encrypted upload (\`SSE-S3 AES-256\`) to private AWS S3 bucket with 14-day lifecycle expiration

## Verification checklist
- [x] Confirm latest dump file integrity via SHA-256 manifest
- [x] Run isolated restore container via \`scripts/restore-drill.sh\`
- [x] Verify table row counts against production database

\`\`\`bash
pg_dump -Fc devnotes | sha256sum > dump.sha256
./scripts/restore-drill.sh --verify-checksum
\`\`\`
`,
  },
  {
    slug: 'nginx-certbot-letsencrypt-tls',
    title: 'Nginx 1.27 + Certbot Let\'s Encrypt TLS routing',
    category: NoteCategory.ARCHITECTURE,
    pinned: false,
    body: `# Nginx + Certbot Edge Reverse Proxy

Production HTTP/HTTPS termination and ACME challenge routing using \`nginx:1.27-alpine\` and \`certbot/certbot\`.

## Routing table
- \`/\` -> Frontend SPA static bundle (\`nginxinc/nginx-unprivileged\` on \`:8080\`)
- \`/api/*\` & \`/metrics\` -> NestJS API (\`:3000\`)
- \`/.well-known/acme-challenge/\` -> Shared Certbot webroot volume
- \`:8081/nginx_status\` -> Internal \`stub_status\` scraped by \`nginx-prometheus-exporter\`

## Observability
Nginx emits structured JSON access logs to \`stdout\`, ingested by Grafana Alloy into Loki.
`,
  },
  {
    slug: 'prometheus-loki-alloy-scrape',
    title: 'Prometheus, Loki, and Alloy scrape configuration',
    category: NoteCategory.ARCHITECTURE,
    pinned: false,
    body: `# Prometheus, Loki, and Grafana Alloy Stack

Unified metrics and log aggregation pipeline across host, containers, Nginx, PostgreSQL, and DevNotes API.

## Scraped Targets
- \`node-exporter:9100\` — Host CPU, memory, filesystem, and network telemetry
- \`cadvisor:8080\` — Per-container CPU, memory, and I/O usage
- \`postgres-exporter:9187\` — PostgreSQL connections, transactions, and locks
- \`nginx-exporter:9113\` — Active connections and HTTP request rate
- \`backend:3000/metrics\` — Application HTTP latency histograms and 5xx counters

## Log Pipeline
Grafana Alloy tails Docker container stdout streams (Nginx JSON, Winston JSON, PostgreSQL) and ships labeled streams to Loki (7-day retention).
`,
  },
  {
    slug: 'incident-04-loki-500-trace',
    title: 'Incident #04 — Controlled 500 Loki trace verification',
    category: NoteCategory.INCIDENT,
    pinned: false,
    body: `# Incident #04 — Controlled 500 Loki Trace Verification

End-to-end validation of Winston structured error logging, \`requestId\` correlation, and Grafana Loki LogQL triage.

## Drill Trigger
Calling \`POST /api/status/drill-500\` emits a deterministic HTTP \`500\` error payload tagged with \`code: "DRILL_500"\` and a unique \`requestId\`.

## LogQL Query
\`\`\`logql
{service="devnotes-api"} |= "DRILL_500"
\`\`\`
`,
  },
  {
    slug: 'aws-ap-southeast-2-terraform-ssh',
    title: 'AWS ap-southeast-2 Terraform baseline & SSH hardening',
    category: NoteCategory.RUNBOOK,
    pinned: false,
    body: `# AWS ap-southeast-2 Terraform Baseline & SSH Hardening

Reproducible AWS infrastructure provisioned with Terraform and configured idempotently via Ansible.

## Provisioned Resources
- Dedicated VPC, public subnet, IGW, and restricted Security Group (\`22\`, \`80\`, \`443\`)
- Ubuntu 24.04 LTS EC2 instance with 50 GB \`gp3\` root volume and Elastic IP
- IAM Role + Instance Profile granting least-privilege S3 backup bucket access (zero static keys)
- AWS Budgets spend threshold alerts

## Host Hardening (Ansible)
- UFW firewall, Fail2ban SSH protection, key-only authentication, root login disabled
- Automated daily \`02:00 UTC\` backup cron job
`,
  },
];

function logSeed(level: 'info' | 'warn', message: string, extra?: Record<string, unknown>): void {
  process.stdout.write(
    `${JSON.stringify({
      timestamp: new Date().toISOString(),
      level,
      service: 'devnotes-seed',
      message,
      ...extra,
    })}\n`,
  );
}

async function main(): Promise<void> {
  const credentials = getAdminSeedCredentials();
  if (!credentials) {
    logSeed('warn', 'Skipping admin seed: APP_ADMIN_USER_FILE / APP_ADMIN_PASSWORD_FILE not configured');
    return;
  }

  const connectionString = resolveDatabaseUrl();
  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  try {
    let admin = await prisma.user.findUnique({
      where: { username: credentials.username },
    });

    if (!admin) {
      const passwordHash = await bcrypt.hash(credentials.password, 10);
      admin = await prisma.user.create({
        data: {
          username: credentials.username,
          passwordHash,
          role: 'Administrator',
        },
      });
      logSeed('info', 'Created initial administrator user');
    } else {
      logSeed('info', 'Administrator user already present; preserving existing credentials');
    }

    let createdCount = 0;
    for (const note of SEED_NOTES) {
      const existing = await prisma.note.findUnique({
        where: { slug: note.slug },
        select: { id: true },
      });
      if (!existing) {
        await prisma.note.create({
          data: {
            slug: note.slug,
            title: note.title,
            body: note.body,
            category: note.category,
            pinned: note.pinned,
            authorId: admin.id,
          },
        });
        createdCount += 1;
      }
    }

    logSeed('info', 'Seed verification complete', {
      createdNotes: createdCount,
      totalSeedTemplates: SEED_NOTES.length,
    });
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  process.stderr.write(
    `${JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'error',
      service: 'devnotes-seed',
      message: err instanceof Error ? err.message : String(err),
    })}\n`,
  );
  process.exit(1);
});

import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * Read a secret from a file path referenced by `fileEnvVar` (Docker secrets pattern),
 * falling back to `fallbackEnvVar` only when the file env var is unset.
 */
export function readSecret(
  fileEnvVar: string,
  fallbackEnvVar?: string,
  required = true,
): string {
  const filePath = process.env[fileEnvVar]?.trim();
  if (filePath) {
    let raw: string;
    try {
      raw = fs.readFileSync(filePath, 'utf8');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`Failed to read secret file from ${fileEnvVar} (${filePath}): ${msg}`);
    }
    const trimmed = raw.trim();
    if (!trimmed && required) {
      throw new Error(`Secret file referenced by ${fileEnvVar} (${filePath}) is empty`);
    }
    return trimmed;
  }

  const fallback = fallbackEnvVar ? process.env[fallbackEnvVar]?.trim() : undefined;
  if (fallback) {
    return fallback;
  }

  if (required) {
    const hint = fallbackEnvVar ? `${fileEnvVar} or ${fallbackEnvVar}` : fileEnvVar;
    throw new Error(`Missing required secret configuration: set ${hint}`);
  }

  return '';
}

/**
 * Resolve the PostgreSQL connection string from DATABASE_URL or Docker secret files.
 */
export function resolveDatabaseUrl(options?: { allowBuildPlaceholder?: boolean }): string {
  const explicitUrl = process.env.DATABASE_URL?.trim();
  if (explicitUrl) {
    return explicitUrl;
  }

  const user = readSecret('POSTGRES_USER_FILE', 'POSTGRES_USER', false);
  const password = readSecret('POSTGRES_PASSWORD_FILE', 'POSTGRES_PASSWORD', false);

  if (user && password) {
    const host = process.env.POSTGRES_HOST?.trim() || 'postgres';
    const port = process.env.POSTGRES_PORT?.trim() || '5432';
    const db = process.env.POSTGRES_DB?.trim() || 'devnotes';
    return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${encodeURIComponent(db)}?schema=public`;
  }

  if (options?.allowBuildPlaceholder) {
    return 'postgresql://localhost:5432/devnotes';
  }

  throw new Error(
    'Database connection settings missing: set DATABASE_URL or POSTGRES_USER_FILE and POSTGRES_PASSWORD_FILE',
  );
}

/**
 * Resolve the JWT signing secret from Docker secret file or env fallback.
 */
export function getJwtSecret(): string {
  return readSecret('JWT_SECRET_FILE', 'JWT_SECRET', true);
}

/**
 * Resolve initial administrator seed credentials from secret files.
 * Returns null if not configured so idempotent seed skips cleanly.
 */
export function getAdminSeedCredentials(): { username: string; password: string } | null {
  const username = readSecret('APP_ADMIN_USER_FILE', 'APP_ADMIN_USER', false);
  const password = readSecret('APP_ADMIN_PASSWORD_FILE', 'APP_ADMIN_PASSWORD', false);
  if (!username || !password) {
    return null;
  }
  return { username, password };
}

export function getUploadsDir(): string {
  return path.resolve(process.env.UPLOADS_DIR?.trim() || '/app/uploads');
}

export function getBackupsDir(): string {
  return path.resolve(process.env.BACKUPS_DIR?.trim() || '/app/backups');
}

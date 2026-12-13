import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  getAdminSeedCredentials,
  getJwtSecret,
  readSecret,
  resolveDatabaseUrl,
} from '../src/common/secrets';

describe('secrets loader (*_FILE)', () => {
  const originalEnv = { ...process.env };
  let tempDir: string;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.DATABASE_URL;
    delete process.env.POSTGRES_USER;
    delete process.env.POSTGRES_USER_FILE;
    delete process.env.POSTGRES_PASSWORD;
    delete process.env.POSTGRES_PASSWORD_FILE;
    delete process.env.JWT_SECRET;
    delete process.env.JWT_SECRET_FILE;
    delete process.env.APP_ADMIN_USER;
    delete process.env.APP_ADMIN_USER_FILE;
    delete process.env.APP_ADMIN_PASSWORD;
    delete process.env.APP_ADMIN_PASSWORD_FILE;
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'devnotes-sec-spec-'));
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('reads trimmed secret from *_FILE with precedence over fallback env var', () => {
    const secretFile = path.join(tempDir, 'jwt.secret');
    fs.writeFileSync(secretFile, '  file-value-with-newline\n', 'utf8');

    process.env.JWT_SECRET_FILE = secretFile;
    process.env.JWT_SECRET = 'fallback-value';

    expect(getJwtSecret()).toBe('file-value-with-newline');
  });

  it('throws when required secret is missing or secret file is empty', () => {
    expect(() => readSecret('JWT_SECRET_FILE', 'JWT_SECRET', true)).toThrow(
      /Missing required secret/,
    );

    const emptyFile = path.join(tempDir, 'empty.secret');
    fs.writeFileSync(emptyFile, '   \n', 'utf8');
    process.env.JWT_SECRET_FILE = emptyFile;

    expect(() => getJwtSecret()).toThrow(/is empty/);
  });

  it('encodes special characters when building PostgreSQL URL from secret files', () => {
    const userFile = path.join(tempDir, 'pg_user');
    const passFile = path.join(tempDir, 'pg_pass');
    fs.writeFileSync(userFile, 'pg_op\n', 'utf8');
    fs.writeFileSync(passFile, 'p@ss:word/100%\n', 'utf8');

    process.env.POSTGRES_USER_FILE = userFile;
    process.env.POSTGRES_PASSWORD_FILE = passFile;
    process.env.POSTGRES_HOST = 'db.internal';
    process.env.POSTGRES_PORT = '5433';
    process.env.POSTGRES_DB = 'devnotes_db';

    expect(resolveDatabaseUrl()).toBe(
      'postgresql://pg_op:p%40ss%3Aword%2F100%25@db.internal:5433/devnotes_db?schema=public',
    );
  });

  it('returns credential-free placeholder only when allowBuildPlaceholder is true', () => {
    expect(() => resolveDatabaseUrl()).toThrow(/Database connection settings missing/);
    expect(resolveDatabaseUrl({ allowBuildPlaceholder: true })).toBe(
      'postgresql://localhost:5432/devnotes',
    );
  });

  it('returns null admin seed credentials if missing and parses when both files exist', () => {
    expect(getAdminSeedCredentials()).toBeNull();

    const adminUserFile = path.join(tempDir, 'admin_user');
    const adminPassFile = path.join(tempDir, 'admin_pass');
    fs.writeFileSync(adminUserFile, 'ops_admin\n', 'utf8');
    fs.writeFileSync(adminPassFile, 'generated-pass-xyz\n', 'utf8');

    process.env.APP_ADMIN_USER_FILE = adminUserFile;
    process.env.APP_ADMIN_PASSWORD_FILE = adminPassFile;

    expect(getAdminSeedCredentials()).toEqual({
      username: 'ops_admin',
      password: 'generated-pass-xyz',
    });
  });
});

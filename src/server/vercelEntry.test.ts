import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeVercelRequestUrl } from './vercelUrl.ts';
import { getSupabaseConfig, normalizeSupabasePostgresUrl } from './supabaseDb.ts';
import { loadFirebaseProjectId } from './firebaseTokenVerify.ts';

describe('Vercel Free Hobby Deployment & Supabase Integration Readiness', () => {
  it('preserves root SEO endpoints in Vercel serverless URL normalizer', () => {
    assert.equal(normalizeVercelRequestUrl('/robots.txt'), '/robots.txt');
    assert.equal(normalizeVercelRequestUrl('/sitemap.xml'), '/sitemap.xml');
    assert.equal(normalizeVercelRequestUrl('/llms.txt'), '/llms.txt');
    assert.equal(normalizeVercelRequestUrl('/llms-full.txt'), '/llms-full.txt');
    assert.equal(normalizeVercelRequestUrl('/sitemap.xml?v=2'), '/sitemap.xml?v=2');
  });

  it('keeps /api/* intact and prefixes stripped Vercel function paths with /api', () => {
    assert.equal(normalizeVercelRequestUrl('/api/v1/health'), '/api/v1/health');
    assert.equal(normalizeVercelRequestUrl('/v1/health?check=1'), '/api/v1/health?check=1');
    assert.equal(normalizeVercelRequestUrl('v1/bootstrap'), '/api/v1/bootstrap');
  });

  it('sanitizes Vercel Supabase pooler sslmode and supa query params cleanly', () => {
    const raw = 'postgres://postgres.abc:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require&supa=base-pooler.x&pgbouncer=true';
    const cleaned = normalizeSupabasePostgresUrl(raw);
    assert.ok(!cleaned.includes('sslmode='));
    assert.ok(!cleaned.includes('supa='));
    assert.ok(cleaned.includes('pgbouncer=true'));
  });

  it('detects Vercel Marketplace Supabase integration env vars and infers projectRef', () => {
    const cfg = getSupabaseConfig({
      STORAGE_SUPABASE_URL: 'https://myauramillref.supabase.co',
      STORAGE_POSTGRES_URL: 'postgres://postgres:pw@pooler.supabase.com:6543/postgres?sslmode=require',
    });
    assert.equal(cfg.mode, 'supabase_postgres');
    assert.equal(cfg.projectRef, 'myauramillref');
    assert.equal(cfg.url, 'https://myauramillref.supabase.co');
    assert.ok(!cfg.dbUrl.includes('sslmode='));
  });

  it('loads Firebase projectId from bundled config fallback for Vercel serverless', () => {
    const projectId = loadFirebaseProjectId();
    assert.equal(projectId, 'atomic-yolk-75v9p');
  });

  it('configures vercel.json with Firebase config bundle, SEO rewrites, and API noindex header', () => {
    const raw = fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf-8');
    const cfg = JSON.parse(raw) as {
      functions?: Record<string, { includeFiles?: string }>;
      rewrites?: Array<{ source: string; destination: string }>;
      headers?: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    };
    const inc = cfg.functions?.['api/index.js']?.includeFiles || '';
    assert.match(inc, /supabase\/schema\.sql/);
    assert.match(inc, /firebase-applet-config\.json/);

    const rewriteSources = (cfg.rewrites || []).map((r) => r.source);
    assert.ok(rewriteSources.includes('/robots.txt'));
    assert.ok(rewriteSources.includes('/sitemap.xml'));
    assert.ok(rewriteSources.includes('/llms.txt'));
    assert.ok(rewriteSources.includes('/llms-full.txt'));

    const apiHeaderBlock = (cfg.headers || []).find((h) => h.source === '/api/(.*)');
    assert.ok(apiHeaderBlock);
    assert.ok(
      apiHeaderBlock!.headers.some((h) => h.key === 'X-Robots-Tag' && h.value.includes('noindex'))
    );
  });
});

import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { setInlineHandler } from '../src/jobs/queue.js';
import { handleJob } from '../src/jobs/handlers.js';

setInlineHandler(handleJob);

let app: FastifyInstance | null = null;
export async function getApp() {
  app ??= await buildApp();
  return app;
}

export class Agent {
  cookie = '';
  constructor(private app: FastifyInstance) {}
  async req(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: unknown, opts: { csrf?: boolean } = {}) {
    const headers: Record<string, string> = { cookie: this.cookie };
    if (opts.csrf !== false) headers['x-px-client'] = 'web';
    const res = await this.app.inject({ method, url, payload: payload as object, headers });
    const sc = res.headers['set-cookie'];
    const first = Array.isArray(sc) ? sc[0] : sc;
    if (first?.startsWith('px_session=')) this.cookie = first.split(';')[0]!;
    return { status: res.statusCode, body: res.body ? safeJson(res.body) : null, headers: res.headers, raw: res.body };
  }
}

function safeJson(s: string) {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

let n = 0;
export async function registerUser(app: FastifyInstance, org = 'Test Firma') {
  const a = new Agent(app);
  const email = `u${Date.now()}${n++}@example.com`;
  const r = await a.req('POST', '/auth/register', { name: 'Test Kullanıcı', email, password: 'cok-guclu-sifre-123', organizationName: org });
  if (r.status !== 201) throw new Error(`register failed ${r.status} ${JSON.stringify(r.body)}`);
  return { agent: a, email, orgId: r.body.activeOrganization.id as string };
}

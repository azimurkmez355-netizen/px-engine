import { beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { Agent, getApp, registerUser } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = await getApp();
});

describe('authentication', () => {
  it('registers, returns session, and hides password hash', async () => {
    const { agent } = await registerUser(app, 'Usta Pazar Test');
    const me = await agent.req('GET', '/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.activeOrganization.role).toBe('OWNER');
    expect(JSON.stringify(me.body)).not.toContain('passwordHash');
    const sub = await agent.req('GET', '/billing/subscription');
    expect(sub.body.subscription.status).toBe('TRIALING');
    expect(sub.body.paymentProvider).toBe('NOT_CONFIGURED');
  });

  it('rejects wrong password and unauthenticated access', async () => {
    const { email } = await registerUser(app);
    const a = new Agent(app);
    expect((await a.req('POST', '/auth/login', { email, password: 'yanlis-sifre-000' })).status).toBe(401);
    expect((await a.req('GET', '/stores')).status).toBe(401);
    expect((await a.req('POST', '/auth/login', { email, password: 'cok-guclu-sifre-123' })).status).toBe(200);
    expect((await a.req('GET', '/stores')).status).toBe(200);
  });

  it('requires CSRF header on state-changing requests', async () => {
    const { agent } = await registerUser(app);
    const r = await agent.req('POST', '/stores', { name: 'X', domain: 'www.ornek.com' }, { csrf: false });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('CSRF');
  });

  it('logout invalidates the session', async () => {
    const { agent } = await registerUser(app);
    await agent.req('POST', '/auth/logout');
    expect((await agent.req('GET', '/auth/me')).status).toBe(401);
  });
});

describe('tenant isolation', () => {
  it('one organization cannot see or touch another organization data', async () => {
    const a = await registerUser(app, 'Firma A');
    const b = await registerUser(app, 'Firma B');
    const store = await a.agent.req('POST', '/stores', { name: 'A Mağaza', domain: '127.0.0.1:1', environment: 'TEST' });
    expect(store.status).toBe(201);
    const p = await prisma.storeProduct.create({
      data: {
        organizationId: a.orgId, storeId: store.body.id, externalId: '1', name: 'Gizli Ürün', raw: {}, contentHash: 'x',
        price: '999.00',
      },
    });

    expect((await b.agent.req('GET', `/stores/${store.body.id}`)).status).toBe(404);
    expect((await b.agent.req('GET', `/products/${p.id}`)).status).toBe(404);
    expect((await b.agent.req('POST', `/stores/${store.body.id}/sync`)).status).toBe(404);
    expect((await b.agent.req('PUT', `/stores/${store.body.id}/credentials`, { clientId: 'aaaa', clientSecret: 'bbbb' })).status).toBe(404);
    const list = await b.agent.req('GET', '/products');
    expect(list.body.total).toBe(0);
    const stores = await b.agent.req('GET', '/stores');
    expect(stores.body).toHaveLength(0);
    // Kendi firmasında görünür
    expect((await a.agent.req('GET', `/products/${p.id}`)).body.name).toBe('Gizli Ürün');
  });

  it('cannot switch into an organization without membership', async () => {
    const a = await registerUser(app);
    const b = await registerUser(app);
    expect((await b.agent.req('POST', '/auth/switch-organization', { organizationId: a.orgId })).status).toBe(403);
  });
});

describe('roles and invitations', () => {
  it('invited analyst can read but cannot manage stores or members', async () => {
    const owner = await registerUser(app);
    const inv = await owner.agent.req('POST', '/org/invitations', { email: `analist${Date.now()}@example.com`, role: 'ANALYST' });
    expect(inv.status).toBe(201);
    expect(inv.body.emailDelivery).toBe('NOT_CONFIGURED');
    const token = inv.body.inviteUrl.split('/invite/')[1];

    const analyst = new Agent(app);
    const acc = await analyst.req('POST', '/auth/accept-invitation', { token, name: 'Analist', password: 'cok-guclu-sifre-456' });
    expect(acc.status).toBe(200);
    expect(acc.body.activeOrganization.role).toBe('ANALYST');
    expect((await analyst.req('GET', '/stores')).status).toBe(200);
    expect((await analyst.req('POST', '/stores', { name: 'X', domain: 'www.ornek.com' })).status).toBe(403);
    expect((await analyst.req('POST', '/org/invitations', { email: 'x@example.com', role: 'EDITOR' })).status).toBe(403);
    // Token tekrar kullanılamaz
    expect((await new Agent(app).req('POST', '/auth/accept-invitation', { token, name: 'Z', password: 'cok-guclu-sifre-789' })).status).toBe(400);
  });

  it('admin cannot invite an owner; last owner cannot be demoted', async () => {
    const owner = await registerUser(app);
    expect((await owner.agent.req('POST', '/org/invitations', { email: 'o@example.com', role: 'OWNER' })).status).toBe(403);
    const members = await owner.agent.req('GET', '/org/members');
    const self = members.body.members[0];
    expect((await owner.agent.req('PATCH', `/org/members/${self.id}`, { role: 'ADMIN' })).status).toBe(400);
  });

  it('writes audit log entries', async () => {
    const owner = await registerUser(app);
    const log = await owner.agent.req('GET', '/org/audit-log');
    expect(log.body.map((l: { action: string }) => l.action)).toContain('auth.register');
  });
});

import { describe, expect, it, vi } from 'vitest';

describe('store domain validation (production rules)', () => {
  it('rejects internal hosts and IPs', async () => {
    vi.resetModules();
    const prev = process.env.IDEASOFT_ALLOW_INSECURE_HOSTS;
    process.env.IDEASOFT_ALLOW_INSECURE_HOSTS = '0';
    const { normalizeStoreDomain } = await import('../src/modules/ideasoft/host.js');
    expect(normalizeStoreDomain('https://www.UstaPazar.com/urunler')).toBe('www.ustapazar.com');
    expect(() => normalizeStoreDomain('127.0.0.1')).toThrow();
    expect(() => normalizeStoreDomain('localhost')).toThrow();
    expect(() => normalizeStoreDomain('shop.internal')).toThrow();
    expect(() => normalizeStoreDomain('example.com:8080')).toThrow();
    process.env.IDEASOFT_ALLOW_INSECURE_HOSTS = prev;
  });
});

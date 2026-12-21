// @vitest-environment node
/**
 * The verification BFF's Pro gate (priority review) reads Pro with the shared
 * fail-closed reader — the same one the Pro card and Settings use. A paid plan
 * with no `isActive`, or with no period end, is not live Pro there, so it must
 * not buy priority here either (Arrival follow-up; same fix as Analytics #81).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  process.env.API_GATEWAY_URL = 'https://gw.internal';
  process.env.INTERNAL_SECRET = 'k';
});
afterEach(() => { vi.unstubAllGlobals(); });

const answer = (sub: Record<string, unknown>) =>
  vi.fn(async () => new Response(JSON.stringify({ success: true, data: { subscription: sub } }), { status: 200 }));

describe('zone server: resolveProStatus', () => {
  it('live Pro (active, period end ahead) is Pro', async () => {
    vi.stubGlobal('fetch', answer({ plan: 'PRO', isActive: true, isExpired: false, current_period_end: '2099-01-01T00:00:00.000Z' }));
    const { resolveProStatus } = await import('@/lib/zone/server');
    expect(await resolveProStatus('tok')).toBe(true);
  });

  it.each([
    ['no isActive',   { plan: 'PRO', isExpired: false, current_period_end: '2099-01-01T00:00:00.000Z' }],
    ['no period end', { plan: 'PRO', isActive: true, isExpired: false }],
    ['expired',       { plan: 'PRO', isActive: true, isExpired: true, current_period_end: '2099-01-01T00:00:00.000Z' }],
    ['FREE',          { plan: 'FREE', isActive: true, current_period_end: '2099-01-01T00:00:00.000Z' }],
  ])('a plan with %s is not Pro (fail closed, like the Pro card)', async (_label, sub) => {
    vi.stubGlobal('fetch', answer(sub));
    const { resolveProStatus } = await import('@/lib/zone/server');
    expect(await resolveProStatus('tok')).toBe(false);
  });

  it('agrees with the shared reader on every case above', async () => {
    const cases = [
      { plan: 'PRO', isActive: true, isExpired: false, current_period_end: '2099-01-01T00:00:00.000Z' },
      { plan: 'PRO', isExpired: false, current_period_end: '2099-01-01T00:00:00.000Z' },
      { plan: 'PRO', isActive: true, isExpired: false },
    ];
    for (const sub of cases) {
      vi.resetModules();
      vi.stubGlobal('fetch', answer(sub));
      const zone = await import('@/lib/zone/server');
      const shared = await import('@/lib/subscription/pro-status');
      expect(await zone.resolveProStatus('tok')).toBe(await shared.resolveProStatus('tok'));
    }
  });
});

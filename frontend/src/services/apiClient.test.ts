import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchBackendHealth, loginAccount } from './apiClient';

describe('apiClient', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns OFFLINE health when backend is unreachable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network error'));
    const health = await fetchBackendHealth();
    expect(health.status).toBe('OFFLINE');
  });

  it('parses UP health payload from backend', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ status: 'UP', service: 'tih-core-api', database: 'UP', redis: 'UP' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const health = await fetchBackendHealth();
    expect(health.status).toBe('UP');
    expect(health.database).toBe('UP');
    expect(health.redis).toBe('UP');
  });

  it('surfaces backend error messages on invalid login', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ message: 'Invalid credentials' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(
      loginAccount({ email: 'a@b.com', password: 'wrongpassword' }),
    ).rejects.toThrow('Invalid credentials');
  });
});

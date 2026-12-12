import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiClient, resolveApiBaseUrl } from '../client';

describe('API Client Ngrok Tunnel Detection & Custom Cloud URL Routing', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('allows configuring a permanent cloud backend URL including Render hosts without stripping', () => {
    apiClient.setBaseUrl('https://geohub-backend.onrender.com/api/');
    expect(resolveApiBaseUrl()).toBe('https://geohub-backend.onrender.com/api');
  });

  it('detects ngrok HTML error/interstitial responses in testServerHealth instead of misreporting OK', async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 502,
      headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
      text: async () => '<!DOCTYPE html><html><body>ERR_NGROK_3200 Tunnel offline</body></html>',
    } as any);

    const res = await apiClient.testServerHealth();
    expect(res.ok).toBe(false);
    expect(res.message).toContain('ngrok');
  });

  it('surfaces an explicit tunnel offline error when login receives HTML interstitial instead of JSON', async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'text/html' }),
      text: async () => '<html><body>ngrok warning</body></html>',
    } as any);

    await expect(apiClient.login('7376242IT306', 'geohub')).rejects.toThrow(/ngrok.*offline/i);
  });
});

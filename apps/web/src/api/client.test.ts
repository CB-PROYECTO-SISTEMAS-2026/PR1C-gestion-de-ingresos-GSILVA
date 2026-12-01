import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from './client';

describe('api connectivity guard', () => {
  afterEach(() => vi.restoreAllMocks());

  it('blocks state-changing operations when the browser is offline', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    await expect(api('/wallet/refunds', { method: 'POST', body: '{}' })).rejects.toMatchObject({ status: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not report a successful state change when the server cannot be reached', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(api('/wallet/refunds', { method: 'POST', body: '{}' })).rejects.toBeInstanceOf(ApiError);
  });
});

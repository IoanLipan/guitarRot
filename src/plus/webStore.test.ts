import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createWebStore } from './webStore';

const auth = vi.hoisted(() => ({ readEntitlements: vi.fn() }));
vi.mock('@/cloud/auth', () => auth);

function show(state: 'hidden' | 'visible') {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('Plus on the web', () => {
  beforeEach(() => auth.readEntitlements.mockReset().mockResolvedValue(['plus']));
  afterEach(() => vi.restoreAllMocks());

  it('reads a fresh token when somebody is signed in, and nothing when nobody is', async () => {
    const store = createWebStore();
    expect(await store.identify(null)).toBe(false);
    expect(auth.readEntitlements).not.toHaveBeenCalled();
    expect(await store.identify('u1')).toBe(true);
    expect(auth.readEntitlements.mock.calls).toEqual([[true]]);
    expect(store.shop).toBeNull();
  });

  it('falls back on the stored token when a fresh one cannot be had', async () => {
    auth.readEntitlements.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([]);
    expect(await createWebStore().identify('u1')).toBe(false);
    expect(auth.readEntitlements.mock.calls).toEqual([[true], [false]]);
  });

  it('reads again when the tab comes back after being hidden, and only then', async () => {
    const store = createWebStore();
    const heard = vi.fn();
    const stop = store.watch(heard);
    await store.identify('u1');
    show('visible');
    expect(auth.readEntitlements).toHaveBeenCalledTimes(1);
    show('hidden');
    show('visible');
    show('visible');
    await vi.waitFor(() => expect(heard).toHaveBeenCalledWith(true));
    expect(auth.readEntitlements).toHaveBeenCalledTimes(2);
    stop();
    show('hidden');
    show('visible');
    expect(auth.readEntitlements).toHaveBeenCalledTimes(2);
  });
});

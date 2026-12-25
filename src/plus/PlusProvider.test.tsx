import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { AccountContext } from '@/cloud/AccountProvider';
import { track } from '@/cloud/analytics';
import type { AccountApi } from '@/cloud/types';
import type { PaywallConfig } from './config';
import { PlusProvider, usePlus, type PlusApi } from './PlusProvider';
import type { PlusStore } from './store';

const world = vi.hoisted(() => ({
  store: null as unknown as PlusStore,
  built: 0,
}));

vi.mock('@/cloud/analytics', () => ({ track: vi.fn() }));
vi.mock('./nativeStore', () => ({
  createNativeStore: () => {
    world.built += 1;
    return world.store;
  },
}));
vi.mock('./webStore', () => ({
  createWebStore: () => {
    world.built += 1;
    return world.store;
  },
}));

const STORE: PaywallConfig = { mode: 'store', apiKey: 'appl_x' };

let report: (plus: boolean) => void = () => undefined;
function fakeStore(overrides: Partial<PlusStore> = {}): PlusStore {
  return {
    identify: vi.fn(async () => false),
    watch: vi.fn((onChange) => {
      report = onChange;
      return () => undefined;
    }),
    shop: {
      plans: vi.fn(async () => []),
      buy: vi.fn(async () => ({ kind: 'bought' as const, plus: true })),
      restore: vi.fn(async () => true),
      manageUrl: vi.fn(async () => null),
    },
    ...overrides,
  };
}

let plus: PlusApi;
function Probe() {
  plus = usePlus();
  return <p data-testid="status">{plus.status}</p>;
}

type Who = 'loading' | 'signed-out' | string;
function tree(who: Who, config: PaywallConfig) {
  const signedIn = who !== 'loading' && who !== 'signed-out';
  const account = {
    status: signedIn ? 'signed-in' : who,
    user: signedIn ? { uid: who } : null,
  } as AccountApi;
  return (
    <AccountContext.Provider value={account}>
      <PlusProvider config={config}>
        <Probe />
      </PlusProvider>
    </AccountContext.Provider>
  );
}

const settle = () => act(async () => void (await vi.dynamicImportSettled()));
const status = () => screen.getByTestId('status').textContent;

async function open(who: Who = 'signed-out', config: PaywallConfig = STORE) {
  const view = render(tree(who, config));
  await settle();
  await settle();
  return {
    become: async (next: Who) => {
      view.rerender(tree(next, config));
      await settle();
    },
  };
}

describe('PlusProvider', () => {
  beforeEach(() => {
    world.store = fakeStore();
    world.built = 0;
    vi.mocked(track).mockClear();
  });
  afterEach(cleanup);

  it('does nothing at all with the paywall off', async () => {
    await open('u1', { mode: 'off' });
    expect(status()).toBe('off');
    expect(world.built).toBe(0);
    act(() => plus.openPaywall('song'));
    expect(plus.paywallSource).toBeNull();
    expect(track).not.toHaveBeenCalled();
  });

  it('waits for the account, then asks about that person', async () => {
    const app = await open('loading');
    expect(status()).toBe('loading');
    expect(world.store.identify).not.toHaveBeenCalled();
    await app.become('u1');
    expect(world.store.identify).toHaveBeenCalledWith('u1');
    expect(status()).toBe('free');
  });

  it('follows a sign-in and a sign-out', async () => {
    world.store = fakeStore({ identify: vi.fn(async (uid) => uid === 'u1') });
    const app = await open();
    expect(status()).toBe('free');
    await app.become('u1');
    expect(status()).toBe('plus');
    await app.become('signed-out');
    expect(status()).toBe('free');
    expect(vi.mocked(world.store.identify).mock.calls).toEqual([[null], ['u1'], [null]]);
  });

  it('ignores an answer that arrives after the person changed', async () => {
    let answer: (value: boolean) => void = () => undefined;
    world.store = fakeStore({
      identify: vi.fn((uid) => (uid === 'u1' ? new Promise<boolean>((resolve) => (answer = resolve)) : Promise.resolve(false))),
    });
    const app = await open();
    await app.become('u1');
    await app.become('signed-out');
    // The second change waits its turn: identity changes never overlap.
    expect(world.store.identify).toHaveBeenCalledTimes(2);
    await act(async () => answer(true));
    expect(status()).toBe('free');
    expect(world.store.identify).toHaveBeenCalledTimes(3);
  });

  it('is free when the store cannot answer', async () => {
    world.store = fakeStore({ identify: vi.fn(() => Promise.reject(new Error('offline'))) });
    await open();
    expect(status()).toBe('free');
  });

  it('takes a change the store reports on its own', async () => {
    await open();
    act(() => report(true));
    expect(status()).toBe('plus');
    act(() => report(false));
    expect(status()).toBe('free');
  });

  it('opens the paywall from the free app, reports it, and closes it once bought', async () => {
    await open();
    act(() => plus.openPaywall('song'));
    expect(plus.paywallSource).toBe('song');
    expect(track).toHaveBeenCalledWith('paywall_view', { source: 'song' });
    await act(async () => void (await plus.buy('monthly')));
    expect(status()).toBe('plus');
    expect(plus.paywallSource).toBeNull();
    expect(track).toHaveBeenCalledWith('plus_purchase', { plan: 'monthly' });
  });

  it('unlocks on a restore, and not on a cancelled purchase', async () => {
    const shop = fakeStore().shop!;
    world.store = fakeStore({ shop: { ...shop, buy: async () => ({ kind: 'cancelled' }) } });
    await open();
    await act(async () => void (await plus.buy('annual')));
    expect(status()).toBe('free');
    expect(track).not.toHaveBeenCalled();
    await act(async () => void (await plus.restore()));
    expect(status()).toBe('plus');
  });
});

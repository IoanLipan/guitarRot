import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAccount } from '@/cloud/AccountProvider';
import { track } from '@/cloud/analytics';
import { paywall, type PaywallConfig } from './config';
import type { PlusStatus } from './gate';
import type { Plan, PlanId, PlusStore, PurchaseOutcome, Shop } from './store';

/** Where the paywall was opened from, for the usage analytics. */
export type PaywallSource = 'song' | 'lesson' | 'quiz' | 'tone' | 'settings';

export type PlusApi = {
  status: PlusStatus;
  /** Plus can be bought right here (a phone, or the development demo), not only used. */
  canBuy: boolean;
  /** Why the paywall is open, or null while it is closed. */
  paywallSource: PaywallSource | null;
  openPaywall(source: PaywallSource): void;
  closePaywall(): void;
  loadPlans(): Promise<Plan[]>;
  buy(id: PlanId): Promise<PurchaseOutcome>;
  restore(): Promise<boolean>;
  manageUrl(): Promise<string | null>;
};

const noShop = () => Promise.reject(new Error('Nothing is sold here.'));

/** What `usePlus()` returns where there is no provider: no paywall, nothing locked. */
const OFF: PlusApi = {
  status: 'off',
  canBuy: false,
  paywallSource: null,
  openPaywall: () => undefined,
  closePaywall: () => undefined,
  loadPlans: noShop,
  buy: noShop,
  restore: noShop,
  manageUrl: async () => null,
};

export const PlusContext = createContext<PlusApi>(OFF);

export function usePlus(): PlusApi {
  return useContext(PlusContext);
}

/** Each backend is its own chunk, fetched only by a build with the paywall on. */
async function loadStore(config: PaywallConfig): Promise<PlusStore> {
  // Behind the literal DEV check, so a production build has no demo store at all.
  if (import.meta.env.DEV && config.mode === 'demo') return (await import('./demoStore')).createDemoStore();
  if (config.mode === 'store') return (await import('./nativeStore')).createNativeStore(config.apiKey);
  return (await import('./webStore')).createWebStore();
}

/**
 * Knows whether the person has Plus. With the paywall off it renders its
 * children and does nothing else. It must sit inside AccountProvider: the
 * store is told who is signed in.
 */
export function PlusProvider({ children, config = paywall }: { children: ReactNode; config?: PaywallConfig }) {
  const account = useAccount();
  const off = config.mode === 'off';
  const [status, setStatus] = useState<PlusStatus>(off ? 'off' : 'loading');
  const [requested, setRequested] = useState<PaywallSource | null>(null);
  const statusRef = useRef(status);
  statusRef.current = status;

  const storeRef = useRef<Promise<PlusStore> | null>(null);
  /** Changes of who is signed in run one after another; `turn` counts them, so an old answer can be told apart. */
  const line = useRef<Promise<void>>(Promise.resolve());
  const turn = useRef(0);
  const settled = useRef(0);

  const api = useMemo(() => {
    function store(): Promise<PlusStore> {
      storeRef.current ??= loadStore(config).catch((error: unknown) => {
        storeRef.current = null;
        throw error;
      });
      return storeRef.current;
    }

    /** The shop, once whoever is signed in has been told to it. */
    async function shop(): Promise<Shop> {
      await line.current;
      const { shop: found } = await store();
      if (found === null) return noShop();
      return found;
    }

    function unlock(asked: number, plus: boolean) {
      if (plus && asked === turn.current) setStatus('plus');
    }

    return {
      store,
      actions: {
        openPaywall(source: PaywallSource) {
          if (statusRef.current !== 'free') return;
          track('paywall_view', { source });
          setRequested(source);
        },
        closePaywall: () => setRequested(null),
        loadPlans: async () => (await shop()).plans(),
        async buy(id: PlanId) {
          const found = await shop();
          const asked = turn.current;
          const outcome = await found.buy(id);
          if (outcome.kind === 'bought') {
            track('plus_purchase', { plan: id });
            unlock(asked, outcome.plus);
          }
          return outcome;
        },
        async restore() {
          const found = await shop();
          const asked = turn.current;
          const plus = await found.restore();
          unlock(asked, plus);
          return plus;
        },
        manageUrl: async () => (await shop()).manageUrl(),
      },
    };
  }, [config]);

  const uid = account.status === 'signed-in' ? account.user.uid : null;
  // Until the account has answered there is nobody to tell the store about.
  const waiting = account.status === 'loading';

  useEffect(() => {
    if (off) return;
    let stop: (() => void) | undefined;
    let gone = false;
    api
      .store()
      .then((store) => {
        if (gone) return;
        stop = store.watch((plus) => {
          // While the store is changing person, what it reports may be about the last one.
          if (settled.current === turn.current && turn.current > 0) setStatus(plus ? 'plus' : 'free');
        });
      })
      .catch(() => undefined);
    return () => {
      gone = true;
      stop?.();
    };
  }, [off, api]);

  useEffect(() => {
    if (off || waiting) return;
    const mine = ++turn.current;
    line.current = line.current.then(async () => {
      if (mine !== turn.current) return;
      let plus = false;
      try {
        plus = await (await api.store()).identify(uid);
      } catch {
        // Nothing is known about this person: the free app, with Restore purchases still there.
      }
      if (mine !== turn.current) return;
      settled.current = mine;
      setStatus(plus ? 'plus' : 'free');
    });
  }, [off, waiting, uid, api]);

  useEffect(() => {
    if (status === 'plus') setRequested(null);
  }, [status]);

  const value = useMemo<PlusApi>(
    () => ({
      status,
      canBuy: config.mode === 'store' || config.mode === 'demo',
      paywallSource: status === 'free' ? requested : null,
      ...api.actions,
    }),
    [status, requested, config, api],
  );

  return <PlusContext.Provider value={off ? OFF : value}>{children}</PlusContext.Provider>;
}

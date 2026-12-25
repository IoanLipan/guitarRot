import { vi } from 'vitest';
import type { PlusApi } from './PlusProvider';

/** A `usePlus()` answer for tests of the screens that ask: the free app, every action a spy. */
export function fakePlus(overrides: Partial<PlusApi> = {}): PlusApi {
  return {
    status: 'free',
    canBuy: true,
    paywallSource: null,
    openPaywall: vi.fn(),
    closePaywall: vi.fn(),
    loadPlans: vi.fn(async () => []),
    buy: vi.fn(async () => ({ kind: 'cancelled' as const })),
    restore: vi.fn(async () => false),
    manageUrl: vi.fn(async () => null),
    ...overrides,
  };
}

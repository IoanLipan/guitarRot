/**
 * A pretend store for looking at the paywall in a browser (`VITE_PAYWALL=demo npm run dev`).
 * Development only: a production build never imports it. Nothing is charged or remembered.
 */

import type { Plan, PlusStore } from './store';

const PLANS: Plan[] = [
  { id: 'annual', priceString: '€29.99', price: 29.99, currency: 'EUR', trial: { count: 7, unit: 'day' } },
  { id: 'monthly', priceString: '€4.99', price: 4.99, currency: 'EUR', trial: null },
  { id: 'lifetime', priceString: '€49.99', price: 49.99, currency: 'EUR', trial: null },
];

export function createDemoStore(): PlusStore {
  let bought = false;
  return {
    identify: async () => bought,
    watch: () => () => undefined,
    shop: {
      plans: async () => PLANS,
      buy: async () => {
        await new Promise((resolve) => setTimeout(resolve, 600));
        bought = true;
        return { kind: 'bought', plus: true };
      },
      restore: async () => bought,
      manageUrl: async () => null,
    },
  };
}

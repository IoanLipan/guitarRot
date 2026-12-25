/** What a store backend (./nativeStore, ./webStore, ./demoStore) gives the PlusProvider. */

/** The entitlement that unlocks everything, as it is named in RevenueCat. */
export const PLUS_ENTITLEMENT = 'plus';

export type PlanId = 'annual' | 'monthly' | 'lifetime';

export type Trial = { count: number; unit: 'day' | 'week' | 'month' | 'year' };

export type Plan = {
  id: PlanId;
  /** The store's localised price: the only price ever shown. */
  priceString: string;
  price: number;
  currency: string;
  /** A free trial the store says this person can have, or null. */
  trial: Trial | null;
};

export type PurchaseOutcome = { kind: 'bought'; plus: boolean } | { kind: 'cancelled' } | { kind: 'pending' };

export type Shop = {
  plans(): Promise<Plan[]>;
  buy(id: PlanId): Promise<PurchaseOutcome>;
  /** True when restoring turned up Plus. */
  restore(): Promise<boolean>;
  /** Where a subscription is managed, when the store knows. */
  manageUrl(): Promise<string | null>;
};

export type PlusStore = {
  /** Follows the account (null is signed out) and says whether that person has Plus. */
  identify(uid: string | null): Promise<boolean>;
  /** Reports changes that arrive on their own. Returns the way to stop. */
  watch(onChange: (plus: boolean) => void): () => void;
  /** Null where nothing can be bought (the web). */
  shop: Shop | null;
};

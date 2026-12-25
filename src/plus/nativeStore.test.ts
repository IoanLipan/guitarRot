import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { createNativeStore } from './nativeStore';

const rc = vi.hoisted(() => ({
  configure: vi.fn(),
  isAnonymous: vi.fn(),
  getAppUserID: vi.fn(),
  addCustomerInfoUpdateListener: vi.fn(),
  logIn: vi.fn(),
  logOut: vi.fn(),
  getCustomerInfo: vi.fn(),
  getOfferings: vi.fn(),
  checkTrialOrIntroductoryPriceEligibility: vi.fn(),
  purchasePackage: vi.fn(),
  restorePurchases: vi.fn(),
}));

vi.mock('@revenuecat/purchases-capacitor', () => ({
  Purchases: rc,
  INTRO_ELIGIBILITY_STATUS: { INTRO_ELIGIBILITY_STATUS_ELIGIBLE: 2 },
  PURCHASES_ERROR_CODE: { PURCHASE_CANCELLED_ERROR: '1', PAYMENT_PENDING_ERROR: '20' },
}));

const info = (plus: boolean, managementURL: string | null = null) => ({
  customerInfo: { entitlements: { active: plus ? { plus: {} } : {} }, managementURL },
});

const product = (identifier: string, price: number, more: object = {}) => ({
  product: { identifier, price, priceString: `${price} lei`, currencyCode: 'RON', introPrice: null, defaultOption: null, ...more },
});

describe('the store on a phone', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    rc.isAnonymous.mockResolvedValue({ isAnonymous: true });
    rc.getCustomerInfo.mockResolvedValue(info(false));
    rc.logIn.mockResolvedValue(info(true));
    rc.logOut.mockResolvedValue(info(false));
    rc.restorePurchases.mockResolvedValue(info(true));
  });

  it('configures once, with the account’s uid when there is one', async () => {
    const store = createNativeStore('appl_x');
    await store.identify('u1');
    await store.identify('u1');
    expect(rc.configure).toHaveBeenCalledTimes(1);
    expect(rc.configure).toHaveBeenCalledWith({ apiKey: 'appl_x', appUserID: 'u1' });
    expect(rc.logIn).not.toHaveBeenCalled();
  });

  it('logs in later, and logs out only somebody who was logged in', async () => {
    const store = createNativeStore('appl_x');
    await store.identify(null);
    await store.identify(null);
    expect(rc.configure).toHaveBeenCalledWith({ apiKey: 'appl_x' });
    expect(rc.logOut).not.toHaveBeenCalled();
    expect(await store.identify('u1')).toBe(true);
    expect(rc.logIn).toHaveBeenCalledWith({ appUserID: 'u1' });
    expect(await store.identify(null)).toBe(false);
    expect(rc.logOut).toHaveBeenCalledTimes(1);
  });

  it('logs out an id left over from last time, when nobody is signed in now', async () => {
    rc.isAnonymous.mockResolvedValue({ isAnonymous: false });
    rc.getAppUserID.mockResolvedValue({ appUserID: 'old' });
    await createNativeStore('appl_x').identify(null);
    expect(rc.logOut).toHaveBeenCalledTimes(1);
  });

  it('passes on what RevenueCat reports, until stopped', async () => {
    const store = createNativeStore('appl_x');
    const heard = vi.fn();
    const stop = store.watch(heard);
    await store.identify(null);
    const listener = rc.addCustomerInfoUpdateListener.mock.calls[0]![0];
    listener(info(true).customerInfo);
    stop();
    listener(info(false).customerInfo);
    expect(heard.mock.calls).toEqual([[true]]);
  });

  it('offers the standard packages with the store’s prices, and a trial only when eligible on iOS', async () => {
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('ios');
    const intro = { price: 0, periodUnit: 'DAY', periodNumberOfUnits: 7, cycles: 1 };
    rc.getOfferings.mockResolvedValue({
      current: {
        annual: product('a', 200, { introPrice: intro }),
        monthly: product('m', 25, { introPrice: intro }),
        lifetime: product('l', 400),
      },
    });
    rc.checkTrialOrIntroductoryPriceEligibility.mockImplementation(async ({ productIdentifiers: [id] }) => ({
      [id as string]: { status: id === 'a' ? 2 : 1 },
    }));
    const plans = await createNativeStore('appl_x').shop!.plans();
    expect(plans.map((plan) => [plan.id, plan.priceString, plan.trial])).toEqual([
      ['annual', '200 lei', { count: 7, unit: 'day' }],
      ['monthly', '25 lei', null],
      ['lifetime', '400 lei', null],
    ]);
  });

  it('reads an Android trial from the default option’s free phase', async () => {
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    const freePhase = { billingPeriod: { unit: 'WEEK', value: 1 }, billingCycleCount: 1 };
    rc.getOfferings.mockResolvedValue({ current: { monthly: product('m', 25, { defaultOption: { freePhase } }) } });
    const plans = await createNativeStore('goog_x').shop!.plans();
    expect(plans[0]?.trial).toEqual({ count: 1, unit: 'week' });
    expect(rc.checkTrialOrIntroductoryPriceEligibility).not.toHaveBeenCalled();
  });

  it('has nothing to offer without a current offering', async () => {
    rc.getOfferings.mockResolvedValue({ current: null });
    expect(await createNativeStore('appl_x').shop!.plans()).toEqual([]);
  });

  it('tells a cancelled, a pending and a failed purchase apart', async () => {
    rc.getOfferings.mockResolvedValue({ current: { monthly: product('m', 25) } });
    const shop = createNativeStore('appl_x').shop!;
    await shop.plans();
    rc.purchasePackage.mockResolvedValueOnce(info(true));
    expect(await shop.buy('monthly')).toEqual({ kind: 'bought', plus: true });
    rc.purchasePackage.mockRejectedValueOnce({ code: '1' });
    expect(await shop.buy('monthly')).toEqual({ kind: 'cancelled' });
    rc.purchasePackage.mockRejectedValueOnce({ code: '20' });
    expect(await shop.buy('monthly')).toEqual({ kind: 'pending' });
    rc.purchasePackage.mockRejectedValueOnce({ code: '10' });
    await expect(shop.buy('monthly')).rejects.toEqual({ code: '10' });
    await expect(shop.buy('annual')).rejects.toThrow();
  });

  it('restores, and knows where the subscription is managed', async () => {
    rc.getCustomerInfo.mockResolvedValue(info(true, 'https://example.test/manage'));
    const shop = createNativeStore('appl_x').shop!;
    expect(await shop.restore()).toBe(true);
    expect(await shop.manageUrl()).toBe('https://example.test/manage');
  });
});

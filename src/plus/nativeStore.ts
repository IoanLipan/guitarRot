/** The App Store or Google Play, through RevenueCat. Loaded only on a phone with the paywall on. */

import {
  INTRO_ELIGIBILITY_STATUS,
  Purchases,
  PURCHASES_ERROR_CODE,
  type CustomerInfo,
  type PurchasesPackage,
} from '@revenuecat/purchases-capacitor';
import { Capacitor } from '@capacitor/core';
import { PLUS_ENTITLEMENT, type Plan, type PlanId, type PlusStore, type Trial } from './store';

const PLAN_IDS: readonly PlanId[] = ['annual', 'monthly', 'lifetime'];

const UNITS: Readonly<Record<string, Trial['unit']>> = { DAY: 'day', WEEK: 'week', MONTH: 'month', YEAR: 'year' };

function isPlus(info: CustomerInfo): boolean {
  return info.entitlements.active[PLUS_ENTITLEMENT] !== undefined;
}

function trialOf(unit: string, count: number): Trial | null {
  const known = UNITS[unit];
  return known === undefined || count <= 0 ? null : { count, unit: known };
}

/** The free trial the store offers this person for this package, or null. Never guessed. */
async function freeTrial({ product }: PurchasesPackage): Promise<Trial | null> {
  if (Capacitor.getPlatform() !== 'ios') {
    const phase = product.defaultOption?.freePhase;
    if (phase === undefined || phase === null) return null;
    return trialOf(phase.billingPeriod.unit, phase.billingPeriod.value * (phase.billingCycleCount ?? 1));
  }
  const intro = product.introPrice;
  if (intro === null || intro.price !== 0) return null;
  try {
    // The App Store lists the offer to everybody; whether this person still has it is a second question.
    const answer = await Purchases.checkTrialOrIntroductoryPriceEligibility({ productIdentifiers: [product.identifier] });
    if (answer[product.identifier]?.status !== INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE) return null;
  } catch {
    return null;
  }
  return trialOf(intro.periodUnit, intro.periodNumberOfUnits * intro.cycles);
}

export function createNativeStore(apiKey: string): PlusStore {
  const listeners = new Set<(plus: boolean) => void>();
  let configured = false;
  /** Who RevenueCat is logged in as; null while anonymous. */
  let loggedIn: string | null = null;
  let packages: Partial<Record<PlanId, PurchasesPackage>> = {};

  async function configure(uid: string | null): Promise<void> {
    if (configured) return;
    await Purchases.configure({ apiKey, ...(uid === null ? {} : { appUserID: uid }) });
    configured = true;
    loggedIn = uid;
    // With no id given, RevenueCat keeps the one from last time, which may belong to somebody since signed out.
    if (uid === null && !(await Purchases.isAnonymous()).isAnonymous) loggedIn = (await Purchases.getAppUserID()).appUserID;
    await Purchases.addCustomerInfoUpdateListener((info) => {
      for (const listener of listeners) listener(isPlus(info));
    });
  }

  return {
    async identify(uid) {
      // At the first call the configure itself carries the id; a cached other person is logged out below.
      await configure(uid);
      if (uid !== null && uid !== loggedIn) {
        const { customerInfo } = await Purchases.logIn({ appUserID: uid });
        loggedIn = uid;
        return isPlus(customerInfo);
      }
      // Only somebody logged in can be logged out: for an anonymous user RevenueCat rejects.
      if (uid === null && loggedIn !== null) {
        const { customerInfo } = await Purchases.logOut();
        loggedIn = null;
        return isPlus(customerInfo);
      }
      return isPlus((await Purchases.getCustomerInfo()).customerInfo);
    },

    watch(onChange) {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },

    shop: {
      async plans() {
        await configure(loggedIn);
        const offering = (await Purchases.getOfferings()).current;
        packages = {
          ...(offering?.annual ? { annual: offering.annual } : {}),
          ...(offering?.monthly ? { monthly: offering.monthly } : {}),
          ...(offering?.lifetime ? { lifetime: offering.lifetime } : {}),
        };
        const plans: Plan[] = [];
        for (const id of PLAN_IDS) {
          const found = packages[id];
          if (found === undefined) continue;
          const { priceString, price, currencyCode } = found.product;
          const trial = id === 'lifetime' ? null : await freeTrial(found);
          plans.push({ id, priceString, price, currency: currencyCode, trial });
        }
        return plans;
      },

      async buy(id) {
        const aPackage = packages[id];
        if (aPackage === undefined) throw new Error('That plan is not on offer.');
        try {
          const { customerInfo } = await Purchases.purchasePackage({ aPackage });
          return { kind: 'bought', plus: isPlus(customerInfo) };
        } catch (error) {
          const { code, userCancelled } = error as { code?: unknown; userCancelled?: unknown };
          if (userCancelled === true || code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return { kind: 'cancelled' };
          if (code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return { kind: 'pending' };
          throw error;
        }
      },

      async restore() {
        return isPlus((await Purchases.restorePurchases()).customerInfo);
      },

      async manageUrl() {
        return (await Purchases.getCustomerInfo()).customerInfo.managementURL;
      },
    },
  };
}

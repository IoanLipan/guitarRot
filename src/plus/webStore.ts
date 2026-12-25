/**
 * Plus on the web: nothing is sold here. RevenueCat's Firebase extension writes
 * what somebody bought in the app onto their account's ID token, and this reads it.
 */

import { readEntitlements } from '@/cloud/auth';
import { PLUS_ENTITLEMENT, type PlusStore } from './store';

/** A fresh token if one can be had; offline, what the stored token says. */
async function hasPlus(): Promise<boolean> {
  const entitlements = await readEntitlements(true).catch(() => readEntitlements(false));
  return entitlements.includes(PLUS_ENTITLEMENT);
}

export function createWebStore(): PlusStore {
  let current: string | null = null;

  return {
    async identify(uid) {
      current = uid;
      return uid === null ? false : hasPlus();
    },

    watch(onChange) {
      // Somebody may have bought it on their phone while this tab was out of sight.
      let wasHidden = false;
      const onVisibility = () => {
        if (document.visibilityState === 'hidden') {
          wasHidden = true;
          return;
        }
        const uid = current;
        if (!wasHidden || uid === null) return;
        wasHidden = false;
        void hasPlus()
          .then((plus) => {
            if (uid === current) onChange(plus);
          })
          .catch(() => undefined);
      };
      document.addEventListener('visibilitychange', onVisibility);
      return () => document.removeEventListener('visibilitychange', onVisibility);
    },

    shop: null,
  };
}

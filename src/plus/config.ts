/**
 * Whether this build has guitarRot Plus, and where it is bought.
 *
 * Everything is OFF unless the build says VITE_PAYWALL=1. Without it nothing is
 * locked, no store code is downloaded and nothing is asked of anybody. Even
 * then, content is only locked where somebody can get past the lock: on a phone
 * the platform's RevenueCat key must be there (never lock what nobody can buy),
 * and on the web the build must have accounts (Plus comes from the account).
 */

import { Capacitor } from '@capacitor/core';
import { cloudEnabled } from '@/cloud/config';

export type PaywallConfig =
  | { mode: 'off' }
  /** A phone: bought in the store, through RevenueCat. */
  | { mode: 'store'; apiKey: string }
  /** The web: nothing is sold; Plus is read from the signed-in account. */
  | { mode: 'account' }
  /** Development only: a pretend store with three plans, to look at the sheet in a browser. */
  | { mode: 'demo' };

/** The settings as the build hands them over (a subset of `import.meta.env`). */
export type PaywallEnv = Readonly<{
  VITE_PAYWALL?: string;
  VITE_REVENUECAT_IOS_KEY?: string;
  VITE_REVENUECAT_ANDROID_KEY?: string;
}>;

/** What the build is running on, which the settings alone do not say. */
export type PaywallHost = { platform: string; cloudEnabled: boolean; dev: boolean };

export function readPaywallConfig(env: PaywallEnv, host: PaywallHost): PaywallConfig {
  if (host.dev && env.VITE_PAYWALL === 'demo') return { mode: 'demo' };
  if (env.VITE_PAYWALL !== '1') return { mode: 'off' };
  if (host.platform === 'ios' || host.platform === 'android') {
    const apiKey = (host.platform === 'ios' ? env.VITE_REVENUECAT_IOS_KEY : env.VITE_REVENUECAT_ANDROID_KEY)?.trim();
    return apiKey === undefined || apiKey === '' ? { mode: 'off' } : { mode: 'store', apiKey };
  }
  return host.cloudEnabled ? { mode: 'account' } : { mode: 'off' };
}

export const paywall: PaywallConfig = readPaywallConfig(
  {
    VITE_PAYWALL: import.meta.env.VITE_PAYWALL,
    VITE_REVENUECAT_IOS_KEY: import.meta.env.VITE_REVENUECAT_IOS_KEY,
    VITE_REVENUECAT_ANDROID_KEY: import.meta.env.VITE_REVENUECAT_ANDROID_KEY,
  },
  { platform: Capacitor.getPlatform(), cloudEnabled, dev: import.meta.env.DEV },
);

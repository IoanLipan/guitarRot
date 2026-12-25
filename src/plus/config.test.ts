import { describe, expect, it } from 'vitest';
import { paywall, readPaywallConfig } from './config';

const web = { platform: 'web', cloudEnabled: true, dev: false };
const ios = { platform: 'ios', cloudEnabled: true, dev: false };
const android = { platform: 'android', cloudEnabled: false, dev: false };
const KEYS = { VITE_REVENUECAT_IOS_KEY: 'appl_x', VITE_REVENUECAT_ANDROID_KEY: 'goog_x' };

describe('readPaywallConfig', () => {
  it('is off unless VITE_PAYWALL is 1, whatever else is set', () => {
    for (const host of [web, ios, android]) {
      expect(readPaywallConfig({}, host)).toEqual({ mode: 'off' });
      expect(readPaywallConfig(KEYS, host)).toEqual({ mode: 'off' });
      expect(readPaywallConfig({ ...KEYS, VITE_PAYWALL: 'true' }, host)).toEqual({ mode: 'off' });
    }
  });

  it('uses the platform’s own key on a phone, with or without accounts', () => {
    const env = { ...KEYS, VITE_PAYWALL: '1' };
    expect(readPaywallConfig(env, ios)).toEqual({ mode: 'store', apiKey: 'appl_x' });
    expect(readPaywallConfig(env, android)).toEqual({ mode: 'store', apiKey: 'goog_x' });
  });

  it('never locks a phone that has nothing to buy with', () => {
    expect(readPaywallConfig({ VITE_PAYWALL: '1', VITE_REVENUECAT_ANDROID_KEY: 'goog_x' }, ios)).toEqual({ mode: 'off' });
    expect(readPaywallConfig({ VITE_PAYWALL: '1', VITE_REVENUECAT_ANDROID_KEY: '  ' }, android)).toEqual({ mode: 'off' });
  });

  it('is on for the web only with accounts, which is where Plus comes from', () => {
    expect(readPaywallConfig({ VITE_PAYWALL: '1' }, web)).toEqual({ mode: 'account' });
    expect(readPaywallConfig({ VITE_PAYWALL: '1' }, { ...web, cloudEnabled: false })).toEqual({ mode: 'off' });
  });

  it('honours the demo store in development only', () => {
    expect(readPaywallConfig({ VITE_PAYWALL: 'demo' }, { ...web, dev: true })).toEqual({ mode: 'demo' });
    expect(readPaywallConfig({ VITE_PAYWALL: 'demo' }, web)).toEqual({ mode: 'off' });
  });

  it('is off in this test build', () => {
    expect(paywall).toEqual({ mode: 'off' });
  });
});

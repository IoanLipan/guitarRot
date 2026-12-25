import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Capacitor } from '@capacitor/core';
import { AccountContext } from '@/cloud/AccountProvider';
import type { AccountApi } from '@/cloud/types';
import { PaywallSheet, PAYWALL_TEXT, saving, terms } from './PaywallSheet';
import { PlusContext, type PlusApi } from './PlusProvider';
import type { Plan, PurchaseOutcome } from './store';
import { fakePlus } from './testkit';

const PLANS: Plan[] = [
  { id: 'annual', priceString: '30 €', price: 30, currency: 'EUR', trial: null },
  { id: 'monthly', priceString: '5 €', price: 5, currency: 'EUR', trial: null },
  { id: 'lifetime', priceString: '70 €', price: 70, currency: 'EUR', trial: null },
];

const onSignIn = vi.fn();

async function open(overrides: Partial<PlusApi> = {}, account: Partial<AccountApi> = { status: 'signed-out' }) {
  const plus = fakePlus({ paywallSource: 'song', loadPlans: vi.fn(async () => PLANS), ...overrides });
  render(
    <AccountContext.Provider value={account as AccountApi}>
      <PlusContext.Provider value={plus}>
        <main />
        <PaywallSheet onSignIn={onSignIn} />
      </PlusContext.Provider>
    </AccountContext.Provider>,
  );
  await act(async () => undefined);
  return plus;
}

const tap = (testId: string) => act(async () => void fireEvent.click(screen.getByTestId(testId)));

describe('the paywall sheet', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    onSignIn.mockClear();
  });

  it('shows the plans at the store’s prices, yearly chosen, with what it saves', async () => {
    await open();
    expect(screen.getByRole('dialog', { name: 'guitarRot Plus' })).toBeInTheDocument();
    expect(screen.getByTestId('plan-annual')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('plan-annual')).toHaveTextContent('Save 50%');
    expect(screen.getByTestId('plan-annual')).toHaveTextContent('30 €');
    expect(screen.getByTestId('paywall-terms')).toHaveTextContent('30 € per year. Renews automatically until cancelled.');
    expect(screen.getByTestId('paywall-buy')).toHaveTextContent('Get Plus');
    expect(screen.getByRole('link', { name: 'Terms of use' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Privacy policy' })).toBeInTheDocument();
    expect(document.querySelector('main')).toHaveAttribute('inert');
  });

  it('says lifetime is one payment', async () => {
    await open();
    fireEvent.click(screen.getByTestId('plan-lifetime'));
    expect(screen.getByTestId('paywall-terms')).toHaveTextContent('70 €. One payment, no subscription.');
  });

  it('mentions a trial only when the plan has one', async () => {
    await open({ loadPlans: async () => [{ ...PLANS[0]!, trial: { count: 7, unit: 'day' } }] });
    expect(screen.getByTestId('paywall-buy')).toHaveTextContent('Start free trial');
    expect(screen.getByTestId('paywall-terms')).toHaveTextContent('Free for 7 days, then 30 € per year.');
  });

  it('names only this phone’s store', () => {
    const platform = vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('ios');
    expect(terms(PLANS[0]!)).toContain('App Store');
    expect(terms(PLANS[0]!)).not.toMatch(/Google|Android/);
    platform.mockReturnValue('android');
    expect(terms(PLANS[0]!)).toContain('Google Play');
    expect(terms(PLANS[0]!)).not.toMatch(/App Store|iOS|iPhone/);
  });

  it('claims no saving across currencies, or when yearly costs more', () => {
    expect(saving([PLANS[0]!, { ...PLANS[1]!, currency: 'USD' }])).toBe(0);
    expect(saving([{ ...PLANS[0]!, price: 80 }, PLANS[1]!])).toBe(0);
    expect(saving([PLANS[0]!])).toBe(0);
  });

  it('says it is loading', async () => {
    await open({ loadPlans: () => new Promise<Plan[]>(() => undefined) });
    expect(screen.getByRole('status')).toHaveTextContent(PAYWALL_TEXT.loading);
    expect(screen.queryByTestId('paywall-buy')).toBeNull();
  });

  it.each([
    ['fail to load', () => Promise.reject(new Error('offline'))],
    ['are none', async () => []],
  ])('offers to try again when the plans %s', async (_, first) => {
    const loadPlans = vi.fn(async () => PLANS).mockImplementationOnce(first);
    await open({ loadPlans });
    expect(screen.getByRole('alert')).toHaveTextContent(PAYWALL_TEXT.unavailable);
    await tap('paywall-retry');
    expect(screen.getByTestId('plan-annual')).toBeInTheDocument();
  });

  it('buys the chosen plan once, however often the button is tapped', async () => {
    let finish: (outcome: PurchaseOutcome) => void = () => undefined;
    const buy = vi.fn(() => new Promise<PurchaseOutcome>((resolve) => (finish = resolve)));
    await open({ buy });
    fireEvent.click(screen.getByTestId('plan-monthly'));
    fireEvent.click(screen.getByTestId('paywall-buy'));
    fireEvent.click(screen.getByTestId('paywall-buy'));
    expect(buy.mock.calls).toEqual([['monthly']]);
    expect(screen.getByTestId('paywall-buy')).toBeDisabled();
    expect(screen.getByTestId('paywall-restore')).toBeDisabled();
    await act(async () => finish({ kind: 'bought', plus: true }));
    expect(screen.queryByTestId('paywall-message')).toBeNull();
  });

  it.each([
    ['says nothing when cancelled', async () => ({ kind: 'cancelled' as const }), null],
    ['explains a pending payment', async () => ({ kind: 'pending' as const }), PAYWALL_TEXT.pending],
    ['says when it failed', () => Promise.reject(new Error('no')), PAYWALL_TEXT.failed],
    ['says when Plus did not arrive', async () => ({ kind: 'bought' as const, plus: false }), PAYWALL_TEXT.inactive],
  ])('%s', async (_, buy, message) => {
    await open({ buy });
    await tap('paywall-buy');
    if (message === null) expect(screen.queryByTestId('paywall-message')).toBeNull();
    else expect(screen.getByTestId('paywall-message')).toHaveTextContent(message);
    expect(screen.getByTestId('paywall-buy')).toBeEnabled();
  });

  it('says when there was nothing to restore, or the restore failed', async () => {
    const restore = vi.fn(async () => false);
    await open({ restore });
    await tap('paywall-restore');
    expect(screen.getByTestId('paywall-message')).toHaveTextContent(PAYWALL_TEXT.nothing);
    restore.mockRejectedValueOnce(new Error('offline'));
    await tap('paywall-restore');
    expect(screen.getByTestId('paywall-message')).toHaveTextContent(PAYWALL_TEXT.restoreFailed);
  });

  it('closes on the close button and on Escape', async () => {
    const plus = await open();
    await tap('paywall-close');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(plus.closePaywall).toHaveBeenCalledTimes(2);
  });

  it('sells nothing on the web, and offers to sign in', async () => {
    const plus = await open({ canBuy: false });
    expect(screen.getByTestId('paywall-web')).toHaveTextContent(PAYWALL_TEXT.web);
    expect(plus.loadPlans).not.toHaveBeenCalled();
    expect(screen.queryByTestId('paywall-buy')).toBeNull();
    expect(screen.queryByTestId('paywall-restore')).toBeNull();
    await tap('paywall-sign-in');
    expect(onSignIn).toHaveBeenCalled();
  });

  it('says who is signed in on the web', async () => {
    await open({ canBuy: false }, {
      status: 'signed-in',
      user: { uid: 'u1', email: 'ada@example.com', displayName: 'ada_l', providers: [], emailVerified: false },
    });
    expect(screen.getByTestId('paywall-web')).toHaveTextContent('You are signed in as ada_l.');
    expect(screen.queryByTestId('paywall-sign-in')).toBeNull();
  });
});

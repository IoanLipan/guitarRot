import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Capacitor } from '@capacitor/core';
import { PRIVACY_URL, TERMS_URL } from '@/app/links';
import { accountName } from '@/cloud/accountName';
import { useAccount } from '@/cloud/AccountProvider';
import { BottomSheet } from '@/game/BottomSheet';
import { CheckIcon, CloseIcon } from '@/ui/icons';
import { usePlus } from './PlusProvider';
import type { Plan, PlanId, Trial } from './store';

export const PAYWALL_TITLE = 'guitarRot Plus';

const BENEFITS = [
  'Every lesson after the first two units',
  'All the medium and hard songs',
  'The hard quiz run',
  'Every guitar and ukulele tone',
];

const PLAN_NAME: Record<PlanId, string> = { annual: 'Yearly', monthly: 'Monthly', lifetime: 'Lifetime' };
const PLAN_PER: Record<PlanId, string> = { annual: 'per year', monthly: 'per month', lifetime: 'once' };

export const PAYWALL_TEXT = {
  loading: 'Loading plans…',
  unavailable: 'The plans can’t be loaded right now. Check your connection and try again.',
  pending: 'Your payment is pending. Plus unlocks as soon as the payment clears.',
  failed: 'That didn’t go through. Please try again. If you have already bought Plus, use Restore purchases.',
  inactive: 'Your purchase went through, but Plus isn’t active yet. Try Restore purchases in a moment.',
  nothing: 'There is no purchase to restore.',
  restoreFailed: 'Purchases couldn’t be restored. Check your connection and try again.',
  web: 'Plus is bought in the iPhone or Android app. It works here too once you sign in with the same account.',
};

/** What sits behind the sheet, and so must not be reachable while it is up. */
const BEHIND = 'main, nav, aside, [data-testid="settings-sheet"]';

const ARROW_STEP: Readonly<Record<string, 1 | -1>> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

/** Where a subscription is cancelled. Only this phone's store is ever named. */
function settingsName(): string {
  const platform = Capacitor.getPlatform();
  if (platform === 'ios') return 'your App Store settings';
  if (platform === 'android') return 'your Google Play settings';
  return 'your App Store or Google Play settings';
}

function length({ count, unit }: Trial): string {
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

/** The price, how often, that it renews and where to cancel: what both stores require next to the button. */
export function terms(plan: Plan): string {
  if (plan.id === 'lifetime') return `${plan.priceString}. One payment, no subscription.`;
  const price = `${plan.priceString} ${PLAN_PER[plan.id]}`;
  const start = plan.trial === null ? price : `Free for ${length(plan.trial)}, then ${price}`;
  return `${start}. Renews automatically until cancelled. Cancel any time in ${settingsName()}.`;
}

/** How much a year costs less than twelve months, in whole per cent, or 0 when it can't be said. */
export function saving(plans: readonly Plan[]): number {
  const year = plans.find((plan) => plan.id === 'annual');
  const month = plans.find((plan) => plan.id === 'monthly');
  if (year === undefined || month === undefined || year.currency !== month.currency || month.price <= 0) return 0;
  return Math.max(0, Math.round((1 - year.price / (month.price * 12)) * 100));
}

type Offer = { state: 'loading' } | { state: 'unavailable' } | { state: 'ready'; plans: Plan[] };

/**
 * The paywall: what Plus gives, the plans at the store's prices, one button.
 * On the web nothing is sold, so it says where Plus is bought and offers to sign
 * in. Its own chunk, fetched only by a build with the paywall on.
 */
export function PaywallSheet({ onSignIn }: { onSignIn: () => void }) {
  const { paywallSource, closePaywall, canBuy, loadPlans, buy, restore } = usePlus();
  const account = useAccount();
  const open = paywallSource !== null;
  const [offer, setOffer] = useState<Offer>({ state: 'loading' });
  const [chosen, setChosen] = useState<PlanId>('annual');
  const [busy, setBusy] = useState<'buy' | 'restore' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  /** Guards a second tap before the screen has redrawn: nobody is charged twice. */
  const working = useRef(false);

  const load = useCallback(() => {
    setOffer({ state: 'loading' });
    loadPlans()
      .then((plans) => {
        if (plans.length === 0) {
          setOffer({ state: 'unavailable' });
          return;
        }
        setOffer({ state: 'ready', plans });
        setChosen((now) => (plans.some((plan) => plan.id === now) ? now : (plans[0]?.id ?? now)));
      })
      .catch(() => setOffer({ state: 'unavailable' }));
  }, [loadPlans]);

  useEffect(() => {
    if (!open) return;
    setMessage(null);
    setChosen('annual');
    if (canBuy) load();
  }, [open, canBuy, load]);

  // The screen behind can be neither tabbed to nor read out, and the cursor goes back to what opened the sheet.
  // A layout effect, so what had focus is noted before the sheet's panel takes it.
  useLayoutEffect(() => {
    if (!open) return;
    const root = contentRef.current?.closest('.sheet-root') ?? null;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const inerted = [...(root?.parentElement?.children ?? [])].filter(
      (element) => element !== root && element.matches(BEHIND) && !element.hasAttribute('inert'),
    );
    for (const element of inerted) element.setAttribute('inert', '');
    return () => {
      for (const element of inerted) element.removeAttribute('inert');
      if (opener !== null && opener.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
    };
  }, [open]);

  async function run(kind: 'buy' | 'restore', action: () => Promise<string | null>, failure: string) {
    if (working.current) return;
    working.current = true;
    setBusy(kind);
    setMessage(null);
    try {
      // Success needs no message: the status turns to plus and the sheet closes.
      setMessage(await action());
    } catch {
      setMessage(failure);
    } finally {
      working.current = false;
      setBusy(null);
    }
  }

  const purchase = (id: PlanId) =>
    run(
      'buy',
      async () => {
        const outcome = await buy(id);
        if (outcome.kind === 'pending') return PAYWALL_TEXT.pending;
        return outcome.kind === 'bought' && !outcome.plus ? PAYWALL_TEXT.inactive : null;
      },
      PAYWALL_TEXT.failed,
    );

  const restorePurchases = () =>
    run('restore', async () => ((await restore()) ? null : PAYWALL_TEXT.nothing), PAYWALL_TEXT.restoreFailed);

  const plans = offer.state === 'ready' ? offer.plans : [];
  const plan = plans.find((candidate) => candidate.id === chosen);
  const percent = saving(plans);

  /** Arrow keys move through the plans, choosing as they go. */
  function arrowKeys(event: KeyboardEvent<HTMLDivElement>) {
    const step = ARROW_STEP[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const from = plans.findIndex((candidate) => candidate.id === chosen);
    const to = (from + step + plans.length) % plans.length;
    const next = plans[to];
    if (next === undefined) return;
    setChosen(next.id);
    event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[to]?.focus();
  }

  return (
    <BottomSheet open={open} onClose={closePaywall} label={PAYWALL_TITLE} testId="paywall-sheet">
      <div ref={contentRef} className="mx-auto max-w-lg px-6 pt-2.5">
        <div aria-hidden="true" className="mx-auto mb-3 h-1 w-9 rounded-full bg-ink-faint/50" />
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-headline font-black">{PAYWALL_TITLE}</h2>
          <button
            type="button"
            onClick={closePaywall}
            aria-label="Close"
            data-testid="paywall-close"
            className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-2 text-ink"
          >
            <CloseIcon size={20} />
          </button>
        </div>

        <ul className="mt-3 flex flex-col gap-2">
          {BENEFITS.map((benefit) => (
            <li key={benefit} className="flex items-center gap-2.5 text-body text-ink">
              <CheckIcon size={18} strokeWidth={3} className="shrink-0 text-accent" />
              {benefit}
            </li>
          ))}
        </ul>

        {!canBuy && (
          <div className="mt-5 flex flex-col gap-4" data-testid="paywall-web">
            <p className="text-body text-ink">{PAYWALL_TEXT.web}</p>
            {account.status === 'signed-in' && (
              <p className="text-meta text-ink-dim">You are signed in as {accountName(account.user)}.</p>
            )}
            {account.status === 'signed-out' && (
              <button
                type="button"
                onClick={onSignIn}
                data-testid="paywall-sign-in"
                className="press flex min-h-12 items-center justify-center rounded-full bg-accent px-6 text-body font-extrabold text-ground"
              >
                Sign in or create account
              </button>
            )}
          </div>
        )}

        {canBuy && offer.state === 'loading' && (
          <p role="status" className="mt-5 text-meta text-ink-dim">
            {PAYWALL_TEXT.loading}
          </p>
        )}

        {canBuy && offer.state === 'unavailable' && (
          <div className="mt-5 flex flex-col gap-3">
            <p role="alert" className="text-meta text-ink">
              {PAYWALL_TEXT.unavailable}
            </p>
            <button
              type="button"
              onClick={load}
              data-testid="paywall-retry"
              className="press flex min-h-12 items-center justify-center rounded-full bg-surface-2 px-6 text-body font-bold text-ink"
            >
              Try again
            </button>
          </div>
        )}

        {plan !== undefined && (
          <>
            <div role="radiogroup" aria-label="Plans" onKeyDown={arrowKeys} className="mt-5 flex flex-col gap-2.5">
              {plans.map((candidate) => {
                const isChosen = candidate.id === chosen;
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    role="radio"
                    aria-checked={isChosen}
                    tabIndex={isChosen ? 0 : -1}
                    disabled={busy !== null}
                    onClick={() => setChosen(candidate.id)}
                    data-testid={`plan-${candidate.id}`}
                    className={`press press-soft flex min-h-14 items-center gap-3 rounded-2xl px-4 py-3 text-left ${
                      isChosen ? 'bg-surface-3 ring-2 ring-accent' : 'bg-surface-2 ring-2 ring-transparent'
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-body font-extrabold">{PLAN_NAME[candidate.id]}</span>
                      {candidate.id === 'annual' && percent > 0 && (
                        <span className="block text-meta font-bold text-good">Save {percent}%</span>
                      )}
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-body font-extrabold">{candidate.priceString}</span>
                      <span className="block text-meta text-ink-dim">{PLAN_PER[candidate.id]}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => void purchase(plan.id)}
              disabled={busy !== null}
              data-testid="paywall-buy"
              className="press mt-4 flex min-h-12 w-full items-center justify-center rounded-full bg-accent px-6 text-body font-extrabold text-ground disabled:opacity-60"
            >
              {busy === 'buy' ? 'Processing…' : plan.trial === null ? 'Get Plus' : 'Start free trial'}
            </button>
            <p className="mt-2 text-center text-label leading-snug text-ink-dim" data-testid="paywall-terms">
              {terms(plan)}
            </p>
          </>
        )}

        {message !== null && (
          <p role="status" className="mt-3 text-center text-meta text-ink" data-testid="paywall-message">
            {message}
          </p>
        )}

        {canBuy && (
          <button
            type="button"
            onClick={() => void restorePurchases()}
            disabled={busy !== null}
            data-testid="paywall-restore"
            className="press mt-2 flex min-h-11 w-full items-center justify-center text-meta font-bold text-ink underline underline-offset-4 disabled:opacity-60"
          >
            {busy === 'restore' ? 'Restoring…' : 'Restore purchases'}
          </button>
        )}

        <div className="mt-1 flex justify-center gap-6">
          {[
            ['Terms of use', TERMS_URL],
            ['Privacy policy', PRIVACY_URL],
          ].map(([label, href]) => (
            <a
              key={href}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="press flex min-h-11 items-center text-meta font-bold text-ink-dim underline underline-offset-4"
            >
              {label}
            </a>
          ))}
        </div>
      </div>
    </BottomSheet>
  );
}

export default PaywallSheet;

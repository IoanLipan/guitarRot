import { useEffect, useState } from 'react';
import { ChevronRightIcon, ExternalLinkIcon } from '@/ui/icons';
import { usePlus } from './PlusProvider';

/** The guitarRot Plus part of Settings. Nothing at all in a build without a paywall. */
export function SettingsPlus() {
  const { status, canBuy, openPaywall, manageUrl } = usePlus();
  const [url, setUrl] = useState<string | null>(null);
  const manages = status === 'plus' && canBuy;

  useEffect(() => {
    if (!manages) return;
    let gone = false;
    manageUrl()
      .then((found) => {
        if (!gone) setUrl(found);
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [manages, manageUrl]);

  if (status === 'off') return null;

  return (
    <section className="px-6 pt-2 pb-6" data-testid="settings-plus">
      <h3 className="label">guitarRot Plus</h3>
      {status === 'free' && (
        <button
          type="button"
          onClick={() => openPaywall('settings')}
          data-testid="settings-plus-row"
          className="press press-soft mt-3 flex min-h-14 w-full items-center gap-3 rounded-2xl bg-surface-2 px-4 py-3 text-left"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-body font-extrabold">Get Plus</span>
            <span className="block text-meta leading-snug text-ink-dim">All the lessons, songs and tones</span>
          </span>
          <ChevronRightIcon size={20} className="shrink-0 text-ink-dim" />
        </button>
      )}
      {status === 'loading' && <p className="mt-2 text-meta text-ink-dim">Checking…</p>}
      {status === 'plus' && <p className="mt-2 text-body font-extrabold">Active</p>}
      {manages && url !== null && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="manage-subscription"
          className="press press-soft mt-3 flex min-h-12 items-center justify-between rounded-2xl bg-surface-2 px-4 py-3 text-body font-bold text-ink"
        >
          Manage subscription
          <ExternalLinkIcon size={20} className="text-ink-dim" />
        </a>
      )}
    </section>
  );
}

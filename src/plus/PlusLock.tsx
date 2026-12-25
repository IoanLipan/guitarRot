import { LockIcon } from '@/ui/icons';

/** The mark on something that needs Plus. The word is for a screen reader. */
export function PlusLock({ className = 'text-ink-dim' }: { className?: string }) {
  return (
    <span className={`flex shrink-0 items-center ${className}`} data-testid="plus-lock">
      <LockIcon size={18} />
      <span className="sr-only">Plus</span>
    </span>
  );
}

import type { ReactNode } from 'react';
import { Badge, type BadgeVariant } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

// THE STATUS OF A TEXT, in every member-area list and in the back office:
// one shape (the `label` data pill, monospace capitals) and one colour per
// meaning, whatever the circuit (QA VIS-011). "Mes textes" showed the same
// manuscript as a sentence-case pill ("À décider") where "Revue KOHOP" showed
// "À DÉCIDER"; a published library document was indigo, a published KOHOP
// text green. The colour only repeats what the text says (RGAA 3.1).
//
// The meanings: published or ready = `good`; waiting for someone else =
// `pending`; being worked on by the editorial team = `accent`; stopped =
// `bad`; not sent (draft, withdrawn) = `default`.
export const STATUS_VARIANT = {
  library: {
    draft: 'default',
    pending: 'pending',
    published: 'good',
  },
  tribune: {
    pending: 'pending',
    published: 'good',
    rejected: 'bad',
    removed: 'bad',
  },
  kohop: {
    draft: 'default',
    submitted: 'pending',
    returned: 'pending',
    in_review: 'accent',
    revision: 'accent',
    decision: 'pending',
    production: 'accent',
    proof: 'accent',
    ready: 'good',
    scheduled: 'good',
    published: 'good',
    refused: 'bad',
    withdrawn: 'default',
    retracted: 'bad',
  },
} as const satisfies Record<string, Record<string, BadgeVariant>>;

export type StatusCircuit = keyof typeof STATUS_VARIANT;

export function statusVariant(
  circuit: StatusCircuit,
  status: string,
): BadgeVariant {
  const table: Record<string, BadgeVariant> = STATUS_VARIANT[circuit];
  return table[status] ?? 'default';
}

export function StatusBadge({
  circuit,
  status,
  className,
  children,
}: {
  circuit: StatusCircuit;
  status: string;
  className?: string;
  /** The status in words: the badge always says it. */
  children: ReactNode;
}) {
  return (
    <Badge
      variant={statusVariant(circuit, status)}
      size="label"
      className={cn('shrink-0 whitespace-nowrap', className)}
    >
      {children}
    </Badge>
  );
}

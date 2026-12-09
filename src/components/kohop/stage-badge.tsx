'use client';

import { useTranslations } from 'next-intl';
import { vocabulary } from '@/i18n/vocabulary';
import { StatusBadge } from '@/components/ui/status-badge';

// The stage of a contribution, as a labelled pill: the colour never says it
// alone (RGAA 3.1), the text always does. Shape and colour come from the
// shared status mapping (QA VIS-011).
export function StageBadge({ stage }: { stage: string }) {
  const t = useTranslations('kohop');
  return (
    <StatusBadge circuit="kohop" status={stage}>
      {vocabulary(t, 'stage_', stage)}
    </StatusBadge>
  );
}

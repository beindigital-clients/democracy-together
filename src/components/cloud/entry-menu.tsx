'use client';

import type { ReactNode } from 'react';
import { MoreVertical } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export type MenuEntry = {
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  destructive?: boolean;
};

// The "…" menu at the end of a row. Its button names the row it belongs to,
// so a screen reader hears "Actions pour rapport.pdf" and not twenty
// identical buttons.
export function EntryMenu({
  name,
  entries,
}: {
  name: string;
  entries: MenuEntry[];
}) {
  if (entries.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="subtle"
          size="icon-lg"
          aria-label={`Actions pour ${name}`}
        >
          <MoreVertical aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {entries.map((entry) => (
          <DropdownMenuItem
            key={entry.label}
            onSelect={entry.onSelect}
            className={entry.destructive ? 'text-bar-5' : undefined}
          >
            {entry.icon}
            {entry.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

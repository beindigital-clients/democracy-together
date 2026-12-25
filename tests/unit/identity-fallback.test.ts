import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { withNameFallback } from '@/lib/member-identity';
import fr from '@/messages/fr.json';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import pt from '@/messages/pt.json';
import ar from '@/messages/ar.json';

// VIS-103 (QA 09/12): a missing identity was shown as the e-mail address's
// local part in a workspace ("Animé par delivered+qa-vis-membre") and as
// "Par —" on a published KOHOP contribution. The backend now sends "" (or
// leaves the author out, see convex/workspaces.test.ts and
// convex/kohopPublic.test.ts); the interface prints a neutral label.

const src = (...p: string[]) =>
  readFileSync(join(process.cwd(), 'src', ...p), 'utf8');

describe('Identité manquante — libellé neutre (VIS-103)', () => {
  it('une notification sans nom reçoit le libellé neutre', () => {
    expect(
      withNameFallback({ title: 'Atelier', name: '' }, 'Membre du réseau'),
    ).toEqual({ title: 'Atelier', name: 'Membre du réseau' });
    expect(
      withNameFallback({ title: 'Atelier', name: 'Awa' }, 'Membre du réseau'),
    ).toEqual({ title: 'Atelier', name: 'Awa' });
    expect(withNameFallback({ title: 'Atelier' }, 'x')).toEqual({
      title: 'Atelier',
    });
  });

  it('le libellé neutre existe dans les 5 langues', () => {
    for (const m of [fr, en, es, pt, ar]) {
      expect(m.workspaces.memberFallback).toBeTruthy();
      expect(m.notifications.memberFallback).toBeTruthy();
      expect(m.kohopPublic.authorFallback).toBeTruthy();
    }
  });

  it('les signatures KOHOP replient sur le libellé neutre', () => {
    for (const file of [
      src('components', 'kohop', 'public-card.tsx'),
      src('app', '[locale]', '(site)', 'kohop', '[slug]', 'page.tsx'),
    ])
      expect(file).toMatch(/\.join\(', '\)\s*\|\|\s*t\('authorFallback'\)/);
  });

  it('l’espace de travail replie sur le libellé neutre partout où un nom s’affiche', () => {
    const detail = src('components', 'workspaces', 'workspace-detail.tsx');
    for (const field of ['data.ownerName', 'm.userName', 'n.authorName'])
      expect(detail).toContain(`who(${field})`);
    expect(
      src('components', 'workspaces', 'workspace-invitations.tsx'),
    ).toContain("i.invitedByName || t('memberFallback')");
    const files = src('components', 'workspaces', 'workspace-files.tsx');
    expect(files).toContain("latest.authorName || t('memberFallback')");
    expect(files).toContain("ver.authorName || t('memberFallback')");
  });
});

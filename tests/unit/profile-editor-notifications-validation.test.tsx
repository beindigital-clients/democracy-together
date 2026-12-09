// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  cleanup,
  act,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import fr from '@/messages/fr.json';

afterEach(cleanup);

// "Mon profil", INT-012 (pre-launch QA, 09/12):
// - a plain member was offered two staff-only notification switches
//   ("Nouvelle candidature d'adhésion (équipe)", "Dépôt signalé par la
//   modération assistée (équipe)"): they only show for staff now;
// - an empty name and an invalid handle were reported one per submission
//   (the server stops at the first): every faulty field is now reported at
//   once, before sending.

const convex = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  save: vi.fn((_args?: unknown) => Promise.resolve({ handle: 'moi' })),
}));

vi.mock('convex/react', async () => {
  const { getFunctionName } = await import('convex/server');
  return {
    useQuery: (ref: unknown, args: unknown) =>
      args === 'skip'
        ? undefined
        : convex.queries.get(getFunctionName(ref as never)),
    useMutation: () => convex.save,
    useAction: () => convex.save,
    useConvex: () => ({ query: () => Promise.resolve(null) }),
  };
});

vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/espace-membre/profil',
}));

const { ProfileEditor } = await import('@/components/social/profile-editor');

const ME = {
  exists: true,
  isMember: true,
  handle: 'awa-diop',
  displayName: 'Awa Diop',
  photoUrl: null,
  bio: '',
  jobTitle: '',
  country: '',
  themes: [],
  languages: [],
  links: [],
  visibility: 'members',
  messagePolicy: 'members',
  mutedNotificationTypes: [],
  messageEmail: false,
  notReviewer: false,
  followerCount: 0,
  followingCount: 0,
  organization: null,
  preferredLocale: null,
  emailAvailable: true,
};

const STAFF_SWITCHES = [
  fr.profile.notifTypes.membership_application,
  fr.profile.notifTypes.publication_ai_flagged,
];

beforeEach(() => {
  convex.save.mockClear();
  convex.queries.clear();
  convex.queries.set('social/profiles:getMine', ME);
  convex.queries.set('social/messages:myBlocks', []);
  convex.queries.set('users:current', { _id: 'u1', role: 'membre' });
});

function afficher() {
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <ProfileEditor themeLabels={{}} />
    </NextIntlClientProvider>,
  );
}

describe('Mon profil — notifications selon le rôle (INT-012)', () => {
  it('un simple membre ne voit pas les notifications réservées à l’équipe', () => {
    afficher();
    expect(screen.getByText(fr.profile.notifTypes.social_message)).toBeTruthy();
    for (const label of STAFF_SWITCHES) {
      expect(screen.queryByText(label)).toBeNull();
    }
  });

  it('un modérateur les voit', () => {
    convex.queries.set('users:current', { _id: 'u1', role: 'moderateur' });
    afficher();
    for (const label of STAFF_SWITCHES) {
      expect(screen.getByText(label)).toBeTruthy();
    }
  });
});

describe('Mon profil — toutes les erreurs en une fois (INT-012)', () => {
  it('nom vide ET identifiant invalide : les deux champs signalés, rien n’est envoyé', async () => {
    afficher();
    const name = screen.getByLabelText(fr.profile.displayName);
    const handle = screen.getByLabelText(fr.profile.handle);
    fireEvent.change(name, { target: { value: '' } });
    fireEvent.change(handle, { target: { value: 'a' } });
    await act(async () => {
      fireEvent.submit(name.closest('form')!);
    });
    expect(convex.save).not.toHaveBeenCalled();
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(handle.getAttribute('aria-invalid')).toBe('true');
    expect(document.body.textContent).toContain(fr.profile.errors.INVALID_NAME);
    expect(document.body.textContent).toContain(
      fr.profile.errors.INVALID_HANDLE,
    );
  });
});

import { describe, it, expect } from 'vitest';
import {
  isProtectedPath,
  signInPathFor,
  safeNextPath,
  PROTECTED_SEGMENTS,
} from '@/lib/protected-routes';

// Server-side gating of private areas (audit § 5.1).
//
// Until now, /admin/*, /espace-membre, /espaces and /notifications returned
// an HTML 200 with "Chargement…" for 1.2 seconds, then redirected in
// JavaScript. Consequences: no 401/403, a blank page without JS, and a
// visible flicker. The DATA stayed protected (Convex's server-side RBAC
// holds), but the public/private boundary did not exist at the HTTP level.
//
// These functions decide the gating. They are pure, hence testable without
// starting Next — and that is where the traps live: a partial prefix must
// NEVER match.

describe('isProtectedPath — zones privées', () => {
  it('protège les quatre segments, avec préfixe de langue', () => {
    for (const seg of PROTECTED_SEGMENTS) {
      expect(isProtectedPath(`/fr/${seg}`), `/fr/${seg}`).toBe(true);
      expect(isProtectedPath(`/en/${seg}`), `/en/${seg}`).toBe(true);
    }
  });

  it('protège les sous-routes', () => {
    expect(isProtectedPath('/fr/admin/utilisateurs')).toBe(true);
    expect(isProtectedPath('/en/admin/journal')).toBe(true);
    expect(isProtectedPath('/fr/espaces/abc123')).toBe(true);
    expect(isProtectedPath('/fr/espace-membre/deposer')).toBe(true);
  });

  it('protège aussi le chemin SANS préfixe de langue', () => {
    // The middleware runs BEFORE next-intl's language redirect:
    // a request on /admin must already be guarded.
    expect(isProtectedPath('/admin')).toBe(true);
    expect(isProtectedPath('/admin/utilisateurs')).toBe(true);
    expect(isProtectedPath('/notifications')).toBe(true);
  });

  it('tolère une barre oblique finale', () => {
    expect(isProtectedPath('/fr/admin/')).toBe(true);
    expect(isProtectedPath('/fr/espaces/')).toBe(true);
  });

  it("ne protège PAS l'espace cloud : ses invités n'ont pas de compte du site", () => {
    // The page does its own sign-in (code by e-mail). Gating it here would send
    // every guest to /connexion.
    expect(isProtectedPath('/fr/cloud')).toBe(false);
    expect(isProtectedPath('/en/cloud')).toBe(false);
    expect(isProtectedPath('/fr/cloud/dossier')).toBe(false);
    expect((PROTECTED_SEGMENTS as readonly string[]).includes('cloud')).toBe(
      false,
    );
  });

  it('ne protège PAS un segment qui commence pareil', () => {
    // The trap: matching by simple string prefix would lock
    // unrelated public pages.
    expect(isProtectedPath('/fr/administration')).toBe(false);
    expect(isProtectedPath('/fr/espaces-verts')).toBe(false);
    expect(isProtectedPath('/fr/notifications-publiques')).toBe(false);
    expect(isProtectedPath('/fr/espace-membres-anciens')).toBe(false);
  });

  it('laisse passer les pages publiques', () => {
    for (const p of [
      '/',
      '/fr',
      '/fr/',
      '/fr/bibliotheque',
      '/fr/bibliotheque/un-rapport',
      '/fr/adhesion',
      '/fr/connexion',
      '/en/le-reseau',
      '/fr/tribune/abc',
    ]) {
      expect(isProtectedPath(p), p).toBe(false);
    }
  });

  it('laisse passer les routes techniques', () => {
    expect(isProtectedPath('/api/auth')).toBe(false);
    expect(isProtectedPath('/sitemap.xml')).toBe(false);
    expect(isProtectedPath('/robots.txt')).toBe(false);
  });
});

describe('signInPathFor — la redirection garde la langue', () => {
  it('conserve la langue du chemin demandé', () => {
    expect(signInPathFor('/fr/admin')).toMatch(/^\/fr\/connexion\?/);
    expect(signInPathFor('/en/espace-membre')).toMatch(/^\/en\/connexion\?/);
    expect(signInPathFor('/en/espaces/abc123')).toMatch(/^\/en\/connexion\?/);
  });

  it('retombe sur la langue par défaut sans préfixe', () => {
    expect(signInPathFor('/admin')).toMatch(/^\/fr\/connexion\?/);
    expect(signInPathFor('/notifications')).toMatch(/^\/fr\/connexion\?/);
  });

  it('ignore un préfixe qui n’est pas une langue connue', () => {
    // `/de/...` is not one of the project's languages: we do not build a URL
    // in a language that does not exist.
    expect(signInPathFor('/de/admin')).toMatch(/^\/fr\/connexion\?/);
  });
});

// LOST DEEP LINK (QA FON-007). A signed-out visitor who opened
// /fr/espace-membre/messages (or an e-mail link to /fr/admin/kohop/<id>) was
// sent to /fr/connexion with no return path, then always to /espace-membre.
// The sign-in path now carries the requested page in `suite`, WITHOUT its
// locale prefix: the localized router adds the current one back.
describe('signInPathFor — la page demandée suit la connexion', () => {
  it('ajoute le chemin demandé, sans la langue, dans `suite`', () => {
    expect(signInPathFor('/fr/espace-membre/messages')).toBe(
      '/fr/connexion?suite=%2Fespace-membre%2Fmessages',
    );
    expect(signInPathFor('/en/admin/kohop/abc123')).toBe(
      '/en/connexion?suite=%2Fadmin%2Fkohop%2Fabc123',
    );
  });

  it('garde la requête de la page demandée', () => {
    expect(signInPathFor('/fr/admin/utilisateurs', '?q=diallo&page=2')).toBe(
      '/fr/connexion?suite=%2Fadmin%2Futilisateurs%3Fq%3Ddiallo%26page%3D2',
    );
  });

  it('chemin sans préfixe : langue par défaut, chemin conservé', () => {
    expect(signInPathFor('/notifications')).toBe(
      '/fr/connexion?suite=%2Fnotifications',
    );
  });
});

describe('safeNextPath — pas de redirection ouverte', () => {
  it('accepte un chemin relatif du site et retire la langue', () => {
    expect(safeNextPath('/espace-membre/messages')).toBe(
      '/espace-membre/messages',
    );
    expect(safeNextPath('/fr/admin/kohop/abc?x=1#y')).toBe(
      '/admin/kohop/abc?x=1#y',
    );
  });

  it('refuse les URL absolues et sans protocole', () => {
    for (const raw of [
      'https://evil.example/',
      'http:evil.example',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      '//evil.example',
      '///evil.example',
      '/\\evil.example',
      '\\\\evil.example',
      '/.//evil.example',
      '/fr//evil.example',
      '/\t/evil.example',
      '/\n/evil.example',
      ' /espace-membre',
      'espace-membre',
      '',
      null,
      undefined,
    ]) {
      expect(safeNextPath(raw), JSON.stringify(raw)).toBeNull();
    }
  });

  it('refuse les pages de connexion (pas de boucle)', () => {
    expect(safeNextPath('/connexion')).toBeNull();
    expect(safeNextPath('/fr/connexion-otp')).toBeNull();
    expect(safeNextPath('/connexion/deux-facteurs')).toBeNull();
    expect(safeNextPath('/mot-de-passe-oublie')).toBeNull();
  });

  it('refuse un chemin démesuré', () => {
    expect(safeNextPath(`/${'a'.repeat(3000)}`)).toBeNull();
  });
});

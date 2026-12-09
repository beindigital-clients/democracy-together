// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';

// BACK TO THE REQUESTED PAGE AFTER SIGN-IN (QA FON-007).
//
// The server-side gate sends a signed-out visitor to
// `/<locale>/connexion?suite=<requested path>`. Once signed in, the sign-in
// screens used to go to /espace-membre whatever was asked. The redirect now
// follows `suite` — only when it is a same-origin relative path: anything
// else (absolute or protocol-relative URL) falls back to the member area.

afterEach(cleanup);

const nav = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock('convex/react', () => ({
  useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
}));

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
}));

const { useRedirectAfterAuth, useKeepNextParam } =
  await import('@/components/auth/redirect-after-auth');

beforeEach(() => nav.replace.mockReset());

function signInFrom(url: string) {
  window.history.replaceState(null, '', url);
  const { result } = renderHook(() => useRedirectAfterAuth());
  act(() => result.current());
}

describe('Redirection après connexion', () => {
  it('ramène à la page privée demandée', () => {
    signInFrom('/fr/connexion?suite=%2Fespace-membre%2Fmessages');
    expect(nav.replace).toHaveBeenCalledWith('/espace-membre/messages');
  });

  it('garde la requête de la page demandée', () => {
    signInFrom('/fr/connexion?suite=%2Fadmin%2Fkohop%2Fabc%3Fonglet%3D2');
    expect(nav.replace).toHaveBeenCalledWith('/admin/kohop/abc?onglet=2');
  });

  it('sans page demandée : espace membre', () => {
    signInFrom('/fr/connexion');
    expect(nav.replace).toHaveBeenCalledWith('/espace-membre');
  });

  it('refuse une adresse externe et retombe sur l’espace membre', () => {
    for (const evil of [
      'https%3A%2F%2Fevil.example',
      '%2F%2Fevil.example',
      '%2F%5Cevil.example',
    ]) {
      nav.replace.mockReset();
      signInFrom(`/fr/connexion?suite=${evil}`);
      expect(nav.replace, evil).toHaveBeenCalledWith('/espace-membre');
      cleanup();
    }
  });
});

describe('Passage entre les écrans de connexion', () => {
  it('le lien vers la connexion par code garde la page demandée', () => {
    window.history.replaceState(
      null,
      '',
      '/fr/connexion?suite=%2Fespace-membre%2Fmessages',
    );
    const { result } = renderHook(() => useKeepNextParam('/connexion-otp'));
    expect(result.current).toBe(
      '/connexion-otp?suite=%2Fespace-membre%2Fmessages',
    );
  });

  it('sans page demandée sûre, le lien reste nu', () => {
    window.history.replaceState(null, '', '/fr/connexion?suite=%2F%2Fevil');
    const { result } = renderHook(() => useKeepNextParam('/connexion-otp'));
    expect(result.current).toBe('/connexion-otp');
  });
});

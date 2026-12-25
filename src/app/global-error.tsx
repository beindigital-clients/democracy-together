'use client';

import { useEffect } from 'react';

// LAST-RESORT ERROR SCREEN (QA QC-021).
//
// `[locale]/(site)/error.tsx` catches what a page throws, but not what its own
// layout throws: an error in `[locale]/layout.tsx` (messages, providers,
// fonts) reached Next's default screen, in English and off-brand. This file
// replaces the WHOLE document when that happens (Next 16 docs,
// 03-file-conventions/error.md, "Global Error").
//
// SELF-CONTAINED on purpose, like the root `not-found.tsx`: whatever failed
// may be next-intl, the Convex provider or the stylesheet, so nothing here
// depends on them. No translations (the language is unknown at this level,
// and the message files are part of what may have failed): French first, then
// English. Inline styles, since `globals.css` is not loaded here.
//
// Client component (an error boundary must be one), so no `metadata` export:
// the title is a React `<title>`.

const PAGE: React.CSSProperties = {
  margin: 0,
  minHeight: '100dvh',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '48px 24px',
  background: '#fbfaf8',
  color: '#15202b',
  fontFamily:
    'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  lineHeight: 1.55,
};

const BUTTON: React.CSSProperties = {
  display: 'inline-block',
  padding: '10px 18px',
  borderRadius: 3,
  border: '1px solid #15202b',
  background: '#15202b',
  color: '#ffffff',
  textDecoration: 'none',
  fontWeight: 600,
  fontSize: 15,
  fontFamily: 'inherit',
  cursor: 'pointer',
};

const SECONDARY: React.CSSProperties = {
  ...BUTTON,
  background: '#ffffff',
  color: '#15202b',
  border: '1px solid #d7d2cb',
};

const TITLE: React.CSSProperties = {
  margin: '12px 0 0',
  fontSize: 30,
  letterSpacing: '-0.01em',
};

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    // Same as `[locale]/(site)/error.tsx`: no telemetry service, Vercel keeps the
    // console in its runtime logs.
    console.error(error);
  }, [error]);

  return (
    <html lang="fr">
      <body style={PAGE}>
        <title>Erreur · Democracy Together</title>
        <main style={{ maxWidth: 560 }}>
          <div
            style={{
              width: 44,
              height: 4,
              background: '#f58b1a',
              marginBottom: 28,
            }}
          />
          <p
            style={{
              margin: 0,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: 12,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              color: '#6b7683',
            }}
          >
            Erreur 500
          </p>

          <h1 style={TITLE}>Une erreur est survenue</h1>
          <p style={{ margin: '10px 0 0', color: '#4a5561' }}>
            Le site n’a pas pu afficher cette page. Réessayez dans un instant.
          </p>

          <h2 lang="en" style={{ ...TITLE, fontWeight: 400, color: '#4a5561' }}>
            Something went wrong
          </h2>
          <p lang="en" style={{ margin: '10px 0 0', color: '#6b7683' }}>
            The site could not display this page. Please try again in a moment.
          </p>

          <p
            style={{
              margin: '32px 0 0',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <button type="button" style={BUTTON} onClick={() => retry()}>
              Réessayer <span lang="en">· Try again</span>
            </button>
            {/* Plain links, not next/link: a full reload rebuilds the
                document that failed. */}
            <a href="/fr" style={SECONDARY}>
              Accueil
            </a>
            <a lang="en" href="/en" style={SECONDARY}>
              Home
            </a>
          </p>

          {/* `digest` identifies the error in the server logs. */}
          {error.digest ? (
            <p
              style={{
                margin: '24px 0 0',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: 12,
                color: '#6b7683',
              }}
            >
              Référence <span lang="en">/ Reference</span> : {error.digest}
            </p>
          ) : null}
        </main>
      </body>
    </html>
  );
}

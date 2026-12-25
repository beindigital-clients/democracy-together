import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { Logo } from './logo';
import { LocaleSwitcher } from './locale-switcher';
import { AccountMenu } from './account-menu';
import { JoinButton } from './join-button';
import { NotificationBell } from './notification-bell';
import { MessagesBadge } from './messages-badge';
import { MobileNav } from './mobile-nav';
import { NavLinks } from './nav-links';
import { SearchDialog } from './search-dialog';

// The pages, their three sections and the KOHOP pill are defined in
// `nav-links.tsx` (NAV_GROUPS, KOHOP_NAV), shared by the desktop nav and the
// phone menu.

// THE SESSION IS A PROP, NOT A COOKIE READ (cost incident, Dec 2026).
//
// The F-13 fix (no cluster growing or shrinking a second after the first
// render) read the session here, at server render, and passed it to the client
// islands that used to change width (`NotificationBell`, `AccountMenu`,
// `JoinButton`). That read made EVERY page dynamic: the whole site ran a
// function per visit, bots included.
//
// The header is now split by who renders it:
//   - `(app)` pages (private zones, members-only content) are dynamic anyway:
//     their layout reads the session once and passes `connecte`, so the served
//     HTML still carries the final layout, exactly as before;
//   - `(site)` pages are served by the CDN and cannot know the visitor. They
//     leave `connecte` undefined: each island then reserves its own width
//     (invisible placeholder, see `JoinButton` and `AuthButton`) and fills in
//     once the client provider has read the session. The reserved box keeps
//     the cluster from shifting; only the content appears late.
//
// `useTranslations` becomes `getTranslations`: an async component cannot
// call a hook.
export async function SiteHeader({ connecte }: { connecte?: boolean } = {}) {
  // The logo link has no text: its accessible name comes entirely from
  // this `aria-label`. Hard-coded in French, it was announced as "accueil" by
  // an English screen reader — on EVERY page of the site (issue #34).
  const t = await getTranslations('nav');
  const tKohop = await getTranslations('kohopPublic');

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-paper/85 backdrop-blur supports-[backdrop-filter]:bg-paper/70 print:hidden">
      {/* From xl the account label shows: tighter gaps keep the row inside
          the 1200px frame in the longest locales (fr, es). */}
      {/* Below 400px the signed-in phone bar holds the logo, the KOHOP
          "K", messages, notifications and the menu button: a smaller logo
          and gap keep it inside a 320px screen. */}
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-3 px-4 min-[400px]:gap-6 sm:px-6 xl:gap-4">
        <Link
          href="/"
          aria-label={t('homeLabel')}
          className="shrink-0 max-[399px]:[&_img]:h-8"
        >
          <Logo />
        </Link>

        <NavLinks kohopLead={tKohop('listLead')} />

        <div className="ms-auto flex items-center gap-2">
          <div className="hidden items-center gap-2 min-[1120px]:flex">
            <SearchDialog />
            {/* The theme lives IN this menu ("Langue et affichage"): one more
                toggle weighed down the cluster, and the footer, its
                other place on desktop, is ~5,900 px away (cross-cutting A-8). */}
            <LocaleSwitcher withTheme />
            <MessagesBadge connecteAuRendu={connecte} />
            <NotificationBell connecteAuRendu={connecte} variant="popover" />
            {/* Signed in: the account menu (photo, space, settings, sign
                out). Signed out: the "Connexion" link, then "Rejoindre". */}
            <AccountMenu connecteAuRendu={connecte} />
            <JoinButton connecteAuRendu={connecte} />
          </div>
          <MobileNav connecteAuRendu={connecte} />
        </div>
      </div>
    </header>
  );
}

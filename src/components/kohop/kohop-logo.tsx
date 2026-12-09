import { Image } from '@/components/ui/image';
import { cn } from '@/lib/utils';

// KOHOP identity — LOGO SUPPLIED BY THE CLIENT (file `logos_Kohop.ai`), cut
// out (transparent background) and RECOLOURED to the Democracy Together
// palette so that it sits in the platform: "Kohop" in the brand navy and
// ".org" in the brand orange, like "Democracy" and "Together" in the main
// logo. The drawing itself is untouched. Two pieces are used:
//
// - the word mark "Kohop.org", opening the public KOHOP pages;
// - the round "K" mark, next to the KOHOP entry of the navigation.
//
// Each piece has a light and a dark variant (navy on a light background,
// cream on a dark one, the orange stays), like `components/layout/logo.tsx`.
// The switch happens via `[data-theme='dark']` (see globals.css
// `.kohop-logo-*`), for the same reason as `.dt-logo-*`: Tailwind `dark:` is
// not wired to that selector in this project.
//
// The images are the only place these colours are used for the KOHOP logo:
// they are never a text or link colour.
const WORD_W = 720;
const WORD_H = 165;
const MARK = 96;

// Decorative: every place that shows the word mark already names KOHOP in
// text (breadcrumb, nav label), and the title follows right below.
export function KohopWordmark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center', className)}>
      <Image
        src="/brand/kohop/kohop-logo.png"
        alt=""
        width={WORD_W}
        height={WORD_H}
        sizes="200px"
        className="kohop-logo-light h-11 w-auto"
      />
      <Image
        src="/brand/kohop/kohop-logo-dark.png"
        alt=""
        width={WORD_W}
        height={WORD_H}
        sizes="200px"
        className="kohop-logo-dark h-11 w-auto"
      />
    </span>
  );
}

// Decorative too: the nav label next to it carries the name.
export function KohopMark({ className }: { className?: string }) {
  return (
    <>
      <Image
        src="/brand/kohop/kohop-mark.png"
        alt=""
        width={MARK}
        height={MARK}
        sizes="20px"
        className={cn('kohop-logo-light size-5 shrink-0', className)}
      />
      <Image
        src="/brand/kohop/kohop-mark-dark.png"
        alt=""
        width={MARK}
        height={MARK}
        sizes="20px"
        className={cn('kohop-logo-dark size-5 shrink-0', className)}
      />
    </>
  );
}

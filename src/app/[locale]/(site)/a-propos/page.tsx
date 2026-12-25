import type { Metadata } from 'next';
import { hreflangFor, SITE_URL } from '@/lib/seo';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { Reveal, RevealGroup, RevealItem } from '@/components/motion/reveal';
import { resolveLocale } from '@/i18n/locale';
import { AnchorFocus } from '@/components/a11y/anchor-focus';
import { getAboutContent, initials } from '@/lib/about-content';

// ISR (cost incident, Dec 2026): served by the CDN, regenerated at most every 86400 s.
// Editorial copy: it changes with a deployment or a rare edit, so one refresh a day is plenty.
export const revalidate = 86400;

const SITE = SITE_URL;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const tSeo = await getTranslations({ locale, namespace: 'seo' });
  const c = getAboutContent(resolveLocale(locale));
  return {
    title: c.hero.eyebrow,
    // Dedicated text, at most 160 characters (QA SEO-003): the body
    // copy it used to reuse was cut by search engines.
    description: tSeo('descriptions.about'),
    alternates: {
      canonical: `${SITE}/${locale}/a-propos`,
      languages: hreflangFor(`a-propos`),
    },
  };
}

// `as="h2"` when the label is the ONLY heading of a section (RGAA 9.1):
// under "Mission", four `<h3>` directly followed the `<h1>` — the
// hierarchy skipped a level (measured in the 27/09 audit, axe
// `heading-order`), and the section did not appear in the list of headings.
function Eyebrow({
  children,
  as: Tag = 'p',
}: {
  children: string;
  as?: 'p' | 'h2';
}) {
  return (
    <Tag className="font-mono text-xs font-normal uppercase leading-normal tracking-[0.14em] text-muted">
      {children}
    </Tag>
  );
}

const WRAP = 'mx-auto max-w-[1100px] px-4 sm:px-6';

// Footer anchors (issue #46) — "Mission & vision", "Gouvernance" and
// "Fondateurs" all three pointed to bare `/a-propos`: three labels, a
// single destination, at the top of the page. The three target sections therefore carry:
//
//  - an `id`, the promised destination;
//  - `scroll-mt-20`, because the header is STICKY (h-16): without this scroll
//    margin, the section heading ends up underneath it;
//  - `tabIndex={-1}`, and that is what makes FOCUS FOLLOW. A bare `<section>`
//    is not focusable: the `focus()` the router applies to the target of an
//    anchor then does nothing, and the keyboard restarts from the footer — the link is
//    useless for keyboard and screen reader users alike. Same condition on
//    direct load of `/a-propos#gouvernance`, where it is the browser that
//    focuses the fragment's target: it still has to be focusable.
//
// The scrolling remains the browser's — no custom `scrollIntoView` —, and
// that is what respects `prefers-reduced-motion`: globals.css already forces
// `scroll-behavior: auto !important` under that preference, which a scroll
// animated in JavaScript would bypass. Nothing visible on click either: the
// global stylesheet only draws an outline on `:focus-visible`.

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const c = getAboutContent(resolveLocale(locale));

  return (
    <div>
      <AnchorFocus />
      {/* Hero */}
      <section className="border-b border-line">
        <div className={`${WRAP} py-16 md:py-24`}>
          <Reveal>
            <Eyebrow>{c.hero.eyebrow}</Eyebrow>
            <h1 className="mt-4 max-w-[20ch] font-display text-[clamp(34px,5vw,56px)] font-medium leading-[1.05] tracking-[-0.02em]">
              {c.hero.title}
            </h1>
            <p className="mt-6 max-w-[62ch] text-lg leading-relaxed text-ink-soft">
              {c.hero.lead}
            </p>
          </Reveal>
        </div>
      </section>

      {/* Vision — target of "Mission & vision": first of the two blocks,
          the mission follows immediately. */}
      <section
        id="vision"
        tabIndex={-1}
        className={`${WRAP} scroll-mt-20 py-16 md:py-20`}
      >
        <Reveal>
          <Eyebrow>{c.vision.eyebrow}</Eyebrow>
          <p className="mt-5 max-w-[28ch] font-display text-[clamp(24px,3.4vw,38px)] leading-[1.2] tracking-[-0.01em] md:max-w-[24ch]">
            {c.vision.statement}
          </p>
          <p className="mt-6 font-mono text-xs uppercase tracking-[0.12em] text-muted">
            {c.vision.attribution}
          </p>
        </Reveal>
      </section>

      {/* Mission */}
      <section className="border-y border-line bg-surface">
        <div className={`${WRAP} py-16 md:py-20`}>
          <Reveal>
            <Eyebrow as="h2">{c.mission.eyebrow}</Eyebrow>
          </Reveal>
          <RevealGroup className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {c.mission.axes.map((a) => (
              <RevealItem
                key={a.n}
                className="rounded-md border border-line bg-paper p-5"
              >
                <p className="font-mono text-xs text-accent-text">{a.n}</p>
                <h3 className="mt-3 font-display text-lg">{a.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                  {a.body}
                </p>
              </RevealItem>
            ))}
          </RevealGroup>
        </div>
      </section>

      {/* Founders */}
      <section
        id="fondateurs"
        tabIndex={-1}
        className={`${WRAP} scroll-mt-20 py-16 md:py-20`}
      >
        <Reveal>
          <Eyebrow>{c.founders.eyebrow}</Eyebrow>
          <h2 className="mt-3 max-w-[20ch] font-display text-3xl md:text-4xl">
            {c.founders.title}
          </h2>
          <p className="mt-4 max-w-[60ch] leading-relaxed text-ink-soft">
            {c.founders.intro}
          </p>
        </Reveal>
        <RevealGroup
          as="ul"
          className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {c.founders.people.map((f) => (
            <RevealItem
              key={f.name}
              as="li"
              className="flex h-full flex-col rounded-md border border-line bg-surface p-5"
            >
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-pill border border-accent-edge bg-accent-tint font-mono text-sm text-accent-text"
                >
                  {initials(f.name)}
                </span>
                <div>
                  <h3 className="font-display text-lg leading-tight">
                    {f.name}
                  </h3>
                  <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                    {f.role}
                  </p>
                </div>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-ink-soft">
                {f.bio}
              </p>
            </RevealItem>
          ))}
        </RevealGroup>
      </section>

      {/* Governance */}
      <section
        id="gouvernance"
        tabIndex={-1}
        className="scroll-mt-20 border-y border-line bg-surface"
      >
        <div className={`${WRAP} py-16 md:py-20`}>
          <Reveal>
            <Eyebrow>{c.governance.eyebrow}</Eyebrow>
            <h2 className="mt-3 max-w-[22ch] font-display text-3xl md:text-4xl">
              {c.governance.title}
            </h2>
            <p className="mt-4 max-w-[62ch] leading-relaxed text-ink-soft">
              {c.governance.intro}
            </p>
          </Reveal>

          <RevealGroup className="mt-8 grid gap-4 md:grid-cols-3">
            {c.governance.hubs.map((h) => (
              <RevealItem
                key={h.city}
                className="rounded-md border border-line bg-paper p-5"
              >
                <div className="flex items-baseline gap-2">
                  <h3 className="font-display text-xl">{h.city}</h3>
                  <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-accent-text">
                    {h.scope}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                  {h.body}
                </p>
              </RevealItem>
            ))}
          </RevealGroup>

          <RevealGroup className="mt-4 grid gap-4 md:grid-cols-2">
            <RevealItem className="rounded-md border border-line bg-paper p-6">
              <h3 className="font-display text-xl">
                {c.governance.framework.title}
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-ink-soft">
                {c.governance.framework.body}
              </p>
            </RevealItem>
            <RevealItem className="rounded-md border border-line bg-paper p-6">
              <h3 className="font-display text-xl">
                {c.governance.committees.title}
              </h3>
              <ul className="mt-3 space-y-3">
                {c.governance.committees.items.map((it) => (
                  <li key={it.n} className="flex gap-3 text-sm">
                    <span className="font-mono text-xs text-accent-text">
                      {it.n}
                    </span>
                    <span>
                      <span className="font-medium text-ink">{it.name}</span>{' '}
                      <span className="text-ink-soft">— {it.body}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </RevealItem>
          </RevealGroup>
        </div>
      </section>

      {/* Funding & transparency */}
      <section className={`${WRAP} py-16 md:py-20`}>
        <Reveal>
          <Eyebrow>{c.funding.eyebrow}</Eyebrow>
          <h2 className="mt-3 max-w-[18ch] font-display text-3xl md:text-4xl">
            {c.funding.title}
          </h2>
          <p className="mt-4 max-w-[62ch] leading-relaxed text-ink-soft">
            {c.funding.intro}
          </p>
        </Reveal>
        <RevealGroup className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {c.funding.sources.map((s) => (
            <RevealItem
              key={s.name}
              className="rounded-md border border-line bg-surface p-5"
            >
              <h3 className="font-display text-lg">{s.name}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                {s.body}
              </p>
            </RevealItem>
          ))}
        </RevealGroup>
        <Reveal className="mt-6 max-w-[72ch] border-s-2 border-line-strong ps-4 text-sm leading-relaxed text-muted">
          {c.funding.note}
        </Reveal>
      </section>

      {/* In the lineage of */}
      <section className="border-y border-line bg-surface">
        <div className={`${WRAP} py-16 md:py-20`}>
          <Reveal>
            <Eyebrow>{c.lineage.eyebrow}</Eyebrow>
            <h2 className="mt-3 max-w-[22ch] font-display text-3xl md:text-4xl">
              {c.lineage.title}
            </h2>
            <p className="mt-4 max-w-[62ch] leading-relaxed text-ink-soft">
              {c.lineage.intro}
            </p>
          </Reveal>
          <RevealGroup className="mt-8 grid gap-4 md:grid-cols-3">
            {c.lineage.refs.map((r) => (
              <RevealItem
                key={r.name}
                className="rounded-md border border-line bg-paper p-5"
              >
                <h3 className="font-display text-lg">{r.name}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                  {r.body}
                </p>
              </RevealItem>
            ))}
          </RevealGroup>
        </div>
      </section>

      {/* Next steps */}
      <section className={`${WRAP} py-16 md:py-20`}>
        <Reveal>
          <Eyebrow>{c.timeline.eyebrow}</Eyebrow>
          <h2 className="mt-3 max-w-[18ch] font-display text-3xl md:text-4xl">
            {c.timeline.title}
          </h2>
          <p className="mt-4 max-w-[62ch] leading-relaxed text-ink-soft">
            {c.timeline.intro}
          </p>
        </Reveal>
        <RevealGroup
          as="ol"
          className="mt-8 space-y-6 border-s border-line ps-6"
        >
          {c.timeline.steps.map((s) => (
            <RevealItem key={s.title} as="li" className="relative">
              <span
                aria-hidden="true"
                className="absolute -start-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-pill border border-accent-edge bg-accent"
              />
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-accent-text">
                {s.date}
              </p>
              <h3 className="mt-1 font-display text-xl">{s.title}</h3>
              <p className="mt-1 max-w-[60ch] text-sm leading-relaxed text-ink-soft">
                {s.body}
              </p>
            </RevealItem>
          ))}
        </RevealGroup>
      </section>

      {/* CTA */}
      <section
        data-universe="jeunes"
        className="bg-accent text-accent-contrast"
      >
        <div className={`${WRAP} py-16 text-center md:py-20`}>
          <Reveal>
            <h2 className="mx-auto max-w-[20ch] font-display text-3xl text-accent-contrast md:text-4xl">
              {c.cta.title}
            </h2>
            <p className="mx-auto mt-4 max-w-[56ch] leading-relaxed text-accent-contrast/90">
              {c.cta.body}
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <Link
                href="/adhesion"
                className="inline-flex items-center justify-center rounded-sm bg-accent-contrast px-5 py-2.5 text-sm font-medium text-accent transition-opacity hover:opacity-90"
              >
                {c.cta.primary}
              </Link>
              <Button
                asChild
                variant="outline"
                className="border-accent-contrast/40 text-accent-contrast hover:bg-accent-contrast/10"
              >
                <Link href="/contact">{c.cta.secondary}</Link>
              </Button>
            </div>
          </Reveal>
        </div>
      </section>
    </div>
  );
}

// /llms.txt — a plain-Markdown map of the site for AI assistants.
//
// Proposed convention (llmstxt.org): an assistant that cannot afford to crawl a
// whole site reads this one file to learn what the organisation is, which
// pages matter, and where the citable documents are. It complements
// robots.txt (what a crawler MAY fetch) and the sitemap (every URL); it does
// not replace them.
//
// The file only lists what the site really serves: static pages that are in
// the sitemap, and published publications and news read from the database. No
// draft, no private area, nothing a page does not show. The builder is pure so
// a unit test can pin the format without mounting Convex.

export type LlmsLink = {
  /** Path after the locale prefix, no leading slash. `''` is the home page. */
  path: string;
  title: string;
  summary: string;
};

export type LlmsEntry = {
  slug: string;
  title: string;
  /** One sentence, already in the language it is written in. */
  summary?: string;
};

export type LlmsTxtInput = {
  siteName: string;
  siteUrl: string;
  /** Locale used in every link of the file. */
  linkLocale: string;
  /** Every language the site is served in. */
  locales: readonly string[];
  description: string;
  pages: LlmsLink[];
  publications: LlmsEntry[];
  news: LlmsEntry[];
};

/** Single line, no Markdown link syntax: a title cannot break the list. */
function inline(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/[[\]]/g, '').trim();
}

/** A back-office excerpt can be long: keep the one-line note short. */
const MAX_NOTE_LENGTH = 200;

function note(summary?: string): string {
  const text = summary ? inline(summary) : '';
  if (!text) return '';
  const cut =
    text.length > MAX_NOTE_LENGTH
      ? `${text.slice(0, MAX_NOTE_LENGTH - 1).trimEnd()}…`
      : text;
  return `: ${cut}`;
}

function link(
  input: LlmsTxtInput,
  path: string,
  title: string,
  summary?: string,
  fallbackLabel = path || input.siteName,
): string {
  const suffix = path ? `/${path}` : '';
  const url = `${input.siteUrl}/${input.linkLocale}${suffix}`;
  // A title made only of brackets or spaces would leave an empty link label.
  const label = inline(title) || fallbackLabel;
  return `- [${label}](${url})${note(summary)}`;
}

export function buildLlmsTxt(input: LlmsTxtInput): string {
  const lines: string[] = [
    `# ${input.siteName}`,
    '',
    `> ${inline(input.description)}`,
    '',
    `${input.siteName} is an international network of think tanks for democracy, across Africa, Europe and beyond. The site publishes analyses, a freedom barometer, reports and events.`,
    '',
    `The site is served in ${input.locales.length} languages (${input.locales.join(', ')}). Every page exists under each language prefix: replace \`/${input.linkLocale}/\` in a link by another prefix to read the same page in that language. Titles below appear in the language they were written in.`,
    '',
    '## Main pages',
    '',
    ...input.pages.map((p) => link(input, p.path, p.title, p.summary)),
  ];

  if (input.publications.length) {
    lines.push(
      '',
      '## Publications',
      '',
      ...input.publications.map((p) =>
        link(
          input,
          `bibliotheque/${encodeURIComponent(p.slug)}`,
          p.title,
          p.summary,
          p.slug,
        ),
      ),
    );
  }

  if (input.news.length) {
    lines.push(
      '',
      '## News',
      '',
      ...input.news.map((n) =>
        link(
          input,
          `actualites/${encodeURIComponent(n.slug)}`,
          n.title,
          n.summary,
          n.slug,
        ),
      ),
    );
  }

  lines.push(
    '',
    '## Optional',
    '',
    `- [Sitemap](${input.siteUrl}/sitemap.xml): every public URL, with its language alternates`,
    `- [Legal notice](${input.siteUrl}/${input.linkLocale}/mentions-legales): publisher and hosting`,
    `- [Privacy](${input.siteUrl}/${input.linkLocale}/confidentialite): personal data processed and rights`,
    '',
  );

  return lines.join('\n');
}

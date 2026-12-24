import { Fragment, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import {
  isHttpsUrl,
  parseText,
  type Block,
  type Inline,
} from '@convex/lib/kohopText';
import { cn } from '@/lib/utils';

// Rendering of a KOHOP text: React ELEMENTS made from the parsed tree, never
// raw HTML — there is nothing to inject a script into. Links are external,
// opened in a new tab and marked `nofollow ugc` (plan § 4.8). A text with
// unsupported markup is still rendered (the editor shows the errors, the
// server refuses the submission): what is not understood shows as plain text.

function renderInline(nodes: readonly Inline[], key = ''): ReactNode[] {
  return nodes.map((node, i) => {
    const k = `${key}${i}`;
    switch (node.type) {
      case 'text':
        return node.text;
      case 'strong':
        return <strong key={k}>{renderInline(node.children, `${k}.`)}</strong>;
      case 'em':
        return <em key={k}>{renderInline(node.children, `${k}.`)}</em>;
      case 'link':
        // The parser already refuses non-https addresses; the check is
        // repeated here so the renderer never trusts the tree (QA SEC-007).
        if (!isHttpsUrl(node.href)) {
          return (
            <Fragment key={k}>{renderInline(node.children, `${k}.`)}</Fragment>
          );
        }
        return (
          <a
            key={k}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer nofollow ugc"
            className="text-accent-text underline underline-offset-2 hover:no-underline"
          >
            {renderInline(node.children, `${k}.`)}
          </a>
        );
    }
  });
}

/** What the renderer needs to know about a photograph (see `kohopImages.forReading`). */
export type KohopImageInfo = {
  id: string;
  alt: string;
  credit: string;
  // Null while the editorial team has hidden the image.
  url: string | null;
  hidden: boolean;
};

// A photograph of the text. Never an address from the text itself: the block
// only carries an id, and the address comes from the server's list of the
// contribution's own images. An image that is hidden, or not in the list, shows
// its alternative text in its place — the page stays readable and complete.
function ImageBlock({
  alt,
  info,
}: {
  alt: string;
  info: KohopImageInfo | undefined;
}) {
  const t = useTranslations('kohop');
  if (!info || !info.url) {
    return (
      <figure className="mt-6 rounded-md border border-dashed border-line bg-surface-2 p-4 text-sm text-ink-soft">
        <p>{info?.alt ?? alt}</p>
        {info?.hidden ? (
          <figcaption className="mt-1 text-xs text-muted">
            {t('imageHiddenNote')}
          </figcaption>
        ) : null}
      </figure>
    );
  }
  return (
    <figure className="mt-6">
      {/* A plain <img>: the address is a storage address of the backend, already
          allowed by the CSP (`img-src https://*.convex.cloud`). */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={info.url}
        alt={info.alt}
        loading="lazy"
        decoding="async"
        className="h-auto w-full rounded-md border border-line"
      />
      <figcaption className="mt-2 text-sm text-muted">{info.credit}</figcaption>
    </figure>
  );
}

/**
 * The cover, when the version has one. Hidden by the editorial team (or not in
 * the list): its alternative text takes its place, like an image in the text.
 */
export function KohopCover({
  coverImageId,
  images,
}: {
  coverImageId: string | null | undefined;
  images: readonly KohopImageInfo[] | undefined;
}) {
  const cover = coverImageId
    ? images?.find((i) => i.id === coverImageId)
    : undefined;
  if (!cover) return null;
  if (!cover.url) return <ImageBlock alt={cover.alt} info={cover} />;
  return (
    <figure className="mb-6">
      {/* A plain <img>: a storage address of the backend, already allowed by the
          CSP (`img-src https://*.convex.cloud`). */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={cover.url}
        alt={cover.alt}
        decoding="async"
        className="h-auto w-full rounded-md border border-line"
      />
      <figcaption className="mt-2 text-sm text-muted">
        {cover.credit}
      </figcaption>
    </figure>
  );
}

function renderBlock(
  block: Block,
  i: number,
  images: ReadonlyMap<string, KohopImageInfo>,
): ReactNode {
  switch (block.type) {
    case 'image':
      return (
        <ImageBlock key={i} alt={block.alt} info={images.get(block.imageId)} />
      );
    case 'heading': {
      const Tag = block.level === 2 ? 'h2' : 'h3';
      return (
        <Tag
          key={i}
          className={cn(
            'font-display font-medium text-ink',
            block.level === 2
              ? 'mt-8 text-2xl leading-snug'
              : 'mt-6 text-xl leading-snug',
          )}
        >
          {renderInline(block.children)}
        </Tag>
      );
    }
    case 'list': {
      const Tag = block.ordered ? 'ol' : 'ul';
      return (
        <Tag
          key={i}
          className={cn(
            'mt-4 space-y-1.5 ps-6',
            block.ordered ? 'list-decimal' : 'list-disc',
          )}
        >
          {block.items.map((item, j) => (
            <li key={j}>{renderInline(item)}</li>
          ))}
        </Tag>
      );
    }
    case 'quote':
      return (
        <blockquote
          key={i}
          className="mt-4 border-s-4 border-accent-edge ps-4 text-ink-soft italic"
        >
          {renderInline(block.children)}
        </blockquote>
      );
    default:
      return (
        <p key={i} className="mt-4 first:mt-0">
          {renderInline(block.children)}
        </p>
      );
  }
}

export function KohopText({
  markdown,
  lang,
  className,
  images,
}: {
  markdown: string;
  // Language the text is WRITTEN in (it may differ from the page's).
  lang?: string;
  className?: string;
  // The contribution's photographs the text may name.
  images?: readonly KohopImageInfo[];
}) {
  const { blocks } = parseText(markdown);
  const byId = new Map((images ?? []).map((img) => [img.id, img]));
  return (
    <div
      lang={lang}
      className={cn(
        'max-w-[68ch] text-[17px] leading-[1.7] text-ink [&_h2:first-child]:mt-0',
        className,
      )}
    >
      {blocks.map((block, i) => renderBlock(block, i, byId))}
    </div>
  );
}

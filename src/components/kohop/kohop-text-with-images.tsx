'use client';

import { useQuery } from 'convex/react';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { KohopCover, KohopText } from './kohop-text';

// KOHOP text + its photographs, for the screens that read a text BEFORE
// publication (the author, the review chief, a reviewer). Each takes its list
// from the query its role is allowed to call; the public page gets the list
// inside the article itself.

/** For the author and the review chief. */
export function KohopTextForTeam({
  markdown,
  lang,
  contributionId,
  coverImageId,
}: {
  markdown: string;
  lang: string;
  contributionId: Id<'kohopContributions'>;
  coverImageId?: string | null;
}) {
  const images = useQuery(api.kohopImages.forReading, { contributionId });
  return (
    <>
      <KohopCover coverImageId={coverImageId} images={images} />
      <KohopText markdown={markdown} lang={lang} images={images} />
    </>
  );
}

/** For a reviewer: only what their own reading shows. */
export function KohopTextForReviewer({
  markdown,
  lang,
  reviewerId,
}: {
  markdown: string;
  lang: string;
  reviewerId: string;
}) {
  const images = useQuery(api.kohopImages.forReview, { reviewerId });
  return <KohopText markdown={markdown} lang={lang} images={images} />;
}

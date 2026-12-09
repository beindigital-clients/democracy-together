import { MonitorPlay } from 'lucide-react';
import { Image } from '@/components/ui/image';

// The illustration of an event that has no image of its own, drawn inside a
// `relative` box. `src` comes from `eventFallbackVisual`: the venue photo for
// an in-person or hybrid event, `null` for an ONLINE one, which gets a
// neutral panel instead (QA VIS-012) — any photo names a place the event
// does not have. Decorative either way (RGAA 1.2, 27/09 audit): the
// neighbouring heading names the event.
export function EventFallbackImage({
  src,
  sizes,
}: {
  src: string | null;
  sizes: string;
}) {
  if (src) {
    return (
      <Image src={src} alt="" fill sizes={sizes} className="object-cover" />
    );
  }
  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 grid place-items-center bg-accent-tint text-accent-text"
    >
      <MonitorPlay className="size-16" strokeWidth={1.25} />
    </div>
  );
}

// CLOUD SPACE — one shared lock on the page's scroll.
//
// Several modals can be open at once (the document panel, then a rename or a
// confirmation above it) and they may close in the SAME commit, in any order.
// A lock that saves "the value before me" and restores it on release breaks
// then: the first to close restores a value the second had already replaced,
// and the page stays frozen. Here the original value is saved ONCE, when the
// first lock is taken, and restored ONCE, when the last one is released.

type StyleLike = { overflow: string };

export function createScrollLock(style: StyleLike) {
  let count = 0;
  let original = '';
  return {
    /** Takes a lock. The returned function releases it, once. */
    acquire(): () => void {
      if (count === 0) {
        original = style.overflow;
        style.overflow = 'hidden';
      }
      count++;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        count--;
        if (count === 0) style.overflow = original;
      };
    },
    get count() {
      return count;
    },
  };
}

let shared: ReturnType<typeof createScrollLock> | undefined;

/** Locks the scroll of `document.body`; call the result to release. */
export function lockBodyScroll(): () => void {
  shared ??= createScrollLock(document.body.style);
  return shared.acquire();
}

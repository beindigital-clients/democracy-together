import { describe, expect, it } from 'vitest';
import { createScrollLock } from './scroll-lock';

describe('createScrollLock', () => {
  it('locks on the first acquire and restores on the last release', () => {
    const style = { overflow: 'auto' };
    const lock = createScrollLock(style);
    const a = lock.acquire();
    expect(style.overflow).toBe('hidden');
    const b = lock.acquire();
    a();
    expect(style.overflow).toBe('hidden');
    b();
    expect(style.overflow).toBe('auto');
    expect(lock.count).toBe(0);
  });

  it('restores the original value whatever the release order', () => {
    const style = { overflow: '' };
    const lock = createScrollLock(style);
    const panel = lock.acquire();
    const dialog = lock.acquire();
    // The panel's cleanup runs first, then the dialog's: the page is free.
    panel();
    dialog();
    expect(style.overflow).toBe('');
  });

  it('ignores a second release of the same lock', () => {
    const style = { overflow: 'scroll' };
    const lock = createScrollLock(style);
    const a = lock.acquire();
    const b = lock.acquire();
    a();
    a();
    expect(style.overflow).toBe('hidden');
    expect(lock.count).toBe(1);
    b();
    expect(style.overflow).toBe('scroll');
  });

  it('can be taken again after a full release', () => {
    const style = { overflow: 'auto' };
    const lock = createScrollLock(style);
    lock.acquire()();
    const again = lock.acquire();
    expect(style.overflow).toBe('hidden');
    again();
    expect(style.overflow).toBe('auto');
  });
});

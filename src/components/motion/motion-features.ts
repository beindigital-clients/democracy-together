// framer-motion's animation features (variants, `animate`, `whileInView`,
// hover/tap/focus gestures), loaded on demand by <MotionProvider> (QA
// PERF-006). Kept in a module of its own so the bundler emits it as a
// separate chunk, fetched after the page is interactive instead of being
// part of every page's first load. `domAnimation` covers everything the site
// animates; `domMax` (drag, layout animations) is not needed.
import { domAnimation } from 'framer-motion';

export default domAnimation;

// F-43 — the double-blind review of manuscripts — is WITHDRAWN FROM THE INTERFACE
// when KOHOP opens (D-13). Its code and its tables are KEPT. While this
// constant is false:
//  - the navigation entries ("Mes manuscrits", "Comité de lecture", the
//    reviewer's "Mes relectures" of the back office) are hidden;
//  - their addresses redirect to the KOHOP counterpart (QA INT-014, the
//    `layout.tsx` of each route);
//  - the publications queue no longer offers "Envoyer au comité de lecture".
// Set it to `true` to bring all of that back, and schedule the reminders again
// in convex/crons.ts ('peer-review-reminders', removed at the same time).
export const LEGACY_PEER_REVIEW_UI = false;

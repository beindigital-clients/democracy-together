// AI crawlers and agents, named in robots.txt.
//
// The `*` group of robots.txt already lets them in. Naming them anyway turns
// an accident of defaults into a decision a reader of the file can see, and it
// is the one place to flip when the client's policy changes: move a name from
// one list to the other and the next build serves the new rule.
//
// Policy (an editorial choice, not a technical one): Democracy Together exists
// to circulate analyses, so the site WANTS to be read, cited and summarised by
// AI assistants. Retrieval and user-triggered agents are allowed — they are the
// ones that put a source link in front of a person. Training crawlers are
// allowed too; to refuse training only, move them to `BLOCKED_AI_CRAWLERS`.

/** Fetch a page because a person asked an assistant a question, or index it for AI search. */
export const AI_RETRIEVAL_CRAWLERS = [
  'OAI-SearchBot', // ChatGPT search index
  'ChatGPT-User', // ChatGPT browsing on a user's request
  'Claude-SearchBot', // Claude search index
  'Claude-User', // Claude browsing on a user's request
  'PerplexityBot', // Perplexity index
  'Perplexity-User', // Perplexity browsing on a user's request
  'DuckAssistBot', // DuckDuckGo AI answers
  'MistralAI-User', // Le Chat browsing on a user's request
] as const;

/** Collect pages to train or improve models. */
export const AI_TRAINING_CRAWLERS = [
  'GPTBot', // OpenAI training
  'ClaudeBot', // Anthropic training
  'Google-Extended', // Gemini training and grounding (a robots.txt token, not a crawler)
  'Applebot-Extended', // Apple Intelligence training (a robots.txt token)
  'CCBot', // Common Crawl, the corpus many models start from
  'Meta-ExternalAgent', // Meta AI training
  'Amazonbot', // Alexa and Amazon AI
] as const;

/** Crawlers refused on the whole site. Empty by decision: see the policy above. */
export const BLOCKED_AI_CRAWLERS: readonly string[] = [];

/** Every known AI crawler that is not in `blocked`, retrieval first. */
export function allowedAiCrawlers(blocked: readonly string[]): string[] {
  return [...AI_RETRIEVAL_CRAWLERS, ...AI_TRAINING_CRAWLERS].filter(
    (name) => !blocked.includes(name),
  );
}

/** Every AI crawler the site allows, retrieval first. */
export const ALLOWED_AI_CRAWLERS: readonly string[] =
  allowedAiCrawlers(BLOCKED_AI_CRAWLERS);

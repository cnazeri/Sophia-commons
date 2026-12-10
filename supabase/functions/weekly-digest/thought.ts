// ══════════════════════════════════════════
//  "A thought for the week" (owner, 2026-12-10): a Rudolf Steiner quote set beside a statistic about
//  the same theme (community and loneliness, for example). Every quote and number here was checked
//  against its source by hand; the model never writes this block. Add new pairs only with a source
//  for both the quote and the number. One pair a week, in turn.
// ══════════════════════════════════════════

export interface Thought {
  theme: string;
  quote: string;
  quoteSource: string;   // work, and translator when the wording is one translator's
  stat: string;          // the number, in one plain sentence
  statSource: string;
  statUrl: string;
  bridge: string;        // one sentence tying the two together, without new facts
}

export const THOUGHTS: Thought[] = [
  {
    theme: "Community",
    // George and Mary Adams's translation, the best-known one (checked 2026-12-10 at
    // thewholesocial.substack.com/p/rudolf-steiner-on-building-healthy-organizations; the Goetheanum
    // prints a close variant with "virtue" for "strength")
    quote: "The healthy social life is found when, in the mirror of each human soul, the whole community finds its reflection, and when, in the community, the strength of each one is living.",
    quoteSource: "Rudolf Steiner, Motto of the Social Ethic, translated by George and Mary Adams",
    stat: "One in six people worldwide experience loneliness.",
    statSource: "World Health Organization, Commission on Social Connection, June 30, 2025",
    statUrl: "https://www.who.int/news/item/30-06-2025-social-connection-linked-to-improved-heath-and-reduced-risk-of-early-death",
    bridge: "A study group, a festival or a shared meal is one small answer. If someone near you is alone this season, invite them along.",
  },
];

// The pair for the week of the year the issue is read
export function thoughtOf(day: Date): Thought {
  const start = Date.UTC(day.getUTCFullYear(), 0, 1);
  const week = Math.floor((day.getTime() - start) / (7 * 86400000));
  return THOUGHTS[week % THOUGHTS.length];
}

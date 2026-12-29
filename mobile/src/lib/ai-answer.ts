// Shapes an Ask answer for the screen (pure, so node --test can run it). The server writes sources as
// markdown links ("- [Title](https://...)"); the screen shows them as cards under the text.

export type SourceLink = { title: string; url: string };

// A markdown link; the url runs to the ")" that ends it, so a url with parentheses stays whole.
const LINK = /\[([^\]\n]+)\]\((\S*?)\)(?=$|[\s.,;:!?])/gm;
const LINK_LINE = /^\s*[-*]\s*\[[^\]\n]+\]\(\S*?\)\s*$/;

export function splitAnswer(text: string): { body: string; links: SourceLink[] } {
  const links: SourceLink[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(LINK)) {
    const title = m[1].trim();
    const url = m[2];
    if (!/^https:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    links.push({ title, url });
  }
  const body = text
    .split('\n')
    .filter((line) => !LINK_LINE.test(line)) // source lines become cards
    .join('\n')
    .replace(LINK, (_m, title: string) => title) // a link inside a sentence keeps its words
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { body, links };
}

// What the Ask screen shows under the text box: the free count, the paywall, or nothing.
// left is null until the server has told us (the first answer); then nothing is shown.
export function askOrPaywall({ paid, left }: { paid: boolean; left: number | null }): 'ask' | 'count' | 'paywall' {
  if (paid || left === null) return 'ask';
  return left > 0 ? 'count' : 'paywall';
}

// What a 429 means. member is the server's view (from the database); localActive is the phone's store entitlement.
// member: the paid monthly limit is reached. Not member but paid on the phone: the webhook has not arrived yet.
export function limitAction({ member, localActive }: { member: boolean; localActive: boolean }): 'month_limit' | 'confirming' | 'paywall' {
  if (member) return 'month_limit';
  return localActive ? 'confirming' : 'paywall';
}

/** Apple guideline 5.1.2(i) (owner, 2026-12-23): ask before any question goes to Anthropic. null = not loaded yet. */
export function consentStep(agreed: boolean | null): 'wait' | 'ask' | 'ok' {
  if (agreed === null) return 'wait';
  return agreed ? 'ok' : 'ask';
}

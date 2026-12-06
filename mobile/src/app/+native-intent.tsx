// Translates sophiacommons.org links into app pages, so a tapped website link opens the right screen:
//   /event/<id>   -> Events page      /listing/<id or slug> -> Directory page
//   /article/<id> -> news article     /classified/<id>      -> job page
//   /remedies     -> Directory > Anthroposophic remedies (its ?q=, ?maker=, ?form= kept)
//   /library      -> Rudolf Steiner's works (its ?q=, ?topic=, ?year=, ?ga= kept)
//   an app page (/events, /directory, /saved, ...) -> as given
//   any other website page (/category/..., /memorial) -> the matching tab, else Home,
//   so a link never lands on the "Unmatched route" screen
const MAP: [RegExp, string][] = [
  [/^\/event\/([^/?#]+)/, '/events/'],
  [/^\/listing\/([^/?#]+)/, '/directory/'],
  [/^\/article\/([^/?#]+)/, '/article/'],
  [/^\/classified\/([^/?#]+)/, '/jobs/'],
];
const APP_ROOTS = /^\/(events|directory|saved|chat|article|community|day|jobs|media|post|admin)(\/|$|\?)/;
const SITE_TABS: [RegExp, string][] = [
  [/^\/remedies(\.html)?(\/|$|\?)/, '/directory/remedies'],
  [/^\/library(\.html)?(\/|$|\?)/, '/media/steiner'],
  [/^\/(category|region|map)(\/|$)/, '/directory'],
  [/^\/(calendar|news)(\/|$)/, '/events'],
];

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    // path can be a full https link or an app link such as sophiacommons:///event/<id>
    const p = /^https?:\/\//i.test(path)
      ? path.replace(/^https?:\/\/[^/]*/i, '') || '/'
      : '/' + path.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^\/+/, '');
    for (const [re, to] of MAP) {
      const m = p.match(re);
      if (m) return to + m[1];
    }
    if (p === '/' || APP_ROOTS.test(p)) return p;
    for (const [re, to] of SITE_TABS) {
      if (!re.test(p)) continue;
      // The remedies search travels with the link (sophiacommons.org/remedies?q=arnica&maker=WALA)
      const query = to === '/directory/remedies' || to === '/media/steiner' ? (p.match(/\?[^#]*/) || [''])[0] : '';
      return to + query;
    }
    return '/';
  } catch {
    return '/';
  }
}

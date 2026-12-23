// ══════════════════════════════════════════
//  Email frame for every newsletter: header with logo, white content card, footer with
//  site links, why-you-got-this and unsubscribe. Table layout with inline styles so it holds
//  up in Gmail, Apple Mail and Outlook. Only used for email; the site shows the bare body.
// ══════════════════════════════════════════

const SITE = "https://sophiacommons.org";
const LOGO = `${SITE}/img/email-logo.png`;   // mark + wordmark in the site's logo font, 2x for sharp screens
// The site's redesign (owner, 2026-11-27): its colors, Baar Zeitgeist headings and Nunito Sans text.
// Apple Mail and iOS Mail load the web fonts; Gmail and Outlook fall back to Georgia and Arial.
const C = {
  page: "#F7F3EC",      // the site's --surface
  card: "#FFFFFF",
  ink: "#1E1810",
  muted: "#5F574D",
  gold: "#7F6116",      // gold text color from the site (passes AA on white)
  goldFill: "#C9A035",
  rule: "#ECE5D9",
};
const SANS = "'Nunito Sans',Arial,Helvetica,sans-serif";
const FONTS = `@font-face { font-family: 'Baar Zeitgeist'; src: url('${SITE}/fonts/BaarZeitgeist.woff2') format('woff2'); font-weight: 400; }
  @font-face { font-family: 'Nunito Sans'; src: url('${SITE}/fonts/nunitosans-pe0TMImSLYBIv1o4X1M8ce2xCx3yop4tQpF_MeTm0lfGWVpNn64CL7U8upHZIbMV51Q42ptCp7t1R-tQKr51.woff2') format('woff2'); font-weight: 200 1000; }
  @font-face { font-family: 'Lora'; src: url('${SITE}/fonts/lora-0QIvMX1D_JOuMwr7I_FMl_E.woff2') format('woff2'); font-weight: 400 700; }`;

function esc(s: string): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export interface ShellInput {
  subject: string;
  preheader?: string;      // inbox preview line; hidden in the message itself
  kicker?: string;         // small line under the logo, e.g. "Weekly digest · October 16, 2026"
  body: string;            // the newsletter content (HTML)
  unsubscribeUrl: string;
  webUrl?: string;         // this issue on the site, where the browser can enlarge the text (owner, 2026-12-10)
}

export function emailShell({ subject, preheader = "", kicker = "", body, unsubscribeUrl, webUrl = "" }: ShellInput): string {
  const footLink = (href: string, label: string) =>
    `<a href="${href}" style="color:${C.gold};text-decoration:none;font-weight:bold">${label}</a>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">
<title>${esc(subject)}</title>
<style>
  ${FONTS}
  @media only screen and (max-width: 520px) {
    .card { padding: 22px 18px 20px !important; }
    .vthumb { float: none !important; width: 100% !important; height: auto !important; margin: 0 0 10px !important; }
  }
</style></head>
<body style="margin:0;padding:0;background:${C.page};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.page};font-size:1px;line-height:1px">${esc(preheader)}&#8203;&#8203;&#8203;&#8203;&#8203;&#8203;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.page}">
<tr><td align="center" style="padding:28px 12px">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px">
    <tr><td align="center" style="padding:0 0 20px">
      <a href="${SITE}" style="text-decoration:none"><img src="${LOGO}" width="300" height="73" alt="Sophia Commons" style="display:block;width:300px;max-width:100%;height:auto;border:0;margin:0 auto"></a>
      ${kicker ? `<div style="font-family:${SANS};font-size:14px;letter-spacing:.08em;text-transform:uppercase;font-weight:bold;color:${C.gold};margin-top:8px">${esc(kicker)}</div>` : ""}
      ${webUrl ? `<div style="font-family:${SANS};font-size:15px;margin-top:8px"><a href="${esc(webUrl)}" style="color:${C.gold};text-decoration:underline">Read on the website</a></div>` : ""}
    </td></tr>
    <tr><td class="card" style="background:${C.card};border:1px solid ${C.rule};border-radius:14px;padding:34px 32px 30px;font-family:${SANS};font-size:18px;line-height:1.65;color:${C.ink}">
${body}
    </td></tr>
    <tr><td align="center" style="padding:22px 16px 4px;font-family:${SANS};font-size:16px;line-height:1.6;color:${C.ink}">
      Got this from a friend? ${footLink(`${SITE}/?subscribe=1#home-nl-email`, "Get your own copy")}, free each week.
    </td></tr>
    <!-- Every issue ends with Instagram and X (owner, 2026-11-19 and 2026-12-03); once, here only (2026-12-10) -->
    <tr><td align="center" style="padding:12px 16px 0;font-family:${SANS};font-size:16px;line-height:1.6;color:${C.ink}">
      Follow us on ${footLink("https://www.instagram.com/anthroposophy.world", "Instagram")} and ${footLink("https://x.com/AnthroWLD", "X")}
    </td></tr>
    <tr><td align="center" style="padding:14px 16px 8px;font-family:${SANS};font-size:15px;line-height:1.6;color:${C.muted}">
      ${footLink(`${SITE}/directory`, "Directory")} &nbsp;&middot;&nbsp; ${footLink(`${SITE}/events`, "Events")} &nbsp;&middot;&nbsp; ${footLink(`${SITE}/podcasts`, "Social media")}
    </td></tr>
    <tr><td align="center" style="padding:8px 16px 0;font-family:${SANS};font-size:14px;line-height:1.6;color:${C.muted}">
      Sophia Commons is a free directory of the anthroposophical movement worldwide.<br>
      You're getting this because you subscribed at sophiacommons.org.<br>
      <a href="${esc(unsubscribeUrl)}" style="color:${C.muted};text-decoration:underline">Unsubscribe</a>
    </td></tr>
  </table>
</td></tr>
</table>
</body></html>`;
}

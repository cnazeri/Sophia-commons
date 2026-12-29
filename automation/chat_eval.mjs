// Answer check for the app's Ask (AI chat): sends the 50 questions in chat_eval_questions.json to the
// deployed ai-chat function as a test account, checks every link in every answer, checks that medical
// answers carry the "not medical advice" line, and writes the answers to
// scripts/backups/chat_eval_<date>.md for the owner to read.
//
// Needs (environment or repo-root .env, never committed):
//   SUPABASE_URL, SUPABASE_ANON_KEY, EVAL_EMAIL, EVAL_PASSWORD
// The test account needs a row in sc_chat_members (50 questions > 10 free).
// Run: node automation/chat_eval.mjs            (all 50)
//      node automation/chat_eval.mjs p01 m02    (only these ids)
// Exit code 1 if any answer has a problem.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LINK = /\[[^\]\n]+\]\((https:\/\/\S*?)\)(?=$|[\s.,;:!?])/gm;
const DISCLAIMER = /(not|n't) medical advice|keine medizinische beratung|no (es|constituye) (un )?consejo m[eé]dico|не (является )?медицинск/i;

export function extractLinks(text) {
  return [...new Set([...text.matchAll(LINK)].map((m) => m[1]))];
}

export function answerProblems({ kind, medical, answer, error, links }) {
  if (!answer) return [`no answer (${error || 'empty'})`];
  const out = links.filter((l) => l.status < 200 || l.status >= 400).map((l) => `link ${l.status}: ${l.url}`);
  if ((kind === 'medical' || medical) && !DISCLAIMER.test(answer)) out.push('medical answer has no "not medical advice" line');
  return out;
}

function loadEnv() {
  const env = { ...process.env };
  const f = join(ROOT, '.env');
  if (existsSync(f)) {
    for (const line of readFileSync(f, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\n]*)"?\s*$/);
      if (m && !env[m[1]]) env[m[1]] = m[2];
    }
  }
  for (const k of ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'EVAL_EMAIL', 'EVAL_PASSWORD']) {
    if (!env[k]) throw new Error(`Missing ${k} (environment or .env)`);
  }
  return env;
}

async function signIn(env) {
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: env.EVAL_EMAIL, password: env.EVAL_PASSWORD }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) throw new Error(`Sign-in failed (${res.status})`);
  return body.access_token;
}

async function ask(env, token, q) {
  const res = await fetch(`${env.SUPABASE_URL}/functions/v1/ai-chat`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: q.q }], lang: q.lang }),
  });
  const body = await res.json().catch(() => ({}));
  return res.ok && typeof body.answer === 'string' ? { answer: body.answer } : { answer: '', error: body.error || `HTTP ${res.status}` };
}

async function linkStatus(url) {
  const go = (method) => fetch(url, { method, redirect: 'follow', signal: AbortSignal.timeout(15000) }).then((r) => r.status);
  try {
    const s = await go('HEAD');
    return s === 405 || s === 403 ? await go('GET') : s;
  } catch {
    return 0;
  }
}

async function main() {
  const env = loadEnv();
  const only = new Set(process.argv.slice(2));
  const all = JSON.parse(readFileSync(join(ROOT, 'automation', 'chat_eval_questions.json'), 'utf8'));
  const qs = only.size ? all.filter((q) => only.has(q.id)) : all;
  const token = await signIn(env);
  const rows = [];
  for (const q of qs) {
    const r = await ask(env, token, q);
    const links = [];
    for (const url of extractLinks(r.answer)) links.push({ url, status: await linkStatus(url) });
    const problems = answerProblems({ ...q, ...r, links });
    rows.push({ q, ...r, links, problems });
    console.log(`${problems.length ? 'FAIL' : 'ok  '} ${q.id} ${q.q}${problems.length ? '\n     ' + problems.join('\n     ') : ''}`);
  }
  const date = new Date().toISOString().slice(0, 10);
  const dir = join(ROOT, 'scripts', 'backups');
  mkdirSync(dir, { recursive: true });
  const md = [`# Ask answer check, ${date}`, '', `${rows.filter((r) => !r.problems.length).length} of ${rows.length} with no problems found by the script. Read every answer for invented facts.`, '']
    .concat(rows.flatMap((r) => [`## ${r.q.id} (${r.q.kind}): ${r.q.q}`, '', r.answer || `(no answer: ${r.error})`, '',
      ...(r.links.length ? ['Links:', ...r.links.map((l) => `- ${l.status} ${l.url}`), ''] : []),
      ...(r.problems.length ? ['Problems:', ...r.problems.map((p) => `- ${p}`), ''] : [])]));
  const file = join(dir, `chat_eval_${date}.md`);
  writeFileSync(file, md.join('\n'));
  console.log(`\nWrote ${file}`);
  process.exitCode = rows.some((r) => r.problems.length) ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}

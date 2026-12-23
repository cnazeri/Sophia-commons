// Ask (AI chat in the Sophia Commons app, design 2026-12-09): practical questions about
// anthroposophical life, answered by Claude from the site's own public MCP tools
// (https://sophiacommons.org/mcp: directory, events, videos, Rudolf Steiner's works), with links.
// Free accounts get 10 questions in total, paid accounts 100 a month (sc_chat_take).
// Questions and answers are not stored. Adapted from SpiritualScience.app's chat function.
//
// Deploy: supabase functions deploy ai-chat
// Secrets: ANTHROPIC_API_KEY; CHAT_PAYWALL=1 once the paywall is on (off = everyone gets the paid allowance)
import { createClient } from 'npm:@supabase/supabase-js@2';

import { cleanMessages, systemPrompt } from './logic.ts';
import { type Reply, runChat } from './loop.ts';

const MODEL = 'claude-sonnet-5-5';
const SOPHIA_MCP = 'https://sophiacommons.org/mcp?src=app-chat';
const REFUSED = 'I can not help with that one. Ask me about places, events, doctors or books.';

type Tool = { name: string; description: string; input_schema: Record<string, unknown> };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// ── The site's MCP server (stateless Streamable HTTP, JSON-RPC) ─────────────────────────────
async function mcp(method: string, params: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch(SOPHIA_MCP, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: crypto.randomUUID(), method, params }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`MCP ${res.status}`);
  const text = await res.text();
  // A server may answer as an event stream: take the data line.
  const json = text.trimStart().startsWith('{') ? text : (text.split('\n').find((l) => l.startsWith('data:')) ?? '').slice(5);
  const msg = JSON.parse(json) as { result?: Record<string, unknown>; error?: { message?: string } };
  if (msg.error) throw new Error(msg.error.message ?? 'MCP error');
  return msg.result ?? {};
}

let tools: Tool[] | null = null;
async function getTools(): Promise<Tool[]> {
  if (tools) return tools;
  const r = await mcp('tools/list', {}); // throws when the site is down: the question is refunded
  const list = (r.tools as { name: string; description?: string; inputSchema?: Record<string, unknown> }[]) ?? [];
  if (!list.length) throw new Error('no tools');
  tools = list.map((t) => ({ name: t.name, description: (t.description ?? '').slice(0, 1000), input_schema: t.inputSchema ?? { type: 'object', properties: {} } }));
  return tools;
}

async function runTool(name: string, input: Record<string, unknown>): Promise<string> {
  try {
    const r = await mcp('tools/call', { name, arguments: input });
    const content = (r.content as { type: string; text?: string }[] | undefined) ?? [];
    return content.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('\n').slice(0, 8000) || 'No results.';
  } catch (e) {
    return JSON.stringify({ error: `The directory could not be reached (${e instanceof Error ? e.message : 'error'}). Say so and suggest trying again later.` });
  }
}

// Sonnet 5.5 thinks by default and that counts toward max_tokens; for a chat the docs suggest the lowest
// thinking setting (between_tools) and medium effort. The tools list is the same on every round.
async function claude(messages: unknown[], toolList: Tool[], key: string, system: string): Promise<Reply> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL, max_tokens: 3000, system, tools: toolList, messages,
      thinking: { type: 'between_tools' }, output_config: { effort: 'medium' },
    }),
    signal: AbortSignal.timeout(40000),
  });
  if (!res.ok) throw new Error(`Claude ${res.status}`);
  return (await res.json()) as Reply;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply(405, { error: 'bad_request' });

  const key = Deno.env.get('ANTHROPIC_API_KEY');
  const url = Deno.env.get('SUPABASE_URL');
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!key || !url || !service) return reply(503, { error: 'unavailable' });

  const db = createClient(url, service, { auth: { persistSession: false } });
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: who } = await db.auth.getUser(jwt);
  const uid = who?.user?.id;
  if (!uid) return reply(401, { error: 'signin' });

  let body: { messages?: unknown; lang?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'bad_request' });
  }
  const history = cleanMessages(body.messages);
  if (!history) return reply(400, { error: 'bad_request' });
  const lang = typeof body.lang === 'string' ? body.lang : '';

  const paywall = Deno.env.get('CHAT_PAYWALL') === '1';
  const { data: left, error: takeErr } = await db.rpc('sc_chat_take', { uid, paywall });
  if (takeErr) return reply(502, { error: 'unavailable' });
  if (left === -1) {
    const { data: member } = await db.rpc('sc_chat_is_member', { uid });
    return reply(429, { error: 'limit', member: !paywall || Boolean(member) });
  }

  const system = systemPrompt(new Date().toISOString().slice(0, 10), lang);
  let toolList: Tool[];
  try {
    toolList = await getTools();
  } catch {
    await db.rpc('sc_chat_refund', { uid });
    return reply(502, { error: 'unavailable' });
  }
  const out = await runChat(history, {
    claude: (messages) => claude(messages, toolList, key, system),
    tool: runTool,
    now: Date.now,
  });
  if (out.kind === 'answer') return reply(200, { answer: out.text, left });
  // Not answered: the question does not count.
  await db.rpc('sc_chat_refund', { uid });
  if (out.kind === 'refusal') return reply(200, { answer: REFUSED, left: left + 1 });
  return reply(502, { error: 'unavailable' });
});

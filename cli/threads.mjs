#!/usr/bin/env node
/**
 * Zero-dependency headless terminal UI for Threads.
 * Runs the EXACT same shared core modules (config, crypto, chain, sync, domain, engine)
 * as the browser PWA — zero duplicated logic, zero local server required.
 *
 * Usage:
 *   node cli/threads.mjs                        (interactive live-sync REPL)
 *   node cli/threads.mjs --offline              (interactive offline mode)
 *   node cli/threads.mjs id | ls | new | dm | group | send | show | verify | sync | ...
 */
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { createHeadlessApp, submitSupportFeedback, publishThreadToBrowse } from './core-loader.mjs';

const USE_COLOR = Boolean(process.stdout.isTTY && !process.env.NO_COLOR);
const col = (code, s) => (USE_COLOR ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const dim = (s) => col('2', s);
const bold = (s) => col('1', s);
const green = (s) => col('32', s);
const cyan = (s) => col('36', s);
const yellow = (s) => col('33', s);
const red = (s) => col('31', s);

function parseFlags(rawArgs) {
  const opts = {
    dataDir: process.env.THREADS_DATA_DIR || path.join(os.homedir(), '.threads'),
    relayUrl: '',
    offline: false,
    help: false,
    verifiable: false,
    merge: false,
    prompt: false,
    title: '',
    url: '',
    allowThreads: process.env.THREADS_ALLOW_THREADS || '',
    once: false,
    interval: 3,
    timeout: 0,
    kind: 'message',
    agent: false,
    name: '',
    worksFor: process.env.THREADS_WORKS_FOR || '',
    ownerId: '',
    requestedBy: '',
    mentionsOnly: false,
    mention: '',
    replyTo: '',
    start: '',
    category: '',
    topic: '',
    location: '',
    confirm: false,
  };
  const rest = [];
  for (let i = 0; i < rawArgs.length; i += 1) {
    const a = rawArgs[i];
    if (a === '--data' && i + 1 < rawArgs.length) {
      opts.dataDir = rawArgs[++i];
    } else if (a.startsWith('--data=')) {
      opts.dataDir = a.slice('--data='.length);
    } else if (a === '--relay' && i + 1 < rawArgs.length) {
      opts.relayUrl = rawArgs[++i];
    } else if (a.startsWith('--relay=')) {
      opts.relayUrl = a.slice('--relay='.length);
    } else if (a === '--title' && i + 1 < rawArgs.length) {
      opts.title = rawArgs[++i];
    } else if (a.startsWith('--title=')) {
      opts.title = a.slice('--title='.length);
    } else if (a === '--url' && i + 1 < rawArgs.length) {
      opts.url = rawArgs[++i];
    } else if (a.startsWith('--url=')) {
      opts.url = a.slice('--url='.length);
    } else if (a === '--allow-threads' && i + 1 < rawArgs.length) {
      opts.allowThreads = rawArgs[++i];
    } else if (a.startsWith('--allow-threads=')) {
      opts.allowThreads = a.slice('--allow-threads='.length);
    } else if (a === '--interval' && i + 1 < rawArgs.length) {
      opts.interval = Math.max(1, Number(rawArgs[++i]) || 3);
    } else if (a.startsWith('--interval=')) {
      opts.interval = Math.max(1, Number(a.slice('--interval='.length)) || 3);
    } else if (a === '--timeout' && i + 1 < rawArgs.length) {
      opts.timeout = Math.max(0, Number(rawArgs[++i]) || 0);
    } else if (a.startsWith('--timeout=')) {
      opts.timeout = Math.max(0, Number(a.slice('--timeout='.length)) || 0);
    } else if (a === '--kind' && i + 1 < rawArgs.length) {
      opts.kind = String(rawArgs[++i] || 'message').trim().toLowerCase();
    } else if (a.startsWith('--kind=')) {
      opts.kind = a.slice('--kind='.length).trim().toLowerCase();
    } else if (a === '--once') {
      opts.once = true;
    } else if (a === '--agent') {
      opts.agent = true;
    } else if (a === '--name' && i + 1 < rawArgs.length) {
      opts.name = rawArgs[++i];
    } else if (a.startsWith('--name=')) {
      opts.name = a.slice('--name='.length);
    } else if (a === '--works-for' && i + 1 < rawArgs.length) {
      opts.worksFor = rawArgs[++i];
    } else if (a.startsWith('--works-for=')) {
      opts.worksFor = a.slice('--works-for='.length);
    } else if (a === '--owner-id' && i + 1 < rawArgs.length) {
      opts.ownerId = rawArgs[++i];
    } else if (a.startsWith('--owner-id=')) {
      opts.ownerId = a.slice('--owner-id='.length);
    } else if (a === '--requested-by' && i + 1 < rawArgs.length) {
      opts.requestedBy = rawArgs[++i];
    } else if (a.startsWith('--requested-by=')) {
      opts.requestedBy = a.slice('--requested-by='.length);
    } else if (a === '--mentions-only') {
      opts.mentionsOnly = true;
    } else if (a === '--mention' && i + 1 < rawArgs.length) {
      opts.mention = rawArgs[++i];
    } else if (a.startsWith('--mention=')) {
      opts.mention = a.slice('--mention='.length);
    } else if (a === '--reply-to' && i + 1 < rawArgs.length) {
      opts.replyTo = rawArgs[++i];
    } else if (a.startsWith('--reply-to=')) {
      opts.replyTo = a.slice('--reply-to='.length);
    } else if (a === '--start' && i + 1 < rawArgs.length) {
      opts.start = rawArgs[++i];
    } else if (a.startsWith('--start=')) {
      opts.start = a.slice('--start='.length);
    } else if (a === '--category' && i + 1 < rawArgs.length) {
      opts.category = rawArgs[++i];
    } else if (a.startsWith('--category=')) {
      opts.category = a.slice('--category='.length);
    } else if (a === '--topic' && i + 1 < rawArgs.length) {
      opts.topic = rawArgs[++i];
    } else if (a.startsWith('--topic=')) {
      opts.topic = a.slice('--topic='.length);
    } else if (a === '--location' && i + 1 < rawArgs.length) {
      opts.location = rawArgs[++i];
    } else if (a.startsWith('--location=')) {
      opts.location = a.slice('--location='.length);
    } else if (a === '--confirm') {
      opts.confirm = true;
    } else if (a === '--merge') {
      opts.merge = true;
    } else if (a === '--prompt') {
      opts.prompt = true;
    } else if (a === '--offline') {
      opts.offline = true;
    } else if (a === '-v' || a === '--verifiable') {
      opts.verifiable = true;
    } else if (a === '--json') {
      opts.json = true;
    } else if (a === '-h' || a === '--help') {
      opts.help = true;
    } else {
      rest.push(a);
    }
  }
  return { opts, rest };
}

function printHelp() {
  console.log(`${bold('Threads Terminal Client')} ${dim('(headless, zero dependencies)')}

${bold('Flags:')}
  --data <dir>         Data directory (default: ~/.threads or $THREADS_DATA_DIR)
  --relay <url>        Custom zero-knowledge relay URL
  --offline            Disable network sync completely
  --allow-threads <c>  Restrict agent scope to comma-separated thread IDs/titles
  --agent              Set identity role to "AI Agent" (shows signed 🤖 AI badge)
  --json               Print machine-readable JSON output
  -h, --help           Show this help

${bold('One-shot commands:')}
  id                              Show Public ID, name, role, and relay info
  assistant init --name <N> --works-for <Owner> [--owner-id <id>] [--start <ctx>]
                                  Configure an AI Assistant profile (works for X)
  assistant link [--start <ctx>]  Print shareable #dm=<fp>&start=<ctx> deep-link
  feedback <feature|bug> <text>   Send E2EE feature request or bug report to Support
  browse check <num|id>           Score aid request draft for donor trust (EN/AR)
  browse publish <num|id> --confirm [--category c] [--topic t] [--location "..."]
                                  Publish confirmed thread to public Browse board
  describe                        Show live THREADS_CAPABILITIES manifest
  spec [--prompt [topic]] [--json] Print The Node Language v1.3 spec or AI prompt
  name <displayName> [role]       Set display name and optional role
  ls [query]                      List threads
  new <title> [--verifiable|-v]   Create a thread
  dm <publicId> [name]            Open or create an E2EE 1-on-1 contact thread
  group <name> <fp1,fp2,...>      Create an E2EE invite-only group thread
  send <num|id> <text...> [--kind k] Send a message, poll, decision, or ledger node
  show <num|id> [limit]           Show messages in a thread
  search <query> [--json]         Search threads/nodes by text, #tag, or [[wiki]]
  summary <num|id> [--json]       Show compact summary (headings, tags, polls, ledger)
  watch [num|id] [--once] [--json] Stream new replies & poll votes as NDJSON
  share-md <file.md> [--title]    Turn a Markdown report + local assets into a link
  verify <num|id>                 Verify hash chain & signatures of a thread
  sync                            Run one live sync pull and exit
  block <publicId> [name]         Block a contact
  unblock <publicId>              Unblock a contact
  blocked                         List blocked contacts
  workspace validate <file.json>        Validate schema, JS, media, TeX & design lints
  workspace import <file.json> [--merge] Import (or merge/update) a workspace bundle
  workspace sync <file.json>            Alias for workspace import --merge
  workspace export [outFile]            Export workspace threads, notebooks & pollResults
  workspace share [refs...] [--title]   Publish threads as one encrypted #workspace= link
  media add <filePath> [--json]   Store a local file offline & print markdown tag
  course import-md <dir|files...> [--title "..."] [--merge] [--json]
                                  Lint & push .node.md chapter files into a Course thread
  course import <file.json>       Import a threads-course-v1 JSON course pack
  course export <num|id> [out]    Export a thread as threads-course-v1 JSON

${bold('Interactive mode (no subcommand):')}
  Type any message to send to the active thread, or use slash commands:
  /help  /id  /name  /ls  /use  /show  /new  /rename  /pin  /mute  /delete-thread
  /dm  /group  /members  /remove  /leave  /edit  /star  /del
  /poll  /vote  /quorum  /ledger  /fund  /verify  /join  /link
  /block  /unblock  /blocked  /sync  /quit
`);
}

function parseFpList(raw) {
  return Array.from(
    new Set(
      String(raw || '')
        .toLowerCase()
        .match(/[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}/g) || []
    )
  );
}

async function main() {
  const { opts, rest } = parseFlags(process.argv.slice(2));
  if (opts.help || rest[0] === 'help') {
    printHelp();
    process.exit(0);
  }

  let rl = null;
  let printAsync = (line) => console.log(line);

  const app = await createHeadlessApp({
    dataDir: opts.dataDir,
    relayUrl: opts.relayUrl,
    offline: opts.offline,
    onEvent: (ev) => {
      if (!ev || !ev.type) return;
      if (ev.type === 'storageError') {
        printAsync(red(`! ${ev.message}`));
      } else if (ev.type === 'rekeyUpdated' && ev.thread) {
        printAsync(cyan(`🔐 Group "${ev.thread.title}" encryption key updated`));
      } else if (ev.type === 'incomingDm' && ev.thread) {
        const who = ev.isGroup
          ? `group "${ev.thread.title}"`
          : (ev.thread.contactMeta && ev.thread.contactMeta.name) || 'Contact';
        printAsync(green(`💬 New ${ev.isGroup ? 'invite to' : 'message from'} ${who}`));
      } else if (ev.type === 'introListed') {
        printAsync(green(`✓ Profile verified & listed by ${ev.coordinatorName}`));
      } else if (ev.type === 'syncComplete' && Array.isArray(ev.replies)) {
        for (const r of ev.replies) {
          const title = app.domain.getThreadDisplayTitle(r.thread);
          const last = r.addedMsgs[r.addedMsgs.length - 1];
          const preview = last ? app.domain.getMessagePreviewText(last) : 'New message';
          const who = last && last.author ? last.author.name : title;
          printAsync(green(`← [${title}] ${who}: ${preview}`));
        }
      } else if (ev.type === 'syncError' && !ev.silent) {
        printAsync(red(`! Sync error: ${ev.message}`));
      }
    },
  });

  const { engine, domain, chain, sync, storage } = app;
  const allowThreads = domain.parseAllowThreadsList(opts.allowThreads);

  if (opts.agent) {
    const cur = await engine.ensureIdentity();
    if (!cur.role) {
      await engine.setIdentityProfile({
        displayName: cur.nameConfirmed ? cur.displayName : '',
        role: 'AI Agent',
      });
      app.identity = await engine.ensureIdentity();
    }
  }

  function getSortedThreads(query = '') {
    const scoped = (engine.getState().threads || []).filter(
      (t) => t && domain.isThreadAllowedForScope(t, allowThreads)
    );
    return domain.getSortedFilteredThreads(scoped, query);
  }

  function resolveThreadRef(ref) {
    const raw = String(ref || '').trim();
    if (!raw) return null;
    const sorted = getSortedThreads('');
    if (/^\d+$/.test(raw)) {
      const idx = parseInt(raw, 10) - 1;
      return sorted[idx] || null;
    }
    const lower = raw.toLowerCase();
    return (
      sorted.find((t) => t.id === raw) ||
      sorted.find((t) => String(t.id).toLowerCase().startsWith(lower)) ||
      null
    );
  }

  function getActiveThread() {
    return engine.getThread(engine.getState().activeThreadId);
  }

  function enrichAttachments(msg) {
    return (Array.isArray(msg && msg.attachments) ? msg.attachments : []).map((att) => {
      const fp = att && att.id && storage.getMediaFilePath ? storage.getMediaFilePath(att.id) : null;
      return {
        id: att.id,
        name: att.name || '',
        mime: att.mime || '',
        kind: att.kind || 'file',
        size: Number(att.size) || 0,
        ...(fp && fp.exists ? { localPath: fp.path } : {}),
      };
    });
  }

  function printIdentity() {
    const id = app.identity;
    const latest = engine.getState();
    const relayLabel = app.relayUrl ? app.relayUrl : 'disabled (--offline)';
    console.log(`${bold('Public ID:')} ${cyan(id.fingerprint)}`);
    console.log(`${bold('Name:')}      ${id.nameConfirmed ? id.displayName : dim('(unset — use /name)')}`);
    if (id.role) console.log(`${bold('Role:')}      ${id.role}`);
    console.log(`${bold('Data Dir:')}  ${storage.dataDir}`);
    console.log(`${bold('Relay:')}     ${relayLabel}`);
    console.log(`${bold('Threads:')}   ${latest.threads.length}`);
  }

  function printThreadList(query = '') {
    const list = getSortedThreads(query);
    if (list.length === 0) {
      console.log(dim(query ? `No threads matching "${query}".` : 'No threads yet. Use /new, /dm, or /group.'));
      return;
    }
    const activeId = engine.getState().activeThreadId;
    list.forEach((th, idx) => {
      const mark = th.id === activeId ? green('*') : ' ';
      const title = domain.getThreadDisplayTitle(th);
      const scope = domain.getThreadScopeInfo(th);
      const last = th.messages[th.messages.length - 1];
      const preview = domain.getMessagePreviewText(last).slice(0, 60);
      const time = domain.formatListTime(last ? last.createdAt : th.createdAt);
      const flags = [];
      if (th.verifiable) flags.push('chain');
      if (th.pinned) flags.push('PIN');
      if (th.muted) flags.push('MUTE');
      if (engine.isThreadBlocked(th)) flags.push('BLOCKED');
      if (th.unreadCount > 0) flags.push(`+${th.unreadCount}`);
      const flagStr = flags.length ? ` ${yellow(`[${flags.join(' ')}]`)}` : '';
      console.log(
        `${mark} ${bold(String(idx + 1).padStart(2))}. ${title} ${dim(`(${scope.cls.replace('is-', '')})`)}${flagStr} ${dim(time)}\n      ${dim(preview)}`
      );
    });
  }

  function resolveMessage(thread, ref) {
    const raw = String(ref || '').trim().replace(/^#/, '');
    if (!raw || !thread) return null;
    const msgs = thread.verifiable && chain.resolveRevisions
      ? chain.resolveRevisions(thread.messages)
      : thread.messages;
    if (/^\d+$/.test(raw)) {
      const num = parseInt(raw, 10);
      return (
        msgs.find((m) => m.index === num) ||
        msgs[num - 1] ||
        null
      );
    }
    return msgs.find((m) => m.id === raw || String(m.id).startsWith(raw)) || null;
  }

  function printMessages(thread, limit = 20) {
    if (!thread) {
      console.log(dim('No active thread.'));
      return;
    }
    const title = domain.getThreadDisplayTitle(thread);
    console.log(`\n${bold(title)} ${dim(`(${thread.id.slice(0, 8)}${thread.verifiable ? ' · verifiable' : ''})`)}`);
    const display = thread.verifiable && chain.resolveRevisions
      ? chain.resolveRevisions(thread.messages)
      : thread.messages;
    if (display.length === 0) {
      console.log(dim('  (no messages yet)'));
      return;
    }
    const starred = new Set(Array.isArray(thread.starredIds) ? thread.starredIds : []);
    const slice = limit > 0 ? display.slice(-limit) : display;
    if (display.length > slice.length) {
      console.log(dim(`  ... (${display.length - slice.length} earlier messages hidden)`));
    }
    slice.forEach((m, i) => {
      const num = m.index || display.length - slice.length + i + 1;
      const time = domain.formatTime(m.createdAt);
      const star = starred.has(m.id) ? yellow(' ★') : '';
      const author = m.author ? `${m.author.name}` : '';
      const edited = m.editedAt ? dim(' (edited)') : '';
      let badge = '';
      if (m.kind === 'ledger' && m.ledger) {
        const sign = m.ledger.direction === 'out' ? '-' : '+';
        badge = ` ${m.ledger.direction === 'out' ? red(`[${sign}${m.ledger.amount} ${m.ledger.currency}]`) : green(`[${sign}${m.ledger.amount} ${m.ledger.currency}]`)}`;
      } else if (m.kind === 'poll') {
        badge = ` ${cyan('[POLL]')}`;
      } else if (m.kind === 'decision') {
        badge = ` ${yellow('[DECISION]')}`;
      } else if (m.kind === 'system') {
        badge = ` ${dim('[SYSTEM]')}`;
      }
      const rawBody =
        m.kind === 'poll' && chain.parsePollConfig
          ? chain.parsePollConfig(m.text || '').promptText
          : m.text || '';
      const body = domain.formatMessageForTerminal ? domain.formatMessageForTerminal(rawBody) : rawBody;
      console.log(`  ${dim(`#${num} ${time}`)}${author ? ` ${bold(author)}` : ''}${badge}${star}${edited}`);
      if (body) console.log(`    ${body.replace(/\n/g, '\n    ')}`);
      if (m.attachments && m.attachments.length) {
        console.log(dim(`    [${m.attachments.length} attachment(s): ${m.attachments.map((a) => a.name).join(', ')}]`));
      }
      if (thread.verifiable && m.kind === 'poll' && chain.computeVoteSummary) {
        const vs = chain.computeVoteSummary(m, thread.quorumSize || 0);
        if (vs.isYesNoAbstain) {
          console.log(dim(`    Votes: Yes=${vs.yes} No=${vs.no} Abstain=${vs.abstain}${vs.quorumSize ? ` (Quorum ${vs.total}/${vs.quorumSize}${vs.quorumMet ? ' ✓' : ''})` : ''}`));
        } else {
          const tally = vs.counts.map((c) => `${c.label}: ${c.count}`).join(' | ');
          console.log(dim(`    Votes: ${tally}${vs.quorumSize ? ` (Quorum ${vs.total}/${vs.quorumSize}${vs.quorumMet ? ' ✓' : ''})` : ''}`));
        }
      }
    });
    console.log('');
  }

  async function printVerify(thread) {
    if (!thread) {
      console.log(red('Thread not found.'));
      return false;
    }
    if (!thread.verifiable) {
      console.log(yellow('Plain local thread (not hash-chained).'));
      return true;
    }
    const res = await chain.verifyThreadChain(thread);
    if (res.valid) {
      console.log(green(`✓ Chain verified (${res.checkedNodes} node(s), tip: ${res.tipHash.slice(0, 14)}…)`));
      return true;
    }
    console.log(red(`✗ Chain verification FAILED: ${res.reason || 'invalid'}`));
    return false;
  }

  function printBlocked() {
    const list = engine.getBlockedContacts();
    if (list.length === 0) {
      console.log(dim('No blocked contacts.'));
      return;
    }
    for (const b of list) {
      console.log(`  - ${b.name || b.fp} ${dim(`(${b.fp})`)}`);
    }
  }

  function printFund(thread) {
    if (!thread || !thread.verifiable) {
      console.log(yellow('Fund summary is available on verifiable threads.'));
      return;
    }
    const summary = chain.computeLedgerSummary(thread);
    if (summary.length === 0) {
      console.log(dim('No ledger entries yet. Use /ledger <in|out> <amount> <currency> [note].'));
      return;
    }
    for (const s of summary) {
      console.log(
        `  ${bold(s.currency)}: ${green(`+${domain.formatFundNum(s.totalIn)}`)} / ${red(`−${domain.formatFundNum(s.totalOut)}`)} = ${bold(domain.formatFundNum(s.balance))}`
      );
    }
  }

  async function importWorkspaceIntoEngine(parsed) {
    const idMap = {};
    const entryByNewId = new Map();
    if (Array.isArray(parsed.bundle.media) && parsed.bundle.media.length > 0) {
      for (const item of parsed.bundle.media) {
        const newId = domain.createId();
        idMap[item.id] = newId;
        const meta = {
          id: newId,
          name: item.name,
          mime: item.mime,
          size: item.size,
          kind: item.kind,
          inline: true,
        };
        const bytes = Buffer.from(item.base64, 'base64');
        const blob = new Blob([bytes], { type: item.mime });
        await storage.saveMedia(meta, blob);
        entryByNewId.set(newId, { meta, blob });
      }
    }
    const rewriteRef = (s) =>
      Object.keys(idMap).length > 0 ? domain.rewriteMediaReferences(s, idMap) : s;

    const created = [];
    const roleMap = {};
    for (const spec of parsed.bundle.threads) {
      const th = await engine.createThread({
        title: spec.title,
        verifiable: Boolean(spec.verifiable),
        color: spec.color || parsed.bundle.color,
      });
      if (spec.avatar) th.avatar = spec.avatar;
      if (spec.pinned) th.pinned = true;
      if (spec.isBroadcast) th.isBroadcast = true;
      if (spec.collabMode) th.collabMode = spec.collabMode;
      for (const m of spec.messages || []) {
        const text = rewriteRef(m.text);
        const refIds = domain.extractReferencedMediaIds(text);
        const attachmentEntries = refIds.map((id) => entryByNewId.get(id)).filter(Boolean);
        await engine.sendMessage(th.id, {
          text,
          kind: m.kind || 'message',
          attachmentEntries,
          ...(m.kind === 'ledger' && m.ledger ? { ledger: m.ledger } : {}),
        });
      }
      if (spec.notebook) {
        const st = engine.getState();
        if (!st.studyAnnotations || typeof st.studyAnnotations !== 'object') {
          st.studyAnnotations = {};
        }
        const now = Date.now();
        const tabs = (Array.isArray(spec.notebook.tabs) ? spec.notebook.tabs : []).map((t, idx) => ({
          id: `tab-${domain.createId().slice(0, 12)}`,
          title: String(t.title || `Note ${idx + 1}`).slice(0, 40),
          content: rewriteRef(String(t.content || '').slice(0, 60000)),
          updatedAt: now,
        }));
        const colorLabels = domain.sanitizeStudyHighlightLabels(spec.notebook.colorLabels);
        st.studyAnnotations[th.id] = {
          ...(st.studyAnnotations[th.id] || {}),
          __sheet__: {
            sheet: rewriteRef(String(spec.notebook.cheatsheet || '').slice(0, 60000)),
            ...(tabs.length > 0 ? { tabs } : {}),
            ...(Object.keys(colorLabels).length > 0 ? { colorLabels } : {}),
            updatedAt: now,
          },
        };
      }
      if (spec.role) roleMap[spec.role] = th.id;
      created.push({ id: th.id, title: th.title, ...(spec.role ? { role: spec.role } : {}) });
    }
    await engine.persistState();
    return { created, roleMap };
  }

  // ---------- One-Shot Subcommand Mode ----------
  if (rest.length > 0) {
    const cmd = rest[0].toLowerCase();
    const args = rest.slice(1);
    let exitCode = 0;

    if (cmd === 'id') {
      if (opts.json) {
        console.log(JSON.stringify({
          fingerprint: app.identity.fingerprint,
          displayName: app.identity.nameConfirmed ? app.identity.displayName : '',
          role: app.identity.role || '',
          dataDir: storage.dataDir,
          relayUrl: app.relayUrl || '',
          threadCount: engine.getState().threads.length,
        }, null, 2));
      } else {
        printIdentity();
      }
    } else if (cmd === 'assistant') {
      const sub = (args[0] || '').toLowerCase();
      if (sub === 'link') {
        const ident = await engine.ensureIdentity();
        const startLink = domain.buildDmDeepLink(opts.url || 'https://max-dtu.github.io/threads/', {
          fp: ident.fingerprint,
          name: ident.nameConfirmed ? ident.displayName : 'AI Assistant',
          start: opts.start || args.slice(1).join(' ').trim(),
        });
        const out = { ok: true, fingerprint: ident.fingerprint, displayName: ident.displayName, role: ident.role || '', startLink };
        if (opts.json) console.log(JSON.stringify(out, null, 2));
        else console.log(cyan(startLink));
      } else if (sub !== 'init') {
        const msg = 'Usage: assistant <init --name <Name> --works-for <Owner> [--owner-id <id>] [--start <ctx>] | link [--start <ctx>]> [--json]';
        if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
        else console.error(msg);
        exitCode = 1;
      } else {
        const cur = await engine.ensureIdentity();
        const displayName = String(opts.name || args[1] || (cur.nameConfirmed ? cur.displayName : 'AI Assistant')).trim();
        const worksFor = String(opts.worksFor || '').trim();
        const role = domain.formatAiAssistantRole(worksFor);
        const ident = await engine.setIdentityProfile({ displayName, role });
        app.identity = ident;
        let ownerThreadId = null;
        if (opts.ownerId) {
          const ownerFp = domain.normalizeFp(opts.ownerId);
          if (!ownerFp) {
            const msg = 'Invalid --owner-id (expected xxxx-xxxx-xxxx).';
            if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
            else console.error(red(msg));
            exitCode = 1;
          } else {
            const ownerRes = await engine.openOrCreateContact(ownerFp, worksFor || 'Owner');
            if (!ownerRes || !ownerRes.thread) {
              const msg = (ownerRes && ownerRes.error) || 'Could not create owner contact.';
              if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
              else console.error(red(msg));
              exitCode = 1;
            } else {
              ownerThreadId = ownerRes.thread.id;
            }
          }
        }
        if (exitCode === 0) {
          const startLink = domain.buildDmDeepLink(opts.url || 'https://max-dtu.github.io/threads/', {
            fp: ident.fingerprint,
            name: ident.displayName,
            start: opts.start || '',
          });
          const out = {
            ok: true,
            fingerprint: ident.fingerprint,
            displayName: ident.displayName,
            role: ident.role,
            worksFor,
            startLink,
            ...(ownerThreadId ? { ownerThreadId } : {}),
          };
          if (opts.json) console.log(JSON.stringify(out, null, 2));
          else console.log(green(`✓ Assistant ready: ${ident.displayName} (${ident.role}) · ID: ${ident.fingerprint}\n  ${cyan(startLink)}`));
        }
      }
    } else if (cmd === 'feedback') {
      const rawKind = (args[0] || '').toLowerCase();
      const kind = rawKind === 'bug' ? 'bug' : (rawKind === 'feature' ? 'feature' : '');
      const summary = args.slice(1).join(' ').trim();
      if (!kind || !summary) {
        const msg = 'Usage: feedback <feature|bug> <summary...> [--requested-by <Owner>] [--json]';
        if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
        else console.error(msg);
        exitCode = 1;
      } else {
        const res = await submitSupportFeedback(app, { kind, summary, requestedBy: opts.requestedBy });
        if (opts.json) {
          console.log(JSON.stringify(res, null, 2));
        } else if (res.ok) {
          console.log(green(`✓ ${kind === 'feature' ? 'Feature request' : 'Bug report'} queued to Threads Support (${res.targetFp})${res.offline ? ' [offline]' : ''}`));
        } else {
          console.error(red(res.error || 'Could not submit feedback.'));
          exitCode = 1;
        }
      }
    } else if (cmd === 'browse') {
      const sub = (args[0] || '').toLowerCase();
      const th = resolveThreadRef(args[1]);
      if ((sub !== 'check' && sub !== 'publish') || !th) {
        const msg = 'Usage: browse <check <num|id> | publish <num|id> --confirm [--category course|equipment|family_essentials|skills|other] [--location "..."]> [--json]';
        if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
        else console.error(msg);
        exitCode = 1;
      } else if (sub === 'check') {
        const firstMsg = (th.messages || []).find((m) => m && m.kind !== 'system' && m.kind !== 'revision' && String(m.text || '').trim());
        const firstText = firstMsg ? String(firstMsg.text).trim() : '';
        const trust = domain.evaluateAidRequestTrust(firstText, {
          category: opts.category || th.listingCategory || 'equipment',
          fallbackTitle: th.title,
          locationOverride: opts.location || '',
        });
        if (opts.json) {
          console.log(JSON.stringify({ ok: true, threadId: th.id, ...trust }, null, 2));
        } else {
          console.log(`${bold('Donor Trust Score')}: ${green(`${trust.trustScore}/100`)} ${dim(`(${trust.readyToPublish ? 'ready' : 'needs more details'})`)}`);
          for (const m of trust.missingTrustBoosters) {
            console.log(yellow(`  - Missing ${m.label}: ${m.promptEn}`));
          }
        }
      } else {
        const res = await publishThreadToBrowse(app, th, {
          category: opts.category || th.listingCategory || 'equipment',
          courseTopic: opts.topic || 'learning',
          locationOverride: opts.location || '',
          baseAppUrl: opts.url || 'https://max-dtu.github.io/threads/',
          ownerConfirmed: Boolean(opts.confirm),
        });
        if (opts.json) {
          console.log(JSON.stringify(res, null, 2));
        } else if (res.ok) {
          console.log(green(`✓ Published to Browse (${res.browseUrl})${res.offline ? ' [offline]' : ''}`));
        } else {
          console.error(red(res.error || res.prompt || 'Could not publish listing.'));
        }
        if (!res.ok) exitCode = 1;
      }
    } else if (cmd === 'describe') {
      if (opts.json) {
        console.log(JSON.stringify(domain.THREADS_CAPABILITIES, null, 2));
      } else {
        const c = domain.THREADS_CAPABILITIES;
        console.log(`${bold('Threads Capabilities')} v${c.version}`);
        console.log(`  Workspace format: ${cyan(c.workspaceFormat)} (legacy: ${c.legacyCourseFormat})`);
        console.log(`  Limits:           up to ${c.limits.maxThreadsPerBundle} threads, ${c.limits.maxMessagesPerThread} nodes/thread`);
        console.log(`  Node kinds:       ${c.nodeKinds.join(', ')}`);
        console.log(`  Slash commands:   ${c.slashCommands.map((s) => `/${s}`).join(' ')}`);
        console.log(`  Safety:           ${c.safetyBoundary}`);
      }
    } else if (cmd === 'name') {
      const displayName = args[0] || '';
      const role = args.slice(1).join(' ');
      if (!displayName) {
        console.error('Usage: name <displayName> [role]');
        exitCode = 1;
      } else {
        app.identity = await engine.setIdentityProfile({ displayName, role });
        console.log(green(`✓ Updated profile: ${app.identity.displayName}${app.identity.role ? ` (${app.identity.role})` : ''}`));
      }
    } else if (cmd === 'ls') {
      if (opts.json) {
        const list = getSortedThreads(args.join(' ')).map((th) => ({
          id: th.id,
          title: th.title,
          color: th.color || null,
          avatar: th.avatar || null,
          pinned: Boolean(th.pinned),
          verifiable: Boolean(th.verifiable),
          isBroadcast: Boolean(th.isBroadcast),
          collabMode: th.collabMode || '',
          messageCount: Array.isArray(th.messages) ? th.messages.length : 0,
          updatedAt: Number(th.updatedAt) || 0,
        }));
        console.log(JSON.stringify({ threads: list }, null, 2));
      } else {
        printThreadList(args.join(' '));
      }
    } else if (cmd === 'new') {
      const title = args.join(' ').trim();
      if (!title) {
        if (opts.json) console.log(JSON.stringify({ ok: false, error: 'Usage: new <title> [--verifiable|-v]' }));
        else console.error('Usage: new <title> [--verifiable|-v]');
        exitCode = 1;
      } else {
        const th = await engine.createThread({ title, verifiable: opts.verifiable });
        if (opts.json) {
          console.log(JSON.stringify({ ok: true, id: th.id, title: th.title, verifiable: Boolean(th.verifiable) }, null, 2));
        } else {
          console.log(green(`✓ Created ${th.verifiable ? 'verifiable ' : ''}thread "${th.title}" (${th.id.slice(0, 8)})`));
        }
      }
    } else if (cmd === 'dm') {
      const res = await engine.openOrCreateContact(args[0], args.slice(1).join(' ') || 'Contact');
      if (res.error) {
        console.error(red(res.error));
        exitCode = 1;
      } else {
        console.log(green(`✓ ${res.created ? 'Created' : 'Opened'} DM "${domain.getThreadDisplayTitle(res.thread)}" (${res.thread.id.slice(0, 8)})`));
      }
    } else if (cmd === 'group') {
      const name = args[0];
      const fps = parseFpList(args.slice(1).join(','));
      if (!name) {
        console.error('Usage: group <name> <fp1,fp2,...>');
        exitCode = 1;
      } else {
        const th = await engine.createGroup(name, fps);
        console.log(green(`✓ Created group "${th.title}" (${th.id.slice(0, 8)}) with ${fps.length} invite(s)`));
      }
    } else if (cmd === 'send') {
      const th = resolveThreadRef(args[0]);
      const rawText = args.slice(1).join(' ').trim();
      if (!th || !rawText) {
        if (opts.json) console.log(JSON.stringify({ ok: false, error: 'Usage: send <num|id> <text...> [--kind message|poll|decision] [--reply-to <nodeId>]' }));
        else console.error('Usage: send <num|id> <text...> [--kind message|poll|decision] [--reply-to <nodeId>]');
        exitCode = 1;
      } else {
        const text = opts.replyTo && domain.formatReplyDirective
          ? domain.formatReplyDirective(opts.replyTo, rawText)
          : rawText;
        const kind = ['message', 'poll', 'decision'].includes(opts.kind) ? opts.kind : 'message';
        const res = await engine.sendMessage(th.id, { text, kind });
        if (res && res.blocked) {
          if (opts.json) console.log(JSON.stringify({ ok: false, error: 'Contact is blocked' }));
          else console.error(red('Contact is blocked. Unblock first.'));
          exitCode = 1;
        } else if (res && res.routedToInbox) {
          if (opts.json) console.log(JSON.stringify({ ok: true, routedToInbox: true }));
          else console.log(green('✓ Sent privately to creator Donor Inbox'));
        } else if (opts.json) {
          console.log(JSON.stringify({ ok: true, threadId: th.id, kind, messageId: res && res.message ? res.message.id : null }));
        } else {
          console.log(green(`✓ Sent to "${domain.getThreadDisplayTitle(th)}"`));
        }
      }
    } else if (cmd === 'search') {
      const query = args.join(' ').trim();
      if (!query) {
        const msg = 'Usage: search <query> [--json]';
        if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
        else console.error(msg);
        exitCode = 1;
      } else {
        const resolveMsgs = (th) => (th.verifiable && chain.resolveRevisions ? chain.resolveRevisions(th.messages) : th.messages);
        const res = domain.searchWorkspace(engine.getState().threads || [], query, {
          resolveMessages: resolveMsgs,
          allowThreads,
        });
        if (opts.json) {
          console.log(JSON.stringify({ ok: true, ...res }, null, 2));
        } else if (res.results.length === 0) {
          console.log(dim(`No matches for "${query}".`));
        } else {
          console.log(green(`${res.totalMatches} match(es) for "${query}":`));
          for (const r of res.results) {
            console.log(`  [${cyan(r.threadTitle)}] ${r.snippet}`);
          }
        }
      }
    } else if (cmd === 'summary') {
      const th = resolveThreadRef(args[0]);
      if (!th) {
        const msg = 'Thread not found (or outside --allow-threads scope).';
        if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
        else console.error(red(msg));
        exitCode = 1;
      } else {
        const resolveMsgs = (t) => (t.verifiable && chain.resolveRevisions ? chain.resolveRevisions(t.messages) : t.messages);
        const st = engine.getState();
        const summary = domain.buildThreadSummary(th, st.studyAnnotations || {}, {
          resolveMessages: resolveMsgs,
          computeVoteSummary: (m, q) => chain.computeVoteSummary(m, q),
          computeLedgerSummary: (t) => chain.computeLedgerSummary(t),
        });
        if (opts.json) {
          console.log(JSON.stringify({ ok: true, summary }, null, 2));
        } else {
          console.log(`${bold(summary.title)} ${dim(`(${summary.type}, ${summary.messageCount} nodes)`)}`);
          if (summary.tags.length > 0) console.log(`  Tags: ${cyan(summary.tags.join(' '))}`);
          if (summary.headings.length > 0) console.log(`  Headings: ${summary.headings.slice(0, 6).map((h) => h.title).join(' · ')}`);
          if (summary.polls.length > 0) console.log(`  Polls: ${summary.polls.length}`);
          if (summary.decisions.length > 0) console.log(`  Decisions: ${summary.decisions.length}`);
        }
      }
    } else if (cmd === 'share-md') {
      const filePath = args[0];
      if (!filePath) {
        const msg = 'Usage: share-md <file.md> [--title "..."] [--url "..."] [--offline] [--json]';
        if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
        else console.error(msg);
        exitCode = 1;
      } else {
        try {
          const fs = await import('node:fs');
          const resolvedFile = path.resolve(filePath);
          const baseDir = path.dirname(resolvedFile);
          let md = fs.readFileSync(resolvedFile, 'utf8');
          const maxBytes = domain.THREADS_CAPABILITIES.limits.maxMediaBytes;
          const mediaItems = [];
          const seenPaths = new Map();
          const linkRe = /(!?\[[^\]]*\])\(([^)\s]+)\)/g;
          const replacements = [];
          let lm;
          while ((lm = linkRe.exec(md)) !== null) {
            const target = lm[2];
            if (/^(?:https?:|data:|media:|#|mailto:)/i.test(target)) continue;
            const localPath = path.resolve(baseDir, target);
            if (!fs.existsSync(localPath) || !fs.statSync(localPath).isFile()) continue;
            const name = path.basename(localPath);
            const mime = domain.inferMimeFromFilename(name);
            if (!domain.isAllowedWorkspaceMediaMime(mime)) continue;
            let mediaId = seenPaths.get(localPath);
            if (!mediaId) {
              const buf = fs.readFileSync(localPath);
              if (buf.length > 0 && buf.length <= maxBytes) {
                mediaId = `mdasset${mediaItems.length + 1}`;
                seenPaths.set(localPath, mediaId);
                mediaItems.push({ id: mediaId, name, mime, base64: buf.toString('base64') });
              }
            }
            if (mediaId) {
              replacements.push({ from: lm[0], to: `${lm[1]}(media:${mediaId})` });
            }
          }
          for (const rep of replacements) {
            md = md.replace(rep.from, rep.to);
          }
          const ws = domain.buildWorkspaceFromMarkdown(md, {
            title: opts.title || '',
            fileName: resolvedFile,
            type: 'broadcast',
            media: mediaItems,
          });
          const ident = await engine.ensureIdentity();
          const parsed = domain.parseWorkspaceBundleJson(ws, {
            fallbackInstructor: (ident && ident.name) || '',
            instructorFp: (ident && ident.fingerprint) || '',
          });
          if (!parsed.ok) throw new Error(parsed.error);
          const { created } = await importWorkspaceIntoEngine(parsed);
          const tid = created[0].id;
          if (opts.offline || !app.relayUrl) {
            const res = {
              ok: true,
              offline: true,
              threadId: tid,
              title: parsed.bundle.title,
              mediaCount: mediaItems.length,
            };
            if (opts.json) console.log(JSON.stringify(res, null, 2));
            else console.log(green(`✓ Imported "${res.title}" locally (${res.mediaCount} asset(s); offline mode — no relay link generated)`));
          } else {
            const st = engine.getState();
            const th = (st.threads || []).find((t) => t && t.id === tid);
            const shared = await sync.publishWorkspaceShareLink({
              baseAppUrl: String(opts.url || 'https://max-dtu.github.io/threads/').trim(),
              relayUrl: app.relayUrl,
              title: parsed.bundle.title,
              threads: [th],
              studyAnnotationsMap: st.studyAnnotations || {},
              ownerFp: app.identity.fingerprint,
            });
            await engine.persistState();
            const res = { ...shared, threadId: tid, mediaCount: mediaItems.length };
            if (opts.json) console.log(JSON.stringify(res, null, 2));
            else {
              console.log(green(`✓ Published "${res.title}" (${res.mediaCount} asset(s))`));
              console.log(`  ${cyan(res.url)}`);
            }
          }
        } catch (err) {
          const msg = err && err.message ? err.message : String(err);
          if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
          else console.error(red(msg));
          exitCode = 1;
        }
      }
    } else if (cmd === 'watch') {
      if (opts.offline || !app.relayUrl) {
        const msg = 'Watch mode requires relay sync (remove --offline or pass --relay <url>).';
        if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
        else console.error(red(msg));
        exitCode = 1;
      } else {
        const target = args[0] ? resolveThreadRef(args[0]) : null;
        if (args[0] && !target) {
          const msg = 'Thread not found (or outside --allow-threads scope).';
          if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
          else console.error(red(msg));
          exitCode = 1;
        } else {
          const getTargets = () =>
            target
              ? [engine.getThread(target.id)].filter(Boolean)
              : getSortedThreads('');
          const seenMsgIds = new Map();
          const seenPollTotals = new Map();
          for (const th of getTargets()) {
            seenMsgIds.set(th.id, new Set((th.messages || []).filter(Boolean).map((m) => m.id)));
            for (const m of th.messages || []) {
              if (m && m.kind === 'poll' && chain.computeVoteSummary) {
                const vs = chain.computeVoteSummary(m, th.quorumSize || 0);
                seenPollTotals.set(m.id, Number(vs.total) || 0);
              }
            }
          }
          const startedAt = Date.now();
          const intervalMs = Math.max(1000, Math.round((Number(opts.interval) || 3) * 1000));
          const timeoutMs = opts.timeout > 0 ? Math.round(opts.timeout * 1000) : 0;
          let gotEvent = false;
          while (true) {
            await new Promise((r) => setTimeout(r, intervalMs));
            await engine.syncPullAll({ silent: true });
            const emitted = [];
            for (const th of getTargets()) {
              let known = seenMsgIds.get(th.id);
              if (!known) {
                known = new Set();
                seenMsgIds.set(th.id, known);
              }
              for (const m of th.messages || []) {
                if (!m || !m.id) continue;
                if (!known.has(m.id)) {
                  known.add(m.id);
                  const myFp = String((app.identity && app.identity.fingerprint) || '').toLowerCase();
                  const authorFp = String((m.author && m.author.fingerprint) || '').toLowerCase();
                  const mentionHandles = [
                    ...(opts.mention ? String(opts.mention).split(',') : []),
                    app.identity && app.identity.nameConfirmed ? app.identity.displayName : '',
                    app.identity && app.identity.fingerprint ? app.identity.fingerprint : '',
                  ].filter(Boolean);
                  const skipMention = Boolean(
                    opts.mentionsOnly && ((myFp && authorFp && authorFp === myFp) || !domain.matchesMention(m.text || '', mentionHandles))
                  );
                  if (!skipMention) {
                    const atts = enrichAttachments(m);
                    emitted.push({
                      event: 'message',
                      threadId: th.id,
                      threadTitle: domain.getThreadDisplayTitle(th),
                      messageId: m.id,
                      kind: m.kind || 'message',
                      text: m.text || '',
                      author: m.author ? { name: m.author.name, role: m.author.role || '', fingerprint: m.author.fingerprint } : null,
                      ...(atts.length > 0 ? { attachments: atts } : {}),
                      createdAt: Number(m.createdAt) || 0,
                    });
                  }
                }
                if (m.kind === 'poll' && chain.computeVoteSummary) {
                  const vs = chain.computeVoteSummary(m, th.quorumSize || 0);
                  const total = Number(vs.total) || 0;
                  const prev = seenPollTotals.has(m.id) ? seenPollTotals.get(m.id) : 0;
                  if (total > prev) {
                    seenPollTotals.set(m.id, total);
                    emitted.push({
                      event: 'poll_vote',
                      threadId: th.id,
                      threadTitle: domain.getThreadDisplayTitle(th),
                      messageId: m.id,
                      total,
                      counts: vs.counts.map((c) => ({ label: c.label, count: c.count, pct: c.pct })),
                    });
                  }
                }
              }
            }
            for (const ev of emitted) {
              gotEvent = true;
              console.log(opts.json ? JSON.stringify(ev) : green(`[${ev.event}] ${ev.threadTitle}: ${ev.text || `poll total=${ev.total}`}`));
            }
            if (opts.once && gotEvent) break;
            if (timeoutMs > 0 && Date.now() - startedAt >= timeoutMs) {
              if (!gotEvent) exitCode = 1;
              break;
            }
          }
        }
      }
    } else if (cmd === 'show') {
      const th = resolveThreadRef(args[0]);
      if (!th) {
        if (opts.json) console.log(JSON.stringify({ ok: false, error: 'Thread not found (or outside --allow-threads scope).' }));
        else console.error(red('Thread not found.'));
        exitCode = 1;
      } else if (opts.json) {
        const limit = args[1] ? parseInt(args[1], 10) : 20;
        const resolved = th.verifiable && chain.resolveRevisions ? chain.resolveRevisions(th.messages || []) : (th.messages || []);
        const msgs = resolved.filter((m) => m && m.kind !== 'revision').slice(-limit).map((m) => {
          const atts = enrichAttachments(m);
          return {
            id: m.id,
            kind: m.kind || 'message',
            text: m.text || '',
            createdAt: Number(m.createdAt) || 0,
            author: m.author ? { name: m.author.name, role: m.author.role || '', fingerprint: m.author.fingerprint } : null,
            ...(atts.length > 0 ? { attachments: atts } : {}),
          };
        });
        console.log(JSON.stringify({ ok: true, id: th.id, title: domain.getThreadDisplayTitle(th), messages: msgs }, null, 2));
      } else {
        printMessages(th, args[1] ? parseInt(args[1], 10) : 20);
      }
    } else if (cmd === 'verify') {
      const th = resolveThreadRef(args[0]);
      const ok = await printVerify(th);
      if (!ok) exitCode = 1;
    } else if (cmd === 'sync') {
      if (opts.offline) {
        console.log(yellow('Offline mode enabled — sync skipped.'));
      } else {
        await engine.syncPullAll({ silent: false });
        console.log(green('✓ Sync complete.'));
      }
    } else if (cmd === 'block') {
      const res = await engine.blockContact(args[0], args.slice(1).join(' '));
      if (!res) {
        console.error('Usage: block <publicId> [name]');
        exitCode = 1;
      } else {
        console.log(green(`✓ Blocked ${res.name} (${res.fp})`));
      }
    } else if (cmd === 'unblock') {
      const res = await engine.unblockContact(args[0]);
      if (!res) {
        console.error('Usage: unblock <publicId>');
        exitCode = 1;
      } else {
        console.log(green(`✓ Unblocked ${res.name} (${res.fp})`));
      }
    } else if (cmd === 'media') {
      const sub = (args[0] || '').toLowerCase();
      const filePath = args[1];
      if (sub !== 'add' || !filePath) {
        const msg = 'Usage: media add <filePath> [--json]';
        if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
        else console.error(msg);
        exitCode = 1;
      } else {
        try {
          const fs = await import('node:fs');
          const resolved = path.resolve(filePath);
          const buf = fs.readFileSync(resolved);
          const maxBytes = domain.THREADS_CAPABILITIES.limits.maxMediaBytes;
          if (!buf.length || buf.length > maxBytes) {
            throw new Error(`File size must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MB`);
          }
          const name = path.basename(resolved).replace(/[\u0000-\u001f\u007f\[\]]/g, '').trim().slice(0, 120) || 'file';
          const mime = domain.inferMimeFromFilename(name);
          if (!domain.isAllowedWorkspaceMediaMime(mime)) {
            throw new Error(`Unsupported or disallowed file type for "${name}" (SVG/HTML blocked)`);
          }
          const mediaId = domain.createId();
          const kind = domain.classifyMediaByNameOrMime(name, mime, { defaultEmbed: false });
          const meta = { id: mediaId, name, mime, size: buf.length, kind, inline: true };
          await storage.saveMedia(meta, new Blob([buf], { type: mime }));
          const markdown = domain.formatInlineMediaMarkdown(name, mediaId, { mediaType: kind });
          const res = { ok: true, mediaId, name, mime, size: buf.length, kind, markdown };
          if (opts.json) console.log(JSON.stringify(res, null, 2));
          else console.log(green(`✓ Saved ${name} → ${markdown}`));
        } catch (err) {
          const msg = err && err.message ? err.message : String(err);
          if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
          else console.error(red(msg));
          exitCode = 1;
        }
      }
    } else if (cmd === 'blocked') {
      printBlocked();
    } else if (cmd === 'spec') {
      const nl = domain && domain.NODE_LANGUAGE_SPEC ? domain : null;
      const specObj = nl ? nl.NODE_LANGUAGE_SPEC : null;
      const topic = args.join(' ').trim();
      const siteUrl = 'https://max-dtu.github.io/threads/';
      const markdown = nl && nl.buildNodeLanguageMarkdown ? nl.buildNodeLanguageMarkdown(siteUrl) : '';
      const prompt = nl && nl.buildNodeLanguagePrompt ? nl.buildNodeLanguagePrompt(topic, siteUrl) : '';
      if (opts.json) {
        console.log(JSON.stringify({
          name: (specObj && specObj.name) || 'The Node Language',
          version: (specObj && specObj.version) || '1.0',
          url: `${siteUrl}${(specObj && specObj.specFile) || 'node-lang.md'}`,
          spec: specObj,
          prompt,
          markdown,
        }, null, 2));
      } else if (opts.prompt) {
        console.log(prompt);
      } else {
        console.log(markdown);
      }
    } else if (cmd === 'workspace' || cmd === 'course') {
      const isCourse = cmd === 'course';
      const sub = (args[0] || '').toLowerCase();
      const readAndHydrateWorkspaceFile = async (filePath) => {
        const fs = await import('node:fs');
        const raw = fs.readFileSync(filePath, 'utf8');
        let inputBundle = raw;
        try {
          const maybeObj = JSON.parse(raw);
          if (maybeObj && Array.isArray(maybeObj.media)) {
            const baseDir = path.dirname(path.resolve(filePath));
            const maxBytes = domain.THREADS_CAPABILITIES.limits.maxMediaBytes;
            const hydratedMedia = [];
            for (const item of maybeObj.media) {
              if (item && typeof item === 'object' && item.path && !item.base64) {
                const mediaPath = path.resolve(baseDir, String(item.path));
                const buf = fs.readFileSync(mediaPath);
                if (buf.length > 0 && buf.length <= maxBytes) {
                  const fName = item.name || path.basename(mediaPath);
                  hydratedMedia.push({
                    ...item,
                    name: fName,
                    mime: item.mime || domain.inferMimeFromFilename(fName),
                    base64: buf.toString('base64'),
                  });
                }
              } else {
                hydratedMedia.push(item);
              }
            }
            inputBundle = { ...maybeObj, media: hydratedMedia };
          }
        } catch {
          // Fall back to validator/parser for fenced or invalid JSON error reporting
        }
        return inputBundle;
      };
      const resolveMsgs = (th) => (th.verifiable && chain.resolveRevisions ? chain.resolveRevisions(th.messages) : th.messages);

      if (sub === 'import-md') {
        const fs = await import('node:fs');
        const targets = args.slice(1);
        if (targets.length === 0) {
          const msg = `Usage: ${cmd} import-md <dir|file.node.md...> [--title "..."] [--merge] [--json]`;
          if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
          else console.error(msg);
          exitCode = 1;
        } else {
          const isMdFile = (name) => /\.(node\.)?(md|markdown)$/i.test(name) && !name.startsWith('.');
          const filePaths = [];
          let folderBaseName = '';
          for (const t of targets) {
            const abs = path.resolve(t);
            let st;
            try {
              st = fs.statSync(abs);
            } catch (err) {
              const msg = `Could not access "${t}": ${err && err.message ? err.message : err}`;
              if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
              else console.error(red(msg));
              exitCode = 1;
              break;
            }
            if (st.isDirectory()) {
              if (!folderBaseName) folderBaseName = path.basename(abs);
              const entries = fs.readdirSync(abs, { withFileTypes: true })
                .filter((d) => d.isFile() && isMdFile(d.name))
                .map((d) => d.name)
                .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
              for (const name of entries) filePaths.push(path.join(abs, name));
            } else if (st.isFile() && isMdFile(path.basename(abs))) {
              filePaths.push(abs);
            }
          }
          if (exitCode === 0 && filePaths.length === 0) {
            const msg = 'No .node.md / .md files found to import.';
            if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
            else console.error(red(msg));
            exitCode = 1;
          }
          if (exitCode === 0) {
            const chapters = [];
            const lintErrors = [];
            const lintWarnings = [];
            const nl = app.nodeLang;
            for (const fp of filePaths) {
              const raw = fs.readFileSync(fp, 'utf8').replace(/^\uFEFF/, '');
              if (!raw.trim()) continue;
              const relName = path.basename(fp);
              if (nl && typeof nl.lintNodeMarkdown === 'function') {
                const report = nl.lintNodeMarkdown(raw, { allowMediaRefs: false });
                for (const e of (report && report.errors) || []) {
                  lintErrors.push({ file: relName, line: e.line || 0, code: e.code || 'lint', message: e.message || String(e) });
                }
                for (const w of (report && report.warnings) || []) {
                  lintWarnings.push({ file: relName, line: w.line || 0, code: w.code || 'lint', message: w.message || String(w) });
                }
              }
              const hMatch = raw.match(/^#\s+(.+)$/m);
              chapters.push({
                file: relName,
                heading: hMatch ? hMatch[1].trim() : relName.replace(/\.(node\.)?(md|markdown)$/i, ''),
                text: raw.trim(),
              });
            }
            if (chapters.length === 0) {
              const msg = 'All matched .md files were empty.';
              if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
              else console.error(red(msg));
              exitCode = 1;
            } else if (lintErrors.length > 0) {
              if (opts.json) {
                console.log(JSON.stringify({ ok: false, error: 'Node Language lint errors found', lintErrors, lintWarnings }, null, 2));
              } else {
                console.error(red(`✗ ${lintErrors.length} lint error(s) — fix before importing:`));
                for (const e of lintErrors) console.error(red(`  ✗ ${e.file}${e.line ? `:${e.line}` : ''} [${e.code}] ${e.message}`));
              }
              exitCode = 1;
            } else {
              const courseTitle = (
                opts.title.trim() ||
                (folderBaseName ? folderBaseName.replace(/[-_]+/g, ' ').trim() : '') ||
                chapters[0].heading ||
                'Course'
              ).slice(0, 60);
              const titleKey = courseTitle.toLowerCase();
              const existingTh = opts.merge
                ? (engine.getState().threads || []).find(
                    (t) => t && !t.isStudyThread && String(t.title || '').trim().toLowerCase() === titleKey
                  )
                : null;
              if (existingTh) {
                existingTh.listingCategory = 'course';
                const currentNodes = resolveMsgs(existingTh).filter((m) => m && m.kind !== 'system');
                let revisedNodes = 0;
                let appendedNodes = 0;
                for (let i = 0; i < chapters.length; i += 1) {
                  if (i < currentNodes.length) {
                    if (String(currentNodes[i].text || '').trim() !== chapters[i].text) {
                      const eRes = await engine.editMessage(existingTh.id, currentNodes[i].id, chapters[i].text);
                      if (eRes && eRes.error) throw new Error(eRes.error);
                      revisedNodes += 1;
                    }
                  } else {
                    const sRes = await engine.sendMessage(existingTh.id, { text: chapters[i].text, kind: 'message' });
                    if (sRes && sRes.error) throw new Error(sRes.error);
                    appendedNodes += 1;
                  }
                }
                await engine.persistState();
                if (existingTh.sync && !existingTh.sync.readOnly && !opts.offline && sync && sync.pushThread) {
                  try { await sync.pushThread(existingTh); } catch { /* non-fatal */ }
                }
                const out = {
                  ok: true,
                  mode: 'merge',
                  threadId: existingTh.id,
                  title: existingTh.title,
                  chapterCount: chapters.length,
                  revisedNodes,
                  appendedNodes,
                  lintWarnings,
                };
                if (opts.json) console.log(JSON.stringify(out, null, 2));
                else console.log(green(`✓ Merged "${out.title}" (${revisedNodes} revised, +${appendedNodes} appended, ${chapters.length} chapters)`));
              } else {
                const th = await engine.createThread({ title: courseTitle, verifiable: true, color: '#6366f1' });
                th.listingCategory = 'course';
                for (const ch of chapters) {
                  const sRes = await engine.sendMessage(th.id, { text: ch.text, kind: 'message' });
                  if (sRes && sRes.error) throw new Error(sRes.error);
                }
                await engine.persistState();
                const out = {
                  ok: true,
                  mode: 'create',
                  threadId: th.id,
                  title: th.title,
                  chapterCount: chapters.length,
                  chapters: chapters.map((c) => ({ file: c.file, heading: c.heading })),
                  lintWarnings,
                };
                if (opts.json) console.log(JSON.stringify(out, null, 2));
                else console.log(green(`✓ Created Course "${out.title}" (${chapters.length} chapters, ID: ${th.id})`));
              }
            }
          }
        }
      } else if (sub === 'validate' && !isCourse) {
        const filePath = args[1];
        if (!filePath) {
          console.error('Usage: workspace validate <file.json> [--json]');
          exitCode = 1;
        } else {
          try {
            const inputBundle = await readAndHydrateWorkspaceFile(filePath);
            const ident = await engine.ensureIdentity();
            const res = domain.validateWorkspaceBundle(inputBundle, {
              fallbackInstructor: (ident && ident.name) || '',
              instructorFp: (ident && ident.fingerprint) || '',
            });
            const payload = {
              ok: res.ok,
              valid: res.valid,
              sourceFormat: res.sourceFormat || null,
              stats: res.stats || null,
              summary: res.summary || null,
              errors: res.errors || [],
              warnings: res.warnings || [],
            };
            if (opts.json) {
              console.log(JSON.stringify(payload, null, 2));
            } else if (!res.valid) {
              console.error(red(`✗ Invalid workspace (${res.errors.length} error(s), ${res.warnings.length} warning(s))`));
              for (const e of res.errors) console.error(red(`  ✗ [${e.code}] ${e.message}`));
              for (const w of res.warnings) console.error(yellow(`  ⚠ [${w.code}] ${w.message}`));
            } else {
              const s = res.summary;
              console.log(green(`✓ Valid "${s.title}" (${s.threadCount} threads, ${s.messageCount} nodes, ${res.warnings.length} warning(s))`));
              for (const w of res.warnings) console.log(yellow(`  ⚠ [${w.code}] ${w.message}`));
            }
            if (!res.valid) exitCode = 1;
          } catch (err) {
            const msg = `Could not read "${filePath}": ${err && err.message ? err.message : err}`;
            if (opts.json) console.log(JSON.stringify({ ok: false, valid: false, error: msg, errors: [{ code: 'read_error', message: msg }], warnings: [] }));
            else console.error(red(msg));
            exitCode = 1;
          }
        }
      } else if (sub === 'import' || (sub === 'sync' && !isCourse)) {
        const useMerge = sub === 'sync' || Boolean(opts.merge);
        const filePath = args[1];
        if (!filePath) {
          console.error(`Usage: ${cmd} ${sub} <file.json> [--merge] [--json]`);
          exitCode = 1;
        } else {
          let inputBundle = '';
          try {
            inputBundle = await readAndHydrateWorkspaceFile(filePath);
          } catch (err) {
            const msg = `Could not read "${filePath}": ${err && err.message ? err.message : err}`;
            if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
            else console.error(red(msg));
            exitCode = 1;
          }
          if (exitCode === 0) {
            const ident = await engine.ensureIdentity();
            const validation = domain.validateWorkspaceBundle(inputBundle, {
              fallbackInstructor: (ident && ident.name) || '',
              instructorFp: (ident && ident.fingerprint) || '',
            });
            if (!validation.bundle) {
              const errOut = { ok: false, error: validation.error, errors: validation.errors };
              if (opts.json) console.log(JSON.stringify(errOut));
              else console.error(red(validation.error));
              exitCode = 1;
            } else if (useMerge) {
              const st = engine.getState();
              const idMap = {};
              const entryByNewId = new Map();
              if (Array.isArray(validation.bundle.media) && validation.bundle.media.length > 0) {
                for (const item of validation.bundle.media) {
                  const newId = domain.createId();
                  idMap[item.id] = newId;
                  const meta = { id: newId, name: item.name, mime: item.mime, size: item.size, kind: item.kind, inline: true };
                  const bytes = Buffer.from(item.base64, 'base64');
                  const blob = new Blob([bytes], { type: item.mime });
                  await storage.saveMedia(meta, blob);
                  entryByNewId.set(newId, { meta, blob });
                }
              }
              const rewriteRef = (s) => (Object.keys(idMap).length > 0 ? domain.rewriteMediaReferences(s, idMap) : s);
              const rewriteNb = (nb) => (nb && Object.keys(idMap).length > 0
                ? { ...nb, cheatsheet: rewriteRef(nb.cheatsheet || ''), tabs: (Array.isArray(nb.tabs) ? nb.tabs : []).map((t) => ({ ...t, content: rewriteRef(t.content || '') })) }
                : nb);
              const plan = domain.planWorkspaceMerge(st.threads || [], validation.bundle, { resolveMessages: resolveMsgs });
              const touched = [];
              for (const act of plan.actions) {
                if (act.action === 'create') {
                  const { created } = await importWorkspaceIntoEngine({ bundle: { ...validation.bundle, threads: [act.spec], media: [] } });
                  for (const c of created) touched.push({ ...c, action: 'created' });
                } else if (act.action === 'update') {
                  const th = act.thread;
                  for (const op of act.ops || []) {
                    if (op.op === 'revise') {
                      await engine.editMessage(th.id, op.nodeId, rewriteRef(op.text));
                    } else if (op.op === 'append') {
                      const text = rewriteRef(op.message.text);
                      const refIds = domain.extractReferencedMediaIds(text);
                      const attachmentEntries = refIds.map((id) => entryByNewId.get(id)).filter(Boolean);
                      await engine.sendMessage(th.id, {
                        text,
                        kind: op.message.kind || 'message',
                        attachmentEntries,
                        ...(op.message.kind === 'ledger' && op.message.ledger ? { ledger: op.message.ledger } : {}),
                      });
                    }
                  }
                  if (act.spec.notebook) {
                    if (!st.studyAnnotations || typeof st.studyAnnotations !== 'object') st.studyAnnotations = {};
                    if (!st.studyAnnotations[th.id] || typeof st.studyAnnotations[th.id] !== 'object') st.studyAnnotations[th.id] = {};
                    st.studyAnnotations[th.id].__sheet__ = domain.mergeNotebookPatch(
                      st.studyAnnotations[th.id].__sheet__,
                      rewriteNb(act.spec.notebook)
                    );
                  }
                  touched.push({ id: th.id, title: th.title, action: 'updated' });
                }
              }
              await engine.persistState();
              const result = {
                ok: true,
                mode: 'merge',
                format: domain.WORKSPACE_BUNDLE_FORMAT,
                sourceFormat: validation.sourceFormat,
                title: validation.bundle.title,
                stats: validation.stats,
                summary: validation.summary,
                warnings: validation.warnings,
                merge: plan.counts,
                threadIds: touched.map((t) => t.id),
                threads: touched,
              };
              if (opts.json) {
                console.log(JSON.stringify(result, null, 2));
              } else {
                const c = plan.counts;
                console.log(green(`✓ Merged "${result.title}" (${c.updatedThreads} updated, ${c.createdThreads} new, +${c.appendedNodes} nodes, ${c.revisedNodes} revised)`));
              }
            } else {
              const { created, roleMap } = await importWorkspaceIntoEngine(validation);
              const result = isCourse && validation.sourceFormat === domain.COURSE_BUNDLE_FORMAT
                ? {
                    ok: true,
                    title: validation.bundle.title,
                    stats: validation.stats,
                    summary: validation.summary,
                    warnings: validation.warnings,
                    threads: {
                      announcements: roleMap.announcements || null,
                      lectures: roleMap.lectures || null,
                      qa: roleMap.qa || null,
                    },
                  }
                : {
                    ok: true,
                    mode: 'create',
                    format: domain.WORKSPACE_BUNDLE_FORMAT,
                    sourceFormat: validation.sourceFormat,
                    title: validation.bundle.title,
                    stats: validation.stats,
                    summary: validation.summary,
                    warnings: validation.warnings,
                    threadIds: created.map((c) => c.id),
                    threads: created,
                  };
              if (opts.json) {
                console.log(JSON.stringify(result, null, 2));
              } else if (validation.sourceFormat === domain.COURSE_BUNDLE_FORMAT) {
                console.log(green(`✓ Imported "${result.title}" (${result.stats.lectureCount} lectures, ${result.stats.labCount} labs)`));
              } else {
                console.log(green(`✓ Imported "${result.title}" (${result.stats.threadCount} threads, ${result.stats.messageCount} nodes)`));
              }
            }
          }
        }
      } else if (sub === 'export') {
        if (!isCourse) {
          const outPath = args[1];
          const st = engine.getState();
          const scopedList = (st.threads || []).filter((t) => t && domain.isThreadAllowedForScope(t, allowThreads));
          const bundle = domain.exportWorkspaceBundleFromThreads(scopedList, st.studyAnnotations || {}, {
            title: 'Threads Workspace',
            resolveMessages: resolveMsgs,
            computeVoteSummary: (m, q) => chain.computeVoteSummary(m, q),
          });
          const json = JSON.stringify(bundle, null, 2);
          if (outPath) {
            const fs = await import('node:fs');
            fs.writeFileSync(outPath, json, 'utf8');
            console.log(green(`✓ Exported ${bundle.threads.length} thread(s) to ${outPath}`));
          } else {
            console.log(json);
          }
        } else {
          const th = resolveThreadRef(args[1]);
          const outPath = args[2];
          if (!th) {
            console.error(red('Usage: course export <num|id> [outFile]'));
            exitCode = 1;
          } else {
            const st = engine.getState();
            const bundle = domain.exportCourseBundleFromThreads({
              title: th.title,
              color: th.color,
              lecturesThread: th,
              studyMap: st.studyAnnotations ? st.studyAnnotations[th.id] : null,
            });
            const json = JSON.stringify(bundle, null, 2);
            if (outPath) {
              const fs = await import('node:fs');
              fs.writeFileSync(outPath, json, 'utf8');
              console.log(green(`✓ Exported "${bundle.title}" to ${outPath}`));
            } else {
              console.log(json);
            }
          }
        }
      } else if (sub === 'share' && !isCourse) {
        if (opts.offline || !app.relayUrl) {
          const msg = 'Cannot share workspace while offline or without a relay URL (remove --offline or pass --relay <url>).';
          if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
          else console.error(red(msg));
          exitCode = 1;
        } else {
          try {
            const st = engine.getState();
            const refs = args.slice(1);
            const threads = refs.length > 0
              ? refs.map((r) => resolveThreadRef(r)).filter(Boolean)
              : (st.threads || []).filter((t) => t && !t.isContact && !t.contactMeta && domain.isThreadAllowedForScope(t, allowThreads));
            if (threads.length === 0) {
              throw new Error('No matching threads found to share.');
            }
            const baseAppUrl = String(opts.url || 'https://max-dtu.github.io/threads/').trim();
            const finalTitle = String(opts.title || (threads.length === 1 ? threads[0].title : 'Shared Workspace')).trim();
            const res = await sync.publishWorkspaceShareLink({
              baseAppUrl,
              relayUrl: app.relayUrl,
              title: finalTitle,
              threads,
              studyAnnotationsMap: st.studyAnnotations || {},
              ownerFp: app.identity.fingerprint,
            });
            await engine.persistState();
            if (opts.json) {
              console.log(JSON.stringify(res, null, 2));
            } else {
              console.log(green(`✓ Shared "${res.title}" (${res.threadCount} threads: ${res.liveCount} live, ${res.staticCount} static)`));
              console.log(`  ${cyan(res.url)}`);
            }
          } catch (err) {
            const msg = err && err.message ? err.message : String(err);
            if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }));
            else console.error(red(msg));
            exitCode = 1;
          }
        }
      } else {
        console.error(isCourse
          ? 'Usage: course <import <file.json> [--json] | export <num|id> [outFile]>'
          : 'Usage: workspace <validate <file.json> | import <file.json> [--merge] | sync <file.json> | export [outFile] | share [refs...] [--title "..."]>');
        exitCode = 1;
      }
    } else {
      console.error(red(`Unknown command: ${cmd}. Run with --help for usage.`));
      exitCode = 1;
    }
    process.exit(exitCode);
  }

  // ---------- Interactive REPL Mode ----------
  rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: Boolean(process.stdin.isTTY && process.stdout.isTTY),
  });

  const makePrompt = () => {
    const active = getActiveThread();
    const label = active ? domain.getThreadDisplayTitle(active).slice(0, 24) : 'threads';
    return `${cyan(label)}> `;
  };

  printAsync = (line) => {
    if (process.stdout.isTTY && rl) {
      readline.clearLine(process.stdout, 0);
      readline.cursorTo(process.stdout, 0);
      console.log(line);
      rl.prompt(true);
    } else {
      console.log(line);
    }
  };

  const askPassword = (isRetry) =>
    new Promise((resolve) => {
      rl.question(
        isRetry
          ? 'Incorrect password. Enter group password (blank cancels): '
          : 'This thread is password-protected. Enter group password (blank cancels): ',
        (ans) => resolve(ans === '' ? null : ans)
      );
    });

  console.log(`${bold('Threads Terminal')} ${dim('— shared headless engine, zero server needed')}`);
  printIdentity();
  console.log(dim('Type /help for commands, or type text to send to the active thread.\n'));

  if (!engine.getState().activeThreadId) {
    const first = getSortedThreads('')[0];
    if (first) engine.getState().activeThreadId = first.id;
  }

  let pollTimer = null;
  if (!opts.offline && app.relayUrl) {
    engine.syncPullAll({ silent: true });
    pollTimer = setInterval(() => {
      engine.syncPullAll({ silent: true });
    }, 3500);
  }

  const shutdown = () => {
    if (pollTimer) clearInterval(pollTimer);
    try {
      rl.close();
    } catch {
      // ignore
    }
    process.exit(0);
  };

  rl.on('SIGINT', shutdown);
  rl.on('close', () => {
    if (pollTimer) clearInterval(pollTimer);
    process.exit(0);
  });

  rl.setPrompt(makePrompt());
  rl.prompt();

  rl.on('line', async (rawLine) => {
    const line = String(rawLine || '').trim();
    if (!line) {
      rl.setPrompt(makePrompt());
      rl.prompt();
      return;
    }

    try {
      if (!line.startsWith('/')) {
        const active = getActiveThread();
        if (!active) {
          console.log(yellow('No active thread. Create one with /new <title> or open one with /dm <fp>.'));
        } else {
          const res = await engine.sendMessage(active.id, { text: line });
          if (res && res.blocked) {
            console.log(red('Contact is blocked. Use /unblock first.'));
          } else if (res && res.routedToInbox) {
            console.log(green('✓ Sent privately to creator Donor Inbox.'));
          } else if (res && res.message) {
            const num = res.message.index || active.messages.length;
            console.log(dim(`✓ #${num} sent`));
          }
        }
      } else {
        const sp = line.indexOf(' ');
        const cmd = (sp === -1 ? line.slice(1) : line.slice(1, sp)).toLowerCase();
        const argStr = sp === -1 ? '' : line.slice(sp + 1).trim();
        const parts = argStr ? argStr.split(/\s+/) : [];
        const active = getActiveThread();

        if (cmd === 'help' || cmd === '?') {
          printHelp();
        } else if (cmd === 'quit' || cmd === 'exit' || cmd === 'q') {
          shutdown();
          return;
        } else if (cmd === 'id') {
          printIdentity();
        } else if (cmd === 'name') {
          const [namePart, rolePart] = argStr.split('|').map((s) => (s || '').trim());
          if (!namePart) {
            console.log('Usage: /name <displayName> [| <role>]');
          } else {
            app.identity = await engine.setIdentityProfile({ displayName: namePart, role: rolePart || '' });
            console.log(green(`✓ Profile updated: ${app.identity.displayName}${app.identity.role ? ` (${app.identity.role})` : ''}`));
          }
        } else if (cmd === 'ls') {
          printThreadList(argStr);
        } else if (cmd === 'use') {
          const th = resolveThreadRef(argStr);
          if (!th) {
            console.log(red('Thread not found.'));
          } else {
            engine.getState().activeThreadId = th.id;
            th.unreadCount = 0;
            await engine.persistState();
            printMessages(th, 15);
          }
        } else if (cmd === 'show') {
          printMessages(active, parts[0] ? parseInt(parts[0], 10) : 20);
        } else if (cmd === 'new') {
          const parsedNew = parseFlags(parts);
          const title = parsedNew.rest.join(' ').trim();
          if (!title) {
            console.log('Usage: /new <title> [--verifiable|-v]');
          } else {
            const th = await engine.createThread({ title, verifiable: parsedNew.opts.verifiable });
            console.log(green(`✓ Created ${th.verifiable ? 'verifiable ' : ''}thread "${th.title}"`));
          }
        } else if (cmd === 'rename') {
          if (!active || !argStr) console.log('Usage: /rename <new title>');
          else {
            await engine.renameThread(active.id, { title: argStr });
            console.log(green('✓ Renamed.'));
          }
        } else if (cmd === 'pin') {
          if (!active) console.log(yellow('No active thread.'));
          else {
            const res = await engine.togglePinThread(active.id);
            console.log(green(res.pinned ? '✓ Pinned' : '✓ Unpinned'));
          }
        } else if (cmd === 'mute') {
          if (!active) console.log(yellow('No active thread.'));
          else {
            const res = await engine.toggleMuteThread(active.id);
            console.log(green(res.muted ? '🔕 Muted' : '🔔 Unmuted'));
          }
        } else if (cmd === 'delete-thread') {
          if (!active) console.log(yellow('No active thread.'));
          else {
            const title = active.title;
            await engine.deleteThread(active.id);
            console.log(green(`✓ Deleted "${title}"`));
          }
        } else if (cmd === 'dm') {
          const res = await engine.openOrCreateContact(parts[0], parts.slice(1).join(' ') || 'Contact');
          if (res.error) console.log(red(res.error));
          else {
            engine.getState().activeThreadId = res.thread.id;
            await engine.persistState();
            printMessages(res.thread, 15);
          }
        } else if (cmd === 'group') {
          const name = parts[0];
          const fps = parseFpList(parts.slice(1).join(','));
          if (!name) console.log('Usage: /group <name> <fp1,fp2,...>');
          else {
            const th = await engine.createGroup(name, fps);
            engine.getState().activeThreadId = th.id;
            await engine.persistState();
            console.log(green(`✓ Created group "${th.title}" (${fps.length} invited)`));
          }
        } else if (cmd === 'members') {
          if (!active) console.log(yellow('No active thread.'));
          else {
            const members = domain.collectThreadMembers(
              engine.getState().threads,
              active,
              app.identity.fingerprint,
              app.identity
            );
            if (members.length === 0) console.log(dim('No members.'));
            for (const m of members) {
              const tags = [];
              if (m.isOwner) tags.push('Owner');
              if (m.isMe) tags.push('You');
              console.log(`  - ${m.name} ${dim(`(${m.fp})`)}${tags.length ? ` ${cyan(`[${tags.join(', ')}]`)}` : ''}`);
            }
          }
        } else if (cmd === 'remove') {
          if (!active || !parts[0]) console.log('Usage: /remove <publicId>');
          else {
            const res = await engine.removeGroupMember(active.id, parts[0], parts.slice(1).join(' '));
            if (res) console.log(green(`✓ Removed ${res.label} & rotated group encryption key`));
          }
        } else if (cmd === 'leave') {
          if (!active) console.log(yellow('No active thread.'));
          else {
            const res = await engine.leaveGroup(active.id);
            if (res) console.log(green(`✓ Left "${res.leftTitle}"`));
          }
        } else if (cmd === 'edit') {
          const msg = resolveMessage(active, parts[0]);
          const newText = parts.slice(1).join(' ');
          if (!msg || !newText) console.log('Usage: /edit <#idx|msgId> <new text>');
          else {
            const res = await engine.editMessage(active.id, msg.id, newText);
            if (res.error) console.log(red(res.error));
            else console.log(green(active.verifiable ? '✓ Signed revision saved.' : '✓ Message updated.'));
          }
        } else if (cmd === 'star') {
          const msg = resolveMessage(active, parts[0]);
          if (!msg) console.log('Usage: /star <#idx|msgId>');
          else {
            const res = await engine.toggleStarMessage(active.id, msg.id);
            console.log(green(res.starred ? '★ Starred' : '☆ Unstarred'));
          }
        } else if (cmd === 'del') {
          const msg = resolveMessage(active, parts[0]);
          if (!msg) console.log('Usage: /del <#idx|msgId>');
          else if (active.verifiable) console.log(yellow('Verifiable records are append-only (use /edit to add a revision).'));
          else {
            await engine.deleteMessage(active.id, msg.id);
            console.log(green('✓ Message deleted.'));
          }
        } else if (cmd === 'poll') {
          if (!active || !active.verifiable) {
            console.log(yellow('Switch to a verifiable thread first (/new <title> -v).'));
          } else if (!argStr) {
            console.log('Usage: /poll <question> [| opt1, opt2, ...]');
          } else {
            const [qPart, optsPart] = argStr.split('|').map((s) => (s || '').trim());
            let pollText = qPart;
            if (optsPart) {
              const optsClean = optsPart.split(',').map((s) => s.trim()).filter(Boolean);
              if (optsClean.length >= 2) {
                pollText = `[vote-options:${optsClean.join('|')}]\n${qPart}`;
              }
            }
            const res = await engine.sendMessage(active.id, { kind: 'poll', text: pollText });
            if (res && res.message) console.log(green(`✓ Poll created (#${res.message.index})`));
          }
        } else if (cmd === 'vote') {
          const msg = resolveMessage(active, parts[0]);
          const choice = parts.slice(1).join(' ');
          if (!msg || !choice) console.log('Usage: /vote <#idx|msgId> <choice>');
          else {
            const res = await engine.castVote(active.id, msg.id, choice);
            console.log(res ? green(`✓ Signed vote recorded: ${res.choice}`) : red('Could not record vote.'));
          }
        } else if (cmd === 'quorum') {
          if (!active || !active.verifiable) console.log(yellow('Switch to a verifiable thread first.'));
          else {
            const res = await engine.setQuorum(active.id, parseInt(parts[0], 10));
            console.log(green(res.quorumSize ? `✓ Quorum set to ${res.quorumSize}` : '✓ Quorum cleared'));
          }
        } else if (cmd === 'ledger') {
          const dir = parts[0] === 'out' ? 'out' : parts[0] === 'in' ? 'in' : '';
          const amt = parseFloat(parts[1]);
          const cur = (parts[2] || 'USD').toUpperCase();
          const note = parts.slice(3).join(' ');
          if (!active || !active.verifiable || !dir || !Number.isFinite(amt) || amt <= 0) {
            console.log('Usage: /ledger <in|out> <amount> <currency> [note]');
          } else {
            const ref = dir === 'in' ? chain.generateRefCode() : '';
            const res = await engine.sendMessage(active.id, {
              kind: 'ledger',
              text: note || `${dir === 'in' ? 'Donation' : 'Expense'} ${amt} ${cur}`,
              ledger: { direction: dir, amount: amt, currency: cur, ref },
            });
            console.log(res && res.message ? green(`✓ Signed ledger entry #${res.message.index}${ref ? ` (${ref})` : ''}`) : red('Could not add ledger entry.'));
          }
        } else if (cmd === 'fund') {
          printFund(active);
        } else if (cmd === 'verify') {
          await printVerify(active);
        } else if (cmd === 'join') {
          if (!argStr) console.log('Usage: /join <#live=... or #record=... link>');
          else {
            const res = await engine.joinLiveLink(argStr, askPassword);
            console.log(green(`✓ Joined "${domain.getThreadDisplayTitle(res.thread)}" (${res.action})`));
            printMessages(res.thread, 15);
          }
        } else if (cmd === 'link') {
          if (!active || !active.sync) console.log(yellow('Active thread does not have live sync enabled.'));
          else {
            const link = sync.createLiveActionLink('https://max-dtu.github.io/threads/', active, { includeWrite: true });
            console.log(link || red('Could not build link.'));
          }
        } else if (cmd === 'block') {
          const targetFp = parts[0] || (active && domain.getThreadContactFp(active));
          const res = await engine.blockContact(targetFp, parts.slice(1).join(' '));
          console.log(res ? green(`✓ Blocked ${res.name} (${res.fp})`) : 'Usage: /block <publicId> [name]');
        } else if (cmd === 'unblock') {
          const res = await engine.unblockContact(parts[0]);
          console.log(res ? green(`✓ Unblocked ${res.name} (${res.fp})`) : 'Usage: /unblock <publicId>');
        } else if (cmd === 'blocked') {
          printBlocked();
        } else if (cmd === 'sync') {
          if (opts.offline) console.log(yellow('Offline mode enabled.'));
          else {
            await engine.syncPullAll({ silent: false });
            console.log(green('✓ Sync complete.'));
          }
        } else {
          console.log(red(`Unknown command: /${cmd}. Type /help.`));
        }
      }
    } catch (err) {
      console.log(red(`! ${(err && err.message) || err}`));
    }

    rl.setPrompt(makePrompt());
    rl.prompt();
  });
}

main().catch((err) => {
  console.error(red(`Fatal: ${(err && err.message) || err}`));
  process.exit(1);
});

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
import { createHeadlessApp } from './core-loader.mjs';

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
    } else if (a === '--offline') {
      opts.offline = true;
    } else if (a === '-v' || a === '--verifiable') {
      opts.verifiable = true;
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
  -h, --help           Show this help

${bold('One-shot commands:')}
  id                              Show Public ID, name, role, and relay info
  name <displayName> [role]       Set display name and optional role
  ls [query]                      List threads
  new <title> [--verifiable|-v]   Create a thread
  dm <publicId> [name]            Open or create an E2EE 1-on-1 contact thread
  group <name> <fp1,fp2,...>      Create an E2EE invite-only group thread
  send <num|id> <text...>         Send a message to a thread
  show <num|id> [limit]           Show messages in a thread
  verify <num|id>                 Verify hash chain & signatures of a thread
  sync                            Run one live sync pull and exit
  block <publicId> [name]         Block a contact
  unblock <publicId>              Unblock a contact
  blocked                         List blocked contacts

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

  function getSortedThreads(query = '') {
    return domain.getSortedFilteredThreads(engine.getState().threads, query);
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

  // ---------- One-Shot Subcommand Mode ----------
  if (rest.length > 0) {
    const cmd = rest[0].toLowerCase();
    const args = rest.slice(1);
    let exitCode = 0;

    if (cmd === 'id') {
      printIdentity();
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
      printThreadList(args.join(' '));
    } else if (cmd === 'new') {
      const title = args.join(' ').trim();
      if (!title) {
        console.error('Usage: new <title> [--verifiable|-v]');
        exitCode = 1;
      } else {
        const th = await engine.createThread({ title, verifiable: opts.verifiable });
        console.log(green(`✓ Created ${th.verifiable ? 'verifiable ' : ''}thread "${th.title}" (${th.id.slice(0, 8)})`));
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
      const text = args.slice(1).join(' ').trim();
      if (!th || !text) {
        console.error('Usage: send <num|id> <text...>');
        exitCode = 1;
      } else {
        const res = await engine.sendMessage(th.id, { text });
        if (res && res.blocked) {
          console.error(red('Contact is blocked. Unblock first.'));
          exitCode = 1;
        } else if (res && res.routedToInbox) {
          console.log(green('✓ Sent privately to creator Donor Inbox'));
        } else {
          console.log(green(`✓ Sent to "${domain.getThreadDisplayTitle(th)}"`));
        }
      }
    } else if (cmd === 'show') {
      const th = resolveThreadRef(args[0]);
      if (!th) {
        console.error(red('Thread not found.'));
        exitCode = 1;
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
    } else if (cmd === 'blocked') {
      printBlocked();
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

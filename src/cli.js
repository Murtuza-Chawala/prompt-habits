#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { DEFAULT_MIN_USES, findHabits, formatUses, keyOf, keyOfTemplate, suggest } from './habits.js';
import { loadHistory } from './history.js';
import { toName } from './names.js';
import { createServer } from './server.js';
import { openStore } from './store.js';

const HELP = `Suggests the prompts you use most, from your own history.

Usage:
  prompt-habits [draft]    List your most used prompts, or complete a draft
  prompt-habits mcp        Run the MCP server over stdio

Options:
  --after <prompt>   Suggest what you usually ask after this prompt
  --limit <number>   How many to show (default 10)
  --min-uses <n>     Minimum uses for the list and MCP server (default ${DEFAULT_MIN_USES})
  --save <prompt>    Save a prompt as a command (optionally --name <name>)
  --hide <prompt>    Hide a suggestion, or permanently forget a saved command
  --unhide <key>     Restore a history key from --list-hidden (not saved commands)
  --list-saved       List saved names and prompts
  --list-hidden      List hidden keys
  --json             Print JSON (suggestions or lists)
  --help             Show this help
  --version          Show the version`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      after: { type: 'string' },
      limit: { type: 'string' },
      'min-uses': { type: 'string' },
      save: { type: 'string' },
      name: { type: 'string' },
      hide: { type: 'string' },
      unhide: { type: 'string' },
      'list-saved': { type: 'boolean' },
      'list-hidden': { type: 'boolean' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  if (values.help) return console.log(HELP);
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  if (values.version) return console.log(version);

  const management = ['save', 'hide', 'unhide', 'list-saved', 'list-hidden']
    .filter((option) => values[option] !== undefined);
  if (values.name !== undefined && values.save === undefined) throw new Error('--name requires --save');
  if (management.length) {
    if (management.length !== 1 || positionals.length || values.after !== undefined ||
        values.limit !== undefined || values['min-uses'] !== undefined) {
      throw new Error('Use one management option without draft or suggestion options');
    }
    const action = management[0];
    if (action === 'save' || action === 'hide' || action === 'unhide') {
      if (!values[action].trim()) throw new Error(`--${action} needs a non-empty value`);
      if (values.json) throw new Error('--json is only for suggestions or lists');
    }
    if (values.name !== undefined && !values.name.trim()) throw new Error('--name needs a non-empty value');
    // Unlike normal suggestions, explicit management should never move a damaged store.
    const store = await openStore(undefined, { repair: false });
    if (action === 'list-saved') {
      if (values.json) return console.log(JSON.stringify(store.saved, null, 2));
      return console.log(store.saved.map(({ name, text }) => `${name}: ${text}`).join('\n') || 'No saved prompts.');
    }
    if (action === 'list-hidden') {
      if (values.json) return console.log(JSON.stringify(store.hidden, null, 2));
      return console.log(store.hidden.join('\n') || 'No hidden prompts.');
    }
    if (action === 'save') {
      const text = values.save.trim();
      const name = toName(values.name ?? text);
      const previous = await store.save(name, text);
      const replaced = previous === undefined || previous === text ? '' : ` It replaced: ${previous}`;
      return console.log(`Saved as "${name}".${replaced}`);
    }
    if (action === 'unhide') {
      if (!await store.unhide(values.unhide)) throw new Error('No matching hidden key found. Use --list-hidden.');
      return console.log('Unhidden.');
    }
    const text = values.hide;
    // Match saved names/text or suggestions just as the MCP hide tool does.
    const saved = store.saved.some((prompt) => prompt.name === text || prompt.text === text);
    const habits = saved ? [] : findHabits(await loadHistory(), { minUses: 1 }).filter((habit) => !store.isHidden(habit.text));
    const id = keyOfTemplate(text);
    const match = habits.find((habit) => habit.id === id) ?? habits.find((habit) => habit.id === keyOf(text));
    if (!saved && !match) throw new Error('No matching prompt found.');
    await store.hide(saved ? text : match.text);
    return console.log(saved ? 'Hidden and forgotten from saved prompts. Use --save to recreate it.' : 'Hidden.');
  }

  const minUses = Number(values['min-uses'] ?? DEFAULT_MIN_USES);
  if (!Number.isSafeInteger(minUses) || minUses < 1) throw new Error('--min-uses must be a whole number above 0');

  if (positionals.length === 1 && positionals[0] === 'mcp') {
    // stdout belongs to the protocol from here on.
    serveStdio(() => createServer({ version, minUses }), { onerror: (error) => console.error(error.message) });
    return undefined;
  }

  const limit = Number(values.limit ?? 10);
  if (!Number.isInteger(limit) || limit < 1) throw new Error('--limit must be a whole number above 0');
  const store = await openStore();
  const habits = findHabits(await loadHistory(), { minUses }).filter((habit) => !store.isHidden(habit.text));
  const saved = store.saved.filter(({ text }) => !store.isHidden(text)).map(({ text }) => text);
  const found = suggest(habits, { draft: positionals.join(' '), after: values.after, project: process.cwd(), limit, saved });

  if (values.json) return console.log(JSON.stringify(found, null, 2));
  if (!found.length) {
    return console.log(`No repeated prompts found. A prompt counts after being used ${formatUses(minUses)}.`);
  }
  for (const { text, reason } of found) console.log(`${text.replace(/\s+/g, ' ')}\n    ${reason}`);
  return undefined;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

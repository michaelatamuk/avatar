import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * User-facing copy guard for retired developer language.
 * Add a phrase here when the product retires it; do not add file allowlists casually.
 */
const RETIRED_PHRASES: { phrase: string; replacement: string }[] = [
  { phrase: 'Mock model', replacement: 'Demo model' },
  { phrase: 'next slice', replacement: 'honest current state' },
  { phrase: 'next milestones', replacement: 'honest current state' },
  { phrase: 'save_note', replacement: 'plain-language action name' },
  { phrase: '~/.avatar/notes', replacement: 'description of the Notes view' },
  { phrase: 'private embodied', replacement: 'private persona studio' },
  { phrase: 'embodied AI agent', replacement: 'AI persona' },
  { phrase: 'zero telemetry', replacement: 'Local insights · off by default' },
  { phrase: 'hybrid SQLite FTS5', replacement: 'plain search state' },
  { phrase: 'SQLite FTS5 keyword search', replacement: 'keyword search on this machine' },
  { phrase: 'AVATAR_EMBEDDING_URL', replacement: 'plain search status (setup docs hold env names)' },
  { phrase: 'emotion side-channel', replacement: 'omit from UI' },
  { phrase: 'Delivery mood', replacement: 'omit from UI' },
  { phrase: 'Agent reach', replacement: 'plain description of connected tools' },
  { phrase: 'openai-compatible', replacement: 'Model connected (keep provider ids in settings/tooltips)' },
  { phrase: 'What time is it?', replacement: 'job-oriented starter' },
];

const SOURCE_ROOT = join(process.cwd(), 'src');

function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === 'test') continue;
      files.push(...sourceFiles(full));
      continue;
    }
    if (!/\.(ts|tsx)$/.test(entry)) continue;
    if (/\.test\.(ts|tsx)$/.test(entry)) continue;
    files.push(full);
  }
  return files;
}

describe('copy lint', () => {
  it('does not ship retired developer language in web source', () => {
    const findings: string[] = [];
    for (const file of sourceFiles(SOURCE_ROOT)) {
      const text = readFileSync(file, 'utf8');
      for (const { phrase, replacement } of RETIRED_PHRASES) {
        let index = text.indexOf(phrase);
        while (index !== -1) {
          const line = text.slice(0, index).split('\n').length;
          findings.push(
            `${relative(process.cwd(), file)}:${line} contains "${phrase}" — use ${replacement}`,
          );
          index = text.indexOf(phrase, index + phrase.length);
        }
      }
    }
    expect(findings).toEqual([]);
  });
});

// Token Radar — entrypoint.
//
// Reads the frozen DefiLlama snapshot, ranks every rankable pre-token protocol
// with the radar-2 model (lib/model.ts), and writes the graded outputs:
// board.json, data.js, the dashboard and screenshots, and dossier.json last.
//
// How it finds its inputs (in priority order):
//   snapshot: --input <file or directory>  >  MAKEFUN_INPUT_DIR  >  /input
//   outputs:  --output <directory>         >  MAKEFUN_OUTPUT_DIR >  /output
// A directory given as the snapshot location means snapshot.json inside it, so
// the plain grader invocation `node main.ts` with MAKEFUN_INPUT_DIR=/input
// works with no flags at all. Node 22, standard library only, no network,
// no clock: the same snapshot always yields the same bytes.

import { cpSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

/** The directory this script lives in: dashboard/ and screenshots/ sit beside it. */
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));

/** Stop with a message on stderr and a non-zero exit. */
function die(message: string): never {
  console.error(`main.ts: ${message}`);
  process.exit(1);
}

/**
 * The value of a `--name value` or `--name=value` flag, or null when the flag
 * is absent. A flag with no value after it is a usage error, not a silent default.
 */
function flagValue(argv: string[], name: string): string | null {
  const joined = `--${name}=`;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === `--${name}`) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) die(`--${name} needs a value`);
      return value;
    }
    if (arg.startsWith(joined)) return arg.slice(joined.length);
    if (arg.startsWith('--') && arg !== '--input' && arg !== '--output') die(`unknown flag ${arg}`);
  }
  return null;
}

/**
 * The snapshot file for a location: the location itself when it is a file,
 * snapshot.json inside it when it is a directory. A location that cannot be
 * stat'ed is passed through unchanged, so the read below reports the real error.
 */
function snapshotFile(location: string): string {
  try {
    if (statSync(location).isDirectory()) return join(location, 'snapshot.json');
  } catch {
    // Not stat-able: let readFileSync below fail with the reason.
  }
  return location;
}

function main(): void {
  const argv = process.argv.slice(2);

  // Input: flag first, then the environment, then the grader's mount point.
  const inputLocation = flagValue(argv, 'input') ?? process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const snapshotPath = snapshotFile(inputLocation);

  // Output: flag first, then the environment, then the grader's directory.
  const outDir = flagValue(argv, 'output') ?? process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  mkdirSync(outDir, { recursive: true });

  // Score the snapshot and refuse a board the gate would not take.
  const snapshot = parseSnapshot(readFileSync(snapshotPath, 'utf8'));
  const { board, radar } = buildRadar(snapshot);
  const problem = boardIssue(board, snapshot);
  if (problem !== null) die(`board rejected: ${problem}`);

  // The graded outputs: board and data first, then the dashboard assets.
  writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`, 'utf8');
  writeFileSync(join(outDir, 'data.js'), dataScript(radar), 'utf8');
  cpSync(join(SCRIPT_DIR, 'dashboard'), join(outDir, 'dashboard'), { recursive: true });
  cpSync(join(SCRIPT_DIR, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });

  // The dossier last: it is built from the dashboard and screenshots just copied.
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, { text_max_bytes: 65536 }));
}

main();

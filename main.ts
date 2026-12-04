// token-radar-01: the entrypoint. One sealed snapshot in, one ranked board and one
// dashboard out.
//
//   MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json or its directory>
//
// The run, in order:
//   1. read the sealed DefiLlama snapshot — a file, or snapshot.json inside a directory;
//   2. score it with the radar-2 model in lib/model.ts (the board, the live view, the fit);
//   3. write board.json and data.js into the output directory;
//   4. copy dashboard/ and screenshots/ from beside this file into the output directory;
//   5. write dossier.json from those two directories, with the vendor dossier library.
//
// The run is deterministic: the same snapshot bytes always produce the same output
// bytes. This file reads no clock, draws no randomness, and reaches for no network.

import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import type { Snapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

/** How many bytes of dashboard source the dossier's text may hold (the gate's cap). */
const DOSSIER_TEXT_BYTES = 65536;

/** The directory this file lives in: dashboard/ and screenshots/ sit beside it. */
const ENTRY_DIR = dirname(fileURLToPath(import.meta.url));

/** Stop the run with a message on stderr and a non-zero exit. */
function fail(message: string): never {
  throw new Error(message);
}

/** The value of a `--flag value` or `--flag=value` argument, or undefined when absent. */
function flagValue(argv: string[], flag: string): string | undefined {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === flag) return argv[i + 1];
    if (arg.startsWith(`${flag}=`)) return arg.slice(flag.length + 1);
  }
  return undefined;
}

/** The snapshot file behind `--input`: the file itself, or snapshot.json inside the directory. */
function snapshotPath(inputArg: string): string {
  const given = resolve(inputArg);
  let info;
  try {
    info = statSync(given);
  } catch {
    fail(`no such input: ${inputArg}`);
  }
  if (info.isDirectory()) return join(given, 'snapshot.json');
  if (info.isFile()) return given;
  return fail(`not a file or a directory: ${inputArg}`);
}

/** The snapshot out of its file, refused unless it is the shape the model scores. */
function loadSnapshot(path: string): Snapshot {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return fail(`cannot read the snapshot at ${path}`);
  }
  return parseSnapshot(text);
}

/** Copy a whole directory tree, replacing whatever the destination held. */
function copyTree(from: string, to: string): void {
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  const entries = readdirSync(from, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  for (const entry of entries) {
    const src = join(from, entry.name);
    const dst = join(to, entry.name);
    if (entry.isDirectory()) copyTree(src, dst);
    else if (entry.isFile()) copyFileSync(src, dst);
    else fail(`cannot copy ${src}: neither a file nor a directory`);
  }
}

/** The whole run: parse the arguments, score the snapshot, write the output directory. */
function main(): void {
  const argv = process.argv.slice(2);
  const inputArg = flagValue(argv, '--input');
  if (inputArg === undefined || inputArg === '') {
    fail('usage: node main.ts --input <snapshot.json or its directory>');
  }
  const outDir = resolve(
    flagValue(argv, '--output') ?? process.env.MAKEFUN_OUTPUT_DIR ?? 'out',
  );

  const snapshot = loadSnapshot(snapshotPath(inputArg));
  const { board, radar } = buildRadar(snapshot);
  const issue = boardIssue(board, snapshot);
  if (issue !== null) fail(`the board is not one the gate will take: ${issue}`);

  mkdirSync(outDir, { recursive: true });

  // The board: one compact object, one trailing newline, so a second run writes the
  // same bytes as the first.
  writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`, 'utf8');

  // The dashboard's data: the radar as one script, no fetch and no network.
  writeFileSync(join(outDir, 'data.js'), dataScript(radar), 'utf8');

  // The page and its screenshots, as they stand beside this file.
  copyTree(join(ENTRY_DIR, 'dashboard'), join(outDir, 'dashboard'));
  copyTree(join(ENTRY_DIR, 'screenshots'), join(outDir, 'screenshots'));

  // The dossier is built last, from the dashboard and screenshots just written, so it
  // describes exactly what this run handed over.
  const dossier = buildDossier(outDir, { text_max_bytes: DOSSIER_TEXT_BYTES });
  writeFileSync(join(outDir, 'dossier.json'), dossier);
}

try {
  main();
} catch (err) {
  console.error(`main.ts: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
}

// main.ts — MONSOON CUP entry program (Node 22, standard library only).
// Copies game/ and screenshots/ from this repository into the output directory and
// writes /output/dossier.json with buildDossier from vendor/makefun-game.ts, exactly
// as the competition's kit library writes it. Runs twice, writes the same bytes twice:
// the copy is a sorted, deterministic walk, and buildDossier is deterministic.

import { buildDossier } from './vendor/makefun-game.ts';
import { cp, mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('.', import.meta.url));
const OUT = process.env.MAKEFUN_OUTPUT_DIR || '/output';

async function copySorted(src: string, dest: string): Promise<void> {
  await mkdir(dest, { recursive: true });
  const entries = await readdir(src, { withFileTypes: true });
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const e of entries) {
    const from = join(src, e.name);
    const to = join(dest, e.name);
    if (e.isDirectory()) await copySorted(from, to);
    else if (e.isFile()) await cp(from, to);
  }
}

await mkdir(OUT, { recursive: true });
await copySorted(join(REPO, 'game'), join(OUT, 'game'));
await copySorted(join(REPO, 'screenshots'), join(OUT, 'screenshots'));
const dossier = buildDossier(OUT, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
await writeFile(join(OUT, 'dossier.json'), dossier);
console.log(`dossier written: ${dossier.length} bytes`);

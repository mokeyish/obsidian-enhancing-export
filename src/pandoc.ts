import type { ExecOptions } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { pdfEngine } from './paper';
import { exec } from './utils';
import semver from 'semver/preload';

export const normalizePandocPath = (path?: string) => (path?.includes(' ') ? `"${path}"` : `${path ?? 'pandoc'}`);

export async function getPandocVersion(path?: string, env?: Record<string, string>) {
  path = normalizePandocPath(path);
  let version = await exec(`${path} --version`, { env });
  version = version.substring(0, version.indexOf('\n')).replace('pandoc.exe', '').replace('pandoc', '').trim();
  let dotCount = [...version].filter(c => c === '.').length;
  if (dotCount === 1) {
    version = `${version}.0`;
  } else {
    while (dotCount > 2) {
      version = version.substring(0, version.lastIndexOf('.'));
      dotCount -= 1;
    }
  }
  return semver.parse(version, true);
}

const latexFolders = new Map<string, string>(); // The folder with the page numbers of the last export, by command.
let deletions = 0;

/** Return whether pandoc runs LaTeX for a command, and the command does not choose the folder itself. */
function runsLatex(cmd: string): boolean {
  const engine = [...cmd.matchAll(/--pdf-engine[= ]("[^"]*"|\S+)/g)].pop()?.[1] ?? '';
  return process.platform !== 'win32' && /(pdf|xe|lua)latex"?$/.test(engine) && !/-(output-directory|outdir)/.test(cmd);
}

/** Return whether LaTeX used old page numbers. Pandoc itself runs LaTeX again only if a label changed. */
function isOutdated(before: string, after: string): boolean {
  const old = new Set(before.split('\n'));
  return before !== after && !after.split('\n').some(line => /^\\(newlabel|bibcite)/.test(line) && !old.has(line));
}

/** Run pandoc. Keep the page numbers that LaTeX writes, because the next export then needs one LaTeX run instead of two. */
export async function execPandoc(
  cmd: string,
  options?: ExecOptions,
  onWarning?: (warning: string) => void,
  startedAt = deletions
): Promise<void> {
  if (!runsLatex(cmd)) {
    await exec(cmd, options, onWarning);
    return;
  }
  const kept = latexFolders.get(cmd);
  latexFolders.delete(cmd); // A second export at the same time gets its own folder.
  const dir = kept ?? fs.mkdtempSync(path.join(os.tmpdir(), 'obsidian-enhancing-export-latex-'));
  const aux = path.join(dir, 'input.aux');
  const read = () => (fs.existsSync(aux) ? fs.readFileSync(aux, 'utf8') : '');
  let warning = '';
  // pdflatex packs each PNG again, and the highest level takes twice the time for files that are 2 to 8% smaller.
  // TeX reads this and the name of its file as one line, so it must be the last option, and a name with a space stops it.
  const level = pdfEngine(cmd).endsWith('pdflatex') && !os.tmpdir().includes(' ') ? ' "--pdf-engine-opt=\\pdfcompresslevel=6\\input"' : '';
  const run = async () => {
    await exec(`${cmd} "--pdf-engine-opt=-output-directory=${dir}"${level}`, options, w => (warning = w));
    fs.rmSync(path.join(dir, 'input.pdf'), { force: true }); // Pandoc would return it for a note without pages.
  };
  try {
    const before = read();
    await run();
    if (before && isOutdated(before, read())) {
      await run();
    }
  } catch (error) {
    fs.rmSync(dir, { recursive: true, force: true });
    if (kept) {
      return execPandoc(cmd, options, onWarning, startedAt); // The kept files can be the cause, so start without them.
    }
    throw error;
  }
  // Another export at the same time kept its folder, or the plugin was disabled.
  if (latexFolders.has(cmd) || startedAt !== deletions) {
    fs.rmSync(dir, { recursive: true, force: true });
  } else {
    latexFolders.set(cmd, dir);
  }
  if (warning) {
    onWarning?.(warning);
  }
}

/** Delete the kept folders, because they hold text of the notes. */
export function deleteLatexFolders(): void {
  latexFolders.forEach(dir => fs.rmSync(dir, { recursive: true, force: true }));
  latexFolders.clear();
  deletions++; // An export that still runs then deletes its own folder.
}

export const PANDOC_REQUIRED_VERSION = '3.1.7';

export default {
  normalizePath: normalizePandocPath,
  getVersion: getPandocVersion,
  exec: execPandoc,
  requiredVersion: PANDOC_REQUIRED_VERSION,
};

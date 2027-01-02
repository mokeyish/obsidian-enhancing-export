import { exec } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PAPERS } from './paper';
import type { DropDownMeta } from './ui/components/PropertyGrid';

/** Return pandoc's own template folder, where users keep their templates, by the same rule as pandoc. */
export function getUserTemplateDir(): string {
  const { APPDATA, XDG_DATA_HOME } = process.env;
  const legacy = path.join(os.homedir(), '.pandoc');
  const dataDir =
    process.platform === 'win32'
      ? path.join(APPDATA ?? '', 'pandoc')
      : path.join(XDG_DATA_HOME || path.join(os.homedir(), '.local/share'), 'pandoc');
  return path.join(!fs.existsSync(dataDir) && fs.existsSync(legacy) ? legacy : dataDir, 'templates');
}

/** Return the name of a template from its path, which can also come from another computer. */
export const templateName = (file: string | null): string | null => (file ? path.win32.parse(file).name : null);

/** List the templates of both folders for a menu. A user template replaces the included one with the same name. */
export function listTemplates(includedDir: string, userDir: string, extensions: string[]): DropDownMeta['options'] {
  const list = (dir: string) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => extensions.includes(path.extname(f))) : []);
  const templates = new Map([
    ...list(includedDir).map(f => [path.parse(f).name, f] as const), // pandoc finds these by name.
    ...list(userDir).map(f => [path.parse(f).name, path.join(userDir, f)] as const),
  ]);
  return [...templates].map(([name, value]) => ({ name: PAPERS[name]?.title ?? name, value })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Return whether the shell can find a program. A path that depends on the shell or on the working folder counts as found. */
export function isInstalled(program: string, env: Record<string, string>): boolean {
  if (/[\\/]/.test(program) && !path.isAbsolute(program)) {
    return true;
  }
  const dirs = path.isAbsolute(program) ? [''] : (env.PATH ?? '').split(path.delimiter);
  const endings = process.platform === 'win32' ? ['', '.exe', '.cmd', '.bat'] : [''];
  return dirs.some(dir => endings.some(ending => fs.existsSync(path.join(dir, program + ending))));
}

/** Return the files that LaTeX cannot find, or an empty list if kpsewhich gives no answer. */
export function findMissingLatexFiles(files: string[], env: Record<string, string>): Promise<string[]> {
  return new Promise(resolve => {
    exec(`kpsewhich ${files.join(' ')}`, { env }, (_, stdout) => {
      const found = stdout.split(/\r?\n/).map(f => path.win32.basename(f));
      resolve(stdout.trim() ? files.filter(f => !found.includes(f)) : []);
    });
  });
}

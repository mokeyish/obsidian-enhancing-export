import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { DropDownMeta } from './ui/components/PropertyGrid';

const TITLES: Record<string, string> = {
  acm: 'ACM',
  acs: 'ACS',
  apa: 'APA',
  biorxiv: 'bioRxiv',
  dissertation: 'Dissertation',
  elife: 'eLife',
  elsevier: 'Elsevier',
  iclr: 'ICLR',
  icml: 'ICML',
  ieee: 'IEEE',
  lncs: 'Springer LNCS',
  neurips: 'NeurIPS',
  oup: 'Oxford University Press',
  plos: 'PLOS',
};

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

/** List the templates of both folders for a menu. A user template replaces the included one with the same name. */
export function listTemplates(includedDir: string, userDir: string, extensions: string[]): DropDownMeta['options'] {
  const list = (dir: string) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => extensions.includes(path.extname(f))) : []);
  const templates = new Map([
    ...list(includedDir).map(f => [path.parse(f).name, f] as const), // pandoc finds these by name.
    ...list(userDir).map(f => [path.parse(f).name, path.join(userDir, f)] as const),
  ]);
  return [...templates].map(([name, value]) => ({ name: TITLES[name] ?? name, value })).sort((a, b) => a.name.localeCompare(b.name));
}

import { ExecOptions, exec as node_exec } from 'child_process';
import process from 'process';
import type { MetadataCache, TFile } from 'obsidian';

export type PlatformKey = typeof process.platform | '*';

export type PlatformValue<T> = { [k in PlatformKey]?: T };

export function setPlatformValue<T>(obj: PlatformValue<T>, value: T, platform?: PlatformKey | PlatformKey[]): PlatformValue<T> {
  if (typeof value === 'string' && value.trim() === '') {
    value = undefined;
  }

  if (platform instanceof Array) {
    return platform.reduce((o, p) => setPlatformValue(o, value, p), obj);
  }

  platform ??= process.platform;

  return {
    ...(obj ?? {}),
    [platform]: value,
  };
}

export function getPlatformValue<T>(obj: PlatformValue<T>, platform?: PlatformKey): T {
  obj ??= {};
  const val = obj[platform ?? process.platform];
  const all = obj['*'];
  if (all && typeof all === 'object') {
    return Object.assign({}, all, val);
  }
  return val ?? all;
}

/** Read a list, a quote or a heading after a text without an empty line, and ==marks==, as Obsidian does. */
export const OBSIDIAN_EXTENSIONS =
  '+mark+lists_without_preceding_blankline-blank_before_header-blank_before_blockquote-multiline_tables-simple_tables';

/** Find the file that Obsidian shows for each embed, by note and then by link, also inside an embedded note. */
export function embeddedFiles(note: TFile, cache: MetadataCache): Map<TFile, Map<string, TFile>> {
  const found = new Map([[note, new Map<string, TFile>()]]);
  for (const [file, links] of found) {
    for (const { link } of cache.getFileCache(file)?.embeds ?? []) {
      const name = link.split('#')[0];
      const target = name ? cache.getFirstLinkpathDest(name, file.path) : file;
      if (!target) {
        console.warn(`Could not resolve embedded file: ${link}`);
        continue;
      }
      links.set(name, target);
      if (!found.has(target)) {
        found.set(target, new Map()); // The loop also visits it.
      }
    }
  }
  return found;
}

/** Return the paths of the embedded files for lua/obsidian.lua: the notes, and the pictures whose name others have too. */
export function embedPaths(embeds: Map<TFile, Map<string, TFile>>, vaultDir: string, names: string[]) {
  const seen = new Set<string>();
  const shared = new Set<string>();
  names.forEach(name => (seen.has(name) ? shared : seen).add(name));
  const exact = ([, file]: [string, TFile]) => file.extension === 'md' || shared.has(file.name);
  const notes = [...embeds].map(([note, links]): [string, Record<string, string>] => [
    `${vaultDir}/${note.path}`,
    Object.fromEntries([...links].filter(exact).map(([link, file]) => [link, `${vaultDir}/${file.path}`])),
  ]);
  return { '': notes[0][1], ...Object.fromEntries(notes) }; // pandoc reads the first note without its path.
}

/** Return pandoc's name for the format of a note. Pandoc would read %%comment%% at the start of a note as its title. */
export const sourceFormat = (note: string, markdownLinks: boolean): string =>
  `markdown${markdownLinks ? '' : '+wikilinks_title_after_pipe'}${note.startsWith('%%') ? '-pandoc_title_block' : ''}`;

// eslint-disable-next-line
export function strTpl(strings: TemplateStringsArray, ...keys: number[]): (...values: any[]) => string {
  return function (...values) {
    const dict = values[values.length - 1] || {};
    const result = [strings[0]];
    keys.forEach(function (key, i) {
      const value = Number.isInteger(key) ? values[key] : dict[key];
      result.push(value, strings[i + 1]);
    });
    return result.join('');
  };
}

/** Run a command. It fails only on an error code, because pandoc also writes warnings to stderr. */
export function exec(cmd: string, options?: ExecOptions, onWarning?: (warning: string) => void): Promise<string> {
  options = options ?? {};
  return new Promise((resolve, reject) => {
    node_exec(cmd, options, (error, stdout, stderr) => {
      if (error) {
        reject(error);
        console.error(stdout, error);
        return;
      }
      if (stderr) {
        console.warn(stderr);
        onWarning?.(stderr);
      }
      if (stdout?.trim().length === 0 && '1' === localStorage.getItem('debug-plugin')) {
        console.log(stdout);
      }
      resolve(stdout);
    });
  });
}

export function joinEnvPath(...paths: string[]) {
  switch (process.platform) {
    case 'win32':
      return paths.join(';');
    default:
      return paths.join(':');
  }
}

export function trimQuotes(s: string) {
  return (s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")) ? s.substring(1, s.length - 1) : s;
}

/**
 * render template
 * @example
 * renderTemplate('Hi, ${name}', { name: 'John' }) // returns 'Hi, John'
 * @param template
 * @param variables
 * @returns {string}
 */
export function renderTemplate(template: string, variables: Record<string, unknown> = {}): string {
  while (true) {
    try {
      const keys = Object.keys(variables).filter(isVarName) as Array<keyof typeof variables>;
      const values = keys.map(k => variables[k]);
      return new Function(...keys, `{ return \`${template.replaceAll('\\', '\\\\')}\` }`).bind(variables)(...values);
    } catch (e: unknown) {
      if (e instanceof ReferenceError && e.message.endsWith('is not defined')) {
        const name = e.message.substring(0, e.message.indexOf(' '));
        const value =
          Object.keys(variables)
            .filter(n => n.toLowerCase() === name.toLowerCase())
            .map(n => variables[n])[0] ?? `\${${name}}`;
        variables[name] = value;
      } else {
        throw e;
      }
    }
  }
}

const isVarName = (str: string) => {
  if (typeof str !== 'string') {
    return false;
  }

  if (str.trim() !== str) {
    return false;
  }

  try {
    new Function(str, 'var ' + str);
  } catch {
    return false;
  }
  return true;
};

import * as fs from 'fs';
import * as path from 'path';
import type { Lang } from './lang';

type Label = {
  [K in keyof Lang['paper']]: Lang['paper'][K] extends string ? K : never;
}[keyof Lang['paper']];

/** A control of the export dialog. Its keys are properties that the templates read from the note. */
export type PaperOption = {
  title: Label;
  info?: Label;
  only?: 'typst' | 'latex'; // The format whose template reads it.
  forget?: boolean; // Start from the note each time.
} & ({ choices: { label?: Label; set: Values }[] } | { key: string; extensions?: string[] });

export type Values = Record<string, unknown>;

/** The groups of the gallery, in order. */
export const KINDS = ['conferences', 'journals', 'preprintsAndTheses'] as const;
type Kind = (typeof KINDS)[number];

interface Paper {
  title: string;
  kind: Kind;
  columns: 'oneColumn' | 'twoColumns' | 'oneOrTwoColumns';
  latexFiles: string[]; // The LaTeX class or style, and the other files that are not part of TeX Live.
  options: PaperOption[];
}

export interface LastExport {
  lastVersion?: Values;
  lastChanges?: { file: string; values: Values };
}

export interface PaperContext {
  note: Values; // The properties of the note.
  typst: boolean;
  otherArguments: string; // The rest of the arguments of the command.
  dirs: string[]; // Where to look for a file with a relative path.
  findLink?: (link: string) => string | undefined; // Find a file of the vault as Obsidian does for a link.
}

const toggle = (title: Label, keys: string[], info?: Label): PaperOption => ({
  title,
  info,
  choices: [false, true].map(on => ({ set: Object.fromEntries(keys.map(k => [k, on])) })),
});

// Each choice also sets `final`, because the LaTeX templates show the authors if the note has `final: true`.
const review = (final: boolean): PaperOption => ({
  title: 'version',
  info: 'versionInfo',
  forget: true,
  choices: [
    { label: 'preprint', set: { submission: false, final: false } },
    { label: 'review', set: { submission: true, final: false } },
    ...(final ? [{ label: 'final' as const, set: { submission: false, final: true } }] : []),
  ],
});

const columns = (key: string, labels: [Label, Label]): PaperOption => ({
  title: 'columns',
  choices: labels.map((label, i) => ({ label, set: { [key]: i === 1 } })),
});

// LaTeX templates read the first property and Typst templates the second one.
const NUMBER_SECTIONS: PaperOption = {
  title: 'numberSections',
  choices: [
    { set: { numbersections: false, 'section-numbering': '' } },
    { set: { numbersections: true, 'section-numbering': '1.1.1.1.1' } },
  ],
};

// The standard of pandoc is author and year.
const CITATION_STYLE: PaperOption = { title: 'citationStyle', info: 'citationStyleInfo', key: 'csl', extensions: ['csl'] };

/** The included templates, by file name. */
export const PAPERS: Record<string, Paper> = {
  acm: {
    title: 'ACM',
    kind: 'conferences',
    columns: 'twoColumns',
    latexFiles: ['acmart.cls'],
    options: [
      { ...review(false), only: 'typst' },
      { ...review(true), only: 'latex' },
    ],
  },
  acs: {
    title: 'ACS',
    kind: 'journals',
    columns: 'oneOrTwoColumns',
    latexFiles: ['achemso.cls'],
    options: [
      columns('manuscript', ['two', 'oneDoubleSpaced']),
      { title: 'journal', info: 'journalCodeInfo', key: 'journal', only: 'latex' },
    ],
  },
  apa: {
    title: 'APA 7',
    kind: 'journals',
    columns: 'oneOrTwoColumns',
    latexFiles: ['apa7.cls'],
    options: [
      {
        title: 'layout',
        choices: [
          { label: 'manuscript', set: { mode: 'man' } },
          { label: 'student', set: { mode: 'stu' } },
          { label: 'journal', set: { mode: 'jou' } },
          { label: 'plain', set: { mode: 'doc' } },
        ],
      },
      review(false),
    ],
  },
  biorxiv: {
    title: 'bioRxiv',
    kind: 'preprintsAndTheses',
    columns: 'twoColumns',
    latexFiles: ['rxiv_maker_style.cls', 'rxiv_maker_style.bst'],
    options: [{ title: 'shortTitle', info: 'shortTitleInfo', key: 'running-title' }],
  },
  dissertation: {
    title: 'Dissertation',
    kind: 'preprintsAndTheses',
    columns: 'oneColumn',
    latexFiles: ['scrartcl.cls'],
    options: [
      { title: 'logo', info: 'logoInfo', key: 'titlepage-logo', extensions: ['pdf', 'png', 'jpg', 'jpeg'] },
      toggle('book', ['book'], 'bookInfo'),
      toggle('lists', ['lof', 'lot']),
      NUMBER_SECTIONS,
    ],
  },
  elife: {
    title: 'eLife',
    kind: 'journals',
    columns: 'oneColumn',
    latexFiles: ['elife.cls', 'vancouver-elife.bst'],
    options: [
      {
        title: 'lineNumbers',
        info: 'lineNumbersInfo',
        forget: true,
        choices: [{ set: { submission: false, final: false } }, { set: { submission: true, final: false } }],
      },
    ],
  },
  elsevier: {
    title: 'Elsevier',
    kind: 'journals',
    columns: 'oneOrTwoColumns',
    latexFiles: ['elsarticle.cls'],
    options: [
      review(false),
      columns('twocolumn', ['one', 'two']),
      { title: 'journal', key: 'journal', only: 'typst' }, // The LaTeX class no longer prints it.
    ],
  },
  iclr: {
    title: 'ICLR 2027',
    kind: 'conferences',
    columns: 'oneColumn',
    latexFiles: ['iclr2027_conference.sty', 'iclr2027_conference.bst'],
    options: [review(true)],
  },
  icml: {
    title: 'ICML 2027',
    kind: 'conferences',
    columns: 'twoColumns',
    latexFiles: ['icml2027.sty', 'icml2027.bst'],
    options: [review(true)],
  },
  ieee: {
    title: 'IEEE',
    kind: 'conferences',
    columns: 'twoColumns',
    latexFiles: ['IEEEtran.cls'],
    options: [
      review(false),
      {
        title: 'layout',
        choices: [
          { label: 'conference', set: { journal: false } },
          { label: 'journal', set: { journal: true } },
        ],
      },
    ],
  },
  lncs: { title: 'Springer LNCS', kind: 'conferences', columns: 'oneColumn', latexFiles: ['llncs.cls'], options: [review(false)] },
  neurips: { title: 'NeurIPS 2026', kind: 'conferences', columns: 'oneColumn', latexFiles: ['neurips_2026.sty'], options: [review(true)] },
  oup: {
    title: 'Oxford University Press',
    kind: 'journals',
    columns: 'twoColumns',
    latexFiles: ['oup-authoring-template.cls'],
    options: [{ title: 'journal', key: 'journal' }],
  },
  plos: {
    title: 'PLOS',
    kind: 'journals',
    columns: 'oneColumn',
    latexFiles: [],
    options: [{ title: 'authorSummary', info: 'authorSummaryInfo', key: 'author-summary' }],
  },
};

/** The options of every template, also of the user's own. */
export const COMMON_OPTIONS: PaperOption[] = [
  { title: 'bibliography', info: 'bibliographyInfo', key: 'bibliography', extensions: ['bib', 'bibtex', 'json', 'yaml', 'yml', 'ris'] },
];

const COMMON = '*'; // The name for the values of COMMON_OPTIONS in the settings.

/** Return a value as pandoc's templates see it, where unset, false and empty are the same. */
const text = (value: unknown): string => (value === undefined || value === null || value === false ? '' : String(value));

export const optionKeys = (option: PaperOption): string[] => ('key' in option ? [option.key] : Object.keys(option.choices[0].set));

// Journals decide on the section numbers, but the user's own templates can leave it open.
const allOptions = (name: string | null): PaperOption[] => [...(PAPERS[name]?.options ?? [NUMBER_SECTIONS]), CITATION_STYLE];

/** List the options of a template for one format. */
export const paperOptions = (name: string | null, typst: boolean): PaperOption[] =>
  allOptions(name).filter(o => o.only !== (typst ? 'latex' : 'typst'));

/** Return the position of the selected choice, or -1 if the note has a mix that no choice covers. */
export function selectedChoice(option: PaperOption & { choices: { set: Values }[] }, values: Values): number {
  const keys = optionKeys(option).filter(k => option.choices.some(c => c.set[k] !== option.choices[0].set[k]));
  const same = (a: unknown, b: unknown) => (typeof a === 'boolean' ? a === !!text(b) : a === text(b));
  return keys.every(k => !text(values[k])) ? 0 : option.choices.findIndex(c => keys.every(k => same(c.set[k], values[k])));
}

/** Return the edits to keep for another template. A property such as `journal` has another meaning there. */
export const sharedValues = (edited: Values): Values => {
  const shared = [review(true), ...COMMON_OPTIONS].flatMap(optionKeys);
  return Object.fromEntries(Object.entries(edited).filter(([key]) => shared.includes(key)));
};

/** Return the values to start from: those of the note, and otherwise the remembered ones. */
export function startValues(name: string | null, note: Values, saved: Record<string, Values> = {}): Values {
  const start = (scope: string, options: PaperOption[]) =>
    options.flatMap(o => optionKeys(o).map(k => [k, k in note ? note[k] : o.forget ? undefined : saved[scope]?.[k]]));
  return Object.fromEntries([...start(`${name}`, allOptions(name)), ...start(COMMON, COMMON_OPTIONS)]);
}

/** Add the values of an export to the remembered ones, without those that belong to the note. */
export function rememberValues(name: string | null, values: Values, note: Values, saved: Record<string, Values> = {}): typeof saved {
  const remember = (scope: string, options: PaperOption[]) => {
    const kept = { ...saved[scope] };
    for (const key of options.filter(o => !o.forget).flatMap(optionKeys)) {
      if (!(key in note) || text(values[key]) !== text(note[key])) {
        kept[key] = text(values[key]) ? values[key] : undefined;
      }
    }
    return kept;
  };
  return { ...saved, [`${name}`]: remember(`${name}`, allOptions(name)), [COMMON]: remember(COMMON, COMMON_OPTIONS) };
}

/** List the properties that choose a version, such as the one for review. */
const versionKeys = (name: string | null): string[] =>
  allOptions(name)
    .filter(o => o.forget)
    .flatMap(optionKeys);

/** Return the version if the user chose another one than the note has, so that the next export can repeat it. */
export function chosenVersion(name: string | null, values: Values, note: Values): Values {
  const keys = versionKeys(name);
  return keys.some(k => values[k] !== note[k]) ? Object.fromEntries(keys.map(k => [k, values[k]])) : {};
}

/** Return whether a note says since its last export that it is for a blind review. */
const isNowForReview = (file: string, note: Values, { lastChanges }: LastExport): boolean =>
  !!text(note.submission) && !(lastChanges?.file === file && 'submission' in lastChanges.values);

/** Return the version of the last export, unless the note is now for a blind review. */
export const previousVersion = (file: string, note: Values, last: LastExport): Values =>
  isNowForReview(file, note, last) ? {} : (last.lastVersion ?? {});

/** Return what the next export of a note repeats from the last one, without a version that could show the authors. */
export function previousValues(name: string | null, file: string, note: Values, last: LastExport): Values {
  const changes = Object.entries(last.lastChanges?.file === file ? last.lastChanges.values : {});
  const hidden = isNowForReview(file, note, last) ? versionKeys(name) : [];
  return { ...previousVersion(file, note, last), ...Object.fromEntries(changes.filter(([key]) => !hidden.includes(key))) };
}

/** Return the values that differ from those in the note, so that the next export of the same note can repeat them. */
export const changedValues = (values: Values, note: Values): Values =>
  Object.fromEntries(
    Object.entries(values)
      .filter(([key, value]) => key in note && text(value) !== text(note[key]))
      .map(([key, value]) => [key, value ?? ''])
  );

const LOGO = 'titlepage-logo';
export const isUrl = (value: string): boolean => /^https?:\/\//i.test(value);

/** Return the file name in a property, which can also hold a link such as [[logo.png]] or ![](logo.png). */
export const linkedFile = (value: unknown): string =>
  text(value)
    .trim()
    .replace(/^!?\[\[([^\]|]+)(\|[^\]]*)?\]\]$/, '$1')
    .replace(/^!\[[^\]]*\]\((.+)\)$/, '$1');

/** Find the file of a logo, wherever it is in the vault. */
export const findLogo = (value: unknown, { dirs, findLink }: Pick<PaperContext, 'dirs' | 'findLink'>): string | undefined => {
  const file = linkedFile(value);
  return file && !isUrl(file) ? (findLink?.(file) ?? findFile(file, dirs)) : undefined;
};

/** Find a file by its relative path. Return undefined if there is none. */
export function findFile(file: string, dirs: string[]): string | undefined {
  return (path.isAbsolute(file) ? [file] : dirs.map(d => path.join(d, file))).find(f => fs.existsSync(f));
}

/** Quote a value for the shell. cmd.exe ends a quoted text at each ", so there ^ also escapes its special characters. */
export const quote = (value: string, platform: string = process.platform): string =>
  platform === 'win32'
    ? `"${value.replace(/(\\*)"/g, '$1$1\\"').replace(/\\+$/, '$&$&')}"`.replace(/[()%!^"<>&|]/g, '^$&')
    : `"${value.replace(/[\\"$`]/g, '\\$&')}"`;

/** Escape a value that stands between double quotes in a command. */
export const insideQuotes = (value: string, platform: string = process.platform): string =>
  platform === 'win32' ? value : quote(value, platform).slice(1, -1);

const withSlashes = (file: string): string => (process.platform === 'win32' ? file.replaceAll('\\', '/') : file);

/** Write a path for Typst, which rejects a drive letter and a backslash. It looks on the drive of the note. */
export const typstPath = (file: string, platform: string = process.platform): string =>
  platform === 'win32' ? file.replaceAll('\\', '/').replace(/^[a-z]:/i, '') : file;

/** Return whether a file is on the drive of a folder, because Typst reads no other drive. */
export const onDrive = (file: string, dir: string, { parse, resolve }: Pick<typeof path, 'parse' | 'resolve'> = path): boolean =>
  parse(resolve(dir, file)).root.toLowerCase() === parse(resolve(dir)).root.toLowerCase();

/** Write a path for LaTeX, where # and % have a special meaning. */
const latexPath = (file: string): string => file.replace(/[#%]/g, c => `\\csname ${c === '#' ? 'c_hash_str' : '@percentchar'}\\endcsname `);

/** List the chosen files that do not exist. A file from the note is left to pandoc, but not a logo. */
export function missingFiles(name: string | null, values: Values, context: PaperContext): string[] {
  const { note, typst, dirs } = context;
  const found = (key: string) =>
    key === LOGO ? isUrl(linkedFile(values[key])) || findLogo(values[key], context) : findFile(text(values[key]), dirs);
  return [...paperOptions(name, typst), ...COMMON_OPTIONS]
    .flatMap(o => ('extensions' in o ? optionKeys(o) : []))
    .filter(k => text(values[k]) && (k === LOGO || text(values[k]) !== text(note[k])) && !found(k))
    .map(k => text(values[k]));
}

/** Return the program that makes the PDF, by the same rule as pandoc. */
export const pdfEngine = (args: string): string =>
  [...args.matchAll(/--pdf-engine[= ]("[^"]+"|\S+)/g)].pop()?.[1].replaceAll('"', '') ?? 'pdflatex';

/** Return whether a note cites a source, apart from code, comments, links and references to figures. */
export const hasCitations = (markdown: string): boolean =>
  /(^|[\s[(;-])@(?!(fig|tbl|eq|sec|lst):)[\p{L}\p{N}_{]/mu.test(
    markdown.replace(/^---\r?\n.*?\n---\r?\n|(`+|~~~+|%%).*?\1|\[\[.*?\]\]/gs, '')
  );

/** Return whether a note has properties that Obsidian cannot read. pandoc stops at them. */
export const hasUnreadableProperties = (markdown: string, note: Values): boolean =>
  Object.keys(note).length === 0 && !!markdown.match(/^---\r?\n(.*?\n)??---\s*?(\n|$)/s)?.[1]?.trim();

/** Return whether a note has a section that can show who wrote it. */
export const hasThanks = (markdown: string): boolean => /^#+[ \t]+([\d.]+[ \t]+)?(acknowledge?ments?|funding)\b/im.test(markdown);

/** Return whether a note describes its sources itself. Only pandoc can read these, and a list of links is something else. */
const hasReferences = (note: Values): boolean => Array.isArray(note.references) && note.references.some(source => source?.id);

/** Return whether nothing gives pandoc the sources: no property, no choice in the dialog and no argument. */
export const lacksBibliography = (values: Values, { note, otherArguments }: PaperContext): boolean =>
  !text(values.bibliography) && !hasReferences(note) && !/bibliography|--defaults|--metadata-file|(^|\s)-d\s/.test(otherArguments);

/** Return the pandoc arguments for the values that differ from the note, so that an untouched dialog adds none. */
export function paperArguments(name: string | null, values: Values, context: PaperContext): string {
  const { note, typst, otherArguments, dirs } = context;
  const typed = (pattern: RegExp) => pattern.test(otherArguments);
  const noteDir = dirs[dirs.length - 1] ?? '';
  const args: string[] = [];
  for (const option of [...paperOptions(name, typst), ...COMMON_OPTIONS]) {
    for (const key of optionKeys(option)) {
      let value = text(values[key]);
      const logo = key === LOGO ? findLogo(value, context) : undefined;
      if (key === LOGO && isUrl(linkedFile(value))) {
        args.push(`-M ${quote(`${key}=${linkedFile(value)}`)}`); // lua/obsidian.lua downloads it.
        continue;
      }
      if (value === text(note[key]) && !logo) {
        continue;
      }
      if ('extensions' in option) {
        value = logo ?? ((value && findFile(value, dirs)) || value);
      }
      if (['bibliography', 'csl'].includes(key) && value) {
        args.push(`--${key}=${quote(withSlashes(value))}`);
      } else if ('extensions' in option && value && !typst) {
        args.push(`-V ${quote(`${key}=${latexPath(withSlashes(value))}`)}`); // -M would escape the path as text.
      } else {
        const empty = 'key' in option && !('extensions' in option) ? '' : 'false';
        // lua/obsidian.lua copies a logo from another drive.
        const file = onDrive(value, noteDir) ? typstPath(value) : withSlashes(value);
        args.push(`-M ${quote(`${key}=${('extensions' in option ? file : value) || empty}`)}`);
      }
    }
  }
  const sources = [values.bibliography].flat().map(text).filter(Boolean);
  const unchanged = (key: string) => text(values[key]) === text(note[key]);
  const fromNote = unchanged('bibliography') && unchanged('csl');
  // Typst itself makes the citations if the note sets a bibliography that it can read.
  const byTypst =
    typst &&
    fromNote &&
    !hasReferences(note) &&
    sources.every(f => /\.(bib|ya?ml)$/i.test(f)) &&
    [...sources, text(values.csl)].every(f => onDrive(f, noteDir));
  // It only looks next to the note.
  const elsewhere = (file: string) => file && !findFile(file, [noteDir]) && findFile(file, dirs);
  // And pandoc reads a backslash in a property as an escape.
  const readable = (file: string) => (byTypst ? typstPath(elsewhere(file) || file) : withSlashes(file));
  // A typed argument replaces the property.
  const rewritten = (key: string, files: string[]) =>
    unchanged(key) && files.some(f => readable(f) !== f) && !typed(new RegExp(`(--|-M ?"?|--metadata[= ]"?)${key}[=: ]`));
  if (rewritten('bibliography', sources)) {
    args.push(...sources.map(f => `-M ${quote(`bibliography=${readable(f)}`)}`));
  }
  const style = text(values.csl);
  if (rewritten('csl', [style])) {
    args.push(`-M ${quote(`csl=${readable(style)}`)}`);
  }
  // Without a template, a bibliography in the note had no effect before.
  const ignored = !name && fromNote && sources.some(f => !findFile(f, dirs));
  if (
    (sources.length > 0 || hasReferences(note)) &&
    !byTypst &&
    !ignored &&
    !typed(/--(citeproc|natbib|biblatex)|pandoc-citeproc|(^|\s)-[spNi]*C[spNi]*(\s|$)/)
  ) {
    args.push('--citeproc');
  }
  if (!typst && name === 'dissertation' && text(values.book) && !typed(/--top-level-division/)) {
    args.push('--top-level-division=chapter');
  }
  return args.join(' ');
}

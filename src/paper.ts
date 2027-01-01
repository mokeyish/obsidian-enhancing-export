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

interface Paper {
  title: string;
  columns: Label;
  latexFiles: string[]; // The LaTeX class or style, and the other files that are not part of TeX Live.
  options: PaperOption[];
}

export interface PaperContext {
  note: Values; // The properties of the note.
  typst: boolean;
  otherArguments: string; // The rest of the arguments of the command.
  dirs: string[]; // Where to look for a file with a relative path.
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

/** The included templates, by file name. */
export const PAPERS: Record<string, Paper> = {
  acm: {
    title: 'ACM',
    columns: 'twoColumns',
    latexFiles: ['acmart.cls'],
    options: [
      { ...review(false), only: 'typst' },
      { ...review(true), only: 'latex' },
    ],
  },
  acs: {
    title: 'ACS',
    columns: 'oneOrTwoColumns',
    latexFiles: ['achemso.cls'],
    options: [
      columns('manuscript', ['two', 'oneDoubleSpaced']),
      { title: 'journal', info: 'journalCodeInfo', key: 'journal', only: 'latex' },
    ],
  },
  apa: {
    title: 'APA 7',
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
    columns: 'twoColumns',
    latexFiles: ['rxiv_maker_style.cls', 'rxiv_maker_style.bst'],
    options: [{ title: 'shortTitle', info: 'shortTitleInfo', key: 'running-title' }],
  },
  dissertation: {
    title: 'Dissertation',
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
    columns: 'oneColumn',
    latexFiles: ['iclr2027_conference.sty', 'iclr2027_conference.bst'],
    options: [review(true)],
  },
  icml: { title: 'ICML 2027', columns: 'twoColumns', latexFiles: ['icml2027.sty', 'icml2027.bst'], options: [review(true)] },
  ieee: {
    title: 'IEEE',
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
  lncs: { title: 'Springer LNCS', columns: 'oneColumn', latexFiles: ['llncs.cls'], options: [review(false)] },
  neurips: { title: 'NeurIPS 2026', columns: 'oneColumn', latexFiles: ['neurips_2026.sty'], options: [review(true)] },
  oup: {
    title: 'Oxford University Press',
    columns: 'twoColumns',
    latexFiles: ['oup-authoring-template.cls'],
    options: [{ title: 'journal', key: 'journal' }],
  },
  plos: {
    title: 'PLOS',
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
const allOptions = (name: string | null): PaperOption[] => PAPERS[name]?.options ?? [NUMBER_SECTIONS];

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

/** Return the version if the user chose another one than the note has, so that the next export can repeat it. */
export function chosenVersion(name: string | null, values: Values, note: Values): Values {
  const keys = allOptions(name)
    .filter(o => o.forget)
    .flatMap(optionKeys);
  return keys.some(k => values[k] !== note[k]) ? Object.fromEntries(keys.map(k => [k, values[k]])) : {};
}

/** Find a file by its relative path. Return undefined if there is none. */
export function findFile(file: string, dirs: string[]): string | undefined {
  return (path.isAbsolute(file) ? [file] : dirs.map(d => path.join(d, file))).find(f => fs.existsSync(f));
}

/** Quote a value for the shell. cmd.exe ends a quoted text at each ", so there ^ also escapes its special characters. */
export const quote = (value: string, platform: string = process.platform): string =>
  platform === 'win32'
    ? `"${value.replace(/(\\*)"/g, '$1$1\\"').replace(/\\+$/, '$&$&')}"`.replace(/[()%!^"<>&|]/g, '^$&')
    : `"${value.replace(/[\\"$`]/g, '\\$&')}"`;

/** Write a path for LaTeX, where # and % have a special meaning. */
const latexPath = (file: string): string => file.replace(/[#%]/g, c => `\\csname ${c === '#' ? 'c_hash_str' : '@percentchar'}\\endcsname `);

/** List the chosen files that do not exist. A file from the note is left to pandoc. */
export function missingFiles(name: string | null, values: Values, { note, typst, dirs }: PaperContext): string[] {
  return [...paperOptions(name, typst), ...COMMON_OPTIONS]
    .flatMap(o => ('extensions' in o ? optionKeys(o) : []))
    .filter(k => text(values[k]) !== text(note[k]))
    .map(k => text(values[k]))
    .filter(f => f && !f.startsWith('!') && !findFile(f, dirs));
}

/** Return the pandoc arguments for the values that differ from the note, so that an untouched dialog adds none. */
export function paperArguments(name: string | null, values: Values, { note, typst, otherArguments, dirs }: PaperContext): string {
  const typed = (pattern: RegExp) => pattern.test(otherArguments);
  const args: string[] = [];
  for (const option of [...paperOptions(name, typst), ...COMMON_OPTIONS]) {
    for (const key of optionKeys(option)) {
      let value = text(values[key]);
      if (value === text(note[key])) {
        continue;
      }
      if ('extensions' in option) {
        value = (value && findFile(value, dirs)) || value;
        value = process.platform === 'win32' ? value.replaceAll('\\', '/') : value;
      }
      if (key === 'bibliography' && value) {
        args.push(`--bibliography=${quote(value)}`);
      } else if ('extensions' in option && value && !typst) {
        args.push(`-V ${quote(`${key}=${latexPath(value)}`)}`); // -M would escape the path as text.
      } else {
        args.push(`-M ${quote(`${key}=${value || 'false'}`)}`);
      }
    }
  }
  // Typst itself makes the citations if the note sets the bibliography.
  const byTypst = typst && text(values.bibliography) === text(note.bibliography);
  if (text(values.bibliography) && !byTypst && !typed(/--(citeproc|natbib|biblatex)|pandoc-citeproc|(^|\s)-[spNi]*C[spNi]*(\s|$)/)) {
    args.push('--citeproc');
  }
  if (!typst && name === 'dissertation' && text(values.book) && !typed(/--top-level-division/)) {
    args.push('--top-level-division=chapter');
  }
  return args.join(' ');
}

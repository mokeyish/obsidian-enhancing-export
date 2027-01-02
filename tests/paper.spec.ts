import { execSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  PAPERS,
  PaperContext,
  Values,
  changedValues,
  chosenVersion,
  previousValues,
  previousVersion,
  hasCitations,
  hasThanks,
  hasUnreadableProperties,
  lacksBibliography,
  insideQuotes,
  missingFiles,
  onDrive,
  optionKeys,
  paperArguments,
  paperOptions,
  pdfEngine,
  quote,
  rememberValues,
  selectedChoice,
  sharedValues,
  startValues,
  typstPath,
} from '../src/paper';

const root = path.join(module.path, '..');
const SECTIONS: Record<string, string> = { '.tex': 'section-numbering', '.typ': '' }; // The property that only the other format reads.
const context = (o: Partial<PaperContext> = {}): PaperContext => ({ note: {}, typst: true, otherArguments: '', dirs: [], ...o });
// Write expected arguments for the shell of this platform.
const shell = (args: string) =>
  args.replace(/"(.*?)"/g, (_, value) => quote(process.platform === 'win32' ? value.replaceAll('\\', '/') : value));

test('every included template has an entry, a preview, and reads the properties that its options set', () => {
  const files = fs.readdirSync(`${root}/textemplate`).filter(f => /\.(typ|tex)$/.test(f));
  expect([...new Set(files.map(f => path.parse(f).name))].sort()).toEqual(Object.keys(PAPERS).sort());
  expect(
    fs
      .readdirSync(`${root}/src/ui/previews`)
      .map(f => path.parse(f).name)
      .sort()
  ).toEqual(Object.keys(PAPERS).sort());
  for (const file of files) {
    const { name, ext } = path.parse(file);
    const source = fs.readFileSync(`${root}/textemplate/${file}`, 'utf8');
    const options = paperOptions(name, ext === '.typ');
    for (const key of options.flatMap(optionKeys)) {
      expect({
        file,
        key,
        read: source.includes(`$${key}$`) || source.includes(`(${key})$`) || ['final', 'csl', SECTIONS[ext]].includes(key),
      }).toEqual({
        file,
        key,
        read: true,
      });
    }
  }
});

test('an untouched dialog adds no arguments', () => {
  const note = { submission: true, journal: 'Cell' };
  for (const name of [...Object.keys(PAPERS), 'thesis', null]) {
    expect(paperArguments(name, startValues(name, note), context({ note }))).toBe('');
  }
});

test('the dialog wins over the note', () => {
  const note = { submission: true, journal: 'Cell' };
  const values = { ...startValues('elsevier', note), submission: false, journal: 'A & B' };
  expect(paperArguments('elsevier', values, context({ note }))).toBe(shell('-M "submission=false" -M "journal=A & B"'));
});

test('the version always starts from the note, and the other values are remembered for each template', () => {
  const values: Values = { submission: true, journal: 'Cell', bibliography: 'refs.bib' };
  const saved = rememberValues('elsevier', values, {});
  expect(startValues('elsevier', {}, saved)).toMatchObject({ submission: undefined, journal: 'Cell', bibliography: 'refs.bib' });
  expect(startValues('oup', {}, saved)).toMatchObject({ journal: undefined, bibliography: 'refs.bib' });
  expect(startValues('elsevier', { journal: 'Nature' }, saved).journal).toBe('Nature');
  // A value that comes from the note is not remembered for other notes.
  expect(startValues('oup', {}, rememberValues('oup', { journal: 'Cell' }, { journal: 'Cell' })).journal).toBeUndefined();
});

test('"Export with Previous" repeats a version that the user chose, and otherwise follows the note', () => {
  const note = { submission: false, final: true };
  const review = { submission: true, final: false };
  expect(chosenVersion('icml', { ...review, bibliography: 'refs.bib' }, { final: true })).toEqual(review);
  expect(chosenVersion('icml', { submission: true, final: false }, { final: false })).toEqual(review);
  expect(chosenVersion('icml', { ...startValues('icml', note) }, note)).toEqual({});
});

test('a version of the last export does not show the authors of a note that is now for review', () => {
  const last = { lastVersion: { submission: false, final: true }, lastChanges: { file: 'a.md', values: {} } };
  expect(previousVersion('a.md', {}, last)).toEqual(last.lastVersion);
  expect(previousVersion('a.md', { submission: true }, last)).toEqual({});
  // The note had it at the time, and the user chose another version.
  const chosen = { ...last, lastChanges: { file: 'a.md', values: { submission: false } } };
  expect(previousVersion('a.md', { submission: true }, chosen)).toEqual(last.lastVersion);
  expect(previousVersion('b.md', { submission: true }, chosen)).toEqual({});
  expect(previousVersion('b.md', {}, {})).toEqual({});
});

test('"Export with Previous" also leaves out a version among the changes of a note that is now for review', () => {
  const values = { final: true, journal: 'Cell' };
  const last = { lastVersion: { submission: false, final: true }, lastChanges: { file: 'a.md', values } };
  expect(previousValues('neurips', 'a.md', { submission: true, final: false, journal: 'Nature' }, last)).toEqual({ journal: 'Cell' });
  expect(previousValues('neurips', 'a.md', { final: false, journal: 'Nature' }, last)).toMatchObject(values);
  const note = { submission: true, final: false };
  const merged = { ...startValues('neurips', note), ...previousValues('neurips', 'a.md', note, last) }; // As in src/main.ts.
  expect(paperArguments('neurips', merged, context({ note }))).toBe(''); // The note decides.
  for (const submission of ['yes', 'true', 1]) {
    expect(previousValues('neurips', 'a.md', { submission, final: false }, last)).toEqual({ journal: 'Cell' });
  }
  const chosen = { ...last, lastChanges: { file: 'a.md', values: { ...values, submission: false } } };
  expect(previousValues('neurips', 'a.md', { submission: true, final: false }, chosen)).toMatchObject({ submission: false, final: true });
  expect(previousValues('neurips', 'b.md', { journal: 'Nature' }, last)).toEqual(last.lastVersion);
});

test('sources in the note itself need citeproc, also next to a file that Typst can read', () => {
  const note = { references: [{ id: 'a', title: 'One' }] };
  const both = { ...note, bibliography: 'refs.bib' };
  for (const typst of [true, false]) {
    expect(paperArguments('acm', {}, context({ note, typst }))).toBe('--citeproc');
    expect(paperArguments('acm', { bibliography: 'refs.bib' }, context({ note: both, typst }))).toBe('--citeproc');
    expect(paperArguments('acm', {}, context({ note, typst, otherArguments: '-C' }))).toBe('');
    expect(paperArguments('acm', {}, context({ note: { references: '[[Note]]' }, typst }))).toBe('');
  }
});

test('a bibliography turns on citations, unless the user already does that', () => {
  const values = { bibliography: 'refs.bib' };
  expect(paperArguments('icml', values, context())).toBe(shell('--bibliography="refs.bib" --citeproc'));
  expect(paperArguments('icml', values, context({ otherArguments: '--citeproc' }))).toBe(shell('--bibliography="refs.bib"'));
  expect(paperArguments('icml', {}, context())).toBe('');
  expect(paperArguments('icml', values, context({ note: values }))).toBe('');
  expect(paperArguments('icml', values, context({ note: values, typst: false }))).toBe('--citeproc');
});

test.each([
  ['Known [@smith2020].', true],
  ['As @smith2020 and [see -@li; p. 3] say.', true],
  ['---\nemail: "@me"\n---\nWrite `[@smith2024]` to cite.', false],
  ['```\n[@code]\n```\n%% [@hidden] %%', false],
  ['Mail me@example.com, see [[@smith2020]] and [@fig:one].', false],
])('only a real citation asks for a bibliography: %s', (markdown, cites) => {
  expect(hasCitations(markdown)).toBe(cites);
});

test('a bibliography can come from the dialog, the note or the arguments', () => {
  expect(lacksBibliography({}, context())).toBe(true);
  expect(lacksBibliography({ bibliography: 'refs.bib' }, context())).toBe(false);
  expect(lacksBibliography({}, context({ note: { references: [{ id: 'a' }] } }))).toBe(false);
  expect(lacksBibliography({}, context({ otherArguments: '--bibliography=refs.bib' }))).toBe(false);
});

test('the last PDF engine in the arguments counts, and not its options', () => {
  expect(pdfEngine('--pdf-engine=typst --pdf-engine-opt=--root=/')).toBe('typst');
  expect(pdfEngine('--pdf-engine=pdflatex --pdf-engine "/my tex/xelatex"')).toBe('/my tex/xelatex');
  expect(pdfEngine('--citeproc')).toBe('pdflatex');
});

test('chosen files are found in the vault', () => {
  const dirs = [`${root}/src`];
  expect(paperArguments('dissertation', { 'titlepage-logo': 'paper.ts' }, context({ dirs }))).toBe(
    shell(`-M "titlepage-logo=${typstPath(root)}/src/paper.ts"`)
  );
});

test('only the LaTeX book layout needs chapters from pandoc', () => {
  const values = { book: true };
  expect(paperArguments('dissertation', values, context({ typst: false }))).toBe(shell('-M "book=true" --top-level-division=chapter'));
  expect(paperArguments('dissertation', values, context())).toBe(shell('-M "book=true"'));
});

test('a mix in the note that no choice covers selects nothing', () => {
  const lists = PAPERS.dissertation.options.find(o => o.title === 'lists') as Parameters<typeof selectedChoice>[0];
  expect([{}, { lof: true, lot: true }, { lof: true }].map(v => selectedChoice(lists, v))).toEqual([0, 1, -1]);
});

(process.platform === 'win32' ? test.skip : test)('a quoted value reaches the command unchanged', () => {
  const value = 'a "b" $HOME `id` \\n \'c\' & d';
  expect(execSync(`printf %s ${quote(value)}`).toString()).toBe(value);
});

test('a change of template keeps the version and the bibliography, but not the options of the old template', () => {
  const edited = { submission: true, final: false, bibliography: 'refs.bib', journal: true };
  expect(sharedValues(edited)).toEqual({ submission: true, final: false, bibliography: 'refs.bib' });
});

test('citeproc never runs twice', () => {
  const values = { bibliography: 'refs.bib' };
  for (const otherArguments of ['-C', '-s -C --toc', '-Cs', '--citeproc', '--natbib']) {
    expect(paperArguments('icml', values, context({ otherArguments }))).toBe(shell('--bibliography="refs.bib"'));
  }
  expect(paperArguments('icml', values, context({ otherArguments: '--resource-path="/My-C x"' }))).toContain('--citeproc');
});

test('a cleared bibliography does not become an empty file name', () => {
  const note = { bibliography: 'refs.bib' };
  expect(paperArguments('icml', { bibliography: '' }, context({ note, otherArguments: '--citeproc' }))).toBe(
    shell('-M "bibliography=false"')
  );
});

test('LaTeX gets the path of a logo without escapes, which break a path such as iCloud~md~obsidian', () => {
  const values = { 'titlepage-logo': 'a~b.png' };
  expect(paperArguments('dissertation', values, context({ typst: false }))).toBe(shell('-V "titlepage-logo=a~b.png"'));
});

test('cmd.exe sees no special characters in a quoted value', () => {
  expect(quote('A "B & C" D', 'win32')).toBe('^"A \\^"B ^& C\\^" D^"');
  expect(quote('100% C:\\dir\\', 'win32')).toBe('^"100^% C:\\dir\\\\^"');
});

test('a version picked in any template also decides in every other template, whatever the note says', () => {
  const note = { final: true };
  const names = Object.keys(PAPERS).filter(n => PAPERS[n].options.some(o => o.forget));
  for (const from of names) {
    for (const option of PAPERS[from].options.filter(o => o.forget)) {
      const picked = ('choices' in option && option.choices[1].set) as Values;
      for (const to of names) {
        const values = { ...startValues(to, note), ...sharedValues(picked) };
        for (const typst of [true, false]) {
          expect(paperArguments(to, values, context({ note, typst }))).toBe(shell('-M "submission=true" -M "final=false"'));
        }
      }
    }
  }
});

test('a final note shows as the first version in a template without a final version', () => {
  const version = PAPERS.elsevier.options[0] as Parameters<typeof selectedChoice>[0];
  expect(selectedChoice(version, { final: true })).toBe(0);
});

test('a logo in the note is found in any form, and a web address is left to the filter', () => {
  const findLink = (link: string) => (link === 'logo.pdf' ? '/vault/files/logo.pdf' : undefined);
  const logo = (value: string) => {
    const note = { 'titlepage-logo': value };
    return [
      paperArguments('dissertation', note, context({ note, findLink })),
      missingFiles('dissertation', note, context({ note, findLink })),
    ];
  };
  for (const form of ['logo.pdf', '[[logo.pdf]]', '![[logo.pdf|80]]', '![](logo.pdf)']) {
    expect(logo(form)).toEqual([shell('-M "titlepage-logo=/vault/files/logo.pdf"'), []]);
  }
  for (const form of ['https://a.org/logo?b=1&c=2', '![](https://a.org/logo?b=1&c=2)']) {
    expect(logo(form)).toEqual([shell('-M "titlepage-logo=https://a.org/logo?b=1&c=2"'), []]);
  }
  expect(logo('gone.png')).toEqual(['', ['gone.png']]);
});

test('"Export with Previous" repeats every change that the user made to the same note', () => {
  const note = { book: false, lof: true, bibliography: 'a.bib' };
  const values = { ...startValues('dissertation', note), book: true, bibliography: '' };
  const saved = JSON.parse(JSON.stringify(changedValues(values, note)));
  expect(saved).toEqual({ book: true, bibliography: '' });
  const next = { ...startValues('dissertation', note, rememberValues('dissertation', values, note)), ...saved };
  const tex = context({ note, typst: false });
  expect(paperArguments('dissertation', next, tex)).toBe(paperArguments('dissertation', values, tex));
});

test('pandoc makes the citations if Typst cannot read the bibliography', () => {
  const args = (bibliography: unknown) => paperArguments('acm', { bibliography }, context({ note: { bibliography } }));
  expect(['refs.bib', 'refs.yml', ['a.bib', 'b.yaml']].map(args)).toEqual(['', '', '']);
  expect(['refs.json', ['a.bib', 'b.json']].map(args)).toEqual(['--citeproc', '--citeproc']);
});

test('without a template, a bibliography that does not exist does not stop the export', () => {
  const args = (bibliography: string) =>
    paperArguments(null, { bibliography }, context({ note: { bibliography }, typst: false, dirs: [`${root}/src`] }));
  expect(args('missing.bib')).toBe('');
  expect(args('paper.ts')).toBe('--citeproc');
});

test('a cleared text does not print the word false', () => {
  const note = { 'running-title': 'Short' };
  expect(paperArguments('biorxiv', { 'running-title': '' }, context({ note }))).toBe(shell('-M "running-title="'));
});

(process.platform === 'win32' ? test.skip : test)('a template name with special characters reaches the command unchanged', () => {
  const file = '/a/journal$draft`x`.typ';
  expect(execSync(`printf %s "${insideQuotes(file)}"`).toString()).toBe(file);
});

test('a citation style makes pandoc write the citations, and each template has its own', () => {
  const note = { bibliography: 'refs.bib' };
  const values = { ...note, csl: 'ieee.csl' };
  expect(paperArguments('ieee', values, context({ note }))).toBe(shell('--csl="ieee.csl" --citeproc'));
  expect(paperArguments('ieee', values, context({ note: values }))).toBe('');
  const saved = rememberValues('ieee', values, note);
  expect(startValues('ieee', note, saved).csl).toBe('ieee.csl');
  expect(startValues('apa', note, saved).csl).toBeUndefined();
  expect(missingFiles('ieee', values, context({ note }))).toEqual(['ieee.csl']);
});

test('Typst gets a Windows path without the drive, and only for files on the drive of the note', () => {
  expect(typstPath('C:\\my papers\\refs.bib', 'win32')).toBe('/my papers/refs.bib');
  expect(typstPath('..\\refs.bib', 'win32')).toBe('../refs.bib');
  expect(typstPath('/notes/c:\\refs.bib', 'darwin')).toBe('/notes/c:\\refs.bib');
  expect(onDrive('c:/refs.bib', 'C:\\notes', path.win32)).toBe(true);
  expect(onDrive('../refs.bib', 'D:\\notes', path.win32)).toBe(true);
  expect(onDrive('C:\\refs.bib', 'D:\\notes', path.win32)).toBe(false);
});

/** Return the arguments on Windows, without the quotes, for a note in D:\v\n and a vault in D:\v that have these files. */
const windowsArguments = (note: Values, chosen: Values = {}, o: Partial<PaperContext> = {}, files: string[] = []): string => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { value: 'win32' });
  try {
    let result: string;
    jest.isolateModules(() => {
      jest.doMock('path', () => path.win32);
      jest.doMock('fs', () => ({ existsSync: (file: string) => files.includes(file) }));
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const paper = require('../src/paper') as { paperArguments: typeof paperArguments };
      result = paper.paperArguments('dissertation', { ...note, ...chosen }, context({ note, dirs: ['D:\\v', 'D:\\v\\n'], ...o }));
    });
    return result.replace(/\^?"/g, '');
  } finally {
    Object.defineProperty(process, 'platform', platform);
    jest.dontMock('path').dontMock('fs');
  }
};

test.each([
  ['a file next to the note', { bibliography: 'refs.bib' }, {}, {}, ''],
  ['a file on the same drive', { bibliography: 'D:\\z\\refs.bib' }, {}, {}, '-M bibliography=/z/refs.bib'],
  ['a file on another drive', { bibliography: 'C:\\refs.bib' }, {}, {}, '-M bibliography=C:/refs.bib --citeproc'],
  ['a file for LaTeX', { bibliography: 'sub\\refs.bib' }, {}, { typst: false }, '-M bibliography=sub/refs.bib --citeproc'],
  ['a chosen style', { bibliography: 'sub\\refs.bib' }, { csl: 'D:\\a.csl' }, {}, '--csl=D:/a.csl -M bibliography=sub/refs.bib --citeproc'],
  ['a chosen file', { csl: 'sub\\a.csl' }, { bibliography: 'D:\\refs.bib' }, {}, '--bibliography=D:/refs.bib -M csl=sub/a.csl --citeproc'],
  ['a typed style', { csl: 'x\\two.csl' }, {}, { otherArguments: '--csl=one.csl' }, ''],
  ['a typed property', { csl: 'x\\two.csl' }, {}, { otherArguments: '-M "csl=one.csl"' }, ''],
])('on Windows, pandoc can read the paths of the note with %s', (_, note, chosen, o, expected) => {
  expect(windowsArguments(note, chosen, o)).toBe(expected);
});

test('on Windows, a bibliography next to the note comes before one in the vault', () => {
  const files = ['D:\\v\\sub\\refs.bib', 'D:\\v\\n\\sub\\refs.bib'];
  expect(windowsArguments({ bibliography: 'sub\\refs.bib' }, {}, {}, files)).toBe('-M bibliography=sub/refs.bib');
  expect(windowsArguments({ bibliography: 'sub\\refs.bib' }, {}, {}, files.slice(0, 1))).toBe('-M bibliography=/v/sub/refs.bib');
});

test('on Windows, Typst gets a logo without the drive, and the filter copies one from another drive', () => {
  const logo = (file: string, o = {}) => windowsArguments({}, { 'titlepage-logo': file }, o, [file]);
  expect(logo('D:\\pics\\logo.png')).toBe('-M titlepage-logo=/pics/logo.png');
  expect(logo('C:\\pics\\logo.png')).toBe('-M titlepage-logo=C:/pics/logo.png');
  expect(logo('C:\\pics\\logo.png', { typst: false })).toBe('-V titlepage-logo=C:/pics/logo.png');
});

test('Typst gets the full path of a bibliography that is not next to the note', () => {
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-'));
  fs.writeFileSync(`${vault}/refs.bib`, '');
  const args = (bibliography: string) =>
    paperArguments('acm', { bibliography }, context({ note: { bibliography }, dirs: [vault, path.join(vault, 'papers')] }));
  expect(args('refs.bib')).toBe(shell(`-M "bibliography=${typstPath(path.join(vault, 'refs.bib'))}"`));
  expect(args('../refs.bib')).toBe('');
  expect(args('missing.bib')).toBe(''); // The error of Typst names it.
  fs.writeFileSync(`${vault}/ieee.csl`, '');
  const note = { bibliography: 'refs.bib', csl: 'ieee.csl' };
  expect(paperArguments('acm', note, context({ note, dirs: [vault, path.join(vault, 'papers')] }))).toBe(
    shell(`-M "bibliography=${typstPath(path.join(vault, 'refs.bib'))}" -M "csl=${typstPath(path.join(vault, 'ieee.csl'))}"`)
  );
  fs.rmSync(vault, { recursive: true });
});

test.each([
  ['---\ntitle: Fast: new\n---\nText', true],
  ['---\n---\nText\n\n---\n', false],
  ['---\n\n---\nText', false],
  ['Text\n\n---\na: b: c\n---\n', false],
])('finds properties that Obsidian cannot read in %j', (note, expected) => {
  expect(hasUnreadableProperties(note, {})).toBe(expected);
  expect(hasUnreadableProperties(note, { title: 'Fast' })).toBe(false);
});

test.each([
  ['# Acknowledgements', true],
  ['Text\n\n## 5. Funding\n', true],
  ['### Acknowledgment', true],
  ['We thank them for the funding.\n\n# Methods', false],
])('finds a section that can name the authors in %j', (note, expected) => {
  expect(hasThanks(note)).toBe(expected);
});

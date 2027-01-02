import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import { devNull, tmpdir } from 'os';
import path from 'path';
import { exec } from './common';
import { paperOptions, typstPath } from '../src/paper';
import starter from '../src/starter';
import { embedPaths, OBSIDIAN_EXTENSIONS } from '../src/utils';
import type { TFile } from 'obsidian';

const FORMAT = `markdown+wikilinks_title_after_pipe${OBSIDIAN_EXTENSIONS}`;
const embedsFile = (embeds: object) => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'embeds é-')), 'embeds.json');
  writeFileSync(file, JSON.stringify(embeds));
  return file;
};
const convert = (format: string, note: string, args = '', embeds?: object, env: Record<string, string> = {}) =>
  exec(`pandoc ${args} --resource-path=./markdowns/vault -L ../lua/obsidian.lua -f ${FORMAT} -t ${format} --wrap=none`, {
    lineSeparator: '\n',
    input: note,
    env: embeds ? { ...env, OBSIDIAN_EMBEDS: embedsFile(embeds) } : env,
  });
let latex: string;
let typst: string;

beforeAll(async () => {
  const note = readFileSync(path.join(__dirname, 'markdowns/obsidian-paper.md'), 'utf-8');
  [latex, typst] = await Promise.all([convert('latex', note), convert('typst', note)]);
});

test('reads the width of a picture, and does not print it or the file name as the caption', () => {
  expect(latex.match(/\\caption\{.*?\}/g).slice(0, 3)).toEqual(['\\caption{Loss of \\(x_i\\).}', '\\caption{Wide.}', '\\caption{1}']);
  for (const inches of ['3.125in', '2.083in', '9.375in', '0.5in', '1in']) {
    expect(latex).toContain(`width=${inches}`);
  }
  expect(latex).toContain('width=0.5\\');
  expect(latex).toMatch(/\\resizebox\{[^\n]*width=9\.375in/); // not wider than the column
  expect(typst).toContain('calc.min(9.375in, size.width)');
  for (const output of [latex, typst]) {
    expect(output).not.toMatch(/\|\d/);
    expect(output).not.toContain('fig.png\\');
  }
});

test('points a link to a block id at the number of a figure, a table or an equation', () => {
  expect(latex).toContain(
    'Refs: \\figurename~\\ref{block-fig-loss}, \\tablename~\\ref{block-tab-scores}, Equation~(\\ref{block-eq-energy}), ' +
      '\\hyperref[block-claim]{the claim}, \\hyperref[block-fig-loss]{alias}, \\hyperref[block-task]{task}, \\hyperref[block-bare]{bare}, \\^{}gone, empty.'
  );
  for (const id of ['fig-loss', 'tab-scores', 'eq-energy', 'claim']) {
    expect(latex).toContain(`\\label{block-${id}}`);
    expect(typst).toContain(`<block-${id}>`);
  }
  expect(typst).toContain('#ref(<block-fig-loss>), #ref(<block-tab-scores>), #link(<block-eq-energy>)[Equation');
  expect(latex.match(/\\caption\{/g)).toHaveLength(5); // none for the table without a caption
  expect(latex).not.toContain('☐'); // LaTeX stops at it, so pandoc writes a square.
  expect(latex).toContain('\\square');
  for (const output of [latex, typst]) {
    expect(output).not.toMatch(/\^(\{\})?(fig|tab|eq|claim)/);
    expect(output).toMatch(/Area 10 \\?\^(\{\})?2/); // not an id
  }
});

test('prints callouts with their title', () => {
  for (const output of [latex, typst]) {
    expect(output).not.toMatch(/\[!|!note/);
    expect(output).toContain('Only a body.');
  }
  expect(latex).toMatch(/\\textbf\{My \\emph\{title\}\}\n\nBody of the callout\./);
  expect(latex).toContain('\\textbf{Tip}');
});

test('keeps the meaning of HTML tags', () => {
  expect(latex).toContain('H\\textsubscript{2}O, 10\\textsuperscript{3}, one\\\\\ntwo, \\ul{under}.');
  expect(typst).toContain('H#sub[2]');
});

test('highlights only what LaTeX can highlight', () => {
  expect(latex).toContain('Highlights: \\hl{plain}, with \\href{https://example.org}{a link}.');
});

test('writes symbols that stop pdflatex as math, but not in a text in Greek', async () => {
  const line = latex.match(/Symbols: .*/)[0];
  expect(line).toMatch(
    /TGF-\\\(\\beta ?\\\), 5 \\textmu\{\}m, \\\(\\leq ?\\\), 10\\textsuperscript\{\\\(-3\\\)\}, H\\textsubscript\{\\\(2\\\)\}O, café/
  );
  expect(typst).toContain('TGF-β');
  expect(await convert('latex', 'η γλώσσα')).toBe('η γλώσσα\n');
  expect(await convert('latex', '| α | β | γ | δ |\n| - | - | - | - |\n| 1 | 2 | 3 | 4 |')).toContain('\\alpha');
});

test('puts the text of another note in place, and warns about a missing one', () => {
  for (const output of [latex, typst]) {
    expect(output).toContain('Text of the part.');
    expect(output).toContain('Note of the part.');
    expect(output).toContain('Figure of the part.');
    expect(output).not.toMatch(/Before the heading|Other part|Not the title/);
    expect(output).toContain('Missing note');
  }
});

test.each([
  ['latex', '\\figurename~\\ref{fig:a}, \\tablename~\\ref{tbl:a}, Equation~(\\ref{eq:a}), see \\figurename~\\ref{fig:a}, left and'],
  ['typst', '#ref(<fig:a>), #ref(<tbl:a>), #link(<eq:a>)[Equation'],
])('resolves @fig:one in %s only when asked, because pandoc-crossref can do it', async (format, expected) => {
  const note =
    '![A.](a.png){#fig:a}\n\n| a |\n| - |\n| b |\n\n: T. {#tbl:a}\n\n$$ x $$ {#eq:a}\n\nSee @fig:a, @tbl:a, @eq:a, [see @fig:a, left] and @smith.';
  const output = await convert(format, note, '-M resolve-references=true');
  expect(output).toContain(`See ${expected}`);
  expect(output).not.toMatch(/\{\\?#/);
  expect(output).toContain('smith');
  expect(await convert(format, note)).not.toContain(`See ${expected}`);
});

test.each(['latex', 'typst'])('the starting note has no dead reference in %s', async format => {
  const note = starter('neurips');
  const output = await convert(format, note);
  expect(output).toContain(format === 'latex' ? '\\tablename~\\ref{block-tab-scores}' : '#ref(<block-tab-scores>)');
  expect(note).not.toContain('bibliography:');
});

test('a heading directly after a list ends the list, also a nested one', async () => {
  const output = await convert('html', '1. one\n   - two\n## Next\nText.\n\n- # In a list');
  expect(output).toMatch(/<\/ol>\s*<h2 id="next">Next<\/h2>\s*<p>Text\.<\/p>\s*<ul>\s*<li><h1/);
});

test.each([
  ['Comment', 'Public text.'],
  ['other/Methods', 'The right methods.'],
  ['Blocks#Results#Summary', 'Of the results.'],
  ['Blocks#^tab', 'cell one'],
  ['Blocks#^captioned', 'cell two'],
])('embeds the right part of ![[%s]]', async (link, expected) => {
  const output = await convert('plain', `Start.\n\n![[${link}]]\n\nEnd.`, '--resource-path=./markdowns');
  expect(output).toContain(expected);
  expect(output).not.toMatch(/Secret|wrong|Of the methods|\^/);
});

test('takes the files that Obsidian found, and never another one with the same name', async () => {
  const vault = path.join(__dirname, 'markdowns/vault');
  const right = path.join(__dirname, 'markdowns/other/Methods.md');
  const note = '![[Methods]]\n\n![[Blocks#Results]]\n\n![[fig.png]]\n\n![[fig.png|300]]\n\n![[fig.png|Caption.]]';
  const embeds = { '': { 'Methods': right, 'fig.png': `${vault}/100% b/fig.png` } };
  const output = await convert('latex', note, '', embeds);
  expect(output).toContain('The right methods.');
  expect(output).not.toMatch(/wrong|Of the results/); // Obsidian did not find Blocks.
  expect(output.match(/\{[^{}]*100[^{}]*fig\.png\}/g)).toHaveLength(3);
  expect(output.match(/\\caption\{.*?\}/g)).toEqual(['\\caption{Caption.}']);
});

test('reads the files that the plugin names, also in a section of the same note and for two ways to write a link', async () => {
  const file = (path: string) => ({ path, name: path.split('/').pop(), extension: path.split('.').pop() }) as TFile;
  const [self, methods, picture, single] = ['vault/Self.md', 'other/Methods.md', 'a/same.png', 'a/one.png'].map(file);
  const links = new Map(Object.entries({ '': self, 'Methods': methods, 'same.png': picture, 'a/same.png': picture, 'one.png': single }));
  const names = ['same.png', 'same.png', 'one.png'];
  const embeds = embedPaths(
    new Map([
      [self, links],
      [methods, new Map()],
    ]),
    path.join(__dirname, 'markdowns'),
    names
  );
  const note = readFileSync(path.join(__dirname, 'markdowns/vault/Self.md'), 'utf-8');
  const output = await convert('latex', note, '', embeds);
  expect(output.match(/The right methods\./g)).toHaveLength(2);
  expect(output.match(/markdowns\/a\/same\.png\}/g)).toHaveLength(6);
  expect(output.match(/\\includegraphics(\[[^\]]*\])?\{one\.png\}/g)).toHaveLength(2); // A name that no other file has stays as it is.
  expect(output).not.toMatch(/caption|wrong/);
});

test('a new dissertation has one author and the texts of the cover page, which the template reads', () => {
  const properties = starter('dissertation').split('---')[1];
  const names = [...properties.matchAll(/^([\w-]+):/gm)].map(m => m[1]);
  expect(names).toEqual(expect.arrayContaining(['author', 'text1', 'text4', 'acknowledgements', 'declaration']));
  const template = readFileSync(path.join(__dirname, '../textemplate/dissertation.typ'), 'utf-8');
  expect(names.filter(name => !template.includes(`$${name}$`) && !template.includes(`(${name})$`))).toEqual([]);
});

test('a link to an embedded chapter goes to its figure or heading, and a link without a target gives a warning', async () => {
  const note = '![[Chapter 1]]\n\nSee [[Chapter 1#^fig-red]], [[Chapter 1#First steps|there]], [[Other#^fig-red]] and [[#^fig-zwei]].';
  const output = await convert('latex', note);
  expect(output).toContain(
    'See \\figurename~\\ref{block-fig-red}, \\hyperref[first-steps]{there}, Other\\#\\^{}fig-red and \\^{}fig-zwei.'
  );
  expect(await convert('latex', note, `2>&1 >${devNull}`)).toBe('No target for the link #^fig-zwei\n');
});

test.each([
  ['## Intro\n\n### Data', 'true', ['section{Intro}', 'subsection{Data}']],
  ['# A\n\n## Intro', 'true', ['section{A}', 'subsection{Intro}']],
  ['## Intro', '', ['subsection{Intro}']],
])('a paper from %j starts with section 1', async (note, paper, expected) => {
  const output = await exec(`pandoc -L ../lua/obsidian.lua -f ${FORMAT} -t latex`, {
    lineSeparator: '\n',
    input: note,
    env: { OBSIDIAN_PAPER: paper },
  });
  expect(output.match(/(sub)*section\{\w+\}/g)).toEqual(expected);
});

test.each([
  ['title: T', '# A\n\nSee [@a].', 'References'],
  ['lang: de', '# A\n\nSee [@a].', ''],
  ['reference-section-title: Sources', '# A\n\nSee [@a].', 'Sources'],
  ['title: T', '# A\n\nSee [@a].\n\n# Bibliography', ''],
])('a paper with %j and %j has the title %j above its sources', async (property, text, expected) => {
  const source = 'references:\n  - id: a\n    title: One';
  const note = `---\n${property}\n${source}\n---\n\n${text}`;
  const output = await exec(`pandoc -L ../lua/obsidian.lua --citeproc -f ${FORMAT} -t latex`, {
    lineSeparator: '\n',
    input: note,
    env: { OBSIDIAN_PAPER: 'true' },
  });
  expect(output).toContain('One');
  expect([...output.matchAll(/section\*?\{(.+?)\}/g)].map(m => m[1])).toEqual(
    [...text.matchAll(/# (\w+)/g)].map(m => m[1]).concat(expected || [])
  );
});

test('points \\eqref and \\ref at the label of an equation', async () => {
  const note = '$$ a = b \\label{eq:one} $$\n\nSee \\eqref{eq:one}, \\ref{eq:one} and $\\eqref{eq:one}$.';
  const args = '-M resolve-references=true';
  const [tex, typ] = await Promise.all([convert('latex', note, args), convert('typst', note, args)]);
  expect(tex).toContain('\\begin{equation}\\label{eq:one}a = b\\end{equation}');
  expect(tex).toContain('See \\eqref{eq:one}, \\ref{eq:one} and \\(\\eqref{eq:one}\\).');
  expect(typ).toContain('$ a = b $<eq:one>]');
  const link = (form: string) => `#link(<eq:one>)[#context numbering("${form}", ..counter(math.equation).at(<eq:one>))]`;
  expect(typ).toContain(`See ${link('(1)')}, ${link('1')} and ${link('(1)')}.`);
});

test('keeps the labels of aligned lines in LaTeX', async () => {
  const note = '$$\\begin{align} a &= b \\label{eq:a} \\\\ c &= d \\label{eq:c} \\end{align}$$\n\nSee \\eqref{eq:c}.';
  const args = '-M resolve-references=true';
  expect(await convert('latex', note, args)).toMatch(/b \\label\{eq:a\} \\\\ c &= d \\label\{eq:c\}/);
  expect(await convert('typst', note, args)).toContain('See #link(<eq:a>)');
});

test('a link to one of two embedded chapters never goes to the other one', async () => {
  const links = ['#First steps|a', '#methods|b', '#methods', '#^fig-green', '#^fig-red|c', '#Gone|d']
    .map(link => `[[Chapter 2${link}]]`)
    .join(', ');
  const note = `![[Chapter 1]]\n\n![[Chapter 2]]\n\nSee ${links}, [web](https://x.org/Chapter%202#methods).`;
  const [tex, typ] = await Promise.all([convert('latex', note), convert('typst', note)]);
  expect(tex).toContain(
    'See \\hyperref[first-steps-1]{a}, \\hyperref[methods]{b}, \\hyperref[methods]{methods}, \\figurename~\\ref{block-fig-green}, \\hyperref[block-fig-red-2]{c}, d, \\href{https://x.org/Chapter\\%202\\#methods}{web}.'
  );
  expect(typ.replaceAll('];', ']')).toContain(
    'See #link(<first-steps-1>)[a], #link(<methods>)[b], #link(<methods>)[methods], #ref(<block-fig-green>), #link(<block-fig-red-2>)[c], d, #link("https://x.org/Chapter%202#methods")[web].'
  );
  expect(tex).not.toContain('obsidian-note');
  expect(await convert('latex', note, `2>&1 >${devNull}`)).toBe('No target for the link #Gone\n');
});

test('a link finds the heading in the right one of two embedded notes with the same name', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'vault-'));
  for (const folder of ['a', 'b']) {
    mkdirSync(path.join(dir, folder));
    writeFileSync(path.join(dir, folder, 'Methods.md'), '# Details\n\nText.\n');
  }
  const note = '![[a/Methods]]\n\n![[b/Methods]]\n\nSee [[b/Methods#Details|b]], [[a/Methods#Details|a]], [[Methods#Details|any]].';
  const embeds = { '': { 'a/Methods': `${dir}/a/Methods.md`, 'b/Methods': `${dir}/b/Methods.md` } };
  expect(await convert('latex', note, '', embeds)).toContain(
    'See \\hyperref[details-1]{b}, \\hyperref[details]{a}, \\hyperref[details]{any}.'
  );
});

test('a link inside an embedded note stays in that note', async () => {
  const note = '# First steps\n\n![[Links]]\n\nSee [[#First steps|main]].';
  const output = await convert('latex', note);
  const after = await convert('latex', '![[Links]]\n\n# First steps\n\nSee [[#First steps|main]].');
  expect(after).toContain('Inside: \\hyperref[first-steps]{own}');
  expect(after).toContain('See \\hyperref[first-steps-1]{main}.');
  expect(output).toContain('Inside: \\hyperref[first-steps-1]{own}, \\hyperref[box]{box}, gone.');
  expect(output).toContain('See \\hyperref[first-steps]{main}.');
  expect(output).not.toContain('obsidian-note');
});

test('the id of a heading does not show its comment, and an id that the author chose stays', async () => {
  const headings = [
    ['# Methods %%secret one%%', 'methods'],
    ['# Evaluation %%results secret%% {#sec:results}', 'sec:results'],
    ['# Results %%c%% {#sec:data}', 'sec:data'],
    ['# Methods', 'methods-1'],
    ['# The $\\alpha$ model %%it is a secret%%', 'the-alpha-model'],
    ['# Loss[^1] %%2 secrets%%', 'loss'],
    ['# %%2024 secret%% Data', 'data'],
    ['# 2 %%2nd secret%% Code', 'code'],
    ['# Start %%secret', 'start'],
  ];
  const text = `${headings.map(h => h[0]).join('\n\n')}\n\nHidden.%%\n\nSee [it](#sec:results).\n\n[^1]: A note.\n`;
  const dir = mkdtempSync(path.join(tmpdir(), 'vault-'));
  const [main, part] = ['Main', 'Part'].map(name => path.join(dir, `${name}.md`));
  writeFileSync(part, text);
  for (const note of [text, '![[Part]]\n']) {
    writeFileSync(main, note);
    const [tex, typ] = await Promise.all(['latex', 'typst'].map(format => convert(format, '', `"${main}"`, { '': { Part: part } })));
    expect(tex.match(/(?<=\\label\{).*?(?=\})/g)).toEqual(headings.map(h => h[1]));
    expect(tex).toContain('\\hyperref[sec:results]{it}');
    for (const output of [tex, typ]) {
      expect(output).not.toMatch(/secret|2024|2nd/);
    }
  }
});

test('a link prefers the heading of its own note, also if the heading is written as its id', async () => {
  const note = '![[Low]]\n\n# methods\n\n# 方法\n\nSee [[#methods]] and [[#方法]].';
  expect(await convert('latex', note)).toContain('See \\hyperref[methods-1]{methods} and \\hyperref[ux65b9ux6cd5-1]{方法}.');
});

test('a Markdown link goes to the heading with that id, and not to one with that text', async () => {
  const note = '# Introduction {#intro}\n\n# Intro\n\nSee [the introduction](#intro) and [Introduction].';
  expect(await convert('latex', note)).toContain('See \\hyperref[intro]{the introduction} and \\hyperref[intro]{Introduction}.');
  const main = '# Introduction {#own}\n\n![[Ids]]\n\nSee [it](#own).';
  const output = await convert('latex', main);
  expect(output).toContain('Inside \\hyperref[intro]{it}.');
  expect(output).toContain('See \\hyperref[own]{it}.');
});

test('a link goes to the heading of its own note if two notes chose the same id', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'vault-'));
  const embeds: Record<string, string> = {};
  for (const name of ['One', 'Two']) {
    embeds[name] = path.join(dir, `${name}.md`);
    writeFileSync(embeds[name], `# ${name} {#sec:a}\n\n# Intro\n\nIn ${name}: [it](#sec:a).\n`);
  }
  const note = '# Main {#sec:a}\n\n![[One]]\n\n![[Two]]\n\n# Start {#intro}\n\nSee [it](#sec:a) and [this](#intro).';
  const output = await convert('latex', note, '-M resolve-references=true', { '': embeds });
  expect(output).toContain('In One: \\hyperref[sec:a-1]{it}.');
  expect(output).toContain('In Two: \\hyperref[sec:a-2]{it}.');
  expect(output).toContain('See \\hyperref[sec:a]{it} and \\hyperref[intro-2]{this}.');
});

test('links work in a section that a note embeds from itself', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'vault-'));
  const file = path.join(dir, 'Me.md');
  writeFileSync(
    file,
    '# Intro\n\n![Red.](a.png) ^fig-one\n\n# Results\n\nSee [[#Intro|it]], [[#^fig-one]].\n\nA claim. ^claim\n\nSee [[Me#^claim|that]].\n\n![[#Results]]\n'
  );
  const output = await convert('latex', '', `"${file}"`, { '': { '': file } });
  expect(output.match(/See \\hyperref\[block-claim\]\{that\}\./g)).toHaveLength(2);
  expect(output.match(/See \\hyperref\[intro\]\{it\}, \\figurename~\\ref\{block-fig-one\}\./g)).toHaveLength(2);
});

test('two embedded notes can use the same block id', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'vault-'));
  const [a, b] = ['A', 'B'].map(name => path.join(dir, `${name}.md`));
  writeFileSync(a, '![One.](a.png) ^fig-a\n\nIn A: [[#^fig-a]].\n');
  writeFileSync(b, '![Two.](b.png) ^fig-a\n\n![Three.](c.png) ^fig-a-2\n\nIn B: [[#^fig-a]].\n');
  const note = '![[A]]\n\n![[B]]\n\nSee [[A#^fig-a]] and [[B#^fig-a]], [[B#^fig-a-2]].';
  const [tex, typ] = await Promise.all(['latex', 'typst'].map(format => convert(format, note, '', { '': { A: a, B: b } })));
  const [one, two] = ['\\figurename~\\ref{block-fig-a}', '\\figurename~\\ref{block-fig-a-2}'];
  expect(tex).toContain(`In A: ${one}.`);
  expect(tex).toContain(`In B: ${two}.`);
  expect(tex).toContain(`See ${one} and ${two}, \\figurename~\\ref{block-fig-a-2-2}.`);
  expect(typ).toContain('See #ref(<block-fig-a>) and #ref(<block-fig-a-2>),');
});

test('an equation can have an odd label, the label of another equation, or also a block id', async () => {
  const note = '$$ a \\label{eq:a/b 1} $$ ^eq-one\n\n$$ b \\label{eq:a/b 1} $$\n\nSee \\ref{eq:a/b 1} and [[#^eq-one]].';
  const args = '-M resolve-references=true';
  const [tex, typ] = await Promise.all([convert('latex', note, args), convert('typst', note, args)]);
  expect(tex).toContain('See \\ref{eq:a/b 1} and Equation~(\\ref{eq:a/b 1}).');
  expect(typ.match(/<eq:a-b-1>\]$/gm)).toHaveLength(1);
  expect(typ).toContain('<eq:a-b-1-2>]');
  expect(typ).toMatch(/See #link\(<eq:a-b-1>\)\[.*\] and #link\(<eq:a-b-1>\)\[Equation/);
});

test('the label of an equation in Typst is never the one of a heading', async () => {
  const note = '# Loss\n\n$$ a \\label{loss} $$ ^eq-l\n\nSee \\eqref{loss} and [[#^eq-l]].';
  const typ = await convert('typst', note, '-M resolve-references=true');
  expect(typ).toContain('\n<loss>\n');
  expect(typ).toContain('$<eq:loss>]');
  expect(typ).toMatch(/See #link\(<eq:loss>\)\[.*\] and #link\(<eq:loss>\)\[Equation/);
});

// With this language, macOS counts some bytes of other letters as letters. Windows always does.
const LANGUAGE = { LC_ALL: 'en_US.UTF-8' };

test.each(['Navier–Stokes', 'eq:a→b', 'eq:α', ':a', ''])('Typst can read the label %j', async label => {
  const note = `$$ a \\label{${label}} $$\n\nSee \\eqref{${label}}.`;
  const typ = await convert('typst', note, '-M resolve-references=true', undefined, LANGUAGE);
  const id = typ.match(/<([^>]*)>\]$/m)[1];
  expect(id).toMatch(/^[a-zA-Z0-9][\w:.-]*$/);
  expect(typ).toContain(`See #link(<${id}>)`);
});

test('prints check marks in LaTeX, and leaves out other emoji with a warning', async () => {
  const note = 'Done ✅ and ✓, not ❌ or ✗. Go 🚀now ⚠️ 1️⃣⭐⏳.';
  expect(await convert('latex', note)).toBe(
    'Done \\(\\checkmark \\) and \\(\\checkmark \\), not \\(\\times \\) or \\(\\times \\). Go now 1.\n'
  );
  expect(await convert('latex', note, `2>&1 >${devNull}`)).toBe(
    'LaTeX cannot print 🚀\nLaTeX cannot print ⚠\nLaTeX cannot print ⭐\nLaTeX cannot print ⏳\n'
  );
  expect(await convert('typst', note)).toContain('🚀');
});

test('centres pictures that share a paragraph', async () => {
  const note = '![[fig.png|100]] ![[fig.png|100]]';
  const [tex, typ] = await Promise.all([convert('latex', note), convert('typst', note)]);
  expect(tex).toMatch(/^\\begin\{center\}.*includegraphics.*includegraphics.*\\end\{center\}$/m);
  expect(typ).toMatch(/^#align\(center\)\[.*image.*image.*\]$/m);
});

test('text between two rules is not a table', async () => {
  expect(await convert('latex', 'Above.\n\n---\nBelow the rule.\n\n---\n\nEnd.')).not.toContain('longtable');
});

const STYLE = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Test</title><id>http://example.org/test</id><updated>2020-01-01T00:00:00+00:00</updated></info>
  <citation><layout><text value="cited"/></layout></citation>
  <bibliography><layout><text value="Style of the test"/></layout></bibliography>
</style>`;

const templates = readdirSync(path.join(__dirname, '../textemplate'));
const paperTemplates = {
  typ: templates.filter(name => name.endsWith('.typ')),
  tex: templates.filter(name => name.endsWith('.tex') && name !== 'dissertation.tex'),
};

test.each(['typ', 'tex'] as const)('the .%s templates share one "pandoc support" block', extension => {
  const blocks = paperTemplates[extension].map(
    name =>
      readFileSync(path.join(__dirname, '../textemplate', name), 'utf-8').match(/---- pandoc support[^]*---- end of pandoc support/)?.[0]
  );
  expect(blocks[0]).toBeDefined();
  expect(new Set(blocks).size).toBe(1);
});

test.each(templates.filter(name => name.endsWith('.tex')))('%s is for review if a note is also final, as in Typst', async name => {
  const print = (version: string) =>
    convert('latex', `---\ntitle: T\nauthor: Zoe\n${version}\n---\n\nText.`, `--template=../textemplate/${name}`);
  expect(await print('submission: true\nfinal: true')).toBe(await print('submission: true'));
});

const missing = ['typst --version', 'pdftotext -v'].some(program => [1, 127].includes(spawnSync(program, { shell: true }).status));
(missing ? test.skip : test).each(paperTemplates.typ)(
  '%s prints a paper for review, without the author if the review is blind',
  async name => {
    const table = `| Method | Value | Other |\n| - | - | - |\n| ${'long words '.repeat(20)} | $1 + 2$ | **bold text** |\n`;
    const note = `---\ntitle: A title\nauthor: Zoe Quimbleton\nauthor-note: Quimbleton thanks a friend.\nsubmission: true\n---\n\n# Results\n\nBody of the paper.\n\n${table}`;
    const pdf = path.join(mkdtempSync(path.join(tmpdir(), 'paper-')), 'paper.pdf');
    await convert('typst', note, `-o "${pdf}" --pdf-engine=typst --template=../textemplate/${name}`);
    const text = await exec(`pdftotext "${pdf}" -`, { lineSeparator: '\n' });
    expect(text).toContain('Body of the paper.');
    expect(text).toMatch(/bold\s+text/);
    const blind = paperOptions(path.parse(name).name, true).some(option => option.title === 'version');
    expect(text.includes('Quimbleton')).toBe(!blind);
  }
);

(missing ? test.skip : test)('apa.typ prints the author note if the paper is not for review', async () => {
  const pdf = path.join(mkdtempSync(path.join(tmpdir(), 'paper-')), 'paper.pdf');
  const note = '---\ntitle: A title\nauthor: Zoe Quimbleton\nauthor-note: Quimbleton thanks a friend.\n---\n\nBody.';
  await convert('typst', note, `-o "${pdf}" --pdf-engine=typst --template=../textemplate/apa.typ`);
  expect(await exec(`pdftotext "${pdf}" -`, { lineSeparator: '\n' })).toContain('thanks a friend');
});

(missing ? test.skip : test).each(paperTemplates.typ)('%s finds a citation style in a folder such as the one of iCloud', async name => {
  const dir = path.join(mkdtempSync(path.join(tmpdir(), 'paper-')), `my vault${' long name'.repeat(6)}`, 'iCloud~md~obsidian');
  mkdirSync(dir, { recursive: true });
  const csl = path.join(dir, 'my_style.csl');
  writeFileSync(csl, STYLE);
  writeFileSync(path.join(dir, 'refs.bib'), '@book{a, title={One Title}, author={Quimbleton, Zoe}, year={2020}}');
  const args = `-M "csl=${typstPath(csl)}" -M "bibliography=${typstPath(path.join(dir, 'refs.bib'))}" --pdf-engine-opt=--root=/`;
  await convert('typst', 'See [@a].', `-o "${dir}/paper.pdf" --pdf-engine=typst --template=../textemplate/${name} ${args}`);
  expect(await exec(`pdftotext "${dir}/paper.pdf" -`, { lineSeparator: '\n' })).toContain('Style of the test');
});

(missing ? test.skip : test).each(paperTemplates.typ)('%s prints only the number for \\ref, and reads refs.YAML', async name => {
  const dir = mkdtempSync(path.join(tmpdir(), 'paper-'));
  writeFileSync(path.join(dir, 'refs.YAML'), 'a:\n  type: book\n  title: One Title\n  author: Quimbleton, Zoe\n  date: 2020\n');
  writeFileSync(path.join(dir, 'one.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><path d="M0 0h9v9z"/></svg>');
  const note = `| a |\n| - |\n| b |\n\n: T. {#tbl:a}\n\n![F.](${typstPath(dir)}/one.svg){#fig:a}\n\nSee \\ref{tbl:a} and @tbl:a.\n\nLook at \\ref{fig:a} and @fig:a.\n\nCited [@a].`;
  const args = `-M resolve-references=true -M "bibliography=${typstPath(dir)}/refs.YAML" --pdf-engine=typst --pdf-engine-opt=--root=/`;
  await convert('typst', note, `-o "${dir}/paper.pdf" --template=../textemplate/${name} ${args}`);
  const text = (await exec(`pdftotext "${dir}/paper.pdf" -`, { lineSeparator: '\n' })).replace(/\s+/g, ' ');
  expect(text).toMatch(/See (1|I) and Table \1\./i);
  expect(text).toMatch(/Look at 1 and Fig(ure|\.)? 1\./i);
  expect(text).not.toContain('a?');
});

const noLatex = spawnSync('kpsewhich llncs.cls', { shell: true }).status !== 0;
(noLatex ? test.skip : test)('LaTeX prints wide tables with equations, merged cells and emoji', async () => {
  const merged = [
    '+---+-------+',
    '| A | B     |',
    '|   +---+---+',
    '|   | C | D |',
    '+===+===+===+',
    '| x | y | z |',
    '+---+---+---+',
  ].join('\n');
  const wide = `| Name $a + b$ | Notes |\n| --- | --- |\n| Gauss | The sum $a + b$ ✅ ⭐ ${'is in a long text '.repeat(9)} |`;
  const pdf = path.join(mkdtempSync(path.join(tmpdir(), 'paper-')), 'paper.pdf');
  await convert('latex', `# Results\n\n${wide}\n\n${merged}\n\nThe last line.`, `-o "${pdf}" --template=../textemplate/lncs.tex`);
  expect(readFileSync(pdf).length).toBeGreaterThan(1000);
});

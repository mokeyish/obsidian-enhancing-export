import { readFileSync } from 'fs';
import path from 'path';
import { exec } from './common';
import starter from '../src/starter';
import { embedPaths, OBSIDIAN_EXTENSIONS } from '../src/utils';
import type { TFile } from 'obsidian';

const FORMAT = `markdown+wikilinks_title_after_pipe${OBSIDIAN_EXTENSIONS}`;
const convert = (format: string, note: string, args = '', embeds = '') =>
  exec(
    `printf '%s' '${note}' | ${embeds && `OBSIDIAN_EMBEDS='${embeds}'`} pandoc ${args} --resource-path=./markdowns/vault -L ../lua/obsidian.lua -f ${FORMAT} -t ${format} --wrap=none`,
    { lineSeparator: '\n' }
  );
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
  const output = await convert(format, starter);
  expect(output).toContain(format === 'latex' ? '\\tablename~\\ref{block-tab-scores}' : '#ref(<block-tab-scores>)');
  expect(starter).not.toContain('bibliography:');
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
  const embeds = JSON.stringify({ '': { 'Methods': right, 'fig.png': `${vault}/100% b/fig.png` } });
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
  const embeds = JSON.stringify(
    embedPaths(
      new Map([
        [self, links],
        [methods, new Map()],
      ]),
      path.join(__dirname, 'markdowns'),
      names
    )
  );
  const note = readFileSync(path.join(__dirname, 'markdowns/vault/Self.md'), 'utf-8');
  const output = await convert('latex', note, '', embeds);
  expect(output.match(/The right methods\./g)).toHaveLength(2);
  expect(output.match(/markdowns\/a\/same\.png\}/g)).toHaveLength(6);
  expect(output.match(/\]\{one\.png\}/g)).toHaveLength(2); // A name that no other file has stays as it is.
  expect(output).not.toMatch(/caption|wrong/);
});

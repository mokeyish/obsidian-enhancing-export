import { readdirSync } from 'fs';
import path from 'path';
import { exec } from './common';

const templates = (extension: string) => readdirSync(path.join(__dirname, '../textemplate')).filter(f => f.endsWith(extension));
const write = (template: string, note: string) =>
  exec(`pandoc -f markdown --template=../textemplate/${template} -t ${template.endsWith('.typ') ? 'typst' : 'latex'}`, {
    lineSeparator: '\n',
    input: note,
  });

test.each(templates('.tex'))('%s prints authors written as plain names', async template => {
  const output = await write(template, '---\nauthors: [Ada Zed, Bob Yor]\n---\n\nText.\n');
  expect(output).toMatch(/\\pandoc(name|author)\{Ada Zed\}|\\authornames\}\{Ada Zed/);
  expect(output).toMatch(/\\pandoc(name|author)\{Bob Yor\}|, Bob Yor\}/);
});

test.each(templates('.tex').filter(t => t !== 'dissertation.tex'))(
  '%s prints the institution of "author" as of "authors"',
  async template => {
    const author = '\n  - name: Ada Zed\n    institution: Inst\n    corresponding: true\n';
    const body = (key: string) => write(template, `---\n${key}:${author}---\n\nText.\n`).then(o => o.replace(/^ *pdfauthor=.*$/m, ''));
    expect(await body('author')).toContain('Inst');
    expect(await body('author')).toBe(await body('authors'));
  }
);

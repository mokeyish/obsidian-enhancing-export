import { createServer } from 'http';
import { AddressInfo } from 'net';
import { exec } from './common';
import { sourceFormat } from '../src/utils';

const convert = (format: string) =>
  exec(`pandoc -s -L ../lua/obsidian.lua -f markdown+wikilinks_title_after_pipe -t ${format} --wrap=none ./markdowns/obsidian.md`, {
    lineSeparator: '\n',
  });

test.each(['latex', 'typst'])('leaves comments out of %s, and nothing else', async format => {
  const output = await convert(format);
  expect(output).not.toContain('secret');
  for (const n of ['one', 'two', 'three', 'four', 'five', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen']) {
    expect(output.toLowerCase()).toContain(`kept ${n}`);
  }
  expect(output).toMatch(/%six/); // code
});

test('links to headings reach the heading, and a link to none becomes text', async () => {
  const output = (await convert('typst')).split(/Links: |More: /);
  expect(output[1].split('\n')[0].replaceAll(';', '')).toBe(
    '#link(<my-methods>)[My Methods], #link(<my-methods>)[an alias], #link(<my-methods>)[words], #link(<my-methods>)[id], Nowhere.'
  );
  const next = 'whats-next-part-one';
  expect([...output[2].matchAll(/<([^>]+)>/g)].map(m => m[1])).toEqual(['results', 'results', 'results-1', next, next]);
});

test('keeps list items that were empty before', async () => {
  const items = async (filter: string) =>
    (await exec(`printf 'C.\\n\\n- a\\n-\\n- c\\n' | pandoc ${filter} -t latex`, { lineSeparator: '\n' })).match(/\\item/g).length;
  expect(await items('-L ../lua/obsidian.lua')).toBe(await items(''));
});

test('downloads a logo, and leaves it out when the address has no picture', async () => {
  const server = createServer(({ url }, res) =>
    url === '/logo' ? res.writeHead(200, { 'Content-Type': 'application/pdf' }).end('%PDF') : res.writeHead(404).end('gone')
  ).listen(0, '127.0.0.1');
  await new Promise(done => server.once('listening', done));
  const logo = async (file: string) => {
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/${file}`;
    const command = `pandoc -L ../lua/obsidian.lua -M titlepage-logo=${url} -t json ./markdowns/obsidian.md`;
    return JSON.parse(await exec(command, { lineSeparator: '\n' })).meta['titlepage-logo']?.c[0].t;
  };
  try {
    expect([await logo('logo'), await logo('gone')]).toEqual(['Image', undefined]);
  } finally {
    server.close();
  }
});

test('downloads no logo that only the note asks for, because the template can have no place for it', async () => {
  const url = 'http://127.0.0.1:1/logo.png';
  const note = `printf -- '---\\ntitlepage-logo: ${url}\\n---\\n\\nText.\\n'`;
  const output = await exec(`${note} | pandoc -L ../lua/obsidian.lua -t json`, { lineSeparator: '\n' });
  expect(output).toContain(url);
});

test('a comment at the start of a note is not a title', async () => {
  const note = '%%secret%%\n\nText.\n';
  const format = sourceFormat(note, false);
  const output = await exec(
    `printf '${note.replaceAll('%', '%%').replaceAll('\n', '\\n')}' | pandoc -s -f ${format} -L ../lua/obsidian.lua -t latex`,
    {
      lineSeparator: '\n',
    }
  );
  expect(output).not.toContain('secret');
  expect([sourceFormat('% Title', false), sourceFormat('', true)]).toEqual(['markdown+wikilinks_title_after_pipe', 'markdown']);
});

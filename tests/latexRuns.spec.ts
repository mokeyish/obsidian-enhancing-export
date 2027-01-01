import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import { deleteLatexFolders, execPandoc } from '../src/pandoc';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'latex-runs-'));
const file = (name: string) => path.join(dir, name);

// A stand-in for pandoc: it logs each run, fails on "broken" kept files and writes the page numbers of the note.
fs.writeFileSync(
  file('pandoc.sh'),
  `for arg; do case $arg in *-output-directory=*) out=\${arg##*-output-directory=};; esac; done
printf '%s' "$*" > options
echo "folder: $out" | tee -a runs
[ -z "$out" ] && exit 0
grep -qs broken "$out/input.aux" && exit 1
echo pdf > "$out/input.pdf"
cat note > "$out/input.aux"`
);

const cmd = (engine: string) => `sh pandoc.sh --pdf-engine=${engine}`;
const runs = async (note: string, engine = 'pdflatex') => {
  fs.writeFileSync(file('note'), note);
  fs.writeFileSync(file('runs'), '');
  await execPandoc(cmd(engine), { cwd: dir });
  return fs.readFileSync(file('runs'), 'utf8').trim().split('\n');
};

beforeEach(() => fs.writeFileSync(file('note'), ''));
afterEach(deleteLatexFolders);
afterAll(() => fs.rmSync(dir, { recursive: true }));

(process.platform === 'win32' ? describe.skip : describe)('LaTeX runs', () => {
  test('the next export uses the page numbers of the last one', async () => {
    const [first] = await runs('\\newlabel{a}{1}');
    expect(await runs('\\newlabel{a}{1}')).toEqual([first]);
  });

  test('a list entry that changed runs LaTeX again, because pandoc does not', async () => {
    await runs('\\newlabel{a}{1}\n\\@writefile{lof}{Old caption}');
    expect(await runs('\\newlabel{a}{1}\n\\@writefile{lof}{New caption}')).toHaveLength(2);
  });

  test('a label that changed is left to pandoc', async () => {
    await runs('\\newlabel{a}{1}');
    expect(await runs('\\newlabel{a}{2}')).toHaveLength(1);
  });

  test('kept files that break the export are replaced', async () => {
    const [first] = await runs('broken');
    const [kept, fresh] = await runs('\\newlabel{a}{1}');
    expect(kept).toBe(first);
    expect(fresh).not.toBe(first);
  });

  test.each([
    ['pdflatex', true],
    ['/Library/TeX/texbin/pdflatex', true],
    ['xelatex', false],
    ['lualatex', false],
  ])('%s packs pictures faster: %s', async (engine, expected) => {
    await runs('', engine);
    expect(fs.readFileSync(file('options'), 'utf8').endsWith('--pdf-engine-opt=\\pdfcompresslevel=6\\input')).toBe(
      expected && !os.tmpdir().includes(' ')
    );
  });

  test('the kept folders are deleted', async () => {
    const [folder] = await runs('\\newlabel{a}{1}');
    const exists = () => fs.existsSync(folder.replace('folder: ', ''));
    expect(exists()).toBe(true);
    deleteLatexFolders();
    expect(exists()).toBe(false);
  });

  test('the last PDF does not stay, because pandoc would return it for a note without pages', async () => {
    const [folder] = await runs('');
    expect(fs.readdirSync(folder.replace('folder: ', ''))).toEqual(['input.aux']);
  });

  test('two exports at the same time leave no folder behind', async () => {
    fs.writeFileSync(file('runs'), '');
    await Promise.all([1, 2].map(() => execPandoc(cmd('pdflatex'), { cwd: dir })));
    const folders = fs.readFileSync(file('runs'), 'utf8').trim().split('\n');
    expect(new Set(folders).size).toBe(2);
    deleteLatexFolders();
    expect(folders.filter(f => fs.existsSync(f.replace('folder: ', '')))).toEqual([]);
  });

  test('an export that ends after the folders are deleted leaves none behind', async () => {
    fs.writeFileSync(file('runs'), '');
    const running = execPandoc(cmd('pdflatex'), { cwd: dir });
    deleteLatexFolders();
    await running;
    expect(fs.existsSync(fs.readFileSync(file('runs'), 'utf8').trim().replace('folder: ', ''))).toBe(false);
  });

  test('a second try that ends after the folders are deleted leaves none behind', async () => {
    await runs('broken');
    fs.writeFileSync(file('note'), 'fine');
    fs.writeFileSync(file('runs'), '');
    const running = execPandoc(cmd('pdflatex'), { cwd: dir });
    deleteLatexFolders();
    await running;
    const folders = fs.readFileSync(file('runs'), 'utf8').trim().split('\n');
    expect(folders).toHaveLength(2);
    expect(folders.filter(f => fs.existsSync(f.replace('folder: ', '')))).toEqual([]);
  });

  test('another engine gets no folder', async () => {
    expect(await runs('', 'pdflatex --pdf-engine=typst')).toEqual(['folder:']);
  });
});

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { TFile } from 'obsidian';
import type ExportPlugin from '../src/main';
import type { ExportSetting } from '../src/settings';
import { sourceFormat } from '../src/utils';
import { exportToOo } from '../src/exporto0o';
import { exec } from './common';

const showError = jest.fn();
const openPath = jest.fn();
const showSaveDialog = jest.fn();
jest.mock(
  'electron',
  () => ({ remote: { shell: { openPath: (file: string) => openPath(file) }, dialog: { showSaveDialog: () => showSaveDialog() } } }),
  { virtual: true }
);
jest.mock('obsidian', () => ({ Notice: jest.fn(), TFile: class {} }), { virtual: true });
jest.mock('../src/ui/components/ProgressBar', () => ({}));
jest.mock('../src/ui/message_box', () => ({ MessageBox: jest.fn((_, message) => ({ open: () => showError(message) })) }));

const copy: ExportSetting = {
  type: 'pandoc',
  name: 'copy',
  arguments: '-t plain -o "${outputPath}"',
  extension: '.txt',
  openExportedFile: true,
};

let vault: string;
const onSuccess = jest.fn();
const onFailure = jest.fn();

/** Export a note as the export dialog does. */
const exportNote = (setting: ExportSetting, folder = '', getFullPath = (file: string) => path.join(vault, file)) => {
  const plugin = {
    settings: { env: {} },
    lang: {
      exportSuccessNotice: String,
      exportErrorOutputMessage: (_: string, error: unknown) => String(error),
      overwriteConfirmationDialog: { title: String },
    },
    manifest: { dir: 'plugin', name: 'test' },
    app: { vault: { adapter: { getBasePath: () => vault, getFullPath }, config: {} }, metadataCache: { getCache: () => ({}) } },
  } as unknown as ExportPlugin;
  const note = { path: 'note.md', name: 'note.md', basename: 'note' } as TFile;
  return exportToOo(plugin, note, path.join(vault, folder), undefined, setting, true, {}, '', onSuccess, onFailure);
};

beforeEach(() => {
  jest.clearAllMocks();
  openPath.mockReset();
  jest.spyOn(console, 'log').mockImplementation();
  jest.spyOn(console, 'error').mockImplementation();
  Object.assign(globalThis, { localStorage: { getItem: (): null => null } });
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-'));
  fs.writeFileSync(path.join(vault, 'note.md'), 'Hello');
});

afterEach(() => fs.rmSync(vault, { recursive: true }));

test('closes the dialog while the other program still shows the file', async () => {
  await new Promise<void>(resolve => {
    openPath.mockImplementation(() => new Promise(() => resolve())); // On Linux it ends only with that program.
    exportNote(copy);
  });
  expect(onSuccess).toHaveBeenCalledTimes(1);
});

test('shows the dialog again when the user does not replace the file', async () => {
  fs.writeFileSync(path.join(vault, 'note.txt'), 'old');
  showSaveDialog.mockResolvedValue({ canceled: true });
  await exportNote(copy);
  expect(onFailure).toHaveBeenCalledTimes(1);
  expect(showError).not.toHaveBeenCalled();
  expect(fs.readFileSync(path.join(vault, 'note.txt'), 'utf8')).toBe('old');
});

test.each([
  ['the note has no place in the vault', copy, () => { throw new Error('no place'); }],
  ['the arguments have a mistake', { ...copy, arguments: '-t plain ${' }, undefined],
])('shows an error and the dialog when %s', async (_, setting, getFullPath) => {
  await exportNote(setting, '', getFullPath);
  expect(showError).toHaveBeenCalledTimes(1);
  expect(onFailure).toHaveBeenCalledTimes(1);
});

test('makes all missing folders', async () => {
  await exportNote(copy, 'a/b');
  expect(showError).not.toHaveBeenCalled();
  expect(fs.readFileSync(path.join(vault, 'a/b/note.txt'), 'utf8').trim()).toBe('Hello');
});

test.each([true, false])('reads a heading, a list and a quote below a text as Obsidian does', async markdownLinks => {
  const note = path.join(vault, 'note.md');
  fs.writeFileSync(note, 'Text\n## Heading\nText\n- item\n\nText #tag\n#tag\n> quote\n');
  const html = await exec(`pandoc -f ${sourceFormat(markdownLinks)} -t html "${note}"`, { lineSeparator: '\n' });
  expect(html).toContain('Heading</h2>');
  expect(html).toContain('<li>item</li>');
  expect(html).toContain('<blockquote>');
  expect(html.match(/<h\d/g)).toHaveLength(1);
});

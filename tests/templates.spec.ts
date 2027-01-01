import fs from 'fs';
import os from 'os';
import path from 'path';
import { finalizeOptionsMeta } from '../src/settings';
import export_templates from '../src/export_templates';
import { renderTemplate } from '../src/utils';
import type { DropDownMeta } from '../src/ui/components/PropertyGrid';

const pluginDir = path.join(module.path, '..');
let userDir: string;

beforeEach(() => {
  userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'templates-'));
});
afterEach(() => fs.rmSync(userDir, { recursive: true }));

const menu = (type: string, last?: Record<string, unknown>) => {
  const meta = finalizeOptionsMeta(export_templates[type].optionsMeta, `${pluginDir}/textemplate`, userDir, last);
  return { meta, options: (Object.values(meta)[0] as DropDownMeta).options };
};

test.each(['PDF', 'Latex', 'PDF (Typst)'])('the %s menu only offers templates of its own format', type => {
  const files = menu(type)
    .options.map(o => o.value)
    .filter(o => o);
  const ext = type === 'PDF (Typst)' ? '.typ' : '.tex';
  expect(files.length).toBeGreaterThan(1);
  files.forEach(f => {
    expect(path.extname(f)).toBe(ext);
    expect(fs.existsSync(`${pluginDir}/textemplate/${f}`)).toBe(true);
  });
});

test('a user template is listed, and replaces the included one with the same name', () => {
  fs.writeFileSync(`${userDir}/neurips.typ`, '');
  fs.writeFileSync(`${userDir}/thesis.typ`, '');
  const { options } = menu('PDF (Typst)');
  expect(options.filter(o => o.name === 'NeurIPS 2026').map(o => o.value)).toEqual([`${userDir}/neurips.typ`]);
  expect(options.find(o => o.name === 'thesis').value).toBe(`${userDir}/thesis.typ`);
});

test('the last template is preset, but not a deleted one', () => {
  const preset = (typsttemplate: string) => menu('PDF (Typst)', { typsttemplate }).meta.typsttemplate.default;
  expect(preset('icml.typ')).toBe('icml.typ');
  expect(preset('deleted.typ')).toBe('neurips.typ');
});

test.each([
  ['PDF', 'ieee.tex'],
  ['PDF (Typst)', 'icml.typ'],
])('the last %s template stays chosen when its file moves to or from the user folder', (type, file) => {
  const preset = (value: string) => {
    const [name] = Object.keys(menu(type).meta);
    return menu(type, { [name]: value }).meta[name].default;
  };
  expect(preset(`${userDir}/${file}`)).toBe(file);
  expect(preset(`C:\\pandoc\\templates\\${file}`)).toBe(file); // settings synced from another computer
  fs.writeFileSync(`${userDir}/${file}`, '');
  expect(preset(file)).toBe(`${userDir}/${file}`);
});

test('only the LaTeX menu offers "None", because the Typst template of pandoc 3.7 fails with Typst 0.15', () => {
  expect(menu('PDF').options[0]).toEqual({ name: 'None', value: null });
  expect(menu('PDF (Typst)').options.map(o => o.name)).not.toContain('None');
});

test('the chosen Typst template reaches the command', () => {
  const setting = export_templates['PDF (Typst)'];
  const args = (typsttemplate: string) =>
    renderTemplate(setting.type === 'pandoc' && setting.arguments, { pluginDir: '/p', embedDirs: '', options: { typsttemplate } });
  expect(args('icml.typ')).toContain('--resource-path="/p/textemplate" --template="icml.typ"');
  expect(args(null)).not.toContain('--template');
});

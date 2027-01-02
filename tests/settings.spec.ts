import { completeSettings, reduceSettings, PandocExportSetting, UniversalExportPluginSettings } from '../src/settings';

const restart = (settings: UniversalExportPluginSettings) => completeSettings(JSON.parse(JSON.stringify(reduceSettings(settings))));
const html = (settings: UniversalExportPluginSettings) => settings.items.find(o => o.name === 'Html') as PandocExportSetting;
const names = (settings: UniversalExportPluginSettings) => settings.items.map(o => o.name);

test.each([
  ['a new user', undefined],
  ['a user whose saved settings do not have the format', { items: [{ name: 'PDF' } as PandocExportSetting] }],
])('keeps a changed format after a restart for %s', (_, saved) => {
  const settings = completeSettings(saved);
  html(settings).customArguments = '--toc';
  settings.env['*'].PATH = '/my/programs';

  const reduced = reduceSettings(settings); // Not `restart`, because a real restart also loads the defaults again.
  expect(html(reduced)).toEqual({ name: 'Html', customArguments: '--toc' });
  expect(reduced.env['*']).toEqual({ PATH: '/my/programs' });
});

test('adds a format of a newer version, but not a removed one', () => {
  const settings = completeSettings({ items: [{ name: 'PDF' } as PandocExportSetting], removedItems: ['Html'] });
  expect(names(settings)).toContain('Epub');
  expect(names(settings)).not.toContain('Html');
});

test('keeps a format removed after a restart', () => {
  const settings = completeSettings();
  settings.items = settings.items.filter(o => o.name !== 'Html');

  expect(names(restart(settings))).not.toContain('Html');
  expect(names(restart(settings))).toHaveLength(settings.items.length);
});

test('keeps a removed format that the user adds again', () => {
  const settings = completeSettings();
  const item = html(settings);
  settings.items = settings.items.filter(o => o !== item);
  const later = restart(settings);
  later.items.push(item);

  expect(names(restart(later))).toContain('Html');
});

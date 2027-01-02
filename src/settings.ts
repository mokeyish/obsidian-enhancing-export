import export_templates from './export_templates';
import { setPlatformValue, PlatformKey, PlatformValue, renderTemplate, getPlatformValue } from './utils';
import type { PropertyGridMeta } from './ui/components/PropertyGrid';

/*
 * Variables
 *   /User/aaa/Documents/test.pdf
 * - ${outputDir}             --> /User/aaa/Documents/
 * - ${outputPath}            --> /User/aaa/Documents/test.pdf
 * - ${outputFileName}        --> test
 * - ${outputFileFullName}    --> test.pdf
 *
 *   /User/aaa/Documents/test.pdf
 * - ${currentDir}            --> /User/aaa/Documents/
 * - ${currentPath}           --> /User/aaa/Documents/test.pdf
 * - ${CurrentFileName}       --> test
 * - ${CurrentFileFullName}   --> test.pdf
 */
export interface Variables extends Record<string, unknown> {
  attachmentFolderPath: string;
  pluginDir: string;
  luaDir: string;
  outputDir: string;
  outputPath: string;
  outputFileName: string;
  outputFileFullName: string;
  currentDir: string;
  currentPath: string;
  currentFileName: string;
  currentFileFullName: string;
  vaultDir: string;
  // date: new Date(currentFile.stat.ctime),
  // lastMod: new Date(currentFile.stat.mtime),
  // now: new Date()
  metadata?: unknown;
  embedDirs: string;
  options?: unknown;
  env?: Record<string, string>;
}

export interface UniversalExportPluginSettings {
  version?: string;
  pandocPath?: PlatformValue<string>;
  showOverwriteConfirmation?: boolean;
  defaultExportDirectoryMode: 'Auto' | 'Same' | 'Custom';
  customDefaultExportDirectory?: PlatformValue<string>;
  env: PlatformValue<Record<string, string>>;
  items: ExportSetting[];
  removedItems?: string[]; // names of the default items that the user removed

  openExportedFile?: boolean; // open exported file after export
  openExportedFileLocation?: boolean; // open exported file location after export

  lastEditName?: string;

  lastExportDirectory?: PlatformValue<string>;
  lastExportType?: string;

  showExportProgressBar?: boolean;
}

export type OptionsMeta = {
  [optionsName: string]: PropertyGridMeta[string] | `preset:${keyof typeof PRESET_OPTIONS_META}`;
};

interface CommonExportSetting {
  name: string;

  openExportedFileLocation?: boolean; // open exported file location after export
  openExportedFile?: boolean; // open exported file after export
  optionsMeta?: OptionsMeta;
}

export interface PandocExportSetting extends CommonExportSetting {
  type: 'pandoc';
  arguments: string;
  customArguments?: string;
  extension: string;

  runCommand?: boolean; // run command after export
  command?: string; // command to run after export
}

export interface CustomExportSetting extends CommonExportSetting {
  type: 'custom';
  command: string;
  targetFileExtensions?: string;

  showCommandOutput?: boolean; // show command output in console after export
}

export type ExportSetting = PandocExportSetting | CustomExportSetting;

export const PRESET_OPTIONS_META: PropertyGridMeta = {
  'textemplate': {
    title: 'Latex Template',
    type: 'dropdown',
    options: [
      { name: 'None', value: null },
      { name: 'Dissertation', value: 'dissertation.tex' },
      { name: 'Academic Paper', value: 'neurips.tex' },
    ],
  },
};

export const DEFAULT_ENV = (() => {
  let env: PlatformValue<Record<string, string>> = {};
  env = setPlatformValue(
    env,
    {
      'HOME': '${HOME}',
      'PATH': '${PATH}',
      'TEXINPUTS': '${pluginDir}/textemplate/:', // It is necessary to **append** to the current TEXINPUTS wtih ":" - NOT REPLACE. TEXINPUTS contains the basic latex classes.
    },
    '*' // available for all platforms.
  );

  env = setPlatformValue(
    env,
    {
      'TEXINPUTS': '${pluginDir}/textemplate/;', // Windows uses ; rather than : for appending
      'PATH': '${HOME}\\AppData\\Local\\Pandoc;${PATH}',
    },
    'win32' // available for windows only.
  );

  env = setPlatformValue(
    env,
    {
      'PATH': '/opt/homebrew/bin:/usr/local/bin:/Library/TeX/texbin:${PATH}', // Add HomebrewBin and TexBin. see: https://docs.brew.sh/Installation
    },
    'darwin' // for MacOS only.
  );

  return env;
})();

export const DEFAULT_SETTINGS: UniversalExportPluginSettings = {
  items: Object.values(export_templates).filter(o => o.type !== 'custom'),
  pandocPath: undefined,
  defaultExportDirectoryMode: 'Auto',
  openExportedFile: true,
  env: DEFAULT_ENV,
  showExportProgressBar: true,
};

/** Complete the saved settings with the defaults, also with the formats of a newer version. */
export function completeSettings(saved?: Partial<UniversalExportPluginSettings>): UniversalExportPluginSettings {
  // A copy, because the settings tab changes these objects, and `reduceSettings` compares with the defaults.
  const defaults: UniversalExportPluginSettings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  const settings = Object.assign({}, defaults, saved);
  settings.items.forEach(v => {
    Object.assign(v, Object.assign({}, defaults.items.find(o => o.name === v.name) ?? {}, v));
  });
  for (const item of defaults.items) {
    if (!settings.removedItems?.includes(item.name) && settings.items.every(o => o.name !== item.name)) {
      settings.items.push(item);
    }
  }
  return settings;
}

/** Return the settings to save, without the values that equal a default. */
export function reduceSettings(full: UniversalExportPluginSettings): UniversalExportPluginSettings {
  const settings: UniversalExportPluginSettings = JSON.parse(JSON.stringify(full));
  settings.removedItems = DEFAULT_SETTINGS.items.map(o => o.name).filter(name => settings.items.every(o => o.name !== name));
  settings.items.forEach(v => {
    const def = DEFAULT_SETTINGS.items.find(o => o.name === v.name);
    if (def) {
      Object.keys(v).forEach((k: keyof ExportSetting) => {
        if (k !== 'name' && JSON.stringify(v[k]) === JSON.stringify(def[k])) {
          delete v[k];
        }
      });
    }
  });
  if (settings.env) {
    for (const platform of Object.keys(settings.env) as PlatformKey[]) {
      const env = settings.env[platform];
      if (JSON.stringify(env) === JSON.stringify(DEFAULT_ENV[platform])) {
        delete settings.env[platform];
        continue;
      }
      const refEnv = getPlatformValue(DEFAULT_ENV, platform);
      for (const [name, value] of Object.entries(env)) {
        if (value === refEnv[name]) {
          delete env[name];
        }
      }
      if (Object.keys(env).length === 0) {
        delete settings.env[platform];
      }
    }
  }
  return settings;
}

export function extractDefaultExtension(s: ExportSetting): string {
  if (s.type === 'pandoc') {
    return s.extension;
  } else if (s.type === 'custom') {
    return s.targetFileExtensions?.split(',')[0];
  }
  return '';
}

export function createEnv(env: Record<string, string>, envVars?: Record<string, unknown>) {
  env = Object.assign({}, getPlatformValue(DEFAULT_ENV), env);
  envVars = Object.assign({ HOME: process.env['HOME'] ?? process.env['USERPROFILE'] }, process.env, envVars ?? {});
  return Object.fromEntries(Object.entries(env).map(([n, v]) => [n, renderTemplate(v, envVars)]));
}

export function finalizeOptionsMeta(meta?: OptionsMeta): PropertyGridMeta {
  if (meta) {
    return Object.fromEntries(
      Object.entries(meta).map(([optionsName, optionsMetaOrPresetName]) => [
        optionsName,
        typeof optionsMetaOrPresetName === 'string'
          ? PRESET_OPTIONS_META[optionsMetaOrPresetName.startsWith('preset:') ? optionsMetaOrPresetName.substring(7) : '']
          : optionsMetaOrPresetName,
      ])
    );
  }
  return {};
}

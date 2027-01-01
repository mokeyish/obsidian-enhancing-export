import export_templates from './export_templates';
import { setPlatformValue, PlatformValue, renderTemplate, getPlatformValue } from './utils';
import { listTemplates, templateName } from './templates';
import type { AnyPropertyGridControl, PropertyGridMeta } from './ui/components/PropertyGrid';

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
  mediaDir: string;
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

  openExportedFile?: boolean; // open exported file after export
  openExportedFileLocation?: boolean; // open exported file location after export

  lastEditName?: string;

  lastExportDirectory?: PlatformValue<string>;
  lastExportType?: string;
  lastExportOptions?: Record<string, Record<string, unknown>>; // options of the last export, by export type
  lastPdfType?: string; // the PDF type of the last export: LaTeX or Typst
  paperOptions?: Record<string, Record<string, unknown>>; // remembered options of each template, see src/paper.ts
  lastVersion?: Record<string, unknown>; // the version chosen in the last export, for "Export with Previous"
  lastChanges?: { file: string; values: Record<string, unknown> }; // what the user changed for one note, for the same command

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

const PRESET_OPTIONS_META = {
  'textemplate': { title: 'Latex Template', extensions: ['.tex', '.latex'], default: undefined as string | undefined },
  'typsttemplate': { title: 'Typst Template', extensions: ['.typ'], default: 'neurips' },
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

/** Return the name of the option that holds the template, if the export type has one. */
export const templateKey = (setting: ExportSetting): string | undefined =>
  Object.entries(setting.optionsMeta ?? {}).find(([, meta]) => typeof meta === 'string')?.[0];

/** Return whether an export type uses Typst templates. */
export const isTypst = (setting: ExportSetting): boolean => setting.optionsMeta?.[templateKey(setting)] === 'preset:typsttemplate';

/** Build the options menu of an export type, preset to the last values, with the templates found in the two folders. */
export function finalizeOptionsMeta(
  meta: OptionsMeta | undefined,
  includedDir: string,
  userDir: string,
  last: Record<string, unknown> = {}
): PropertyGridMeta {
  return Object.fromEntries(
    Object.entries(meta ?? {}).map(([name, metaOrPreset]) => {
      let control = metaOrPreset as AnyPropertyGridControl;
      let value = last[name];
      if (typeof metaOrPreset === 'string') {
        const preset = PRESET_OPTIONS_META[metaOrPreset.substring('preset:'.length) as keyof typeof PRESET_OPTIONS_META];
        const templates = listTemplates(includedDir, userDir, preset.extensions);
        control = {
          type: 'dropdown',
          title: preset.title,
          options: preset.default ? templates : [{ name: 'None', value: null }, ...templates],
          default: templates.find(o => templateName(o.value) === preset.default)?.value,
        };
        if (typeof value === 'string') {
          const file = templateName(value); // Compare names: the file can move between the two folders.
          value = templates.find(o => templateName(o.value) === file)?.value;
        }
      }
      const known = name in last && (control.type !== 'dropdown' || control.options.some(o => o.value === value));
      return [name, known ? ({ ...control, default: value } as AnyPropertyGridControl) : control];
    })
  );
}

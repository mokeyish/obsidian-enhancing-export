import { App, Menu, Plugin, PluginManifest, TFile, Notice, debounce } from 'obsidian';
import {
  UniversalExportPluginSettings,
  ExportSetting,
  DEFAULT_SETTINGS,
  DEFAULT_ENV,
  finalizeOptionsMeta,
  isTypst,
  templateKey,
} from './settings';
// import { ExportSettingTab, ExportDialog } from './ui/legacy';
import { ExportSettingTab, ExportDialog } from './ui';
import { showStartPaper } from './ui/StartPaperDialog';
import { createDefaultObject, DropDownMeta, PropertyGridMeta } from './ui/components/PropertyGrid';
import { getUserTemplateDir, templateName } from './templates';
import { PaperContext, paperArguments, startValues, previousVersion } from './paper';
import { exportToOo } from './exporto0o';
import { getPlatformValue, PlatformKey } from './utils';
import { deleteLatexFolders } from './pandoc';
import lang, { Lang } from './lang';
import path from 'path';
import resources from './resources';
import './styles.css';

export default class UniversalExportPlugin extends Plugin {
  settings: UniversalExportPluginSettings;
  lang: Lang;

  constructor(app: App, manifest: PluginManifest) {
    super(app, manifest);
    this.lang = lang.current;
    this.saveSettings = debounce(this.saveSettings.bind(this), 1000, true) as unknown as typeof this.saveSettings;
  }

  async onload() {
    await this.releaseResources();
    this.register(deleteLatexFolders);
    this.registerEvent(this.app.workspace.on('quit', deleteLatexFolders));

    await this.loadSettings();
    const { lang } = this;

    this.addSettingTab(new ExportSettingTab(this));

    this.addCommand({
      id: 'obsidian-enhancing-export:export',
      name: lang.exportToOo,
      icon: 'document',
      callback: () => {
        const file = this.app.workspace.getActiveFile();
        if (file) {
          ExportDialog.show(this, file);
        } else {
          new Notice(lang.pleaseOpenFile, 2000);
        }
      },
    });
    this.addCommand({
      id: 'obsidian-enhancing-export:export-with-previous',
      name: lang.exportWithPrevious,
      icon: 'document',
      callback: async () => {
        const file = this.app.workspace.getActiveFile();
        if (file) {
          if (this.settings.lastExportType && this.settings.lastExportDirectory) {
            const setting = this.settings.items.find(s => s.name === this.settings.lastExportType);
            if (setting) {
              const options = createDefaultObject(this.getOptionsMeta(setting));
              const key = templateKey(setting);
              if (key) {
                const name = templateName(options[key] as string);
                const context = this.getPaperContext(setting, file);
                const { paperOptions, lastChanges } = this.settings;
                const changes = lastChanges?.file === file.path ? lastChanges.values : {};
                const values = {
                  ...startValues(name, context.note, paperOptions),
                  ...previousVersion(file.path, context.note, this.settings),
                  ...changes,
                };
                options.paperArguments = paperArguments(name, values, context);
              }
              const { defaultExportDirectoryMode: mode, lastExportDirectory } = this.settings;
              const noteDir = path.join(this.app.vault.adapter.getBasePath(), path.dirname(file.path));
              const dir = mode === 'Same' ? noteDir : getPlatformValue(lastExportDirectory);
              await exportToOo(this, file, dir, undefined, setting, undefined, options);
              return;
            }
          }
          ExportDialog.show(this, file);
        } else {
          new Notice(lang.pleaseOpenFile, 2000);
        }
      },
    });

    this.addCommand({
      id: 'obsidian-enhancing-export:start-paper',
      name: lang.startPaper,
      icon: 'file-plus',
      callback: () => showStartPaper(this),
    });

    this.registerEvent(
      this.app.workspace.on('file-menu', (menu: Menu, file) => {
        if (file instanceof TFile) {
          menu
            .addItem(item => {
              item
                .setTitle(lang.exportToOo)
                .setIcon('document')
                .onClick((): void => {
                  ExportDialog.show(this, file);
                });
            })
            .addSeparator();
        }
      })
    );
    // this.downloadLuaScripts().then();
    if (import.meta.env.DEV) {
      window.hmr && window.hmr(this);
    }
  }

  /** Return the options menu of an export type, preset to the options of its last export. */
  public getOptionsMeta(setting: ExportSetting): PropertyGridMeta {
    const includedDir = `${this.app.vault.adapter.getBasePath()}/${this.manifest.dir}/textemplate`;
    return finalizeOptionsMeta(setting.optionsMeta, includedDir, getUserTemplateDir(), this.settings.lastExportOptions?.[setting.name]);
  }

  /** Preset the export dialog to a template, with the PDF type of the last export if that has the template. */
  public async presetTemplate(name: string): Promise<void> {
    const { items, lastPdfType, lastExportOptions } = this.settings;
    const find = (setting: ExportSetting) => {
      const menu = this.getOptionsMeta(setting)[templateKey(setting)] as DropDownMeta | undefined;
      return menu?.options.find(o => templateName(o.value) === name)?.value;
    };
    const setting = [...items.filter(s => s.name === lastPdfType), ...items.filter(isTypst), ...items].find(find);
    if (!setting) {
      return; // The user removed every export type with templates.
    }
    this.settings.lastExportType = this.settings.lastPdfType = setting.name;
    this.settings.lastExportOptions = { ...lastExportOptions, [setting.name]: { [templateKey(setting)]: find(setting) } };
    this.settings.lastVersion = this.settings.lastChanges = undefined;
    await this.saveSettings();
  }

  /** Return what the template options of an export depend on. */
  public getPaperContext(setting: ExportSetting, file: TFile, extraArguments = ''): PaperContext {
    const vaultDir = this.app.vault.adapter.getBasePath();
    return {
      note: this.app.metadataCache.getCache(file.path)?.frontmatter ?? {},
      typst: isTypst(setting),
      otherArguments: setting.type === 'pandoc' ? [setting.arguments, setting.customArguments, extraArguments].join(' ') : '',
      dirs: [vaultDir, path.join(vaultDir, path.dirname(file.path))],
      findLink: link => {
        const found = this.app.metadataCache.getFirstLinkpathDest(link, file.path);
        return found ? path.join(vaultDir, found.path) : undefined;
      },
    };
  }

  public async resetSettings(): Promise<void> {
    this.settings = {
      ...JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
      lastExportDirectory: this.settings.lastExportDirectory,
    };
    await this.saveSettings();
  }

  public async loadSettings(): Promise<void> {
    const settings: UniversalExportPluginSettings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    settings.items.forEach(v => {
      Object.assign(v, Object.assign({}, DEFAULT_SETTINGS.items.find(o => o.name === v.name) ?? {}, v));
    });
    for (const item of DEFAULT_SETTINGS.items) {
      if (settings.items.every(o => o.name !== item.name)) {
        settings.items.push(item);
      }
    }
    this.settings = settings;
  }

  public async saveSettings(): Promise<void> {
    console.log('[obsidian-enhancing-export] saveSettings', this.settings);
    const settings: UniversalExportPluginSettings = JSON.parse(JSON.stringify(this.settings));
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
    await this.saveData(settings);
  }

  async releaseResources(): Promise<void> {
    const { adapter } = this.app.vault;
    for (const dir of new Set(resources.map(([dir]) => dir))) {
      await adapter.mkdir(path.join(this.manifest.dir, dir));
    }
    for (const [dir, name, text] of resources) {
      await adapter.write(path.join(this.manifest.dir, dir, name), text);
    }
    resources.length = 0;
  }
}

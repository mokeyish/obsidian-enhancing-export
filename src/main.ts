import { App, Menu, Plugin, PluginManifest, TFile, Notice, debounce } from 'obsidian';
import { UniversalExportPluginSettings, DEFAULT_SETTINGS, completeSettings, reduceSettings } from './settings';
// import { ExportSettingTab, ExportDialog } from './ui/legacy';
import { ExportSettingTab, ExportDialog } from './ui';
import { exportToOo } from './exporto0o';
import { getPlatformValue } from './utils';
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
              await exportToOo(this, file, getPlatformValue(this.settings.lastExportDirectory), undefined, setting);
              return;
            }
          }
          ExportDialog.show(this, file);
        } else {
          new Notice(lang.pleaseOpenFile, 2000);
        }
      },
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

  public async resetSettings(): Promise<void> {
    this.settings = {
      ...JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
      lastExportDirectory: this.settings.lastExportDirectory,
    };
    await this.saveSettings();
  }

  public async loadSettings(): Promise<void> {
    this.settings = completeSettings(await this.loadData());
  }

  public async saveSettings(): Promise<void> {
    console.log('[obsidian-enhancing-export] saveSettings', this.settings);
    await this.saveData(reduceSettings(this.settings));
  }

  async releaseResources(): Promise<void> {
    const { adapter } = this.app.vault;
    for (const [dir, res] of resources) {
      const resDir = path.join(this.manifest.dir, dir);
      await adapter.mkdir(resDir);
      for (const [fileName, bytes] of res) {
        const filePath = path.join(resDir, fileName);
        await adapter.writeBinary(filePath, bytes);
      }
    }
    resources.length = 0;
  }
}

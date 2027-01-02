import { App, TFile, normalizePath } from 'obsidian';
import { createRoot } from 'solid-js';
import { insert } from 'solid-js/web';
import type UniversalExportPlugin from '../main';
import { PAPERS } from '../paper';
import starter from '../starter';
import Modal from './components/Modal';
import TemplatePicker from './components/TemplatePicker';

/** Create a paper in the folder for new notes, without replacing another note. */
async function createPaper(app: App, name: string): Promise<TFile> {
  const folder = app.fileManager.getNewFileParent(app.workspace.getActiveFile()?.path ?? '').path;
  const free = (n: number): string => {
    const file = normalizePath(`${folder}/${PAPERS[name].title} paper${n ? ` ${n}` : ''}.md`);
    return app.vault.getAbstractFileByPath(file) ? free(n + 1) : file;
  };
  return app.vault.create(free(0), starter(name));
}

/** Show the templates. A click on one makes a paper for it and opens it. */
export const showStartPaper = (plugin: UniversalExportPlugin) =>
  createRoot(dispose => {
    const { app, lang } = plugin;
    const templates = Object.entries(PAPERS).map(([id, { title }]) => ({ id, name: title })).sort((a, b) => a.name.localeCompare(b.name));
    const start = async (name: string) => {
      dispose();
      await plugin.presetTemplate(name);
      // The source mode shows the authors as plain lines. Obsidian shows them as one line of code otherwise.
      await app.workspace.getLeaf().openFile(await createPaper(app, name), { state: { mode: 'source', source: true } });
    };
    insert(document.body, () => <Modal app={app} title={lang.startPaper} onClose={dispose} classList={{ 'ex-export-dialog': true }}>
      <TemplatePicker open templates={templates} selected={null} lang={lang.paper} onChange={start} />
    </Modal>);
  });

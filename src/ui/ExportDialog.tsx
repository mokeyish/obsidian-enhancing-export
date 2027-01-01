import * as ct from 'electron';
import * as fs from 'fs';
import { TFile } from 'obsidian';
import { batch, createSignal, createRoot, onCleanup, createMemo, untrack, createEffect, onMount, For, Show } from 'solid-js';
import { insert } from 'solid-js/web';
import type UniversalExportPlugin from '../main';
import { createEnv, extractDefaultExtension as extractExtension, isTypst, templateKey } from '../settings';
import { COMMON_OPTIONS, PAPERS, Values, changedValues, chosenVersion, hasCitations, hasThanks, hasUnreadableProperties, lacksBibliography, missingFiles, paperArguments, paperOptions, pdfEngine, previousVersion, rememberValues, sharedValues, startValues } from '../paper';
import { findMissingLatexFiles, isInstalled, templateName } from '../templates';
import { setPlatformValue, getPlatformValue, trimQuotes } from '../utils';
import { exportToOo } from '../exporto0o';
import Modal from './components/Modal';
import PropertyGrid, { createDefaultObject, DropDownMeta } from './components/PropertyGrid';
import Setting, {Text, DropDown, ExtraButton, Toggle, Segmented} from './components/Setting';
import PaperOptions from './components/PaperOptions';
import TemplatePicker, { Template } from './components/TemplatePicker';

const LATEX_PDF = 'PDF';
const TYPST_PDF = 'PDF (Typst)';
const WEBSITES: Record<string, string> = { pandoc: 'pandoc.org', typst: 'typst.app/open-source' };


const Dialog = (props: { plugin: UniversalExportPlugin, currentFile: TFile, onClose?: () => void }) => {
  const { plugin, currentFile } = props;
  const { app, settings: globalSetting, lang } = plugin;

  const vaultDir = currentFile.vault.adapter.getBasePath();
  const env = createEnv(getPlatformValue(globalSetting.env) ?? {}, { pluginDir: `${vaultDir}/${plugin.manifest.dir}` });

  // The templates. LaTeX and Typst PDFs are two export types, but the dialog shows them as one format.
  const find = (name: string) => globalSetting.items.find(o => o.name === name);
  const isPdf = (name: string) => [LATEX_PDF, TYPST_PDF].includes(name) && !!find(LATEX_PDF) && !!find(TYPST_PDF);
  /** Return the programs that an export type needs and that are not installed. */
  const missingPrograms = (name: string) => {
    const item = find(name);
    if (item?.type !== 'pandoc') {
      return [];
    }
    const pandoc = trimQuotes(getPlatformValue(globalSetting.pandocPath) ?? 'pandoc');
    const engine = item.extension === '.pdf' ? [pdfEngine(plugin.getPaperContext(item, currentFile, extraArguments()).otherArguments)] : [];
    return [pandoc, ...engine].filter(program => !isInstalled(program, env));
  };
  const [extraArguments, setExtraArguments] = createSignal('');
  const firstPdf = missingPrograms(LATEX_PDF).length > missingPrograms(TYPST_PDF).length ? TYPST_PDF : LATEX_PDF;
  let pdfType = globalSetting.lastPdfType ?? firstPdf; // To come back to after another format.

  const [hidden, setHidden] = createSignal(false);
  const [showOverwriteConfirmation, setShowOverwriteConfirmation] = createSignal(globalSetting.showOverwriteConfirmation);
  const [exportType, setExportType] = createSignal((find(globalSetting.lastExportType) ?? find(pdfType) ?? globalSetting.items.first())?.name);
  const [options, setOptions] = createSignal<Record<string, unknown>>({});
  const setting = createMemo(() => globalSetting.items.find(o => o.name === exportType()));
  const extension = createMemo(() => extractExtension(setting()));
  const title = lang.exportDialog.title(currentFile.basename);
  const optionsMeta = createMemo(() => plugin.getOptionsMeta(setting()));

  const [candidateOutputDirectory, setCandidateOutputDirectory] = createSignal(`${getPlatformValue(globalSetting.lastExportDirectory) ?? ct.remote.app.getPath('documents')}`);
  const [candidateOutputFileName, setCandidateOutputFileName] = createSignal(`${currentFile.basename}${extension()}`);

  const templatesOf = (name: string): Template[] => {
    const menu = plugin.getOptionsMeta(find(name))[templateKey(find(name))] as DropDownMeta;
    return menu.options.map(o => ({ id: templateName(o.value), name: o.value ? o.name : lang.paper.none }));
  };
  const key = createMemo(() => templateKey(setting()));
  const gridMeta = createMemo(() => Object.fromEntries(Object.entries(optionsMeta()).filter(([name]) => name !== key()))); // Options that users added by hand.
  const [template, setTemplate] = createSignal<string | null>();
  const [lastUsed, setLastUsed] = createSignal<string | null>();
  const own = createMemo(() => key() ? templatesOf(exportType()) : []);
  const other = createMemo(() => exportType() === LATEX_PDF ? TYPST_PDF : LATEX_PDF);
  const others = createMemo(() => isPdf(exportType()) ? templatesOf(other()) : []);
  const templates = createMemo(() =>
    [...own(), ...others().filter(t => t.id && own().every(o => o.id !== t.id))].sort((a, b) => a.id === null ? -1 : b.id === null ? 1 : a.name.localeCompare(b.name))
  );

  createEffect(() => {
    if (isPdf(exportType())) {
      pdfType = exportType();
    }
  });

  createEffect(() => {
    const defaults = createDefaultObject(optionsMeta());
    setOptions(defaults);
    if (!key()) {
      return;
    }
    const last = templateName((defaults[key()] as string) ?? null);
    setLastUsed(globalSetting.lastExportOptions?.[exportType()] ? last : undefined);
    // Keep the template when the user changes the format.
    setTemplate(chosen => own().some(t => t.id === chosen) ? chosen : last);
  });

  const chooseTemplate = (id: string | null) => batch(() => {
    setTemplate(id);
    if (own().every(t => t.id !== id)) {
      setExportType(other());
    }
  });

  // The options of the template.
  const context = createMemo(() => plugin.getPaperContext(setting(), currentFile, extraArguments()));
  const [values, setValues] = createSignal<Values>({});
  // Start with the version of the last export of this note.
  let edited: Values = globalSetting.lastChanges?.file === currentFile.path ? previousVersion(currentFile.path, untrack(context).note, globalSetting) : {};
  const changeValues = (changed: Values) => {
    edited = { ...edited, ...changed };
    setValues(v => ({ ...v, ...changed }));
  };
  createEffect(() => {
    const start = startValues(template() ?? null, untrack(context).note, globalSetting.paperOptions);
    edited = sharedValues(edited);
    setValues({ ...start, ...edited });
  });

  const [missingLatexFiles, setMissingLatexFiles] = createSignal<string[]>([]);
  findMissingLatexFiles(
    Object.values(PAPERS).flatMap(p => p.latexFiles).filter(f => !f.endsWith('.bst')), // These are only for natbib.
    env
  ).then(setMissingLatexFiles);

  const [content, setContent] = createSignal('');
  currentFile.vault.cachedRead(currentFile).then(setContent);
  const cites = createMemo(() => hasCitations(content()));

  const engineInfo = () => {
    if (!isTypst(setting()) && !template()) {
      return lang.paper.typstNeedsTemplate;
    }
    if (isTypst(setting()) && template() && others().every(t => t.id !== template())) {
      return lang.paper.latexMissing([`${template()}.tex`, ...(PAPERS[template()]?.latexFiles ?? [])].join(', '));
    }
    return isTypst(setting()) ? lang.paper.typstInfo : lang.paper.latexInfo;
  };

  const warnings = createMemo(() => {
    const programs = missingPrograms(exportType());
    const notFound = programs.length > 0 && lang.paper.programNotFound(programs.map(p => p.endsWith('latex') ? `LaTeX (${p}, tug.org/texlive)` : WEBSITES[p] ? `${p} (${WEBSITES[p]})` : p).join(', '));
    if (!key()) {
      return [notFound].filter(o => o);
    }
    const paper = PAPERS[template()];
    const unreadable = hasUnreadableProperties(content(), context().note);
    const blind = values().submission === true && paperOptions(template(), context().typst).some(o => o.title === 'version');
    const properties = paper && !unreadable ? ['title', 'abstract'].filter(k => !context().note[k]) : [];
    const files = missingFiles(template() ?? null, values(), context());
    const latexFiles = paper && !context().typst && extension() === '.pdf' ? paper.latexFiles.filter(f => missingLatexFiles().includes(f)) : [];
    return [
      notFound,
      unreadable && lang.paper.unreadableProperties,
      blind && hasThanks(content()) && lang.paper.notBlind,
      cites() && lacksBibliography(values(), context()) && lang.paper.noBibliography,
      properties.length > 0 && lang.paper.missingProperties(properties.join(', ')),
      files.length > 0 && lang.paper.missingFile(files.join(', ')),
      latexFiles.length > 0 && lang.paper.latexNotFound(latexFiles.join(', ')),
    ].filter(o => o);
  });

  createEffect(() => {
    let fileName = untrack(candidateOutputFileName);
    fileName =  fileName.includes('.') ? fileName.substring(0, fileName.lastIndexOf('.')) : fileName;
    setCandidateOutputFileName(`${fileName}${extension()}`);
  });

  const exportTypes = globalSetting.items.filter(o => o.name !== TYPST_PDF || !isPdf(TYPST_PDF)).map(o => ({ name: o.name, value: o.name })).sort((a, b) => a.name.localeCompare(b.name));

  if (globalSetting.defaultExportDirectoryMode === 'Same') {
    const path = currentFile.vault.adapter.getBasePath() + '/' + currentFile.parent.path;
    setCandidateOutputDirectory(path);
  } else if (globalSetting.defaultExportDirectoryMode === 'Custom') {
    setCandidateOutputDirectory(dir => getPlatformValue(globalSetting.customDefaultExportDirectory) ?? dir);
  }
  
  const outputPath = () => `${candidateOutputDirectory()}/${candidateOutputFileName()}`;

  // Start on the button, so that Enter repeats the last export.
  let exportButton: HTMLButtonElement;
  onMount(() => setTimeout(() => exportButton.focus({ preventScroll: true })));

  const chooseFolder = async () => {
    const retval = await ct.remote.dialog.showOpenDialog({
      title: lang.exportDialog.selectExportFolder,
      defaultPath: candidateOutputDirectory(),
      properties: ['createDirectory', 'openDirectory'],
    });
    if (!retval.canceled && retval.filePaths?.length > 0) {
      setCandidateOutputDirectory(retval.filePaths[0]);
    }
  };

  const doExport = async () => {
    setHidden(true);
    const chosen = { ...untrack(options) };
    const paper = { name: untrack(template) ?? null, values: untrack(values), context: untrack(context) };
    if (key()) {
      const menu = optionsMeta()[key()] as DropDownMeta;
      chosen[key()] = menu.options.find(o => templateName(o.value) === paper.name)?.value;
    }
    await exportToOo(
      plugin,
      currentFile,
      untrack(candidateOutputDirectory),
      untrack(candidateOutputFileName),
      untrack(setting),
      untrack(showOverwriteConfirmation),
      key() ? { ...chosen, paperArguments: paperArguments(paper.name, paper.values, paper.context) } : chosen,
      untrack(extraArguments),
      async () => {
        globalSetting.showOverwriteConfirmation = untrack(showOverwriteConfirmation);
        globalSetting.lastExportDirectory = setPlatformValue(globalSetting.lastExportDirectory, untrack(candidateOutputDirectory));

        globalSetting.lastExportType = untrack(setting).name;
        globalSetting.lastExportOptions = { ...globalSetting.lastExportOptions, [untrack(setting).name]: chosen };
        if (isPdf(untrack(exportType))) {
          globalSetting.lastPdfType = untrack(exportType);
        }
        if (key()) {
          globalSetting.paperOptions = rememberValues(paper.name, paper.values, paper.context.note, globalSetting.paperOptions);
          globalSetting.lastVersion = chosenVersion(paper.name, paper.values, paper.context.note);
          globalSetting.lastChanges = { file: currentFile.path, values: changedValues(paper.values, paper.context.note) };
        }
        await plugin.saveSettings();
        props.onClose && props.onClose();
      },
      () => {
        setHidden(false);
      }
    );
    setHidden(false); // The user can also cancel the question about an existing file.
  };

  return <>
    <Modal app={app} title={title} hidden={hidden()} onClose={props.onClose} classList={{ 'ex-export-dialog': true }}>
      <Setting name={lang.exportDialog.type}>
        <DropDown
          options={exportTypes}
          onChange={typ => setExportType(isPdf(typ) ? pdfType : typ)}
          selected={isPdf(exportType()) ? LATEX_PDF : exportType()}
        />
      </Setting>

      <Show when={key()}>
        <TemplatePicker templates={templates()} selected={template() ?? null} lastUsed={lastUsed()} lang={lang.paper} onChange={chooseTemplate} />
        <Show when={isPdf(exportType())}>
          <Setting name={lang.paper.madeWith} description={engineInfo()}>
            <Segmented
              options={[TYPST_PDF, LATEX_PDF].map(type => ({
                name: type === TYPST_PDF ? 'Typst' : 'LaTeX',
                disabled: type === other() && others().every(t => t.id !== template())
              }))}
              selected={exportType() === TYPST_PDF ? 0 : 1}
              onChange={i => setExportType([TYPST_PDF, LATEX_PDF][i])}
            />
          </Setting>
        </Show>
        <Show when={paperOptions(template(), context().typst).length > 0}>
          <Setting heading name={lang.paper.optionsFor(template() ? templates().find(t => t.id === template())?.name : setting().name)} />
          <PaperOptions
            options={paperOptions(template(), context().typst)}
            values={values()} context={context()} vaultDir={vaultDir} lang={lang.paper} onChange={changeValues}
          />
        </Show>
        <Setting heading name={lang.paper.everyPaper} />
        <PaperOptions options={COMMON_OPTIONS} values={values()} context={context()} vaultDir={vaultDir} lang={lang.paper} onChange={changeValues} />
      </Show>

      <PropertyGrid meta={gridMeta()} value={options()} onChange={ (o) => setOptions(o)}/>

      <For each={warnings()}>{warning => <div class="ex-warning">{warning}</div>}</For>

      <details class="ex-more">
        <summary>{lang.paper.moreSettings}</summary>
        <Setting name={lang.exportDialog.fileName}>
          <Text
            title={candidateOutputFileName()}
            value={candidateOutputFileName()}
            onChange={(value) => setCandidateOutputFileName(value)}
          />
        </Setting>

        <Setting name={lang.exportDialog.exportTo}>
          <Text title={candidateOutputDirectory()} value={candidateOutputDirectory()} disabled />
          <ExtraButton icon='folder' tooltip={lang.exportDialog.selectExportFolder} onClick={chooseFolder} />
        </Setting>

        <Show when={setting()?.type === 'pandoc'}>
          <Setting name={lang.exportDialog.extraArguments}>
            <Text
              style="width: 100%"
              value={extraArguments()}
              onChange={(value) => setExtraArguments(value)}
            />
          </Setting>
        </Show>

        <Setting name={lang.exportDialog.overwriteConfirmation} class="mod-toggle">
          <Toggle checked={showOverwriteConfirmation()} onChange={setShowOverwriteConfirmation} />
        </Setting>
      </details>

      <div class="modal-button-container">
        <span class="ex-path setting-item-description">{(fs.existsSync(outputPath()) ? lang.paper.replaces : lang.paper.savesTo)(outputPath())}</span>
        <button ref={exportButton} class="mod-cta" onClick={doExport}>{lang.exportDialog.export}</button>
      </div>
    </Modal>
  </>;
};


const show = (plugin: UniversalExportPlugin, currentFile: TFile) => createRoot(dispose => {
  let disposed = false;
  const cleanup = () => {
    if (disposed) {
      return;
    }
    disposed = true;
    dispose();
  };
  const el = insert(document.body, () => <Dialog onClose={cleanup} plugin={plugin} currentFile={currentFile} />);
  onCleanup(() => {
    el instanceof Node && document.body.contains(el) && document.body.removeChild(el);
  });
  return cleanup;
});


export default {
  show
};
import * as ct from 'electron';
import * as fs from 'fs';
import * as os from 'os';
import { randomUUID } from 'crypto';
import process from 'process';
import path from 'path';
import argsParser from 'yargs-parser';
import { Variables, ExportSetting, extractDefaultExtension as extractExtension, createEnv, templateKey } from './settings';
import { insideQuotes, onDrive, PAPERS, typstPath } from './paper';
import { templateName } from './templates';
import { MessageBox } from './ui/message_box';
import { Notice, TFile } from 'obsidian';
import { exec, renderTemplate, getPlatformValue, embeddedFiles, embedPaths, sourceFormat, OBSIDIAN_EXTENSIONS, trimQuotes } from './utils';
import ProgressBar from './ui/components/ProgressBar';
import type ExportPlugin from './main';
import pandoc from './pandoc';

export async function exportToOo(
  plugin: ExportPlugin,
  currentFile: TFile,
  candidateOutputDirectory: string,
  candidateOutputFileName: string | undefined,
  setting: ExportSetting,
  showOverwriteConfirmation?: boolean,
  options?: Record<string, unknown>,
  extraArguments?: string,
  onSuccess?: () => void,
  onFailure?: () => void,
  beforeExport?: () => void
) {
  const {
    settings: globalSetting,
    lang,
    manifest,
    app: {
      vault,
      vault: { adapter, config: obsidianConfig },
      metadataCache,
    },
  } = plugin;

  if (!candidateOutputFileName) {
    const extension = extractExtension(setting);
    candidateOutputFileName = `${currentFile.basename}${extension}`;
  }
  if (showOverwriteConfirmation == undefined) {
    showOverwriteConfirmation = globalSetting.showOverwriteConfirmation;
  }

  const showExportProgressBar = globalSetting.showExportProgressBar;

  /* Variables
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
  const vaultDir = adapter.getBasePath();
  const pluginDir = `${vaultDir}/${manifest.dir}`;
  const luaDir = `${pluginDir}/lua`;
  const outputDir = candidateOutputDirectory;
  const outputPath = `${outputDir}/${candidateOutputFileName}`;
  const outputFileName = candidateOutputFileName.substring(0, candidateOutputFileName.lastIndexOf('.'));
  const outputFileFullName = candidateOutputFileName;

  const currentPath = adapter.getFullPath(currentFile.path);
  const currentDir = path.dirname(currentPath);
  const currentFileName = currentFile.basename;
  const currentFileFullName = currentFile.name;

  let attachmentFolderPath = obsidianConfig.attachmentFolderPath ?? '/';
  if (attachmentFolderPath === '/') {
    attachmentFolderPath = vaultDir;
  } else if (attachmentFolderPath.startsWith('.')) {
    attachmentFolderPath = path.join(currentDir, attachmentFolderPath.substring(1));
  } else {
    attachmentFolderPath = path.join(vaultDir, attachmentFolderPath);
  }

  let frontMatter: unknown = null;
  try {
    frontMatter = metadataCache.getCache(currentFile.path).frontmatter;
  } catch (e) {
    console.error(e);
  }

  const embeds = embeddedFiles(currentFile, metadataCache);
  const slashedVaultDir = process.platform === 'win32' ? vaultDir.replaceAll('\\', '/') : vaultDir;
  const embedDirs = [...new Set([...embeds.keys()].slice(1).map(file => path.join(vaultDir, path.dirname(file.path))))].join(
    path.delimiter
  );
  const mediaDir = path.join(onDrive(os.tmpdir(), vaultDir) ? os.tmpdir() : pluginDir, `${manifest.id}-${randomUUID()}`);

  const key = templateKey(setting);
  const template = options?.[key];

  const variables: Variables = {
    pluginDir,
    luaDir,
    outputDir,
    outputPath,
    outputFileName,
    outputFileFullName,
    currentDir,
    currentPath,
    currentFileName,
    currentFileFullName,
    attachmentFolderPath,
    vaultDir,
    // date: new Date(currentFile.stat.ctime),
    // lastMod: new Date(currentFile.stat.mtime),
    // now: new Date()
    metadata: frontMatter,
    embedDirs,
    mediaDir,
    options: typeof template === 'string' ? { ...options, [key]: insideQuotes(template) } : options,
    obsidianExtensions: OBSIDIAN_EXTENSIONS,
  };

  const showCommandLineOutput = setting.type === 'custom' && setting.showCommandOutput;
  const openExportedFileLocation = setting.openExportedFileLocation ?? globalSetting.openExportedFileLocation;
  const openExportedFile = setting.openExportedFile ?? globalSetting.openExportedFile;

  if (showOverwriteConfirmation && fs.existsSync(outputPath)) {
    // const msgBox = new MessageBox(this.app, {
    //   message: lang.overwriteConfirmationDialog.message(outputDir),
    //   title: lang.overwriteConfirmationDialog.title(outputFileFullName),
    //   buttons: 'OkCancel',
    //   buttonsLabel: {
    //     ok: lang.overwriteConfirmationDialog.replace,
    //   },
    //   buttonsClass: {
    //     ok: 'mod-warning'
    //   },
    //   callback: {
    //     ok: () => doExport()
    //   }
    // });
    // msgBox.open();

    const result = await ct.remote.dialog.showSaveDialog({
      title: lang.overwriteConfirmationDialog.title(outputFileFullName),
      defaultPath: outputPath,
      properties: ['showOverwriteConfirmation', 'createDirectory'],
    });

    if (result.canceled) {
      return;
    }

    variables.outputPath = result.filePath;
    variables.outputDir = path.dirname(variables.outputPath);
    variables.outputFileFullName = path.basename(variables.outputPath);
    variables.outputFileName = path.basename(variables.outputFileFullName, path.extname(variables.outputFileFullName));
  }

  // show progress
  let progressBarHide: (() => void) | undefined = undefined;
  if (showExportProgressBar) {
    beforeExport?.();
    progressBarHide = ProgressBar.show(lang.preparing(variables.outputFileFullName));
  }

  let readError: unknown; // Reported below, like any other error of the export.
  const note = await currentFile.vault.cachedRead(currentFile).catch(error => {
    readError = error;
    return '';
  });
  variables.fromFormat = sourceFormat(note, app.vault.config.useMarkdownLinks);

  // process Environment variables..
  const env = (variables.env = createEnv(getPlatformValue(globalSetting.env) ?? {}, variables));

  const names = vault.getFiles().map(file => file.name);
  env.OBSIDIAN_EMBEDS = path.join(mediaDir, 'embeds.json');
  env.OBSIDIAN_PAPER = `${typeof template === 'string' && templateName(template) in PAPERS}`; // Only papers number their sections.

  let pandocPath = pandoc.normalizePath(getPlatformValue(globalSetting.pandocPath));

  if (process.platform === 'win32') {
    // https://github.com/mokeyish/obsidian-enhancing-export/issues/153
    pandocPath = pandocPath.replaceAll('\\', '/');
    const pathKeys: Array<keyof Variables> = [
      'pluginDir',
      'luaDir',
      'outputDir',
      'outputPath',
      'currentDir',
      'currentPath',
      'attachmentFolderPath',
      'vaultDir',
      'embedDirs',
    ];

    for (const pathKey of pathKeys) {
      const path = variables[pathKey] as string;
      variables[pathKey] = path.replaceAll('\\', '/');
    }
    variables.mediaDir = typstPath(mediaDir);
  }

  const cmdTpl =
    setting.type === 'pandoc'
      ? `${pandocPath} "\${currentPath}" ${setting.arguments ?? ''} ${setting.customArguments ?? ''} ${extraArguments ?? ''} \${options?.paperArguments ?? ''}`
      : setting.command;

  // lua/obsidian.lua numbers @fig:one, unless another filter does that.
  const numbersReferences =
    setting.type === 'pandoc' && cmdTpl.includes('/obsidian.lua') && !/crossref|(x|fig|table|eq|sec)nos/.test(cmdTpl);
  let cmd = numbersReferences ? `${cmdTpl} -M resolve-references=true` : cmdTpl;

  try {
    if (readError) throw readError;
    fs.mkdirSync(mediaDir, { mode: 0o700 }); // Other users of the computer must not read the note.
    // A file, because Linux limits the size of an environment variable.
    fs.writeFileSync(env.OBSIDIAN_EMBEDS, JSON.stringify(embedPaths(embeds, slashedVaultDir, names)));
    cmd = renderTemplate(cmd, variables);
    const args = argsParser(cmd.match(/(?:[^\s"]+|"[^"]*")+/g), {
      alias: {
        output: ['o'],
      },
    });
    const actualOutputPath = path.normalize(trimQuotes(args.output));

    const actualOutputDir = path.dirname(actualOutputPath);
    if (!fs.existsSync(actualOutputDir)) {
      fs.mkdirSync(actualOutputDir);
    }

    console.log(`[${plugin.manifest.name}]: export command and options:`, {
      cmd,
      options: { cwd: variables.currentDir, env },
    });
    await (setting.type === 'pandoc' ? pandoc.exec : exec)(cmd, { cwd: variables.currentDir, env }, warning => new Notice(warning, 10000));
    progressBarHide?.();

    const next = async () => {
      if (openExportedFileLocation) {
        setTimeout(() => {
          ct.remote.shell.showItemInFolder(actualOutputPath);
        }, 1000);
      }
      if (openExportedFile) {
        await ct.remote.shell.openPath(actualOutputPath);
      }
      if (setting.type === 'pandoc' && setting.runCommand === true && setting.command) {
        const extCmd = renderTemplate(setting.command, variables);
        await exec(extCmd, { cwd: variables.currentDir, env });
      }
      // success
      onSuccess && onSuccess();
    };

    if (showCommandLineOutput) {
      const box = new MessageBox(app, lang.exportCommandOutputMessage(cmd));
      box.onClose = next;
      box.open();
    } else {
      new Notice(lang.exportSuccessNotice(variables.outputFileFullName), 1500);
      await next();
    }
  } catch (err) {
    progressBarHide?.();
    new MessageBox(app, lang.exportErrorOutputMessage(cmd, err)).open();
    onFailure && onFailure();
  } finally {
    fs.rmSync(mediaDir, { recursive: true, force: true });
  }
}

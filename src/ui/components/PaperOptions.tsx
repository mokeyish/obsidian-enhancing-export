import { remote } from 'electron';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Platform } from 'obsidian';
import { For, Match, Show, Switch } from 'solid-js';
import type { Lang } from '../../lang';
import { PaperContext, PaperOption, Values, findLogo, isUrl, linkedFile, optionKeys, selectedChoice } from '../../paper';
import Setting, { Segmented, Text, Toggle } from './Setting';

/** Show the options of a template. The values can come from the note, from the last export or from the user. */
export default (props: {
  options: PaperOption[],
  values: Values,
  context: PaperContext,
  vaultDir: string,
  lang: Lang['paper'],
  onChange: (values: Values) => void
}) => {
  const info = (option: PaperOption) => {
    const fromNote = optionKeys(option).some(k => k in props.context.note && props.context.note[k] === props.values[k]);
    return [option.info && props.lang[option.info], fromNote ? props.lang.fromNote : undefined].filter(o => o).join(' · ');
  };
  const value = (key: string) => linkedFile(props.values[key]);
  /** Return the address of a logo for the small picture of it. A browser cannot show a PDF there. */
  const picture = (key: string) => {
    const file = key === 'titlepage-logo' && (isUrl(value(key)) ? value(key) : findLogo(value(key), props.context));
    if (!file || /\.pdf$/i.test(file)) {
      return undefined;
    }
    return isUrl(file) ? file : Platform.resourcePathPrefix + encodeURI(file.replaceAll('\\', '/')).replace(/[?#]/g, encodeURIComponent);
  };

  const browse = async (key: string, extensions: string[]) => {
    const zotero = path.join(os.homedir(), 'Zotero', 'styles'); // Zotero keeps its citation styles here.
    const { canceled, filePaths } = await remote.dialog.showOpenDialog({
      properties: ['openFile'],
      defaultPath: key === 'csl' && fs.existsSync(zotero) ? zotero : props.vaultDir,
      filters: [{ name: extensions.join(', '), extensions }],
    });
    if (!canceled && filePaths.length > 0) {
      // Keep a path in the vault relative, so that it also works on the user's other computers.
      const inVault = path.relative(props.vaultDir, filePaths[0]);
      props.onChange({ [key]: inVault.startsWith('..') || path.isAbsolute(inVault) ? filePaths[0] : inVault });
    }
  };

  return <For each={props.options}>
    {option => <Setting name={props.lang[option.title]} description={info(option)}>
      <Switch>
        <Match when={'choices' in option && option}>
          {o => <Switch fallback={
            <Segmented
              options={o().choices.map(c => ({ name: props.lang[c.label] }))}
              selected={selectedChoice(o(), props.values)}
              onChange={i => props.onChange(o().choices[i].set)}
            />
          }>
            <Match when={!o().choices[0].label}>
              <Toggle checked={selectedChoice(o(), props.values) !== 0} onChange={on => props.onChange(o().choices[on ? 1 : 0].set)} />
            </Match>
          </Switch>}
        </Match>
        <Match when={'key' in option && option}>
          {o => <>
            <Show when={picture(o().key)}>{src => <img class="ex-logo" alt="" src={src()} />}</Show>
            <Text title={value(o().key)} value={value(o().key)} onChange={v => props.onChange({ [o().key]: v.trim() })} />
            <Switch>
              <Match when={o().extensions}>
                <button onClick={() => browse(o().key, o().extensions)}>{props.lang.browse}</button>
              </Match>
            </Switch>
          </>}
        </Match>
      </Switch>
    </Setting>}
  </For>;
};

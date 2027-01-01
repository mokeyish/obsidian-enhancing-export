import { remote } from 'electron';
import * as path from 'path';
import { For, Match, Switch } from 'solid-js';
import type { Lang } from '../../lang';
import { PaperOption, Values, optionKeys, selectedChoice } from '../../paper';
import Setting, { Segmented, Text, Toggle } from './Setting';

/** Show the options of a template. The values can come from the note, from the last export or from the user. */
export default (props: {
  options: PaperOption[],
  values: Values,
  note: Values,
  vaultDir: string,
  lang: Lang['paper'],
  onChange: (values: Values) => void
}) => {
  const info = (option: PaperOption) => {
    const fromNote = optionKeys(option).some(k => k in props.note && props.note[k] === props.values[k]);
    return [option.info && props.lang[option.info], fromNote ? props.lang.fromNote : undefined].filter(o => o).join(' · ');
  };
  const value = (key: string) => `${props.values[key] ?? ''}`;

  const browse = async (key: string, extensions: string[]) => {
    const { canceled, filePaths } = await remote.dialog.showOpenDialog({
      properties: ['openFile'],
      defaultPath: props.vaultDir,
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

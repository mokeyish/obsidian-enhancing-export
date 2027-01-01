import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Lang } from '../../lang';
import { KINDS, PAPERS } from '../../paper';
import previews from '../previews';
import { Segmented } from './Setting';

export type Template = { name: string, id: string | null };

const Preview = (props: { id: string | null }) =>
  <Show when={previews[props.id]} fallback={<div class="ex-preview" />}>
    <img class="ex-preview" src={previews[props.id]} alt="" />
  </Show>;

const COLUMNS = ['allTemplates', 'oneColumn', 'twoColumns'] as const;

/** Show the chosen template, and all templates as page previews when the user wants to change it. */
export default (props: {
  templates: Template[],
  selected: string | null,
  open?: boolean, // Start with all templates.
  lastUsed?: string | null,
  lang: Lang['paper'],
  onChange: (id: string | null) => void
}) => {
  const [open, setOpen] = createSignal(!!props.open);
  const [query, setQuery] = createSignal('');
  const current = createMemo(() => props.templates.find(t => t.id === props.selected));
  const [columns, setColumns] = createSignal<typeof COLUMNS[number]>('allTemplates');
  const groups = createMemo(() => {
    const found = props.templates.filter(t => {
      const paper = PAPERS[t.id];
      const fits = columns() === 'allTemplates' || !paper || [columns(), 'oneOrTwoColumns'].includes(paper.columns);
      return fits && t.name.toLowerCase().includes(query().trim().toLowerCase());
    });
    return [...KINDS, undefined]
      .map(kind => ({ title: props.lang[kind ?? 'otherTemplates'], templates: found.filter(t => PAPERS[t.id]?.kind === kind) }))
      .filter(group => group.templates.length > 0);
  });
  const info = () => [
    props.lang[PAPERS[props.selected]?.columns],
    props.selected === props.lastUsed ? props.lang.usedLastTime : undefined
  ].filter(o => o).join(' · ');

  let changeButton: HTMLButtonElement;
  const choose = (id: string | null) => {
    setOpen(false);
    setQuery('');
    changeButton?.focus(); // Chromium drops the focus with the gallery.
    props.onChange(id);
  };
  /** Choose the first match with Enter, but not while an input method uses Enter to end a word. */
  const onEnter = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.isComposing && query().trim() && groups().length > 0) {
      e.preventDefault();
      choose(groups()[0].templates[0].id);
    }
  };

  return <Show when={open()} fallback={
    <div class="ex-template">
      <Preview id={props.selected} />
      <div>
        <div class="ex-template-name">{current()?.name}</div>
        <div class="setting-item-description">{info()}</div>
        <button ref={changeButton} onClick={() => setOpen(true)}>{props.lang.changeTemplate}</button>
      </div>
    </div>
  }>
    <div class="ex-gallery">
      <div class="ex-gallery-bar">
        <input
          type="text"
          ref={el => setTimeout(() => el.focus())}
          placeholder={props.lang.searchTemplates}
          aria-label={props.lang.searchTemplates}
          onInput={e => setQuery(e.target.value)}
          onKeyDown={onEnter}
        />
        <Segmented
          options={COLUMNS.map(c => ({ name: props.lang[c] }))}
          selected={COLUMNS.indexOf(columns())}
          onChange={i => setColumns(COLUMNS[i])}
        />
      </div>
      <div class="ex-gallery-groups" ref={el => setTimeout(() => el.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' }))}>
        <For each={groups()} fallback={<div class="setting-item-description">{props.lang.noTemplate}</div>}>
          {group => <>
            <div class="ex-gallery-title">{group.title}</div>
            <div class="ex-gallery-grid">
              <For each={group.templates}>
                {t => <button aria-pressed={t.id === props.selected} onClick={() => choose(t.id)}>
                  <Preview id={t.id} />
                  {t.name}
                  <span class="setting-item-description">{props.lang[PAPERS[t.id]?.columns]}</span>
                </button>}
              </For>
            </div>
          </>}
        </For>
      </div>
    </div>
  </Show>;
};

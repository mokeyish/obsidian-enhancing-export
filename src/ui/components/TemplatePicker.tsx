import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Lang } from '../../lang';
import { PAPERS } from '../../paper';
import previews from '../previews';

export type Template = { name: string, id: string | null };

const Preview = (props: { id: string | null }) =>
  <Show when={previews[props.id]} fallback={<div class="ex-preview" />}>
    <img class="ex-preview" src={previews[props.id]} alt="" />
  </Show>;

/** Show the chosen template, and all templates as page previews when the user wants to change it. */
export default (props: {
  templates: Template[],
  selected: string | null,
  lastUsed?: string | null,
  lang: Lang['paper'],
  onChange: (id: string | null) => void
}) => {
  const [open, setOpen] = createSignal(false);
  const [query, setQuery] = createSignal('');
  const current = createMemo(() => props.templates.find(t => t.id === props.selected));
  const found = createMemo(() => props.templates.filter(t => t.name.toLowerCase().includes(query().trim().toLowerCase())));
  const info = () => [
    props.lang[PAPERS[props.selected]?.columns],
    props.selected === props.lastUsed ? props.lang.usedLastTime : undefined
  ].filter(o => o).join(' · ');

  const choose = (id: string | null) => {
    setOpen(false);
    setQuery('');
    props.onChange(id);
  };

  return <Show when={open()} fallback={
    <div class="ex-template">
      <Preview id={props.selected} />
      <div>
        <div class="ex-template-name">{current()?.name}</div>
        <div class="setting-item-description">{info()}</div>
        <button onClick={() => setOpen(true)}>{props.lang.changeTemplate}</button>
      </div>
    </div>
  }>
    <div class="ex-gallery">
      <input
        type="text"
        ref={el => setTimeout(() => el.focus())}
        placeholder={props.lang.searchTemplates}
        aria-label={props.lang.searchTemplates}
        onInput={e => setQuery(e.target.value)}
      />
      <div class="ex-gallery-grid">
        <For each={found()} fallback={<div class="setting-item-description">{props.lang.noTemplate}</div>}>
          {t => <button aria-pressed={t.id === props.selected} onClick={() => choose(t.id)}><Preview id={t.id} />{t.name}</button>}
        </For>
      </div>
    </div>
  </Show>;
};

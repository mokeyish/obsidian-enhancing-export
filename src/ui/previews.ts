/** The first page of each included template, by template name. */
export default Object.fromEntries(
  Object.entries(import.meta.glob<string>('./previews/*.webp', { eager: true, query: '?inline', import: 'default' })).map(([file, url]) => [
    file.substring('./previews/'.length, file.length - '.webp'.length),
    url,
  ])
);

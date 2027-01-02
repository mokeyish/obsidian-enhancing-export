<h1 align="center">Obsidian Enhancing Export</h1>

<p align="center">
  Export your Obsidian notes to PDF, Word, HTML and 14 other formats.
</p>

<p align="center">
  <img src="https://img.shields.io/github/v/release/mokeyish/obsidian-enhancing-export?display_name=tag&include_prereleases" alt="Latest release">
</p>

<p align="center">
  <a href="https://community.obsidian.md/plugins/obsidian-enhancing-export">Plugin page</a> | English | <a href="https://github.com/mokeyish/obsidian-enhancing-export/blob/main/README_zh-CN.md">中文</a>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/mokeyish/obsidian-enhancing-export/main/screenshot/demo.gif" width="830" alt="A note in Obsidian becomes a NeurIPS paper and then an IEEE paper">
</p>

## Install

1. Install [pandoc](https://pandoc.org/installing.html) 3.1.9 or later.
2. In Obsidian, open `Settings`, then `Community plugins`. Search for `Enhancing Export`, install it and enable it.
3. For a PDF, also install [Typst](https://github.com/typst/typst#installation) or LaTeX. Typst is smaller and faster.

If the plugin does not find a program, add its folder to `PATH` in the plugin settings.

## Export a note

Click `Export to...` in the file menu, choose a format and click `Export`. The command `Export with Previous` repeats your last export for the open note.

## Write a paper

Run the command `Start a paper` and click one of the [14 templates](https://github.com/DrLeucine/obsidian-pandoc-templates). The plugin makes a note to fill in. For a note that you already have, choose the format `PDF` and click `Change template`.

| In the note | In the PDF |
| --- | --- |
| `[@smith2024]` | A citation |
| <code>![[figure.png&#124;Caption&#124;300]] ^fig-one</code> | A figure that is 300 pixels wide |
| `[[#^fig-one]]` | The number of the figure |
| `![[Another note]]` | The text of that note |
| `%%text%%` | Nothing |

To add your own templates, put the `.tex` or `.typ` files in `~/.local/share/pandoc/templates`. On Windows, use `%APPDATA%\pandoc\templates`.

## Add your own command

In the plugin settings, click `+` and choose the template `Custom`. For example, this command makes a plain text file:

```bash
pandoc "${currentPath}" -t plain -o "${outputPath}"
```

<details>
<summary>All variables</summary>

| Variable | Value |
| --- | --- |
| `${outputPath}` | The path of the exported file: `/Users/you/Documents/test.pdf` |
| `${outputDir}` | The folder of the exported file: `/Users/you/Documents` |
| `${outputFileName}` | The name of the exported file without its extension: `test` |
| `${outputFileFullName}` | The name of the exported file with its extension: `test.pdf` |
| `${currentPath}` | The path of the note: `/Users/you/Notes/readme.md` |
| `${currentDir}` | The folder of the note: `/Users/you/Notes` |
| `${currentFileName}` | The name of the note without its extension: `readme` |
| `${currentFileFullName}` | The name of the note with its extension: `readme.md` |
| `${vaultDir}` | The folder of the vault |
| `${attachmentFolderPath}` | The attachment folder that is set in Obsidian |
| `${embedDirs}` | The folders of the embedded files, for example for `--resource-path="${embedDirs}"` |
| `${mediaDir}` | A temporary folder for `--extract-media`. The plugin deletes it after the export. |
| `${metadata.title}` | The property `title` of the note. This works for each property. |

</details>

## Links

- [Report a problem](https://github.com/mokeyish/obsidian-enhancing-export/issues) or [help with the code](https://github.com/mokeyish/obsidian-enhancing-export/blob/main/CONTRIBUTING.md)
- [Obsidian Tutorial for Academic Writing](https://betterhumans.pub/obsidian-tutorial-for-academic-writing-87b038060522)
- [Filters for pandoc](https://github.com/pandoc-ext) and a [LaTeX math editor](https://math.yish.org/)
- By the same author: [Obsidian Code Emitter](https://github.com/mokeyish/obsidian-code-emitter)

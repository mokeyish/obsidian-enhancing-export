# Obsidian Enhancing Export Plugin

![GitHub release (latest by date including pre-releases)](https://img.shields.io/github/v/release/mokeyish/obsidian-enhancing-export?display_name=tag&include_prereleases)
![Obsidian Downloads](https://img.shields.io/badge/dynamic/json?logo=obsidian&color=%23483699&label=downloads&query=%24%5B%27obsidian-enhancing-export%27%5D.downloads&url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json)

English | [中文](https://github.com/mokeyish/obsidian-enhancing-export/blob/master/README_zh-CN.md)

This is an enhancing export plugin base on `Pandoc` for Obsidian ([https://obsidian.md/](https://obsidian.md/)). It's allow you to export to formats like `Markdown`,`Markdown (Hugo)`,`HTML`,`docx`,`Latex` etc.

Where `Markdown`,`Markdown (Hugo)`,`HTML` will export and its media resource together.

**Note：**  `Markdown`,`Markdown (Hugo)`,`HTML` are tested in Mac OS, Windows, and Linux as I used it for myself, others are not tested well.


**Ads**: You might like my other plugins 🤪
- [Obsidian Code Emitter](https://github.com/mokeyish/obsidian-code-emitter)


## Screen shot

- Export view，click on `Export to...` on file menu.

  ![](https://raw.githubusercontent.com/mokeyish/obsidian-enhancing-export/master/screenshot/exportview_en-US.png)
- Setting view

  ![](https://raw.githubusercontent.com/mokeyish/obsidian-enhancing-export/master/screenshot/settingview_en-US.png)

## Installation

1. First install the latest `pandoc` (3.1.9+), and then add `pandoc` path to environment variable `PATH` or set absolute path of `pandoc` in the plugin setting view.

   See more details in [https://pandoc.org/installing.html](https://pandoc.org/installing.html)。

2. Search `obsidian-enhancing-export` in the community plugins of obsidian, and install it.

## PDF templates

To start a new paper, run the command `Start a paper` and click a template. The plugin makes a note with the properties and sections to fill in.

Choose the format `PDF` and then a template in the export dialog. `Made with` chooses the program that makes the PDF: [Typst](https://github.com/typst/typst#installation) or LaTeX. You must install that program.

- The dialog shows the options of the template, for example the version for review without authors.
- The options start from the properties of the note. A change in the dialog applies to the export and never edits the note.
- The plugin remembers the template and the options, also for `Export with Previous`. The version starts from the note, or from the last export of the same note.
- The logo of a dissertation can be a picture, a PDF or a web address. Write `titlepage-logo: logo.png`, `"[[logo.png]]"` or `https://...` in the note, or choose it in the dialog.
- `Citation style` changes the look of the citations, for example to `[1]` for IEEE. Choose a `.csl` file, for example from [zotero.org/styles](https://www.zotero.org/styles), or write `csl: ieee.csl` in the note.
- Write `![[figure.png|Caption|300]] ^fig-one` for a figure that is 300 pixels wide, and `[[#^fig-one]]` for its number. This also works after the caption of a table. For an equation, write the `^name` on its own line, after an empty line.
- Callouts, `==highlights==` and embedded notes print as Obsidian shows them.
- `%%comments%%` stay out of the PDF, and links such as `[[#Methods]]` go to the heading.
- ICML, ICLR, bioRxiv and eLife need more files for LaTeX. The dialog shows their names.

To add your own templates, put the `.tex`, `.latex` or `.typ` files in the template folder of `pandoc`:

- macOS and Linux: `~/.local/share/pandoc/templates`
- Windows: `%APPDATA%\pandoc\templates`

A file there replaces the included template with the same name. The plugin never changes this folder.

The included templates and their options are described in [obsidian-pandoc-templates](https://github.com/universvm/obsidian-pandoc-templates).

## Customize export commands

You can customize your export command by yourself, click `add` in the plugin setting view and then choose template `custom` to add new custom configuration.

## Variables 

You can use `${variables}` in custom export command, their values are:

| Key                       | Value                                                        |
| ------------------------- | ------------------------------------------------------------ |
| `${outputPath}`           | Output file path after export. For example， if your export to location `/User/aaa/Documents/test.pdf`, then `${outputDir}`  will be replace that path. |
| `${outputDir}`            | Output directory of saved exported file，It will be `/User/aaa/Documents` in above case. |
| `${outputFileName}`       | File name (without extension)  of the saved exported file. It will be `test` in above case. |
| `${outputFileFullName}`   | File name (with extension)  of the saved exported file. It will be `test.pdf` in above case. |
| `${currentPath}`          | Path of currently edited file. For example, if your are editing `/User/aaa/Documents/readme.md`, the the value will be `/User/aaa/Documents/readme.md`. |
| `${currentDir}`           | Current directory of currently edited file, It will be`/User/aaa/Documents` in above case. |
| `${currentFileName}`      | Filename without extension of currently edited file, It will be `readme` in above case. |
| `${currentFileFullName}`  | Filename with extension of currently edited file. It will be `readme.md` in above case. |
| `${vaultDir}`             | The obsidian current vaultDir.                               |
| `${attachmentFolderPath}` | The `attachmentFolderPath` of Obsidian.                      |
| `${embedDirs}` 			| String containing directories of embedded files for use with --resource-path argument e.g. --resource-path=`${embedDirs}`    |
| `${mediaDir}`             | Temporary folder for `--extract-media`. The plugin deletes it after the export. |
| Others variables          | You can use `keyword: value` in [YAML Front Matter](https://jekyllrb.com/docs/front-matter/), then use `${metadata.keyword}` |

## Related resources

- **Tutorial**: [Obsidian Tutorial for Academic Writing](https://betterhumans.pub/obsidian-tutorial-for-academic-writing-87b038060522) - tutorial on how to setup this plugin and use it for academic writing (export to `.docx`, `.pdf`, `.tex`, `.bib`)
- **A collection of lua filters for pandoc**: [https://github.com/pandoc-ext](https://github.com/pandoc-ext) - Filters and other goodies to get the most out of pandoc, the universal document converter.
- **Math latex editor**: [https://math.yish.org/](https://math.yish.org/)

## Finally

- Welcome to provide more command templates to [here](src/export_templates.ts).
- Feel free to file an issue for any questions.

// Pandoc template for Typst: APA 7th edition
// Layout: after apa7.cls.
//
// Set these in the note's properties:
//   mode: man   manuscript, double-spaced (default)
//         stu   student paper. Also set course, professor and date.
//         jou   journal article, two columns
//         doc   plain document, single-spaced
//   running-title and running-authors   for the page headers
//   author-note: Text
//   submission: true             hide the authors for review
//   corresponding: true   on an author, to name them as the contact
// For APA citations, export with --citeproc and the apa.csl style.
#let mode = "$if(mode)$$mode$$else$man$endif$"
#let column-count = if mode == "jou" { 2 } else { 1 }
#let column-width = if mode == "jou" { 3.35in } else { 6.5in }

// ---- pandoc support (identical in every Typst template) ----------------------
// Read the note's properties, and style what pandoc writes for the body.
#let to-string(it) = {
  if it == none { "" } else if type(it) == str { it } else if it == [ ] { " " } else if it.has("text") { to-string(it.text) } else if it.has("children") { it.children.map(to-string).join("", default: "") } else if it.has("body") { to-string(it.body) } else if it.func() == smartquote { if it.double { "\"" } else { "'" } } else { "" }
}
#let filled(it) = to-string(it).trim() != ""
#let title = [$if(title)$$title$$else$Set the title in the note's properties$endif$]
#let abstract = [$abstract$]
#let keywords = ($for(keywords)$[$keywords$], $endfor$)
#let submission = $if(submission)$true$else$false$endif$
#let final = $if(final)$true$else$false$endif$

// Authors. Each distinct affiliation gets one number.
#let authors = (
$for(authors)$
  (
    name: [$if(authors.name)$$authors.name$$else$$authors$$endif$],
    lines: ([$authors.affiliation$], [$authors.institution$], [$authors.address$]).filter(filled),
    institutes: ([$authors.affiliation$], [$authors.institution$]).filter(filled),
    place: ([$authors.city$], [$authors.country$]).filter(filled),
    email: [$authors.email$],
    corresponding: $if(authors.corresponding)$true$else$false$endif$,
  ),
$endfor$
$if(authors)$
$else$
$for(author)$
  (
    name: [$if(author.name)$$author.name$$else$$author$$endif$],
    lines: ([$author.affiliation$], [$author.institution$], [$author.address$]).filter(filled),
    institutes: ([$author.affiliation$], [$author.institution$]).filter(filled),
    place: ([$author.city$], [$author.country$]).filter(filled),
    email: [$author.email$],
    corresponding: $if(author.corresponding)$true$else$false$endif$,
  ),
$endfor$
$endif$
)
// The texts of the footnotes in a name.
#let notes-of(it) = if it.func() == footnote { (it.body,) } else if it.has("children") { it.children.map(notes-of).flatten() } else if it.has("body") { notes-of(it.body) } else { () }
// A name with each of its footnotes replaced by change(footnote).
#let change-notes(change, it) = {
  let inner = change-notes.with(change)
  if notes-of(it).len() == 0 { it }
  else if it.func() == footnote { change(it) }
  else if it.has("children") { it.children.map(inner).join(default: []) }
  else if it.func() == link { link(it.dest, inner(it.body)) }
  else { (it.func())(inner(it.body)) }
}
#let author-notes = authors.map(author => notes-of(author.name))
// `name` is without the footnotes, for the page headers and contacts. Authors with the same footnote share one mark.
#let authors = authors.enumerate().map(((index, author)) => (
  ..author,
  name: change-notes(it => [], author.name),
  name-and-notes: change-notes(it => {
    let first = author-notes.position(notes => it.body in notes)
    let key = label("author-note-" + str(author-notes.flatten().position(body => body == it.body)))
    if author-notes.at(first).filter(body => body == it.body).len() > 1 { it } else if first == index [#it#key] else { footnote(key) }
  }, author.name),
))
#let affiliations = ()
#for author in authors {
  let affiliation = author.lines.join[, ]
  if affiliation != none and affiliation not in affiliations { affiliations.push(affiliation) }
}
// The number of an author's affiliation, or none.
#let affiliation-number(author) = {
  let index = affiliations.position(it => it == author.lines.join[, ])
  if index != none { index + 1 }
}
// The authors marked as corresponding, or else the first one.
#let contacts = {
  let marked = authors.filter(author => author.corresponding)
  (if marked.len() > 0 { marked } else { authors.slice(0, calc.min(1, authors.len())) }).filter(author => filled(author.email))
}
#let email(author) = link("mailto:" + to-string(author.email), to-string(author.email))
// All names on one line. mark: what to set after a name, from its affiliation number.
#let author-line(mark: author => none, sep: [, ], last: [ and ]) = {
  authors.map(author => box(author.name-and-notes + mark(author))).join(sep, last: if authors.len() > 1 { last })
}
// The names with affiliations below, in rows of at most n columns.
#let author-grid(n, cell, gutter: 1fr, row-gutter: 1.5em, align: center) = {
  set par(justify: false)
  for row in authors.chunks(n) {
    block(above: 0pt, below: row-gutter, width: 100%, std.align(align, grid(
      columns: if gutter == 1fr { (1fr,) * row.len() } else { row.len() },
      column-gutter: if gutter == 1fr { 1em } else { gutter },
      align: align,
      ..row.map(cell),
    )))
  }
}

#set document(title: title, author: if submission { () } else { authors.map(author => to-string(author.name)) }, keywords: keywords.map(to-string))
#set text(lang: "$if(lang)$$lang$$else$en$endif$")
$if(region)$
#set text(region: "$region$")
$endif$
#set par(justify: true)
$if(smart)$
$else$
#set smartquote(enabled: false)
$endif$
#let small-caps(it) = {
  show regex("\p{Ll}+"): lower => text(size: 0.8em, upper(lower))
  it
}
#let horizontalrule = line(start: (25%, 0%), end: (75%, 0%), stroke: 0.5pt)
#let divider = if "divider" in dictionary(std) { std.divider } else { () => horizontalrule }
#show terms: set par(first-line-indent: 0pt)
#show terms: it => for item in it.children {
  block(inset: (left: 1.5em))[#h(-1.5em)#strong(item.term) #h(0.5em) #item.description]
}
#show raw.where(block: true): set par(justify: false)
#show raw.where(block: true): set block(above: 1.2em, below: 1.2em)
#show quote.where(block: true): set block(above: 1.2em, below: 1.2em)
#show regex("[☐☒]"): set text(font: "DejaVu Sans Mono")
$if(highlighting-definitions)$
$highlighting-definitions$
$endif$

// Typst 0.14 renamed math symbols. pandoc 3.7 writes the old names, so keep both.
#let times = std.symbol("×", ("big", "⨉"), ("o", "⊗"), ("o.l", "⨴"), ("o.r", "⨵"), ("o.hat", "⨶"), ("o.big", "⨂"), ("div", "⋇"), ("three.l", "⋋"), ("three.r", "⋌"), ("l", "⋉"), ("r", "⋊"), ("square", "⊠"), ("triangle", "⨻"), ("circle", "⊗"), ("circle.big", "⨂"))
#let minus = std.symbol("−", ("o", "⊖"), ("dot", "∸"), ("plus", "∓"), ("square", "⊟"), ("tilde", "≂"), ("triangle", "⨺"), ("circle", "⊖"))
#let dot = std.symbol(("op", "⋅"), ("basic", "\u{2e}"), ("c", "·"), ("o", "⊙"), ("o.big", "⨀"), ("square", "⊡"), ("double", "¨"), ("triple", "\u{20db}"), ("quad", "\u{20dc}"), ("circle", "⊙"), ("circle.big", "⨀"))
#let div = std.symbol("÷", ("o", "⨸"), ("slanted.o", "⦼"), ("circle", "⨸"))
#let ast = std.symbol(("op", "∗"), ("op.o", "⊛"), ("basic", "*\u{fe0e}"), ("low", "⁎"), ("double", "⁑"), ("triple", "⁂"), ("square", "⧆"), ("circle", "⊛"))
#let angle = std.symbol("∠", ("acute", "⦟"), ("arc", "∡"), ("arc.rev", "⦛"), ("azimuth", "⍼"), ("obtuse", "⦦"), ("rev", "⦣"), ("right", "∟"), ("right.rev", "⯾"), ("right.arc", "⊾"), ("right.dot", "⦝"), ("right.square", "⦜"), ("s", "⦞"), ("spatial", "⟀"), ("spheric", "∢"), ("spheric.rev", "⦠"), ("spheric.t", "⦡"), ("l", "⟨"), ("r", "⟩"), ("l.double", "⟪"), ("r.double", "⟫"))
#let bracket = std.symbol(("l", "["), ("l.tick.t", "⦍"), ("l.tick.b", "⦏"), ("l.stroked", "⟦"), ("r", "]"), ("r.tick.t", "⦐"), ("r.tick.b", "⦎"), ("r.stroked", "⟧"), ("t", "⎴"), ("b", "⎵"), ("l.double", "⟦"), ("r.double", "⟧"))
#let planck = std.symbol("ħ", ("reduce", "ℏ"))
#let sect = std.symbol("∩", ("serif", "∩\u{fe00}"), ("and", "⩄"), ("big", "⋂"), ("dot", "⩀"), ("double", "⋒"), ("sq", "⊓"), ("sq.serif", "⊓\u{fe00}"), ("sq.big", "⨅"), ("sq.double", "⩎"))

// A heading with its number, set apart by a gap.
#let numbered-heading(it, gap: 0.8em, body: it => it) = block(sticky: true, {
  if it.numbering != none {
    counter(heading).display(it.numbering)
    h(gap)
  }
  body(it.body)
})
#let run-in(body) = body + h(0.6em, weak: true)
#let today = datetime.today().display("[month repr:long] [day padding:none], [year]")

// Notes to the authors have symbols, because the affiliations have numbers.
#let note-mark(..marks) = n => marks.at(calc.rem(n - 1, marks.pos().len())) * calc.ceil(n / marks.pos().len())
#set footnote(numbering: note-mark("†", "‡", "§", "¶"))

// Title area: across all columns of the first page.
#let title-area(clearance: 1.5em, body) = {
  let body = { set par(justify: false); body }
  if column-count == 1 { body + v(clearance, weak: true) } else {
    // Typst drops the footnotes of this area. Show their marks there, and set the notes in the first column.
    let mark = it => {
      let note = if type(it.body) == label { query(it.body).first() } else { it }
      super(numbering(it.numbering, ..counter(footnote).at(note.location())))
    }
    place(top, float: true, scope: "parent", clearance: clearance, block(width: 100%, { show footnote: mark; body }))
    counter(footnote).update(0)
    context {
      let notes = query(selector(footnote).before(here())).filter(it => type(it.body) != label)
      if notes.len() > 0 { place(hide(notes.map(it => footnote(numbering: it.numbering, it.body)).join())) }
    }
  }
}

// Tables: rules above and below, and columns as wide as their content.
#set table(inset: (x: 5pt, y: 3pt), stroke: none)
#set table.hline(stroke: 0.5pt)
#show table: set par(justify: false, first-line-indent: 0pt, leading: 0.5em)
#show table: set align(start)
#let parts-of(it, ..kinds) = if it.func() in kinds.pos() { (it,) } else if it.has("children") { it.children.map(it => parts-of(it, ..kinds)).flatten() } else if it.has("body") { parts-of(it.body, ..kinds) } else { () }
// A table that is too wide: each column gets its longest word or equation, then the columns that need little more get it first.
#let share-width(count, children, available) = {
  let cells = children.map(it => if it.func() == table.header { it.children } else { it }).flatten().filter(it => it.func() == table.cell)
  let merged = cells.any(it => it.at("colspan", default: 1) != 1 or it.at("rowspan", default: 1) != 1)
  let pictures = cells.any(it => parts-of(it, image, layout).len() > 0) // Their width can depend on the column.
  if merged or pictures or cells.len() == 0 or calc.rem(cells.len(), count) != 0 { return count }
  let widest(parts) = range(count).map(i => calc.max(..cells.slice(i).chunks(count).map(row => parts(row.first().body)).flatten().map(it => measure(it).width)) + 10pt)
  let word = widest(it => (sym.zws, ..to-string(it).split(), ..parts-of(it, math.equation)))
  let full = widest(it => it)
  let rest = available - word.sum()
  if full.sum() <= available { return count }
  if rest < 0pt { return word.map(it => it * (available / word.sum())) }
  let needs = word.zip(full).map(((word, full)) => full - word)
  let limit = 0pt
  for (i, need) in needs.sorted().enumerate() {
    limit = rest / (count - i)
    if need > limit { break }
    rest -= need
  }
  word.zip(needs).map(((word, need)) => word + calc.min(need, limit))
}
#show table: it => {
  if type(it.columns) == array and it.columns.any(width => type(width) == relative and width.ratio > 0%) {
    let (children, columns, ..rest) = it.fields()
    let _ = rest.remove("label", default: none)
    layout(size => table(columns: share-width(columns.len(), children, size.width), ..rest, ..children))
  } else {
    block(stroke: (y: 0.8pt), breakable: true, it)
  }
}
#show figure.where(kind: table): set figure.caption(position: top)
#show figure.where(caption: none): set figure(numbering: none)
// pandoc-crossref puts a table with a label in a block. Take it out, to center and place it.
#show block: it => {
  let label = it.at("label", default: none)
  if label != none and str(label).starts-with("tbl:") { it.body } else { it }
}
// Only a table longer than half a page may break. In two columns, a table with many
// columns goes across the page.
#show figure.where(kind: table): it => context {
  let inner = it.body
  while inner.has("body") { inner = inner.body }
  if inner.func() != table { return it }
  let count = if type(inner.columns) == array { inner.columns.len() } else { inner.columns }
  let natural = table(columns: count, align: inner.align, ..inner.children)
  let height = measure(natural, width: column-width * column-count).height
  set block(breakable: height > 0.5 * page.height)
  if column-count > 1 and (count > 4 or measure(natural).width > 1.2 * column-width) and height < 0.8 * page.height {
    // Not at the top of the first page, because the title is there.
    place(if here().page() == 1 { bottom } else { auto }, float: true, scope: "parent", clearance: 1.5em, it)
  } else { it }
}

// Captions. pandoc-crossref writes "Figure 1: " in front of the caption, so take it off.
#let caption-parts(it) = {
  let number = if it.numbering != none { it.counter.display(it.numbering) }
  let children = if it.body.has("children") { it.body.children } else { (it.body,) }
  let head = ""
  for (index, child) in children.enumerate() {
    if index > 5 { break }
    head += to-string(child)
    let found = head.match(regex("^\s*(Figure|Fig|Table|Tab|Tbl|" + to-string(it.supplement) + ")\.?[\s\u{a0}]*([\w.]+):\s*"))
    if found != none and (found.end < head.len() or index + 1 == children.len()) {
      return (number: found.captures.at(1), body: head.slice(found.end) + children.slice(index + 1).join())
    }
  }
  (number: number, body: it.body)
}
#let caption-style(label: it => it, sep: [: ], body: it => it) = it => {
  let parts = caption-parts(it)
  if parts.number == none { return body(parts.body) }
  label[#it.supplement~#parts.number#sep] + body(parts.body)
}

// Citations made by citeproc, and citations that nobody resolved.
#show <refs>: set par(first-line-indent: 0pt, hanging-indent: $if(csl-hanging-indent)$$csl-hanging-indent$$else$1.5em$endif$$if(csl-entry-spacing)$, spacing: $csl-entry-spacing$$endif$)
#let native-bibliography = $if(citations)$$if(bibliography)$true$else$false$endif$$else$false$endif$
// Typst stops at a citation that is not in the bibliography, so look up the keys first.
// pandoc writes my\_refs.bib for my_refs.bib, and can break a long line at a space in the name.
#let bibliography-files = ($for(bibliography)$"$bibliography$", $endfor$).map(it => it.replace("\\", "").replace(regex("\n *"), " "))
#let bibliography-keys = if native-bibliography {
  bibliography-files.map(it => {
    if it.ends-with(regex("(?i)\\.ya?ml")) { yaml(it).keys() } else {
      read(it).matches(regex("@\\w+\\s*[{(]\\s*([^\\s,]+)\\s*,")).map(it => it.captures.first())
    }
  }).flatten()
} else { () }
// Without pandoc-crossref, @fig:one arrives here as a citation. Point it at the figure.
#let resolve(key, otherwise, bare: false) = context {
  let found = query(key)
  if found.len() > 0 and found.first().func() == figure and found.first().numbering != none {
    let it = found.first()
    link(it.location())[#if not bare [#it.supplement~]#numbering(it.numbering, ..it.counter.at(it.location()))]
  } else if found.len() > 0 and found.first().func() == heading {
    link(found.first().location(), found.first().body)
  } else if str(key) in bibliography-keys { otherwise } else if otherwise.at("form", default: "normal") != none [*\[#str(key)?\]*]
}
#show cite: it => resolve(it.key, it)
#show ref: it => resolve(it.target, it, bare: it.supplement == none) // LaTeX prints only the number for \ref.
// Fonts that macOS and Windows have. Typst ships the second one, for Linux.
#let serif-font = ("Times New Roman", "Libertinus Serif")
#let sans-font = ("Arial", "Libertinus Serif")
#let link-blue = rgb(0, 0, 128)
// ---- end of pandoc support ----------------------------------------------------


#let double = mode in ("man", "stu")
#let running-title = [$if(running-title)$$running-title$$else$#title$endif$]
#let running-authors = if submission [] else [$if(running-authors)$$running-authors$$else$#if authors.len() > 0 { authors.first().name }#if authors.len() > 1 [ et al.]$endif$]
#set page(paper: "us-letter", columns: column-count, margin: if mode == "jou" { (x: 0.75in, y: 1in) } else { 1in }, header: context {
  set par(leading: 0.5em, justify: false)
  let page = here().page()
  if mode == "stu" [#h(1fr) #page] else if mode == "jou" and calc.even(page) [#page #h(1fr) #upper(running-authors) #h(1fr)] else if mode == "jou" [#h(1fr) #upper(running-title) #h(1fr) #page] else [#upper(running-title) #h(1fr) #page]
})
#set columns(gutter: 0.3in)
#set text(font: "New Computer Modern", size: if mode == "jou" { 10pt } else { 12pt })
#set par(leading: if double { 1.32em } else { 0.55em }, spacing: if double { 1.32em } else { 0.55em }, first-line-indent: (amount: if mode == "jou" { 1em } else { 0.5in }, all: true), justify: not double)
#show heading: set text(size: if mode == "jou" { 10pt } else { 12pt })
#show heading.where(level: 1): set align(center)
#show heading.where(level: 3): set text(style: "italic")
#show heading.where(level: 4): it => run-in(it.body + [.])
#show heading.where(level: 5): it => run-in(emph(it.body) + [.])
#show heading: set block(above: if double { 1.32em } else { 1.2em }, below: if double { 1.32em } else { 0.8em })
#show figure: set block(above: 2em, below: 2em)
// APA puts the number and the title above a table or a figure.
#show figure: set figure.caption(position: top)
#show figure.caption: it => {
  let parts = caption-parts(it)
  set align(left)
  set par(first-line-indent: 0pt)
  if parts.number != none [*#it.supplement #parts.number* \ ]
  emph(parts.body)
}
#show figure.where(kind: table): set par(leading: 0.6em)
#show link: set text(fill: link-blue)
#set bibliography(style: "apa")

#let contact = if contacts.len() > 0 and not submission [Correspondence concerning this article should be addressed to #contacts.map(author => [#author.name (#email(author))]).join[ or to ].]
#let author-note-text = [$author-note$]
#let names = if submission [] else {
  let mark = author => if affiliations.len() > 1 { super([#affiliation-number(author)]) }
  author-line(mark: mark, last: if authors.len() > 2 [, and ] else [ and ])
  affiliations.enumerate(start: 1).map(((number, it)) => [\ #if affiliations.len() > 1 { super[#number] }#it]).join()
}
#let author-note = if not submission and (filled(author-note-text) or contact != none) [
  #align(center)[*Author Note*]
  #author-note-text

  #contact
]
#let keyword-line = if keywords.len() > 0 [_Keywords:_ #keywords.join[, ]]
#if double {
  v(if mode == "stu" { 1.5in } else { 1.8in })
  align(center)[
    #set par(first-line-indent: 0pt)
    *#title*
    #v(1em)
    #names
    #if mode == "stu" {
      ([$course$], [$professor$], [$date$]).filter(filled).map(it => [\ #it]).join()
    }
  ]
  if mode == "man" {
    v(1fr)
    author-note
  }
  pagebreak()
  if filled(abstract) {
    align(center)[*Abstract*]
    { set par(first-line-indent: 0pt); abstract }
    parbreak()
    keyword-line
    pagebreak()
  }
  align(center)[*#title*]
} else {
  title-area(clearance: 2em)[
    #set par(first-line-indent: 0pt)
    #align(center)[
      #text(size: 1.4em, title)
      #v(0.5em)
      #names
    ]
    #pad(x: 0.5in, top: 1em)[
      #abstract

      #keyword-line
    ]
  ]
  if author-note != none { place(bottom, float: true, clearance: 1em, text(size: 0.85em)[#line(length: 100%, stroke: 0.4pt) #author-note]) }
}

#set footnote(numbering: "1")
#counter(footnote).update(0)
$if(mainfont)$
#set text(font: "$mainfont$")
$endif$
$for(header-includes)$
$header-includes$
$endfor$
$for(include-before)$
$include-before$
$endfor$
$if(toc)$
#outline(depth: $toc-depth$)
$endif$

$body$

$if(citations)$
$if(bibliography)$
$for(nocite-ids)$
#cite(label("${it}"), form: none)
$endfor$
$if(csl)$
#set bibliography(style: "$csl$".replace("\\", "").replace(regex("\n *"), " "))
$endif$
#bibliography(bibliography-files$if(reference-section-title)$, title: [$reference-section-title$]$endif$)
$endif$
$endif$
$for(include-after)$
$include-after$
$endfor$

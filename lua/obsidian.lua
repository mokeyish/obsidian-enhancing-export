-- Print what Obsidian writes in its own way, such as %%comments%%, callouts, widths and [[#Heading]], as Obsidian shows it.
-- Make %w match only ASCII. In some languages it also matches single bytes of other letters.
os.setlocale('C', 'ctype')

local stringify = pandoc.utils.stringify
local LATEX, TYPST = FORMAT == 'latex', FORMAT == 'typst'

-- Return all text, also of the footnotes, which stringify leaves out. This is faster than a walk over each word.
local function all_text(el)
  local text = { stringify(el) }
  el:walk({ Note = function(note) text[#text + 1] = stringify(note.content) end })
  return table.concat(text, ' ')
end

-- Count the %% in the text. Code and math are not text.
local function count(el)
  local n = 0
  el:walk({ Str = function(s) n = n + select(2, s.text:gsub('%%%%', '')) end })
  return n
end

-- Remove everything from one %% to the next one. Without a next one, the %% stays.
local function strip(content)
  if not all_text(content):find('%%', 1, true) then return content end
  local total, n = count(content), 0
  local function hidden() return n % 2 == 1 and n < total end

  local function Str(s)
    if not hidden() and not s.text:find('%%', 1, true) then return nil end
    local kept, rest = pandoc.List(), s.text
    while true do
      local i = rest:find('%%', 1, true)
      local text = rest:sub(1, i and i - 1)
      if text ~= '' and not hidden() then kept:insert(pandoc.Str(text)) end
      if not i then return kept, false end
      n = n + 1
      if n == total and n % 2 == 1 then kept:insert(pandoc.Str('%%')) end
      rest = rest:sub(i + 2)
    end
  end
  local function other(el)
    if hidden() and count(el) == 0 then return {}, false end
  end

  return content:walk({ traverse = 'topdown', Str = Str, Inline = other, Block = other })
end

-- A comment never goes from one property to another.
local function strip_property(value)
  local kind = pandoc.utils.type(value)
  if kind == 'Inlines' or kind == 'Blocks' then return strip(value) end
  if kind == 'List' or kind == 'table' then
    for key, item in pairs(value) do value[key] = strip_property(item) end
  end
  return value
end

-- Fill the items that are empty in the note, such as a line with only "C.", to keep them.
local function keep_empty_items(list)
  list.content = list.content:map(function(item) return #item > 0 and item or pandoc.Blocks({ pandoc.Plain({ pandoc.Str('') }) }) end)
  return list
end

-- End a list at a heading, which pandoc takes as a part of the item above it.
local function end_lists(blocks)
  local out = pandoc.Blocks({})
  for _, block in ipairs(blocks) do
    if block.t ~= 'BulletList' and block.t ~= 'OrderedList' then
      out:insert(block)
    else
      local items = pandoc.List()
      local function finish()
        if #items == 0 then return end
        local list = block:clone()
        list.content = items
        out:insert(list)
        if block.t == 'OrderedList' then block.start = block.start + #items end
        items = pandoc.List()
      end
      for _, item in ipairs(block.content) do
        local _, at = item:find_if(function(el) return el.t == 'Header' end)
        at = at and at > 1 and at or #item + 1
        items:insert(pandoc.Blocks({ table.unpack(item, 1, at - 1) }))
        if at <= #item then
          finish()
          out:extend({ table.unpack(item, at) })
        end
      end
      finish()
    end
  end
  return out
end

-- Remove what a comment leaves empty.
local function drop_empty(block)
  for _, el in ipairs(block.content) do
    if el.t ~= 'Space' and el.t ~= 'SoftBreak' then return nil end
  end
  return {}
end

local function drop_empty_items(list)
  list.content = list.content:filter(function(item) return #item > 0 end)
  return #list.content > 0 and list or {}
end

local ids, headings = {}, pandoc.List()

local function remember(el)
  if el.identifier ~= '' then ids[el.identifier] = el.t end
end

-- Obsidian leaves marks out of its links to headings, and pandoc makes quotes and dashes typographic.
local function plain(text)
  for _, mark in ipairs({ '‘', '’', '“', '”', '–', '—', '…' }) do text = text:gsub(mark, ' ') end
  return (pandoc.text.lower(text):gsub('[%p%s]+', ' '):gsub('^ ', ''):gsub(' $', ''))
end

-- Find the first heading for a link such as #Heading or #Heading#Heading below it.
local function find(list, target, form)
  local at, level = 0, 0
  for name in target:gmatch('[^#]+') do
    if name:sub(1, 1) == '^' then return nil end -- The id of a block.
    local found
    for i = at + 1, #list do
      if list[i].level <= level then break end
      if form(list[i].text) == form(name) then found = i break end
    end
    if not found then return nil end
    at, level = found, list[found].level
  end
  return at > 0 and list[at].id or nil
end

local function decode(s)
  return (s:gsub('%%(%x%x)', function(h) return string.char(tonumber(h, 16)) end))
end

-- HTML tags that pandoc would leave out of a PDF.
local tags = {
  sup = pandoc.Superscript, sub = pandoc.Subscript, u = pandoc.Underline, s = pandoc.Strikeout, del = pandoc.Strikeout,
  b = pandoc.Strong, strong = pandoc.Strong, i = pandoc.Emph, em = pandoc.Emph,
  mark = function(content) return pandoc.Span(content, { class = 'mark' }) end,
}

local function html(el)
  return el.t == 'RawInline' and el.format == 'html' and el.text:lower() or ''
end

-- Turn <br>, <img> and pairs such as <sub>2</sub> into what they mean.
local has_html = false

local function read_html(content)
  if not has_html then return nil end
  local out, i = pandoc.Inlines({}), 1
  while i <= #content do
    local tag, close = html(content[i]), nil
    local name = tag:match('^<(%a+)>$')
    for j = i + 1, tags[name] and #content or 0 do
      if html(content[j]) == '</' .. name .. '>' then close = j break end
    end
    if close then
      out:insert(tags[name](read_html(pandoc.Inlines({ table.unpack(content, i + 1, close - 1) }))))
      i = close
    elseif tag:match('^<br%s*/?>$') then
      out:insert(pandoc.LineBreak())
    elseif tag:match('^<img%s') then
      out:extend(pandoc.utils.blocks_to_inlines(pandoc.read(content[i].text, 'html').blocks))
    else
      out:insert(content[i])
    end
    i = i + 1
  end
  return out
end

-- Set the first line of a callout as its title. Without a title, Obsidian shows the kind of callout.
local function callout(quote)
  local first = quote.content[1]
  local mark = first and first.t == 'Para' and first.content[1]
  local kind = mark and mark.t == 'Str' and mark.text:match('^%[!([^%]|]+)[^%]]*%][+-]?$')
  if not kind then return nil end
  local title, rest = pandoc.Inlines({}), pandoc.Inlines({})
  local part = title
  for i = 2, #first.content do
    local el = first.content[i]
    if part == title and (el.t == 'SoftBreak' or el.t == 'LineBreak') then part = rest
    elseif #part > 0 or el.t ~= 'Space' then part:insert(el) end
  end
  if #title == 0 then title:insert(pandoc.Str((kind:gsub('^%l', string.upper)))) end
  quote.content:remove(1)
  if #rest > 0 then quote.content:insert(1, pandoc.Para(rest)) end
  quote.content:insert(1, pandoc.Para({ pandoc.Strong(title) }))
  return quote
end

local function read_file(path)
  local handle = io.open(path, 'rb')
  if not handle then -- Lua on Windows cannot open every name, but pandoc can.
    local ok, _, text = pcall(pandoc.mediabag.fetch, path)
    return ok and text or nil
  end
  local text = handle:read('a')
  handle:close()
  return text
end

-- The path of the file that Obsidian shows for each embed, by note and link. The plugin writes it to a file.
local embeds = pandoc.system.environment().OBSIDIAN_EMBEDS
embeds = embeds and pandoc.json.decode(read_file(embeds), false)
local written = {} -- The links in the notes, by the path that replaces them.

-- pandoc writes the link itself as the caption of ![[file]].
local function is_link(image, text) return text == image.src or (written[image.src] or {})[text] ~= nil end

-- Write a file path as a link, because pandoc reads these characters there.
local function encode(path) return (path:gsub('[%%#?]', function(c) return ('%%%02X'):format(c:byte()) end)) end

-- Point a picture at the file that Obsidian shows, because another one can have the same name.
local function locate(image, source)
  local name, page = image.src:match('^([^#]*)(.*)$')
  local links = embeds and embeds[source] or {}
  local path = links[name:gsub('\\$', '') .. ''] or links[decode(name)]
  if not path or path:match('%.md$') then return nil end
  local src = encode(path) .. page
  written[src] = written[src] or {}
  written[src][image.src] = true
  image.src = src
  return image
end

local function is_wikilink(el) return el.title == 'wikilink' or el.classes:includes('wikilink') end

-- Read a text with the options of the note, but without one of them. A comment at its start is not a title.
local function read(text, without)
  local extensions = pandoc.List(PANDOC_READER_OPTIONS.extensions):filter(function(e) return e ~= 'pandoc_title_block' and e ~= without end)
  return pcall(pandoc.read, text, { format = 'markdown', extensions = extensions })
end

-- Read the text formatting in the caption of ![[file|caption]], which pandoc leaves as it is.
local captions = {}

local function read_wiki_text(content)
  local text = stringify(content)
  if not text:find('[*_$@`=~^\\]') then return content end
  if not captions[text] then
    local ok, doc = read(text)
    captions[text] = ok and #doc.blocks == 1 and doc.blocks[1].t == 'Para' and doc.blocks[1].content or content
  end
  return captions[text]:clone()
end

-- Return the caption and the width in pixels of ![[file|caption|300]], ![[file|300x200]] or ![caption|300](file).
local function describe(image)
  local caption = image.caption:clone()
  if is_wikilink(image) and not is_link(image, stringify(caption)) then caption = read_wiki_text(caption) end
  local last = caption[#caption]
  local text, width
  if last and last.t == 'Str' and not image.attributes.width then
    text, width = last.text:match('^(.*)|(%d+)x?%d*$')
    if not width and #caption == 1 then text, width = '', last.text:match('^(%d+)x?%d*$') end
  end
  if width then
    caption:remove()
    if text ~= '' then caption:insert(pandoc.Str(text))
    elseif #caption > 0 and caption[#caption].t == 'Space' then caption:remove() end
  elseif is_wikilink(image) and is_link(image, stringify(caption)) then
    caption = pandoc.Inlines({}) -- pandoc writes the name of the file there.
  end
  return caption, tonumber(width)
end

local function only_image(blocks)
  local inlines = #blocks == 1 and blocks[1].content
  return inlines and #inlines == 1 and inlines[1].t == 'Image' and inlines[1] or nil
end

-- A picture without a caption has no number.
local function centre(image)
  local raw = LATEX and { '\\begin{center}', '\\end{center}' } or TYPST and { '#align(center)[', ']' }
  if not raw then return pandoc.Para({ image }) end
  return pandoc.Para({ pandoc.RawInline(FORMAT, raw[1]), image, pandoc.RawInline(FORMAT, raw[2]) })
end

local function Figure(figure)
  local image = only_image(figure.content)
  if not image or stringify(image.caption) ~= stringify(figure.caption.long) then return nil end
  local caption = describe(image)
  if #caption == 0 then return centre(image) end
  figure.caption = { long = { pandoc.Plain(caption) } }
  return figure
end

-- Set the width in Obsidian's pixels, 96 to an inch. Only a wide picture can need to shrink to the column.
local function Image(image)
  if is_wikilink(image) then image.src = image.src:gsub('\\$', '') end -- The \| of a table.
  local file = is_wikilink(image) and image.src:match('^(.+%.pdf)#page=%d+$')
  if file then
    io.stderr:write('Only the first page of a PDF can be a picture: ' .. image.src .. '\n')
    image.src = file
  end
  local caption, width = describe(image)
  if #caption == 0 and #image.caption > 0 then caption = pandoc.Inlines({ pandoc.Str(next(written[image.src] or {}) or image.src) }) end
  image.caption = caption
  width = width or tonumber(image.attributes.width)
  if not width or width == 0 then return image end
  local inches = ('%.3fin'):format(width / 96)
  image.attributes.width, image.attributes.height = inches, nil
  if width <= 300 then return image end
  if LATEX then
    local open = '\\resizebox{\\ifdim\\width>\\linewidth\\linewidth\\else\\width\\fi}{!}{'
    return { pandoc.RawInline('latex', open), image, pandoc.RawInline('latex', '}') }
  elseif TYPST then
    image.attributes.width = '100%'
    local open = '#layout(size => box(width: calc.min(' .. inches .. ', size.width))['
    return { pandoc.RawInline('typst', open), image, pandoc.RawInline('typst', '])') }
  end
  return image
end

-- Put pictures that share a paragraph in the middle, as a picture alone is.
local function Para(para)
  local pictures = 0
  for _, el in ipairs(para.content) do
    if el.t == 'Image' then pictures = pictures + 1 elseif el.t ~= 'Space' and el.t ~= 'SoftBreak' then return nil end
  end
  if pictures < 2 or not (LATEX or TYPST) then return nil end
  local format = LATEX and 'latex' or 'typst'
  para.content:insert(1, pandoc.RawInline(format, LATEX and '\\begin{center}' or '#align(center)['))
  para.content:insert(pandoc.RawInline(format, LATEX and '\\end{center}' or ']'))
  return para
end

-- What a cross reference can point at: the kind and the identifier, by the name in the note.
local targets, wanted = {}, {}
local crossref = false

-- Such as 10 ^2, which is a block id only if a link names it.
local function is_short(name) return not name:match('%a') and #name < 6 end

local function block_id(content)
  local last, before = content[#content], content[#content - 1]
  local name = last and last.t == 'Str' and last.text:match('^%^([%w-]+)$')
  return (not before or before.t == 'Space' or before.t == 'SoftBreak') and name or nil
end

-- Take a block id such as ^abc off the end.
local function take_block_id(content)
  local name = block_id(content)
  if not name or not wanted[name] and is_short(name) then return nil end
  content:remove()
  if #content > 0 then content:remove() end
  return name
end

local environments = { align = true, equation = true, gather = true, multline = true, flalign = true, alignat = true, eqnarray = true }

-- Number an equation. Return nil for one that LaTeX does not number, such as align*.
local function equation(el, id)
  local text = (el.t == 'Math' or el.t == 'RawInline' and el.format == 'tex') and el.text
  if not text or el.t == 'Math' and el.mathtype ~= 'DisplayMath' then return nil end
  if TYPST then
    return { pandoc.RawInline('typst', '#[#set math.equation(numbering: "(1)");'), el, pandoc.RawInline('typst', '<' .. id .. '>]') }
  end
  local label = '\\label{' .. id .. '}'
  local environment = text:match('^%s*\\begin{(%a+%*?)}')
  if environments[environment] then
    text = text:gsub('\\end{%a+}%s*$', function(close) return label .. close end)
  elseif environment and environment:match('%*$') then
    return nil
  else
    text = '\\begin{equation}' .. label .. text:gsub('^%s+', ''):gsub('%s+$', '') .. '\\end{equation}'
  end
  return { pandoc.RawInline('latex', text) }
end

local taken = {} -- The labels of the equations, because Typst stops at the same one twice.

-- Number an equation with a \label. In LaTeX, each line of align can have its own label, so leave those.
local function labelled(el)
  if el.t ~= 'Math' or el.mathtype ~= 'DisplayMath' or LATEX and environments[el.text:match('^%s*\\begin{(%a+)}')] then return nil end
  local names = pandoc.List()
  local text = el.text:gsub('%s*\\label%s*{([^}]*)}', function(name) names:insert(name); return '' end)
  local id = names[1]
  if not id then return nil end
  if TYPST then id = id:gsub('[^%w_:.-]', '-') end
  if TYPST and not id:match('^eq:') then id = 'eq:' .. id end -- Headings have labels too, but without a colon.
  while taken[id] do id = id .. '-2' end
  local numbered = equation(pandoc.Math('DisplayMath', text), id)
  if not numbered then return nil end
  taken[id] = true
  for _, name in ipairs(names) do targets[name] = targets[name] or { id = id, kind = 'equation' } end
  return numbered
end

local function has_caption(el) return stringify(el.caption.long) ~= '' end

-- Return the label that labelled or the author gave to an equation.
local function label_of(content)
  local last = content[#content]
  if TYPST then return #content == 3 and last.t == 'RawInline' and last.text:match('^<(.+)>%]$') end
  return LATEX and #content == 1 and crossref and last.text and last.text:match('^%s*\\begin{.*\\label%s*{([^}]*)}')
end

-- Give a block the id that the links in the note use.
local function identify(block, name)
  if not wanted[name] then return block end
  if targets['^' .. name] then
    targets['^' .. name].twice = is_short(name) -- Another name that comes twice is in the same text.
    return block
  end
  local label = (block.t == 'Para' or block.t == 'Plain') and label_of(block.content)
  if label then
    targets['^' .. name] = { id = label, kind = 'equation' }
    return block
  end
  local id, kind = 'block-' .. name, nil
  local numbered = (block.t == 'Para' or block.t == 'Plain') and #block.content == 1 and (LATEX or TYPST) and equation(block.content[1], id)
  if numbered then
    block.content, kind = numbered, 'equation'
  elseif block.t == 'Para' or block.t == 'Plain' then
    local content = block.content
    local first = stringify(content[1])
    local box = (first == '☐' or first == '☒') and { table.unpack(content, 1, 2) } or {} -- pandoc looks for the box of a task here.
    block.content = pandoc.Inlines(box) .. { pandoc.Span({ table.unpack(content, #box + 1) }, { id = id }) }
  elseif block.identifier and not (block.t == 'Table' and not has_caption(block)) then -- LaTeX numbers a table with an id.
    if block.identifier == '' then block.identifier = id else id = block.identifier end
    kind = (block.t == 'Figure' or block.t == 'Table') and block.t:lower() or nil
  else
    block = pandoc.Div({ block }, { id = id })
  end
  targets['^' .. name] = { id = id, kind = kind }
  return block
end

local function read_block_ids(blocks)
  local out = pandoc.Blocks({})
  for _, block in ipairs(blocks) do
    local content = (block.t == 'Para' or block.t == 'Plain' or block.t == 'Header') and stringify(block):find('%^[%w-]+$') and block.content
    local alone = content and #content == 1 and block.t == 'Para'
    local name = content and not (alone and #out == 0) and take_block_id(content)
    if name and alone then
      out[#out] = identify(out[#out], name) -- The id of a table or a quote is on a line below it.
    else
      if name then
        block.content = content
        local image = block.t == 'Para' and only_image({ block })
        if image then
          local long = { pandoc.Plain(image.caption) }
          block = #describe(image) > 0 and pandoc.Figure({ pandoc.Plain({ image }) }, { long = long }) or centre(image)
        end
        block = identify(block, name)
      end
      out:insert(block)
    end
  end
  return out
end

-- Read a block id or a label such as {#tbl:one} at the end of a caption. pandoc leaves {#...} to pandoc-crossref.
local function read_caption(tbl)
  local caption = tbl.caption
  local long = caption.long
  local content = #long > 0 and long[#long].content
  if not content then return nil end
  local name = take_block_id(content)
  local label = crossref and #content > 0 and content[#content].t == 'Str' and content[#content].text:match('^{#(tbl:[^}]+)}$')
  if label then
    content:remove()
    if #content > 0 and content[#content].t == 'Space' then content:remove() end
    tbl.identifier = label
  end
  long[#long].content = content
  caption.long = long
  tbl.caption = caption
  return name and identify(tbl, name) or tbl
end

local function read_equation_labels(content)
  if not crossref then return nil end
  local out = pandoc.Inlines({})
  for _, el in ipairs(content) do
    local id = el.t == 'Str' and el.text:match('^{#(eq:[^}]+)}$')
    local at = id and (#out > 0 and out[#out].t == 'Space' and #out - 1 or #out) or 0
    local numbered = at > 0 and equation(out[at], id)
    if numbered then
      while #out >= at do out:remove() end
      out:extend(numbered)
      targets[id] = { id = id, kind = 'equation' }
    else
      out:extend(labelled(el) or { el })
    end
  end
  return out
end

-- Write "Figure 1" for a figure, a table or an equation, in the words of the template.
local function reference(target)
  local id, equations = target.id, target.kind == 'equation'
  if TYPST then
    local number = equations and '#link(<%s>)[Equation~#context numbering("(1)", ..counter(math.equation).at(<%s>))]' or '#ref(<%s>)'
    return pandoc.RawInline('typst', number:format(id, id))
  end
  local name = equations and 'Equation~(' or target.kind == 'table' and '\\tablename~' or '\\figurename~'
  return pandoc.RawInline('latex', name .. '\\ref{' .. id .. '}' .. (equations and ')' or ''))
end

-- Write the number for \eqref{eq:one} and \ref{eq:one} in Typst. LaTeX does it by itself.
local function tex_reference(el)
  local command, id = el.text:match('^%s*\\(%a+)%s*{([^}]*)}%s*$')
  local target = TYPST and (command == 'eqref' or command == 'ref') and targets[id]
  if not target or not target.kind then return nil end
  if target.kind ~= 'equation' then return pandoc.RawInline('typst', '#ref(<' .. target.id .. '>, supplement: none)') end
  local number = '#link(<%s>)[#context numbering("%s", ..counter(math.equation).at(<%s>))]'
  return pandoc.RawInline('typst', number:format(target.id, command == 'eqref' and '(1)' or '1', target.id))
end

-- The notes whose text is in the PDF, by path: the names in their embeds and the block ids in the text.
local embedded = {}
local function slashed(path) return (path:gsub('\\', '/')) end
local main_note = slashed(PANDOC_STATE.input_files[1] or '')
local owners = {} -- The note and the block id in it, by the id in the PDF.

-- Give each block id to one note. In another note, the same id gets a number. Fill ids with the new id for each old one.
local function own_block_ids(blocks, path, ids)
  local function own(block)
    local name = block_id(block.content)
    if not name then return nil end
    local unique, owner, n = name, path .. '^' .. name, 1
    while owners[unique] and owners[unique] ~= owner and not is_short(name) do
      n = n + 1
      unique = name .. '-' .. n
    end
    owners[unique] = owner
    ids['^' .. name] = '^' .. unique
    block.content[#block.content] = pandoc.Str('^' .. unique)
    return block
  end
  return blocks:walk({ Para = own, Plain = own, Header = own })
end

-- Return the part of a link after the #, and the embedded notes that it can mean. A link in the main note to itself has none.
local function local_target(link)
  local note, target = link.target:match('^([^#]*)#(.+)$')
  if target and is_wikilink(link) then target = target:gsub('\\$', '') end
  local source = embedded[link.attributes['obsidian-note']]
  if note == '' then return source and source.ids[target] or target, source and { [link.attributes['obsidian-note']] = source } end
  if not note or note:match('^%a[%w+.-]*:') then return nil end
  local name, notes = decode(note):gsub('%.md$', ''):gsub('^[./]*/', ''), {}
  for path, found in pairs(embedded) do
    if found.names[name] or ('/' .. slashed(path)):sub(-#name - 4) == '/' .. name .. '.md' then notes[path] = found end
  end
  for _, found in pairs(notes) do
    if found.ids[target] then return found.ids[target], notes end
  end
  if next(notes) then return target, notes end
end

local function Link(link)
  local target, notes = local_target(link)
  link.attributes['obsidian-note'] = nil
  if not target then
    local dead = link.target == '' or is_wikilink(link) and not link.target:match('^%a+://')
    return dead and link.content or nil -- A PDF cannot open another note.
  end
  local function in_notes(test)
    for path, found in pairs(notes) do if test(path, found) then return true end end
    return false
  end
  if stringify(link) == link.target then link.content = { pandoc.Str(target) } end
  local block = targets[target]
  local function has_block(_, found)
    for _, id in pairs(found.ids) do if id == target then return true end end
  end
  if notes and block and (block.twice or target:match('^%^') and not in_notes(has_block)) then block = nil end
  if block and block.kind and stringify(link) == target then return reference(block) end
  if ids[target] and ids[target] ~= 'Header' and not notes then return link end
  local name = decode(target)
  local function find_in(list) return find(list, name, function(s) return s end) or find(list, name, plain) end
  local own = headings:filter(function(h) return notes and in_notes(function(path) return h.note == path end) or not notes and not h.note end)
  local chosen = not is_wikilink(link) and own:find_if(function(h) return h.written == target end) -- A Markdown link names an id.
  local id = chosen and chosen.id or block and block.id or find_in(own) or not notes and find_in(headings)
  if not id and link.target:sub(1, 1) == '#' and (not notes or not is_wikilink(link)) and ids[target] then return link end
  if id then
    link.target = '#' .. id
    return link
  end
  if is_wikilink(link) then io.stderr:write('No target for the link #' .. target .. '\n') end
  return (TYPST or notes or target:sub(1, 1) == '^') and link.content or link -- Typst stops at a link without a target.
end

-- Point @fig:one at the figure. A citation of a source stays.
local function Cite(cite)
  if not crossref or not cite.citations:map(function(c) return targets[c.id] ~= nil end):includes(true) then return nil end
  local out = pandoc.Inlines({})
  for i, citation in ipairs(cite.citations) do
    local target = targets[citation.id]
    if not target then return nil end
    if i > 1 then out:extend({ pandoc.Str(','), pandoc.Space() }) end
    out:extend(citation.prefix)
    if #citation.prefix > 0 then out:insert(pandoc.Space()) end
    out:insert(target.kind and reference(target) or pandoc.Link(target.text, '#' .. target.id))
    out:extend(citation.suffix)
  end
  return out
end

-- LaTeX stops at a link or a citation in a highlight, so print such a text without it.
local function Span(span)
  if not LATEX or not span.classes:includes('mark') then return nil end
  local simple = { Str = true, Space = true, SoftBreak = true, Emph = true, Strong = true, Math = true }
  local safe = true
  span.content:walk({ Inline = function(el) safe = safe and simple[el.t] or false end })
  return not safe and span.content or nil
end

-- pdflatex stops at characters such as β, ≤ and ⁻, so write them as math. In a text in Greek the letters stay.
local greek, symbols = false, {}

local function symbol(c)
  if symbols[c] == nil then
    local ok, doc = pcall(pandoc.read, '<math><mi>' .. c .. '</mi></math>', 'html')
    local math = ok and doc.blocks[1] and doc.blocks[1].content[1]
    symbols[c] = math and math.t == 'Math' and not math.text:find(c, 1, true) and math.text or false
  end
  return symbols[c]
end

local function script(code)
  if code == 0xB2 or code == 0xB3 then return pandoc.Superscript, tostring(code - 0xB0) end
  if code == 0xB9 then return pandoc.Superscript, '1' end
  if code < 0x2070 or code > 0x208B or code == 0x2071 or code == 0x207F then return nil end
  local digit = code % 16
  local text = digit < 10 and tostring(digit) or digit == 10 and '+' or digit == 11 and '-'
  return text and (code < 0x2080 and pandoc.Superscript or pandoc.Subscript) or nil, text
end

local marks = { [0x2611] = '\\checkmark', [0x2705] = '\\checkmark', [0x2713] = '\\checkmark', [0x2714] = '\\checkmark', [0x274C] = '\\times', [0x2717] = '\\times', [0x2718] = '\\times' }

local function Str(str)
  if not LATEX or not str.text:find('[\xCD-\xCF\xE2\xF0]') then return nil end
  local out, kind, run = pandoc.Inlines({}), nil, ''
  local function flush()
    if run == '' then return end
    local math = pandoc.Math('InlineMath', run)
    out:insert(kind == 'text' and pandoc.Str(run) or kind == 'raw' and pandoc.RawInline('latex', run) or kind == 'math' and math or kind({ math }))
    run = ''
  end
  for _, code in utf8.codes(str.text) do
    local c = utf8.char(code)
    local make, text = script(code)
    local letter = code >= 0x370 and code <= 0x3FF and not greek
    local sign = code == 0x2032 or code == 0x2113 or code == 0x211D or code >= 0x2194 and code <= 0x22FF
    if marks[code] then make, text = 'math', marks[code] .. ' '
    elseif code == 0xFE0F or code == 0x200D or code == 0x20E3 then text = '' -- Parts of an emoji.
    elseif code >= 0x2600 and code <= 0x27BF and code ~= 0x2610 and code ~= 0x2612 -- pandoc prints the boxes of tasks.
      or code >= 0x231A and code <= 0x23FF or code >= 0x2B00 and code <= 0x2BFF or code >= 0x1F000 and code <= 0x1FAFF then
      io.stderr:write('LaTeX cannot print ' .. c .. '\n')
      text = ''
    elseif code == 0x3BC and not greek then make, text = 'raw', '\\textmu{}' -- Upright, as in μm.
    elseif not make and (letter or sign) and symbol(c) then make, text = 'math', symbol(c) .. ' ' end
    make, text = make or 'text', text or c
    if make ~= kind then flush() end
    kind, run = make, run .. text
  end
  flush()
  return out
end

-- The properties of the PDF also hold the keywords, and there math can make LaTeX run without end.
local function plain_keywords(meta)
  local function plain_math(math)
    return pandoc.RawInline('latex', '\\texorpdfstring{\\(' .. math.text .. '\\)}{' .. math.text:gsub('[^%w]', '') .. '}')
  end
  local keywords = LATEX and meta.keywords
  if not keywords then return nil end
  local list = pandoc.utils.type(keywords) == 'List' and keywords or pandoc.List({ keywords })
  meta.keywords = list:map(function(item) return pandoc.utils.type(item) == 'Inlines' and item:walk({ Math = plain_math }) or item end)
  return meta
end

-- Put the text of another note where ![[Note]], ![[Note#Heading]] or ![[Note#^id]] shows it.
local function find_note(name, source)
  if embeds then
    local path = (embeds[source] or {})[name]
    if not path or not path:match('%.md$') then return nil end
    local text = read_file(path)
    return text and path, text
  end
  name = name:gsub('%.md$', '')
  for _, file in ipairs({ name, name:match('[^/]+$') }) do
    for _, dir in ipairs(PANDOC_STATE.resource_path) do
      local path = pandoc.path.join({ dir, file .. '.md' })
      local handle = io.open(path, 'rb')
      if handle then
        local text = handle:read('a')
        handle:close()
        return path, text
      end
    end
  end
end

-- Return the blocks of a section, or the block with an id such as ^abc, which can also be on a line below it.
local function section(blocks, target)
  if target:sub(1, 1) == '^' then
    for i, block in ipairs(blocks) do
      local long = block.t == 'Table' and block.caption.long
      local content = long and #long > 0 and long[#long].content or block.content
      local last = content and content[#content]
      if last and last.t == 'Str' and last.text == target then
        return pandoc.Blocks({ table.unpack(blocks, #content == 1 and i > 1 and i - 1 or i, i) })
      end
    end
    return nil
  end
  local list = pandoc.List()
  for i, block in ipairs(blocks) do
    if block.t == 'Header' then list:insert({ text = stringify(block), level = block.level, id = i }) end
  end
  local first = find(list, target, plain)
  if not first then return nil end
  local out = pandoc.Blocks({ blocks[first] })
  for i = first + 1, #blocks do
    if blocks[i].t == 'Header' and blocks[i].level <= blocks[first].level then break end
    out:insert(blocks[i])
  end
  return out
end

local clean

-- Return the id that pandoc gives to a heading with this text.
local function heading_id(text)
  local html = pandoc.write(pandoc.Pandoc({ pandoc.Header(1, pandoc.Inlines(text)) }), 'html')
  return pandoc.read(html, 'html').blocks[1].identifier
end

-- Strip all blocks. The automatic id of a heading also holds the text of its comment, so make a new one.
local function strip_blocks(blocks, source)
  local found = false
  blocks = blocks:walk({ Header = function(h)
    if not stringify(h):find('%%', 1, true) then return nil end
    found, h.attributes['obsidian-comment'] = true, 'true'
    return h
  end })
  if not found then return strip(blocks) end
  local chosen = {} -- Without automatic ids, pandoc gives only those that the author wrote.
  local ok, doc = read(source or '', 'auto_identifiers')
  if ok then doc:walk({ Header = function(h) chosen[h.identifier] = true end }) end
  return strip(blocks):walk({ Header = function(h)
    if not h.attributes['obsidian-comment'] then return nil end
    h.attributes['obsidian-comment'] = nil
    if not chosen[h.identifier] then h.identifier = heading_id(stringify(h)) end
    return h
  end })
end

local function embed_notes(blocks, open, source)
  return blocks:walk({
    Image = function(image) return locate(image, source) end,
    Figure = function(figure)
      local image = only_image(figure.content)
      if not image or not is_wikilink(image) then return nil end
      local name, heading = image.src:match('^([^#]*)#?(.*)$')
      local path, text = find_note(name, source)
      if not path or open[path] then return nil end
      local ok, doc = read(text)
      if not ok then error('Could not read ' .. path .. ': ' .. tostring(doc)) end
      local part = clean(doc.blocks, text)
      if heading ~= '' then part = section(part, heading) end
      if not part then return nil end
      local found = embedded[path] or { names = {}, ids = {} }
      embedded[path] = found
      found.names[name:gsub('%.md$', '') .. ''] = true
      part = own_block_ids(part, slashed(path), found.ids):walk({
        Header = function(h) h.attributes['obsidian-note'] = path; return h end,
        -- A note that shows a part of itself also has the targets of the links in that part.
        Link = slashed(path) ~= main_note and function(link) if link.target:sub(1, 1) == '#' then link.attributes['obsidian-note'] = path; return link end end or nil,
      })
      return embed_notes(part, setmetatable({ [path] = true }, { __index = open }), path), false
    end,
  })
end

-- Download a logo with a web address, or copy one from another Windows drive. Without a picture there, go on without a logo.
-- Only the plugin gives the logo as a string, and only for a template that shows one.
local function Meta(meta)
  local url = meta['titlepage-logo']
  if type(url) ~= 'string' or not (url:match('^https?://') or url:match('^%a:/')) then return nil end
  if url:match('^%a:/') then url = encode(url) end
  local ok, mime, contents = pcall(pandoc.mediabag.fetch, url)
  if ok and mime and (mime:match('^image/') or mime:match('^application/pdf')) then
    pandoc.mediabag.insert(url, mime, contents)
    meta['titlepage-logo'] = pandoc.Inlines({ pandoc.Image({}, url) })
  else
    io.stderr:write('No picture at ' .. url .. '\n')
    meta['titlepage-logo'] = nil
  end
  return meta
end

clean = function(blocks, source)
  blocks = strip_blocks(blocks:walk({ BulletList = keep_empty_items, OrderedList = keep_empty_items }):walk({ Blocks = end_lists }), source)
  return blocks:walk({ Para = drop_empty, Plain = drop_empty }):walk({
    BulletList = drop_empty_items,
    OrderedList = drop_empty_items,
    BlockQuote = function(quote) if #quote.content == 0 then return {} end end,
  })
end

-- Start the sections at level 1, because Obsidian shows the file name as the title. Name the sources.
local function complete_paper(doc)
  local top = 9
  doc:walk({ Header = function(h) top = math.min(top, h.level) end })
  doc = doc:walk({ Header = function(h) h.level = h.level - top + 1; return h end })
  local last = doc.blocks[#doc.blocks]
  local english = stringify(doc.meta.lang or 'en'):match('^en')
  if not doc.meta['reference-section-title'] and english and not (last and last.t == 'Header') then
    doc.meta['reference-section-title'] = pandoc.Inlines('References')
  end
  return doc
end

local function remember_figure(el)
  remember(el)
  if el.identifier ~= '' and has_caption(el) then targets[el.identifier] = { id = el.identifier, kind = el.t:lower() } end
end

return {
  {
    Pandoc = function(doc)
      crossref = doc.meta['resolve-references'] and (LATEX or TYPST) or false
      for key, value in pairs(doc.meta) do doc.meta[key] = strip_property(value) end
      doc.blocks = embed_notes(own_block_ids(clean(doc.blocks, main_note ~= '' and read_file(main_note)), main_note, {}), {}, '')
      if pandoc.system.environment().OBSIDIAN_PAPER == 'true' then doc = complete_paper(doc) end
      doc:walk({
        Link = function(link) wanted[decode(local_target(link) or ''):match('^%^([%w-]+)') or ''] = true end,
        RawInline = function() has_html = true end,
        Str = LATEX and function(str) greek = greek or str.text:find(('[\xCD-\xCF][\x80-\xBF]'):rep(4)) ~= nil end or nil,
      })
      return doc
    end,
  },
  { Inlines = read_html, Table = read_caption },
  { Blocks = read_block_ids, BlockQuote = callout, Inlines = read_equation_labels },
  { Figure = Figure, Para = Para },
  { Image = Image },
  {
    Header = function(h)
      local id, n = h.identifier, 0
      while id ~= '' and ids[h.identifier] do -- Another note can have the same heading.
        n = n + 1
        h.identifier = id .. '-' .. n
      end
      remember(h)
      headings:insert({ text = stringify(h), level = h.level, id = h.identifier, written = id, note = h.attributes['obsidian-note'] })
      h.attributes['obsidian-note'] = nil
      if id:match('^sec:') then targets[id] = { id = h.identifier, text = h.content } end
      return h
    end,
    Figure = remember_figure, Table = remember_figure,
    Div = remember, Span = remember, Image = remember, CodeBlock = remember, Code = remember,
  },
  { Link = Link, Cite = Cite, Meta = Meta, RawInline = tex_reference, Math = tex_reference },
  LATEX and { Span = Span, Str = Str } or {},
  { Meta = plain_keywords },
}

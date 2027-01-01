-- Leave out %%comments%% and point links such as [[#Heading]] at the heading, as Obsidian does.
local stringify = pandoc.utils.stringify

-- Count the %% in the text. Code and math are not text.
local function count(el)
  local n = 0
  el:walk({ Str = function(s) n = n + select(2, s.text:gsub('%%%%', '')) end })
  return n
end

-- Remove everything from one %% to the next one. Without a next one, the %% stays.
local function strip(content)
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
  if el.identifier ~= '' then ids[el.identifier] = true end
end

-- Obsidian leaves marks out of its links to headings, and pandoc makes quotes and dashes typographic.
local function plain(text)
  for _, mark in ipairs({ '‘', '’', '“', '”', '–', '—', '…' }) do text = text:gsub(mark, ' ') end
  return (pandoc.text.lower(text):gsub('[%p%s]+', ' '):gsub('^ ', ''):gsub(' $', ''))
end

-- Find the first heading for a link such as #Heading or #Heading#Heading below it.
local function find(target, form)
  local at, level = 0, 0
  for name in target:gmatch('[^#]+') do
    if name:sub(1, 1) == '^' then return nil end -- The id of a block.
    local found
    for i = at + 1, #headings do
      if headings[i].level <= level then break end
      if form(headings[i].text) == form(name) then found = i break end
    end
    if not found then return nil end
    at, level = found, headings[found].level
  end
  return at > 0 and headings[at].id or nil
end

local function decode(s)
  return (s:gsub('%%(%x%x)', function(h) return string.char(tonumber(h, 16)) end))
end

local function Link(link)
  local target = link.target:match('^#(.+)')
  if not target then return nil end
  if stringify(link) == link.target then link.content = { pandoc.Str(target) } end
  if ids[target] then return link end
  local name = decode(target)
  local id = find(name, function(s) return s end) or find(name, plain)
  if id then
    link.target = '#' .. id
    return link
  end
  return FORMAT == 'typst' and link.content or link -- Typst stops at a link without a target.
end

-- Download a logo with a web address. Without a picture there, go on without a logo.
local function Meta(meta)
  local url = meta['titlepage-logo'] and stringify(meta['titlepage-logo'])
  if not url or not url:match('^https?://') then return nil end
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

return {
  { BulletList = keep_empty_items, OrderedList = keep_empty_items },
  {
    Pandoc = function(doc)
      for key, value in pairs(doc.meta) do doc.meta[key] = strip_property(value) end
      doc.blocks = strip(doc.blocks)
      return doc
    end,
  },
  { Para = drop_empty, Plain = drop_empty },
  {
    BulletList = drop_empty_items,
    OrderedList = drop_empty_items,
    BlockQuote = function(quote) if #quote.content == 0 then return {} end end,
  },
  {
    Header = function(h)
      remember(h)
      headings:insert({ text = stringify(h), level = h.level, id = h.identifier })
    end,
    Div = remember, Span = remember, Figure = remember, Image = remember, Table = remember, CodeBlock = remember, Code = remember,
  },
  { Link = Link, Meta = Meta },
}

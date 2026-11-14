import fs from 'node:fs';
import path from 'node:path';
import { parseEntryContent } from '../app/classes/[name]/entry-list';

const CLASSES_FILE = path.join(process.cwd(), 'data', 'classes.json');
const CACHE_FILE = path.join(process.cwd(), 'data', 'translations_cache.json');
const RAW_DIR = path.join(process.cwd(), 'data', 'raw');

const cache: Record<string, string> = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
const data = JSON.parse(fs.readFileSync(CLASSES_FILE, 'utf8'));

function cleanMarkdown(text: string) {
  // Preserve < and >, strip only markdown link wrappers, bold, italic, headings
  return text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_#]/g, '').replace(/\s+/g, ' ').trim();
}

function sectionEntries(markdown: string, heading: string): { name: string; rawDescription: string }[] {
  const start = markdown.indexOf('## ' + heading);
  if (start < 0) return [];
  const end = markdown.indexOf('\n## ', start + 5);
  const section = markdown.slice(start, end < 0 ? markdown.length : end);
  return section.split(/\n### (?:Property|Method|Event): /).slice(1).map((chunk) => {
    const first = chunk.split('\n')[0].trim();
    const name = first.includes('.') ? first.split('.').pop()! : first;
    const body = chunk.replace(/```[\s\S]*?```/g, '');
    return { name, rawDescription: cleanMarkdown(body.slice(body.indexOf('\n\n') + 2)) };
  }).filter((entry) => entry.name);
}

function loadRawClass(name: string) {
  const p = path.join(RAW_DIR, `${name}.md`);
  if (!fs.existsSync(p)) return null;
  const md = fs.readFileSync(p, 'utf8');
  const summaryMatch = md.match(/^summary:\s*(.*)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g, '');
  const descMatch = md.match(/## Description\n\n([\s\S]*?)(?:\n\n##|$)/)?.[1] ?? '';
  const summary = cleanMarkdown(summaryMatch || descMatch);
  return {
    summary,
    properties: sectionEntries(md, 'Properties'),
    methods: sectionEntries(md, 'Methods'),
    events: sectionEntries(md, 'Events'),
  };
}

for (const cls of data.classes) {
  const rawCls = loadRawClass(cls.name);

  // Summary
  const cleanSum = rawCls?.summary || cls.summary;
  if (cleanSum && cache[cleanSum]) {
    cls.summary = cache[cleanSum];
  }

  // Properties
  for (const prop of cls.properties || []) {
    const rawProp = rawCls?.properties.find((rp) => rp.name === prop.name);
    const cleanDesc = rawProp?.rawDescription || prop.description;
    if (cleanDesc && cache[cleanDesc]) {
      prop.description = cache[cleanDesc];
    }
  }

  // Methods
  for (const method of cls.methods || []) {
    const baseName = method.name.includes(':') ? method.name.split(':').pop()! : method.name;
    const rawMethod = rawCls?.methods.find((rm) => rm.name === baseName || rm.name === method.name);
    const sourceDesc = rawMethod?.rawDescription || method.description || '';
    const parsed = parseEntryContent(sourceDesc);

    const bodyRu = (parsed.body && cache[parsed.body]) ? cache[parsed.body] : parsed.body;

    let returnsRu = parsed.returns ? parsed.returns.replace(/^(?:Returns|Возвращает):\s*/i, '').trim() : undefined;
    if (returnsRu && returnsRu.includes('—')) {
      const parts = returnsRu.split('—');
      const retType = parts[0].trim();
      const retExpl = parts.slice(1).join('—').trim();
      const explRu = cache[retExpl] || retExpl;
      returnsRu = `${retType} — ${explRu}`;
    }

    let paramTableStr = '';
    if (parsed.paramTable) {
      const descColIdx = parsed.paramTable.headers.findIndex((h) => /desc|описан/i.test(h));
      const translatedRows = parsed.paramTable.rows.map((row) => {
        if (descColIdx !== -1 && row[descColIdx]) {
          const cell = row[descColIdx];
          const cellRu = cache[cell] || cell;
          const newRow = [...row];
          newRow[descColIdx] = cellRu;
          return newRow;
        }
        return row;
      });

      paramTableStr = `Parameters: | ${parsed.paramTable.headers.join(' | ')} | |${parsed.paramTable.headers.map(() => '------').join('|')}| | ${translatedRows.map((r) => r.join(' | ')).join(' | | ')} |`;
    }

    let fullDesc = '';
    if (parsed.signature) fullDesc += `Signature: \`${parsed.signature}\` `;
    if (bodyRu) fullDesc += `${bodyRu} `;
    if (parsed.metadata && parsed.metadata.length > 0) fullDesc += `${parsed.metadata.join(' · ')} `;
    if (paramTableStr) fullDesc += `${paramTableStr} `;
    if (returnsRu) fullDesc += `Returns: ${returnsRu} `;

    method.description = fullDesc.trim();
  }

  // Events
  for (const event of cls.events || []) {
    const baseName = event.name.includes('.') ? event.name.split('.').pop()! : event.name;
    const rawEvent = rawCls?.events.find((re) => re.name === baseName || re.name === event.name);
    const sourceDesc = rawEvent?.rawDescription || event.description || '';
    const parsed = parseEntryContent(sourceDesc);

    const bodyRu = (parsed.body && cache[parsed.body]) ? cache[parsed.body] : parsed.body;

    let returnsRu = parsed.returns ? parsed.returns.replace(/^(?:Returns|Возвращает):\s*/i, '').trim() : undefined;
    if (returnsRu && returnsRu.includes('—')) {
      const parts = returnsRu.split('—');
      const retType = parts[0].trim();
      const retExpl = parts.slice(1).join('—').trim();
      const explRu = cache[retExpl] || retExpl;
      returnsRu = `${retType} — ${explRu}`;
    }

    let paramTableStr = '';
    if (parsed.paramTable) {
      const descColIdx = parsed.paramTable.headers.findIndex((h) => /desc|описан/i.test(h));
      const translatedRows = parsed.paramTable.rows.map((row) => {
        if (descColIdx !== -1 && row[descColIdx]) {
          const cell = row[descColIdx];
          const cellRu = cache[cell] || cell;
          const newRow = [...row];
          newRow[descColIdx] = cellRu;
          return newRow;
        }
        return row;
      });

      paramTableStr = `Parameters: | ${parsed.paramTable.headers.join(' | ')} | |${parsed.paramTable.headers.map(() => '------').join('|')}| | ${translatedRows.map((r) => r.join(' | ')).join(' | | ')} |`;
    }

    let fullDesc = '';
    if (parsed.signature) fullDesc += `Signature: \`${parsed.signature}\` `;
    if (bodyRu) fullDesc += `${bodyRu} `;
    if (parsed.metadata && parsed.metadata.length > 0) fullDesc += `${parsed.metadata.join(' · ')} `;
    if (paramTableStr) fullDesc += `${paramTableStr} `;
    if (returnsRu) fullDesc += `Returns: ${returnsRu} `;

    event.description = fullDesc.trim();
  }
}

fs.writeFileSync(CLASSES_FILE, JSON.stringify(data, null, 2), 'utf8');
console.log('Successfully reapplied clean translations to classes.json!');

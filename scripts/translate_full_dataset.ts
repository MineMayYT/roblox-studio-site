import fs from 'node:fs';
import path from 'node:path';
import { translate } from 'google-translate-api-x';
import { parseEntryContent, ParsedEntry } from '../app/classes/[name]/entry-list';

const CLASSES_FILE = path.join(process.cwd(), 'data', 'classes.json');
const CACHE_FILE = path.join(process.cwd(), 'data', 'translations_cache.json');
const RAW_DIR = path.join(process.cwd(), 'data', 'raw');

let cache: Record<string, string> = {};
if (fs.existsSync(CACHE_FILE)) {
  try {
    cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
    console.log(`Loaded cache with ${Object.keys(cache).length} entries.`);
  } catch (e) {
    cache = {};
  }
}

function saveCache() {
  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2), 'utf8');
}

// Mask backtick code spans and literal types/values
function mask(text: string) {
  const tokens: string[] = [];
  const masked = text.replace(/(`[^`]+`|\b(?:true|false|boolean|string|nil)\b)/g, (m) => {
    const id = tokens.length;
    tokens.push(m);
    return `___VAR_${id}___`;
  });
  return { masked, tokens };
}

function unmask(text: string, tokens: string[]) {
  let res = text;
  tokens.forEach((tok, id) => {
    res = res.replace(new RegExp(`___\\s*VAR_${id}\\s*___`, 'gi'), tok);
  });
  return res;
}

async function translateBatch(texts: string[]): Promise<string[]> {
  if (!texts.length) return [];
  const results: string[] = new Array(texts.length).fill('');
  const toTranslateIndices: number[] = [];
  const toTranslateTexts: string[] = [];

  for (let i = 0; i < texts.length; i++) {
    const raw = texts[i].trim();
    if (!raw) {
      results[i] = texts[i];
    } else if (cache[raw]) {
      results[i] = cache[raw];
    } else if (!/[a-zA-Z]{3,}/.test(raw)) {
      results[i] = texts[i];
      cache[raw] = texts[i];
    } else {
      toTranslateIndices.push(i);
      toTranslateTexts.push(raw);
    }
  }

  if (toTranslateTexts.length > 0) {
    const tokenMaps: string[][] = [];
    const maskedList = toTranslateTexts.map((t) => {
      const { masked, tokens } = mask(t);
      tokenMaps.push(tokens);
      return masked;
    });

    try {
      const apiRes = await translate(maskedList, { to: 'ru' });
      const apiArray = Array.isArray(apiRes) ? apiRes : [apiRes];

      for (let j = 0; j < toTranslateTexts.length; j++) {
        const original = toTranslateTexts[j];
        const unmasked = unmask(apiArray[j]?.text || original, tokenMaps[j]);
        cache[original] = unmasked;
        results[toTranslateIndices[j]] = unmasked;
      }
    } catch (err: any) {
      console.error(`Batch translation error: ${err.message}. Retrying one by one...`);
      for (let j = 0; j < toTranslateTexts.length; j++) {
        const original = toTranslateTexts[j];
        try {
          const { masked, tokens } = mask(original);
          const singleRes = await translate(masked, { to: 'ru' });
          const unmasked = unmask(singleRes.text, tokens);
          cache[original] = unmasked;
          results[toTranslateIndices[j]] = unmasked;
          await new Promise((r) => setTimeout(r, 100));
        } catch (e: any) {
          console.error(`Single translation error for "${original.slice(0, 30)}...": ${e.message}`);
          results[toTranslateIndices[j]] = original;
        }
      }
    }
  }

  return results;
}

function cleanMarkdown(text: string) {
  return text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_>#]/g, '').replace(/\s+/g, ' ').trim();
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
  const frontmatter = md.match(/^---\n([\s\S]*?)\n---/m)?.[1] ?? '';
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

async function main() {
  console.log('Starting full dataset translation...');
  const data = JSON.parse(fs.readFileSync(CLASSES_FILE, 'utf8'));

  // Collect all text units to translate
  interface TranslationJob {
    type: 'summary' | 'property' | 'method_body' | 'method_returns' | 'method_table' | 'event_body' | 'event_returns' | 'event_table';
    classIdx: number;
    memberIdx?: number;
    tableIdx?: number;
    rowIdx?: number;
    colIdx?: number;
    originalText: string;
  }

  const jobs: TranslationJob[] = [];

  for (let cIdx = 0; cIdx < data.classes.length; cIdx++) {
    const cls = data.classes[cIdx];
    const rawCls = loadRawClass(cls.name);

    // 1. Class summary
    const cleanSummary = rawCls?.summary || cls.summary || '';
    if (cleanSummary && /[a-zA-Z]{3,}/.test(cleanSummary)) {
      jobs.push({ type: 'summary', classIdx: cIdx, originalText: cleanSummary });
    }

    // 2. Properties
    for (let pIdx = 0; pIdx < (cls.properties || []).length; pIdx++) {
      const prop = cls.properties[pIdx];
      const rawProp = rawCls?.properties.find((rp) => rp.name === prop.name);
      const cleanDesc = rawProp?.rawDescription || prop.description || '';
      if (cleanDesc && /[a-zA-Z]{3,}/.test(cleanDesc)) {
        jobs.push({ type: 'property', classIdx: cIdx, memberIdx: pIdx, originalText: cleanDesc });
      }
    }

    // 3. Methods
    for (let mIdx = 0; mIdx < (cls.methods || []).length; mIdx++) {
      const method = cls.methods[mIdx];
      const baseName = method.name.includes(':') ? method.name.split(':').pop()! : method.name;
      const rawMethod = rawCls?.methods.find((rm) => rm.name === baseName || rm.name === method.name);
      const sourceDesc = rawMethod?.rawDescription || method.description || '';
      const parsed = parseEntryContent(sourceDesc);

      if (parsed.body && /[a-zA-Z]{3,}/.test(parsed.body)) {
        jobs.push({ type: 'method_body', classIdx: cIdx, memberIdx: mIdx, originalText: parsed.body });
      }

      if (parsed.returns && /[a-zA-Z]{3,}/.test(parsed.returns)) {
        // e.g. "boolean — true if recording is possible, false otherwise."
        const dashIdx = parsed.returns.indexOf('—');
        if (dashIdx !== -1) {
          const retExpl = parsed.returns.slice(dashIdx + 1).trim();
          if (/[a-zA-Z]{3,}/.test(retExpl)) {
            jobs.push({ type: 'method_returns', classIdx: cIdx, memberIdx: mIdx, originalText: retExpl });
          }
        }
      }

      // Parameters table descriptions
      if (parsed.paramTable) {
        const descColIdx = parsed.paramTable.headers.findIndex((h) => /desc|описан/i.test(h));
        if (descColIdx !== -1) {
          for (let rIdx = 0; rIdx < parsed.paramTable.rows.length; rIdx++) {
            const cell = parsed.paramTable.rows[rIdx][descColIdx];
            if (cell && /[a-zA-Z]{3,}/.test(cell)) {
              jobs.push({
                type: 'method_table',
                classIdx: cIdx,
                memberIdx: mIdx,
                rowIdx: rIdx,
                colIdx: descColIdx,
                originalText: cell,
              });
            }
          }
        }
      }
    }

    // 4. Events
    for (let eIdx = 0; eIdx < (cls.events || []).length; eIdx++) {
      const event = cls.events[eIdx];
      const baseName = event.name.includes('.') ? event.name.split('.').pop()! : event.name;
      const rawEvent = rawCls?.events.find((re) => re.name === baseName || re.name === event.name);
      const sourceDesc = rawEvent?.rawDescription || event.description || '';
      const parsed = parseEntryContent(sourceDesc);

      if (parsed.body && /[a-zA-Z]{3,}/.test(parsed.body)) {
        jobs.push({ type: 'event_body', classIdx: cIdx, memberIdx: eIdx, originalText: parsed.body });
      }

      if (parsed.returns && /[a-zA-Z]{3,}/.test(parsed.returns)) {
        const dashIdx = parsed.returns.indexOf('—');
        if (dashIdx !== -1) {
          const retExpl = parsed.returns.slice(dashIdx + 1).trim();
          if (/[a-zA-Z]{3,}/.test(retExpl)) {
            jobs.push({ type: 'event_returns', classIdx: cIdx, memberIdx: eIdx, originalText: retExpl });
          }
        }
      }

      if (parsed.paramTable) {
        const descColIdx = parsed.paramTable.headers.findIndex((h) => /desc|описан/i.test(h));
        if (descColIdx !== -1) {
          for (let rIdx = 0; rIdx < parsed.paramTable.rows.length; rIdx++) {
            const cell = parsed.paramTable.rows[rIdx][descColIdx];
            if (cell && /[a-zA-Z]{3,}/.test(cell)) {
              jobs.push({
                type: 'event_table',
                classIdx: cIdx,
                memberIdx: eIdx,
                rowIdx: rIdx,
                colIdx: descColIdx,
                originalText: cell,
              });
            }
          }
        }
      }
    }
  }

  console.log(`Total translation jobs queued: ${jobs.length}`);

  // Process in batches
  const BATCH_SIZE = 25;
  for (let i = 0; i < jobs.length; i += BATCH_SIZE) {
    const batchJobs = jobs.slice(i, i + BATCH_SIZE);
    const batchTexts = batchJobs.map((j) => j.originalText);
    const translated = await translateBatch(batchTexts);

    for (let j = 0; j < batchJobs.length; j++) {
      const job = batchJobs[j];
      const transText = translated[j];
      const cls = data.classes[job.classIdx];

      if (job.type === 'summary') {
        cls.summary = transText;
      } else if (job.type === 'property') {
        cls.properties[job.memberIdx!].description = transText;
      } else if (job.type === 'method_body' || job.type === 'method_returns' || job.type === 'method_table') {
        // Will be reassembled after all jobs for this method finish
      } else if (job.type === 'event_body' || job.type === 'event_returns' || job.type === 'event_table') {
        // Will be reassembled after all jobs for this event finish
      }
    }

    if ((i / BATCH_SIZE) % 5 === 0 || i + BATCH_SIZE >= jobs.length) {
      saveCache();
      const pct = Math.min(100, Math.round(((i + BATCH_SIZE) / jobs.length) * 100));
      console.log(`Progress: ${pct}% (${Math.min(i + BATCH_SIZE, jobs.length)}/${jobs.length})`);
    }

    await new Promise((r) => setTimeout(r, 150));
  }

  console.log('Reassembling all methods and events with translated components...');

  // Reassemble methods and events using translations from cache
  for (let cIdx = 0; cIdx < data.classes.length; cIdx++) {
    const cls = data.classes[cIdx];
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

      let returnsRu = parsed.returns;
      if (parsed.returns && parsed.returns.includes('—')) {
        const parts = parsed.returns.split('—');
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

      let returnsRu = parsed.returns;
      if (parsed.returns && parsed.returns.includes('—')) {
        const parts = parsed.returns.split('—');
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

  // Backup original classes.json if not already backed up
  const backupFile = path.join(process.cwd(), 'data', 'classes.json.original.bak');
  if (!fs.existsSync(backupFile)) {
    fs.copyFileSync(CLASSES_FILE, backupFile);
    console.log(`Created backup at ${backupFile}`);
  }

  fs.writeFileSync(CLASSES_FILE, JSON.stringify(data, null, 2), 'utf8');
  saveCache();
  console.log(`Successfully updated ${CLASSES_FILE}! Full translation completed.`);
}

main().catch((err) => {
  console.error('Fatal error during translation:', err);
  process.exit(1);
});

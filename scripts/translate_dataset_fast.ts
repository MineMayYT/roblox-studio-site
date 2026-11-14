import fs from 'node:fs';
import path from 'node:path';
import { translate } from 'google-translate-api-x';
import { parseEntryContent } from '../app/classes/[name]/entry-list';

const CLASSES_FILE = path.join(process.cwd(), 'data', 'classes.json');
const CACHE_FILE = path.join(process.cwd(), 'data', 'translations_cache.json');
const RAW_DIR = path.join(process.cwd(), 'data', 'raw');

let cache: Record<string, string> = {};
if (fs.existsSync(CACHE_FILE)) {
  try {
    cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
    console.log(`Loaded cache with ${Object.keys(cache).length} entries.`);
  } catch {
    cache = {};
  }
}

function saveCache() {
  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2), 'utf8');
}

// Token masking: backticks and literal types/values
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

async function translateBatchSafe(texts: string[]): Promise<string[]> {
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

  if (toTranslateTexts.length === 0) return results;

  const tokenMaps: string[][] = [];
  const maskedList = toTranslateTexts.map((t) => {
    const { masked, tokens } = mask(t);
    tokenMaps.push(tokens);
    return masked;
  });

  try {
    const apiRes = await translate(maskedList, { to: 'ru', rejectOnPartialFail: false });
    const apiArray = Array.isArray(apiRes) ? apiRes : [apiRes];

    for (let j = 0; j < toTranslateTexts.length; j++) {
      const original = toTranslateTexts[j];
      const translated = apiArray[j]?.text;
      if (translated) {
        const unmasked = unmask(translated, tokenMaps[j]);
        cache[original] = unmasked;
        results[toTranslateIndices[j]] = unmasked;
      } else {
        // Fallback for this single item
        try {
          const single = await translate(maskedList[j], { to: 'ru', forceBatch: false });
          const unmasked = unmask(single.text, tokenMaps[j]);
          cache[original] = unmasked;
          results[toTranslateIndices[j]] = unmasked;
        } catch {
          results[toTranslateIndices[j]] = original;
        }
      }
    }
  } catch (err: any) {
    // If native batch fails, do individual translation
    for (let j = 0; j < toTranslateTexts.length; j++) {
      const original = toTranslateTexts[j];
      try {
        const single = await translate(maskedList[j], { to: 'ru', forceBatch: false });
        const unmasked = unmask(single.text, tokenMaps[j]);
        cache[original] = unmasked;
        results[toTranslateIndices[j]] = unmasked;
      } catch {
        results[toTranslateIndices[j]] = original;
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

function applyTranslationsToData(data: any) {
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
}

async function main() {
  console.log('Loading dataset...');
  const data = JSON.parse(fs.readFileSync(CLASSES_FILE, 'utf8'));

  // Priority queues
  const priorityStrings = new Set<string>();
  const normalStrings = new Set<string>();

  const priorityClasses = new Set([
    'Sound', 'AudioRecorder', 'Part', 'Workspace', 'Players', 'Instance',
    'Camera', 'Humanoid', 'BasePart', 'UserInputService', 'TweenService',
    'Lighting', 'ReplicatedStorage', 'GuiObject', 'Frame', 'TextLabel',
    'TextButton', 'ImageLabel', 'Animation', 'Model'
  ]);

  for (const cls of data.classes) {
    const isPriority = priorityClasses.has(cls.name);
    const targetSet = isPriority ? priorityStrings : normalStrings;
    const rawCls = loadRawClass(cls.name);

    // Summary
    const cleanSum = rawCls?.summary || cls.summary;
    if (cleanSum && /[a-zA-Z]{3,}/.test(cleanSum) && !cache[cleanSum]) {
      targetSet.add(cleanSum);
    }

    // Properties
    for (const prop of cls.properties || []) {
      const rawProp = rawCls?.properties.find((rp) => rp.name === prop.name);
      const cleanDesc = rawProp?.rawDescription || prop.description;
      if (cleanDesc && /[a-zA-Z]{3,}/.test(cleanDesc) && !cache[cleanDesc]) {
        targetSet.add(cleanDesc);
      }
    }

    // Methods
    for (const method of cls.methods || []) {
      const baseName = method.name.includes(':') ? method.name.split(':').pop()! : method.name;
      const rawMethod = rawCls?.methods.find((rm) => rm.name === baseName || rm.name === method.name);
      const sourceDesc = rawMethod?.rawDescription || method.description || '';
      const parsed = parseEntryContent(sourceDesc);

      if (parsed.body && /[a-zA-Z]{3,}/.test(parsed.body) && !cache[parsed.body]) {
        targetSet.add(parsed.body);
      }
      if (parsed.returns && parsed.returns.includes('—')) {
        const retExpl = parsed.returns.split('—').slice(1).join('—').trim();
        if (/[a-zA-Z]{3,}/.test(retExpl) && !cache[retExpl]) {
          targetSet.add(retExpl);
        }
      }
      if (parsed.paramTable) {
        const descColIdx = parsed.paramTable.headers.findIndex((h) => /desc|описан/i.test(h));
        if (descColIdx !== -1) {
          for (const row of parsed.paramTable.rows) {
            const cell = row[descColIdx];
            if (cell && /[a-zA-Z]{3,}/.test(cell) && !cache[cell]) {
              targetSet.add(cell);
            }
          }
        }
      }
    }

    // Events
    for (const event of cls.events || []) {
      const baseName = event.name.includes('.') ? event.name.split('.').pop()! : event.name;
      const rawEvent = rawCls?.events.find((re) => re.name === baseName || re.name === event.name);
      const sourceDesc = rawEvent?.rawDescription || event.description || '';
      const parsed = parseEntryContent(sourceDesc);

      if (parsed.body && /[a-zA-Z]{3,}/.test(parsed.body) && !cache[parsed.body]) {
        targetSet.add(parsed.body);
      }
      if (parsed.returns && parsed.returns.includes('—')) {
        const retExpl = parsed.returns.split('—').slice(1).join('—').trim();
        if (/[a-zA-Z]{3,}/.test(retExpl) && !cache[retExpl]) {
          targetSet.add(retExpl);
        }
      }
      if (parsed.paramTable) {
        const descColIdx = parsed.paramTable.headers.findIndex((h) => /desc|описан/i.test(h));
        if (descColIdx !== -1) {
          for (const row of parsed.paramTable.rows) {
            const cell = row[descColIdx];
            if (cell && /[a-zA-Z]{3,}/.test(cell) && !cache[cell]) {
              targetSet.add(cell);
            }
          }
        }
      }
    }
  }

  const allQueue = [...Array.from(priorityStrings), ...Array.from(normalStrings)];
  console.log(`Priority items: ${priorityStrings.size}, Normal items: ${normalStrings.size}, Total queue: ${allQueue.length}`);

  const BATCH_SIZE = 8;
  const CONCURRENCY = 3;
  let processed = 0;
  const total = allQueue.length;
  const tStart = Date.now();

  for (let i = 0; i < allQueue.length; i += BATCH_SIZE * CONCURRENCY) {
    const chunkPromises = [];
    for (let c = 0; c < CONCURRENCY; c++) {
      const startIdx = i + c * BATCH_SIZE;
      if (startIdx < allQueue.length) {
        const slice = allQueue.slice(startIdx, Math.min(startIdx + BATCH_SIZE, allQueue.length));
        chunkPromises.push(translateBatchSafe(slice));
      }
    }

    await Promise.all(chunkPromises);
    processed = Math.min(total, i + BATCH_SIZE * CONCURRENCY);

    // If priority queue finished, apply to data and save immediately
    if (processed >= priorityStrings.size && i < priorityStrings.size + BATCH_SIZE * CONCURRENCY) {
      console.log('Priority classes translated! Updating data/classes.json for immediate availability...');
      applyTranslationsToData(data);
      fs.writeFileSync(CLASSES_FILE, JSON.stringify(data, null, 2), 'utf8');
      saveCache();
    }

    if (i % (BATCH_SIZE * CONCURRENCY * 4) === 0 || processed >= total) {
      saveCache();
      const elapsed = ((Date.now() - tStart) / 1000).toFixed(1);
      const pct = Math.round((processed / total) * 100);
      console.log(`[${pct}%] ${processed}/${total} translated in ${elapsed}s`);
    }

    await new Promise((r) => setTimeout(r, 200));
  }

  console.log('Final data update across all classes...');
  applyTranslationsToData(data);
  fs.writeFileSync(CLASSES_FILE, JSON.stringify(data, null, 2), 'utf8');
  saveCache();
  console.log('All classes successfully translated and saved!');
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});

import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const CLASSES_FILE = path.join(ROOT, 'Classes.txt');
const OUTPUT_FILE = path.join(ROOT, 'data', 'classes.json');
const RAW_DIR = path.join(ROOT, 'data', 'raw');
const BASE = 'https://create.roblox.com/docs/reference/engine/classes/';
const INDEX = 'https://create.roblox.com/docs/reference/engine/llms.txt';

type Entry = { name: string; type?: string; description: string; metadata: Record<string, unknown>; code?: string };
type ClassRecord = { name: string; url: string; available: boolean; summary: string; inherits: string[]; abstract: boolean; properties: Entry[]; methods: Entry[]; events: Entry[]; examples: { title: string; code: string }[]; fetchedAt: string; error?: string };

function yamlValue(text: string, key: string) {
  const match = text.match(new RegExp('^' + key + ':\s*(.*)$', 'm'));
  return match?.[1]?.trim().replace(/^['\"]|['\"]$/g, '') ?? '';
}
function clean(text: string) {
  return text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_>#]/g, '').replace(/\s+/g, ' ').trim();
}
function sectionEntries(markdown: string, heading: string): Entry[] {
  const start = markdown.indexOf('## ' + heading);
  if (start < 0) return [];
  const end = markdown.indexOf('\n## ', start + 5);
  const section = markdown.slice(start, end < 0 ? markdown.length : end);
  return section.split(/\n### (?:Property|Method|Event): /).slice(1).map((chunk) => {
    const first = chunk.split('\n')[0].trim();
    const name = first.includes('.') ? first.split('.').pop()! : first;
    const json = chunk.match(/\`\`\`json\s*([\s\S]*?)\`\`\`/)?.[1];
    let metadata: Record<string, unknown> = {};
    try { metadata = json ? JSON.parse(json) : {}; } catch { /* ignore invalid metadata */ }
    const code = chunk.match(/\`\`\`(?:lua|luau)\s*([\s\S]*?)\`\`\`/)?.[1]?.trim();
    const body = chunk.replace(/\`\`\`[\s\S]*?\`\`\`/g, '');
    return { name, type: typeof metadata.type === 'string' ? metadata.type : undefined, description: clean(body.slice(body.indexOf('\n\n') + 2)), metadata, code };
  }).filter((entry) => entry.name);
}
function parseMarkdown(markdown: string): Omit<ClassRecord, 'name' | 'url' | 'fetchedAt'> {
  const frontmatter = markdown.match(/^---\n([\s\S]*?)\n---/m)?.[1] ?? '';
  const summary = clean(yamlValue(frontmatter, 'summary')) || clean(markdown.match(/## Description\n\n([\s\S]*?)(?:\n\n##|$)/)?.[1] ?? '');
  const block = frontmatter.match(/^inherits:\s*\n((?:  - .+\n?)*)/m)?.[1] ?? '';
  const inherits = [...block.matchAll(/^  - (.+)$/gm)].map((m) => m[1].trim());
  const examples = [...markdown.matchAll(/(?:\*\*)?([^\n]+?)(?:\*\*)?\n\n\`\`\`(?:lua|luau)\s*([\s\S]*?)\`\`\`/g)].map((m) => ({ title: clean(m[1]), code: m[2].trim() })).slice(0, 8);
  return { available: true, summary, inherits, abstract: /NotCreatable|Service|abstract/i.test(frontmatter), properties: sectionEntries(markdown, 'Properties'), methods: sectionEntries(markdown, 'Methods'), events: sectionEntries(markdown, 'Events'), examples };
}
async function translate(text: string): Promise<string> {
  if (!text.trim()) return text;
  const key = process.env.DEEPL_AUTH_KEY;
  if (key) {
    const endpoint = key.endsWith(':fx') ? 'https://api-free.deepl.com/v2/translate' : 'https://api.deepl.com/v2/translate';
    const response = await fetch(endpoint, { method: 'POST', headers: { Authorization: 'DeepL-Auth-Key ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify({ text: [text], target_lang: 'RU' }) });
    if (!response.ok) throw new Error('DeepL HTTP ' + response.status);
    return ((await response.json()) as { translations: { text: string }[] }).translations[0]?.text ?? text;
  }
  const googleKey = process.env.GOOGLE_TRANSLATE_API_KEY;
  if (googleKey) {
    const response = await fetch('https://translation.googleapis.com/language/translate/v2?key=' + encodeURIComponent(googleKey), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q: text, source: 'en', target: 'ru', format: 'text' }) });
    if (!response.ok) throw new Error('Google Translate HTTP ' + response.status);
    return ((await response.json()) as { data: { translations: { translatedText: string }[] } }).data.translations[0]?.translatedText ?? text;
  }
  return text;
}
async function main() {
  await fs.mkdir(RAW_DIR, { recursive: true });
  let names = (await fs.readFile(CLASSES_FILE, 'utf8')).split(/\r?\n/).map((line) => line.replace(/#.*/, '').trim()).filter(Boolean);
  if (!names.length) {
    const response = await fetch(INDEX);
    if (!response.ok) throw new Error('Roblox API index HTTP ' + response.status);
    const index = await response.text();
    names = [...index.matchAll(/\[([^\]]+)\]\(\/docs\/reference\/engine\/classes\/[^)]+\)/g)].map((m) => m[1]);
    await fs.writeFile(CLASSES_FILE, names.join('\n') + '\n');
  }
  const records: ClassRecord[] = [];
  for (let i = 0; i < names.length; i += 8) {
    const batch = await Promise.all(names.slice(i, i + 8).map(async (name): Promise<ClassRecord> => {
      try {
        const response = await fetch(BASE + encodeURIComponent(name) + '.md');
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const markdown = await response.text();
        await fs.writeFile(path.join(RAW_DIR, name + '.md'), markdown);
        const data = parseMarkdown(markdown);
        data.summary = await translate(data.summary);
        for (const group of [data.properties, data.methods, data.events]) for (const item of group) item.description = await translate(item.description);
        return { name, url: BASE + name, ...data, fetchedAt: new Date().toISOString() };
      } catch (error) {
        return { name, url: BASE + name, available: false, summary: '', inherits: [], abstract: false, properties: [], methods: [], events: [], examples: [], fetchedAt: new Date().toISOString(), error: String(error) };
      }
    }));
    records.push(...batch);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  await fs.writeFile(OUTPUT_FILE, JSON.stringify({ generatedAt: new Date().toISOString(), source: INDEX, classes: records }, null, 2));
  console.log('Сохранено классов: ' + records.length + '. Недоступно: ' + records.filter((x) => !x.available).length + '.');
}
main().catch((error) => { console.error(error); process.exit(1); });

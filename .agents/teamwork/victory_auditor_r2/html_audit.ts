import * as fs from 'fs';

console.log('=== INDEPENDENT STATIC HTML AUDIT FOR AudioRecorder ===');
const html = fs.readFileSync('.next/server/app/classes/AudioRecorder.html', 'utf-8');
console.log('File size:', html.length, 'bytes');

// Check parameter table
const hasTable = html.includes('<table class="param-table">');
const hasTh =
  html.includes('<th>Name</th>') &&
  html.includes('<th>Type</th>') &&
  html.includes('<th>Default</th>') &&
  html.includes('<th>Description</th>');
const hasTdPin = html.includes('pin') && html.includes('string');
console.log('Parameter Table rendered:', hasTable);
console.log('Columns Name, Type, Default, Description:', hasTh);
console.log('Contains pin and string parameter cells:', hasTdPin);

// Check translation
const ruPresent =
  html.includes('Записывает аудиопотоки') && html.includes('Возвращает массив Wires');
console.log('Russian text present in AudioRecorder:', ruPresent);

// Check technical tokens untouched
console.log('AudioRecorder keyword untouched:', html.includes('AudioRecorder'));
console.log('Wire keyword untouched:', html.includes('Wire'));
console.log('boolean keyword untouched:', html.includes('boolean'));
console.log('false keyword untouched:', html.includes('false'));
console.log('true keyword untouched:', html.includes('true'));

// Check collapsible accordion initial state
const openCards = (html.match(/entry-card\s+is-open/g) ?? []).length;
const totalCards = (html.match(/class="entry-card/g) ?? []).length;
console.log('Total entry cards:', totalCards);
console.log('Open cards by default (must be 0):', openCards);

// Check ARIA attributes
console.log('aria-expanded="false":', html.includes('aria-expanded="false"'));
console.log('role="region":', html.includes('role="region"'));

// Check for unparsed raw markdown table dividers
const rawDivider =
  html.includes('|---|') || html.includes('| --- |') || html.includes('|------|');
console.log('Raw markdown table dividers in HTML (must be false):', rawDivider);

console.log('\n=== AUDITING OTHER FLAGSHIP STATIC HTML FILES ===');
for (const clsName of ['Sound', 'Part', 'Model', 'Debris', 'ClickDetector', 'LocalizationService', 'MarketplaceService']) {
  const filePath = `.next/server/app/classes/${clsName}.html`;
  if (!fs.existsSync(filePath)) {
    console.error(`Missing HTML for ${clsName}`);
    continue;
  }
  const clsHtml = fs.readFileSync(filePath, 'utf-8');
  const openCount = (clsHtml.match(/entry-card\s+is-open/g) ?? []).length;
  const cardsCount = (clsHtml.match(/class="entry-card/g) ?? []).length;
  const hasRawTable = /\|\s*[-:]{2,}(?:\s*\|\s*[-:]{2,})+\s*\|/.test(clsHtml);
  const hasRu = /[а-яё]/i.test(clsHtml);
  console.log(`${clsName}.html: cards=${cardsCount}, openByDefault=${openCount}, rawTableDivider=${hasRawTable}, containsRussian=${hasRu}`);
}

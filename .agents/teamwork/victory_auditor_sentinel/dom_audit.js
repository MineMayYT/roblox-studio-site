const fs = require('fs');
const path = require('path');

const audioHtmlPath = path.join('.next', 'server', 'app', 'classes', 'AudioRecorder.html');
if (!fs.existsSync(audioHtmlPath)) {
  console.error('AudioRecorder.html does not exist at', audioHtmlPath);
  process.exit(1);
}

const html = fs.readFileSync(audioHtmlPath, 'utf8');

// 1. Table verification
const hasTable = html.includes('table class="param-table"');
const hasThName = html.includes('<th>Name</th>');
const hasThType = html.includes('<th>Type</th>');
const hasThDefault = html.includes('<th>Default</th>');
const hasThDesc = html.includes('<th>Description</th>');

// 2. Leaks in entry-desc
const descMatches = [...html.matchAll(/<p class="entry-desc">([\s\S]*?)<\/p>/g)].map(m => m[1]);
const leakedMarkdown = descMatches.filter(d => d.includes('|---') || d.includes('| Name |') || d.includes('| --- |'));

// 3. Accordion initial state
const ariaExpandedFalseCount = (html.match(/aria-expanded="false"/g) || []).length;
const ariaExpandedTrueCount = (html.match(/aria-expanded="true"/g) || []).length;
const openCards = (html.match(/class="entry-card\s+is-open"/g) || []).length;

// 4. Russian translation & token preservation
const hasRussianDesc = html.includes('Записывает аудиопоток');
const hasRussianParamDesc = html.includes('Входной или выходной пин для этого экземпляра');
const hasPinParam = html.includes('pin');
const hasWireType = html.includes('Wire');
const hasAudioRecorderClass = html.includes('AudioRecorder');

console.log('AudioRecorder HTML Audit Results:');
console.log('  - Param table present:', hasTable);
console.log('  - All 4 headers present (Name, Type, Default, Description):', hasThName && hasThType && hasThDefault && hasThDesc);
console.log('  - Leaked table markdown in descriptions:', leakedMarkdown.length);
console.log('  - Cards collapsed by default (aria-expanded="false"):', ariaExpandedFalseCount);
console.log('  - Cards open by default (should be 0):', openCards);
console.log('  - Russian class description present:', hasRussianDesc);
console.log('  - Russian parameter description present:', hasRussianParamDesc);
console.log('  - Preserved token "pin":', hasPinParam);
console.log('  - Preserved type "Wire":', hasWireType);
console.log('  - Preserved class "AudioRecorder":', hasAudioRecorderClass);

if (!hasTable || !hasThName || !hasThType || !hasThDefault || !hasThDesc || leakedMarkdown.length > 0 || openCards > 0 || !hasRussianDesc || !hasRussianParamDesc) {
  console.error('FAILED AUDIT CHECKS');
  process.exit(1);
}
console.log('AUDIT PASSED!');

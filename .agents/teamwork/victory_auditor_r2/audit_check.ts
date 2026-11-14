import data from '../../../data/classes.json';
import { parseEntryContent } from '../../../app/classes/[name]/entry-list';

const testCases = [
  ['LocalizationService', 'GetCountryRegionForPlayerAsync'],
  ['GamepadService', 'EnableGamepadCursor'],
  ['MarketplaceService', 'GetProductInfoAsync'],
  ['StarterGui', 'SetCore'],
  ['Player', 'GetJoinData'],
  ['Players', 'GetUserThumbnailAsync'],
  ['TeleportService', 'TeleportPartyAsync'],
];

console.log('Testing specific edge cases...');
for (const [clsName, methodName] of testCases) {
  const cls = (data.classes as any[]).find((c) => c.name === clsName);
  if (!cls) continue;
  const item = (cls.methods || [])
    .concat(cls.properties || [])
    .find((m: any) => m.name.includes(methodName));
  if (!item) continue;
  const res = parseEntryContent(item.description);
  if (res.body.includes('|')) {
    console.log(`\nPipe in body of ${clsName}.${methodName}:`);
    const match = res.body.match(/.{0,30}\|.{0,30}/g);
    console.log('Matches:', match);
  }
}

console.log('\nChecking flagship classes translation status...');
const flagship = ['Part', 'Model', 'Debris', 'ClickDetector', 'AlignOrientation', 'AlignPosition', 'ProximityPrompt'];
for (const f of flagship) {
  const cls = (data.classes as any[]).find((c) => c.name === f);
  if (!cls) {
    console.log(`Flagship class ${f}: NOT FOUND`);
    continue;
  }
  const hasRuSummary = /[а-яё]/i.test(cls.summary);
  let totalEntries = 0;
  let ruEntries = 0;
  for (const group of ['properties', 'methods', 'events']) {
    for (const item of (cls[group] || [])) {
      totalEntries++;
      if (item.description && /[а-яё]/i.test(item.description)) {
        ruEntries++;
      }
    }
  }
  console.log(`${f}: summary RU=${hasRuSummary}, entries RU=${ruEntries}/${totalEntries}`);
}

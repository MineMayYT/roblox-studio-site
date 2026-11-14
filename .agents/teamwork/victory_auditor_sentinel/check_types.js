const fs = require('fs');
const data = JSON.parse(fs.readFileSync('data/classes.json', 'utf8'));

let corruptedTypes = 0;
const russianTypeKeywords = ['ложь', 'истина', 'строка', 'число', 'булево'];

for (const cls of data.classes) {
  for (const group of ['properties', 'methods', 'events']) {
    for (const item of (cls[group] || [])) {
      if (item.type) {
        for (const bad of russianTypeKeywords) {
          if (item.type.toLowerCase().includes(bad)) {
            console.error(`Corrupted type in ${cls.name}.${item.name}: ${item.type}`);
            corruptedTypes++;
          }
        }
      }
    }
  }
}

console.log('Corrupted Luau types count (must be 0):', corruptedTypes);
if (corruptedTypes > 0) process.exit(1);
console.log('TYPE INTEGRITY AUDIT PASSED!');

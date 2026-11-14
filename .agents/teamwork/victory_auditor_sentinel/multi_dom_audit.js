const fs = require('fs');
const path = require('path');

const classesToAudit = ['AudioRecorder', 'Debris', 'ClickDetector', 'SoundService', 'GamepadService', 'Part', 'Model'];

let allPassed = true;

for (const clsName of classesToAudit) {
  const filePath = path.join('.next', 'server', 'app', 'classes', `${clsName}.html`);
  if (!fs.existsSync(filePath)) {
    console.error(`Missing HTML file for ${clsName}`);
    allPassed = false;
    continue;
  }

  const html = fs.readFileSync(filePath, 'utf8');

  // Check no cards open by default
  const openCards = (html.match(/class="entry-card\s+is-open"/g) || []).length;
  if (openCards > 0) {
    console.error(`FAIL: ${clsName} has ${openCards} open cards by default.`);
    allPassed = false;
  }

  // Check no raw markdown tables in descriptions
  const descMatches = [...html.matchAll(/<p class="entry-desc">([\s\S]*?)<\/p>/g)].map(m => m[1]);
  const leakedMarkdown = descMatches.filter(d => d.includes('|---') || d.includes('| Name |') || d.includes('| --- |'));
  if (leakedMarkdown.length > 0) {
    console.error(`FAIL: ${clsName} has leaked markdown tables in body!`);
    allPassed = false;
  }

  // Check Cyrillic descriptions present
  const hasCyrillic = /[а-яё]/i.test(html);
  if (!hasCyrillic) {
    console.error(`FAIL: ${clsName} has no Cyrillic text!`);
    allPassed = false;
  }

  console.log(`Class ${clsName}: verified (openCards=${openCards}, leakedMarkdown=${leakedMarkdown.length}, hasCyrillic=${hasCyrillic})`);
}

// Special checks
const soundServiceHtml = fs.readFileSync(path.join('.next', 'server', 'app', 'classes', 'SoundService.html'), 'utf8');
const hasListenerType = soundServiceHtml.includes('<th>Listener Type</th>');
console.log('SoundService: secondary table <th>Listener Type</th>:', hasListenerType);
if (!hasListenerType) allPassed = false;

const gamepadHtml = fs.readFileSync(path.join('.next', 'server', 'app', 'classes', 'GamepadService.html'), 'utf8');
const hasGamepadTable = gamepadHtml.includes('<th>Input GuiObject</th>');
console.log('GamepadService: secondary table <th>Input GuiObject</th>:', hasGamepadTable);
if (!hasGamepadTable) allPassed = false;

if (!allPassed) {
  console.error('Multi-class audit FAILED');
  process.exit(1);
}

console.log('ALL MULTI-CLASS STATIC DOM AUDITS PASSED!');

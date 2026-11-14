import data from '../data/classes.json';
import { parseEntryContent } from '../app/classes/[name]/entry-list';
import { spawn, ChildProcess } from 'node:child_process';

async function waitForServer(url: string, timeoutMs = 15000): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // Wait a bit
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

async function main() {
  const port = process.env.PORT || '3005';
  console.log(`Starting comprehensive verification on port ${port}...`);

  // --- 1. Dataset-level Verification ---
  console.log('\n--- 1. Dataset Translation & Token Integrity Verification ---');
  let englishEntries = 0;
  let englishSummaries = 0;
  const englishWordRegex = /\b(the|this|that|with|from|when|which|should|property|method|event|player|value|function|object|instance)\b/i;
  const cyrillicRegex = /[а-яё]/i;

  for (const cls of (data.classes as any[])) {
    if (cls.summary && !cyrillicRegex.test(cls.summary) && englishWordRegex.test(cls.summary)) {
      englishSummaries++;
    }
    for (const group of ['properties', 'methods', 'events']) {
      for (const item of (cls[group] || [])) {
        const desc = item.description || '';
        if (desc && !cyrillicRegex.test(desc) && englishWordRegex.test(desc)) {
          englishEntries++;
        }
      }
    }
  }

  console.log('  - Pure English summaries count (must be 0):', englishSummaries);
  console.log('  - Pure English entries count (must be 0):', englishEntries);
  if (englishSummaries > 0 || englishEntries > 0) {
    throw new Error(`Failed: found ${englishSummaries} English summaries and ${englishEntries} English entries.`);
  }

  // --- 2. Table Parsing & Badge Integrity Verification across all 4885 entries ---
  console.log('\n--- 2. Comprehensive Table Parser & Badge Integrity Verification ---');
  let leakedMarkdownCount = 0;
  let leakedRegexCount = 0;
  let leakedReturnsCount = 0;
  let badgeLeaksCount = 0;
  let paramTablesFound = 0;
  let otherTablesFound = 0;
  let returnsFound = 0;

  for (const cls of (data.classes as any[])) {
    for (const group of ['properties', 'methods', 'events']) {
      for (const item of (cls[group] || [])) {
        const parsed = parseEntryContent(item.description);
        if (parsed.paramTable && parsed.paramTable.rows.length > 0) paramTablesFound++;
        otherTablesFound += parsed.otherTables.length;
        if (parsed.returns) returnsFound++;

        // Assert no leaking table markdown in description paragraph or returns box
        if (parsed.body.includes('|---') || parsed.body.includes('| Name |') || parsed.body.includes('| ---') || parsed.body.includes('· Simulation Access:')) {
          leakedMarkdownCount++;
          console.error(`Leak in body of ${cls.name}.${item.name}: ${parsed.body.slice(0, 100)}`);
        }
        if (/\|\s*[^|]+\s*\|\s*[^|]+\s*\|/.test(parsed.body)) {
          leakedRegexCount++;
          console.error(`Leaked raw markdown table row in body of ${cls.name}.${item.name}: ${parsed.body.slice(0, 100)}`);
        }
        if (parsed.returns && (parsed.returns.includes('|---') || parsed.returns.includes('| Name |') || parsed.returns.includes('| ---') || parsed.returns.includes('|'))) {
          leakedReturnsCount++;
          console.error(`Leak in returns of ${cls.name}.${item.name}: ${parsed.returns.slice(0, 100)}`);
        }

        // Assert no metadata badge has Parameters: attached
        if (parsed.metadata) {
          for (const badge of parsed.metadata) {
            if (/Parameters|Параметры/i.test(badge)) {
              badgeLeaksCount++;
              console.error(`Badge leak in ${cls.name}.${item.name}: "${badge}"`);
            }
          }
        }
      }
    }
  }

  console.log('  - Total parsed parameter tables:', paramTablesFound);
  console.log('  - Total parsed secondary tables:', otherTablesFound);
  console.log('  - Total parsed returns boxes:', returnsFound);
  console.log('  - Leaked raw table markdown count (must be 0):', leakedMarkdownCount);
  console.log('  - Leaked regex table rows in body (must be 0):', leakedRegexCount);
  console.log('  - Leaked pipes in returns (must be 0):', leakedReturnsCount);
  console.log('  - Leaked metadata badge count (must be 0):', badgeLeaksCount);

  if (leakedMarkdownCount > 0 || leakedRegexCount > 0) {
    throw new Error(`Failed: found leaked table markdown in body.`);
  }
  if (leakedReturnsCount > 0) {
    throw new Error(`Failed: found ${leakedReturnsCount} entries with leaked returns pipes.`);
  }
  if (badgeLeaksCount > 0) {
    throw new Error(`Failed: found ${badgeLeaksCount} entries with malformed metadata badges.`);
  }

  // --- 3. Live Server Endpoint Verification ---
  console.log('\n--- 3. Live Server Endpoints Verification ---');
  let serverProcess: ChildProcess | null = null;
  const baseUrl = `http://localhost:${port}`;

  let isAlive = await waitForServer(`${baseUrl}/`, 1000);
  if (!isAlive) {
    console.log(`  Spawning 'next start -p ${port}' for live endpoint checks...`);
    serverProcess = spawn('npx', ['next', 'start', '-p', port], {
      shell: true,
      stdio: 'ignore',
    });
    isAlive = await waitForServer(`${baseUrl}/`, 15000);
    if (!isAlive) {
      if (serverProcess) serverProcess.kill();
      throw new Error(`Failed to start or connect to Next.js server on port ${port}.`);
    }
  }

  try {
    // 3.1 AudioRecorder page check
    const resAudio = await fetch(`${baseUrl}/classes/AudioRecorder`);
    if (!resAudio.ok) throw new Error(`AudioRecorder HTTP ${resAudio.status}`);
    const htmlAudio = await resAudio.text();

    const hasTableTag = htmlAudio.includes('table class="param-table"');
    const hasThName = htmlAudio.includes('<th>Name</th>');
    const hasThType = htmlAudio.includes('<th>Type</th>');
    const hasThDefault = htmlAudio.includes('<th>Default</th>');
    const hasThDesc = htmlAudio.includes('<th>Description</th>');
    const pTags = [...htmlAudio.matchAll(/<p class="entry-desc">([\s\S]*?)<\/p>/g)].map(m => m[1]);
    const rawMarkdownInAudioP = pTags.some(p => p.includes('| Name |') || p.includes('|------|'));

    console.log('AudioRecorder page:');
    console.log('  - Has <table class="param-table">:', hasTableTag);
    console.log('  - Has columns Name, Type, Default, Description:', hasThName && hasThType && hasThDefault && hasThDesc);
    console.log('  - Raw markdown in paragraph descriptions (must be false):', rawMarkdownInAudioP);
    console.log('  - Russian parameter description present:', htmlAudio.includes('Входной или выходной пин для этого экземпляра'));

    // Check no rendered pill in DOM has "Parameters:" attached
    const pills = [...htmlAudio.matchAll(/<span class="meta-pill">([\s\S]*?)<\/span>/g)].map(m => m[1]);
    const leakedPillsInDom = pills.filter(p => /Parameters|Параметры/i.test(p));
    console.log('  - Rendered meta-pills total:', pills.length);
    console.log('  - Leaked meta-pills in DOM (must be 0):', leakedPillsInDom.length);

    const entryCardCount = (htmlAudio.match(/class="entry-card /g) || []).length;
    const isOpenCount = (htmlAudio.match(/class="entry-card\s+is-open/g) || []).length;
    console.log('  - Entry cards total:', entryCardCount);
    console.log('  - Cards open by default (must be 0):', isOpenCount);

    // Check ARIA and Accessibility
    const hasAriaExpanded = htmlAudio.includes('aria-expanded="false"');
    const hasAriaControls = htmlAudio.includes('aria-controls=');
    const hasRoleRegion = htmlAudio.includes('role="region"');
    console.log('  - WCAG ARIA attributes present (expanded, controls, region):', hasAriaExpanded && hasAriaControls && hasRoleRegion);

    if (!hasTableTag || !hasThName || !hasThType || !hasThDefault || !hasThDesc || rawMarkdownInAudioP || isOpenCount !== 0 || leakedPillsInDom.length > 0 || !hasAriaExpanded) {
      throw new Error('AudioRecorder verification failed.');
    }

    // 3.2 SoundService page check (Secondary table verification)
    const resSoundService = await fetch(`${baseUrl}/classes/SoundService`);
    if (!resSoundService.ok) throw new Error(`SoundService HTTP ${resSoundService.status}`);
    const htmlSoundService = await resSoundService.text();
    const hasSoundServiceTable = htmlSoundService.includes('<th>Listener Type</th>');
    console.log('SoundService page:');
    console.log('  - Secondary table <th>Listener Type</th> parsed:', hasSoundServiceTable);
    if (!hasSoundServiceTable) throw new Error('SoundService failed to parse secondary Listener Type table.');

    // 3.3 GamepadService page check
    const resGamepad = await fetch(`${baseUrl}/classes/GamepadService`);
    if (!resGamepad.ok) throw new Error(`GamepadService HTTP ${resGamepad.status}`);
    const htmlGamepad = await resGamepad.text();
    const hasGamepadTable = htmlGamepad.includes('<th>Input GuiObject</th>') && htmlGamepad.includes('<th>Cursor Starting Position</th>');
    const pGamepad = [...htmlGamepad.matchAll(/<p class="entry-desc">([\s\S]*?)<\/p>/g)].map(m => m[1]);
    const rawInGamepad = pGamepad.some(p => p.includes('| Cursor Starting Position |') || p.includes('| Default position |'));
    console.log('GamepadService page:');
    console.log('  - Secondary table <th>Input GuiObject</th> parsed:', hasGamepadTable);
    console.log('  - Raw table in paragraph (must be false):', rawInGamepad);
    if (!hasGamepadTable || rawInGamepad) throw new Error('GamepadService failed table parsing.');

    // 3.4 MarketplaceService page check
    const resMarketplace = await fetch(`${baseUrl}/classes/MarketplaceService`);
    if (!resMarketplace.ok) throw new Error(`MarketplaceService HTTP ${resMarketplace.status}`);
    const htmlMarketplace = await resMarketplace.text();
    const pMarketplace = [...htmlMarketplace.matchAll(/<p class="entry-desc">([\s\S]*?)<\/p>/g)].map(m => m[1]);
    const rawInMarketplace = pMarketplace.some(p => p.includes('| Key |') || p.includes('| ProductId |'));
    console.log('MarketplaceService page:');
    console.log('  - Raw table in paragraph (must be false):', rawInMarketplace);
    if (rawInMarketplace) throw new Error('MarketplaceService failed table parsing.');

    // 3.5 Debris & ClickDetector check (Russian translation verification)
    const resDebris = await fetch(`${baseUrl}/classes/Debris`);
    if (!resDebris.ok) throw new Error(`Debris HTTP ${resDebris.status}`);
    const htmlDebris = await resDebris.text();
    const debrisHasRussian = htmlDebris.includes('Планирует гарантированное уничтожение');
    console.log('Debris page:');
    console.log('  - Russian method description present:', debrisHasRussian);
    if (!debrisHasRussian) throw new Error('Debris failed Russian translation check.');

    const resClick = await fetch(`${baseUrl}/classes/ClickDetector`);
    if (!resClick.ok) throw new Error(`ClickDetector HTTP ${resClick.status}`);
    const htmlClick = await resClick.text();
    const clickHasRussian = htmlClick.includes('Задаёт иконку курсора');
    console.log('ClickDetector page:');
    console.log('  - Russian property description present:', clickHasRussian);
    if (!clickHasRussian) throw new Error('ClickDetector failed Russian translation check.');

    // 3.6 Home Page & Search Verification
    const resHome = await fetch(`${baseUrl}/`);
    if (!resHome.ok) throw new Error(`Home HTTP ${resHome.status}`);
    const htmlHome = await resHome.text();
    const cardCount = (htmlHome.match(/class="card"/g) || []).length;
    console.log('Home page:');
    console.log('  - Total class cards rendered:', cardCount);

    const soundCls = (data.classes as any[]).find(c => c.name === 'Sound');
    const matchRuSound = (soundCls.name + ' ' + soundCls.summary).toLowerCase().includes('звук');
    const matchEnSound = (soundCls.name + ' ' + soundCls.summary).toLowerCase().includes('sound');
    console.log('Search checks for "Sound" and "звук":');
    console.log('  - Matches "звук":', matchRuSound);
    console.log('  - Matches "Sound":', matchEnSound);
    if (!matchRuSound || !matchEnSound) {
      throw new Error('Search failed to match "звук" or "Sound".');
    }

    console.log('\n======================================================');
    console.log('>>> ALL VERIFICATION CHECKS COMPLETED SUCCESSFULLY! <<<');
    console.log('======================================================\n');
  } finally {
    if (serverProcess) {
      serverProcess.kill();
    }
  }
}

main().catch(err => {
  console.error('\nVerification failed:', err);
  process.exit(1);
});

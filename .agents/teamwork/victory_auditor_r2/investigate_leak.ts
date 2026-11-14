import * as fs from 'fs';

const html = fs.readFileSync('.next/server/app/classes/AudioRecorder.html', 'utf-8');

// Strip all <script>...</script> tags
const cleanDom = html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');

console.log('Clean DOM without scripts length:', cleanDom.length);

const regex = /\|\s*[-:]{2,}(?:\s*\|\s*[-:]{2,})+\s*\|/g;
console.log('Raw table dividers in clean DOM:', cleanDom.match(regex));

// Check paragraph texts
const pMatches = [...cleanDom.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map(m => m[1]);
console.log('Number of <p> tags in DOM:', pMatches.length);
const pWithPipes = pMatches.filter(p => p.includes('|'));
console.log('<p> tags containing any pipe:', pWithPipes);

// Check rendered tables in DOM
const tableMatches = [...cleanDom.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)].map(m => m[0]);
console.log('Number of <table> tags in DOM:', tableMatches.length);
for (let i = 0; i < tableMatches.length; i++) {
  console.log(`Table ${i + 1}:`);
  console.log(tableMatches[i].slice(0, 300) + '...');
}

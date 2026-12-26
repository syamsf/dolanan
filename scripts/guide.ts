// npm run guide
// Writes the moving pictures of the phone app's setup from src/core/guide/clips.ts. A test fails when the file is out of date.
import { writeFileSync } from 'node:fs';
import { guideFile } from '../src/core/guide/clips.ts';

const out = new URL('../android/app/src/main/res/raw/guide.json', import.meta.url);
const data = guideFile();
writeFileSync(out, data);
console.log(`guide.json: ${Math.round(data.length / 1024)} kB`);

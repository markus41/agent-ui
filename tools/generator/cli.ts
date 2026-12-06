import { join } from 'node:path';
import { generateComponent } from './new-component.js';

const name = process.argv[2];
if (!name) {
  console.error('Usage: pnpm new:component <PascalCaseName>');
  process.exit(1);
}

const root = join(import.meta.dirname, '../../packages/core/src/components');
for (const file of generateComponent(name, root)) {
  console.log(`created ${file}`);
}

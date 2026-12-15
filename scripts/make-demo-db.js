// Rebuild demo/shop.db from demo/shop.sql:  node scripts/make-demo-db.js
import { readFileSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const target = new URL('../demo/shop.db', import.meta.url);
rmSync(target, { force: true });
const db = new DatabaseSync(target);
db.exec(readFileSync(new URL('../demo/shop.sql', import.meta.url), 'utf8'));
db.close();
console.log('Wrote demo/shop.db');

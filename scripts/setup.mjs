import { randomBytes } from 'node:crypto';
import { writeFileSync,existsSync } from 'node:fs';
if (existsSync('.env')) {
  console.info('Existing .env kept unchanged.');
} else {
  writeFileSync('.env','ADMIN_KEY='+randomBytes(32).toString('hex')+'\n',{flag:'wx',mode:0o600});
  console.info('Private admin key generated in .env. Keep it outside Git and use HTTPS on a live server.');
}

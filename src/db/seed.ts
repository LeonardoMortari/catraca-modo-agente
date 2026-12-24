import type pg from 'pg';
import { pool } from './pool.js';
import { hashPassword } from '../utils/password.js';

export const SEED_USERS = [
  {
    id: 'usr_org_a',
    name: 'Organizador A',
    email: 'org-a@catraca.local',
    password: 'Catraca123!',
    role: 'organizer' as const,
  },
  {
    id: 'usr_org_b',
    name: 'Organizador B',
    email: 'org-b@catraca.local',
    password: 'Catraca123!',
    role: 'organizer' as const,
  },
  {
    id: 'usr_part_seed',
    name: 'Participante Seed',
    email: 'participante@catraca.local',
    password: 'Catraca123!',
    role: 'participant' as const,
  },
];

export async function runSeed(db: pg.Pool = pool): Promise<void> {
  for (const user of SEED_USERS) {
    const passwordHash = await hashPassword(user.password);
    await db.query(
      `INSERT INTO users (id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO NOTHING`,
      [user.id, user.name, user.email.toLowerCase(), passwordHash, user.role],
    );
  }
  console.log('[seed] Idempotent seed completed (2 organizers + 1 participant).');
}

const isMain = process.argv[1]?.endsWith('seed.js') || process.argv[1]?.endsWith('seed.ts');
if (isMain) {
  runSeed()
    .then(() => pool.end())
    .catch((err) => {
      console.error('[seed] Failed:', err);
      process.exit(1);
    });
}

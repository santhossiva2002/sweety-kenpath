import bcrypt from 'bcryptjs';
import { dateRanges, todayInZone } from './calendar.js';
import { openPool } from './db.js';

const pool = openPool();
try {
  const email = 'demo@example.com';
  const passwordHash = await bcrypt.hash('SweetyDemo123!', 12);
  const { rows: [user] } = await pool.query(
    `INSERT INTO users (name, email, password_hash) VALUES ('Demo User', $1, $2)
     ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    [email, passwordHash]
  );
  const today = todayInZone();
  const ranges = dateRanges(today);
  const fixtures = [
    [today, 'fasting', 98],
    [today, 'breakfast', 126],
    [ranges.previousMonth.startDate, 'lunch', 132],
    [ranges.previousMonth.endDate, 'dinner', 116]
  ];
  for (const [date, slot, value] of fixtures) {
    await pool.query(
      `INSERT INTO readings (user_id, reading_date, slot, value) VALUES ($1, $2, $3, $4)
       ON CONFLICT ON CONSTRAINT readings_one_per_slot DO NOTHING`,
      [user.id, date, slot, value]
    );
  }
  console.log('Synthetic demo data ready for demo@example.com.');
} finally {
  await pool.end();
}

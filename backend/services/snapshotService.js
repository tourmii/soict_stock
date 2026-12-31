import { computeUserValue } from './valuation.js';

/**
 * Keep one portfolio value per user per day (the latest one of that day).
 * RiskMetrics annualises with sqrt(252), so it needs daily values.
 */
export async function saveSnapshot(db, engine, userId) {
  const uv = await computeUserValue(db, engine, userId);
  if (!uv) return;
  const createdAt = new Date().toISOString();
  await db.collection('portfolio_snapshots').updateOne(
    { userId, day: createdAt.slice(0, 10) },
    { $set: { value: uv.value, createdAt } },
    { upsert: true },
  );
}

export async function saveAllSnapshots(db, engine) {
  const users = await db.collection('portfolios').find({}, { projection: { userId: 1 } }).toArray();
  for (const { userId } of users) await saveSnapshot(db, engine, userId);
}

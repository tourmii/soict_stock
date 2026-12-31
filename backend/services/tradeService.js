import { updateLeaderboard } from './valuation.js';
import { saveSnapshot } from './snapshotService.js';

const INITIAL_CASH = 150000;
const fail = (status, message) => ({ ok: false, status, message });

/**
 * Buy or sell at the current price. Used by POST /api/portfolio/trade and by
 * the order book when a pending order is triggered.
 */
export async function executeTrade(db, engine, { userId = 'default', type, ticker, quantity, orderType = 'Market' }) {
  if (!type || !ticker || !quantity || quantity <= 0) return fail(400, 'Missing required fields');

  let portfolio = await db.collection('portfolios').findOne({ userId });
  if (!portfolio) {
    portfolio = { userId, cash: INITIAL_CASH, holdings: {}, initialCash: INITIAL_CASH };
    await db.collection('portfolios').insertOne(portfolio);
  }

  const price = engine.prices[ticker];
  if (!price) return fail(404, 'Unknown ticker');

  const total = quantity * price;
  const holdings = portfolio.holdings || {};
  const existing = holdings[ticker] || { shares: 0, avgPrice: 0, realizedPL: 0 };
  let cash;

  if (type === 'Buy') {
    if (total > portfolio.cash) return fail(400, 'Insufficient funds');
    const shares = existing.shares + quantity;
    const avgPrice = (existing.avgPrice * existing.shares + total) / shares;
    holdings[ticker] = { shares, avgPrice, realizedPL: existing.realizedPL };
    cash = portfolio.cash - total;
  } else if (type === 'Sell') {
    if (existing.shares < quantity) return fail(400, 'Insufficient shares');
    const shares = existing.shares - quantity;
    const realizedPL = existing.realizedPL + (price - existing.avgPrice) * quantity;
    holdings[ticker] = { shares, avgPrice: shares === 0 ? 0 : existing.avgPrice, realizedPL };
    cash = portfolio.cash + total;
  } else {
    return fail(400, 'Invalid trade type');
  }

  await db.collection('portfolios').updateOne(
    { userId },
    { $set: { cash, holdings, updatedAt: new Date().toISOString() } },
  );

  const transaction = {
    userId, type, ticker, orderType, quantity, price, total,
    status: 'Filled', createdAt: new Date().toISOString(),
  };
  await db.collection('transactions').insertOne(transaction);

  await updateLeaderboard(db, engine, userId);
  await saveSnapshot(db, engine, userId);

  return { ok: true, transaction, cash, holdings };
}

import { Router } from 'express';
import { getDb } from '../services/db.js';
import { positionEquity } from '../services/valuation.js';
import { executeTrade } from '../services/tradeService.js';

const router = Router();
const INITIAL_CASH = 150000;

router.get('/', async (req, res) => {
  const engine = req.app.locals.engine;
  const userId = req.query.userId || 'default';
  const db = getDb();

  try {
    let portfolio = await db.collection('portfolios').findOne({ userId });
    if (!portfolio) {
      portfolio = { userId, cash: INITIAL_CASH, holdings: {}, initialCash: INITIAL_CASH };
      await db.collection('portfolios').insertOne(portfolio);
    }

    let totalValue = portfolio.cash;
    const holdingsArr = [];
    for (const [ticker, h] of Object.entries(portfolio.holdings || {})) {
      if (h.shares > 0) {
        const price = engine.prices[ticker] || 0;
        const marketValue = h.shares * price;
        totalValue += marketValue;
        holdingsArr.push({
          ticker, shares: h.shares, avgPrice: h.avgPrice, currentPrice: price,
          marketValue, unrealizedPL: (price - h.avgPrice) * h.shares,
        });
      }
    }

    // Open futures positions count toward total value (margin + unrealized PnL)
    const positions = await db.collection('leveraged_positions')
      .find({ userId, status: 'Open', contestId: null })
      .toArray();
    const leveragedPositions = positions.map((p) => {
      const currentPrice = engine.prices[p.ticker] ?? p.entryPrice;
      const unrealizedPnL = (currentPrice - p.entryPrice) * p.quantity * (p.side === 'Long' ? 1 : -1);
      const equity = positionEquity(p, engine.prices);
      totalValue += equity;
      return { ...p, currentPrice, unrealizedPnL, equity };
    });

    const transactions = await db.collection('transactions')
      .find({ userId })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray();

    res.json({
      cash: portfolio.cash,
      totalValue,
      initialCash: portfolio.initialCash || INITIAL_CASH,
      holdings: holdingsArr,
      leveragedPositions,
      transactions,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

/* Execute a trade (buy/sell) */
router.post('/trade', async (req, res) => {
  try {
    const result = await executeTrade(getDb(), req.app.locals.engine, req.body);
    if (!result.ok) return res.status(result.status).json({ message: result.message });
    res.json({ success: true, transaction: result.transaction, cash: result.cash, holdings: result.holdings });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/history', async (req, res) => {
  const userId = req.query.userId || 'default';
  const db = getDb();
  try {
    const snapshots = await db.collection('portfolio_snapshots')
      .find({ userId })
      .sort({ createdAt: -1 })
      .limit(200)
      .toArray();
    res.json(snapshots.reverse());
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/risk', async (req, res) => {
  const riskMetrics = req.app.locals.riskMetrics;
  const userId = req.query.userId || 'default';
  const db = getDb();

  try {
    const snapshots = await db.collection('portfolio_snapshots')
      .find({ userId })
      .sort({ createdAt: 1 })
      .toArray();

    const values = snapshots.map((h) => h.value || h.portfolioValue || 0);
    const returns = [];
    for (let i = 1; i < values.length; i++) {
      if (values[i - 1] !== 0) returns.push((values[i] - values[i - 1]) / values[i - 1]);
    }
    res.json({
      sharpe: riskMetrics.sharpeRatio(returns),
      maxDrawdown: riskMetrics.maxDrawdown(values),
      volatility: riskMetrics.volatility(returns),
      winRate: 0,
      profitFactor: 0,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;

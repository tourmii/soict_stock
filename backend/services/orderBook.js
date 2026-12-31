/**
 * OrderBook Service — persists orders to MongoDB
 */
import { getDb } from './db.js';
import { executeTrade } from './tradeService.js';

export class OrderBookService {
  constructor(engine) {
    this.engine = engine;
  }

  async placeOrder(order) {
    const db = getDb();
    const id = Date.now().toString() + Math.random().toString(36).substr(2, 5);
    const newOrder = {
      ...order,
      id,
      status: 'Pending',
      createdAt: new Date().toISOString(),
    };

    if (order.orderType === 'Market') {
      return this._executeMarketOrder(newOrder);
    }

    // Persist limit/stop order
    await db.collection('orders').insertOne({ ...newOrder, _id: id });
    return newOrder;
  }

  async _executeMarketOrder(order) {
    const db = getDb();
    const quote = this.engine.getQuote(order.ticker);
    if (!quote) return { ...order, status: 'Rejected', reason: 'Unknown ticker' };

    const slippage = order.quantity * 0.0001 * quote.price;
    const executionPrice = order.type === 'Buy' ? quote.ask + slippage : quote.bid - slippage;

    const filled = {
      ...order,
      price: executionPrice,
      status: 'Filled',
      filledAt: new Date().toISOString(),
      slippage,
    };

    await db.collection('orders').insertOne({ ...filled, _id: filled.id });
    return filled;
  }

  /** Has the market price reached the price of this order? */
  _isTriggered(order, price) {
    const buy = order.type === 'Buy';
    switch (order.orderType) {
      case 'Limit':
      case 'Take-Profit':
        return buy ? price <= order.price : price >= order.price;
      case 'Stop-Loss':
      case 'Stop-Limit':
        return buy ? price >= order.price : price <= order.price;
      default:
        return false;
    }
  }

  async checkPendingOrders() {
    if (this._checking) return; // the previous check is still running
    this._checking = true;
    try {
      const db = getDb();
      const orders = db.collection('orders');
      for (const order of await orders.find({ status: 'Pending' }).toArray()) {
        const price = this.engine.prices[order.ticker];
        if (!price || !this._isTriggered(order, price)) continue;

        if (order.orderType === 'Stop-Limit') {
          // Stop reached: from now on this is a normal limit order
          await orders.updateOne(
            { _id: order._id, status: 'Pending' },
            { $set: { orderType: 'Limit', price: order.limitPrice } },
          );
          continue;
        }

        // Claim the order first, so that a cancel at the same time cannot win too
        const claim = await orders.updateOne(
          { _id: order._id, status: 'Pending' },
          { $set: { status: 'Processing' } },
        );
        if (claim.modifiedCount === 0) continue;

        const result = await executeTrade(db, this.engine, order);
        await orders.updateOne({ _id: order._id }, {
          $set: result.ok
            ? { status: 'Filled', filledAt: new Date().toISOString(), executionPrice: result.transaction.price }
            : { status: 'Rejected', reason: result.message },
        });
      }
    } finally {
      this._checking = false;
    }
  }

  async cancelOrder(id) {
    const db = getDb();
    await db.collection('orders').updateOne(
      { id, status: 'Pending' },
      { $set: { status: 'Cancelled' } }
    );
  }

  async getOpenOrders(userId = null) {
    const db = getDb();
    const query = { status: 'Pending' };
    if (userId) query.userId = userId;
    return db.collection('orders').find(query).sort({ createdAt: -1 }).toArray();
  }

  async getFilledOrders(userId = null) {
    const db = getDb();
    const query = { status: 'Filled' };
    if (userId) query.userId = userId;
    return db.collection('orders').find(query).sort({ filledAt: -1 }).limit(100).toArray();
  }

  getDepth(ticker) {
    const price = this.engine.prices[ticker] || 100;
    const spread = price * 0.002;
    const bids = [], asks = [];
    for (let i = 0; i < 10; i++) {
      bids.push({ price: price - spread * (i + 1) * 0.5, quantity: Math.floor(50 + Math.random() * 500) });
      asks.push({ price: price + spread * (i + 1) * 0.5, quantity: Math.floor(50 + Math.random() * 500) });
    }
    return { bids, asks: asks.reverse(), spread, midPrice: price };
  }
}

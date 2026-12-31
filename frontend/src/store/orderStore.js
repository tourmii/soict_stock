import { create } from 'zustand';
import { api } from '../lib/api';
import { useAuthStore } from './authStore';

export const useOrderStore = create((set, get) => ({
  openOrders: [],  // { id, type, ticker, orderType, quantity, price, status, createdAt }

  addOrder: async (order) => {
    const userId = useAuthStore.getState().user?.id || 'default';
    const saved = await api.placeOrder({ ...order, userId }); // the id comes from the server
    set((s) => ({ openOrders: [saved, ...s.openOrders.filter((o) => o.id !== saved.id)] }));
    return saved;
  },

  cancelOrder: (orderId) => {
    set((s) => ({
      openOrders: s.openOrders.filter((o) => o.id !== orderId),
    }));
    api.cancelOrder(orderId).catch((err) => console.error('Order cancel error:', err));
  },

  loadFromBackend: async () => {
    try {
      const userId = useAuthStore.getState().user?.id || null;
      const data = await api.getOrders(userId);
      if (data?.open) {
        set({
          openOrders: data.open.map((row) => ({
            id: row.id || row._id,
            type: row.type,
            ticker: row.ticker,
            orderType: row.orderType || row.order_type,
            quantity: row.quantity,
            price: row.price,
            limitPrice: row.limitPrice,
            status: row.status,
            createdAt: row.createdAt || row.created_at,
          })),
        });
      }
    } catch (err) {
      console.error('Order load error:', err);
    }
  },

  getOpenOrderCount: () => get().openOrders.filter((o) => o.status === 'Pending').length,
}));

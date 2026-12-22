import { getMarketplaceBuyerOrders, revokeMarketplaceBuyerSession } from './buyer-session.js';
import { escapeHtml } from '../utils/index.js';
import { formatMoney } from '../utils/money.js';

let bound = false;

function renderOrders(container, orders) {
  if (!orders.length) {
    container.innerHTML = '<p class="hint">No Marketplace orders are linked to this guest session yet.</p>';
    return;
  }
  container.innerHTML = orders.map(order => {
    const sellers = (order.sellers || []).map(seller =>
      '<div class="market-buyer-order-seller"><span>' + escapeHtml(seller.seller_name || 'Seller') +
      '</span><span>' + escapeHtml(seller.status || 'Pending') + '</span></div>'
    ).join('');
    const totals = order.currency_mode === 'MULTI'
      ? Object.entries(order.totals_by_currency || {}).map(([currency, amount]) =>
        '<span>' + escapeHtml(currency) + ' ' + escapeHtml(formatMoney(amount, currency)) + '</span>'
      ).join(' · ')
      : escapeHtml(formatMoney(order.total_minor || 0, order.currency || 'ETB'));
    const created = order.created_at ? new Date(order.created_at).toLocaleString() : '';
    return '<article class="market-buyer-order-card">' +
      '<div class="market-buyer-order-heading"><strong>Order ' + escapeHtml(String(order.marketplace_order_id || '').slice(0, 12)) +
      '</strong><span>' + escapeHtml(order.status || 'Pending') + '</span></div>' +
      '<div class="hint">' + escapeHtml(created) + '</div>' +
      '<div class="market-buyer-order-total">' + totals + '</div>' +
      '<div class="market-buyer-order-sellers">' + sellers + '</div>' +
      '</article>';
  }).join('');
}

export function bindMarketplaceBuyerActivity() {
  const loadButton = document.getElementById('marketBuyerActivityLoad');
  const revokeButton = document.getElementById('marketBuyerActivityForget');
  const container = document.getElementById('marketBuyerActivityResults');
  if (!loadButton || !revokeButton || !container || bound) return;
  bound = true;

  loadButton.addEventListener('click', async () => {
    loadButton.disabled = true;
    loadButton.textContent = 'Loading…';
    container.textContent = 'Loading your Marketplace activity…';
    try {
      const result = await getMarketplaceBuyerOrders(20);
      renderOrders(container, result.orders || []);
    } catch (error) {
      container.textContent = error.message || 'Marketplace activity could not be loaded.';
    } finally {
      loadButton.disabled = false;
      loadButton.textContent = 'Refresh my orders';
    }
  });

  revokeButton.addEventListener('click', async () => {
    if (!window.confirm('Revoke this browser’s guest Marketplace session? You will lose My Activity access from this browser. Individual order tracking links are not affected.')) return;
    revokeButton.disabled = true;
    try {
      await revokeMarketplaceBuyerSession();
      container.textContent = 'This browser’s guest session has been revoked. Individual order tracking links remain separate.';
      loadButton.disabled = true;
      revokeButton.textContent = 'Session revoked';
    } catch (error) {
      container.textContent = error.message || 'The guest session could not be revoked.';
      revokeButton.disabled = false;
    }
  });
}

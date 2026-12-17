'use strict';
// Basket: totals always computed from the catalogue price, so edited localStorage cannot change what is charged.
(function () {
  var body = document.getElementById('basket-body');
  var totalEl = document.getElementById('basket-total');
  var empty = document.getElementById('basket-empty');
  var table = document.getElementById('basket-table');
  var checkout = document.getElementById('checkout');
  var msg = document.getElementById('checkout-msg');
  function render() {
    var b = window.getBasket(); var total = 0;
    while (body.firstChild) body.removeChild(body.firstChild);
    b.forEach(function (l) {
      var p = window.findProduct(l.id); var line = p.price * l.qty; total += line;
      var qty = window.el('input', { type: 'number', min: '1', max: '10', value: String(l.qty), 'aria-label': 'Quantity for ' + p.name, 'class': 'qty-input' });
      qty.addEventListener('change', function () {
        var n = parseInt(qty.value, 10); if (!Number.isInteger(n) || n < 1 || n > 10) { qty.value = String(l.qty); return; }
        l.qty = n; window.saveBasket(b); render();
      });
      var rm = window.el('button', { type: 'button', 'class': 'link-btn', text: 'Remove', 'aria-label': 'Remove ' + p.name });
      rm.addEventListener('click', function () { window.saveBasket(b.filter(function (x) { return x.id !== l.id; })); render(); });
      body.appendChild(window.el('tr', {}, [
        window.el('td', { text: p.name }), window.el('td', { text: window.fmtPrice(p.price) }),
        window.el('td', {}, [qty]), window.el('td', { text: window.fmtPrice(line) }), window.el('td', {}, [rm])
      ]));
    });
    totalEl.textContent = window.fmtPrice(total);
    var has = b.length > 0;
    table.hidden = !has; empty.hidden = has; checkout.disabled = !has;
  }
  checkout.addEventListener('click', function () {
    msg.textContent = 'Demonstration only: no order has been placed and no payment details are collected. In production, payment would be handled by a PCI DSS compliant provider’s hosted payment page.';
  });
  render();
})();

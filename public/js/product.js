'use strict';
// Product detail: id is validated against the catalogue whitelist before use.
(function () {
  var id = new URLSearchParams(location.search).get('id') || '';
  var p = window.findProduct(id);
  var root = document.getElementById('product-detail');
  if (!p) {
    root.appendChild(window.el('h1', { text: 'Product not found' }));
    root.appendChild(window.el('p', { text: 'We could not find that product. Please return to the shop and choose again.' }));
    root.appendChild(window.el('a', { 'class': 'btn', href: 'shop.html', text: 'Back to shop' }));
    document.title = 'Product not found | Extreme Sports';
    return;
  }
  document.title = p.name + ' | Extreme Sports';
  var img = window.el('img', { src: 'images/' + p.img, alt: p.alt, width: '800', height: '600' });
  var specs = window.el('ul', { 'class': 'specs' }, p.specs.map(function (s) { return window.el('li', { text: s }); }));
  var qty = window.el('input', { id: 'qty', type: 'number', min: '1', max: '10', value: '1', inputmode: 'numeric' });
  var qtyLabel = window.el('label', { 'for': 'qty', text: 'Quantity' });
  var msg = window.el('p', { 'class': 'status', role: 'status', 'aria-live': 'polite' });
  var add = window.el('button', { 'class': 'btn', type: 'button', text: 'Add to basket' });
  add.addEventListener('click', function () {
    var n = parseInt(qty.value, 10);
    if (!Number.isInteger(n) || n < 1 || n > 10) { msg.textContent = 'Choose a quantity between 1 and 10.'; return; }
    var b = window.getBasket(); var line = b.find(function (l) { return l.id === p.id; });
    if (line) line.qty = Math.min(10, line.qty + n); else b.push({ id: p.id, qty: n });
    window.saveBasket(b); msg.textContent = p.name + ' added to your basket.';
  });
  var info = window.el('div', { 'class': 'detail-info' }, [
    window.el('p', { 'class': 'crumb' }, [window.el('a', { href: p.cat === 'mtb' ? 'shop.html' : 'boards.html', text: p.cat === 'mtb' ? 'Mountain bike gear' : 'Boards' })]),
    window.el('h1', { text: p.name }), window.el('p', { 'class': 'price big', text: window.fmtPrice(p.price) }),
    window.el('p', { text: p.blurb }), specs,
    window.el('div', { 'class': 'buy' }, [qtyLabel, qty, add]), msg,
    window.el('p', { 'class': 'note', text: 'Free UK delivery over £100. 30-day returns on unused items.' })
  ]);
  root.appendChild(window.el('div', { 'class': 'detail-media' }, [img]));
  root.appendChild(info);
})();

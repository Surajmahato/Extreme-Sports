'use strict';
// Listing page: filter by sub-category, search and sort. All output is built with textContent (no innerHTML).
(function () {
  var cat = document.body.getAttribute('data-cat');
  var grid = document.getElementById('product-grid');
  var count = document.getElementById('result-count');
  var search = document.getElementById('search');
  var sortSel = document.getElementById('sort');
  var chips = document.querySelectorAll('[data-filter]');
  var active = 'all';
  function render() {
    var q = (search.value || '').trim().toLowerCase();
    var list = window.PRODUCTS.filter(function (p) {
      return p.cat === cat && (active === 'all' || p.sub === active) && (!q || p.name.toLowerCase().indexOf(q) !== -1);
    });
    var s = sortSel.value;
    if (s === 'low') list.sort(function (a, b) { return a.price - b.price; });
    if (s === 'high') list.sort(function (a, b) { return b.price - a.price; });
    if (s === 'name') list.sort(function (a, b) { return a.name.localeCompare(b.name); });
    while (grid.firstChild) grid.removeChild(grid.firstChild);
    list.forEach(function (p) { grid.appendChild(window.productCard(p)); });
    count.textContent = list.length + (list.length === 1 ? ' product' : ' products');
    if (!list.length) grid.appendChild(window.el('p', { 'class': 'empty', text: 'No products match your search.' }));
  }
  chips.forEach(function (c) {
    c.addEventListener('click', function () {
      active = c.getAttribute('data-filter');
      chips.forEach(function (x) { x.setAttribute('aria-pressed', x === c ? 'true' : 'false'); });
      render();
    });
  });
  search.addEventListener('input', render);
  sortSel.addEventListener('change', render);
  var qs = new URLSearchParams(location.search).get('q');   // reflected value is only ever written via .value
  if (qs) search.value = qs.slice(0, 60);
  render();
})();

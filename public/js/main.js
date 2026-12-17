'use strict';
// Shared behaviour: mobile menu, basket badge, CSRF helper, session-aware nav label.
(function () {
  var btn = document.getElementById('menu-toggle');
  var nav = document.getElementById('site-nav');
  if (btn && nav) {
    btn.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }
  window.getBasket = function () {
    try {
      var raw = JSON.parse(localStorage.getItem('xs_basket') || '[]');
      if (!Array.isArray(raw)) return [];
      return raw.filter(function (l) { return l && typeof l.id === 'string' && window.findProduct(l.id) && Number.isInteger(l.qty) && l.qty >= 1 && l.qty <= 10; })
        .map(function (l) { return { id: l.id, qty: l.qty }; });
    } catch (e) { return []; }
  };
  window.saveBasket = function (b) { try { localStorage.setItem('xs_basket', JSON.stringify(b)); } catch (e) { /* storage unavailable */ } window.updateBadge(); };
  window.updateBadge = function () {
    var n = window.getBasket().reduce(function (s, l) { return s + l.qty; }, 0);
    var el = document.getElementById('basket-count');
    if (el) { el.textContent = String(n); el.setAttribute('aria-label', n + ' items in basket'); }
  };
  window.getCsrf = function () {
    return fetch('/api/csrf', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (j) { return j.token; });
  };
  window.postJson = function (url, data) {
    return window.getCsrf().then(function (t) {
      return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': t }, body: JSON.stringify(data) })
        .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); });
    });
  };
  window.el = function (tag, attrs, children) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === 'text') n.textContent = attrs[k]; else n.setAttribute(k, attrs[k]); });
    (children || []).forEach(function (c) { n.appendChild(c); });
    return n;
  };
  window.productCard = function (p) {
    var a = window.el('a', { href: 'product.html?id=' + encodeURIComponent(p.id), 'class': 'card-link', 'aria-label': p.name + ', ' + window.fmtPrice(p.price) });
    var img = window.el('img', { src: 'images/' + p.img, alt: p.alt, width: '400', height: '300', loading: 'lazy' });
    var body = window.el('div', { 'class': 'card-body' }, [window.el('h3', { text: p.name }), window.el('p', { 'class': 'price', text: window.fmtPrice(p.price) })]);
    var art = window.el('article', { 'class': 'card' }, [img, body]);
    a.appendChild(art);
    return a;
  };
  window.updateBadge();
  document.addEventListener('DOMContentLoaded', window.updateBadge);
})();

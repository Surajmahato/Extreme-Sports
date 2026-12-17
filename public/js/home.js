'use strict';
(function () {
  var ids = ['full-face-helmet', 'mountainboard-terrain', 'back-protector', 'skateboard-street'];
  var host = document.getElementById('featured');
  ids.forEach(function (id) { var p = window.findProduct(id); if (p) host.appendChild(window.productCard(p)); });
})();

'use strict';
// Register and login forms. Server messages are shown with textContent.
(function () {
  var regForm = document.getElementById('register-form');
  var logForm = document.getElementById('login-form');
  var status = document.getElementById('account-status');
  var who = document.getElementById('who');
  var logout = document.getElementById('logout');
  function setErrors(form, errors) {
    form.querySelectorAll('.error').forEach(function (e) { e.textContent = ''; });
    Object.keys(errors || {}).forEach(function (k) { var e = form.querySelector('[data-error-for="' + k + '"]'); if (e) e.textContent = errors[k]; });
  }
  function refresh() {
    fetch('/api/me', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (j) {
      who.textContent = j.loggedIn ? 'Signed in as ' + j.email : 'You are not signed in.';
      logout.hidden = !j.loggedIn;
    });
  }
  regForm.addEventListener('submit', function (ev) {
    ev.preventDefault(); setErrors(regForm, {});
    var email = regForm.email.value.trim(), pw = regForm.password.value;
    var errs = {};
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errs.email = 'Enter a valid email address.';
    if (pw.length < 15) errs.password = 'Password must be at least 15 characters (a passphrase works well).';
    if (Object.keys(errs).length) { setErrors(regForm, errs); return; }
    window.postJson('/api/register', { email: email, password: pw }).then(function (r) {
      if (r.status === 201) { status.textContent = r.body.message; regForm.reset(); } else if (r.body.errors) setErrors(regForm, r.body.errors); else status.textContent = r.body.error || 'Something went wrong.';
    });
  });
  logForm.addEventListener('submit', function (ev) {
    ev.preventDefault(); setErrors(logForm, {});
    window.postJson('/api/login', { email: logForm.email.value.trim(), password: logForm.password.value }).then(function (r) {
      if (r.status === 200) { status.textContent = 'Signed in successfully.'; logForm.reset(); refresh(); } else status.textContent = r.body.error || 'Login failed.';
    });
  });
  logout.addEventListener('click', function () { window.postJson('/api/logout', {}).then(function () { status.textContent = 'You have been signed out.'; refresh(); }); });
  refresh();
})();

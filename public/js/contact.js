'use strict';
// Contact form: client-side validation for usability; the server re-validates everything.
(function () {
  var form = document.getElementById('contact-form');
  var status = document.getElementById('contact-status');
  var counter = document.getElementById('char-count');
  form.message.addEventListener('input', function () { counter.textContent = form.message.value.length + ' / 1000'; });
  function setErrors(errors) {
    form.querySelectorAll('.error').forEach(function (e) { e.textContent = ''; });
    Object.keys(errors).forEach(function (k) { var e = form.querySelector('[data-error-for="' + k + '"]'); if (e) e.textContent = errors[k]; });
  }
  form.addEventListener('submit', function (ev) {
    ev.preventDefault(); status.textContent = '';
    var d = { name: form.name.value.trim(), email: form.email.value.trim(), subject: form.subject.value, message: form.message.value.trim(), consent: form.consent.checked, website: form.website.value };
    var errs = {};
    if (d.name.length < 2) errs.name = 'Enter your name (at least 2 characters).';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) errs.email = 'Enter a valid email address.';
    if (!d.subject) errs.subject = 'Choose a subject.';
    if (d.message.length < 10) errs.message = 'Message must be at least 10 characters.';
    if (!d.consent) errs.consent = 'Please tick the box so we can reply to you.';
    setErrors(errs);
    if (Object.keys(errs).length) { var first = form.querySelector('.error:not(:empty)'); if (first) first.parentElement.querySelector('input,select,textarea').focus(); return; }
    window.postJson('/api/contact', d).then(function (r) {
      if (r.status === 201 || r.status === 200) { status.textContent = 'Thank you. Your message has been sent and we will reply within two working days.'; form.reset(); counter.textContent = '0 / 1000'; }
      else if (r.body.errors) setErrors(r.body.errors); else status.textContent = r.body.error || 'Something went wrong. Please try again.';
    });
  });
})();

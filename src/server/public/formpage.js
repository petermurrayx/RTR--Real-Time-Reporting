// Prevent double-submission on a slow connection or an over-eager tap —
// this is the only client-side JS the Form Page needs. Validation itself
// is handled by native HTML5 `required`, with the server as the real
// source of truth (see src/server/validateSubmission.js); the form works
// fine with JS disabled, this just improves it.
document.querySelectorAll('form').forEach((form) => {
  form.addEventListener('submit', () => {
    const btn = form.querySelector('button[type="submit"]');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Submitting…';
    }
  });
});

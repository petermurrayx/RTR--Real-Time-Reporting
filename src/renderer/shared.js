// Shared helpers for the admin screens. Loaded first, plain global
// functions — no bundler/module system, screens/*.js and app.js just use
// these directly (see index.html for load order).

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

// Turns a raw DB error into something readable for the two constraint
// types the admin will actually hit; anything else is shown as-is.
function friendlyErrorMessage(err) {
  if (err.message.includes('FOREIGN KEY')) {
    return 'Cannot delete: this item is still in use elsewhere (e.g. attached to a form or has recorded submissions).';
  }
  if (err.message.includes('UNIQUE')) {
    return 'That entry already exists.';
  }
  return err.message;
}

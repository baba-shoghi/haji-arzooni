// okala.com: hand the user's login token to the extension.
// Okala keeps it in localStorage (tokenMS / token) and refreshes it itself while the site
// is open; cookies alone proved unreliable, so we read it straight from the page's storage.
(() => {
  if (window !== window.top) return;
  let last = '';
  function push() {
    try {
      const token = localStorage.getItem('tokenMS') || localStorage.getItem('token');
      if (!token || token === 'null') {
        if (last !== '∅') chrome.runtime.sendMessage({ type: 'okalaSeen' }).catch(() => {});
        last = '∅';
        return;
      }
      if (token === last) return;
      last = token;
      chrome.runtime.sendMessage({ type: 'setOkalaToken', token }).catch(() => {});
    } catch {
      /* storage blocked */
    }
  }
  push();
  setInterval(push, 15000); // the site refreshes the token periodically
})();

// WHAT HE TYPED → WHERE TO GO. Pure, so it can be tested without a window.
//
// This used to live inside the chrome's submit handler, where exactly one address box could
// reach it. The split gave him a second box ("when you do split you don't have a URL box for
// the other tabs") and a rule duplicated into two boxes is a rule that drifts between them —
// so the decision moved to main, the boxes post raw text, and there is one answer for both.
//
// It is also the only piece of the address bar that was ever logic rather than plumbing, and it
// had no test at all while it sat in JSX.

/**
 * @param {string} input   whatever he typed
 * @returns {string|null}  a url to load, or null when there is nothing to do
 */
function toUrl(input) {
  const text = String(input == null ? "" : input).trim();
  if (!text) return null;

  // Already addressed — including file:, about:, chrome:, localhost with a scheme. Left alone:
  // guessing at a url that already says what it is can only make it worse.
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return text;

  // about:blank and mailto: carry no slashes and are still addresses, not searches.
  if (/^(about|mailto|data|chrome|file|view-source):/i.test(text)) return text;

  // A SPACE MEANS HE IS TALKING, NOT ADDRESSING. Domains have no spaces, so this is the one
  // signal that never needs a guess.
  if (/\s/.test(text)) return search(text);

  // localhost and bare ports are addresses even though they carry no dot — the most common
  // thing typed in this browser, and it used to be searched for instead of opened.
  if (/^localhost(:\d+)?(\/|$)/i.test(text)) return `http://${text}`;
  if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/|$)/.test(text)) return `http://${text}`;
  if (/^:\d+(\/|$)/.test(text)) return `http://localhost${text}`;

  // A dot with something either side is a host. A trailing dot or a leading one is not — "etc."
  // and ".bashrc" are words he is looking for.
  if (/^[^./\s][^/\s]*\.[a-z0-9-]{2,}(:\d+)?([/?#]|$)/i.test(text)) return `https://${text}`;

  return search(text);
}

const search = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;

module.exports = { toUrl, search };

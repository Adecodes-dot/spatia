/* ==========================================================================
   SPATIA — read one product from a store page
   --------------------------------------------------------------------------
   The user pastes a product link; we fetch that single page and read the
   schema.org Product data the store publishes for search engines. Shared by
   the local dev server (server.mjs) and the Cloudflare Worker (worker.js).

   Stores are free to refuse automated requests. When they do, the app falls
   back to typing the details in — it never invents a price or a size.
   ========================================================================== */

import { parseLength } from '../src/core/units.js';

const MAX_HTML = 3_000_000;
const TO_MM = { MMT: 1, CMT: 10, MTR: 1000, INH: 25.4, FOT: 304.8, mm: 1, cm: 10, m: 1000, in: 25.4 };

/**
 * @param {string} html
 * @param {string} url
 * @returns {{name: string|null, price: number|null, currency: string|null, image: string|null,
 *   brand: string|null, w: number|null, d: number|null, h: number|null, url: string, store: string}}
 */
export function parseProduct(html, url) {
  const product = jsonLdNodes(html).find((n) => [].concat(n['@type'] || []).includes('Product')) || {};
  const offer = [].concat(product.offers || [])[0] || {};
  const meta = (prop) => {
    const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*>`, 'i'));
    const c = m && m[0].match(/content=["']([^"']*)["']/i);
    return c ? decodeEntities(c[1]) : null;
  };
  const image = [].concat(product.image || [])[0];
  const num = (v) => (isFinite(parseFloat(v)) ? parseFloat(v) : null);
  // A size is only used when the page states its unit — a bare "81" could be anything.
  const mm = (q) => {
    if (q && typeof q === 'object') {
      const value = num(q.value);
      const factor = TO_MM[q.unitCode || q.unitText];
      return value != null && factor ? Math.round(value * factor) : null;
    }
    return typeof q === 'string' && !/^\s*-?[\d.]+\s*$/.test(q) ? parseLength(q) : null;
  };

  const price = num(offer.price ?? offer.lowPrice ?? meta('product:price:amount'));

  return {
    // A page title alone does not make a product: category and error pages have those too.
    name: text(product.name) || (price != null ? meta('og:title') : null),
    price,
    currency: text(offer.priceCurrency) || meta('product:price:currency'),
    image: httpUrl(typeof image === 'object' && image ? image.url || image.contentUrl : image, url) || httpUrl(meta('og:image'), url),
    brand: text(typeof product.brand === 'object' && product.brand ? product.brand.name : product.brand),
    w: mm(product.width), d: mm(product.depth), h: mm(product.height),
    url,
    store: new URL(url).hostname.replace(/^www\./, ''),
  };
}

function jsonLdNodes(html) {
  const out = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(re)) {
    try {
      const walk = (n) => {
        if (Array.isArray(n)) n.forEach(walk);
        else if (n && typeof n === 'object') { out.push(n); if (n['@graph']) walk(n['@graph']); }
      };
      walk(JSON.parse(m[1]));
    } catch { /* a store's malformed block is not our error */ }
  }
  return out;
}

const text = (v) => (typeof v === 'string' && v.trim() ? decodeEntities(v.trim()).slice(0, 200) : null);
const decodeEntities = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

function httpUrl(value, base) {
  if (typeof value !== 'string' || !value) return null;
  try {
    const u = new URL(value, base);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch { return null; }
}

/**
 * Only public http(s) pages. Throws with a message fit to show the user.
 * shortcut: checks the hostname, not what it resolves to — fine on Cloudflare
 * (no private network to reach); add a DNS check before exposing server.mjs
 * on anything but localhost.
 */
export function safeUrl(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { throw new Error('That is not a web address.'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Only http and https links work.');
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const priv = h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') ||
    !h.includes('.') || h.includes(':') ||
    /^(0|10|127)\./.test(h) || /^169\.254\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h);
  if (priv) throw new Error('That address is not a public store page.');
  return u.href;
}

/** @returns {Promise<{status: number, json: Object}>} */
export async function productResponse(raw, fetchImpl = fetch) {
  try {
    let url = safeUrl(raw);
    let res;
    // Redirects are followed by hand so every hop is re-checked.
    for (let hop = 0; hop < 4; hop++) {
      res = await fetchImpl(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(9000),
        headers: { 'user-agent': 'SpatiaLinkPreview/1.0', accept: 'text/html,application/xhtml+xml' },
      });
      const next = res.status >= 300 && res.status < 400 && res.headers.get('location');
      if (!next) break;
      url = safeUrl(new URL(next, url).href);
    }
    if (!res.ok) return { status: 502, json: { error: `The store refused the request (${res.status}). Type the details in instead.` } };
    const product = parseProduct((await res.text()).slice(0, MAX_HTML), url);
    if (!product.name) return { status: 422, json: { error: 'No product details found on that page. Type them in instead.' } };
    return { status: 200, json: product };
  } catch (err) {
    const timeout = err && err.name === 'TimeoutError';
    return { status: 400, json: { error: timeout ? 'The store took too long to answer.' : String(err.message || err) } };
  }
}

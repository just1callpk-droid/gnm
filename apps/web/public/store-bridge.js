(function () {
  'use strict';

  var config = window.__GNM_STORE_CONFIG__ || {};
  var apiUrl = config.apiUrl || 'http://localhost:4000/api/v1';
  var storefrontDomain = config.storefrontDomain || window.location.hostname;
  var cartKey = 'gnm-cart-v1';
  var busy = false;

  function brandText(value) {
    return value
      .replace(/FNP\s+Logo/gi, 'GNM Logo')
      .replace(/Ferns\s+(?:n|N|&)\s+Petals/gi, 'giftsnmoments')
      .replace(/\bFNP\.ae\b/gi, 'giftsnmoments')
      .replace(/\bFNP\s+(?:UAE|AE)\b/gi, 'giftsnmoments UAE')
      .replace(/\bFNP\b/g, 'giftsnmoments');
  }

  function applyBranding(root) {
    var scope = root && root.nodeType === Node.ELEMENT_NODE ? root : document;
    scope.querySelectorAll('img').forEach(function (image) {
      var source = image.getAttribute('src') || '';
      var alt = image.getAttribute('alt') || '';
      if (/\/(?:reference-assets\/)?(?:logo\.avif|pwa_logo\.png)$/i.test(source) || /FNP\s+Logo/i.test(alt)) {
        image.setAttribute('src', '/gnm-logo.png');
        image.setAttribute('alt', 'GNM Logo');
      }
    });
    scope.querySelectorAll('[id="fnp-logo"]').forEach(function (node) {
      node.id = 'gnm-logo';
    });
    scope.querySelectorAll('[aria-label], [title], [alt]').forEach(function (node) {
      ['aria-label', 'title', 'alt'].forEach(function (attribute) {
        var value = node.getAttribute(attribute);
        if (value) node.setAttribute(attribute, brandText(value));
      });
    });
    var walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    var textNode;
    while ((textNode = walker.nextNode())) {
      var parent = textNode.parentElement;
      if (!parent || /^(SCRIPT|STYLE|NOSCRIPT)$/i.test(parent.tagName)) continue;
      var current = textNode.nodeValue || '';
      var next = brandText(current);
      if (next !== current) textNode.nodeValue = next;
    }
    document.title = brandText(document.title);
  }

  applyBranding(document.documentElement);
  new MutationObserver(function (mutations) {
    mutations.forEach(function (mutation) {
      mutation.addedNodes.forEach(function (node) {
        if (node.nodeType === Node.ELEMENT_NODE) applyBranding(node);
        if (node.nodeType === Node.TEXT_NODE && node.parentElement) applyBranding(node.parentElement);
      });
    });
  }).observe(document.documentElement, { childList: true, subtree: true });

  function readCart() {
    try {
      return JSON.parse(window.localStorage.getItem(cartKey) || 'null');
    } catch (_) {
      window.localStorage.removeItem(cartKey);
      return null;
    }
  }

  async function request(path, options, token) {
    var response = await fetch(apiUrl + path, {
      method: (options && options.method) || 'GET',
      body: options && options.body,
      headers: {
        'content-type': 'application/json',
        'x-storefront-domain': storefrontDomain,
        ...(token ? { 'x-cart-token': token } : {}),
      },
    });
    var payload = await response.json();
    if (!response.ok || !payload.data) {
      throw new Error((payload.error && payload.error.message) || 'Store request failed');
    }
    return payload.data;
  }

  async function ensureCart(currency) {
    var current = readCart();
    if (current && current.currency === currency) return current;
    var created = await request('/storefront/carts', {
      method: 'POST',
      body: JSON.stringify({ currency: currency, marketCode: 'UAE' }),
    });
    var cart = { id: created.id, token: created.token, currency: created.currency };
    window.localStorage.setItem(cartKey, JSON.stringify(cart));
    return cart;
  }

  function productSlug() {
    var match = window.location.pathname.match(/^\/(?:ar\/)?gift\/([^/]+?)(?:\.html)?\/?$/);
    return match ? decodeURIComponent(match[1]) : null;
  }

  function quantity() {
    var field = document.querySelector('input[type="number"], select[name*="quantity" i], select[id*="quantity" i]');
    var value = field ? Number(field.value) : 1;
    return Number.isInteger(value) && value > 0 ? value : 1;
  }

  function personalization(fields) {
    var values = {};
    (fields || []).forEach(function (field) {
      var key = field.key;
      var input = document.querySelector('[name="' + CSS.escape(key) + '"], [id="' + CSS.escape(key) + '"]');
      if (input && typeof input.value === 'string') values[key] = input.value.trim();
    });
    return values;
  }

  async function addCurrentProduct(goToCheckout, button) {
    var slug = productSlug();
    if (!slug || busy) return;
    busy = true;
    var original = button.textContent;
    button.disabled = true;
    button.textContent = 'Adding…';
    try {
      var product = await request('/storefront/products/' + encodeURIComponent(slug));
      var variant = product.variants && product.variants[0];
      if (!variant) throw new Error('This product has no available variant');
      var cart = await ensureCart(variant.price.currency);
      await request('/storefront/carts/' + encodeURIComponent(cart.id) + '/lines', {
        method: 'POST',
        body: JSON.stringify({
          productId: product.id,
          variantSku: variant.sku,
          quantity: quantity(),
          personalization: personalization(product.personalizationFields),
        }),
      }, cart.token);
      window.location.href = goToCheckout ? '/checkout' : '/cart';
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Unable to add this product');
      button.disabled = false;
      button.textContent = original;
      busy = false;
    }
  }

  document.addEventListener('click', function (event) {
    var target = event.target instanceof Element ? event.target.closest('button, a') : null;
    if (!target) return;
    var label = (target.textContent || target.getAttribute('aria-label') || '').trim().toLowerCase();
    if (label.includes('add to cart') || label === 'buy now' || label.includes('buy it now')) {
      event.preventDefault();
      void addCurrentProduct(label.includes('buy'), target);
      return;
    }
    if (label === 'cart' || label.includes('shopping cart') || target.getAttribute('href') === '/cart') {
      event.preventDefault();
      window.location.href = '/cart';
    }
  }, true);
}());

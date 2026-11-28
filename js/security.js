// js/security.js - HTML Sanitization & Safe Media URL Utilities
(function (window) {
  'use strict';

  // HTML Sanitization against Stored & Reflected XSS Attacks
  function sanitize(input) {
    if (input === null || input === undefined) return '';
    const map = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    };
    return String(input).replace(/[&<>"']/g, (match) => map[match]);
  }

  // Validate image/media URLs to allow only safe https://, local /assets/, or safe base64 images
  function safeImageUrl(url, fallback = '/assets/acc_logo.webp') {
    const u = String(url || '').trim();
    if (!u) return fallback;
    if (/^https:\/\//i.test(u)) return u;
    if (/^\/?assets\/[a-z0-9_./-]+$/i.test(u) && !u.includes('..')) return u;
    if (/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(u)) return u;
    return fallback;
  }

  // Validate CSS color hex strings before interpolating into inline styles
  function safeColor(color, fallback = '#0284c7') {
    const c = String(color || '').trim();
    if (/^#[0-9a-f]{3,8}$/i.test(c)) return c;
    return fallback;
  }

  const Security = {
    sanitize: sanitize,
    esc: sanitize,
    safeImageUrl: safeImageUrl,
    safeColor: safeColor
  };

  window.Security = Security;
  window.esc = sanitize;
  window.safeImageUrl = safeImageUrl;
  window.safeColor = safeColor;
})(window);

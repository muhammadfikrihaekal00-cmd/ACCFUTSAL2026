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

  const Security = {
    sanitize: sanitize,
    esc: sanitize,
    safeImageUrl: safeImageUrl
  };

  window.Security = Security;
  window.esc = sanitize;
  window.safeImageUrl = safeImageUrl;
})(window);

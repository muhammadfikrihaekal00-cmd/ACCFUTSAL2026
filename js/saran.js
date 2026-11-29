// js/saran.js - Pengiriman Kotak Saran Pengunjung ACC 2026 (CSP-safe external handler)
(function (window, document) {
  'use strict';

  var COOLDOWN_MS = 60000;
  var STORAGE_KEY = 'acc_saran_last';

  function initSuggestionForm() {
    var form = document.getElementById('saranForm');
    if (!form || form.dataset.saranBound === '1') return;
    form.dataset.saranBound = '1';

    var statusEl = document.getElementById('saranStatus');
    var submitBtn = form.querySelector('button[type="submit"]');

    function say(state, text) {
      if (!statusEl) return;
      statusEl.dataset.state = state;
      statusEl.textContent = text;
    }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var data = new FormData(form);

      // Jebakan bot (honeypot): terisi berarti bot. Pura-pura sukses, jangan kirim ke DB.
      if (data.get('website')) {
        say('ok', 'Terima kasih, saranmu sudah terkirim.');
        form.reset();
        return;
      }

      var category = String(data.get('kategori') || '').trim();
      var message = String(data.get('pesan') || '').trim();
      var author = String(data.get('nama') || '').trim();

      if (!category) {
        say('error', 'Pilih topik saran terlebih dahulu.');
        var catEl = document.getElementById('saranKategori');
        if (catEl && catEl.focus) catEl.focus();
        return;
      }
      if (message.length < 10) {
        say('error', 'Saran terlalu pendek. Tulis minimal 10 karakter.');
        var msgEl = document.getElementById('saranPesan');
        if (msgEl && msgEl.focus) msgEl.focus();
        return;
      }
      if (message.length > 500) {
        say('error', 'Saran terlalu panjang. Maksimal 500 karakter.');
        var msgOverEl = document.getElementById('saranPesan');
        if (msgOverEl && msgOverEl.focus) msgOverEl.focus();
        return;
      }

      // Jeda pengiriman klien untuk kenyamanan & kurangi klik berulang
      try {
        var lastTs = Number(localStorage.getItem(STORAGE_KEY) || 0);
        if (lastTs > 0 && (Date.now() - lastTs) < COOLDOWN_MS) {
          say('error', 'Tunggu sebentar sebelum mengirim saran lagi.');
          return;
        }
      } catch (_) { }

      if (!window.SupabaseService || typeof window.SupabaseService.submitSuggestion !== 'function') {
        say('error', 'Layanan pengiriman belum siap. Coba muat ulang halaman.');
        return;
      }

      if (submitBtn) submitBtn.disabled = true;
      say('', 'Mengirim...');

      var result = await window.SupabaseService.submitSuggestion({
        category: category.slice(0, 60),
        message: message.slice(0, 500),
        author: author.slice(0, 60)
      });

      if (submitBtn) submitBtn.disabled = false;

      if (!result || !result.ok) {
        say('error', 'Saran belum terkirim. Periksa koneksi lalu coba lagi.');
        return;
      }

      try {
        localStorage.setItem(STORAGE_KEY, String(Date.now()));
      } catch (_) { }

      say('ok', 'Terima kasih, saranmu sudah terkirim.');
      form.reset();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSuggestionForm);
  } else {
    initSuggestionForm();
  }

  window.ACC_InitSuggestionForm = initSuggestionForm;
})(window, document);

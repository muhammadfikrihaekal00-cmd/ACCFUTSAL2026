// js/saran.js - Kotak Saran Pengunjung ACC 2026 & Notifikasi Penawaran Awal
(function (window, document) {
  'use strict';

  var COOLDOWN_MS = 60000;
  var STORAGE_KEY = 'acc_saran_last';
  var PROMPT_DISMISSED_KEY = 'acc_saran_prompt_dismissed';

  function dismissPromo(persistSession) {
    var notif = document.getElementById('saranPromoNotif');
    if (notif) {
      notif.classList.remove('is-visible');
      window.setTimeout(function () {
        if (!notif.classList.contains('is-visible')) {
          notif.hidden = true;
        }
      }, 280);
    }
    if (persistSession) {
      try {
        sessionStorage.setItem(PROMPT_DISMISSED_KEY, '1');
      } catch (_) { }
    }
  }

  function jumpToSuggestionBox() {
    dismissPromo(true);

    if (window.app && window.app.currentTab !== 'home' && typeof window.app.switchTab === 'function') {
      window.app.switchTab('home');
    }

    var performScroll = function () {
      var target = document.getElementById('homeSaranSection');
      if (!target) return;
      var reduceMotion = false;
      try {
        reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      } catch (_) { }

      if (typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
      }
      target.classList.add('is-highlighted');
      window.setTimeout(function () {
        target.classList.remove('is-highlighted');
      }, 1800);

      var focusTarget = document.getElementById('saranKategori') || document.getElementById('saranPesan');
      if (focusTarget && typeof focusTarget.focus === 'function') {
        try {
          focusTarget.focus({ preventScroll: true });
        } catch (_) {
          focusTarget.focus();
        }
      }
    };

    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(function () {
        window.setTimeout(performScroll, 60);
      });
    } else {
      window.setTimeout(performScroll, 60);
    }
  }

  function initSuggestionPromo() {
    var notif = document.getElementById('saranPromoNotif');
    if (!notif || notif.dataset.promoBound === '1') return;
    notif.dataset.promoBound = '1';

    var jumpBtn = document.getElementById('saranPromoJumpBtn');
    var closeBtn = document.getElementById('saranPromoCloseBtn');

    if (jumpBtn) {
      jumpBtn.addEventListener('click', jumpToSuggestionBox);
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        dismissPromo(true);
      });
    }

    // Jika kotak saran sudah muncul di layar pengguna, tutup notif penawaran otomatis
    var saranEl = document.getElementById('homeSaranSection');
    if (saranEl && typeof window.IntersectionObserver === 'function') {
      try {
        var io = new window.IntersectionObserver(function (entries) {
          for (var i = 0; i < entries.length; i++) {
            if (entries[i].isIntersecting) {
              dismissPromo(true);
              io.disconnect();
              break;
            }
          }
        }, { threshold: 0.2 });
        io.observe(saranEl);
      } catch (_) { }
    }

    var alreadyDismissed = false;
    try {
      alreadyDismissed = sessionStorage.getItem(PROMPT_DISMISSED_KEY) === '1';
    } catch (_) { }
    if (alreadyDismissed) return;

    // Tampilkan penawaran dengan jeda halus setelah aplikasi / tautan baru dibuka
    window.setTimeout(function () {
      var stillDismissed = false;
      try {
        stillDismissed = sessionStorage.getItem(PROMPT_DISMISSED_KEY) === '1';
      } catch (_) { }
      if (stillDismissed) return;

      // Jangan mengganggu bila modal editor / detail sedang terbuka
      if (document.querySelector && document.querySelector('.modal-overlay.active')) return;

      notif.hidden = false;
      var showNow = function () {
        notif.classList.add('is-visible');
      };
      if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(showNow);
      } else {
        showNow();
      }

      // Auto-hide sopan setelah 18 detik jika tidak disentuh
      window.setTimeout(function () {
        if (notif.classList.contains('is-visible')) {
          dismissPromo(false);
        }
      }, 18000);
    }, 1200);
  }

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

      dismissPromo(true);
      say('ok', 'Terima kasih, saranmu sudah terkirim.');
      form.reset();
    });
  }

  function bootSaran() {
    initSuggestionForm();
    initSuggestionPromo();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootSaran);
  } else {
    bootSaran();
  }

  window.ACC_InitSuggestionForm = initSuggestionForm;
  window.ACC_JumpToSuggestionBox = jumpToSuggestionBox;
})(window, document);

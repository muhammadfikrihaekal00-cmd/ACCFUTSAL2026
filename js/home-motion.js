/* js/home-motion.js
 * Motion + GSAP/ScrollTrigger + Lenis khusus tab Beranda.
 * - Tidak memuat apa pun jika prefers-reduced-motion atau Save-Data.
 * - Motion (hemat): count-up statistik + hero memudar saat di-scroll.
 * - GSAP + Lenis: hanya desktop (mouse, >= 981px).
 * Library dimuat malas dari /vendor/ (CSP: script-src 'self').
 */
(function () {
  "use strict";

  var V = {
    motion: "/vendor/motion-14.14.0.min.js",
    gsap: "/vendor/gsap-3.15.0.min.js",
    st: "/vendor/ScrollTrigger-3.15.0.min.js",
    lenis: "/vendor/lenis-1.3.27.min.js",
    lenisCss: "/vendor/lenis-1.3.27.css"
  };
  var HEADER_OFFSET = 88; // tinggi header desktop

  var mqReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  var mqFull = window.matchMedia("(min-width: 981px) and (hover: hover) and (pointer: fine)");

  var state = { active: false, token: 0, lenis: null, cleanups: [] };
  var loading = {};

  function saveData() {
    var c = navigator.connection;
    return !!(c && c.saveData);
  }

  function useReducedMotion() {
    return mqReduce.matches || saveData();
  }

  function homeIsActive() {
    var p = document.getElementById("pane-home");
    return !!(p && p.classList.contains("active"));
  }

  function loadScript(src) {
    if (!loading[src]) {
      loading[src] = new Promise(function (resolve, reject) {
        var s = document.createElement("script");
        s.src = src;
        s.onload = resolve;
        s.onerror = function () {
          delete loading[src];
          reject(new Error("Gagal memuat " + src));
        };
        document.head.appendChild(s);
      });
    }
    return loading[src];
  }

  function loadCss(href) {
    if (document.querySelector("link[data-home-motion]")) return;
    var l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = href;
    l.setAttribute("data-home-motion", "");
    document.head.appendChild(l);
  }

  function whenIdle(fn) {
    if ("requestIdleCallback" in window) window.requestIdleCallback(fn, { timeout: 1500 });
    else setTimeout(fn, 400);
  }

  // ---------- CosmicReveal: scroll-reveal ringan (transform & opacity saja) ----------
  function cosmicReveal(triggerEl, itemSelector, opts) {
    var M = window.Motion;
    if (!M || !triggerEl || useReducedMotion()) return;
    opts = opts || {};
    var y = typeof opts.y === "number" ? opts.y : 20;
    var staggerMs = typeof opts.staggerMs === "number" ? opts.staggerMs : 70;
    var duration = typeof opts.duration === "number" ? opts.duration : 0.46;

    var rawItems = itemSelector
      ? Array.prototype.slice.call(triggerEl.querySelectorAll(itemSelector))
      : [triggerEl];
    var items = rawItems.filter(function (el) {
      return el && !el.classList.contains("scroll-reveal")
        && el.dataset.cosmicRevealed !== "1"
        && el.dataset.cosmicPending !== "1";
    });
    if (!items.length) return;

    // Jangan sembunyikan bagian yang sudah terlewati di atas viewport
    var rect = triggerEl.getBoundingClientRect();
    if (rect.bottom < 0) {
      items.forEach(function (el) { el.dataset.cosmicRevealed = "1"; });
      return;
    }

    var activeAnims = [];
    var revealed = false;

    items.forEach(function (el) {
      el.dataset.cosmicPending = "1";
      el.style.opacity = "0";
      el.style.transform = "translate3d(0, " + y + "px, 0)";
      el.style.willChange = "transform, opacity";
    });

    function clearEl(el, markDone) {
      delete el.dataset.cosmicPending;
      if (markDone) el.dataset.cosmicRevealed = "1";
      el.style.opacity = "";
      el.style.transform = "";
      el.style.willChange = "";
    }

    var stop = M.inView(triggerEl, function () {
      if (revealed) return;
      revealed = true;
      stop();

      items.forEach(function (el, idx) {
        var anim = M.animate(
          el,
          {
            opacity: [0, 1],
            transform: ["translate3d(0, " + y + "px, 0)", "translate3d(0, 0, 0)"]
          },
          {
            duration: duration,
            delay: (idx * staggerMs) / 1000,
            ease: [0.22, 1, 0.36, 1]
          }
        );
        activeAnims.push(anim);
        var donePromise = anim && (anim.finished || anim);
        if (donePromise && typeof donePromise.then === "function") {
          donePromise.then(function () { clearEl(el, true); }, function () { clearEl(el, true); });
        } else {
          setTimeout(function () { clearEl(el, true); }, Math.round(duration * 1000 + idx * staggerMs + 60));
        }
      });
    }, { amount: "some" });

    state.cleanups.push(function () {
      stop();
      activeAnims.forEach(function (a) {
        try { if (a && typeof a.cancel === "function") a.cancel(); } catch (e) { /* abaikan */ }
      });
      items.forEach(function (el) { clearEl(el, false); });
    });
  }

  function observeCosmic(container, itemSelector, opts) {
    if (!container || useReducedMotion()) return;
    cosmicReveal(container, itemSelector, opts);
    if (typeof MutationObserver === "undefined") return;
    var obs = new MutationObserver(function () {
      cosmicReveal(container, itemSelector, opts);
    });
    obs.observe(container, { childList: true });
    state.cleanups.push(function () { obs.disconnect(); });
  }

  // ---------- Tingkat HEMAT: Motion ----------
  function startLite() {
    var M = window.Motion;
    var pane = document.getElementById("pane-home");
    if (!M || !pane || useReducedMotion()) return;

    // 1) CosmicReveal pada section & kartu di bawah Hero (once: true, amount: "some")
    var statsGrid = pane.querySelector("#homeStatsShowcase .hero-quick-stats");
    if (statsGrid) cosmicReveal(statsGrid, ".stat-pill", { y: 20, staggerMs: 70 });

    var champsContainer = document.getElementById("homeChampionsContainer");
    if (champsContainer) observeCosmic(champsContainer, ".hc-podium > .hc-step", { y: 20, staggerMs: 75 });

    var momentsWrap = pane.querySelector("#accMomentsContainer .moments-carousel-wrapper");
    if (momentsWrap) cosmicReveal(momentsWrap, null, { y: 20, staggerMs: 0 });

    var mvpTrack = document.getElementById("mvpCarouselTrack");
    if (mvpTrack) observeCosmic(mvpTrack, ".mvp-carousel-slide", { y: 20, staggerMs: 70 });

    var sponsorsWrap = pane.querySelector("#sponsorsShowcaseBar .sponsors-dual-tier-container");
    if (sponsorsWrap) cosmicReveal(sponsorsWrap, null, { y: 20, staggerMs: 0 });

    var saranForm = pane.querySelector("#homeSaranSection .saran-form");
    if (saranForm) cosmicReveal(saranForm, null, { y: 20, staggerMs: 0 });

    var footerContent = document.getElementById("homeFooterContent");
    if (footerContent) observeCosmic(footerContent, ".home-footer-main > *", { y: 20, staggerMs: 65 });

    // 2) Count-up angka statistik, sekali saat slide terlihat
    pane.querySelectorAll("#homeStatsShowcase .stat-val").forEach(function (el) {
      var end = parseInt(el.textContent, 10);
      if (!isFinite(end) || end <= 0) return;
      var done = false;
      var stop = M.inView(el, function () {
        if (done) return;
        done = true;
        M.animate(0, end, {
          duration: 1.1,
          ease: "easeOut",
          onUpdate: function (v) { el.textContent = String(Math.round(v)); }
        });
      }, { amount: 0.6 });
      state.cleanups.push(function () {
        stop();
        el.textContent = String(end);
      });
    });

    // 3) Hero memudar saat di-scroll (GPU jika ScrollTimeline didukung)
    var hero = document.getElementById("homeHeroFullscreen");
    var stack = hero && hero.querySelector(".hero-identity-stack");
    if (stack && (mqFull.matches || window.ScrollTimeline)) {
      var anim = M.animate(
        stack,
        {
          opacity: [1, 0.2],
          transform: ["translateY(0px) scale(1)", "translateY(-40px) scale(0.97)"]
        },
        { ease: "linear" }
      );
      var stopScroll = M.scroll(anim, { target: hero, offset: ["start start", "end start"] });
      state.cleanups.push(function () {
        stopScroll();
        anim.cancel();
      });
    }
  }

  // ---------- Tingkat PENUH: Lenis + GSAP ScrollTrigger (desktop) ----------
  function startFull(token) {
    return loadScript(V.gsap)
      .then(function () { return loadScript(V.st); })
      .then(function () { return loadScript(V.lenis); })
      .then(function () {
        var LenisCtor = window.Lenis && (window.Lenis.default || window.Lenis);
        if (token !== state.token || !window.gsap || !window.ScrollTrigger || !LenisCtor) return;

        var gsap = window.gsap;
        var ScrollTrigger = window.ScrollTrigger;
        var root = document.documentElement;
        var pane = document.getElementById("pane-home");
        if (!pane) return;

        loadCss(V.lenisCss);
        gsap.registerPlugin(ScrollTrigger);
        root.classList.add("home-lenis");

        // Modal punya scroll sendiri, jangan dibajak Lenis
        document.querySelectorAll(".modal-overlay").forEach(function (m) {
          m.setAttribute("data-lenis-prevent", "");
        });

        // Lenis digerakkan oleh ticker GSAP agar sinkron dengan ScrollTrigger
        var lenis = new LenisCtor({ lerp: 0.1, smoothWheel: true });
        state.lenis = lenis;
        lenis.on("scroll", ScrollTrigger.update);
        var tick = function (t) { lenis.raf(t * 1000); };
        gsap.ticker.add(tick);
        gsap.ticker.lagSmoothing(0);

        var ctx = gsap.context(function () {
          // Header tiap slide: kicker lalu judul masuk bertahap
          gsap.utils.toArray("#pane-home .slide-section-header").forEach(function (head) {
            gsap.from(head.children, {
              y: 24, opacity: 0, duration: 0.7, ease: "power3.out", stagger: 0.12,
              clearProps: "opacity,transform",
              scrollTrigger: { trigger: head, start: "top 85%", once: true }
            });
          });

          // Parallax halus emblem hero
          var emblem = document.querySelector("#homeHeroFullscreen .hero-emblem-wrap");
          if (emblem) {
            gsap.to(emblem, {
              yPercent: -10, ease: "none",
              scrollTrigger: { trigger: "#homeHeroFullscreen", start: "top top", end: "bottom top", scrub: 0.6 }
            });
          }
        }, pane);

        state.cleanups.push(function () {
          ctx.revert();
          gsap.ticker.remove(tick);
          gsap.ticker.lagSmoothing(500, 33); // kembalikan default GSAP
          lenis.destroy();
          state.lenis = null;
          root.classList.remove("home-lenis");
        });
      });
  }

  // ---------- Siklus hidup ----------
  function enter() {
    if (state.active || useReducedMotion()) return;
    state.active = true;
    var token = ++state.token;
    whenIdle(function () {
      if (token !== state.token) return;
      loadScript(V.motion)
        .then(function () {
          if (token !== state.token) return;
          startLite();
          if (mqFull.matches) return startFull(token);
        })
        .catch(function (e) { console.warn("HomeMotion:", e); });
    });
  }

  function leave() {
    if (!state.active) return;
    state.active = false;
    state.token++;
    state.cleanups.splice(0).forEach(function (fn) {
      try { fn(); } catch (e) { /* abaikan */ }
    });
  }

  function restart() {
    leave();
    if (homeIsActive()) enter();
  }

  // Dipakai app.js: gulir lewat Lenis agar tiap slide berhenti tepat di tengah tampilan desktop
  function scrollToEl(el) {
    if (!state.lenis || !el) return false;
    var visibleH = Math.max(0, window.innerHeight - HEADER_OFFSET);
    var elH = el.getBoundingClientRect().height;
    var extra = (el.id !== "homeHeroFullscreen" && elH < visibleH)
      ? Math.round((visibleH - elH) / 2)
      : 0;
    var sp = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    var neededOffset = (HEADER_OFFSET + extra) - sp;
    state.lenis.scrollTo(el, { offset: -neededOffset, duration: 1.05 });
    return true;
  }

  function scrollTop() {
    if (!state.lenis) return false;
    state.lenis.scrollTo(0, { immediate: true, force: true });
    return true;
  }

  window.HomeMotion = {
    enter: enter,
    leave: leave,
    scrollTo: scrollToEl,
    scrollTop: scrollTop,
    cosmicReveal: cosmicReveal
  };

  [mqReduce, mqFull].forEach(function (mq) {
    if (mq.addEventListener) mq.addEventListener("change", restart);
    else if (mq.addListener) mq.addListener(restart);
  });

  function boot() { if (homeIsActive()) enter(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

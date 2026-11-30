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

  // ---------- Tingkat HEMAT: Motion ----------
  function startLite() {
    var M = window.Motion;
    var pane = document.getElementById("pane-home");
    if (!M || !pane) return;

    // 1) Count-up angka statistik, sekali saat slide terlihat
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

    // 2) Hero memudar saat di-scroll (hanya bila CSS animation-timeline: view() tidak didukung agar tidak bentrok)
    var hasCssScrollFx = !!(window.CSS && typeof window.CSS.supports === "function" && window.CSS.supports("animation-timeline: view()"));
    var hero = document.getElementById("homeHeroFullscreen");
    var stack = hero && hero.querySelector(".hero-identity-stack");
    if (!hasCssScrollFx && stack && (mqFull.matches || window.ScrollTimeline)) {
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

          // Kartu statistik masuk bertahap
          gsap.from("#homeStatsShowcase .stat-pill", {
            y: 32, opacity: 0, duration: 0.6, ease: "power3.out", stagger: 0.1,
            clearProps: "opacity,transform",
            scrollTrigger: { trigger: "#homeStatsShowcase .hero-quick-stats", start: "top 85%", once: true }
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
    if (state.active || mqReduce.matches || saveData()) return;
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

  // Dipakai app.js: gulir lewat Lenis jika sedang aktif
  function scrollToEl(el) {
    if (!state.lenis || !el) return false;
    state.lenis.scrollTo(el, { offset: -HEADER_OFFSET, duration: 1.1 });
    return true;
  }

  function scrollTop() {
    if (!state.lenis) return false;
    state.lenis.scrollTo(0, { immediate: true, force: true });
    return true;
  }

  window.HomeMotion = { enter: enter, leave: leave, scrollTo: scrollToEl, scrollTop: scrollTop };

  [mqReduce, mqFull].forEach(function (mq) {
    if (mq.addEventListener) mq.addEventListener("change", restart);
    else if (mq.addListener) mq.addListener(restart);
  });

  function boot() { if (homeIsActive()) enter(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

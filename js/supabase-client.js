// js/supabase-client.js - Seamless, Silent, Real-Time Supabase Synchronization
(function (window) {
  'use strict';

  // Default configuration placeholders (Can be injected via window.SUPABASE_CONFIG or localStorage)
  // Sensitive keys are NEVER exposed in plain text in GitHub repositories!
  const DEFAULT_CONFIG = {
    url: window.__ENV_SUPABASE_URL || "https://qxanfoqijpznszezwzef.supabase.co",
    anonKey: window.__ENV_SUPABASE_ANON_KEY || "sb_publishable_3sH1x2EhzsmxKtCAei-sbg_ZAunYZja",
    storageBucket: "tournament-assets"
  };

  class SupabaseService {
    constructor() {
      this.client = null;
      this.isConfigured = false;
      this.channel = null;
      this.listeners = [];
      this.isRealtimeConnected = false;
      this._rtGen = 0;
      this._rtRetryTimer = null;
      this._rtRetryCount = 0;
      this.init();
    }

    isReady() {
      if ((!this.isConfigured || !this.client) && window.supabase) {
        this.init();
      }
      return !!this.isConfigured && !!this.client;
    }

    cleanUrl(rawUrl) {
      if (!rawUrl) return "";
      let url = rawUrl.trim();
      url = url.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
      if (!url.startsWith('http://') && !url.startsWith('https://')) {
        url = 'https://' + url;
      }
      return url;
    }

    cleanKey(rawKey) {
      if (!rawKey) return "";
      let key = rawKey.trim();
      key = key.replace(/^["']|["']$/g, '');
      const match = key.match(/(sb_publishable_[a-zA-Z0-9_\-]+|sb_secret_[a-zA-Z0-9_\-]+|eyJ[a-zA-Z0-9._\-]+)/);
      if (match) {
        return match[1];
      }
      return key;
    }

    parseEnvSnippet(text) {
      if (!text) return null;
      let url = "";
      let key = "";
      const urlMatch = text.match(/https?:\/\/[a-zA-Z0-9.-]+\.supabase\.co/i);
      if (urlMatch) {
        url = urlMatch[0];
      }
      const keyMatch = text.match(/(sb_publishable_[a-zA-Z0-9_\-]+|sb_secret_[a-zA-Z0-9_\-]+|eyJ[a-zA-Z0-9._\-]+)/);
      if (keyMatch) {
        key = keyMatch[1];
      }
      if (url || key) {
        return { url, key };
      }
      return null;
    }

    init() {
      // Check for config from window or localStorage
      let cfg = { ...DEFAULT_CONFIG };
      try {
        const stored = localStorage.getItem("acc_supabase_cfg");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed) {
            if (parsed.url) cfg.url = parsed.url;
            if (parsed.anonKey && parsed.anonKey.length >= 30) cfg.anonKey = parsed.anonKey;
          }
        }
      } catch (e) {
        // Silent fallback
      }

      if (window.SUPABASE_CONFIG && window.SUPABASE_CONFIG.url && window.SUPABASE_CONFIG.anonKey) {
        cfg = { ...cfg, ...window.SUPABASE_CONFIG };
      }

      this.lastError = null;

      const targetUrl = this.cleanUrl(cfg.url);
      const targetKey = this.cleanKey(cfg.anonKey);

      if (!targetUrl || !targetKey) {
        this.isConfigured = false;
        return;
      }

      if (!window.supabase || typeof window.supabase.createClient !== 'function') {
        this.lastError = "Library Supabase JS belum selesai dimuat. Coba refresh halaman Anda.";
        this.isConfigured = false;
        return;
      }

      try {
        this.client = window.supabase.createClient(targetUrl, targetKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true
          },
          realtime: {
            params: {
              eventsPerSecond: 10
            }
          }
        });
        this.isConfigured = true;
        this.setupRealtimeSubscriptions();
      } catch (err) {
        console.error("Supabase createClient error:", err);
        this.lastError = err ? (err.message || err.toString()) : "Gagal inisialisasi client";
        this.client = null;
        this.isConfigured = false;
      }
    }

    // Save Supabase credentials silently
    configure(url, anonKey) {
      if (!url || !anonKey) return false;
      try {
        const cleanedUrl = this.cleanUrl(url);
        const cleanedKey = this.cleanKey(anonKey);
        localStorage.setItem("acc_supabase_cfg", JSON.stringify({ url: cleanedUrl, anonKey: cleanedKey }));
        this.init();
        return this.isConfigured;
      } catch (e) {
        return false;
      }
    }

    async testConnection() {
      if (!this.client || !this.isConfigured) {
        return { ok: false, message: this.lastError || "Client belum aktif." };
      }
      try {
        const { data, error } = await this.client.from('tournament_config').select('id').limit(1);
        if (error) {
          if (error.code === '42P01') {
            return { ok: true, message: "Tersambung ke Supabase (tabel sedang disiapkan)." };
          }
          return { ok: false, message: error.message || "Gagal query ke Supabase." };
        }
        return { ok: true, message: "Tersambung sempurna ke Supabase Cloud!" };
      } catch (e) {
        return { ok: false, message: e.message || "Gagal menghubungi Supabase." };
      }
    }

    // =========================================================================
    // SUPABASE AUTHENTICATION ENGINE (Email/Password Panitia & RLS Authorization)
    // =========================================================================

    async signIn(email, password) {
      if (!this.client || !this.isConfigured) {
        if (window.supabase) this.init();
      }
      if (!this.client || !this.isConfigured) {
        return { ok: false, error: "Layanan Supabase belum terhubung. Periksa koneksi internet Anda." };
      }
      try {
        const cleanEmail = (email || '').trim();
        const cleanPassword = (password || '');
        if (!cleanEmail || !cleanPassword) {
          return { ok: false, error: "Email dan Password panitia wajib diisi." };
        }

        const { data, error } = await this.client.auth.signInWithPassword({
          email: cleanEmail,
          password: cleanPassword
        });

        if (error) {
          console.warn('[Supabase Auth] Login error:', error.message);
          return { ok: false, error: error.message };
        }

        console.log('🔐 [Supabase Auth] Login panitia berhasil.');
        return {
          ok: true,
          user: data.user,
          session: data.session
        };
      } catch (err) {
        console.error('[Supabase Auth] Exception during signIn:', err);
        return { ok: false, error: err.message || "Terjadi kesalahan koneksi autentikasi." };
      }
    }

    async signOut() {
      if (!this.client) return { ok: true };
      try {
        const { error } = await this.client.auth.signOut();
        if (error) {
          console.warn('[Supabase Auth] SignOut notice:', error.message);
          return { ok: false, error: error.message };
        }
        console.log('🚪 [Supabase Auth] Sukses SignOut Panitia');
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    }

    async getSession() {
      if (!this.client) return null;
      try {
        const { data, error } = await this.client.auth.getSession();
        if (error || !data) return null;
        return data.session || null;
      } catch (_) {
        return null;
      }
    }

    async getCurrentUser() {
      if (!this.client) return null;
      try {
        const { data, error } = await this.client.auth.getUser();
        if (error || !data) return null;
        return data.user || null;
      } catch (_) {
        return null;
      }
    }

    async checkIsAdmin() {
      if (!this.client) return { checked: false, isAdmin: false };
      try {
        const { data, error } = await this.client.rpc('is_admin');
        if (error) {
          console.warn('[Supabase Auth] is_admin() check notice:', error.message);
          return { checked: false, isAdmin: false, error: error.message };
        }
        return { checked: true, isAdmin: data === true };
      } catch (err) {
        return { checked: false, isAdmin: false, error: err && err.message ? err.message : 'error' };
      }
    }

    _isAuthOrPermissionError(err) {
      if (!err) return false;
      const status = Number(err.status || err.statusCode || 0);
      const code = String(err.code || '');
      const msg = String(err.message || err.error_description || '').toLowerCase();
      return (
        status === 401 ||
        status === 403 ||
        code === '42501' ||
        code === 'PGRST301' ||
        msg.includes('jwt') ||
        msg.includes('row-level security') ||
        msg.includes('permission denied') ||
        msg.includes('unauthorized') ||
        msg.includes('not authorized')
      );
    }

    _notifyWriteError(err, actionLabel = 'Menyimpan data') {
      const isAuthErr = this._isAuthOrPermissionError(err);
      const msg = isAuthErr
        ? `🔒 ${actionLabel} gagal: sesi habis / bukan admin (401/403). Silakan login ulang.`
        : `⚠️ ${actionLabel} gagal: ${(err && err.message) ? err.message : 'kesalahan database'}`;
      this.lastError = msg;
      console.warn(`[Supabase] ${msg}`);
      if (isAuthErr && window.app && typeof window.app.showToast === 'function') {
        window.app.showToast(msg);
      }
      return msg;
    }

    async _requireAdminSession(actionLabel = 'Menyimpan data') {
      if ((!this.client || !this.isConfigured) && window.supabase) this.init();
      if (!this.client || !this.isConfigured) {
        this.lastError = 'Supabase belum terhubung.';
        return null;
      }
      const session = await this.getSession();
      if (!session || !session.access_token) {
        const msg = `🔒 ${actionLabel} ditolak: sesi habis / belum login panitia.`;
        this.lastError = msg;
        if (window.app && typeof window.app.showToast === 'function') {
          window.app.showToast(msg);
        }
        return null;
      }
      return session;
    }

    onAuthStateChange(callback) {
      if (!this.client || !this.client.auth) return null;
      try {
        const { data: { subscription } } = this.client.auth.onAuthStateChange((event, session) => {
          if (typeof callback === 'function') {
            try {
              callback(event, session);
            } catch (e) {
              console.error('[Supabase Auth] onAuthStateChange callback error:', e);
            }
          }
        });
        return subscription;
      } catch (e) {
        console.warn('[Supabase Auth] onAuthStateChange error:', e);
        return null;
      }
    }

    // Listen for incoming remote updates without showing noisy UI alerts
    onRemoteUpdate(callback) {
      if (typeof callback === 'function') {
        this.listeners.push(callback);
      }
    }

    notifyListeners(table, payload) {
      this.listeners.forEach(fn => {
        try {
          fn(table, payload);
        } catch (e) {
          console.error("Listener error", e);
        }
      });
    }

    // Real-Time WebSocket channels for live score & tournament updates
    setupRealtimeSubscriptions(force = false) {
      if (!this.client) return;
      if (!force && this.channel && (this.channel.state === 'joined' || this.channel.state === 'joining')) {
        return;
      }
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }

      if (this._rtRetryTimer) {
        clearTimeout(this._rtRetryTimer);
        this._rtRetryTimer = null;
      }

      const myGen = ++this._rtGen;
      const prevChannel = this.channel;
      this.channel = null;

      if (prevChannel) {
        try {
          this.client.removeChannel(prevChannel);
        } catch (e) { }
      }

      try {
        const ch = this.client.channel('tournament_live_channel')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'matches' }, payload => {
            if (payload.eventType === 'DELETE') {
              this.notifyListeners('matches', { id: payload.old && payload.old.id, _deleted: true });
            } else {
              this.notifyListeners('matches', payload.new || payload.old);
            }
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'teams' }, payload => {
            if (payload.eventType === 'DELETE') {
              this.notifyListeners('teams', { id: payload.old && payload.old.id, _deleted: true });
            } else {
              this.notifyListeners('teams', payload.new || payload.old);
            }
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'moments' }, payload => {
            if (payload.eventType === 'DELETE') {
              this.notifyListeners('moments', { id: payload.old && payload.old.id, _deleted: true });
            } else {
              this.notifyListeners('moments', payload.new || payload.old);
            }
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'tournament_config' }, payload => {
            this.notifyListeners('config', payload.new || payload.old);
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'sponsors' }, payload => {
            if (payload.eventType === 'DELETE') {
              this.notifyListeners('sponsors', { id: payload.old && payload.old.id, _deleted: true });
            } else {
              this.notifyListeners('sponsors', payload.new || payload.old);
            }
          });

        this.channel = ch;
        ch.subscribe((status) => {
          // Abaikan event CLOSED/ERROR dari channel lama yang sengaja diganti
          if (myGen !== this._rtGen || ch !== this.channel) return;

          if (status === 'SUBSCRIBED') {
            this.isRealtimeConnected = true;
            this._rtRetryCount = 0;
            console.log("🟢 Realtime channel Supabase aktif terhubung!");
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            this.isRealtimeConnected = false;
            if (!navigator.onLine) return;
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
            if (this._rtRetryCount >= 6) {
              console.warn("⚠️ Realtime gagal setelah 6x percobaan, beralih ke polling 30s hemat kuota.");
              return;
            }
            const delayMs = Math.min(60000, 5000 * Math.pow(2, this._rtRetryCount)) + Math.round(Math.random() * 1000);
            this._rtRetryCount += 1;
            if (this._rtRetryTimer) clearTimeout(this._rtRetryTimer);
            this._rtRetryTimer = setTimeout(() => {
              this._rtRetryTimer = null;
              if (myGen !== this._rtGen) return;
              if (navigator.onLine && (typeof document === 'undefined' || document.visibilityState !== 'hidden')) {
                this.setupRealtimeSubscriptions(true);
              }
            }, delayMs);
          }
        });
      } catch (e) {
        this.isRealtimeConnected = false;
        console.warn("Realtime subscription fallback error:", e);
      }
    }

    // Lightweight Live Fetch: Hanya ambil tabel matches (Sangat hemat CPU & Disk IO untuk polling background)
    async fetchLiveMatchesOnly(attempt = 1) {
      if (!this.client || !this.isConfigured) return null;
      try {
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Supabase request timed out after 10s')), 10000)
        );
        const { data, error } = await Promise.race([
          this.client.from('matches').select('*'),
          timeoutPromise
        ]);
        if (error) {
          console.warn('[Supabase] fetchLiveMatchesOnly error:', error);
          if (attempt < 2) {
            await new Promise(r => setTimeout(r, 1500));
            return this.fetchLiveMatchesOnly(attempt + 1);
          }
          return null;
        }
        return Array.isArray(data) ? data : null;
      } catch (err) {
        console.warn('[Supabase] fetchLiveMatchesOnly exception:', err);
        if (attempt < 2) {
          await new Promise(r => setTimeout(r, 1500));
          return this.fetchLiveMatchesOnly(attempt + 1);
        }
        return null;
      }
    }

    // Fetch complete tournament dataset from Supabase if online & configured
    async fetchAllData(options = {}) {
      if (!this.client || !this.isConfigured) {
        if (window.supabase) this.init();
      }
      if (!this.client || !this.isConfigured) return null;

      try {
        // Ambil metadata & ofisial tim dulu TANPA JSONB players (~10 KB vs ~2 MB) agar matches & jadwal instan terload!
        const teamCols = 'id, name, short_name, badge_color, city, group_letter, official_coach, official_manager, official_jersey_home, official_jersey_away, updated_at';

        const withTimeout = (promise, ms, label) => Promise.race([
          promise,
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error(`Supabase ${label} timed out after ${ms}ms`)), ms)
          )
        ]);

        // Gunakan Promise.allSettled agar satu tabel lambat TIDAK membatalkan matches/config/teams!
        const results = await Promise.allSettled([
          withTimeout(this.client.from('tournament_config').select('*').in('id', ['config_main', 'team_meta_registry', 'team_logos_registry', 'mvp_spotlight_registry', 'home_footer_registry']), 12000, 'config'),
          withTimeout(this.client.from('teams').select(teamCols), 12000, 'teams'),
          withTimeout(this.client.from('matches').select('*'), 12000, 'matches'),
          withTimeout(this.client.from('moments').select('id, title, player, team, category, badge, media_url, caption, sort_order, created_at').order('sort_order', { ascending: true }).limit(30), 12000, 'moments'),
          withTimeout(this.client.from('sponsors').select('*').order('sort_order', { ascending: true }), 12000, 'sponsors')
        ]);

        const valOrErr = (r, name) => {
          if (r.status === 'fulfilled') return r.value;
          console.warn(`[Supabase] ${name} fetch warning:`, r.reason);
          return { data: null, error: r.reason };
        };

        const configListRes = valOrErr(results[0], 'config');
        const teamsRes = valOrErr(results[1], 'teams');
        const matchesRes = valOrErr(results[2], 'matches');
        const momentsRes = valOrErr(results[3], 'moments');
        const sponsorsRes = valOrErr(results[4], 'sponsors');

        if (!matchesRes.data && !teamsRes.data && !configListRes.data) {
          console.warn('[Supabase] All core fetches failed/timed out:', matchesRes.error, teamsRes.error);
          return null;
        }

        const teamsRawData = (teamsRes && teamsRes.data && Array.isArray(teamsRes.data)) ? teamsRes.data : null;

        let mainConfig = null;
        let teamLogos = {};
        let teamMeta = {};
        let mvpList = [];
        let momentsRegistryList = null;
        let footerConfig = null;

        // Coba baca teamLogos dari cache localStorage dulu agar instan & hemat bandwidth
        try {
          const cachedLogos = localStorage.getItem('acc_team_logos_cache');
          if (cachedLogos) {
            teamLogos = JSON.parse(cachedLogos) || {};
          }
        } catch (_) { }

        if (configListRes && configListRes.data && Array.isArray(configListRes.data)) {
          mainConfig = configListRes.data.find(c => c.id === 'config_main') || configListRes.data[0] || null;
          if (mainConfig && 'admin_pin_hash' in mainConfig) {
            delete mainConfig.admin_pin_hash;
          }
          const metaRow = configListRes.data.find(c => c.id === 'team_meta_registry');
          if (metaRow && metaRow.rules_text) {
            try {
              teamMeta = JSON.parse(metaRow.rules_text) || {};
            } catch (_) { }
          }
          const logosRow = configListRes.data.find(c => c.id === 'team_logos_registry');
          if (logosRow && logosRow.rules_text) {
            try {
              const parsedLogos = JSON.parse(logosRow.rules_text);
              if (parsedLogos && typeof parsedLogos === 'object') {
                teamLogos = parsedLogos;
                try { localStorage.setItem('acc_team_logos_cache', logosRow.rules_text); } catch (_) { }
              }
            } catch (_) { }
          }
          const mvpRow = configListRes.data.find(c => c.id === 'mvp_spotlight_registry');
          if (mvpRow && mvpRow.rules_text) {
            try {
              mvpList = JSON.parse(mvpRow.rules_text) || [];
            } catch (_) { }
          }
          const momentsRegistryRow = configListRes.data.find(c => c.id === 'moments_registry');
          if (momentsRegistryRow && momentsRegistryRow.rules_text) {
            try {
              momentsRegistryList = JSON.parse(momentsRegistryRow.rules_text) || null;
            } catch (_) { }
          }
          const footerRow = configListRes.data.find(c => c.id === 'home_footer_registry');
          if (footerRow && footerRow.rules_text) {
            try {
              const parsedFooter = JSON.parse(footerRow.rules_text);
              if (parsedFooter && typeof parsedFooter === 'object' && !Array.isArray(parsedFooter)) {
                footerConfig = parsedFooter;
              }
            } catch (_) { }
          }
        }

        // Normalisasi daftar momen turnamen: utamakan tabel 'moments' online (Single Source of Truth)
        let finalMoments = null;
        if (momentsRes && Array.isArray(momentsRes.data) && momentsRes.data.length > 0) {
          finalMoments = momentsRes.data.map(m => ({
            id: m.id,
            title: m.title || '',
            player: m.player || '',
            team: m.team || '',
            category: m.category || 'SMP',
            badge: m.badge || '🔥 HIGHLIGHT',
            tag: m.tag || 'NEW',
            image: m.media_url || m.image || m.mediaUrl || 'assets/hero_banner.jpg',
            mediaUrl: m.media_url || m.image || m.mediaUrl || 'assets/hero_banner.jpg',
            caption: m.caption || '',
            sortOrder: m.sort_order || 0
          }));
        } else if (Array.isArray(momentsRegistryList) && momentsRegistryList.length > 0) {
          finalMoments = momentsRegistryList;
        }

        // Lampirkan metadata (category, instansi, logo) ke setiap baris tim
        const teamsList = Array.isArray(teamsRawData) ? teamsRawData.map(t => {
          const m = teamMeta[t.id] || {};
          return {
            ...t,
            category: t.category || m.category || undefined,
            instansi: t.instansi || m.instansi || '',
            logo: t.logo || teamLogos[t.id] || ''
          };
        }) : null;

        return {
          config: mainConfig,
          footerConfig: footerConfig,
          teamLogos: teamLogos,
          teamMeta: teamMeta,
          mvps: mvpList,
          teams: teamsList,
          matches: matchesRes.data || null,
          moments: finalMoments,
          sponsors: sponsorsRes.data || null
        };
      } catch (err) {
        console.error('[Supabase] fetchAllData exception:', err);
        return null;
      }
    }

    // Background fetch skuad lengkap (players + foto) tanpa memblokir boot awal atau jadwal laga
    async fetchTeamsPlayersOnly() {
      if (!this.client || !this.isConfigured) return null;
      try {
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Supabase players roster timed out after 25s')), 25000)
        );
        const { data, error } = await Promise.race([
          this.client.from('teams').select('id, players'),
          timeoutPromise
        ]);
        if (error) return null;
        return Array.isArray(data) ? data : null;
      } catch (e) {
        return null;
      }
    }

    // Lazy-load full team roster (players + photos) on demand only when viewing team detail
    async fetchTeamFull(teamId) {
      if (!this.client || !this.isConfigured || !teamId) return null;
      try {
        const res = await this.client.from('teams').select('*').eq('id', teamId).single();
        return res.data || null;
      } catch (e) {
        return null;
      }
    }

    // Push Match Score with Security Validation & Direct Realtime Cloud Sync
    async syncMatch(match) {
      if (!(await this._requireAdminSession('Simpan pertandingan'))) return false;
      if (!match || !match.id || typeof match.id !== 'string') return false;

      // Filter ketat: Registry config, ID tim, atau phantom duplicate BUKAN pertandingan valid!
      const cleanId = match.id.trim();
      if (
        cleanId === 'M_SMP_23' ||
        /^T\d+$/i.test(cleanId) ||
        cleanId.includes('registry') ||
        cleanId.includes('config') ||
        cleanId === 'team_meta_registry' ||
        cleanId === 'team_logos_registry'
      ) {
        console.warn('[Supabase] syncMatch ditolak: item bukan pertandingan turnamen valid:', cleanId);
        return false;
      }

      try {
        const hScoreNum = (match.status === 'live' || match.status === 'finished')
          ? (match.homeScore !== undefined && match.homeScore !== null ? parseInt(match.homeScore, 10) : (parseInt(match.homeScoreLive, 10) || 0))
          : 0;
        const aScoreNum = (match.status === 'live' || match.status === 'finished')
          ? (match.awayScore !== undefined && match.awayScore !== null ? parseInt(match.awayScore, 10) : (parseInt(match.awayScoreLive, 10) || 0))
          : 0;

        const minuteNum = match.status === 'live'
          ? (parseInt(String(match.liveMinute || "1").replace(/\D/g, ''), 10) || 1)
          : 0;

        // Siapkan kartu dan sematkan metadata laga (lineup 5 pemain, pergantian, foul, manual team, penalti, & pause timer) secara aman tanpa merusak skema database
        const cleanCards = (Array.isArray(match.cards) ? [...match.cards] : []).filter(c => c && !c._meta);
        const hasPenHome = match.penaltyHomeScore !== null && match.penaltyHomeScore !== undefined && match.penaltyHomeScore !== "";
        const hasPenAway = match.penaltyAwayScore !== null && match.penaltyAwayScore !== undefined && match.penaltyAwayScore !== "";
        const hasPenScorers = Array.isArray(match.penaltyScorers) && match.penaltyScorers.length > 0;
        if (match.lineup || match.substitutions || match.homeFouls !== undefined || match.awayFouls !== undefined || match.knockoutKey || match.isManualTeam !== undefined || match.isTimerPaused !== undefined || match.liveElapsedSec !== undefined || hasPenHome || hasPenAway || match.penaltyWinner || hasPenScorers) {
          cleanCards.push({
            _meta: true,
            knockoutKey: match.knockoutKey || null,
            isManualTeam: Boolean(match.isManualTeam),
            lineup: match.lineup || null,
            substitutions: Array.isArray(match.substitutions) ? match.substitutions : [],
            homeFouls: parseInt(match.homeFouls, 10) || 0,
            awayFouls: parseInt(match.awayFouls, 10) || 0,
            isTimerPaused: Boolean(match.isTimerPaused),
            liveElapsedSec: typeof match.liveElapsedSec === "number" ? match.liveElapsedSec : null,
            liveClockDisplay: match.liveClockDisplay || null,
            penaltyHomeScore: hasPenHome ? parseInt(match.penaltyHomeScore, 10) : null,
            penaltyAwayScore: hasPenAway ? parseInt(match.penaltyAwayScore, 10) : null,
            penaltyWinner: match.penaltyWinner || null,
            penaltyScorers: hasPenScorers ? match.penaltyScorers : []
          });
        }

        // Persist all match details (schedule, teams, stage, scores) to Supabase
        const upsertPayload = {
          id: match.id,
          home_id: (match.homeId !== undefined && match.homeId !== null) ? String(match.homeId) : "",
          away_id: (match.awayId !== undefined && match.awayId !== null) ? String(match.awayId) : "",
          date: match.date || "22 Nov 2026",
          time: match.time || "08:00 - 08:40 WITA",
          pitch: "",
          stage: match.stage || (/(QF|SF|3RD|FINAL)/i.test(match.id) ? "knockout" : "group"),
          group_letter: match.group || match.group_letter || null,
          round_name: match.roundName || match.round_name || "",
          home_placeholder: match.homePlaceholder || null,
          away_placeholder: match.awayPlaceholder || null,
          status: match.status || 'scheduled',
          home_score: hScoreNum,
          away_score: aScoreNum,
          home_score_live: hScoreNum,
          away_score_live: aScoreNum,
          minute_live: minuteNum,
          scorers: Array.isArray(match.scorers) ? match.scorers : [],
          cards: cleanCards,
          updated_at: new Date().toISOString()
        };

        const { error: upsertErr } = await this.client
          .from('matches')
          .upsert(upsertPayload, { onConflict: 'id' });

        if (upsertErr) {
          this._notifyWriteError(upsertErr, 'Simpan pertandingan');
          if (this._isAuthOrPermissionError(upsertErr)) return false;
          // Fallback coba update
          const { error: updateErr } = await this.client
            .from('matches')
            .update(upsertPayload)
            .eq('id', match.id);
          if (updateErr) {
            this._notifyWriteError(updateErr, 'Update pertandingan');
            return false;
          }
        }

        return true;
      } catch (e) {
        this._notifyWriteError(e, 'Simpan pertandingan');
        return false;
      }
    }

    // Delete Match from Supabase
    async deleteMatch(matchId) {
      if (!matchId) return false;
      if (!(await this._requireAdminSession('Hapus pertandingan'))) return false;
      try {
        const { error } = await this.client.from('matches').delete().eq('id', matchId);
        if (error) {
          this._notifyWriteError(error, 'Hapus pertandingan');
          return false;
        }
        return true;
      } catch (e) {
        this._notifyWriteError(e, 'Hapus pertandingan');
        return false;
      }
    }

    // Push Config Data
    async syncConfig(config) {
      if (!(await this._requireAdminSession('Simpan pengaturan turnamen'))) return false;
      try {
        const payload = {
          id: 'config_main',
          tournament_name: config.tournamentName || "ACC 2026",
          sub_title: config.subTitle || "",
          venue: config.venue || "",
          dates: config.dates || "",
          running_announcement: config.runningAnnouncement || "",
          hero_banner_image: config.heroBannerImage || "",
          rules_text: config.rulesText || "",
          youtube_live_url: config.youtubeLiveUrl || "",
          youtube_live_title: config.youtubeLiveTitle || "",
          updated_at: new Date().toISOString()
        };
        const { error } = await this.client.from('tournament_config').upsert(payload);
        if (error && (error.code === '42703' || (error.message && error.message.includes('youtube_live')))) {
          // Column doesn't exist in Supabase yet, fallback gracefully
          delete payload.youtube_live_url;
          delete payload.youtube_live_title;
          const { error: retryErr } = await this.client.from('tournament_config').upsert(payload);
          if (retryErr) {
            this._notifyWriteError(retryErr, 'Simpan pengaturan turnamen');
            return false;
          }
          return true;
        }
        if (error) {
          this._notifyWriteError(error, 'Simpan pengaturan turnamen');
          return false;
        }
        return true;
      } catch (e) {
        this._notifyWriteError(e, 'Simpan pengaturan turnamen');
        return false;
      }
    }

    // Push MVP Spotlight Registry (Multiple MVPs Carousel Sync)
    async syncMvpList(mvpList) {
      if (!(await this._requireAdminSession('Simpan MVP'))) return false;
      try {
        const cleanList = Array.isArray(mvpList) ? mvpList : [];
        const payload = {
          id: 'mvp_spotlight_registry',
          rules_text: JSON.stringify(cleanList),
          updated_at: new Date().toISOString()
        };
        const { error } = await this.client.from('tournament_config').upsert(payload);
        if (error) {
          this._notifyWriteError(error, 'Simpan MVP');
          return false;
        }
        return true;
      } catch (err) {
        this._notifyWriteError(err, 'Simpan MVP');
        return false;
      }
    }

    // Push Home Footer Registry (Editable by Panitia & synced via tournament_config)
    async syncFooterConfig(footerObj) {
      if (!(await this._requireAdminSession('Simpan footer beranda'))) return false;
      try {
        const cleanFooter = (footerObj && typeof footerObj === 'object' && !Array.isArray(footerObj)) ? footerObj : {};
        const payload = {
          id: 'home_footer_registry',
          tournament_name: 'Home Footer Registry',
          rules_text: JSON.stringify(cleanFooter),
          updated_at: new Date().toISOString()
        };
        const { error } = await this.client.from('tournament_config').upsert(payload);
        if (error) {
          this._notifyWriteError(error, 'Simpan footer beranda');
          return false;
        }
        return true;
      } catch (err) {
        this._notifyWriteError(err, 'Simpan footer beranda');
        return false;
      }
    }

    // Kotak Saran Pengunjung: publik hanya bisa INSERT tanpa .select() (sesuai RLS tanpa SELECT publik)
    async submitSuggestion({ category, message, author }) {
      if ((!this.client || !this.isConfigured) && window.supabase) this.init();
      if (!this.client || !this.isConfigured) {
        return { ok: false, error: 'Layanan database belum tersambung.' };
      }
      const cleanCat = String(category || '').trim().slice(0, 60);
      const cleanMsg = String(message || '').trim().slice(0, 500);
      const cleanAuthor = String(author || '').trim().slice(0, 60) || null;
      if (!cleanCat) return { ok: false, error: 'Pilih kategori saran terlebih dahulu.' };
      if (cleanMsg.length < 10) return { ok: false, error: 'Saran terlalu pendek. Tulis minimal 10 karakter.' };

      try {
        const { error } = await this.client
          .from('suggestions')
          .insert({ category: cleanCat, message: cleanMsg, author: cleanAuthor });
        if (error) {
          return { ok: false, error: error.message || 'Saran belum terkirim.' };
        }
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err && err.message) ? err.message : 'Saran belum terkirim.' };
      }
    }

    async fetchSuggestions() {
      if (!(await this._requireAdminSession('Baca kotak saran'))) return { ok: false, rows: [] };
      try {
        const { data, error } = await this.client
          .from('suggestions')
          .select('id, created_at, category, message, author, handled')
          .order('created_at', { ascending: false })
          .limit(150);
        if (error) {
          this._notifyWriteError(error, 'Baca kotak saran');
          return { ok: false, rows: [], error: error.message };
        }
        return { ok: true, rows: Array.isArray(data) ? data : [] };
      } catch (err) {
        this._notifyWriteError(err, 'Baca kotak saran');
        return { ok: false, rows: [], error: err && err.message ? err.message : 'error' };
      }
    }

    async updateSuggestionHandled(id, handled) {
      if (!id) return false;
      if (!(await this._requireAdminSession('Perbarui status saran'))) return false;
      try {
        const { error } = await this.client
          .from('suggestions')
          .update({ handled: !!handled })
          .eq('id', id);
        if (error) {
          this._notifyWriteError(error, 'Perbarui status saran');
          return false;
        }
        return true;
      } catch (err) {
        this._notifyWriteError(err, 'Perbarui status saran');
        return false;
      }
    }

    async deleteSuggestion(id) {
      if (!id) return false;
      if (!(await this._requireAdminSession('Hapus saran'))) return false;
      try {
        const { error } = await this.client
          .from('suggestions')
          .delete()
          .eq('id', id);
        if (error) {
          this._notifyWriteError(error, 'Hapus saran');
          return false;
        }
        return true;
      } catch (err) {
        this._notifyWriteError(err, 'Hapus saran');
        return false;
      }
    }

    // Push Team Logo to Dedicated Registry Table
    async syncTeamLogo(teamId, logoUrl) {
      if (!teamId) return false;
      if (!(await this._requireAdminSession('Simpan logo tim'))) return false;
      try {
        const { data } = await this.client
          .from('tournament_config')
          .select('rules_text')
          .eq('id', 'team_logos_registry')
          .maybeSingle();

        let registry = {};
        if (data && data.rules_text) {
          try { registry = JSON.parse(data.rules_text) || {}; } catch (_) { }
        }
        registry[teamId] = logoUrl || '';

        const { error } = await this.client
          .from('tournament_config')
          .upsert({
            id: 'team_logos_registry',
            tournament_name: 'Team Logos Registry',
            rules_text: JSON.stringify(registry),
            updated_at: new Date().toISOString()
          });
        if (error) {
          this._notifyWriteError(error, 'Simpan logo tim');
          return false;
        }
        try { localStorage.setItem('acc_team_logos_cache', JSON.stringify(registry)); } catch (_) { }
        return true;
      } catch (e) {
        this._notifyWriteError(e, 'Simpan logo tim');
        return false;
      }
    }

    // Push Team Metadata (Category & Instansi) to Dedicated Registry Row in tournament_config
    async syncTeamMeta(teamId, category, instansi) {
      if (!(await this._requireAdminSession('Simpan metadata tim'))) return false;
      try {
        const { data: existing } = await this.client
          .from('tournament_config')
          .select('rules_text')
          .eq('id', 'team_meta_registry')
          .maybeSingle();

        let registry = {};
        if (existing && existing.rules_text) {
          try { registry = JSON.parse(existing.rules_text) || {}; } catch (_) { }
        }
        registry[teamId] = {
          category: category || (registry[teamId] && registry[teamId].category) || 'SMP',
          instansi: instansi !== undefined ? String(instansi || '').trim() : ((registry[teamId] && registry[teamId].instansi) || '')
        };

        const { error } = await this.client
          .from('tournament_config')
          .upsert({
            id: 'team_meta_registry',
            tournament_name: 'Team Metadata Registry (Category & Instansi)',
            rules_text: JSON.stringify(registry),
            updated_at: new Date().toISOString()
          });
        if (error) {
          this._notifyWriteError(error, 'Simpan metadata tim');
          return false;
        }
        return true;
      } catch (e) {
        this._notifyWriteError(e, 'Simpan metadata tim');
        return false;
      }
    }

    // Delete Team from Supabase Online Database (+ cleanup team_meta_registry)
    async deleteTeam(teamId) {
      if (!teamId) return false;
      if (!(await this._requireAdminSession('Hapus tim'))) return false;
      try {
        const { error } = await this.client.from('teams').delete().eq('id', teamId);
        if (error) {
          this._notifyWriteError(error, 'Hapus tim');
          return false;
        }
        // Bersihkan entri metadata tim dari team_meta_registry
        try {
          const { data: existing } = await this.client
            .from('tournament_config')
            .select('rules_text')
            .eq('id', 'team_meta_registry')
            .maybeSingle();
          if (existing && existing.rules_text) {
            const registry = JSON.parse(existing.rules_text) || {};
            if (registry[teamId] !== undefined) {
              delete registry[teamId];
              await this.client
                .from('tournament_config')
                .upsert({
                  id: 'team_meta_registry',
                  tournament_name: 'Team Metadata Registry (Category & Instansi)',
                  rules_text: JSON.stringify(registry),
                  updated_at: new Date().toISOString()
                });
            }
          }
        } catch (_) { }
        return true;
      } catch (e) {
        return false;
      }
    }

    // Push Team Data (100% Online Sync: public.teams + team_meta_registry + team_logos_registry)
    async syncTeam(team) {
      if (!(await this._requireAdminSession('Simpan data tim'))) return false;
      try {
        let existingRem = null;
        try {
          const { data: rem } = await this.client.from('teams').select('*').eq('id', team.id).maybeSingle();
          if (rem) existingRem = rem;
        } catch (_) { }

        // Non-destructive photo & logo preservation (mendukung base64, URL cloud, & path assets/...)
        const hasImg = (v) => typeof v === 'string' && v.trim().length > 5;
        let coachPhoto = team.official ? (team.official.coachPhoto || team.coach_photo || '') : '';
        if (!hasImg(coachPhoto) && existingRem && hasImg(existingRem.coach_photo)) {
          coachPhoto = existingRem.coach_photo;
        }
        let managerPhoto = team.official ? (team.official.managerPhoto || team.manager_photo || '') : '';
        if (!hasImg(managerPhoto) && existingRem && hasImg(existingRem.manager_photo)) {
          managerPhoto = existingRem.manager_photo;
        }
        let logo = team.logo || '';
        let players = Array.isArray(team.players) ? [...team.players] : [];
        if (existingRem && Array.isArray(existingRem.players) && existingRem.players.length > 0) {
          const remHasPhotos = existingRem.players.some(p => hasImg(p.photo));
          if (remHasPhotos) {
            players = players.map((p, pIdx) => {
              const rP = existingRem.players[pIdx] || existingRem.players.find(x => x.no === p.no || (x.name && x.name === p.name));
              return {
                ...p,
                photo: hasImg(p.photo) ? p.photo : (rP && hasImg(rP.photo) ? rP.photo : '')
              };
            });
          }
        }

        // Kirim tepat 15 kolom resmi tabel public.teams di Postgres (zero HTTP 400 error!)
        const payload = {
          id: team.id,
          name: team.name,
          short_name: team.shortName || (team.name || '').substring(0, 10).toUpperCase(),
          badge_color: team.badgeColor || '#10b981',
          city: team.city || '',
          group_letter: team.group || 'A',
          official_coach: team.official ? (team.official.coach || '') : '',
          official_manager: team.official ? (team.official.manager || '') : '',
          official_medic: team.official ? (team.official.medic || '') : '',
          official_jersey_home: team.official ? (team.official.jerseyHome || '') : '',
          official_jersey_away: team.official ? (team.official.jerseyAway || '') : '',
          coach_photo: coachPhoto,
          manager_photo: managerPhoto,
          players: players,
          updated_at: new Date().toISOString()
        };

        const { error } = await this.client.from('teams').upsert(payload);

        if (error) {
          this._notifyWriteError(error, 'Simpan data tim');
          return false;
        }

        // Simpan kategori & instansi ke team_meta_registry (online & sinkron lintas perangkat)
        await this.syncTeamMeta(team.id, team.category || 'SMP', team.instansi || '');

        // Simpan logo ke team_logos_registry agar sinkron 100% di semua device (HP, Laptop, PC)
        if (logo) {
          await this.syncTeamLogo(team.id, logo);
        }

        return true;
      } catch (e) {
        this._notifyWriteError(e, 'Simpan data tim');
        return false;
      }
    }

    // Push Entire Tournament Dataset to Supabase with Intelligent Cooperative Merging
    async syncAllData(data) {
      if (!(await this._requireAdminSession('Sinkronisasi penuh'))) {
        return { ok: false, isAuthError: true, message: this.lastError || "Sesi habis / belum login panitia." };
      }
      try {
        // 1. Teams
        if (data.teams && Array.isArray(data.teams)) {
          // Fetch existing remote teams first to prevent clobbering other devices' work!
          let existingRemoteTeams = [];
          try {
            const { data: remList } = await this.client.from('teams').select('*');
            if (remList && Array.isArray(remList)) existingRemoteTeams = remList;
          } catch (_) { }

          // Safely merge logos registry without overwriting existing cloud logos!
          try {
            const { data: regRow } = await this.client
              .from('tournament_config')
              .select('rules_text')
              .eq('id', 'team_logos_registry')
              .maybeSingle();
            let remoteReg = {};
            if (regRow && regRow.rules_text) {
              try { remoteReg = JSON.parse(regRow.rules_text) || {}; } catch (_) { }
            }
            const localLogos = {};
            data.teams.forEach(t => {
              if (t.id && t.logo) localLogos[t.id] = t.logo;
            });
            const mergedReg = { ...remoteReg, ...localLogos };
            if (Object.keys(mergedReg).length > 0) {
              await this.client.from('tournament_config').upsert({
                id: 'team_logos_registry',
                tournament_name: 'Team Logos Registry',
                rules_text: JSON.stringify(mergedReg),
                updated_at: new Date().toISOString()
              });
            }
          } catch (regErr) {
            console.warn("Logos registry merge error:", regErr);
          }

          const teamsPayload = data.teams.map(t => {
            const rem = existingRemoteTeams.find(r => r.id === t.id);

            const teamName = t.name || (rem ? rem.name : '');
            const shortName = t.shortName || (rem ? rem.short_name : (teamName || '').substring(0, 10).toUpperCase());

            // Pertahankan foto pelatih & asisten jika lokal kosong
            let coachPhoto = t.official ? (t.official.coachPhoto || t.coach_photo || '') : '';
            if ((!coachPhoto || coachPhoto.length < 30) && rem && rem.coach_photo && rem.coach_photo.length > 30) {
              coachPhoto = rem.coach_photo;
            }
            let managerPhoto = t.official ? (t.official.managerPhoto || t.manager_photo || '') : '';
            if ((!managerPhoto || managerPhoto.length < 30) && rem && rem.manager_photo && rem.manager_photo.length > 30) {
              managerPhoto = rem.manager_photo;
            }

            // Pertahankan official contact jika lokal kosong
            let coach = t.official ? t.official.coach : '';
            if (!coach && rem && rem.official_coach) coach = rem.official_coach;
            let manager = t.official ? t.official.manager : '';
            if (!manager && rem && rem.official_manager) manager = rem.official_manager;
            let phone = '';
            let jerseyHome = t.official ? t.official.jerseyHome : '';
            if (!jerseyHome && rem && rem.official_jersey_home) jerseyHome = rem.official_jersey_home;
            let jerseyAway = t.official ? t.official.jerseyAway : '';
            if (!jerseyAway && rem && rem.official_jersey_away) jerseyAway = rem.official_jersey_away;

            // Merge pemain & pertahankan foto jika lokal kosong
            let players = Array.isArray(t.players) ? [...t.players] : [];
            if (rem && Array.isArray(rem.players) && rem.players.length > 0 && players.length > 0) {
              players = players.map((p, pIdx) => {
                const rP = rem.players[pIdx] || rem.players.find(x => x.no === p.no || (x.name && x.name === p.name));
                return {
                  ...p,
                  photo: (p.photo && p.photo.length > 30) ? p.photo : (rP && rP.photo ? rP.photo : '')
                };
              });
            }

            return {
              id: t.id,
              name: teamName,
              short_name: shortName,
              badge_color: t.badgeColor || (rem ? rem.badge_color : '#10b981'),
              city: t.city || (rem ? rem.city : ''),
              group_letter: t.group || (rem ? rem.group_letter : 'A'),
              official_coach: coach,
              official_manager: manager,
              official_medic: (t.official ? t.official.medic : '') || (rem ? rem.official_medic : ''),
              official_jersey_home: jerseyHome,
              official_jersey_away: jerseyAway,
              coach_photo: coachPhoto,
              manager_photo: managerPhoto,
              players: players,
              updated_at: new Date().toISOString()
            };
          });

          // Simpan juga metadata (category & instansi) ke team_meta_registry
          try {
            const { data: metaRow } = await this.client
              .from('tournament_config')
              .select('rules_text')
              .eq('id', 'team_meta_registry')
              .maybeSingle();
            let remoteMeta = {};
            if (metaRow && metaRow.rules_text) {
              try { remoteMeta = JSON.parse(metaRow.rules_text) || {}; } catch (_) { }
            }
            data.teams.forEach(t => {
              if (!t || !t.id) return;
              const prev = remoteMeta[t.id] || {};
              remoteMeta[t.id] = {
                category: t.category || prev.category || 'SMP',
                instansi: (t.instansi && t.instansi.trim()) ? t.instansi.trim() : (prev.instansi || '')
              };
            });
            await this.client.from('tournament_config').upsert({
              id: 'team_meta_registry',
              tournament_name: 'Team Metadata Registry (Category & Instansi)',
              rules_text: JSON.stringify(remoteMeta),
              updated_at: new Date().toISOString()
            });
          } catch (_) { }

          let { error: teamErr } = await this.client.from('teams').upsert(teamsPayload);
          if (teamErr) {
            const isRls = this._isAuthOrPermissionError(teamErr);
            const msg = this._notifyWriteError(teamErr, 'Sinkronisasi tim');
            return { ok: false, message: msg, isRls: isRls, table: 'teams' };
          }
        }

        // 2. Matches
        if (data.matches && Array.isArray(data.matches)) {
          const cleanMatches = data.matches.filter(m => m && m.id && m.id !== 'M_SMP_23' && !/^T\d+$/i.test(m.id) && !m.id.includes('registry') && !m.id.includes('config'));
          const matchesPayload = cleanMatches.map(m => ({
            id: m.id,
            home_id: m.homeId,
            away_id: m.awayId,
            date: m.date || "22 Nov 2026",
            time: m.time || "08:00",
            pitch: "",
            stage: m.stage || "group",
            group_letter: m.group || null,
            round_name: m.roundName || "",
            home_score: m.homeScore !== undefined ? m.homeScore : 0,
            away_score: m.awayScore !== undefined ? m.awayScore : 0,
            home_score_live: m.homeScoreLive !== undefined ? m.homeScoreLive : 0,
            away_score_live: m.awayScoreLive !== undefined ? m.awayScoreLive : 0,
            minute_live: m.status === 'live' ? (parseInt((m.liveMinute || "1").replace(/\D/g, ''), 10) || 1) : 0,
            home_placeholder: m.homePlaceholder || null,
            away_placeholder: m.awayPlaceholder || null,
            status: m.status || 'scheduled',
            scorers: m.scorers || [],
            cards: m.cards || [],
            penalty_home_score: m.penaltyHomeScore !== undefined ? m.penaltyHomeScore : null,
            penalty_away_score: m.penaltyAwayScore !== undefined ? m.penaltyAwayScore : null,
            penalty_winner: m.penaltyWinner !== undefined ? m.penaltyWinner : null,
            updated_at: new Date().toISOString()
          }));

          let { error: matchErr } = await this.client.from('matches').upsert(matchesPayload);
          if (matchErr && (matchErr.code === '42703' || (matchErr.message && matchErr.message.includes('penalty')))) {
            const fallbackMatches = matchesPayload.map(({ penalty_home_score, penalty_away_score, penalty_winner, ...rest }) => rest);
            const retry = await this.client.from('matches').upsert(fallbackMatches);
            matchErr = retry.error;
          }
          if (matchErr) {
            const isRls = this._isAuthOrPermissionError(matchErr);
            const msg = this._notifyWriteError(matchErr, 'Sinkronisasi pertandingan');
            return { ok: false, message: msg, isRls: isRls, table: 'matches' };
          }
        }

        // 3. Config
        if (data.config) {
          const { error: cfgErr } = await this.client.from('tournament_config').upsert({
            id: 'config_main',
            tournament_name: data.config.tournamentName || "ACC 2026",
            sub_title: data.config.subTitle || "",
            venue: data.config.venue || "",
            dates: data.config.dates || "",
            running_announcement: data.config.runningAnnouncement || "",
            hero_banner_image: data.config.heroBannerImage || "",
            rules_text: data.config.rulesText || "",
            youtube_live_url: data.config.youtubeLiveUrl || "",
            youtube_live_title: data.config.youtubeLiveTitle || "",
            updated_at: new Date().toISOString()
          });
          if (cfgErr) {
            const isRls = this._isAuthOrPermissionError(cfgErr);
            const msg = this._notifyWriteError(cfgErr, 'Sinkronisasi konfigurasi');
            return { ok: false, message: msg, isRls: isRls, table: 'tournament_config' };
          }
          if (data.config.footer && typeof data.config.footer === 'object') {
            await this.client.from('tournament_config').upsert({
              id: 'home_footer_registry',
              tournament_name: 'Home Footer Registry',
              rules_text: JSON.stringify(data.config.footer),
              updated_at: new Date().toISOString()
            });
          }
        }

        return { ok: true, message: "Berhasil menyinkronkan seluruh data ke Supabase Cloud!" };
      } catch (err) {
        return { ok: false, message: err.message || err.toString() };
      }
    }

    // Push Moment Data
    async syncMoment(moment) {
      if (!moment || !moment.id) return false;
      if (!(await this._requireAdminSession('Simpan momen'))) return false;
      try {
        const imgUrl = moment.image || moment.media_url || moment.mediaUrl || '';
        const payload = {
          id: moment.id,
          title: moment.title || '',
          player: moment.player || '',
          team: moment.team || '',
          category: moment.category || 'SMP',
          badge: moment.badge || '🔥 HIGHLIGHT',
          media_url: imgUrl,
          caption: moment.caption || '',
          sort_order: moment.sortOrder || moment.sort_order || 0,
          created_at: moment.created_at || new Date().toISOString()
        };
        const { error } = await this.client.from('moments').upsert(payload);
        if (error) {
          this._notifyWriteError(error, 'Simpan momen');
          return false;
        }
        return true;
      } catch (e) {
        this._notifyWriteError(e, 'Simpan momen');
        return false;
      }
    }

    // Delete Moment from Supabase Cloud
    async deleteMoment(momentId) {
      if (!momentId) return false;
      if (!(await this._requireAdminSession('Hapus momen'))) return false;
      try {
        const { error } = await this.client.from('moments').delete().eq('id', momentId);
        if (error) {
          this._notifyWriteError(error, 'Hapus momen');
          return false;
        }
        return true;
      } catch (e) {
        this._notifyWriteError(e, 'Hapus momen');
        return false;
      }
    }

    // Push Moments Registry Backup to tournament_config (Guarantees multi-device persistence without inflating payload)
    async syncMomentsList(momentsList) {
      if (!(await this._requireAdminSession('Simpan daftar momen'))) return false;
      try {
        const cleanList = Array.isArray(momentsList) ? momentsList.map(m => ({
          ...m,
          image: (typeof m.image === 'string' && m.image.startsWith('data:image')) ? '' : (m.image || ''),
          mediaUrl: (typeof m.mediaUrl === 'string' && m.mediaUrl.startsWith('data:image')) ? '' : (m.mediaUrl || ''),
          media_url: (typeof m.media_url === 'string' && m.media_url.startsWith('data:image')) ? '' : (m.media_url || '')
        })) : [];
        const payload = {
          id: 'moments_registry',
          rules_text: JSON.stringify(cleanList),
          updated_at: new Date().toISOString()
        };
        const { error } = await this.client.from('tournament_config').upsert(payload);
        if (error) {
          this._notifyWriteError(error, 'Simpan daftar momen');
          return false;
        }
        return true;
      } catch (err) {
        this._notifyWriteError(err, 'Simpan daftar momen');
        return false;
      }
    }

    // Push Sponsor Data (Utama / Normal)
    async syncSponsor(sponsor, tier = 'platinum') {
      if (!(await this._requireAdminSession('Simpan sponsor'))) return false;
      try {
        const { error } = await this.client.from('sponsors').upsert({
          id: sponsor.id,
          tier: tier,
          name: sponsor.name,
          subtitle: sponsor.role || sponsor.type || '',
          logo_url: sponsor.image || '',
          sort_order: Date.now() % 1000000,
          created_at: new Date().toISOString()
        });
        if (error) {
          this._notifyWriteError(error, 'Simpan sponsor');
          return false;
        }
        return true;
      } catch (e) {
        this._notifyWriteError(e, 'Simpan sponsor');
        return false;
      }
    }

    // Delete Sponsor from Supabase
    async deleteSponsor(sponsorId) {
      if (!(await this._requireAdminSession('Hapus sponsor'))) return false;
      try {
        const { error } = await this.client.from('sponsors').delete().eq('id', sponsorId);
        if (error) {
          this._notifyWriteError(error, 'Hapus sponsor');
          return false;
        }
        return true;
      } catch (e) {
        this._notifyWriteError(e, 'Hapus sponsor');
        return false;
      }
    }

    // Upload Image to Supabase Storage Bucket (strict MIME allowlist, size limit, & safe random filename)
    async uploadImage(file, prefix = "acc") {
      if (!(await this._requireAdminSession('Upload gambar'))) return null;
      if (!file || typeof file !== 'object') {
        this.lastError = 'File gambar tidak valid.';
        return null;
      }

      const ALLOWED_MIMES = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp'
      };
      const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

      const mime = String(file.type || '').toLowerCase();
      const safeExt = ALLOWED_MIMES[mime];
      if (!safeExt) {
        const msg = '⚠️ Format gambar ditolak. Hanya JPG, PNG, atau WebP yang diizinkan.';
        this.lastError = msg;
        if (window.app && typeof window.app.showToast === 'function') window.app.showToast(msg);
        return null;
      }
      if (typeof file.size !== 'number' || file.size <= 0 || file.size > MAX_BYTES) {
        const msg = '⚠️ Ukuran gambar melebihi batas maksimal 5 MB.';
        this.lastError = msg;
        if (window.app && typeof window.app.showToast === 'function') window.app.showToast(msg);
        return null;
      }

      try {
        const cleanPrefix = String(prefix || 'acc').replace(/[^a-z0-9_-]/gi, '').slice(0, 20) || 'acc';
        let randHex = '';
        if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
          const bytes = new Uint8Array(8);
          crypto.getRandomValues(bytes);
          randHex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
        } else {
          randHex = Math.random().toString(36).substring(2, 10);
        }
        const fileName = `${cleanPrefix}_${Date.now()}_${randHex}.${safeExt}`;
        const filePath = `uploads/${fileName}`;

        const { data, error } = await this.client.storage
          .from('tournament-assets')
          .upload(filePath, file, {
            cacheControl: '31536000',
            contentType: mime,
            upsert: false
          });

        if (error) {
          this._notifyWriteError(error, 'Upload gambar');
          return null;
        }

        const { data: publicData } = this.client.storage
          .from('tournament-assets')
          .getPublicUrl(filePath);

        return publicData?.publicUrl || null;
      } catch (err) {
        console.warn("Storage upload exception:", err);
        return null;
      }
    }
  }

  window.SupabaseService = new SupabaseService();
})(window);

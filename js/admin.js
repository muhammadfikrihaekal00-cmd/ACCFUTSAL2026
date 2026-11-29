// admin.js - Panitia Admin Control Panel
const _adminEsc = (v) => (window.Security && typeof window.Security.sanitize === 'function')
  ? window.Security.sanitize(v)
  : String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const _adminSafeImg = (url, fb = '/assets/acc_logo.webp') => (window.Security && typeof window.Security.safeImageUrl === 'function')
  ? window.Security.safeImageUrl(url, fb)
  : (function (u) {
      u = String(u || '').trim();
      if (/^https:\/\//i.test(u)) return u;
      if (/^\/?assets\/[a-z0-9_./-]+$/i.test(u) && !u.includes('..')) return u;
      if (/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(u)) return u;
      return fb;
    })(url);
var admin = window.admin = Object.assign(window.admin || {}, {
  isAuthenticated: false,
  currentUserEmail: "",
  activeMatchId: null,
  activeQuickMatchId: null,
  teamEditorDirty: false,
  _draftSaveTimer: null,
  DRAFT_TEAM_KEY: "acc_draft_team_editor_v1",
  DRAFT_BATCH_KEY: "acc_draft_batch_teams_v1",

  _logoTapCount: (window.admin && window.admin._logoTapCount) || 0,
  _logoTapTimer: (window.admin && window.admin._logoTapTimer) || null,

  init() {
    this.checkSession();
    this.bindAdminEvents();
    this.checkSecretAdminUrl();
  },

  // Jalur Khusus #1: Buka link https://accfutsal2026.vercel.app/?panitia (atau ?admin / #panitia)
  checkSecretAdminUrl() {
    try {
      const search = (window.location.search || "").toLowerCase();
      const hash = (window.location.hash || "").toLowerCase();
      if (search.includes("panitia") || search.includes("admin") || hash === "#panitia" || hash === "#admin") {
        if (this.isAuthenticated) {
          this.updateAdminUi();
        } else {
          setTimeout(() => {
            this.openLoginModal();
          }, 300);
        }
      }
    } catch (_) { }
  },

  // Jalur Khusus #2: Ketuk / klik Logo ACC 3 kali berturut-turut dalam 3.5 detik untuk akses Panitia
  handleLogoSecretTap() {
    this._logoTapCount = (this._logoTapCount || 0) + 1;
    if (this._logoTapTimer) clearTimeout(this._logoTapTimer);
    this._logoTapTimer = setTimeout(() => {
      this._logoTapCount = 0;
    }, 3500);
    if (this._logoTapCount >= 3) {
      this._logoTapCount = 0;
      if (this._logoTapTimer) clearTimeout(this._logoTapTimer);
      if (this.isAuthenticated) {
        this.openAdminDashboard();
      } else {
        this.openLoginModal();
      }
    } else if (this._logoTapCount === 2) {
      if (window.app && typeof window.app.showToast === 'function') {
        window.app.showToast("🔒 Ketuk 1x lagi untuk login Panitia");
      }
    }
  },

  _clearLegacyAdminStorage() {
    try {
      [sessionStorage, localStorage].forEach(st => {
        st.removeItem("pondok_futsal_admin_auth");
        st.removeItem("pondok_futsal_admin_pin_hash");
        st.removeItem("pondok_futsal_admin_email");
        st.removeItem("pondok_futsal_admin_auth_method");
        st.removeItem("acc_sec_lockout_until_v1");
        st.removeItem("acc_sec_attempts_v1");
      });
    } catch (_) { }
  },

  async checkSession() {
    this._clearLegacyAdminStorage();
    this.isAuthenticated = false;
    this.currentUserEmail = "";
    this.updateAdminUi();

    // Verifikasi resmi sesi Supabase Auth langsung ke SDK (tidak mempercayai flag storage)
    if (window.SupabaseService && typeof window.SupabaseService.getSession === 'function') {
      try {
        const session = await window.SupabaseService.getSession();
        const user = (session && typeof window.SupabaseService.getCurrentUser === 'function')
          ? await window.SupabaseService.getCurrentUser()
          : (session ? session.user : null);

        if (session && user) {
          this.isAuthenticated = true;
          this.currentUserEmail = user.email || "";
        } else {
          this.isAuthenticated = false;
          this.currentUserEmail = "";
        }
      } catch (_) {
        this.isAuthenticated = false;
        this.currentUserEmail = "";
      }
      this.updateAdminUi();

      if (typeof window.SupabaseService.onAuthStateChange === 'function' && !this._authSubBound) {
        this._authSubBound = true;
        window.SupabaseService.onAuthStateChange((event, session) => {
          if (event === 'SIGNED_OUT' || !session || !session.user) {
            this.isAuthenticated = false;
            this.currentUserEmail = "";
            this.updateAdminUi();
          } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
            this.isAuthenticated = true;
            this.currentUserEmail = session.user.email || "";
            this.updateAdminUi();
          }
        });
      }
    }
  },

  handlePendingAdminActions() {
    if (this.pendingTeamEditorId !== undefined && this.pendingTeamEditorId !== null) {
      const tId = this.pendingTeamEditorId;
      this.pendingTeamEditorId = null;
      setTimeout(() => { this.openTeamEditorModal(tId); }, 200);
    }
    if (this.pendingScoreMatchId) {
      const mId = this.pendingScoreMatchId;
      this.pendingScoreMatchId = null;
      setTimeout(() => { this.openQuickScore(mId); }, 150);
    }
    if (this.pendingEditorMatchId) {
      const mId = this.pendingEditorMatchId;
      this.pendingEditorMatchId = null;
      setTimeout(() => { this.openMatchEditor(mId); }, 150);
    }
    if (this.pendingAddNewMatch) {
      this.pendingAddNewMatch = false;
      setTimeout(() => { this.openAddNewMatchModal(); }, 150);
    }
    if (this.pendingBatchSave) {
      this.pendingBatchSave = false;
      setTimeout(() => { this.saveBatchUploadedTeams(); }, 150);
    }
    if (this.pendingOpenMvpManager) {
      this.pendingOpenMvpManager = false;
      setTimeout(() => { this.openManageMvpModal(); }, 150);
    }
  },

  async loginWithSupabase() {
    const emailInput = document.getElementById("adminEmailInput");
    const passInput = document.getElementById("adminPasswordInput");
    const errorEl = document.getElementById("adminAuthErrorNote");
    const submitBtn = document.getElementById("btnSubmitSupabaseAuth");

    const email = (emailInput?.value || "").trim();
    const password = passInput?.value || "";

    if (errorEl) {
      errorEl.textContent = "";
      errorEl.style.display = "none";
    }

    if (!email || !email.includes("@")) {
      const msg = "⚠️ Masukkan alamat email panitia yang valid.";
      if (errorEl) {
        errorEl.textContent = msg;
        errorEl.style.display = "block";
      }
      return false;
    }

    if (!password || password.length < 6) {
      const msg = "⚠️ Password akun panitia minimal 6 karakter.";
      if (errorEl) {
        errorEl.textContent = msg;
        errorEl.style.display = "block";
      }
      return false;
    }

    if (!window.SupabaseService || typeof window.SupabaseService.signIn !== 'function') {
      const msg = "⚠️ Layanan Supabase belum siap. Silakan refresh halaman.";
      if (errorEl) {
        errorEl.textContent = msg;
        errorEl.style.display = "block";
      }
      return false;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "⏳ Memverifikasi Akun...";
    }

    try {
      const res = await window.SupabaseService.signIn(email, password);
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Masuk Mode Panitia (Supabase Auth) ➔";
      }

      if (!res.ok) {
        let errMsg = res.error || "Gagal masuk. Periksa kembali email dan password Anda.";
        if (errMsg.includes("Invalid login credentials")) {
          errMsg = "⚠️ Email atau Password Panitia salah. Pastikan akun sudah dibuat di Supabase Auth.";
        } else if (errMsg.includes("Email not confirmed")) {
          errMsg = "⚠️ Email belum dikonfirmasi di Supabase. Aktifkan auto-confirm di Authentication Settings.";
        }
        if (errorEl) {
          errorEl.textContent = errMsg;
          errorEl.style.display = "block";
        }
        return false;
      }

      // Berhasil Login Resmi Supabase Auth (status autentikasi dipegang sesi JWT Supabase, bukan flag storage)
      this.isAuthenticated = true;
      this.currentUserEmail = res.user?.email || email;
      this._clearLegacyAdminStorage();

      let adminRoleWarning = "";
      if (typeof window.SupabaseService.checkIsAdmin === 'function') {
        const admRes = await window.SupabaseService.checkIsAdmin();
        if (admRes && admRes.checked && !admRes.isAdmin) {
          adminRoleWarning = `⚠️ Akun "${this.currentUserEmail}" login, tetapi belum terdaftar di tabel public.admin_users Supabase sehingga perubahan TIDAK dapat disimpan ke database.`;
          window.SupabaseService.lastError = adminRoleWarning;
        }
      }

      if (emailInput) emailInput.value = "";
      if (passInput) passInput.value = "";

      const loginModal = document.getElementById("adminLoginModal");
      if (loginModal) loginModal.classList.remove("active");

      this.updateAdminUi();

      if (window.app && typeof app.showToast === "function") {
        app.showToast(adminRoleWarning || "✅ Login Panitia Berhasil (Hak Akses Database Aktif)");
      }
      if (adminRoleWarning) {
        alert(adminRoleWarning + "\n\nTambahkan email tersebut ke public.admin_users melalui SQL Editor Supabase.");
      }

      this.handlePendingAdminActions();
      return true;
    } catch (err) {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Masuk Mode Panitia (Supabase Auth) ➔";
      }
      if (errorEl) {
        errorEl.textContent = "⚠️ " + (err.message || "Terjadi kesalahan koneksi.");
        errorEl.style.display = "block";
      }
      return false;
    }
  },

  _bindAdminDelegation() {
    if (this._delegatedAdminBound) return;
    this._delegatedAdminBound = true;

    document.addEventListener("click", (e) => {
      const el = e.target && e.target.closest ? e.target.closest("[data-admin-action]") : null;
      if (!el) return;
      const act = el.dataset.adminAction;
      const idx = parseInt(el.dataset.idx || "0", 10);
      const pidx = parseInt(el.dataset.pidx || "0", 10);
      switch (act) {
        case "remove-scorer":
          this.removeScorer(idx);
          break;
        case "remove-card":
          this.removeCard(idx);
          break;
        case "remove-penalty-scorer":
          this.removePenaltyScorer(idx, el.dataset.prefix || "qs");
          break;
        case "edit-sponsor":
          this.editSponsor(el.dataset.tier || "platinum", el.dataset.sponsorId || "");
          break;
        case "delete-sponsor":
          this.deleteSponsor(el.dataset.tier || "platinum", el.dataset.sponsorId || "");
          break;
        case "edit-mvp":
          this.openEditMvpItemModal(el.dataset.mvpId || "");
          break;
        case "delete-mvp":
          this.deleteMvpItem(el.dataset.mvpId || "");
          break;
        case "edit-moment":
          this.editMoment(el.dataset.momentId || "");
          break;
        case "delete-moment":
          this.deleteMoment(el.dataset.momentId || "");
          break;
        case "trigger-single-photo":
          this.triggerSinglePhotoUpload(idx, pidx);
          break;
        case "remove-batch-player":
          this.removeBatchPlayer(idx, pidx);
          break;
        case "remove-batch-team":
          this.removeBatchTeam(idx);
          break;
        case "trigger-coach-photo":
          this.triggerCoachPhotoUpload(idx);
          break;
        case "trigger-manager-photo":
          this.triggerManagerPhotoUpload(idx);
          break;
        case "add-batch-player":
          this.addBatchPlayer(idx);
          break;
        case "open-paste-batch":
          this.openPasteTextForTeam(idx);
          break;
        case "resume-draft":
          this.resumeSavedDraft(el.dataset.draftType || "");
          break;
        case "discard-draft":
          this.discardSavedDraft(el.dataset.draftType || "");
          break;
        default:
          break;
      }
    });

    document.addEventListener("change", (e) => {
      const el = e.target && e.target.closest ? e.target.closest("[data-admin-change]") : null;
      if (!el) return;
      const ch = el.dataset.adminChange;
      const idx = parseInt(el.dataset.idx || "0", 10);
      const pidx = parseInt(el.dataset.pidx || "0", 10);
      switch (ch) {
        case "st5-check":
          this.onStarting5CheckChange(el.dataset.side || "home");
          break;
        case "batch-player-field":
          this.updateBatchPlayerField(idx, pidx, el.dataset.field || "name", el.value);
          break;
        case "batch-team-mapping":
          this.updateBatchTeamMapping(idx, el.value);
          break;
        case "batch-team-field":
          if (this.batchParsedTeams[idx] && el.dataset.field) {
            this.batchParsedTeams[idx][el.dataset.field] = el.value;
          }
          break;
        default:
          break;
      }
    });
  },

  bindAdminEvents() {
    this._bindAdminDelegation();
    const btnOpenAdmin = document.getElementById("btnOpenAdmin");
    if (btnOpenAdmin) {
      btnOpenAdmin.addEventListener("click", () => {
        if (this.isAuthenticated) {
          this.openAdminDashboard();
        } else {
          this.openLoginModal();
        }
      });
    }

    // Quick Score Save Form
    const scoreForm = document.getElementById("quickScoreForm");
    if (scoreForm) {
      scoreForm.addEventListener("submit", (e) => {
        e.preventDefault();
        this.saveQuickScore();
      });
    }

    // Settings Form
    const settingsForm = document.getElementById("adminSettingsForm");
    if (settingsForm) {
      settingsForm.addEventListener("submit", (e) => {
        e.preventDefault();
        this.saveSettings();
      });
    }

    // Batch Upload Drag & Drop Support
    const dropzone = document.getElementById("batchUploadDropzone");
    if (dropzone) {
      dropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropzone.classList.add("dragover");
      });
      dropzone.addEventListener("dragleave", () => {
        dropzone.classList.remove("dragover");
      });
      dropzone.addEventListener("drop", async (e) => {
        e.preventDefault();
        dropzone.classList.remove("dragover");
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          const file = e.dataTransfer.files[0];
          if (file.name.toLowerCase().endsWith(".zip")) {
            admin.handleBatchZipInput({ files: [file] });
          } else {
            const items = e.dataTransfer.items;
            if (items && items.length > 0 && items[0].webkitGetAsEntry) {
              const rawFiles = [];
              const readEntry = async (entry, currentPath = "") => {
                if (entry.isFile) {
                  return new Promise((resolve) => {
                    entry.file((f) => {
                      rawFiles.push({
                        file: f,
                        path: (currentPath ? currentPath + "/" : "") + f.name,
                        name: f.name,
                        readText: () => f.text(),
                        readArrayBuffer: () => f.arrayBuffer(),
                        readDataUrl: () => admin.compressImageToDataUrl(f)
                      });
                      resolve();
                    });
                  });
                } else if (entry.isDirectory) {
                  const dirReader = entry.createReader();
                  const readAllEntries = () => {
                    return new Promise((resolve) => {
                      const allEntries = [];
                      const readBatch = () => {
                        dirReader.readEntries(async (entries) => {
                          if (!entries || entries.length === 0) {
                            for (const ent of allEntries) {
                              await readEntry(ent, (currentPath ? currentPath + "/" : "") + entry.name);
                            }
                            resolve();
                          } else {
                            allEntries.push(...entries);
                            readBatch();
                          }
                        });
                      };
                      readBatch();
                    });
                  };
                  return await readAllEntries();
                }
              };
              for (let i = 0; i < items.length; i++) {
                const entry = items[i].webkitGetAsEntry();
                if (entry) await readEntry(entry);
              }
              if (rawFiles.length > 0) {
                await admin.processBatchFiles(rawFiles);
                return;
              }
            }
            admin.handleBatchDirectFilesInput({ files: e.dataTransfer.files });
          }
        }
      });
    }

    // GLOBAL ENTER-KEY GUARD: Mencegah tombol Enter menutup / submit form editor secara tidak sengaja
    document.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target && e.target.tagName === "INPUT") {
        const inputType = (e.target.type || "").toLowerCase();
        if (inputType === "submit" || inputType === "button" || e.target.id === "adminPinInput") return;
        const inEditor = e.target.closest("#teamEditorModal, #modalBatchUploadTeams, #matchEditorModal, #quickScoreModal, #sponsorEditorModal, #momentEditorModal, #youtubeLiveModal, #adminDashboardModal, #mediaHubModal, #footerEditorModal");
        if (inEditor) {
          e.preventDefault();
          e.stopPropagation();
          return false;
        }
      }
    }, true);

    // AUTO-DRAFT LIVE LISTENER: Simpan otomatis setiap ketikan di Form Tim agar tidak pernah hilang / isi ulang!
    const teamEditorModalEl = document.getElementById("teamEditorModal");
    if (teamEditorModalEl) {
      const triggerDraftSave = (e) => {
        if (e && e.target && e.target.id === "teamEditorSelectTarget") return;
        this.teamEditorDirty = true;
        this.scheduleTeamEditorDraftSave();
      };
      teamEditorModalEl.addEventListener("input", triggerDraftSave);
      teamEditorModalEl.addEventListener("change", triggerDraftSave);
    }

    // AUTO-DRAFT LIVE LISTENER: Simpan otomatis setiap edit di Folder / Batch Upload Tim
    const batchModalEl = document.getElementById("modalBatchUploadTeams");
    if (batchModalEl) {
      const triggerBatchDraftSave = () => {
        this.scheduleBatchUploadDraftSave();
      };
      batchModalEl.addEventListener("input", triggerBatchDraftSave);
      batchModalEl.addEventListener("change", triggerBatchDraftSave);
    }
  },

  updateAdminUi() {
    const btn = document.getElementById("btnOpenAdmin");
    const divider = document.getElementById("adminHeaderDivider");
    const mediaBtn = document.getElementById("btnQuickMediaHub");
    const iconEl = document.getElementById("adminHeaderIcon");
    const labelEl = document.getElementById("adminHeaderLabel");
    const dotEl = document.getElementById("adminActiveBadge");
    if (btn) {
      btn.style.display = this.isAuthenticated ? "inline-flex" : "none";
      btn.title = this.isAuthenticated ? "Panel Kontrol Panitia (Klik untuk Dashboard / Logout)" : "Masuk Mode Panitia";
      btn.classList.toggle("logged-in", this.isAuthenticated);
    }
    if (divider) {
      divider.style.display = this.isAuthenticated ? "inline-block" : "none";
    }
    if (mediaBtn) {
      mediaBtn.style.display = this.isAuthenticated ? "inline-flex" : "none";
    }
    if (iconEl) {
      iconEl.textContent = this.isAuthenticated ? "⚙️" : "🔒";
    }
    if (labelEl) {
      if (this.isAuthenticated) {
        labelEl.textContent = this.currentUserEmail ? `Panitia (${this.currentUserEmail.split('@')[0]})` : "Panitia Aktif";
      } else {
        labelEl.textContent = "Mode Panitia";
      }
    }
    const emailDisplay = document.getElementById("adminUserEmailDisplay");
    if (emailDisplay) {
      if (this.isAuthenticated && this.currentUserEmail) {
        emailDisplay.textContent = `Terverifikasi: ${this.currentUserEmail} (Supabase Auth)`;
        emailDisplay.style.display = "inline";
      } else {
        emailDisplay.style.display = "none";
      }
    }
    if (dotEl) {
      dotEl.style.display = this.isAuthenticated ? "block" : "none";
    }

    const mobileIcon = document.getElementById("mobileMenuAdminIcon");
    const mobileLabel = document.getElementById("mobileMenuAdminLabel");
    if (mobileIcon) mobileIcon.textContent = this.isAuthenticated ? "⚙️" : "🔐";
    if (mobileLabel) {
      if (this.isAuthenticated) {
        mobileLabel.textContent = this.currentUserEmail ? `Panel Panitia (${this.currentUserEmail.split('@')[0]})` : "Panel Kontrol Panitia";
      } else {
        mobileLabel.textContent = "Akses Masuk Panitia (Supabase Auth)";
      }
    }

    if (window.app) {
      try {
        if (typeof app.updateAdminVisibility === "function") app.updateAdminVisibility();
      } catch (e) { }
      try {
        if (typeof app.renderMatches === "function") app.renderMatches();
      } catch (e) { }
      try {
        if (typeof app.renderTeams === "function") app.renderTeams();
      } catch (e) { }
      try {
        if (typeof app.renderSponsors === "function") app.renderSponsors();
      } catch (e) { }
      try {
        if (typeof app.renderHeroBanner === "function") app.renderHeroBanner();
      } catch (e) { }
      try {
        if (typeof app.renderMoments === "function") app.renderMoments();
      } catch (e) { }
      try {
        if (typeof app.renderLiveStreamHero === "function") app.renderLiveStreamHero();
      } catch (e) { }
    }
  },

  openLoginModal() {
    const modal = document.getElementById("adminLoginModal");
    const emailInput = document.getElementById("adminEmailInput");
    const passInput = document.getElementById("adminPasswordInput");
    const errorEl = document.getElementById("adminAuthErrorNote");

    if (errorEl) {
      errorEl.textContent = "";
      errorEl.style.display = "none";
    }
    if (passInput) passInput.value = "";

    if (modal) modal.classList.add("active");
    setTimeout(() => {
      try {
        if (emailInput) emailInput.focus();
      } catch (e) { }
    }, 120);
  },

  openAdminDashboard() {
    const modal = document.getElementById("adminDashboardModal");
    try {
      this.populateSettingsForm();
    } catch (e) {
      console.warn("Error populating settings form:", e);
    }
    if (modal) modal.classList.add("active");
  },

  // OPEN QUICK SCORE EDITOR FOR A SPECIFIC MATCH
  openQuickScore(matchId) {
    if (!this.isAuthenticated) {
      this.pendingScoreMatchId = matchId;
      this.openLoginModal();
      app.showToast("🔒 Silakan login Mode Panitia untuk mengatur skor!");
      return;
    }

    this.activeMatchId = matchId;
    this.activeQuickMatchId = matchId;
    const match = app.store.data.matches.find(m => m.id === matchId);
    if (!match) return;

    // Bersihkan menit lama jika ada karakter petik ganda
    if (match.scorers) {
      match.scorers.forEach(s => {
        if (s.minute) {
          const d = s.minute.toString().replace(/[^0-9]/g, "");
          s.minute = (d || "1") + "'";
        }
      });
    }
    if (match.cards) {
      match.cards.forEach(c => {
        if (c.minute) {
          const d = c.minute.toString().replace(/[^0-9]/g, "");
          c.minute = (d || "1") + "'";
        }
      });
    }

    const home = app.store.getTeam(match.homeId) || { name: match.homePlaceholder || "TBD", shortName: "TBD" };
    const away = app.store.getTeam(match.awayId) || { name: match.awayPlaceholder || "TBD", shortName: "TBD" };

    const modal = document.getElementById("quickScoreModal");
    const cleanH = (home.shortName || home.name).replace(/\s*SMP\s*/gi, "").replace(/\s*SD\s*/gi, "").trim() || home.shortName;
    const cleanA = (away.shortName || away.name).replace(/\s*SMP\s*/gi, "").replace(/\s*SD\s*/gi, "").trim() || away.shortName;

    const badgeEl = document.getElementById("quickScoreMatchBadge");
    if (badgeEl) badgeEl.textContent = match.id;
    const titleEl = document.getElementById("quickScoreMatchTitle");
    if (titleEl) titleEl.textContent = `${cleanH} vs ${cleanA}`;

    document.getElementById("homeTeamLabel").textContent = home.shortName || home.name;
    document.getElementById("awayTeamLabel").textContent = away.shortName || away.name;

    let homeScoreVal = match.status === 'live'
      ? (match.homeScoreLive !== undefined && match.homeScoreLive !== null ? match.homeScoreLive : (match.homeScore || 0))
      : (match.homeScore !== undefined && match.homeScore !== null ? match.homeScore : (match.homeScoreLive || 0));
    let awayScoreVal = match.status === 'live'
      ? (match.awayScoreLive !== undefined && match.awayScoreLive !== null ? match.awayScoreLive : (match.awayScore || 0))
      : (match.awayScore !== undefined && match.awayScore !== null ? match.awayScore : (match.awayScoreLive || 0));

    // Sinkronkan selalu dengan catatan pencetak gol jika ada
    if (match.scorers && Array.isArray(match.scorers) && match.scorers.length > 0) {
      const hCount = match.scorers.filter(s => s.team === match.homeId).length;
      const aCount = match.scorers.filter(s => s.team === match.awayId).length;
      homeScoreVal = Math.max(parseInt(homeScoreVal, 10) || 0, hCount);
      awayScoreVal = Math.max(parseInt(awayScoreVal, 10) || 0, aCount);
    }

    document.getElementById("homeScoreDisplay").textContent = homeScoreVal;
    document.getElementById("awayScoreDisplay").textContent = awayScoreVal;

    const statusSelect = document.getElementById("matchStatusSelect");
    const uiStatus = (match.status === 'live' || match.status === 'finished') ? 'finished' : 'upcoming';
    if (statusSelect) statusSelect.value = uiStatus;
    this.updateStatusPills(uiStatus);

    // Dapatkan menit acuan awal
    let cur = parseInt((match.liveMinute || "1").replace(/[^0-9]/g, ""), 10) || 1;
    let initialMinute = String(Math.max(1, cur));

    const matchMinInput = document.getElementById("matchMinuteInput");
    if (matchMinInput) matchMinInput.value = `${initialMinute}'`;

    const goalMinInput = document.getElementById("goalMinuteInput");
    if (goalMinInput) {
      goalMinInput.dataset.manualEdit = "false";
      goalMinInput.value = `${initialMinute}'`;
      goalMinInput.placeholder = `${initialMinute}'`;
    }

    const cardMinInput = document.getElementById("cardMinuteInput");
    if (cardMinInput) {
      cardMinInput.dataset.manualEdit = "false";
      cardMinInput.value = `${initialMinute}'`;
      cardMinInput.placeholder = `${initialMinute}'`;
    }

    const foulMinDisp = document.getElementById("foulLiveMinuteDisplay");
    if (foulMinDisp) {
      foulMinDisp.textContent = `${initialMinute}'`;
    }

    const eventMinInput = document.getElementById("eventMinuteInput");
    if (eventMinInput) {
      eventMinInput.dataset.manualEdit = "false";
      eventMinInput.value = initialMinute;
      eventMinInput.placeholder = `Menit (${initialMinute}')`;
    }

    const syncNotice = document.getElementById("eventSyncNotice");
    if (syncNotice) {
      syncNotice.textContent = `Sinkron: ${initialMinute}'`;
      syncNotice.style.color = "var(--primary)";
    }

    if (statusSelect) {
      statusSelect.onchange = () => {
        this.updateStatusPills(statusSelect.value);
      };
    }

    this.ensureMatchLineup(match);
    this.renderAdminEventsList(match);
    this.populateGoalAssistSelectors(match);
    this.populateCardSelectors(match);
    this.populateSubstitutionSelectors(match);
    this.updateFoulDisplays(match);
    this.switchQuickScoreTab('score');

    // Setup penalty shootout section for knockout matches
    const isKnockout = (app.store && typeof app.store.isKnockoutMatch === "function")
      ? app.store.isKnockoutMatch(match)
      : (match.stage === "knockout" || /(QF|SF|FINAL|3RD)/i.test(match.id || ""));
    this._forcePenaltyVisible = false;
    const togglePenBtn = document.getElementById("btnTogglePenaltySection");
    if (togglePenBtn) togglePenBtn.style.display = isKnockout ? "inline-flex" : "none";
    const penaltySection = document.getElementById("penaltySection");
    if (penaltySection) {
      if (isKnockout) {
        const hLabel = document.getElementById("penaltyHomeLabel");
        const aLabel = document.getElementById("penaltyAwayLabel");
        if (hLabel) hLabel.textContent = home.shortName || home.name;
        if (aLabel) aLabel.textContent = away.shortName || away.name;

        const penWinnerSelect = document.getElementById("penaltyWinnerSelect");
        if (penWinnerSelect) {
          penWinnerSelect.innerHTML = `
            <option value="">-- Pilih Tim Pemenang Adu Penalti --</option>
            <option value="${match.homeId}">${home.shortName || home.name}</option>
            <option value="${match.awayId}">${away.shortName || away.name}</option>
          `;
          penWinnerSelect.value = match.penaltyWinner || "";
        }

        const penHInput = document.getElementById("penaltyHomeScore");
        const penAInput = document.getElementById("penaltyAwayScore");
        if (penHInput) penHInput.value = (match.penaltyHomeScore !== null && match.penaltyHomeScore !== undefined) ? match.penaltyHomeScore : "";
        if (penAInput) penAInput.value = (match.penaltyAwayScore !== null && match.penaltyAwayScore !== undefined) ? match.penaltyAwayScore : "";

        this.populatePenaltyScorerUI(match, "qs");
        this.checkPenaltySectionVisibility(match, homeScoreVal, awayScoreVal);
      } else {
        penaltySection.style.display = "none";
      }
    }

    modal.classList.add("active");
    document.body.classList.add("modal-open");
  },

  togglePenaltySection() {
    const match = app.store.data.matches.find(m => m.id === this.activeMatchId);
    if (!match) return;
    const penaltySection = document.getElementById("penaltySection");
    if (!penaltySection) return;
    const isCurrentlyVisible = penaltySection.style.display === "block";
    this._forcePenaltyVisible = !isCurrentlyVisible;
    penaltySection.style.display = this._forcePenaltyVisible ? "block" : "none";
  },

  _isKnockoutMatch(match) {
    if (!match) return false;
    if (app.store && typeof app.store.isKnockoutMatch === "function") {
      return app.store.isKnockoutMatch(match);
    }
    return match.stage !== "group" && (match.stage === "knockout" || /(QF|SF|FINAL|3RD)/i.test(match.id || ""));
  },

  _applyPenaltyInputsToMatch(match, penHRaw, penARaw, penWinnerRaw, hScore = null, aScore = null) {
    const penHVal = (penHRaw !== "" && penHRaw !== null && penHRaw !== undefined) ? parseInt(penHRaw, 10) : NaN;
    const penAVal = (penARaw !== "" && penARaw !== null && penARaw !== undefined) ? parseInt(penARaw, 10) : NaN;
    const hasPenH = !isNaN(penHVal);
    const hasPenA = !isNaN(penAVal);
    const penWinner = penWinnerRaw || (hasPenH && hasPenA ? (penHVal > penAVal ? match.homeId : (penAVal > penHVal ? match.awayId : null)) : null);
    const hasAnyPenalty = hasPenH || hasPenA || Boolean(penWinner);

    if (this._isKnockoutMatch(match) && hasAnyPenalty) {
      if (hasPenH) match.penaltyHomeScore = penHVal;
      else delete match.penaltyHomeScore;
      if (hasPenA) match.penaltyAwayScore = penAVal;
      else delete match.penaltyAwayScore;
      if (penWinner) match.penaltyWinner = penWinner;
      else delete match.penaltyWinner;
      return true;
    }

    if (!this._isKnockoutMatch(match) || !hasAnyPenalty || (hScore !== null && aScore !== null && hScore !== aScore && !hasAnyPenalty)) {
      delete match.penaltyHomeScore;
      delete match.penaltyAwayScore;
      delete match.penaltyWinner;
    }
    return false;
  },

  checkPenaltySectionVisibility(match, hScore, aScore) {
    const penaltySection = document.getElementById("penaltySection");
    if (!penaltySection) return;
    if (!this._isKnockoutMatch(match)) {
      penaltySection.style.display = "none";
      return;
    }
    const h = (hScore !== undefined) ? parseInt(hScore, 10) : parseInt(document.getElementById("homeScoreDisplay").textContent, 10);
    const a = (aScore !== undefined) ? parseInt(aScore, 10) : parseInt(document.getElementById("awayScoreDisplay").textContent, 10);

    const hasSavedPenalty = Boolean(
      match.penaltyWinner ||
      (match.penaltyHomeScore !== null && match.penaltyHomeScore !== undefined) ||
      (match.penaltyAwayScore !== null && match.penaltyAwayScore !== undefined)
    );
    if (h === a || hasSavedPenalty || this._forcePenaltyVisible) {
      penaltySection.style.display = "block";
    } else {
      penaltySection.style.display = "none";
    }
  },

  updatePenaltyWinnerSuggestion() {
    const penH = parseInt(document.getElementById("penaltyHomeScore")?.value, 10);
    const penA = parseInt(document.getElementById("penaltyAwayScore")?.value, 10);
    const match = app.store.data.matches.find(m => m.id === this.activeMatchId);
    if (!match) return;
    const penWinnerSelect = document.getElementById("penaltyWinnerSelect");
    if (!penWinnerSelect) return;

    if (!isNaN(penH) && !isNaN(penA)) {
      if (penH > penA) {
        penWinnerSelect.value = match.homeId;
      } else if (penA > penH) {
        penWinnerSelect.value = match.awayId;
      }
    }
  },

  setStatus(status) {
    if (status === 'live') status = 'finished';
    const statusSelect = document.getElementById("matchStatusSelect");
    if (statusSelect) statusSelect.value = status;
    this.updateStatusPills(status);

    const minInput = document.getElementById("matchMinuteInput");
    const match = app.store.getMatch(this.activeMatchId);

    if (match) {
      match.status = status;
      delete match.liveStartedAt;
      match.isTimerPaused = false;
      delete match.liveElapsedSec;
      delete match.liveClockDisplay;

      const hDisplay = document.getElementById("homeScoreDisplay");
      const aDisplay = document.getElementById("awayScoreDisplay");
      if (hDisplay && aDisplay) {
        let hScore = parseInt(hDisplay.textContent, 10) || 0;
        let aScore = parseInt(aDisplay.textContent, 10) || 0;
        if (match.scorers && Array.isArray(match.scorers) && match.scorers.length > 0) {
          const hCount = match.scorers.filter(s => s.team === match.homeId).length;
          const aCount = match.scorers.filter(s => s.team === match.awayId).length;
          hScore = Math.max(hScore, hCount);
          aScore = Math.max(aScore, aCount);
        }
        if (status === "finished") {
          match.homeScore = hScore;
          match.awayScore = aScore;
          match.homeScoreLive = hScore;
          match.awayScoreLive = aScore;
        } else {
          match.homeScore = null;
          match.awayScore = null;
          match.homeScoreLive = null;
          match.awayScoreLive = null;
        }
      }
      app.store.saveData();
      if (window.SupabaseService && window.SupabaseService.syncMatch) {
        window.SupabaseService.syncMatch(match);
      }
      this.checkPenaltySectionVisibility(match);
    }
  },

  updateStatusPills(status) {
    document.querySelectorAll(".status-pill-btn").forEach(btn => {
      const bStatus = btn.dataset.status;
      btn.classList.remove("active", "active-upcoming", "active-finished");
      if (bStatus === status) {
        btn.classList.add("active", `active-${status}`);
      }
    });
  },

  async finishMatchDirectly() {
    const match = app.store.data.matches.find(m => m.id === this.activeMatchId);
    if (!match) return;

    let hScore = parseInt(document.getElementById("homeScoreDisplay").textContent, 10) || 0;
    let aScore = parseInt(document.getElementById("awayScoreDisplay").textContent, 10) || 0;
    if (match.scorers && Array.isArray(match.scorers) && match.scorers.length > 0) {
      const hCount = match.scorers.filter(s => s.team === match.homeId).length;
      const aCount = match.scorers.filter(s => s.team === match.awayId).length;
      hScore = Math.max(hScore, hCount);
      aScore = Math.max(aScore, aCount);
    }
    const home = app.store.getTeam(match.homeId);
    const away = app.store.getTeam(match.awayId);
    const hName = home ? (home.shortName || home.name) : "Home";
    const aName = away ? (away.shortName || away.name) : "Away";

    const isKnockout = this._isKnockoutMatch(match);
    if (isKnockout && hScore === aScore) {
      const penWinner = document.getElementById("penaltyWinnerSelect") ? document.getElementById("penaltyWinnerSelect").value : "";
      const penH = document.getElementById("penaltyHomeScore") ? document.getElementById("penaltyHomeScore").value : "";
      const penA = document.getElementById("penaltyAwayScore") ? document.getElementById("penaltyAwayScore").value : "";
      if (!penWinner && (!penH || !penA)) {
        this.setStatus("finished");
        this.checkPenaltySectionVisibility(match, hScore, aScore);
        alert(`⚠️ Pertandingan babak gugur berakhir seri (${hScore} - ${aScore}).\n\nSesuai Juknis, silakan isi skor adu penalti atau tentukan tim pemenang lolos pada kotak 'Adu Penalti' di bawah.`);
        return;
      }
    }

    if (confirm(`Akhiri & Selesaikan Pertandingan Ini?\n\nSkor Akhir: ${hName} ${hScore} - ${aScore} ${aName}\n\nStatus akan langsung disimpan sebagai SELESAI (Finished) dan klasemen akan langsung terupdate.`)) {
      await this.saveQuickScore("finished");
    }
  },

  // Helper Menit Pertandingan & Sinkronisasi Kejadian
  liveTimerInterval: null,

  stopLiveTimer() {
    if (this.liveTimerInterval) {
      clearInterval(this.liveTimerInterval);
      this.liveTimerInterval = null;
    }
  },

  startLiveTimer() {
    this.stopLiveTimer();
  },

  toggleLiveTimer() {
    this.stopLiveTimer();
  },

  stepMatchMinute(delta) {
    const input = document.getElementById("matchMinuteInput");
    const matchId = this.activeMatchId || this.activeQuickMatchId;
    if (!matchId) return;
    const match = app.store.getMatch(matchId);
    if (!match) return;

    let cur = parseInt((input?.value || match.liveMinute || "1").replace(/[^0-9]/g, ""), 10) || 1;
    let next = Math.max(1, cur + delta);
    const nextStr = `${next}'`;

    if (input) input.value = nextStr;
    this.syncEventMinute(next);

    match.liveMinute = nextStr;
    app.store.saveData();

    if (window.SupabaseService && window.SupabaseService.syncMatch) {
      window.SupabaseService.syncMatch(match);
    }
    app.renderCurrentView();
    app.refreshActiveMatchDetail();
    app.showToast(`⏱️ Menit acuan disetel ke ${nextStr}`);
  },

  syncEventMinute(val) {
    const clean = (val || "").toString().replace(/[^0-9]/g, "") || "1";
    const formatted = `${clean}'`;

    // 1. Goal Minute Input (Otomatis template live minute)
    const goalInput = document.getElementById("goalMinuteInput");
    if (goalInput) {
      goalInput.placeholder = formatted;
      if (document.activeElement !== goalInput && goalInput.dataset.manualEdit !== "true") {
        goalInput.value = formatted;
      }
    }

    // 2. Card Minute Input (Otomatis template live minute)
    const cardInput = document.getElementById("cardMinuteInput");
    if (cardInput) {
      cardInput.placeholder = formatted;
      if (document.activeElement !== cardInput && cardInput.dataset.manualEdit !== "true") {
        cardInput.value = formatted;
      }
    }

    // 3. Foul Live Minute Display (Badge live minute di tab foul)
    const foulMinDisp = document.getElementById("foulLiveMinuteDisplay");
    if (foulMinDisp) {
      foulMinDisp.textContent = formatted;
    }

    // 4. Legacy eventMinuteInput
    const eventInput = document.getElementById("eventMinuteInput");
    const syncNotice = document.getElementById("eventSyncNotice");
    if (eventInput) {
      eventInput.placeholder = `Menit (${formatted})`;
      // Hanya timpa otomatis jika pengguna belum mengetik menit manual untuk kejadian tersebut
      if (!eventInput.dataset.manualEdit || eventInput.dataset.manualEdit === "false") {
        eventInput.value = clean;
      }
    }
    if (syncNotice) {
      if (clean) {
        syncNotice.textContent = `Sinkron: ${formatted}`;
        syncNotice.style.color = "var(--primary)";
      } else {
        syncNotice.textContent = "Sinkron ke Menit Laga";
        syncNotice.style.color = "var(--text-subtle)";
      }
    }
  },

  onEventMinuteChange(el) {
    const syncNotice = document.getElementById("eventSyncNotice");
    if (el && el.value.trim() !== "") {
      el.dataset.manualEdit = "true";
      if (syncNotice) {
        syncNotice.textContent = `Manual: ${el.value.trim()}'`;
        syncNotice.style.color = "var(--card-yellow)";
      }
    } else if (el) {
      el.dataset.manualEdit = "false";
      const matchMin = (document.getElementById("matchMinuteInput")?.value || "").replace(/[^0-9]/g, "");
      this.syncEventMinute(matchMin);
    }
  },

  useCurrentLiveMinute() {
    const matchMin = (document.getElementById("matchMinuteInput")?.value || "").replace(/[^0-9]/g, "");
    const eventInput = document.getElementById("eventMinuteInput");
    if (eventInput) {
      eventInput.value = matchMin || "1";
      eventInput.dataset.manualEdit = "false";
      eventInput.focus();
      this.syncEventMinute(matchMin || "1");
      app.showToast(`⏱️ Menit kejadian disamakan ke ${eventInput.value}'`);
    }
  },

  getFormattedEventMinute() {
    const eventInput = document.getElementById("eventMinuteInput");
    const matchMinInput = document.getElementById("matchMinuteInput");

    let raw = (eventInput?.value || "").trim();
    // Jika kolom kejadian kosong, otomatis ambil dari Menit Laga di atas
    if (!raw) {
      raw = (matchMinInput?.value || "").trim();
    }
    const digits = raw.replace(/[^0-9]/g, "");
    return (digits || "1") + "'";
  },

  // Increment / Decrement score helpers
  adjustScore(side, delta) {
    const el = document.getElementById(`${side}ScoreDisplay`);
    if (!el) return;
    let current = parseInt(el.textContent, 10) || 0;
    current = Math.max(0, current + delta);
    el.textContent = current;
    const match = app.store.data.matches.find(m => m.id === this.activeMatchId);
    if (match) {
      if (side === "home") {
        match.homeScore = current;
        match.homeScoreLive = current;
      } else {
        match.awayScore = current;
        match.awayScoreLive = current;
      }
      this.checkPenaltySectionVisibility(match);
    }
  },

  // ==========================================
  // QUICK SCORE TABS CONTROLLER & SYSTEM
  // ==========================================
  switchQuickScoreTab(tabName) {
    const tabs = ['score', 'goal', 'card', 'foul'];
    tabs.forEach(t => {
      const btn = document.getElementById(`qsTabBtn_${t}`);
      const panel = document.getElementById(`qsPanel_${t}`);
      if (btn) btn.classList.toggle('active', t === tabName);
      if (panel) panel.style.display = (t === tabName) ? 'block' : 'none';
    });

    const matchId = this.activeMatchId || this.activeQuickMatchId;
    const match = app.store.data.matches.find(m => m.id === matchId);
    if (!match) return;

    // Pastikan menit live terkini selalu terisi ke tab kejadian laga
    const curMin = (document.getElementById("matchMinuteInput")?.value || match.liveMinute || "1'").trim();
    const cleanMin = curMin.replace(/[^0-9]/g, "") || "1";
    const formatted = `${cleanMin}'`;

    if (tabName === 'goal') {
      const gInput = document.getElementById("goalMinuteInput");
      if (gInput && (!gInput.value || gInput.dataset.manualEdit !== "true")) {
        gInput.value = formatted;
        gInput.placeholder = formatted;
      }
      this.populateGoalAssistSelectors(match);
    } else if (tabName === 'card') {
      const cInput = document.getElementById("cardMinuteInput");
      if (cInput && (!cInput.value || cInput.dataset.manualEdit !== "true")) {
        cInput.value = formatted;
        cInput.placeholder = formatted;
      }
      this.populateCardSelectors(match);
    } else if (tabName === 'foul') {
      const foulMinDisp = document.getElementById("foulLiveMinuteDisplay");
      if (foulMinDisp) foulMinDisp.textContent = formatted;
      this.updateFoulDisplays(match);
    }
  },

  useLiveMinuteFor(inputId) {
    const matchMin = (document.getElementById("matchMinuteInput")?.value || "").replace(/[^0-9]/g, "") || "1";
    const target = document.getElementById(inputId);
    if (target) {
      target.dataset.manualEdit = "false";
      target.value = `${matchMin}'`;
      target.placeholder = `${matchMin}'`;
      app.showToast(`⏱️ Menit disinkronkan ke live: ${target.value}`);
    }
  },

  ensureMatchLineup(match) {
    if (!match.lineup) match.lineup = {};
    if (!match.lineup.home) match.lineup.home = { onCourt: [], bench: [] };
    if (!match.lineup.away) match.lineup.away = { onCourt: [], bench: [] };

    const home = app.store.getTeam(match.homeId);
    const away = app.store.getTeam(match.awayId);

    // Inisialisasi tim home jika belum ada 5 pemain onCourt
    if ((!match.lineup.home.onCourt || match.lineup.home.onCourt.length === 0) && home && Array.isArray(home.players)) {
      const pNames = home.players.map(p => p.name).filter(Boolean);
      match.lineup.home.onCourt = pNames.slice(0, 5);
      match.lineup.home.bench = pNames.slice(5);
    }

    // Inisialisasi tim away jika belum ada 5 pemain onCourt
    if ((!match.lineup.away.onCourt || match.lineup.away.onCourt.length === 0) && away && Array.isArray(away.players)) {
      const pNames = away.players.map(p => p.name).filter(Boolean);
      match.lineup.away.onCourt = pNames.slice(0, 5);
      match.lineup.away.bench = pNames.slice(5);
    }

    if (!Array.isArray(match.substitutions)) match.substitutions = [];
    if (match.homeFouls === undefined || match.homeFouls === null) match.homeFouls = 0;
    if (match.awayFouls === undefined || match.awayFouls === null) match.awayFouls = 0;
  },

  renderStarting5UI(match) {
    const container = document.getElementById("starting5Container");
    if (!container) return;
    this.ensureMatchLineup(match);

    const home = app.store.getTeam(match.homeId) || { name: match.homePlaceholder || "Home", players: [] };
    const away = app.store.getTeam(match.awayId) || { name: match.awayPlaceholder || "Away", players: [] };

    const renderTeamLineupPicker = (team, side, teamTitle) => {
      const onCourt = match.lineup[side]?.onCourt || [];
      const players = team.players || [];

      return `
        <div style="background: var(--bg-surface-elevated); border: 1px solid var(--border-color); border-radius: var(--radius-md); padding: 10px; margin-bottom: 10px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
            <strong style="font-size: 0.82rem; color: var(--text-main);">${_adminEsc(teamTitle)}</strong>
            <span id="st5_badge_${_adminEsc(side)}" style="font-size: 0.7rem; font-weight: 800; color: ${onCourt.length === 5 ? '#10b981' : '#f59e0b'}; background: rgba(0,0,0,0.3); padding: 2px 8px; border-radius: 999px;">
              ${onCourt.length} / 5 Terpilih
            </span>
          </div>
          <div style="display: grid; grid-template-columns: 1fr; gap: 4px; max-height: 160px; overflow-y: auto; padding-right: 4px;">
            ${players.length === 0 ? `<div style="font-size:0.75rem; color:var(--text-muted);">Belum ada skuad pemain terdaftar di tim ini.</div>` : players.map(p => {
        const isChecked = onCourt.includes(p.name);
        return `
                <label style="display: flex; align-items: center; justify-content: space-between; background: rgba(255,255,255,0.03); padding: 6px 8px; border-radius: 6px; font-size: 0.78rem; cursor: pointer; border-left: 3px solid ${isChecked ? '#10b981' : '#64748b'};">
                  <div style="display: flex; align-items: center; gap: 8px;">
                    <input type="checkbox" name="st5_${_adminEsc(side)}" value="${_adminEsc(p.name)}" ${isChecked ? 'checked' : ''} data-admin-change="st5-check" data-side="${_adminEsc(side)}" style="cursor: pointer;">
                    <span style="font-weight: 700; color: #94a3b8;">#${_adminEsc(p.no || '-')}</span>
                    <span style="color: var(--text-main); font-weight: 600;">${_adminEsc(p.name)}</span>
                  </div>
                  <span style="font-size: 0.7rem; color: var(--text-muted);">${_adminEsc(p.pos || 'Pemain')}</span>
                </label>
              `;
      }).join("")}
          </div>
        </div>
      `;
    };

    container.innerHTML = `
      <div style="display: grid; grid-template-columns: 1fr; gap: 6px;">
        ${renderTeamLineupPicker(home, 'home', `🏠 ${home.name} (Starting 5)`)}
        ${renderTeamLineupPicker(away, 'away', `✈️ ${away.name} (Starting 5)`)}
      </div>
      <div style="margin-top: 10px; display: flex; justify-content: flex-end;">
        <button type="button" class="btn btn-primary btn-sm" onclick="admin.saveStarting5()" style="padding: 8px 16px; font-weight: 800;">
          💾 Konfirmasi &amp; Kunci Starting 5
        </button>
      </div>
    `;
  },

  onStarting5CheckChange(side) {
    const checked = Array.from(document.querySelectorAll(`input[name="st5_${side}"]:checked`));
    const badge = document.getElementById(`st5_badge_${side}`);
    if (badge) {
      badge.textContent = `${checked.length} / 5 Terpilih`;
      badge.style.color = checked.length === 5 ? '#10b981' : '#f59e0b';
    }
  },

  saveStarting5() {
    const matchId = this.activeMatchId || this.activeQuickMatchId;
    const match = app.store.data.matches.find(m => m.id === matchId);
    if (!match) return;

    const homeChecked = Array.from(document.querySelectorAll(`input[name="st5_home"]:checked`)).map(el => el.value);
    const awayChecked = Array.from(document.querySelectorAll(`input[name="st5_away"]:checked`)).map(el => el.value);

    if (homeChecked.length !== 5 && homeChecked.length > 0) {
      if (!confirm(`Pemain on-court tim Home ada ${homeChecked.length} (aturan standar futsal: 5 pemain). Lanjutkan simpan susunan ini?`)) return;
    }
    if (awayChecked.length !== 5 && awayChecked.length > 0) {
      if (!confirm(`Pemain on-court tim Away ada ${awayChecked.length} (aturan standar futsal: 5 pemain). Lanjutkan simpan susunan ini?`)) return;
    }

    const homeTeam = app.store.getTeam(match.homeId);
    const awayTeam = app.store.getTeam(match.awayId);

    const homeAll = (homeTeam?.players || []).map(p => p.name);
    const awayAll = (awayTeam?.players || []).map(p => p.name);

    match.lineup = {
      home: {
        onCourt: homeChecked,
        bench: homeAll.filter(name => !homeChecked.includes(name))
      },
      away: {
        onCourt: awayChecked,
        bench: awayAll.filter(name => !awayChecked.includes(name))
      }
    };

    app.store.saveData();
    if (window.SupabaseService && window.SupabaseService.syncMatch) {
      window.SupabaseService.syncMatch(match);
    }
    app.showToast("✅ Susunan Starting 5 berhasil dikonfirmasi!");
    this.populateGoalAssistSelectors(match);
    this.populateCardSelectors(match);
    this.populateSubstitutionSelectors(match);
    this.switchQuickScoreTab('score');
    if (typeof app.refreshActiveMatchDetail === 'function') app.refreshActiveMatchDetail();
  },

  populateGoalAssistSelectors(match) {
    const teamSelect = document.getElementById("goalTeamSelect");
    if (!teamSelect) return;
    this.ensureMatchLineup(match);

    const home = app.store.getTeam(match.homeId);
    const away = app.store.getTeam(match.awayId);

    teamSelect.innerHTML = `
      <option value="">-- Pilih Tim Pencetak Gol --</option>
      ${home ? `<option value="${_adminEsc(home.id)}">${_adminEsc(home.name)}</option>` : ''}
      ${away ? `<option value="${_adminEsc(away.id)}">${_adminEsc(away.name)}</option>` : ''}
    `;

    this.onGoalTeamChange();
  },

  onGoalTeamChange() {
    const teamSelect = document.getElementById("goalTeamSelect");
    const scorerSelect = document.getElementById("goalScorerSelect");
    const ogCheck = document.getElementById("goalIsOwnGoal");
    if (!teamSelect || !scorerSelect) return;

    const matchId = this.activeMatchId || this.activeQuickMatchId;
    const match = app.store.data.matches.find(m => m.id === matchId);
    if (!match) return;

    const teamId = teamSelect.value;
    if (!teamId) {
      scorerSelect.innerHTML = `<option value="">Pilih Pencetak Gol</option>`;
      if (ogCheck) ogCheck.checked = false;
      return;
    }

    const team = app.store.getTeam(teamId);
    const oppTeamId = teamId === match.homeId ? match.awayId : match.homeId;
    const oppTeam = app.store.getTeam(oppTeamId);

    const isOg = Boolean(ogCheck && ogCheck.checked);
    if (isOg) {
      this.toggleOwnGoalMode(true);
      return;
    }

    let players = (team?.players || []).slice().sort((a, b) => (Number(a.no) || 99) - (Number(b.no) || 99));
    const oppPlayers = (oppTeam?.players || []).slice().sort((a, b) => (Number(a.no) || 99) - (Number(b.no) || 99));

    // Jika skuad belum terisi di memori lokal, tarik langsung secara realtime dari Supabase
    if (players.length === 0 && window.SupabaseService && typeof window.SupabaseService.fetchTeamFull === 'function') {
      window.SupabaseService.fetchTeamFull(teamId).then(remTeam => {
        if (remTeam && Array.isArray(remTeam.players) && remTeam.players.length > 0) {
          if (team) team.players = remTeam.players;
          const stTeam = app.store.getTeam(teamId);
          if (stTeam) stTeam.players = remTeam.players;
          app.store.saveData();
          admin.onGoalTeamChange();
        }
      });
    }

    scorerSelect.innerHTML = `
      <option value="">-- Pilih Pencetak Gol (Semua Pemain) --</option>
      <optgroup label="⚡ OPSI GOL BUNUH DIRI (OWN GOAL)">
        <option value="Gol Bunuh Diri (GBD)">⚡ Gol Bunuh Diri / Own Goal (Umum)</option>
        ${oppTeam ? oppPlayers.map(p => `
          <option value="${_adminEsc(p.name)} (GBD)">⚡ #${_adminEsc(p.no || '-')} ${_adminEsc(p.name)} (Gol Bunuh Diri ${_adminEsc(oppTeam.shortName || oppTeam.name)})</option>
        `).join("") : ''}
      </optgroup>
      <optgroup label="⚽ Pemain ${_adminEsc(team?.name || 'Tim')}">
        ${players.length > 0 ? players.map(p => `
          <option value="${_adminEsc(p.name)}">#${_adminEsc(p.no || '-')} ${_adminEsc(p.name)} (${_adminEsc(p.pos || 'Pemain')})</option>
        `).join("") : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map(n => `
          <option value="Pemain #${n}">#${n} Pemain #${n}</option>
        `).join("")}
      </optgroup>
    `;
  },

  toggleOwnGoalMode(isOg) {
    const teamSelect = document.getElementById("goalTeamSelect");
    const scorerSelect = document.getElementById("goalScorerSelect");
    const ogCheck = document.getElementById("goalIsOwnGoal");
    if (!teamSelect || !scorerSelect) return;

    if (ogCheck) ogCheck.checked = Boolean(isOg);

    const matchId = this.activeMatchId || this.activeQuickMatchId;
    const match = app.store.data.matches.find(m => m.id === matchId);
    if (!match) return;

    const teamId = teamSelect.value;
    if (!teamId) {
      this.onGoalTeamChange();
      return;
    }

    const oppTeamId = teamId === match.homeId ? match.awayId : match.homeId;
    const oppTeam = app.store.getTeam(oppTeamId);

    if (isOg) {
      const oppPlayers = (oppTeam?.players || []).slice().sort((a, b) => (Number(a.no) || 99) - (Number(b.no) || 99));

      scorerSelect.innerHTML = `
        <option value="Gol Bunuh Diri (GBD)">⚡ Gol Bunuh Diri / Own Goal (Umum)</option>
        ${oppTeam ? `
          <optgroup label="⚡ Pemain ${_adminEsc(oppTeam.name)} (Pelaku Bunuh Diri)">
            ${oppPlayers.map(p => `
              <option value="${_adminEsc(p.name)} (GBD)">⚡ #${_adminEsc(p.no || '-')} ${_adminEsc(p.name)} (${_adminEsc(oppTeam.shortName || oppTeam.name)})</option>
            `).join("")}
          </optgroup>
        ` : ''}
      `;
    } else {
      this.onGoalTeamChange();
    }
  },

  onGoalScorerChange() {
    const scorerSelect = document.getElementById("goalScorerSelect");
    const ogCheck = document.getElementById("goalIsOwnGoal");
    if (!scorerSelect) return;
    const val = scorerSelect.value || "";
    const isOg = val.includes("(GBD)") || val.toLowerCase().includes("bunuh diri") || val.toLowerCase().includes("own goal");
    if (ogCheck) ogCheck.checked = isOg;
  },

  addGoalWithAssist() {
    const matchId = this.activeMatchId || this.activeQuickMatchId;
    const match = app.store.data.matches.find(m => m.id === matchId);
    if (!match) return;

    const teamId = document.getElementById("goalTeamSelect")?.value;
    const scorer = document.getElementById("goalScorerSelect")?.value;
    let minute = document.getElementById("goalMinuteInput")?.value?.trim() || "";

    if (!teamId || !scorer) {
      alert("Harap pilih tim dan pemain yang mencetak gol!");
      return;
    }

    if (!minute) {
      const matchMin = (document.getElementById("matchMinuteInput")?.value || "").replace(/[^0-9]/g, "");
      minute = (matchMin || "1") + "'";
    } else {
      const cleanMin = minute.replace(/[^0-9]/g, "");
      minute = (cleanMin || "1") + "'";
    }

    const isOwnGoal = Boolean(
      document.getElementById("goalIsOwnGoal")?.checked ||
      scorer.includes("(GBD)") ||
      scorer.toLowerCase().includes("bunuh diri") ||
      scorer.toLowerCase().includes("own goal")
    );

    if (!match.scorers) match.scorers = [];
    match.scorers.push({
      team: teamId,
      player: scorer,
      minute: minute,
      isOwnGoal: isOwnGoal
    });

    // Perbarui statistik pemain (HANYA jika bukan gol bunuh diri)
    if (!isOwnGoal) {
      const team = app.store.getTeam(teamId);
      const pScorer = team?.players.find(x => x.name === scorer);
      if (pScorer) pScorer.goals = (pScorer.goals || 0) + 1;
    }

    // Auto increment skor laga
    const hCount = match.scorers.filter(s => s.team === match.homeId).length;
    const aCount = match.scorers.filter(s => s.team === match.awayId).length;
    const curH = parseInt(document.getElementById("homeScoreDisplay").textContent, 10) || 0;
    const curA = parseInt(document.getElementById("awayScoreDisplay").textContent, 10) || 0;
    document.getElementById("homeScoreDisplay").textContent = Math.max(curH, hCount);
    document.getElementById("awayScoreDisplay").textContent = Math.max(curA, aCount);

    app.store.saveData();
    if (window.SupabaseService && window.SupabaseService.syncMatch) {
      window.SupabaseService.syncMatch(match);
    }

    this.renderAdminEventsList(match);
    const teamObj = app.store.getTeam(teamId);
    if (isOwnGoal) {
      app.showToast(`⚡ Gol Bunuh Diri (Own Goal) dicatat! Poin untuk ${teamObj?.shortName || teamObj?.name || 'Tim'} - Menit ${minute}`);
    } else {
      app.showToast(`⚽ Gol dicatat: ${scorer} - Menit ${minute}`);
    }

    const ogCheck = document.getElementById("goalIsOwnGoal");
    if (ogCheck) ogCheck.checked = false;

    const goalInput = document.getElementById("goalMinuteInput");
    if (goalInput) {
      goalInput.dataset.manualEdit = "false";
      const liveMin = (document.getElementById("matchMinuteInput")?.value || match.liveMinute || "1'").trim();
      goalInput.value = liveMin;
      goalInput.placeholder = liveMin;
    }

    this.switchQuickScoreTab('score');
    if (typeof app.refreshActiveMatchDetail === 'function') app.refreshActiveMatchDetail();
  },

  populateCardSelectors(match) {
    const teamSelect = document.getElementById("cardTeamSelect");
    if (!teamSelect) return;
    this.ensureMatchLineup(match);

    const home = app.store.getTeam(match.homeId);
    const away = app.store.getTeam(match.awayId);

    teamSelect.innerHTML = `
      <option value="">-- Pilih Tim Penerima Kartu --</option>
      ${home ? `<option value="${_adminEsc(home.id)}">${_adminEsc(home.name)}</option>` : ''}
      ${away ? `<option value="${_adminEsc(away.id)}">${_adminEsc(away.name)}</option>` : ''}
    `;

    this.onCardTeamChange();
  },

  onCardTeamChange() {
    const teamSelect = document.getElementById("cardTeamSelect");
    const recSelect = document.getElementById("cardRecipientSelect");
    if (!teamSelect || !recSelect) return;

    const matchId = this.activeMatchId || this.activeQuickMatchId;
    const match = app.store.data.matches.find(m => m.id === matchId);
    if (!match) return;

    const teamId = teamSelect.value;
    if (!teamId) {
      recSelect.innerHTML = `<option value="">-- Pilih Orang yang Diberi Kartu --</option>`;
      return;
    }

    const team = app.store.getTeam(teamId);
    let html = `<option value="">-- Pilih Penerima Kartu --</option>`;

    // 1. Skuad Pemain Tim
    let players = (team?.players || []).slice().sort((a, b) => (Number(a.no) || 99) - (Number(b.no) || 99));

    // Jika skuad belum terisi di memori lokal, tarik langsung secara realtime dari Supabase
    if (players.length === 0 && window.SupabaseService && typeof window.SupabaseService.fetchTeamFull === 'function') {
      window.SupabaseService.fetchTeamFull(teamId).then(remTeam => {
        if (remTeam && Array.isArray(remTeam.players) && remTeam.players.length > 0) {
          if (team) team.players = remTeam.players;
          const stTeam = app.store.getTeam(teamId);
          if (stTeam) stTeam.players = remTeam.players;
          app.store.saveData();
          admin.onCardTeamChange();
        }
      });
    }

    if (players.length > 0) {
      html += `<optgroup label="🏃 Skuad Pemain Tim">`;
      players.forEach(p => {
        html += `<option value="${_adminEsc(p.name)}|Pemain">#${_adminEsc(p.no || '-')} ${_adminEsc(p.name)} (${_adminEsc(p.pos || 'Pemain')})</option>`;
      });
      html += `</optgroup>`;
    } else {
      html += `<optgroup label="🏃 Skuad Pemain Tim">`;
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].forEach(n => {
        html += `<option value="Pemain #${n}|Pemain">#${n} Pemain #${n}</option>`;
      });
      html += `</optgroup>`;
    }

    // 2. Staf / Ofisial Tim (Coach, Asisten, Manager, Medis)
    const officials = [];
    if (team?.coach) officials.push({ name: team.coach, role: "Pelatih" });
    if (team?.manager) officials.push({ name: team.manager, role: "Asisten Pelatih / Manajer" });
    if (team?.official?.manager && team.official.manager !== team.manager) officials.push({ name: team.official.manager, role: "Manajer Tim" });
    if (team?.official?.asstCoach && team.official.asstCoach !== team.manager) officials.push({ name: team.official.asstCoach, role: "Asisten Pelatih" });
    if (team?.medic) officials.push({ name: team.medic, role: "Tim Medis" });
    if (team?.official?.medic && team.official.medic !== team.medic) officials.push({ name: team.official.medic, role: "Tim Medis" });

    if (officials.length > 0) {
      html += `<optgroup label="👔 Staf / Ofisial Tim">`;
      officials.forEach(o => {
        html += `<option value="${_adminEsc(o.name)}|${_adminEsc(o.role)}">${_adminEsc(o.name)} (${_adminEsc(o.role)})</option>`;
      });
      html += `</optgroup>`;
    }

    recSelect.innerHTML = html;
  },

  addCardEventWithRole(type) {
    const matchId = this.activeMatchId || this.activeQuickMatchId;
    const match = app.store.data.matches.find(m => m.id === matchId);
    if (!match) return;

    const teamId = document.getElementById("cardTeamSelect")?.value;
    const rawVal = document.getElementById("cardRecipientSelect")?.value;
    let minute = document.getElementById("cardMinuteInput")?.value?.trim() || "";

    if (!teamId || !rawVal) {
      alert("Harap pilih tim dan orang penerima kartu!");
      return;
    }

    const [recipient, role] = rawVal.split("|");
    if (!recipient || recipient === "undefined" || recipient === "null" || recipient.trim() === "") {
      alert("Harap pilih nama orang penerima kartu yang valid!");
      return;
    }

    if (!minute) {
      const matchMin = (document.getElementById("matchMinuteInput")?.value || "").replace(/[^0-9]/g, "");
      minute = (matchMin || "1") + "'";
    } else {
      const cleanMin = minute.replace(/[^0-9]/g, "");
      minute = (cleanMin || "1") + "'";
    }

    if (!match.cards) match.cards = [];
    match.cards.push({
      team: teamId,
      player: recipient,
      role: role || "Pemain",
      type: type,
      minute: minute
    });

    // Update stats jika penerima kartu adalah pemain
    const team = app.store.getTeam(teamId);
    const p = team?.players.find(x => x.name === recipient);
    if (p) {
      if (type === "yellow") p.yc = (p.yc || 0) + 1;
      if (type === "red") p.rc = (p.rc || 0) + 1;
    }

    app.store.saveData();
    if (window.SupabaseService && window.SupabaseService.syncMatch) {
      window.SupabaseService.syncMatch(match);
    }

    this.renderAdminEventsList(match);
    app.showToast(`Kartu ${type === 'yellow' ? 'Kuning 🟨' : 'Merah 🟥'} dicatat: ${recipient} (${role || 'Pemain'}) - Menit ${minute}`);

    const cardInput = document.getElementById("cardMinuteInput");
    if (cardInput) {
      cardInput.dataset.manualEdit = "false";
      const liveMin = (document.getElementById("matchMinuteInput")?.value || match.liveMinute || "1'").trim();
      cardInput.value = liveMin;
      cardInput.placeholder = liveMin;
    }

    this.switchQuickScoreTab('score');
    if (typeof app.refreshActiveMatchDetail === 'function') app.refreshActiveMatchDetail();
  },

  populateSubstitutionSelectors(match) {
    const teamSelect = document.getElementById("subTeamSelect");
    if (!teamSelect) return;
    this.ensureMatchLineup(match);

    const home = app.store.getTeam(match.homeId);
    const away = app.store.getTeam(match.awayId);

    teamSelect.innerHTML = `
      <option value="">-- Pilih Tim yang Berganti --</option>
      ${home ? `<option value="${home.id}">${home.name}</option>` : ''}
      ${away ? `<option value="${away.id}">${away.name}</option>` : ''}
    `;

    this.onSubTeamChange();
  },

  onSubTeamChange() {
    const teamSelect = document.getElementById("subTeamSelect");
    const outSelect = document.getElementById("subPlayerOutSelect");
    const inSelect = document.getElementById("subPlayerInSelect");
    if (!teamSelect || !outSelect || !inSelect) return;

    const matchId = this.activeMatchId || this.activeQuickMatchId;
    const match = app.store.data.matches.find(m => m.id === matchId);
    if (!match) return;

    const teamId = teamSelect.value;
    if (!teamId) {
      outSelect.innerHTML = `<option value="">Pilih Pemain Keluar</option>`;
      inSelect.innerHTML = `<option value="">Pilih Pemain Masuk</option>`;
      return;
    }

    const side = (teamId === match.homeId) ? 'home' : 'away';
    const onCourt = match.lineup?.[side]?.onCourt || [];
    const bench = match.lineup?.[side]?.bench || [];
    const team = app.store.getTeam(teamId);

    outSelect.innerHTML = `<option value="">-- Pilih Pemain Keluar (5 di Lapangan) --</option>` + onCourt.map(name => {
      const p = team?.players.find(x => x.name === name);
      return `<option value="${_adminEsc(name)}">#${_adminEsc(p?.no || '-')} ${_adminEsc(name)} (${_adminEsc(p?.pos || 'Pemain')})</option>`;
    }).join("");

    inSelect.innerHTML = `<option value="">-- Pilih Pemain Masuk (Cadangan) --</option>` + bench.map(name => {
      const p = team?.players.find(x => x.name === name);
      return `<option value="${_adminEsc(name)}">#${_adminEsc(p?.no || '-')} ${_adminEsc(name)} (${_adminEsc(p?.pos || 'Pemain')})</option>`;
    }).join("");
  },

  executeSubstitution() {
    const matchId = this.activeMatchId || this.activeQuickMatchId;
    const match = app.store.data.matches.find(m => m.id === matchId);
    if (!match) return;

    const teamId = document.getElementById("subTeamSelect")?.value;
    const pOut = document.getElementById("subPlayerOutSelect")?.value;
    const pIn = document.getElementById("subPlayerInSelect")?.value;
    let minute = document.getElementById("subMinuteInput")?.value?.trim() || "";

    if (!teamId || !pOut || !pIn) {
      alert("Harap pilih tim, pemain yang keluar dari lapangan, dan pemain yang masuk dari cadangan!");
      return;
    }

    if (pOut === pIn) {
      alert("Pemain keluar dan pemain masuk tidak boleh sama!");
      return;
    }

    if (!minute) {
      const matchMin = (document.getElementById("matchMinuteInput")?.value || "").replace(/[^0-9]/g, "");
      minute = (matchMin || "1") + "'";
    } else {
      const cleanMin = minute.replace(/[^0-9]/g, "");
      minute = (cleanMin || "1") + "'";
    }

    this.ensureMatchLineup(match);
    const side = (teamId === match.homeId) ? 'home' : 'away';

    // Swap: pOut keluar ke bench, pIn masuk ke onCourt
    const onCourt = match.lineup[side].onCourt || [];
    const bench = match.lineup[side].bench || [];

    const outIdx = onCourt.indexOf(pOut);
    if (outIdx !== -1) {
      onCourt.splice(outIdx, 1);
    }
    const inIdx = bench.indexOf(pIn);
    if (inIdx !== -1) {
      bench.splice(inIdx, 1);
    }

    onCourt.push(pIn);
    bench.push(pOut);

    if (!Array.isArray(match.substitutions)) match.substitutions = [];
    match.substitutions.push({
      team: teamId,
      playerOut: pOut,
      playerIn: pIn,
      minute: minute
    });

    app.store.saveData();
    if (window.SupabaseService && window.SupabaseService.syncMatch) {
      window.SupabaseService.syncMatch(match);
    }

    // Refresh selectors agar pemain yang baru masuk langsung dapat dicatat gol/assist
    this.populateGoalAssistSelectors(match);
    this.populateCardSelectors(match);
    this.populateSubstitutionSelectors(match);
    this.renderAdminEventsList(match);

    app.showToast(`🔄 Pergantian Berhasil: ${pIn} (Masuk 🟢) menggantikan ${pOut} (Keluar 🔴) - Menit ${minute}`);
    this.switchQuickScoreTab('score');
    if (typeof app.refreshActiveMatchDetail === 'function') app.refreshActiveMatchDetail();
  },

  adjustFouls(side, delta) {
    const matchId = this.activeMatchId || this.activeQuickMatchId;
    const match = app.store.data.matches.find(m => m.id === matchId);
    if (!match) return;

    this.ensureMatchLineup(match);
    if (side === 'home') {
      match.homeFouls = Math.max(0, (parseInt(match.homeFouls, 10) || 0) + delta);
    } else {
      match.awayFouls = Math.max(0, (parseInt(match.awayFouls, 10) || 0) + delta);
    }

    app.store.saveData();
    if (window.SupabaseService && window.SupabaseService.syncMatch) {
      window.SupabaseService.syncMatch(match);
    }

    this.updateFoulDisplays(match);
    const liveMin = (document.getElementById("matchMinuteInput")?.value || match.liveMinute || "1'").trim();
    const team = side === 'home' ? app.store.getTeam(match.homeId) : app.store.getTeam(match.awayId);
    const teamName = team ? (team.shortName || team.name) : (side === 'home' ? 'Home' : 'Away');
    const totalFoul = side === 'home' ? match.homeFouls : match.awayFouls;

    if (delta > 0) {
      app.showToast(`⚠️ Foul dicatat: ${teamName} (Menit ${liveMin}) - Total: ${totalFoul}`);
    } else {
      app.showToast(`Foul ${teamName} dikurangi (Total: ${totalFoul})`);
    }

    if (typeof app.refreshActiveMatchDetail === 'function') app.refreshActiveMatchDetail();
  },

  updateFoulDisplays(match) {
    this.ensureMatchLineup(match);
    const home = app.store.getTeam(match.homeId);
    const away = app.store.getTeam(match.awayId);

    const hLabel = document.getElementById("foulHomeTeamLabel");
    const aLabel = document.getElementById("foulAwayTeamLabel");
    if (hLabel) hLabel.textContent = home ? (home.shortName || home.name) : "Home";
    if (aLabel) aLabel.textContent = away ? (away.shortName || away.name) : "Away";

    const curMin = (document.getElementById("matchMinuteInput")?.value || match.liveMinute || "1'").trim();
    const foulMinDisp = document.getElementById("foulLiveMinuteDisplay");
    if (foulMinDisp) foulMinDisp.textContent = curMin;

    const hFouls = parseInt(match.homeFouls, 10) || 0;
    const aFouls = parseInt(match.awayFouls, 10) || 0;

    const hDisp = document.getElementById("foulHomeDisplay");
    const aDisp = document.getElementById("foulAwayDisplay");
    const totDisp = document.getElementById("foulTotalDisplay");

    if (hDisp) hDisp.textContent = hFouls;
    if (aDisp) aDisp.textContent = aFouls;
    if (totDisp) totDisp.textContent = `${hFouls} - ${aFouls}`;

    const hAlert = document.getElementById("foulHomeAlert");
    const aAlert = document.getElementById("foulAwayAlert");
    if (hAlert) {
      if (hFouls >= 5) {
        hAlert.textContent = `🚨 LIMIT! Pelanggaran ke-${hFouls} (Second Penalty 10m)`;
      } else {
        hAlert.textContent = `${5 - hFouls} foul menuju penalti 10m`;
      }
    }
    if (aAlert) {
      if (aFouls >= 5) {
        aAlert.textContent = `🚨 LIMIT! Pelanggaran ke-${aFouls} (Second Penalty 10m)`;
      } else {
        aAlert.textContent = `${5 - aFouls} foul menuju penalti 10m`;
      }
    }
  },

  addGoalEvent() {
    const match = app.store.data.matches.find(m => m.id === this.activeMatchId);
    if (!match) return;

    const teamId = document.getElementById("eventTeamSelect").value;
    const player = document.getElementById("eventPlayerSelect").value;
    const minute = this.getFormattedEventMinute();

    if (!teamId || !player) {
      alert("Harap pilih tim dan pemain yang mencetak gol!");
      return;
    }

    if (!match.scorers) match.scorers = [];
    match.scorers.push({ team: teamId, player: player, minute: minute });

    // Update player's stats
    const team = app.store.getTeam(teamId);
    const p = team?.players.find(x => x.name === player);
    if (p) p.goals = (p.goals || 0) + 1;

    // Auto increment score display
    const hCount = match.scorers.filter(s => s.team === match.homeId).length;
    const aCount = match.scorers.filter(s => s.team === match.awayId).length;
    const curH = parseInt(document.getElementById("homeScoreDisplay").textContent, 10) || 0;
    const curA = parseInt(document.getElementById("awayScoreDisplay").textContent, 10) || 0;
    document.getElementById("homeScoreDisplay").textContent = Math.max(curH, hCount);
    document.getElementById("awayScoreDisplay").textContent = Math.max(curA, aCount);

    this.renderAdminEventsList(match);
    app.showToast(`⚽ Gol dicatat: ${player} (${minute})`);
  },

  addCardEvent(type) {
    const match = app.store.data.matches.find(m => m.id === this.activeMatchId);
    if (!match) return;

    const teamId = document.getElementById("eventTeamSelect").value;
    const player = document.getElementById("eventPlayerSelect").value;
    const minute = this.getFormattedEventMinute();

    if (!teamId || !player) {
      alert("Harap pilih tim dan pemain penerima kartu!");
      return;
    }

    if (!match.cards) match.cards = [];
    match.cards.push({ team: teamId, player: player, type: type, minute: minute });

    // Update player's stats
    const team = app.store.getTeam(teamId);
    const p = team?.players.find(x => x.name === player);
    if (p) {
      if (type === "yellow") p.yc = (p.yc || 0) + 1;
      if (type === "red") p.rc = (p.rc || 0) + 1;
    }

    this.renderAdminEventsList(match);
    app.showToast(`Kartu ${type === 'yellow' ? 'Kuning 🟨' : 'Merah 🟥'} dicatat: ${player} (${minute})`);
  },

  cleanMinuteDisplay(min) {
    if (!min) return "";
    const d = min.toString().replace(/[^0-9]/g, "");
    return d ? `${d}'` : min.toString().replace(/["']/g, "") + "'";
  },

  renderAdminEventsList(match) {
    const listEl = document.getElementById("adminEventsList");
    const countBadge = document.getElementById("eventCountBadge");
    if (!listEl) return;

    this.ensureMatchLineup(match);

    const scorers = (match.scorers || []).map((s, idx) => {
      const isOg = Boolean(s.isOwnGoal || s.ownGoal || String(s.player || '').toLowerCase().includes('bunuh diri') || String(s.player || '').toLowerCase().includes('(gbd)'));
      const icon = isOg ? '⚡' : '⚽';
      const ogBadge = isOg ? ' <span style="background:rgba(239,68,68,0.25); color:#fca5a5; font-weight:800; font-size:0.65rem; padding:1px 5px; border-radius:3px; border:1px solid rgba(239,68,68,0.4);">OWN GOAL</span>' : '';
      return `
      <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(255,255,255,0.04); padding:5px 8px; border-radius:4px; font-size:0.75rem; border-left: 3px solid ${isOg ? '#ef4444' : '#f59e0b'};">
        <span>${icon} <strong>${_adminEsc(s.player)}</strong> (${_adminEsc(this.cleanMinuteDisplay(s.minute))})${ogBadge} - <span style="color:#fbbf24;">${_adminEsc(app.store.getTeam(s.team)?.shortName || s.team)}</span></span>
        <button type="button" class="btn btn-outline btn-sm" data-admin-action="remove-scorer" data-idx="${idx}" style="padding:2px 6px; color:#ef4444; font-size:0.68rem;">Hapus</button>
      </div>
      `;
    }).join("");

    const cards = (match.cards || []).filter(c => c && !c._meta && c.player && c.player !== 'undefined' && c.player !== 'null' && (c.type === 'yellow' || c.type === 'red')).map((c, idx) => `
      <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(255,255,255,0.04); padding:5px 8px; border-radius:4px; font-size:0.75rem; border-left: 3px solid ${c.type === 'yellow' ? '#fbbf24' : '#ef4444'};">
        <span><span class="${c.type === 'yellow' ? 'card-icon-y' : 'card-icon-r'}"></span> <strong>${_adminEsc(c.player)}</strong> (${_adminEsc(this.cleanMinuteDisplay(c.minute))})${c.role && c.role !== 'Pemain' ? ` <span style="font-size:0.68rem; color:#94a3b8;">(${_adminEsc(c.role)})</span>` : ''} - <span style="color:#fbbf24;">${_adminEsc(app.store.getTeam(c.team)?.shortName || c.team)}</span></span>
        <button type="button" class="btn btn-outline btn-sm" data-admin-action="remove-card" data-idx="${idx}" style="padding:2px 6px; color:#ef4444; font-size:0.68rem;">Hapus</button>
      </div>
    `).join("");

    const foulSummary = (match.homeFouls > 0 || match.awayFouls > 0) ? `
      <div style="background:rgba(234,179,8,0.08); padding:5px 8px; border-radius:4px; font-size:0.72rem; color:#fbbf24; display:flex; justify-content:space-between; align-items:center;">
        <span>⚠️ Akumulasi Pelanggaran: ${_adminEsc(app.store.getTeam(match.homeId)?.shortName || 'Home')} (${Number(match.homeFouls) || 0}) - (${Number(match.awayFouls) || 0}) ${_adminEsc(app.store.getTeam(match.awayId)?.shortName || 'Away')}</span>
        <span>${(match.homeFouls >= 5 || match.awayFouls >= 5) ? '🚨 LIMIT 10m!' : 'Normal'}</span>
      </div>
    ` : '';

    const penEvents = (Array.isArray(match.penaltyScorers) ? match.penaltyScorers : []).map((ps, idx) => {
      const tName = app.store.getTeam(ps.team)?.shortName || ps.team;
      const isScored = ps.scored !== false;
      return `
      <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(234,179,8,0.06); padding:5px 8px; border-radius:4px; font-size:0.75rem; border-left: 3px solid ${isScored ? '#10b981' : '#ef4444'};">
        <span>${isScored ? '🎯' : '❌'} <strong>${_adminEsc(ps.player)}</strong> (Adu Penalti • ${isScored ? 'Gol' : 'Gagal'}) - <span style="color:#fbbf24;">${_adminEsc(tName)}</span></span>
        <button type="button" class="btn btn-outline btn-sm" data-admin-action="remove-penalty-scorer" data-idx="${idx}" data-prefix="qs" style="padding:2px 6px; color:#ef4444; font-size:0.68rem;">Hapus</button>
      </div>
      `;
    }).join("");

    const allEvents = scorers + cards + penEvents + foulSummary;
    listEl.innerHTML = allEvents || `<p style="font-size:0.72rem; color:var(--text-subtle); margin:0;">Belum ada kejadian tercatat di laga ini.</p>`;

    const totalCount = (match.scorers?.length || 0) + (match.cards?.length || 0) + (match.penaltyScorers?.length || 0);
    if (countBadge) countBadge.textContent = `${totalCount} Kejadian`;
  },

  removeSub(index) {
    const matchId = this.activeMatchId || this.activeQuickMatchId;
    const match = app.store.data.matches.find(m => m.id === matchId);
    if (!match || !match.substitutions || !match.substitutions[index]) return;

    const removed = match.substitutions[index];
    match.substitutions.splice(index, 1);

    // Kembalikan posisi pemain jika dibatalkan
    this.ensureMatchLineup(match);
    const side = (removed.team === match.homeId) ? 'home' : 'away';
    const onCourt = match.lineup[side].onCourt || [];
    const bench = match.lineup[side].bench || [];

    // Balikkan: playerIn kembali ke bench, playerOut kembali ke onCourt
    const inIdx = onCourt.indexOf(removed.playerIn);
    if (inIdx !== -1) onCourt.splice(inIdx, 1);

    const outIdx = bench.indexOf(removed.playerOut);
    if (outIdx !== -1) bench.splice(outIdx, 1);

    onCourt.push(removed.playerOut);
    bench.push(removed.playerIn);

    app.store.saveData();
    if (window.SupabaseService && window.SupabaseService.syncMatch) {
      window.SupabaseService.syncMatch(match);
    }

    this.populateGoalAssistSelectors(match);
    this.populateCardSelectors(match);
    this.populateSubstitutionSelectors(match);
    this.renderAdminEventsList(match);
    app.showToast(`Pergantian ${removed.playerIn} dibatalkan`);
    if (typeof app.refreshActiveMatchDetail === 'function') app.refreshActiveMatchDetail();
  },

  removeScorer(index) {
    const match = app.store.data.matches.find(m => m.id === this.activeMatchId);
    if (!match || !match.scorers || !match.scorers[index]) return;
    const removed = match.scorers[index];
    match.scorers.splice(index, 1);

    const isOg = Boolean(removed.isOwnGoal || removed.ownGoal || String(removed.player || '').toLowerCase().includes('bunuh diri') || String(removed.player || '').toLowerCase().includes('(gbd)'));
    if (!isOg) {
      const team = app.store.getTeam(removed.team);
      const p = team?.players.find(x => x.name === removed.player);
      if (p && p.goals > 0) p.goals -= 1;
    }

    // Recalculate score display from remaining scorers
    const hCount = match.scorers.filter(s => s.team === match.homeId).length;
    const aCount = match.scorers.filter(s => s.team === match.awayId).length;
    document.getElementById("homeScoreDisplay").textContent = hCount;
    document.getElementById("awayScoreDisplay").textContent = aCount;

    this.renderAdminEventsList(match);
    app.showToast(`Gol ${removed.player} dihapus`);
  },

  removeCard(index) {
    const match = app.store.data.matches.find(m => m.id === this.activeMatchId);
    if (!match || !match.cards) return;
    const realCards = match.cards.filter(c => c && !c._meta && c.player && c.player !== 'undefined' && (c.type === 'yellow' || c.type === 'red'));
    const removed = realCards[index];
    if (!removed) return;
    const realIdx = match.cards.indexOf(removed);
    if (realIdx !== -1) {
      match.cards.splice(realIdx, 1);
    }

    const team = app.store.getTeam(removed.team);
    const p = team?.players.find(x => x.name === removed.player);
    if (p) {
      if (removed.type === 'yellow' && p.yc > 0) p.yc -= 1;
      if (removed.type === 'red' && p.rc > 0) p.rc -= 1;
    }

    this.renderAdminEventsList(match);
    app.showToast(`Kartu ${removed.type === 'yellow' ? 'Kuning' : 'Merah'} ${removed.player} dihapus`);
  },

  async saveQuickScore(overrideStatus = null) {
    if (!this.isAuthenticated) {
      app.showToast("🔒 Akses ditolak. Anda belum login sebagai panitia!");
      return;
    }
    const match = app.store.data.matches.find(m => m.id === this.activeMatchId);
    if (!match) return;

    this.stopLiveTimer();

    let hScore = parseInt(document.getElementById("homeScoreDisplay").textContent, 10) || 0;
    let aScore = parseInt(document.getElementById("awayScoreDisplay").textContent, 10) || 0;
    let status = overrideStatus || document.getElementById("matchStatusSelect").value;
    if (status === 'live') status = 'finished';

    // Sinkronkan selalu dengan catatan gol jika ada pencetak gol resmi yang dicatat
    if (match.scorers && Array.isArray(match.scorers) && match.scorers.length > 0) {
      const hCount = match.scorers.filter(s => s.team === match.homeId).length;
      const aCount = match.scorers.filter(s => s.team === match.awayId).length;
      hScore = Math.max(hScore, hCount);
      aScore = Math.max(aScore, aCount);
    }

    let minute = document.getElementById("matchMinuteInput").value.trim();
    if (minute) {
      const cleanMin = minute.replace(/[^0-9]/g, "");
      minute = cleanMin ? `${cleanMin}'` : minute;
    }

    match.status = status;
    match.liveMinute = minute || "";
    delete match.liveStartedAt;
    match.isTimerPaused = false;
    delete match.liveElapsedSec;
    delete match.liveClockDisplay;

    // Handle Knockout Penalty Shootout
    const isKnockout = this._isKnockoutMatch(match);
    const penHRaw = document.getElementById("penaltyHomeScore") ? document.getElementById("penaltyHomeScore").value : "";
    const penARaw = document.getElementById("penaltyAwayScore") ? document.getElementById("penaltyAwayScore").value : "";
    const penWinnerRaw = document.getElementById("penaltyWinnerSelect") ? document.getElementById("penaltyWinnerSelect").value : "";
    if (isKnockout) {
      const hasPen = this._applyPenaltyInputsToMatch(match, penHRaw, penARaw, penWinnerRaw, hScore, aScore);
      if (status === "finished" && hScore === aScore && !hasPen) {
        app.showToast("⚠️ Babak gugur seri: tentukan pemenang penalti agar bagan terisi.");
      }
    } else {
      delete match.penaltyHomeScore;
      delete match.penaltyAwayScore;
      delete match.penaltyWinner;
    }

    if (status === "finished") {
      match.homeScore = hScore;
      match.awayScore = aScore;
      match.homeScoreLive = hScore;
      match.awayScoreLive = aScore;
    } else {
      match.homeScore = null;
      match.awayScore = null;
      match.homeScoreLive = null;
      match.awayScoreLive = null;
    }

    if (app.store && typeof app.store.syncPlayerStatsFromMatches === 'function') {
      app.store.syncPlayerStatsFromMatches();
    }
    app.store.saveData();
    app.store.syncKnockoutFromStandings();

    // Silently synchronize to Supabase and verify persistence
    let cloudSynced = false;
    if (window.SupabaseService && typeof window.SupabaseService.syncMatch === "function") {
      cloudSynced = await window.SupabaseService.syncMatch(match);
      if (cloudSynced && (isKnockout || match.stage === "group")) {
        const downstreamIds = ['SF1_SMP', 'SF2_SMP', 'FINAL_SMP', '3RD_SMP', 'SF1_SD', 'SF2_SD', 'FINAL_SD', '3RD_SD', 'QF1_SMP', 'QF2_SMP', 'QF3_SMP', 'QF4_SMP', 'QF1_SD', 'QF2_SD', 'QF3_SD', 'QF4_SD'];
        for (const id of downstreamIds) {
          const dm = app.store.data.matches.find(m => m.id === id);
          if (dm && (dm.homeId || dm.awayId)) {
            await window.SupabaseService.syncMatch(dm);
          }
        }
      }
    }

    document.getElementById("quickScoreModal").classList.remove("active");
    document.body.classList.remove("modal-open");
    this._reportCloudSyncToast(
      cloudSynced,
      status === 'finished' ? "🏁 Pertandingan selesai & hasil resmi disimpan!" : "💾 Skor pertandingan berhasil disimpan!",
      "Skor pertandingan"
    );
    app.renderCurrentView();
    if (app && typeof app.renderBracket === 'function') app.renderBracket();
    if (app && typeof app.renderMatches === 'function') app.renderMatches();
    if (app && typeof app.refreshActiveMatchDetail === 'function') {
      app.refreshActiveMatchDetail();
    }
  },

  getValidMatches() {
    const raw = (app.store && app.store.data && app.store.data.matches) || [];
    const checkInvalid = (id) => {
      if (!id) return true;
      if (app.store && typeof app.store.isInvalidMatchId === 'function') {
        return app.store.isInvalidMatchId(id);
      }
      const clean = String(id).trim();
      return clean === 'M_SMP_23' || /^T\d+$/i.test(clean) || /^team_/i.test(clean) || clean.includes('registry') || clean.includes('config');
    };
    return raw.filter(m => m && m.id && !checkInvalid(m.id));
  },

  // ==========================================
  // ATUR TIM LAWAN & JADWAL PERTANDINGAN (PANITIA)
  // ==========================================
  openMatchEditor(matchId = null) {
    if (!this.isAuthenticated) {
      this.pendingEditorMatchId = matchId || "first";
      this.openLoginModal();
      app.showToast("🔒 Silakan login Mode Panitia untuk mengatur tim lawan!");
      return;
    }

    // Tutup modal lain jika terbuka
    const scoreModal = document.getElementById("quickScoreModal");
    if (scoreModal) scoreModal.classList.remove("active");
    const dashModal = document.getElementById("adminDashboardModal");
    if (dashModal) dashModal.classList.remove("active");

    const matches = this.getValidMatches();
    if (!matches.length && !matchId) {
      this.openAddNewMatchModal();
      return;
    }

    // Jika matchId adalah knockout match yang belum ada di daftar pertandingan, inisialisasi slotnya
    if (matchId && !matches.some(m => m.id === matchId) && /^(QF\d|SF\d|3RD|FINAL)_(SMP|SD)$/i.test(matchId)) {
      const isSD = /_SD$/i.test(matchId);
      const cat = isSD ? "SD" : "SMP";
      let stage = "knockout";
      let roundName = matchId;
      if (matchId.startsWith("QF")) {
        stage = "qf";
        roundName = `Perempat Final ${matchId.slice(2, 3)} (${cat})`;
      } else if (matchId.startsWith("SF")) {
        stage = "sf";
        roundName = `Semifinal ${matchId.slice(2, 3)} (${cat})`;
      } else if (matchId.startsWith("3RD")) {
        stage = "3rd";
        roundName = `Perebutan Juara 3 (${cat})`;
      } else if (matchId.startsWith("FINAL")) {
        stage = "final";
        roundName = `Grand Final (${cat})`;
      }

      const newKnockout = {
        id: matchId,
        category: cat,
        stage: stage,
        group: null,
        roundName: roundName,
        homeId: "",
        awayId: "",
        homePlaceholder: "",
        awayPlaceholder: "",
        date: "25 Nov 2026",
        time: isSD ? "08:00 - 08:35 WITA" : "08:00 - 08:45 WITA",
        status: "upcoming",
        homeScore: null,
        awayScore: null,
        homeScoreLive: null,
        awayScoreLive: null,
        liveMinute: 1,
        scorers: [],
        cards: [],
        isManualTeam: true
      };
      if (app.store && app.store.data && Array.isArray(app.store.data.matches)) {
        app.store.data.matches.push(newKnockout);
        app.store.saveData();
      }
    }

    if (!matchId || matchId === "first" || (app.store && typeof app.store.isInvalidMatchId === 'function' && app.store.isInvalidMatchId(matchId))) {
      matchId = matches[0] ? matches[0].id : null;
    }
    if (!matchId) {
      this.openAddNewMatchModal();
      return;
    }

    this.activeMatchId = matchId;
    this.switchEditorMatch(matchId, true);

    const modal = document.getElementById("matchEditorModal");
    if (modal) modal.classList.add("active");

    const matchForm = document.getElementById("matchEditorForm");
    if (matchForm && !matchForm._enterKeyGuarded) {
      matchForm._enterKeyGuarded = true;
      matchForm.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && e.target.tagName === "INPUT" && e.target.type !== "submit") {
          e.preventDefault();
          e.stopPropagation();
          return false;
        }
      });
    }
  },

  openAddNewMatchModal() {
    if (!this.isAuthenticated) {
      this.pendingAddNewMatch = true;
      this.openLoginModal();
      app.showToast("🔒 Silakan login Mode Panitia untuk menambah pertandingan!");
      return;
    }
    const cat = (app.currentCategory === "all" || !app.currentCategory) ? "SMP" : app.currentCategory;
    const prefix = cat === "SD" ? "M_SD_" : "M_SMP_";
    const matches = this.getValidMatches();

    let maxNum = 0;
    matches.forEach(m => {
      if (m.id && m.id.startsWith(prefix)) {
        const num = parseInt(m.id.replace(prefix, ""), 10);
        if (num && num > maxNum) maxNum = num;
      }
    });
    const nextSeq = String(maxNum + 1).padStart(2, "0");
    const newId = `${prefix}${nextSeq}`;

    const newMatch = {
      id: newId,
      category: cat,
      stage: "group",
      group: "A",
      roundName: `Grup A (${cat})`,
      homeId: "",
      awayId: "",
      homePlaceholder: "",
      awayPlaceholder: "",
      date: "22 Nov 2026",
      time: cat === "SD" ? "08:00 - 08:30 WITA" : "08:00 - 08:40 WITA",
      status: "scheduled",
      homeScore: null,
      awayScore: null,
      homeScoreLive: null,
      awayScoreLive: null,
      liveMinute: 1,
      scorers: [],
      cards: [],
      isManualTeam: true
    };

    matches.push(newMatch);
    app.store.saveData();

    // Sinkronkan match baru ke Supabase Cloud segera agar aman saat refresh
    if (window.SupabaseService && typeof window.SupabaseService.syncMatch === 'function') {
      window.SupabaseService.syncMatch(newMatch);
    }

    this.openMatchEditor(newId);
    app.showToast(`➕ Pertandingan baru (${newId} - ${cat}) berhasil dibuat! Silakan atur tim & jadwal.`);
  },

  onMatchStageChange() {
    const stageSelect = document.getElementById("editMatchStageSelect");
    const groupWrap = document.getElementById("editMatchGroupWrap");
    if (!stageSelect) return;
    const isGroup = stageSelect.value === "group";
    if (groupWrap) groupWrap.style.display = isGroup ? "block" : "none";
    this.refreshTeamOptionsForCurrentStage();
    const mId = document.getElementById("editMatchId")?.value;
    const match = this.getValidMatches().find(m => m.id === mId) || null;
    this.syncEditMatchPenaltyUI(match);
  },

  syncEditMatchPenaltyUI(match) {
    const penWrap = document.getElementById("editMatchPenaltyWrap");
    const stageSelect = document.getElementById("editMatchStageSelect");
    if (!penWrap) return;
    const isKnockout = stageSelect ? stageSelect.value !== "group" : this._isKnockoutMatch(match);
    penWrap.style.display = isKnockout ? "block" : "none";
    if (!isKnockout) return;

    this.updateEditPenaltyTeamOptions(match?.penaltyWinner || "");
    const penHInput = document.getElementById("editMatchPenaltyHomeScore");
    const penAInput = document.getElementById("editMatchPenaltyAwayScore");
    if (penHInput) {
      penHInput.value = (match && match.penaltyHomeScore !== null && match.penaltyHomeScore !== undefined) ? match.penaltyHomeScore : "";
    }
    if (penAInput) {
      penAInput.value = (match && match.penaltyAwayScore !== null && match.penaltyAwayScore !== undefined) ? match.penaltyAwayScore : "";
    }
    this.populatePenaltyScorerUI(match, "edit");
  },

  _getMatchForPenaltyPrefix(prefix) {
    const mId = prefix === "edit"
      ? (document.getElementById("editMatchId")?.value || this.activeMatchId)
      : (this.activeMatchId || this.activeQuickMatchId);
    return app.store.data.matches.find(m => m.id === mId) || null;
  },

  populatePenaltyScorerUI(match, prefix = "qs") {
    const teamSel = document.getElementById(`${prefix}PenTeamSelect`);
    const listEl = document.getElementById(`${prefix}PenaltyScorersList`);
    if (!match) {
      if (listEl) listEl.innerHTML = "";
      return;
    }

    const homeId = prefix === "edit" ? (document.getElementById("editMatchHomeSelect")?.value || match.homeId) : match.homeId;
    const awayId = prefix === "edit" ? (document.getElementById("editMatchAwaySelect")?.value || match.awayId) : match.awayId;
    const home = homeId ? app.store.getTeam(homeId) : null;
    const away = awayId ? app.store.getTeam(awayId) : null;

    if (teamSel) {
      const prevTeam = teamSel.value;
      teamSel.innerHTML = `
        <option value="">-- Pilih Tim --</option>
        ${home ? `<option value="${_adminEsc(home.id)}">${_adminEsc(home.shortName || home.name)}</option>` : ""}
        ${away ? `<option value="${_adminEsc(away.id)}">${_adminEsc(away.shortName || away.name)}</option>` : ""}
      `;
      teamSel.value = (prevTeam === home?.id || prevTeam === away?.id) ? prevTeam : (home?.id || away?.id || "");
    }

    this.onPenaltyTeamChange(prefix);

    if (listEl) {
      const items = Array.isArray(match.penaltyScorers) ? match.penaltyScorers : [];
      if (items.length === 0) {
        listEl.innerHTML = `<div style="font-size: 0.72rem; color: var(--text-muted); font-style: italic;">Belum ada penendang penalti yang dicatat.</div>`;
      } else {
        listEl.innerHTML = items.map((ps, idx) => {
          const tObj = app.store.getTeam(ps.team);
          const tName = tObj ? (tObj.shortName || tObj.name) : ps.team;
          const isScored = ps.scored !== false;
          return `
            <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(255,255,255,0.05); padding:4px 8px; border-radius:5px; font-size:0.74rem; border-left:3px solid ${isScored ? '#10b981' : '#ef4444'};">
              <span>${isScored ? '⚽' : '❌'} <strong>${_adminEsc(ps.player)}</strong> <span style="color:#fbbf24;">(${_adminEsc(tName)})</span></span>
              <button type="button" class="btn btn-outline btn-sm" data-admin-action="remove-penalty-scorer" data-idx="${idx}" data-prefix="${_adminEsc(prefix)}" style="padding:1px 6px; font-size:0.68rem; color:#ef4444;">Hapus</button>
            </div>
          `;
        }).join("");
      }
    }
  },

  onPenaltyTeamChange(prefix = "qs") {
    const teamSel = document.getElementById(`${prefix}PenTeamSelect`);
    const playerSel = document.getElementById(`${prefix}PenPlayerSelect`);
    if (!teamSel || !playerSel) return;

    const teamId = teamSel.value;
    if (!teamId) {
      playerSel.innerHTML = `<option value="">-- Pilih Pemain --</option>`;
      return;
    }

    const team = app.store.getTeam(teamId);
    const players = (team?.players || []).slice().sort((a, b) => (Number(a.no) || 99) - (Number(b.no) || 99));

    if (players.length === 0 && window.SupabaseService && typeof window.SupabaseService.fetchTeamFull === "function") {
      window.SupabaseService.fetchTeamFull(teamId).then(remTeam => {
        if (remTeam && Array.isArray(remTeam.players) && remTeam.players.length > 0) {
          if (team) team.players = remTeam.players;
          const stTeam = app.store.getTeam(teamId);
          if (stTeam) stTeam.players = remTeam.players;
          app.store.saveData();
          this.onPenaltyTeamChange(prefix);
        }
      });
    }

    playerSel.innerHTML = `
      <option value="">-- Pilih Pemain Penendang --</option>
      ${players.length > 0
        ? players.map(p => `<option value="${p.name}">#${p.no || "-"} ${p.name}</option>`).join("")
        : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(n => `<option value="Pemain #${n}">#${n} Pemain #${n}</option>`).join("")}
    `;
  },

  _syncPenaltyScoresFromScorers(match, prefix = "qs") {
    const items = Array.isArray(match.penaltyScorers) ? match.penaltyScorers : [];
    const hGoals = items.filter(ps => ps && ps.scored !== false && ps.team === match.homeId).length;
    const aGoals = items.filter(ps => ps && ps.scored !== false && ps.team === match.awayId).length;
    match.penaltyHomeScore = hGoals;
    match.penaltyAwayScore = aGoals;
    if (hGoals > aGoals) match.penaltyWinner = match.homeId;
    else if (aGoals > hGoals) match.penaltyWinner = match.awayId;

    const hId = prefix === "edit" ? "editMatchPenaltyHomeScore" : "penaltyHomeScore";
    const aId = prefix === "edit" ? "editMatchPenaltyAwayScore" : "penaltyAwayScore";
    const wId = prefix === "edit" ? "editMatchPenaltyWinnerSelect" : "penaltyWinnerSelect";
    const hInput = document.getElementById(hId);
    const aInput = document.getElementById(aId);
    const wSelect = document.getElementById(wId);
    if (hInput) hInput.value = hGoals;
    if (aInput) aInput.value = aGoals;
    if (wSelect && match.penaltyWinner) wSelect.value = match.penaltyWinner;

    // Keep the other modal inputs in sync too if present
    const otherH = document.getElementById(prefix === "edit" ? "penaltyHomeScore" : "editMatchPenaltyHomeScore");
    const otherA = document.getElementById(prefix === "edit" ? "penaltyAwayScore" : "editMatchPenaltyAwayScore");
    if (otherH) otherH.value = hGoals;
    if (otherA) otherA.value = aGoals;
  },

  addPenaltyScorer(prefix = "qs") {
    const match = this._getMatchForPenaltyPrefix(prefix);
    if (!match) return;
    const teamSel = document.getElementById(`${prefix}PenTeamSelect`);
    const playerSel = document.getElementById(`${prefix}PenPlayerSelect`);
    const statusSel = document.getElementById(`${prefix}PenStatusSelect`);
    const teamId = teamSel ? teamSel.value : "";
    const playerName = playerSel ? playerSel.value : "";
    const isScored = !statusSel || statusSel.value !== "gagal";

    if (!teamId || !playerName) {
      alert("Pilih tim dan pemain penendang penalti terlebih dahulu!");
      return;
    }

    if (!Array.isArray(match.penaltyScorers)) match.penaltyScorers = [];
    match.penaltyScorers.push({ team: teamId, player: playerName, scored: isScored });

    this._syncPenaltyScoresFromScorers(match, prefix);
    if (match.status === "upcoming" || match.status === "scheduled" || !match.status) {
      match.homeScore = match.homeScore !== null && match.homeScore !== undefined ? match.homeScore : 0;
      match.awayScore = match.awayScore !== null && match.awayScore !== undefined ? match.awayScore : 0;
      match.homeScoreLive = match.homeScore;
      match.awayScoreLive = match.awayScore;
      match.status = "finished";
    }

    app.store.syncKnockoutFromStandings();
    app.store.saveData();
    if (window.SupabaseService && window.SupabaseService.syncMatch) {
      window.SupabaseService.syncMatch(match);
    }

    this.populatePenaltyScorerUI(match, prefix);
    if (prefix === "qs") this.renderAdminEventsList(match);
    app.renderCurrentView();
    if (typeof app.renderMatches === "function") app.renderMatches();
    if (typeof app.renderBracket === "function") app.renderBracket();
    if (typeof app.refreshActiveMatchDetail === "function") app.refreshActiveMatchDetail();
    app.showToast(`${isScored ? '⚽' : '❌'} Penalti ${playerName} (${isScored ? 'Gol' : 'Gagal'}) dicatat!`);
  },

  removePenaltyScorer(index, prefix = "qs") {
    const match = this._getMatchForPenaltyPrefix(prefix);
    if (!match || !Array.isArray(match.penaltyScorers) || !match.penaltyScorers[index]) return;
    const removed = match.penaltyScorers.splice(index, 1)[0];

    this._syncPenaltyScoresFromScorers(match, prefix);
    if (match.penaltyScorers.length === 0 && match.penaltyHomeScore === 0 && match.penaltyAwayScore === 0) {
      delete match.penaltyWinner;
    }

    app.store.syncKnockoutFromStandings();
    app.store.saveData();
    if (window.SupabaseService && window.SupabaseService.syncMatch) {
      window.SupabaseService.syncMatch(match);
    }

    this.populatePenaltyScorerUI(match, prefix);
    if (prefix === "qs") this.renderAdminEventsList(match);
    app.renderCurrentView();
    if (typeof app.renderMatches === "function") app.renderMatches();
    if (typeof app.renderBracket === "function") app.renderBracket();
    if (typeof app.refreshActiveMatchDetail === "function") app.refreshActiveMatchDetail();
    app.showToast(`Penendang penalti ${removed.player} dihapus`);
  },

  updateEditPenaltyTeamOptions(preferredWinnerId = null) {
    const homeSelect = document.getElementById("editMatchHomeSelect");
    const awaySelect = document.getElementById("editMatchAwaySelect");
    const homeId = homeSelect ? homeSelect.value : "";
    const awayId = awaySelect ? awaySelect.value : "";
    const homeTeam = homeId && app.store ? app.store.getTeam(homeId) : null;
    const awayTeam = awayId && app.store ? app.store.getTeam(awayId) : null;
    const hName = homeTeam ? (homeTeam.shortName || homeTeam.name) : "Tim 1 (Home)";
    const aName = awayTeam ? (awayTeam.shortName || awayTeam.name) : "Tim 2 (Away)";

    const hLabel = document.getElementById("editPenaltyHomeLabel");
    const aLabel = document.getElementById("editPenaltyAwayLabel");
    if (hLabel) hLabel.textContent = hName;
    if (aLabel) aLabel.textContent = aName;

    const winnerSel = document.getElementById("editMatchPenaltyWinnerSelect");
    if (winnerSel) {
      const prevVal = preferredWinnerId !== null ? preferredWinnerId : winnerSel.value;
      let opts = `<option value="">-- Otomatis / Pilih Pemenang Adu Penalti --</option>`;
      if (homeId) opts += `<option value="${_adminEsc(homeId)}">${_adminEsc(hName)}</option>`;
      if (awayId) opts += `<option value="${_adminEsc(awayId)}">${_adminEsc(aName)}</option>`;
      winnerSel.innerHTML = opts;
      winnerSel.value = (prevVal === homeId || prevVal === awayId) ? prevVal : "";
    }
  },

  onEditPenaltyScoreInput() {
    const penH = parseInt(document.getElementById("editMatchPenaltyHomeScore")?.value, 10);
    const penA = parseInt(document.getElementById("editMatchPenaltyAwayScore")?.value, 10);
    const homeId = document.getElementById("editMatchHomeSelect")?.value || "";
    const awayId = document.getElementById("editMatchAwaySelect")?.value || "";
    const winnerSel = document.getElementById("editMatchPenaltyWinnerSelect");
    if (!winnerSel || isNaN(penH) || isNaN(penA)) return;
    if (penH > penA && homeId) winnerSel.value = homeId;
    else if (penA > penH && awayId) winnerSel.value = awayId;
  },

  openQuickScoreFromEditor() {
    const mId = document.getElementById("editMatchId")?.value || this.activeMatchId;
    const modal = document.getElementById("matchEditorModal");
    if (modal) modal.classList.remove("active");
    if (mId) this.openQuickScore(mId);
  },

  onMatchGroupChange() {
    this.refreshTeamOptionsForCurrentStage();
  },

  refreshTeamOptionsForCurrentStage() {
    const idInput = document.getElementById("editMatchId");
    if (!idInput) return;
    const mId = idInput.value;
    const matches = this.getValidMatches();
    const match = matches.find(m => m.id === mId);
    if (!match) return;

    const cat = match.category || "SMP";
    const stageSelect = document.getElementById("editMatchStageSelect");
    const groupSelect = document.getElementById("editMatchGroupSelect");
    const stageVal = stageSelect ? stageSelect.value : (match.stage || "group");
    const isGroup = stageVal === "group";
    const groupVal = groupSelect ? groupSelect.value : (match.group || "A");

    const teams = (app.store && app.store.data && app.store.data.teams) ? app.store.data.teams.filter(t => (t.category || "SMP") === cat) : [];
    const homeSelect = document.getElementById("editMatchHomeSelect");
    const awaySelect = document.getElementById("editMatchAwaySelect");

    const currentHome = homeSelect ? homeSelect.value : (match.homeId || "");
    const currentAway = awaySelect ? awaySelect.value : (match.awayId || "");

    const inGroupTeams = teams.filter(t => t.group === groupVal);
    const otherTeams = teams.filter(t => t.group !== groupVal);

    const defaultOptionText = isGroup
      ? `-- Pilih Tim (TBD / Kosong) --`
      : `-- Otomatis Sesuai Bagan (Atau Pilih Manual) --`;

    let teamOptions = `<option value="">${defaultOptionText}</option>`;

    if (isGroup && inGroupTeams.length > 0) {
      teamOptions += `<optgroup label="Tim Grup ${_adminEsc(groupVal)} (${inGroupTeams.length} Tim)">`;
      inGroupTeams.forEach(t => {
        teamOptions += `<option value="${_adminEsc(t.id)}">${_adminEsc(t.name)} (Grup ${_adminEsc(t.group)})</option>`;
      });
      teamOptions += `</optgroup>`;
      if (otherTeams.length > 0) {
        teamOptions += `<optgroup label="Tim Grup Lain (${_adminEsc(cat)})">`;
        otherTeams.forEach(t => {
          teamOptions += `<option value="${_adminEsc(t.id)}">${_adminEsc(t.name)} (Grup ${_adminEsc(t.group)})</option>`;
        });
        teamOptions += `</optgroup>`;
      }
    } else {
      teamOptions += `<optgroup label="Semua Tim ${_adminEsc(cat)} (${teams.length} Tim)">`;
      teams.forEach(t => {
        teamOptions += `<option value="${_adminEsc(t.id)}">${_adminEsc(t.name)} (Grup ${_adminEsc(t.group)})</option>`;
      });
      teamOptions += `</optgroup>`;
    }

    if (homeSelect) {
      homeSelect.innerHTML = teamOptions;
      homeSelect.value = currentHome;
      homeSelect.onchange = () => {
        this.updateEditPenaltyTeamOptions();
        this.populatePenaltyScorerUI(this._getMatchForPenaltyPrefix("edit"), "edit");
      };
    }
    if (awaySelect) {
      awaySelect.innerHTML = teamOptions;
      awaySelect.value = currentAway;
      awaySelect.onchange = () => {
        this.updateEditPenaltyTeamOptions();
        this.populatePenaltyScorerUI(this._getMatchForPenaltyPrefix("edit"), "edit");
      };
    }
  },

  async deleteCurrentMatch() {
    if (!this.isAuthenticated) {
      app.showToast("🔒 Akses ditolak. Anda belum login sebagai panitia!");
      return;
    }
    const idInput = document.getElementById("editMatchId");
    if (!idInput || !idInput.value) return;
    const mId = idInput.value;

    // Jika target adalah registry atau ID tidak valid, singkirkan tanpa konfirmasi palsu
    const isInvalid = (app.store && typeof app.store.isInvalidMatchId === 'function')
      ? app.store.isInvalidMatchId(mId)
      : (mId === 'M_SMP_23' || /^T\d+$/i.test(mId) || /^team_/i.test(mId) || mId.includes('registry') || mId.includes('config'));

    if (isInvalid) {
      if (app.store && app.store.data && Array.isArray(app.store.data.matches)) {
        app.store.data.matches = app.store.data.matches.filter(m => m.id !== mId);
        app.store.saveData();
      }
      if (window.SupabaseService && typeof window.SupabaseService.deleteMatch === 'function') {
        window.SupabaseService.deleteMatch(mId).catch(() => { });
      }
      const modal = document.getElementById("matchEditorModal");
      if (modal) modal.classList.remove("active");
      app.showToast("Item bukan pertandingan valid dan telah dibersihkan.");
      app.renderCurrentView();
      return;
    }

    const matches = this.getValidMatches();
    const match = matches.find(m => m.id === mId);
    const desc = match ? `${match.roundName || match.id}` : mId;

    if (!confirm(`⚠️ Hapus pertandingan ${desc} secara permanen dari turnamen?`)) {
      return;
    }

    if (app.store.data && Array.isArray(app.store.data.matches)) {
      const idx = app.store.data.matches.findIndex(m => m.id === mId);
      if (idx !== -1) {
        app.store.data.matches.splice(idx, 1);
      }
    }
    if (!app.store._deletedMatchIds) app.store._deletedMatchIds = new Set();
    app.store._deletedMatchIds.add(mId);
    app.store.saveData();

    if (window.SupabaseService && typeof window.SupabaseService.deleteMatch === 'function') {
      await window.SupabaseService.deleteMatch(mId);
    }

    const modal = document.getElementById("matchEditorModal");
    if (modal) modal.classList.remove("active");

    app.showToast(`🗑️ Pertandingan ${desc} berhasil dihapus!`);
    app.renderCurrentView();
    if (app && typeof app.renderMatches === 'function') {
      app.renderMatches();
    }
  },

  switchEditorMatch(matchId, populateSelect = false) {
    const matches = this.getValidMatches();
    const match = matches.find(m => m.id === matchId);
    if (!match) return;

    this.activeMatchId = match.id;
    const idInput = document.getElementById("editMatchId");
    if (idInput) idInput.value = match.id;

    const cat = match.category || "SMP";
    const stageSelect = document.getElementById("editMatchStageSelect");
    const groupSelect = document.getElementById("editMatchGroupSelect");
    const groupWrap = document.getElementById("editMatchGroupWrap");
    const titleEl = document.getElementById("editMatchTitle");
    const subTitle = document.getElementById("editMatchSubtitle");
    const submitBtn = document.getElementById("editMatchSubmitBtn");

    // Tentukan pilihan stage dari data laga
    let stageVal = "group";
    if (match.knockoutKey) {
      stageVal = match.knockoutKey;
    } else if (app.store && typeof app.store.classifyKnockoutKey === 'function') {
      stageVal = app.store.classifyKnockoutKey(match) || (app.store.classifyKnockoutStage(match) || "group");
    } else if (app.store && typeof app.store.classifyKnockoutStage === 'function') {
      stageVal = app.store.classifyKnockoutStage(match) || (match.stage && match.stage !== "group" ? match.stage : "group");
    } else if (match.stage && match.stage !== "group") {
      stageVal = match.stage;
    } else {
      stageVal = "group";
    }
    if (stageVal === "qf") stageVal = "qf1";
    if (stageVal === "sf") stageVal = "sf1";

    if (stageSelect) stageSelect.value = stageVal;
    if (groupSelect) groupSelect.value = match.group || "A";
    if (groupWrap) groupWrap.style.display = stageVal === "group" ? "block" : "none";

    const stageDisplay = stageVal === "group" ? `Grup ${match.group || 'A'}` : (match.roundName || (app.store && typeof app.store.getMatchStageName === 'function' ? app.store.getMatchStageName(match) : "Babak Gugur"));
    if (titleEl) {
      titleEl.textContent = `⚙️ Atur Pertandingan: ${stageDisplay} (${cat})`;
    }
    if (subTitle) {
      subTitle.textContent = "Pilih jenis babak (Pertandingan Biasa / Babak Gugur), tim yang bertanding, serta tanggal dan jam laga.";
    }
    if (submitBtn) {
      submitBtn.textContent = "💾 Simpan Pertandingan";
    }

    // Refresh pilihan tim sesuai stage dan grup
    this.refreshTeamOptionsForCurrentStage();

    const homeSelect = document.getElementById("editMatchHomeSelect");
    const awaySelect = document.getElementById("editMatchAwaySelect");
    if (homeSelect) homeSelect.value = match.homeId || "";
    if (awaySelect) awaySelect.value = match.awayId || "";

    const dateInput = document.getElementById("editMatchDateInput");
    if (dateInput) dateInput.value = match.date || "22 Nov 2026";
    const timeInput = document.getElementById("editMatchTimeInput");
    if (timeInput) timeInput.value = match.time || (cat === "SD" ? "08:00 - 08:30 WITA" : "08:00 - 08:40 WITA");
    this.syncEditMatchPenaltyUI(match);
  },

  async saveMatchSchedule(andNext = false) {
    if (!this.isAuthenticated) {
      app.showToast("🔒 Akses ditolak. Anda belum login sebagai panitia!");
      return;
    }
    const idInput = document.getElementById("editMatchId");
    if (!idInput) return;
    const mId = idInput.value;
    const matches = this.getValidMatches();
    const match = matches.find(m => m.id === mId);
    if (!match) return;

    const stageSelect = document.getElementById("editMatchStageSelect");
    const groupSelect = document.getElementById("editMatchGroupSelect");
    const selectedStage = stageSelect ? stageSelect.value : (match.stage || "group");

    const homeSelect = document.getElementById("editMatchHomeSelect");
    const awaySelect = document.getElementById("editMatchAwaySelect");
    const homeId = homeSelect ? homeSelect.value : "";
    const awayId = awaySelect ? awaySelect.value : "";

    if (homeId && awayId && homeId === awayId) {
      alert("⚠️ Tim 1 (Home) dan Tim 2 (Away) tidak boleh tim yang sama!");
      return;
    }

    const cat = match.category || ((app.currentCategory === "all" || !app.currentCategory) ? "SMP" : app.currentCategory);
    match.category = cat;

    if (selectedStage === "group") {
      match.stage = "group";
      match.knockoutKey = null;
      match.group = groupSelect ? groupSelect.value : (match.group || "A");
      match.roundName = `Grup ${match.group} (${cat})`;
      match.homePlaceholder = "";
      match.awayPlaceholder = "";
      match.homeId = homeId || null;
      match.awayId = awayId || null;
      match.isManualTeam = Boolean(homeId || awayId);
    } else {
      match.stage = "knockout";
      match.group = null;
      match.knockoutKey = selectedStage;

      if (selectedStage === "qf1" || selectedStage === "qf") {
        match.knockoutKey = "qf1";
        match.roundName = `Perempat Final 1 (${cat})`;
        match.homePlaceholder = "Juara Grup A";
        match.awayPlaceholder = "Runner-up Grup B";
      } else if (selectedStage === "qf2") {
        match.knockoutKey = "qf2";
        match.roundName = `Perempat Final 2 (${cat})`;
        match.homePlaceholder = "Juara Grup B";
        match.awayPlaceholder = "Runner-up Grup A";
      } else if (selectedStage === "qf3") {
        match.knockoutKey = "qf3";
        match.roundName = `Perempat Final 3 (${cat})`;
        match.homePlaceholder = "Juara Grup C";
        match.awayPlaceholder = "Runner-up Grup D";
      } else if (selectedStage === "qf4") {
        match.knockoutKey = "qf4";
        match.roundName = `Perempat Final 4 (${cat})`;
        match.homePlaceholder = "Juara Grup D";
        match.awayPlaceholder = "Runner-up Grup C";
      } else if (selectedStage === "sf1" || selectedStage === "sf") {
        match.knockoutKey = "sf1";
        match.roundName = `Semifinal 1 (${cat})`;
        match.homePlaceholder = "Pemenang QF 1";
        match.awayPlaceholder = "Pemenang QF 3";
      } else if (selectedStage === "sf2") {
        match.knockoutKey = "sf2";
        match.roundName = `Semifinal 2 (${cat})`;
        match.homePlaceholder = "Pemenang QF 2";
        match.awayPlaceholder = "Pemenang QF 4";
      } else if (selectedStage === "3rd") {
        match.knockoutKey = "3rd";
        match.roundName = `Perebutan Juara 3 (${cat})`;
        match.homePlaceholder = "Kalah Semifinal 1";
        match.awayPlaceholder = "Kalah Semifinal 2";
      } else if (selectedStage === "final") {
        match.knockoutKey = "final";
        match.roundName = `Grand Final (${cat})`;
        match.homePlaceholder = "Pemenang Semifinal 1";
        match.awayPlaceholder = "Pemenang Semifinal 2";
      }

      if (homeId || awayId) {
        match.homeId = homeId || null;
        match.awayId = awayId || null;
        match.isManualTeam = true;
      } else {
        match.isManualTeam = false;
      }
    }

    const dateInput = document.getElementById("editMatchDateInput");
    if (dateInput && dateInput.value.trim()) {
      const dVal = dateInput.value.trim();
      match.date = dVal;
      let parsedDay = null;
      if (/hari\s*1|matchday\s*1|\b22\b/i.test(dVal)) parsedDay = 1;
      else if (/hari\s*2|matchday\s*2|\b23\b/i.test(dVal)) parsedDay = 2;
      else if (/hari\s*3|matchday\s*3|\b24\b/i.test(dVal)) parsedDay = 3;
      else if (/hari\s*4|matchday\s*4|\b25\b/i.test(dVal)) parsedDay = 4;
      else if (/hari\s*5|matchday\s*5|\b26\b/i.test(dVal)) parsedDay = 5;
      else if (/hari\s*6|matchday\s*6|\b27\b/i.test(dVal)) parsedDay = 6;
      else if (/hari\s*7|matchday\s*7|\b28\b/i.test(dVal)) parsedDay = 7;
      else if (/hari\s*8|matchday\s*8|\b29\b/i.test(dVal)) parsedDay = 8;
      if (parsedDay) {
        match.day = parsedDay;
        match.matchday = parsedDay;
      }
    }
    const timeInput = document.getElementById("editMatchTimeInput");
    if (timeInput && timeInput.value.trim()) match.time = timeInput.value.trim();

    if (selectedStage !== "group") {
      const penHRaw = document.getElementById("editMatchPenaltyHomeScore")?.value ?? "";
      const penARaw = document.getElementById("editMatchPenaltyAwayScore")?.value ?? "";
      const penWinnerRaw = document.getElementById("editMatchPenaltyWinnerSelect")?.value ?? "";
      const hasPen = this._applyPenaltyInputsToMatch(match, penHRaw, penARaw, penWinnerRaw);
      if (hasPen && (match.status === "upcoming" || match.status === "scheduled" || !match.status)) {
        match.homeScore = match.homeScore !== null && match.homeScore !== undefined ? match.homeScore : 0;
        match.awayScore = match.awayScore !== null && match.awayScore !== undefined ? match.awayScore : 0;
        match.homeScoreLive = match.homeScore;
        match.awayScoreLive = match.awayScore;
        match.status = "finished";
      }
    } else {
      delete match.penaltyHomeScore;
      delete match.penaltyAwayScore;
      delete match.penaltyWinner;
    }

    if (app.store && typeof app.store.syncPlayerStatsFromMatches === 'function') {
      app.store.syncPlayerStatsFromMatches();
    }
    app.store.saveData();
    app.store.syncKnockoutFromStandings();
    app.store.saveData();

    // Sinkronisasi permanen ke Supabase Cloud (Awaited agar pasti tersimpan saat di-refresh)
    let cloudSynced = true;
    if (window.SupabaseService && typeof window.SupabaseService.syncMatch === 'function') {
      cloudSynced = await window.SupabaseService.syncMatch(match);
    }

    const stageDesc = (app.store && typeof app.store.getMatchStageName === 'function')
      ? app.store.getMatchStageName(match)
      : (match.stage === "group" ? `Grup ${match.group}` : (match.roundName || 'Babak Gugur'));
    if (cloudSynced) {
      app.showToast(`✅ Pertandingan (${stageDesc} • ${match.date} • ${match.time}) berhasil disimpan!`);
    } else {
      app.showToast(`⚠️ Tersimpan lokal (${stageDesc}), tapi GAGAL sinkron ke server Supabase. Cek koneksi internet!`);
    }
    app.renderCurrentView();
    if (app && typeof app.renderBracket === 'function') app.renderBracket();
    if (app && typeof app.renderMatches === 'function') app.renderMatches();
    if (app && typeof app.updateHeroLiveBadge === 'function') {
      app.updateHeroLiveBadge();
    }
    if (app && typeof app.refreshActiveMatchDetail === 'function') {
      app.refreshActiveMatchDetail();
    }

    if (andNext) {
      // Cari index laga berikutnya
      const currIdx = matches.findIndex(m => m.id === mId);
      if (currIdx >= 0 && currIdx < matches.length - 1) {
        const nextMatch = matches[currIdx + 1];
        this.switchEditorMatch(nextMatch.id, true);
        return;
      }
    }

    const modal = document.getElementById("matchEditorModal");
    if (modal) modal.classList.remove("active");
  },

  // ==========================================
  openYoutubeLiveModal() {},
  previewYoutubeUrl(url) {},
  saveYoutubeLiveConfig() {},

  // SETTINGS MANAGEMENT
  populateSettingsForm() {
    const cfg = (app.store && app.store.data && app.store.data.config) || {};
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = (val !== undefined && val !== null) ? val : "";
    };

    setVal("settingName", cfg.tournamentName);
    setVal("settingSub", cfg.subTitle);
    setVal("settingVenue", cfg.venue);
    setVal("settingDates", cfg.dates);
    let cleanAnn = cfg.runningAnnouncement || "";
    if (cleanAnn.includes("Selamat Datang")) {
      cleanAnn = "🏆 " + cleanAnn.replace(/^.*Selamat Datang/i, "Selamat Datang").trim();
    }
    setVal("settingAnnouncement", cleanAnn);

    // MVP fields
    const mvp = (app.store.data.homeData && app.store.data.homeData.mvp) || {};
    if (mvp) {
      if (document.getElementById("settingMvpName")) document.getElementById("settingMvpName").value = mvp.name || "";
      if (document.getElementById("settingMvpNumber")) document.getElementById("settingMvpNumber").value = mvp.number || "";
      if (document.getElementById("settingMvpTeam")) document.getElementById("settingMvpTeam").value = mvp.team || "";
      if (document.getElementById("settingMvpPos")) document.getElementById("settingMvpPos").value = mvp.position || "";
      if (document.getElementById("settingMvpGoals")) document.getElementById("settingMvpGoals").value = mvp.goals || 0;
      if (document.getElementById("settingMvpQuote")) document.getElementById("settingMvpQuote").value = mvp.quote || "";
    }

    // Supabase fields
    try {
      const defaultUrl = "https://qxanfoqijpznszezwzef.supabase.co";
      const defaultKey = "sb_publishable_3sH1x2EhzsmxKtCAei-sbg_ZAunYZja";
      let url = defaultUrl;
      let key = defaultKey;
      const stored = localStorage.getItem("acc_supabase_cfg");
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (parsed && parsed.url) url = parsed.url;
          if (parsed && parsed.anonKey && parsed.anonKey.length >= 30) key = parsed.anonKey;
        } catch (e) { }
      }
      if (document.getElementById("settingSupabaseUrl")) {
        document.getElementById("settingSupabaseUrl").value = url;
      }
      if (document.getElementById("settingSupabaseKey")) {
        document.getElementById("settingSupabaseKey").value = key;
      }
    } catch (e) { }
  },

  async saveSupabaseConfig() {
    const urlInput = document.getElementById("settingSupabaseUrl");
    const keyInput = document.getElementById("settingSupabaseKey");
    let url = urlInput?.value.trim() || "";
    let key = keyInput?.value.trim() || "";

    // Auto-detect if user pasted .env.local snippet into URL or Key input
    if (window.SupabaseService && window.SupabaseService.parseEnvSnippet) {
      const fromKey = window.SupabaseService.parseEnvSnippet(key);
      const fromUrl = window.SupabaseService.parseEnvSnippet(url);
      if (fromKey) {
        if (fromKey.url && (!url || url.length < 15)) url = fromKey.url;
        if (fromKey.key) key = fromKey.key;
      }
      if (fromUrl) {
        if (fromUrl.url) url = fromUrl.url;
        if (fromUrl.key && !key) key = fromUrl.key;
      }
    }

    if (!url) {
      url = "https://qxanfoqijpznszezwzef.supabase.co";
    }

    if (!key) {
      alert("Harap masukkan Kunci Supabase (bisa yang diawali 'sb_publishable_' atau 'eyJ...')!");
      return;
    }

    if (window.SupabaseService) {
      const ok = window.SupabaseService.configure(url, key);
      if (ok) {
        if (urlInput) urlInput.value = window.SupabaseService.cleanUrl(url);
        if (keyInput) keyInput.value = window.SupabaseService.cleanKey(key);

        app.showToast("⚡ Supabase Cloud aktif & tersambung!");

        if (window.SupabaseService.testConnection) {
          const test = await window.SupabaseService.testConnection();
          if (!test.ok) {
            console.warn("Supabase test info:", test.message);
          }
        }

        if (app.initSupabaseSync) app.initSupabaseSync();
      } else {
        const detail = (window.SupabaseService && window.SupabaseService.lastError) || "Periksa kembali URL dan Kunci Supabase Anda.";
        alert(detail);
      }
    } else {
      alert("Library Supabase belum siap dimuat. Coba refresh halaman Anda.");
    }
  },

  _reportCloudSyncToast(cloudSynced, successMsg, localFallbackLabel = "Perubahan") {
    if (!window.app || typeof window.app.showToast !== "function") return;
    if (cloudSynced) {
      window.app.showToast(successMsg);
      return;
    }
    const detail = (window.SupabaseService && window.SupabaseService.lastError) || "gagal menyinkronkan ke Supabase (cek login/izin admin_users)";
    window.app.showToast(`⚠️ ${localFallbackLabel} tersimpan lokal, tapi BELUM masuk Cloud: ${detail}`);
  },

  _dataUrlToBlob(dataUrl) {
    if (typeof dataUrl !== "string") return null;
    const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!match) return null;
    const mime = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
    const bin = atob(match[2].replace(/\s+/g, ""));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  },

  async _uploadImageToStorage(source, prefix = "acc", maxDim = 512, quality = 0.92) {
    if (!source || !window.SupabaseService || !window.SupabaseService.isConfigured || typeof window.SupabaseService.uploadImage !== "function") {
      return null;
    }
    try {
      let uploadBlob = null;
      if (typeof File !== "undefined" && source instanceof File) {
        if (/^image\/(jpeg|png|webp)$/i.test(source.type) && source.size <= 120 * 1024) {
          uploadBlob = source;
        } else {
          const dataUrl = await this.compressImageToDataUrl(source, maxDim, quality, "image/webp");
          uploadBlob = this._dataUrlToBlob(dataUrl);
        }
      } else if (typeof source === "string" && source.startsWith("data:image/")) {
        const dataUrl = await this.compressImageToDataUrl(source, maxDim, quality, "image/webp");
        uploadBlob = this._dataUrlToBlob(dataUrl);
      } else if (typeof Blob !== "undefined" && source instanceof Blob) {
        const dataUrl = await this.compressImageToDataUrl(source, maxDim, quality, "image/webp");
        uploadBlob = this._dataUrlToBlob(dataUrl);
      }
      if (!uploadBlob) return null;
      return await window.SupabaseService.uploadImage(uploadBlob, prefix);
    } catch (err) {
      console.warn("[Storage Upload] notice:", err);
      return null;
    }
  },

  _isPublicTournamentAssetUrl(url) {
    return typeof url === "string" && /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/tournament-assets\//i.test(url.trim());
  },

  async _optimizeAssetToStorage(val, prefix, maxDim = 512, quality = 0.92, optimizeLargeStorageUrls = false) {
    if (typeof val !== "string" || !val.trim()) return { found: false, migrated: false, url: val };
    if (val.startsWith("data:image/")) {
      const url = await this._uploadImageToStorage(val, prefix, maxDim, quality);
      return { found: true, migrated: Boolean(url), url: url || val };
    }
    if (optimizeLargeStorageUrls && this._isPublicTournamentAssetUrl(val) && typeof fetch === "function") {
      try {
        const resp = await fetch(val, { mode: "cors" });
        if (!resp.ok) return { found: false, migrated: false, url: val };
        const origBlob = await resp.blob();
        if (!origBlob || origBlob.size <= 100 * 1024) {
          return { found: false, migrated: false, url: val };
        }
        const crispDataUrl = await this.compressImageToDataUrl(origBlob, maxDim, quality, "image/webp");
        const crispBlob = this._dataUrlToBlob(crispDataUrl);
        if (!crispBlob || crispBlob.size >= origBlob.size * 0.75) {
          return { found: false, migrated: false, url: val };
        }
        const newUrl = await window.SupabaseService.uploadImage(crispBlob, prefix);
        return { found: true, migrated: Boolean(newUrl), url: newUrl || val };
      } catch (err) {
        console.warn("[Storage Optimize] skip:", prefix, err);
        return { found: false, migrated: false, url: val };
      }
    }
    return { found: false, migrated: false, url: val };
  },

  async _migrateTeamBase64Assets(teamObj, optimizeLargeStorageUrls = false) {
    let found = 0;
    let migrated = 0;
    let logoMigrated = false;
    if (!teamObj || typeof teamObj !== "object") return { found, migrated, logoMigrated };

    const logoRes = await this._optimizeAssetToStorage(teamObj.logo, "team_logo", 512, 0.92, optimizeLargeStorageUrls);
    if (logoRes.found) found++;
    if (logoRes.migrated) {
      teamObj.logo = logoRes.url;
      migrated++;
      logoMigrated = true;
    }

    if (teamObj.official) {
      const coachRes = await this._optimizeAssetToStorage(teamObj.official.coachPhoto, "coach_photo", 640, 0.90, optimizeLargeStorageUrls);
      if (coachRes.found) found++;
      if (coachRes.migrated) {
        teamObj.official.coachPhoto = coachRes.url;
        migrated++;
      }

      const mgrRes = await this._optimizeAssetToStorage(teamObj.official.managerPhoto, "manager_photo", 640, 0.90, optimizeLargeStorageUrls);
      if (mgrRes.found) found++;
      if (mgrRes.migrated) {
        teamObj.official.managerPhoto = mgrRes.url;
        migrated++;
      }
    }

    if (Array.isArray(teamObj.players)) {
      for (const p of teamObj.players) {
        if (!p) continue;
        const pRes = await this._optimizeAssetToStorage(p.photo, "player_photo", 640, 0.90, optimizeLargeStorageUrls);
        if (pRes.found) found++;
        if (pRes.migrated) {
          p.photo = pRes.url;
          migrated++;
        }
      }
    }
    return { found, migrated, logoMigrated };
  },

  async migrateBase64ImagesToStorage() {
    if (!this.isAuthenticated) {
      this.openLoginModal();
      return;
    }
    if (!window.SupabaseService || !window.SupabaseService.isConfigured) {
      window.app?.showToast("⚠️ Supabase belum terhubung.");
      return;
    }

    const btn = document.getElementById("btnMigrateBase64Storage");
    const origText = btn ? btn.textContent : "";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "⏳ Mengoptimasi & memigrasikan foto...";
    }

    let found = 0;
    let migrated = 0;
    const data = app.store.data || {};

    try {
      // 1. Hero banner
      if (data.config && data.config.heroBannerImage) {
        const res = await this._optimizeAssetToStorage(data.config.heroBannerImage, "hero_banner", 1600, 0.92, true);
        if (res.found) found++;
        if (res.migrated) {
          data.config.heroBannerImage = res.url;
          migrated++;
          await window.SupabaseService.syncConfig(data.config);
        }
      }

      // 2. Teams (logo, coach, manager, players) - termasuk file PNG Storage > 100 KB menjadi WebP HD q=0.92
      if (Array.isArray(data.teams)) {
        for (const team of data.teams) {
          const res = await this._migrateTeamBase64Assets(team, true);
          found += res.found;
          migrated += res.migrated;
          if (res.migrated > 0) {
            await window.SupabaseService.syncTeam(team);
            if (res.logoMigrated && typeof window.SupabaseService.syncTeamLogo === "function") {
              await window.SupabaseService.syncTeamLogo(team.id, team.logo);
            }
          }
        }
      }

      // 3. Moments
      if (Array.isArray(data.moments)) {
        let momentsChanged = false;
        for (const m of data.moments) {
          const raw = m && (m.image || m.mediaUrl || m.media_url || "");
          const res = await this._optimizeAssetToStorage(raw, "moment", 1280, 0.92, true);
          if (res.found) found++;
          if (res.migrated) {
            m.image = res.url;
            m.mediaUrl = res.url;
            m.media_url = res.url;
            migrated++;
            momentsChanged = true;
            await window.SupabaseService.syncMoment(m);
          }
        }
        if (momentsChanged && typeof window.SupabaseService.syncMomentsList === "function") {
          await window.SupabaseService.syncMomentsList(data.moments);
        }
      }

      // 4. Sponsors
      if (data.sponsors && typeof data.sponsors === "object") {
        for (const tier of ["platinum", "gold", "media"]) {
          const list = Array.isArray(data.sponsors[tier]) ? data.sponsors[tier] : [];
          for (const sp of list) {
            if (!sp) continue;
            const res = await this._optimizeAssetToStorage(sp.image, "sponsor_logo", 512, 0.92, true);
            if (res.found) found++;
            if (res.migrated) {
              sp.image = res.url;
              migrated++;
              await window.SupabaseService.syncSponsor(sp, tier);
            }
          }
        }
      }

      // 5. MVPs
      if (data.homeData && Array.isArray(data.homeData.mvps)) {
        let mvpsChanged = false;
        for (const mvp of data.homeData.mvps) {
          if (!mvp) continue;
          const res = await this._optimizeAssetToStorage(mvp.photo, "mvp_photo", 640, 0.92, true);
          if (res.found) found++;
          if (res.migrated) {
            mvp.photo = res.url;
            migrated++;
            mvpsChanged = true;
          }
        }
        if (mvpsChanged) {
          data.homeData.mvp = data.homeData.mvps[0] || data.homeData.mvp;
          if (typeof window.SupabaseService.syncMvpList === "function") {
            await window.SupabaseService.syncMvpList(data.homeData.mvps);
          }
        }
      }

      if (migrated > 0) {
        app.store.saveData();
        app.renderCurrentView();
        app.renderHeroBanner();
        app.renderSponsors();
        app.renderMoments();
        app.renderMvpSection();
      }

      if (found === 0) {
        window.app?.showToast("✅ Seluruh gambar sudah optimal di Storage (0 base64 / file >100KB).");
      } else if (migrated === found) {
        window.app?.showToast(`☁️✅ ${migrated} gambar berhasil dioptimasi/migrasi ke Storage WebP HD!`);
      } else {
        window.app?.showToast(`⚠️ ${migrated}/${found} gambar berhasil dimigrasikan. Cek koneksi/izin Storage untuk sisanya.`);
      }
    } catch (err) {
      console.error("Migrate base64 error:", err);
      window.app?.showToast("⚠️ Gagal migrasi foto ke Storage: " + (err && err.message ? err.message : "error"));
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = origText || "☁️ Optimasi & Migrasi Foto ke Storage";
      }
    }
  },

  async saveSettings() {
    if (!this.isAuthenticated) {
      app.showToast("🔒 Akses ditolak. Anda belum login sebagai panitia!");
      return;
    }
    const cfg = app.store.data.config;
    cfg.tournamentName = document.getElementById("settingName").value.trim();
    cfg.subTitle = document.getElementById("settingSub").value.trim();
    cfg.venue = document.getElementById("settingVenue").value.trim();
    cfg.dates = document.getElementById("settingDates").value.trim();

    delete cfg.adminPin;
    delete cfg.adminPinHash; // PIN authentication retired in favor of Supabase Auth
    let savedAnn = document.getElementById("settingAnnouncement").value.trim();
    if (savedAnn.includes("Selamat Datang")) {
      savedAnn = "🏆 " + savedAnn.replace(/^.*Selamat Datang/i, "Selamat Datang").trim();
    }
    cfg.runningAnnouncement = savedAnn;

    // Update legacy single-MVP fields only when those inputs exist in DOM (avoid wiping multi-MVP spotlight)
    if (!app.store.data.homeData) app.store.data.homeData = { mvp: null, news: [], moments: [], sponsors: { platinum: [], gold: [], media: [] } };
    const mvpNameEl = document.getElementById("settingMvpName");
    if (mvpNameEl) {
      const mvpNameVal = (mvpNameEl.value || "").trim();
      if (mvpNameVal) {
        if (!app.store.data.homeData.mvp) app.store.data.homeData.mvp = {};
        const mvp = app.store.data.homeData.mvp;
        mvp.name = mvpNameVal;
        if (document.getElementById("settingMvpNumber")) mvp.number = parseInt(document.getElementById("settingMvpNumber").value, 10) || 10;
        if (document.getElementById("settingMvpTeam")) mvp.team = document.getElementById("settingMvpTeam").value.trim();
        if (document.getElementById("settingMvpPos")) mvp.position = document.getElementById("settingMvpPos").value.trim();
        if (document.getElementById("settingMvpGoals")) mvp.goals = parseInt(document.getElementById("settingMvpGoals").value, 10) || 0;
        if (document.getElementById("settingMvpQuote")) mvp.quote = document.getElementById("settingMvpQuote").value.trim();
      } else {
        app.store.data.homeData.mvp = null;
      }
    }

    app.store.saveData();
    let cloudSynced = false;
    if (window.SupabaseService && typeof window.SupabaseService.syncConfig === "function") {
      cloudSynced = await window.SupabaseService.syncConfig(cfg);
    }
    app.renderHeader();
    if (app.currentTab === "home") app.renderHome();
    this._reportCloudSyncToast(
      cloudSynced,
      "☁️ Pengaturan turnamen berhasil disimpan ke Database Online!",
      "Pengaturan turnamen"
    );
    document.getElementById("adminDashboardModal").classList.remove("active");
  },

  // EDITOR FOOTER BERANDA
  openFooterEditorModal() {
    if (!this.isAuthenticated) {
      this.openLoginModal();
      return;
    }
    const defaults = (window.app && typeof window.app.getDefaultFooterConfig === "function")
      ? window.app.getDefaultFooterConfig()
      : {};
    const saved = (app.store && app.store.data && app.store.data.config && app.store.data.config.footer) || {};
    const f = { ...defaults, ...saved };

    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = (val !== undefined && val !== null) ? val : "";
    };
    setVal("footerBrandTitleInput", f.brandTitle);
    setVal("footerTaglineInput", f.tagline);
    setVal("footerOrganizerInput", f.organizer);
    setVal("footerScheduleInput", f.scheduleText);
    setVal("footerVenueInput", f.venueText);
    setVal("footerVenueMapInput", f.venueMapUrl || "");
    setVal("footerContactLabelInput", f.contactLabel);
    setVal("footerContactInfoInput", f.contactInfo);
    setVal("footerInstagramInput", f.socialInstagram);
    setVal("footerEmailInput", f.contactEmail || "");
    setVal("footerExtraNoteInput", f.extraNote);
    setVal("footerCopyrightInput", f.copyrightText);

    document.getElementById("footerEditorModal")?.classList.add("active");
  },

  closeFooterEditorModal() {
    document.getElementById("footerEditorModal")?.classList.remove("active");
  },

  async saveFooterConfig(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (!this.isAuthenticated) {
      window.app?.showToast("🔒 Akses ditolak. Anda belum login sebagai panitia!");
      return;
    }
    const getVal = (id) => (document.getElementById(id)?.value || "").trim();
    const defaults = (window.app && typeof window.app.getDefaultFooterConfig === "function")
      ? window.app.getDefaultFooterConfig()
      : {};

    const rawMapUrl = getVal("footerVenueMapInput");
    const safeMapUrl = /^https:\/\//i.test(rawMapUrl) ? rawMapUrl : "";

    const footerObj = {
      brandTitle: getVal("footerBrandTitleInput") || defaults.brandTitle || "Al-Fayyadh Champions Cup 2026",
      tagline: getVal("footerTaglineInput"),
      organizer: getVal("footerOrganizerInput"),
      scheduleText: getVal("footerScheduleInput"),
      venueText: getVal("footerVenueInput"),
      venueMapUrl: safeMapUrl,
      contactLabel: getVal("footerContactLabelInput"),
      contactInfo: getVal("footerContactInfoInput"),
      socialInstagram: getVal("footerInstagramInput"),
      contactEmail: getVal("footerEmailInput"),
      extraNote: getVal("footerExtraNoteInput"),
      copyrightText: getVal("footerCopyrightInput") || defaults.copyrightText || "© 2026 Ma'had Tahfizhul Qur'an Al Fayyadh"
    };

    if (!app.store.data.config) app.store.data.config = {};
    app.store.data.config.footer = footerObj;
    app.store.saveData();

    let cloudSynced = false;
    if (window.SupabaseService && typeof window.SupabaseService.syncFooterConfig === "function") {
      cloudSynced = await window.SupabaseService.syncFooterConfig(footerObj);
    }

    if (window.app && typeof window.app.renderHomeFooter === "function") {
      window.app.renderHomeFooter();
    }
    this.closeFooterEditorModal();
    this._reportCloudSyncToast(
      cloudSynced,
      "☁️ Footer beranda berhasil disimpan ke Database Online!",
      "Footer beranda"
    );
  },

  async resetFooterConfig() {
    if (!this.isAuthenticated) {
      this.openLoginModal();
      return;
    }
    if (!confirm("Kembalikan isi footer beranda ke teks bawaan?")) return;
    const defaults = (window.app && typeof window.app.getDefaultFooterConfig === "function")
      ? window.app.getDefaultFooterConfig()
      : {};
    if (!app.store.data.config) app.store.data.config = {};
    app.store.data.config.footer = { ...defaults };
    app.store.saveData();

    let cloudSynced = false;
    if (window.SupabaseService && typeof window.SupabaseService.syncFooterConfig === "function") {
      cloudSynced = await window.SupabaseService.syncFooterConfig(app.store.data.config.footer);
    }
    if (window.app && typeof window.app.renderHomeFooter === "function") {
      window.app.renderHomeFooter();
    }
    this.openFooterEditorModal();
    this._reportCloudSyncToast(
      cloudSynced,
      "🔄 Footer beranda dikembalikan ke default & disinkronkan!",
      "Reset footer beranda"
    );
  },

  // INBOX KOTAK SARAN PENGUNJUNG (PANITIA ONLY)
  async openSuggestionsModal() {
    if (!this.isAuthenticated) {
      this.openLoginModal();
      return;
    }
    const modal = document.getElementById("adminSuggestionsModal");
    if (modal) modal.classList.add("active");
    await this.loadSuggestions();
  },

  closeSuggestionsModal() {
    document.getElementById("adminSuggestionsModal")?.classList.remove("active");
  },

  async loadSuggestions() {
    const listEl = document.getElementById("adminSuggestionsList");
    const summaryEl = document.getElementById("suggestionsSummaryText");
    if (!listEl) return;
    if (!this.isAuthenticated) {
      listEl.innerHTML = `<p style="font-size:0.85rem;color:#ef4444;">Akses ditolak. Silakan login sebagai panitia.</p>`;
      return;
    }

    listEl.innerHTML = `<p style="font-size:0.85rem;color:var(--text-muted);">Memuat kotak saran dari Supabase...</p>`;
    if (!window.SupabaseService || typeof window.SupabaseService.fetchSuggestions !== "function") {
      listEl.innerHTML = `<p style="font-size:0.85rem;color:#f59e0b;">Layanan Supabase belum tersedia.</p>`;
      return;
    }

    const res = await window.SupabaseService.fetchSuggestions();
    if (!res || !res.ok) {
      const errText = _adminEsc(res && res.error ? res.error : "Tabel public.suggestions belum dibuat di Supabase SQL Editor.");
      listEl.innerHTML = `<div style="padding:12px;border:1px solid rgba(245,158,11,0.35);border-radius:10px;background:rgba(245,158,11,0.08);font-size:0.84rem;color:#fde68a;">⚠️ Gagal memuat saran: ${errText}</div>`;
      return;
    }

    const rows = Array.isArray(res.rows) ? res.rows : [];
    const openCount = rows.filter(r => !r.handled).length;
    if (summaryEl) {
      summaryEl.textContent = `Total ${rows.length} saran (${openCount} belum ditangani). Hanya terlihat oleh panitia.`;
    }

    if (rows.length === 0) {
      listEl.innerHTML = `<p style="font-size:0.86rem;color:var(--text-muted);padding:12px 0;">Belum ada saran masuk dari pengunjung.</p>`;
      return;
    }

    listEl.innerHTML = rows.map(row => {
      const safeId = _adminEsc(row.id);
      const safeCat = _adminEsc(row.category || "Lainnya");
      const safeMsg = _adminEsc(row.message || "");
      const safeAuthor = row.author ? _adminEsc(row.author) : "Anonim";
      const dateStr = row.created_at ? _adminEsc(new Date(row.created_at).toLocaleString("id-ID")) : "";
      const isHandled = !!row.handled;
      const badgeStyle = isHandled
        ? "background:rgba(16,185,129,0.16);color:#34d399;border:1px solid rgba(16,185,129,0.35);"
        : "background:rgba(245,158,11,0.16);color:#fbbf24;border:1px solid rgba(245,158,11,0.35);";

      return `
        <div class="suggestion-admin-card" style="padding:12px 14px;border-radius:12px;border:1px solid rgba(255,255,255,0.1);background:rgba(15,23,42,0.65);display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span style="font-size:0.78rem;font-weight:700;padding:3px 9px;border-radius:999px;${badgeStyle}">
              ${isHandled ? "✅ Ditangani" : "🕒 Baru"} • ${safeCat}
            </span>
            <span style="font-size:0.76rem;color:#94a3b8;">${dateStr}</span>
          </div>
          <p style="margin:0;font-size:0.88rem;line-height:1.5;color:#f8fafc;white-space:pre-wrap;word-break:break-word;">${safeMsg}</p>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding-top:4px;border-top:1px solid rgba(255,255,255,0.06);">
            <span style="font-size:0.78rem;color:#cbd5e1;">Pengirim: <strong>${safeAuthor}</strong></span>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-outline btn-sm" data-saran-action="toggle" data-saran-id="${safeId}" data-saran-next="${isHandled ? "0" : "1"}">
                ${isHandled ? "Buka Kembali" : "Tandai Ditangani"}
              </button>
              <button type="button" class="btn btn-outline btn-sm" data-saran-action="delete" data-saran-id="${safeId}" style="color:#f87171;border-color:rgba(239,68,68,0.4);">
                Hapus
              </button>
            </div>
          </div>
        </div>
      `;
    }).join("");

    if (!listEl.dataset.saranListBound) {
      listEl.dataset.saranListBound = "1";
      listEl.addEventListener("click", async (ev) => {
        const btn = ev.target && ev.target.closest ? ev.target.closest("[data-saran-action]") : null;
        if (!btn) return;
        const action = btn.dataset.saranAction;
        const id = btn.dataset.saranId;
        if (!id) return;
        if (action === "toggle") {
          await this.toggleSuggestionHandled(id, btn.dataset.saranNext === "1");
        } else if (action === "delete") {
          await this.deleteSuggestion(id);
        }
      });
    }
  },

  async toggleSuggestionHandled(id, handled) {
    if (!this.isAuthenticated || !window.SupabaseService) return;
    const ok = await window.SupabaseService.updateSuggestionHandled(id, handled);
    if (ok) {
      window.app?.showToast(handled ? "✅ Saran ditandai sudah ditangani." : "🕒 Status saran dibuka kembali.");
      await this.loadSuggestions();
    }
  },

  async deleteSuggestion(id) {
    if (!this.isAuthenticated || !window.SupabaseService) return;
    if (!confirm("Hapus saran ini secara permanen?")) return;
    const ok = await window.SupabaseService.deleteSuggestion(id);
    if (ok) {
      window.app?.showToast("🗑️ Saran berhasil dihapus.");
      await this.loadSuggestions();
    }
  },

  // BACKUP & RESTORE
  exportData() {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(app.store.data, null, 2));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `futsal_tournament_backup_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    app.showToast("File data turnamen berhasil di-download.");
  },

  _safeParseUntrustedJson(rawText) {
    const MAX_JSON_BYTES = 10 * 1024 * 1024; // 10 MB
    if (typeof rawText !== "string" || !rawText.trim()) {
      throw new Error("Konten JSON kosong.");
    }
    if (rawText.length > MAX_JSON_BYTES) {
      throw new Error("Ukuran data melebihi batas 10 MB.");
    }
    if (/["'](?:__proto__|constructor|prototype)["']\s*:/.test(rawText)) {
      throw new Error("Kunci berbahaya (__proto__/constructor/prototype) ditolak.");
    }
    const parsed = JSON.parse(rawText, (key, value) => {
      if (key === "__proto__" || key === "constructor" || key === "prototype") {
        throw new Error("Kunci JSON berbahaya ditolak: " + key);
      }
      return value;
    });
    const scanSafe = (node, depth = 0) => {
      if (depth > 20) throw new Error("Struktur JSON terlalu dalam.");
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) scanSafe(node[i], depth + 1);
        return;
      }
      for (const k of Object.keys(node)) {
        if (k === "__proto__" || k === "constructor" || k === "prototype") {
          throw new Error("Kunci objek berbahaya ditolak: " + k);
        }
        scanSafe(node[k], depth + 1);
      }
    };
    scanSafe(parsed);
    return parsed;
  },

  _validateAndNormalizeTournamentImport(parsed) {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Root data bukan objek JSON valid.");
    }
    if (!Array.isArray(parsed.teams) || !Array.isArray(parsed.matches) || !parsed.config || typeof parsed.config !== "object" || Array.isArray(parsed.config)) {
      throw new Error("Struktur wajib (teams[], matches[], config{}) tidak lengkap atau bertipe salah.");
    }
    if (parsed.teams.length > 200 || parsed.matches.length > 500) {
      throw new Error("Jumlah item melebihi batas wajar turnamen.");
    }

    const baseCfg = (app.store && app.store.data && app.store.data.config) ? { ...app.store.data.config } : {};
    delete baseCfg.adminPin;
    delete baseCfg.adminPinHash;
    const rawCfg = parsed.config;
    const strField = (val, fallback = "", maxLen = 2000) => (typeof val === "string" ? val.slice(0, maxLen) : fallback);
    const cleanConfig = {
      tournamentName: strField(rawCfg.tournamentName, baseCfg.tournamentName || "Al-Fayyadh Champions Cup 2026", 200),
      subTitle: strField(rawCfg.subTitle, baseCfg.subTitle || "", 300),
      edition: strField(rawCfg.edition, baseCfg.edition || "ACC 2026", 60),
      venue: strField(rawCfg.venue, baseCfg.venue || "", 300),
      dates: strField(rawCfg.dates, baseCfg.dates || "", 120),
      runningAnnouncement: strField(rawCfg.runningAnnouncement, baseCfg.runningAnnouncement || "", 500),
      contactCommittee: strField(rawCfg.contactCommittee, baseCfg.contactCommittee || "", 200),
      heroBannerImage: _adminSafeImg(rawCfg.heroBannerImage || baseCfg.heroBannerImage || "assets/hero_banner.jpg", "assets/hero_banner.jpg"),
      youtubeLiveUrl: typeof rawCfg.youtubeLiveUrl === "string" && /^https:\/\/(www\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com)\//i.test(rawCfg.youtubeLiveUrl.trim()) ? rawCfg.youtubeLiveUrl.trim() : "",
      youtubeLiveTitle: strField(rawCfg.youtubeLiveTitle, "", 200),
      rulesText: typeof rawCfg.rulesText === "string" ? rawCfg.rulesText.slice(0, 100000) : (baseCfg.rulesText || "")
    };

    const normTeams = parsed.teams.map((t, idx) => {
      if (!t || typeof t !== "object" || Array.isArray(t) || typeof t.id !== "string" || !t.id.trim()) {
        throw new Error(`Data tim pada indeks ${idx} tidak valid.`);
      }
      return (app.store && typeof app.store.normalizeTeam === "function")
        ? app.store.normalizeTeam(t, idx)
        : t;
    }).filter(Boolean);

    const normMatches = parsed.matches.map((m, idx) => {
      if (!m || typeof m !== "object" || Array.isArray(m) || typeof m.id !== "string" || !m.id.trim()) {
        throw new Error(`Data pertandingan pada indeks ${idx} tidak valid.`);
      }
      return (app.store && typeof app.store.normalizeMatch === "function")
        ? app.store.normalizeMatch(m, normTeams)
        : m;
    }).filter(Boolean);

    const currentHome = (app.store && app.store.data && app.store.data.homeData) ? app.store.data.homeData : { mvp: null, mvps: [], news: [], sponsors: { platinum: [], gold: [], media: [] } };
    const cleanHomeData = {
      mvp: (parsed.homeData && parsed.homeData.mvp && typeof parsed.homeData.mvp === "object" && !Array.isArray(parsed.homeData.mvp)) ? parsed.homeData.mvp : currentHome.mvp || null,
      mvps: (parsed.homeData && Array.isArray(parsed.homeData.mvps)) ? parsed.homeData.mvps.slice(0, 50) : (currentHome.mvps || []),
      news: (parsed.homeData && Array.isArray(parsed.homeData.news)) ? parsed.homeData.news.slice(0, 50) : (currentHome.news || []),
      sponsors: (parsed.homeData && parsed.homeData.sponsors && typeof parsed.homeData.sponsors === "object" && !Array.isArray(parsed.homeData.sponsors))
        ? {
            platinum: Array.isArray(parsed.homeData.sponsors.platinum) ? parsed.homeData.sponsors.platinum.slice(0, 50) : [],
            gold: Array.isArray(parsed.homeData.sponsors.gold) ? parsed.homeData.sponsors.gold.slice(0, 50) : [],
            media: Array.isArray(parsed.homeData.sponsors.media) ? parsed.homeData.sponsors.media.slice(0, 50) : []
          }
        : (currentHome.sponsors || { platinum: [], gold: [], media: [] })
    };

    const cleanMoments = Array.isArray(parsed.moments)
      ? parsed.moments.slice(0, 100).filter(m => m && typeof m === "object" && !Array.isArray(m) && m.id)
      : (Array.isArray(app.store?.data?.moments) ? app.store.data.moments : []);

    return {
      config: cleanConfig,
      teams: normTeams,
      matches: normMatches,
      moments: cleanMoments,
      homeData: cleanHomeData
    };
  },

  importData(event) {
    if (!this.isAuthenticated) {
      app.showToast("🔒 Akses ditolak. Silakan login sebagai panitia terlebih dahulu!");
      return;
    }
    const file = event && event.target && event.target.files ? event.target.files[0] : null;
    if (!file) return;

    const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
    if (file.size > MAX_IMPORT_BYTES) {
      alert("Ukuran file JSON melebihi batas maksimal 10 MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const parsed = this._safeParseUntrustedJson(e.target.result);
        const validated = this._validateAndNormalizeTournamentImport(parsed);
        app.store.data = validated;
        app.store.saveData();
        app.store.syncKnockoutFromStandings();
        app.renderHeader();
        app.renderCurrentView();
        if (app && typeof app.updateHeroLiveBadge === 'function') {
          app.updateHeroLiveBadge();
        }
        app.showToast("Data turnamen berhasil di-import dan divalidasi!");
        document.getElementById("adminDashboardModal")?.classList.remove("active");
      } catch (err) {
        alert("Gagal mengimpor file JSON: " + (err && err.message ? err.message : "Format tidak valid."));
      }
    };
    reader.readAsText(file);
  },

  // ==========================================
  // DEVICE SYNC (HP ↔ LAPTOP) SUITE
  // ==========================================
  openDeviceSyncModal(tab = 'export') {
    const modal = document.getElementById("deviceSyncModal");
    if (!modal) return;
    this.switchSyncTab(tab);

    // Generate fresh export code
    const exportTextarea = document.getElementById("deviceSyncExportCode");
    if (exportTextarea && window.app && app.store && app.store.data) {
      exportTextarea.value = JSON.stringify(app.store.data);
    }

    modal.classList.add("active");
  },

  switchSyncTab(tab) {
    const tabExport = document.getElementById("syncTabExport");
    const tabImport = document.getElementById("syncTabImport");
    const tabCloud = document.getElementById("syncTabCloud");
    const btnExport = document.getElementById("tabBtnSyncExport");
    const btnImport = document.getElementById("tabBtnSyncImport");
    const btnCloud = document.getElementById("tabBtnSyncCloud");

    if (tab === 'import') {
      if (tabExport) tabExport.style.display = "none";
      if (tabImport) tabImport.style.display = "block";
      if (tabCloud) tabCloud.style.display = "none";

      if (btnExport) { btnExport.className = "btn btn-sm btn-outline"; }
      if (btnImport) { btnImport.className = "btn btn-sm btn-primary"; }
      if (btnCloud) { btnCloud.className = "btn btn-sm btn-outline"; }
    } else if (tab === 'cloud') {
      if (tabExport) tabExport.style.display = "none";
      if (tabImport) tabImport.style.display = "none";
      if (tabCloud) tabCloud.style.display = "block";

      if (btnExport) { btnExport.className = "btn btn-sm btn-outline"; }
      if (btnImport) { btnImport.className = "btn btn-sm btn-outline"; }
      if (btnCloud) { btnCloud.className = "btn btn-sm btn-primary"; }
    } else {
      if (tabExport) tabExport.style.display = "block";
      if (tabImport) tabImport.style.display = "none";
      if (tabCloud) tabCloud.style.display = "none";

      if (btnExport) { btnExport.className = "btn btn-sm btn-primary"; }
      if (btnImport) { btnImport.className = "btn btn-sm btn-outline"; }
      if (btnCloud) { btnCloud.className = "btn btn-sm btn-outline"; }
    }
  },

  async copySyncCode() {
    const exportTextarea = document.getElementById("deviceSyncExportCode");
    if (!exportTextarea || !exportTextarea.value) {
      if (window.app && app.store && app.store.data) {
        exportTextarea.value = JSON.stringify(app.store.data);
      }
    }
    const code = (exportTextarea && exportTextarea.value) || "";
    if (!code) {
      alert("Belum ada data untuk disalin.");
      return;
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        exportTextarea.select();
        document.execCommand('copy');
      }
      app.showToast("📋 Kode data berhasil disalin! Buka laptop dan tempel di tab 'Terima di Laptop'");
    } catch (e) {
      exportTextarea.select();
      document.execCommand('copy');
      app.showToast("📋 Kode data tersalin ke clipboard!");
    }
  },

  shareSyncWhatsApp() {
    this.copySyncCode();
    const text = `*SYNC DATA ACC FUTSAL 2026*\n\nData turnamen terbaru dari HP siap disinkronkan ke Laptop.\nBuka tautan website di Laptop:\nhttps://accfutsal2026.vercel.app\n\nKlik tombol 📲 Sinkron HP ↔ Laptop, lalu tempel kode data backup.`;
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
  },

  async pasteFromClipboardToInput() {
    const input = document.getElementById("deviceSyncInputCode");
    if (!input) return;
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        const text = await navigator.clipboard.readText();
        if (text) {
          input.value = text;
          app.showToast("Kode berhasil ditempel dari clipboard!");
          return;
        }
      }
    } catch (err) { }
    input.focus();
    app.showToast("Silakan klik kanan / tahan di kotak lalu pilih Tempel (Paste).");
  },

  applySyncCode() {
    if (!this.isAuthenticated) {
      app.showToast("🔒 Silakan login akun panitia terlebih dahulu!");
      return;
    }
    const input = document.getElementById("deviceSyncInputCode");
    if (!input || !input.value.trim()) {
      alert("Harap masukkan atau tempel kode data sinkronisasi terlebih dahulu!");
      return;
    }
    const raw = input.value.trim();
    let parsed = null;

    try {
      parsed = this._safeParseUntrustedJson(raw);
    } catch (e1) {
      if (e1 && /berbahaya|batas/i.test(e1.message || "")) {
        alert("Kode sinkronisasi ditolak: " + e1.message);
        return;
      }
      try {
        let decoded = "";
        try {
          decoded = new TextDecoder().decode(Uint8Array.from(atob(raw), c => c.charCodeAt(0)));
        } catch (_) {
          decoded = decodeURIComponent(encodeURIComponent(atob(raw)));
        }
        parsed = this._safeParseUntrustedJson(decoded);
      } catch (e2) {
        alert("Format kode tidak valid atau ditolak: " + (e2 && e2.message ? e2.message : "Pastikan kode lengkap."));
        return;
      }
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      alert("Data tidak dapat dibaca.");
      return;
    }

    // Kasus 1: Full tournament data (teams, matches & config)
    if (Array.isArray(parsed.teams) && Array.isArray(parsed.matches)) {
      try {
        const candidate = { ...parsed, config: parsed.config || app.store.data.config || {} };
        app.store.data = this._validateAndNormalizeTournamentImport(candidate);
        app.store.saveData();
        app.store.syncKnockoutFromStandings();
        if (typeof app.renderHeader === 'function') app.renderHeader();
        if (typeof app.renderCurrentView === 'function') app.renderCurrentView();
        if (typeof app.renderTeams === 'function') app.renderTeams();
        if (typeof app.renderStandings === 'function') app.renderStandings();

        const modal = document.getElementById("deviceSyncModal");
        if (modal) modal.classList.remove("active");
        app.showToast("🎉 Sinkronisasi Berhasil! Seluruh data tervalidasi.");
      } catch (err) {
        alert("Data sinkronisasi tidak valid: " + (err && err.message ? err.message : "Struktur ditolak."));
      }
      return;
    }

    // Kasus 2: Single Team object
    if (typeof parsed.id === "string" && typeof parsed.name === "string" && app.store && app.store.data && Array.isArray(app.store.data.teams)) {
      const idx = app.store.data.teams.findIndex(t => t.id === parsed.id || (t.name && t.name.toLowerCase() === parsed.name.toLowerCase()));
      const mergedRaw = idx !== -1 ? { ...app.store.data.teams[idx], ...parsed } : parsed;
      const safeTeam = (app.store && typeof app.store.normalizeTeam === "function")
        ? app.store.normalizeTeam(mergedRaw, idx !== -1 ? idx : app.store.data.teams.length)
        : mergedRaw;
      if (idx !== -1) {
        app.store.data.teams[idx] = safeTeam;
      } else {
        app.store.data.teams.push(safeTeam);
      }
      app.store.saveData();
      if (typeof app.renderTeams === 'function') app.renderTeams();
      if (typeof app.renderCurrentView === 'function') app.renderCurrentView();

      const modal = document.getElementById("deviceSyncModal");
      if (modal) modal.classList.remove("active");
      app.showToast(`🎉 Berhasil sinkronisasi Tim ${safeTeam.name}!`);
      return;
    }

    alert("Struktur data tidak dikenali. Harap gunakan kode backup resmi.");
  },

  async pushAllToSupabase() {
    if (!window.SupabaseService) {
      alert("Supabase client belum tersedia.");
      return;
    }
    app.showToast("☁️ Sedang mengunggah data ke Supabase Cloud...");
    const res = await window.SupabaseService.syncAllData(app.store.data);
    if (res.ok) {
      app.showToast("✅ Berhasil! Semua data turnamen tersimpan di Supabase Cloud!");
    } else {
      if (res.isRls) {
        alert("Pemberitahuan Supabase RLS (401/403):\nPastikan Anda sudah login dengan akun panitia resmi di Supabase Auth dan email Anda terdaftar di tabel public.admin_users.");
      } else {
        alert("Gagal unggah ke Supabase: " + (res.message || "Periksa koneksi"));
      }
    }
  },

  async pullAllFromSupabase() {
    if (!window.SupabaseService) {
      alert("Supabase client belum tersedia.");
      return;
    }
    app.showToast("☁️ Mengunduh data terbaru dari Supabase...");
    const data = await window.SupabaseService.fetchAllData();
    if (data && (data.matches || data.teams)) {
      if (typeof app.applyRemoteData === 'function') {
        app.applyRemoteData(data);
      } else {
        if (data.matches && data.matches.length > 0) app.store.data.matches = data.matches;
        if (data.teams && data.teams.length > 0) app.store.data.teams = data.teams;
        if (data.config) Object.assign(app.store.data.config, data.config);
        app.store.saveData();
      }
      app.store.syncKnockoutFromStandings();
      if (typeof app.renderHeader === 'function') app.renderHeader();
      if (typeof app.renderCurrentView === 'function') app.renderCurrentView();
      app.showToast("🎉 Data terbaru dari Cloud Supabase berhasil diterapkan dengan aman!");
      const modal = document.getElementById("deviceSyncModal");
      if (modal) modal.classList.remove("active");
    } else {
      alert("Belum ada data turnamen yang tersimpan di database Supabase Cloud.");
    }
  },

  // ==========================================
  openHeroBannerModal() {
    if (!this.isAuthenticated) {
      this.openLoginModal();
      return;
    }
    const currentBanner = _adminSafeImg(app.store.data.config && app.store.data.config.heroBannerImage, "assets/hero_banner.jpg");
    const urlInput = document.getElementById("heroBannerUrlInput");
    if (urlInput) urlInput.value = currentBanner;

    const preview = document.getElementById("bannerPreviewBox");
    if (preview) preview.style.backgroundImage = `url('${currentBanner.replace(/'/g, "\\'")}')`;

    const fileInput = document.getElementById("heroBannerFileInput");
    if (fileInput) fileInput.value = "";

    document.getElementById("heroBannerModal").classList.add("active");
  },

  async handleBannerFileUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      alert("Harap pilih file gambar (JPG, PNG, atau WebP)!");
      return;
    }

    try {
      const compressedDataUrl = await this.compressImageToDataUrl(file, 1280, 0.82);
      const urlInput = document.getElementById("heroBannerUrlInput");
      const preview = document.getElementById("bannerPreviewBox");
      if (urlInput) urlInput.value = compressedDataUrl;
      if (preview) preview.style.backgroundImage = `url('${compressedDataUrl}')`;

      const cloudUrl = await this._uploadImageToStorage(file, "hero_banner", 1280, 0.82);
      if (cloudUrl) {
        if (urlInput) urlInput.value = cloudUrl;
        if (preview) preview.style.backgroundImage = `url('${cloudUrl.replace(/'/g, "\\'")}')`;
        app.showToast("☁️ Gambar banner terupload ke Storage! Klik Terapkan Banner untuk menyimpan.");
      }
    } catch (err) {
      console.warn("Banner upload error:", err);
    }
  },

  handleBannerUrlInput(val) {
    const preview = document.getElementById("bannerPreviewBox");
    if (preview && val) {
      const safeVal = _adminSafeImg(val, "assets/hero_banner.jpg");
      preview.style.backgroundImage = `url('${safeVal.replace(/'/g, "\\'")}')`;
    }
  },

  setPresetBanner(path) {
    const safePath = _adminSafeImg(path, "assets/hero_banner.jpg");
    const urlInput = document.getElementById("heroBannerUrlInput");
    if (urlInput) urlInput.value = safePath;

    const preview = document.getElementById("bannerPreviewBox");
    if (preview) preview.style.backgroundImage = `url('${safePath.replace(/'/g, "\\'")}')`;
  },

  async saveHeroBanner() {
    if (!this.isAuthenticated) {
      app.showToast("🔒 Akses ditolak. Anda belum login sebagai panitia!");
      return;
    }
    const urlInput = document.getElementById("heroBannerUrlInput");
    const bannerVal = (urlInput && urlInput.value.trim()) || "assets/hero_banner.jpg";

    if (!app.store.data.config) app.store.data.config = {};
    app.store.data.config.heroBannerImage = bannerVal;
    app.store.saveData();

    let cloudSynced = false;
    if (window.SupabaseService && typeof window.SupabaseService.syncConfig === "function") {
      cloudSynced = await window.SupabaseService.syncConfig(app.store.data.config);
    }

    app.renderHeroBanner();
    document.getElementById("heroBannerModal").classList.remove("active");
    this._reportCloudSyncToast(
      cloudSynced,
      "🎉 Gambar banner berhasil disimpan & disinkronkan ke seluruh HP peserta!",
      "Gambar banner"
    );
  },

  async resetHeroBanner() {
    if (confirm("Reset gambar banner ke default GOR Futsal?")) {
      if (!app.store.data.config) app.store.data.config = {};
      app.store.data.config.heroBannerImage = "assets/hero_banner.jpg";
      app.store.saveData();

      let cloudSynced = false;
      if (window.SupabaseService && typeof window.SupabaseService.syncConfig === "function") {
        cloudSynced = await window.SupabaseService.syncConfig(app.store.data.config);
      }

      const urlInput = document.getElementById("heroBannerUrlInput");
      if (urlInput) urlInput.value = "assets/hero_banner.jpg";

      const preview = document.getElementById("bannerPreviewBox");
      if (preview) preview.style.backgroundImage = "url('assets/hero_banner.jpg')";

      app.renderHeroBanner();
      document.getElementById("heroBannerModal").classList.remove("active");
      this._reportCloudSyncToast(
        cloudSynced,
        "Banner beranda dikembalikan ke default dan disinkronkan!",
        "Reset banner"
      );
    }
  },

  // ==========================================
  // TIM & SKUAD PEMAIN MANAGEMENT
  // ==========================================
  renderTeamEditor(teamId) {
    return this.openTeamEditorModal(teamId);
  },

  onSelectTeamToEdit(selectedId) {
    this.openTeamEditorModal(selectedId || null);
  },

  populateTeamEditorSelect(selectedTeamId = "") {
    const sel = document.getElementById("teamEditorSelectTarget");
    if (!sel) return;
    const teams = (app.store && app.store.data && app.store.data.teams) ? app.store.data.teams : [];
    const smpTeams = teams.filter(t => (t.category || "SMP") === "SMP");
    const sdTeams = teams.filter(t => (t.category || "SMP") === "SD");

    let html = `<option value="">➕ [ BUAT / TAMBAH TIM BARU ]</option>`;
    if (smpTeams.length > 0) {
      html += `<optgroup label="🏆 KATEGORI SMP">`;
      smpTeams.forEach(t => {
        const grp = t.group && t.group !== '-' ? ` • Grup ${_adminEsc(t.group)}` : ' • Belum Diundi';
        html += `<option value="${_adminEsc(t.id)}">${_adminEsc(t.id)} - ${_adminEsc(t.name)}${grp}</option>`;
      });
      html += `</optgroup>`;
    }
    if (sdTeams.length > 0) {
      html += `<optgroup label="⚽ KATEGORI SD">`;
      sdTeams.forEach(t => {
        const grp = t.group && t.group !== '-' ? ` • Grup ${_adminEsc(t.group)}` : ' • Belum Diundi';
        html += `<option value="${_adminEsc(t.id)}">${_adminEsc(t.id)} - ${_adminEsc(t.name)}${grp}</option>`;
      });
      html += `</optgroup>`;
    }
    sel.innerHTML = html;
    sel.value = selectedTeamId || "";
  },

  openTeamEditorModal(teamId = null) {
    if (!this.isAuthenticated) {
      this.pendingTeamEditorId = teamId || "";
      this.openLoginModal();
      if (window.app && typeof app.showToast === 'function') {
        app.showToast("🔒 Silakan masukkan PIN Panitia untuk mengedit tim!");
      }
      return;
    }

    const titleEl = document.getElementById("teamEditorModalTitle");
    const idInput = document.getElementById("editTeamId");
    const nameInput = document.getElementById("editTeamName");
    const shortInput = document.getElementById("editTeamShortName");
    const groupSelect = document.getElementById("editTeamGroup");
    const cityInput = document.getElementById("editTeamCity");
    const instansiInput = document.getElementById("editTeamInstansi");
    const colorInput = document.getElementById("editTeamColor");
    const pickerInput = document.getElementById("editTeamColorPicker");
    const coachInput = document.getElementById("editTeamCoach");
    const managerInput = document.getElementById("editTeamManager");
    const medicInput = document.getElementById("editTeamMedic");
    const phoneInput = document.getElementById("editTeamPhone");
    const jHomeInput = document.getElementById("editTeamJerseyHome");
    const jAwayInput = document.getElementById("editTeamJerseyAway");
    const btnDelete = document.getElementById("btnDeleteTeam");

    if (teamId) {
      let team = (app.store && typeof app.store.getTeam === 'function') ? app.store.getTeam(teamId) : null;
      if (!team && app.store && app.store.data && app.store.data.teams) {
        const query = String(teamId).trim().toLowerCase();
        team = app.store.data.teams.find(t =>
          String(t.id).trim().toLowerCase() === query ||
          (t.name && t.name.trim().toLowerCase() === query) ||
          (t.shortName && t.shortName.trim().toLowerCase() === query)
        );
      }

      if (!team) {
        console.warn("Tim tidak ditemukan untuk ID:", teamId);
        app.showToast("⚠️ Data tim tidak ditemukan!");
        return;
      }

      this.populateTeamEditorSelect(team.id);

      if (titleEl) titleEl.textContent = `✏️ Edit Tim: ${team.name}`;
      if (idInput) idInput.value = team.id || "";
      if (nameInput) nameInput.value = team.name || "";
      if (shortInput) shortInput.value = team.shortName || "";
      if (groupSelect) groupSelect.value = team.group || "A";
      if (cityInput) cityInput.value = team.city || "";
      if (instansiInput) instansiInput.value = team.instansi || "";
      if (colorInput) colorInput.value = team.badgeColor || "#10b981";
      if (pickerInput) pickerInput.value = team.badgeColor || "#10b981";

      const off = team.official || {};
      if (coachInput) coachInput.value = off.coach || team.official_coach || team.coach || "";
      if (managerInput) managerInput.value = off.manager || team.official_manager || team.manager || "";
      if (medicInput) medicInput.value = off.medic || team.official_medic || team.medic || "";
      if (phoneInput) phoneInput.value = "";
      if (jHomeInput) jHomeInput.value = off.jerseyHome || team.official_jersey_home || team.jerseyHome || "";
      if (jAwayInput) jAwayInput.value = off.jerseyAway || team.official_jersey_away || team.jerseyAway || "";

      // Official Photos
      const coachPhoto = off.coachPhoto || team.coach_photo || team.coachPhoto || "";
      const managerPhoto = off.managerPhoto || team.manager_photo || team.managerPhoto || "";
      const coachPhotoInput = document.getElementById("editTeamCoachPhoto");
      const managerPhotoInput = document.getElementById("editTeamManagerPhoto");
      const coachThumb = document.getElementById("coachPhotoThumb");
      const managerThumb = document.getElementById("managerPhotoThumb");

      if (coachPhotoInput) coachPhotoInput.value = coachPhoto;
      if (managerPhotoInput) managerPhotoInput.value = managerPhoto;
      if (coachThumb) {
        if (coachPhoto) {
          coachThumb.src = coachPhoto;
          coachThumb.style.display = "block";
        } else {
          coachThumb.src = "";
          coachThumb.style.display = "none";
        }
      }
      if (managerThumb) {
        if (managerPhoto) {
          managerThumb.src = managerPhoto;
          managerThumb.style.display = "block";
        } else {
          managerThumb.src = "";
          managerThumb.style.display = "none";
        }
      }

      const catSelect = document.getElementById("editTeamCategory");
      if (catSelect) catSelect.value = team.category || "SMP";

      const logoInput = document.getElementById("editTeamLogo");
      const logoThumb = document.getElementById("teamLogoThumb");
      if (logoInput) logoInput.value = team.logo || "";
      if (logoThumb) logoThumb.src = team.logo || "assets/acc_logo.png";

      if (btnDelete) btnDelete.style.display = "inline-flex";

      const teamPlayers = Array.isArray(team.players) ? team.players : [];
      this.renderPlayerRows(teamPlayers);
    } else {
      this.populateTeamEditorSelect("");

      if (titleEl) titleEl.textContent = "➕ Input Tim Baru";
      if (idInput) idInput.value = "";
      if (nameInput) nameInput.value = "";
      if (shortInput) shortInput.value = "";
      if (groupSelect) groupSelect.value = "A";
      if (cityInput) cityInput.value = "";
      if (instansiInput) instansiInput.value = "";
      if (colorInput) colorInput.value = "#10b981";
      if (pickerInput) pickerInput.value = "#10b981";

      const catSelect = document.getElementById("editTeamCategory");
      if (catSelect) catSelect.value = app.currentCategory === "SD" ? "SD" : "SMP";

      const logoInput = document.getElementById("editTeamLogo");
      const logoThumb = document.getElementById("teamLogoThumb");
      if (logoInput) logoInput.value = "";
      if (logoThumb) logoThumb.src = "assets/acc_logo.png";

      if (coachInput) coachInput.value = "";
      if (managerInput) managerInput.value = "";
      if (medicInput) medicInput.value = "";
      if (phoneInput) phoneInput.value = "";
      if (jHomeInput) jHomeInput.value = "Hijau - Putih";
      if (jAwayInput) jAwayInput.value = "Hitam - Emas";

      const coachPhotoInput = document.getElementById("editTeamCoachPhoto");
      const managerPhotoInput = document.getElementById("editTeamManagerPhoto");
      const coachThumb = document.getElementById("coachPhotoThumb");
      const managerThumb = document.getElementById("managerPhotoThumb");
      if (coachPhotoInput) coachPhotoInput.value = "";
      if (managerPhotoInput) managerPhotoInput.value = "";
      if (coachThumb) { coachThumb.src = ""; coachThumb.style.display = "none"; }
      if (managerThumb) { managerThumb.src = ""; managerThumb.style.display = "none"; }

      if (btnDelete) btnDelete.style.display = "none";

      this.renderPlayerRows([]);
    }

    this.teamEditorDirty = false;
    document.getElementById("teamEditorModal").classList.add("active");
    try { history.pushState({ tab: app.currentTab, editing: true }, ""); } catch (_) { }

    const teamForm = document.getElementById("teamEditorForm");
    if (teamForm && !teamForm._enterKeyGuarded) {
      teamForm._enterKeyGuarded = true;
      teamForm.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && e.target.tagName === "INPUT" && e.target.type !== "submit") {
          e.preventDefault();
          e.stopPropagation();
          return false;
        }
      });
    }
  },

  async handleTeamLogoUpload(event) {
    const file = event.target ? (event.target.files && event.target.files[0]) : (event.files && event.files[0]);
    if (!file) return;
    try {
      const dataUrl = await this.compressImageToDataUrl(file);
      const hiddenInput = document.getElementById("editTeamLogo");
      const thumb = document.getElementById("teamLogoThumb");
      if (hiddenInput) hiddenInput.value = dataUrl;
      if (thumb) thumb.src = dataUrl;
      this.teamEditorDirty = true;
      this.scheduleTeamEditorDraftSave();

      // Try uploading to Supabase Storage in background
      if (window.SupabaseService && window.SupabaseService.isConfigured && window.SupabaseService.uploadImage) {
        window.SupabaseService.uploadImage(file, "team_logo").then(cloudUrl => {
          if (cloudUrl && hiddenInput) {
            hiddenInput.value = cloudUrl;
            if (thumb) thumb.src = cloudUrl;
            this.scheduleTeamEditorDraftSave();
          }
        }).catch(() => { });
      }
      app.showToast("✅ Logo tim siap disimpan!");
    } catch (err) {
      console.error("Team logo upload error:", err);
    }
  },

  async handleCoachPhotoUpload(event) {
    const file = event.target ? (event.target.files && event.target.files[0]) : (event.files && event.files[0]);
    if (!file) return;
    try {
      const dataUrl = await this.compressImageToDataUrl(file);
      const hiddenInput = document.getElementById("editTeamCoachPhoto");
      const thumb = document.getElementById("coachPhotoThumb");
      if (hiddenInput) hiddenInput.value = dataUrl;
      if (thumb) {
        thumb.src = dataUrl;
        thumb.style.display = "block";
      }
      this.teamEditorDirty = true;
      this.scheduleTeamEditorDraftSave();

      // Try uploading to Supabase Storage in background
      if (window.SupabaseService && window.SupabaseService.isConfigured && window.SupabaseService.uploadImage) {
        window.SupabaseService.uploadImage(file, "coach_photo").then(cloudUrl => {
          if (cloudUrl && hiddenInput) {
            hiddenInput.value = cloudUrl;
            if (thumb) thumb.src = cloudUrl;
            this.scheduleTeamEditorDraftSave();
          }
        }).catch(() => { });
      }
      app.showToast("✅ Foto pelatih siap disimpan!");
    } catch (err) {
      console.error("Coach photo upload error:", err);
    }
    if (event.target) event.target.value = "";
  },

  async handleManagerPhotoUpload(event) {
    const file = event.target ? (event.target.files && event.target.files[0]) : (event.files && event.files[0]);
    if (!file) return;
    try {
      const dataUrl = await this.compressImageToDataUrl(file);
      const hiddenInput = document.getElementById("editTeamManagerPhoto");
      const thumb = document.getElementById("managerPhotoThumb");
      if (hiddenInput) hiddenInput.value = dataUrl;
      if (thumb) {
        thumb.src = dataUrl;
        thumb.style.display = "block";
      }
      this.teamEditorDirty = true;
      this.scheduleTeamEditorDraftSave();

      // Try uploading to Supabase Storage in background
      if (window.SupabaseService && window.SupabaseService.isConfigured && window.SupabaseService.uploadImage) {
        window.SupabaseService.uploadImage(file, "manager_photo").then(cloudUrl => {
          if (cloudUrl && hiddenInput) {
            hiddenInput.value = cloudUrl;
            if (thumb) thumb.src = cloudUrl;
            this.scheduleTeamEditorDraftSave();
          }
        }).catch(() => { });
      }
      app.showToast("✅ Foto asisten pelatih siap disimpan!");
    } catch (err) {
      console.error("Manager photo upload error:", err);
    }
    if (event.target) event.target.value = "";
  },

  async handlePlayerPhotoUpload(event, inputEl) {
    const file = event.target ? (event.target.files && event.target.files[0]) : (inputEl && inputEl.files && inputEl.files[0]);
    if (!file) return;
    try {
      const dataUrl = await this.compressImageToDataUrl(file, 200, 0.65);
      const targetLabel = inputEl ? inputEl.closest("label") : (event.target ? event.target.closest("label") : null);
      let hidden = null;
      let preview = null;
      if (targetLabel) {
        preview = targetLabel.querySelector(".player-row-photo-preview");
        hidden = targetLabel.querySelector(".player-photo-input");
        if (preview) {
          preview.src = dataUrl;
          preview.style.display = "block";
        }
        if (hidden) hidden.value = dataUrl;
      }
      this.teamEditorDirty = true;
      this.scheduleTeamEditorDraftSave();

      this._uploadImageToStorage(file, "player_photo", 220, 0.72).then(cloudUrl => {
        if (cloudUrl && hidden) {
          hidden.value = cloudUrl;
          if (preview) preview.src = cloudUrl;
          this.scheduleTeamEditorDraftSave();
        }
      }).catch(() => { });

      if (window.app && typeof app.showToast === 'function') {
        app.showToast("✅ Foto pemain siap disimpan!");
      }
    } catch (err) {
      console.error("Player photo compression error:", err);
    }
    if (event.target) event.target.value = "";
  },

  renderPlayerRows(players = []) {
    const tbody = document.getElementById("teamEditorPlayersTbody");
    if (!tbody) return;

    if (!players || players.length === 0) {
      players = [
        { no: 1, name: "", pos: "Kiper", goals: 0, yc: 0, rc: 0 },
        { no: 4, name: "", pos: "Anchor", goals: 0, yc: 0, rc: 0 },
        { no: 7, name: "", pos: "Flank", goals: 0, yc: 0, rc: 0 },
        { no: 9, name: "", pos: "Pivot", goals: 0, yc: 0, rc: 0 },
        { no: 10, name: "", pos: "Flank", goals: 0, yc: 0, rc: 0 }
      ];
    }

    tbody.innerHTML = players.map(p => this.createPlayerRowHtml(p)).join("");
  },

  createPlayerRowHtml(p = {}) {
    const pos = p.pos || "Flank";
    const rawPhoto = p.photo || "";
    const previewPhoto = _adminSafeImg(rawPhoto, "assets/mvp_player.jpg");
    const safeStoredPhoto = rawPhoto ? _adminSafeImg(rawPhoto, "") : "";
    const pNo = (p.no !== undefined && p.no !== null) ? p.no : "";
    const pName = _adminEsc(p.name || "");
    const pGoals = parseInt(p.goals, 10) || 0;
    const pYc = parseInt(p.yc, 10) || 0;
    const pRc = parseInt(p.rc, 10) || 0;
    return `
      <tr class="player-input-row">
        <td>
          <input type="number" class="form-input player-no-input" value="${_adminEsc(pNo)}" placeholder="No" style="padding: 4px; font-weight:700; width: 45px;">
        </td>
        <td style="text-align: center;">
          <label class="player-photo-label-btn" title="Klik untuk upload foto pemain" style="cursor: pointer; display: inline-block; position: relative;">
            <img src="${_adminEsc(previewPhoto)}" class="player-row-photo-preview" style="width: 30px; height: 30px; border-radius: 50%; object-fit: cover; border: 1.5px solid var(--border-color); display: block;" onerror="this.onerror=null; this.src='assets/mvp_player.jpg'">
            <input type="file" accept="image/*" style="position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none;" onchange="admin.handlePlayerPhotoUpload(event, this)">
            <input type="hidden" class="player-photo-input" value="${_adminEsc(safeStoredPhoto)}">
          </label>
        </td>
        <td>
          <input type="text" class="form-input player-name-input" value="${pName}" placeholder="Nama Pemain" style="padding: 4px;">
        </td>
        <td>
          <select class="form-select player-pos-select" style="padding: 4px; font-size: 0.75rem;">
            <option value="Kiper" ${pos === 'Kiper' ? 'selected' : ''}>Kiper</option>
            <option value="Anchor" ${pos === 'Anchor' ? 'selected' : ''}>Anchor</option>
            <option value="Flank" ${pos === 'Flank' ? 'selected' : ''}>Flank</option>
            <option value="Pivot" ${pos === 'Pivot' ? 'selected' : ''}>Pivot</option>
          </select>
        </td>
        <td>
          <input type="number" class="form-input player-goals-input" value="${pGoals}" min="0" style="padding: 4px; width: 45px;">
        </td>
        <td>
          <input type="number" class="form-input player-yc-input" value="${pYc}" min="0" style="padding: 4px; width: 45px;">
        </td>
        <td>
          <input type="number" class="form-input player-rc-input" value="${pRc}" min="0" style="padding: 4px; width: 45px;">
        </td>
        <td style="text-align: center;">
          <button type="button" class="btn btn-outline btn-sm" onclick="admin.removePlayerRow(this)" style="color: #ef4444; padding: 2px 6px; font-size: 0.72rem;" title="Hapus Pemain">🗑️</button>
        </td>
      </tr>
    `;
  },

  addPlayerRow() {
    const tbody = document.getElementById("teamEditorPlayersTbody");
    if (!tbody) return;
    const currentRows = tbody.querySelectorAll(".player-input-row").length;
    const tr = document.createElement("tr");
    tr.className = "player-input-row";
    tr.innerHTML = `
      <td>
        <input type="number" class="form-input player-no-input" value="${currentRows + 1}" placeholder="No" style="padding: 4px; font-weight:700; width: 45px;">
      </td>
      <td style="text-align: center;">
        <label class="player-photo-label-btn" title="Klik untuk upload foto pemain" style="cursor: pointer; display: inline-block; position: relative;">
          <img src="assets/mvp_player.jpg" class="player-row-photo-preview" style="width: 30px; height: 30px; border-radius: 50%; object-fit: cover; border: 1.5px solid var(--border-color); display: block;">
          <input type="file" accept="image/*" style="position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none;" onchange="admin.handlePlayerPhotoUpload(event, this)">
          <input type="hidden" class="player-photo-input" value="">
        </label>
      </td>
      <td>
        <input type="text" class="form-input player-name-input" value="" placeholder="Nama Pemain" style="padding: 4px;">
      </td>
      <td>
        <select class="form-select player-pos-select" style="padding: 4px; font-size: 0.75rem;">
          <option value="Kiper">Kiper</option>
          <option value="Anchor">Anchor</option>
          <option value="Flank" selected>Flank</option>
          <option value="Pivot">Pivot</option>
        </select>
      </td>
      <td>
        <input type="number" class="form-input player-goals-input" value="0" min="0" style="padding: 4px; width: 45px;">
      </td>
      <td>
        <input type="number" class="form-input player-yc-input" value="0" min="0" style="padding: 4px; width: 45px;">
      </td>
      <td>
        <input type="number" class="form-input player-rc-input" value="0" min="0" style="padding: 4px; width: 45px;">
      </td>
      <td style="text-align: center;">
        <button type="button" class="btn btn-outline btn-sm" onclick="admin.removePlayerRow(this)" style="color: #ef4444; padding: 2px 6px; font-size: 0.72rem;" title="Hapus Pemain">🗑️</button>
      </td>
    `;
    tbody.appendChild(tr);
    this.teamEditorDirty = true;
    this.scheduleTeamEditorDraftSave();
  },

  removePlayerRow(btn) {
    const row = btn.closest(".player-input-row");
    if (row) {
      row.remove();
      this.teamEditorDirty = true;
      this.scheduleTeamEditorDraftSave();
    }
  },

  async saveTeamData() {
    const id = (document.getElementById("editTeamId")?.value || "").trim();
    if (!this.isAuthenticated) {
      this.pendingTeamEditorId = id || "";
      this.openLoginModal();
      if (window.app && typeof app.showToast === 'function') {
        app.showToast("🔒 Silakan login akun Panitia terlebih dahulu untuk menyimpan data tim!");
      }
      return;
    }

    const name = (document.getElementById("editTeamName")?.value || "").trim();
    const shortName = (document.getElementById("editTeamShortName")?.value || "").trim();
    const group = document.getElementById("editTeamGroup")?.value || "A";
    const city = (document.getElementById("editTeamCity")?.value || "").trim();
    const instansi = (document.getElementById("editTeamInstansi")?.value || "").trim();
    const badgeColor = (document.getElementById("editTeamColor")?.value || "").trim() || "#10b981";

    const fmtName = (v) => (typeof window.formatPersonName === "function" ? window.formatPersonName(v) : (v || "").trim());
    const coach = fmtName(document.getElementById("editTeamCoach")?.value || "");
    const manager = fmtName(document.getElementById("editTeamManager")?.value || "");
    const medic = fmtName(document.getElementById("editTeamMedic")?.value || "");
    const phone = "";
    const jerseyHome = (document.getElementById("editTeamJerseyHome")?.value || "").trim();
    const jerseyAway = (document.getElementById("editTeamJerseyAway")?.value || "").trim();

    if (!name) {
      alert("⚠️ Nama Lengkap Tim / Sekolah wajib diisi!");
      const nEl = document.getElementById("editTeamName");
      if (nEl) nEl.focus();
      return;
    }

    const btnSubmit = document.getElementById("btnSaveTeamEditor") || document.querySelector("#teamEditorForm button[type='submit']");
    const origBtnText = btnSubmit ? btnSubmit.innerHTML : "";
    if (btnSubmit) {
      btnSubmit.disabled = true;
      btnSubmit.innerHTML = "<span>⏳</span> Menyimpan & Menyinkronkan...";
    }

    try {
      // Collect players
      const rows = document.querySelectorAll("#teamEditorPlayersTbody .player-input-row");
      const players = [];
      for (const r of rows) {
        const pNameInput = r.querySelector(".player-name-input");
        const pName = pNameInput ? fmtName(pNameInput.value) : "";
        const pNoInput = r.querySelector(".player-no-input");
        const pNo = pNoInput ? parseInt(pNoInput.value, 10) : NaN;
        const pPosSelect = r.querySelector(".player-pos-select");
        const pPos = pPosSelect ? pPosSelect.value : "Flank";
        const pGoalsInput = r.querySelector(".player-goals-input");
        const pGoals = pGoalsInput ? (parseInt(pGoalsInput.value, 10) || 0) : 0;
        const pYcInput = r.querySelector(".player-yc-input");
        const pYc = pYcInput ? (parseInt(pYcInput.value, 10) || 0) : 0;
        const pRcInput = r.querySelector(".player-rc-input");
        const pRc = pRcInput ? (parseInt(pRcInput.value, 10) || 0) : 0;
        const pPhotoInput = r.querySelector(".player-photo-input");
        let pPhoto = pPhotoInput ? pPhotoInput.value : "";

        // Auto-compress large base64 photos if somehow uncompressed
        if (pPhoto && pPhoto.startsWith("data:image") && pPhoto.length > 150000) {
          try {
            pPhoto = await this.compressImageToDataUrl(pPhoto, 200, 0.65);
          } catch (_) { }
        }

        if (pName) {
          players.push({
            no: isNaN(pNo) ? (players.length + 1) : pNo,
            name: pName,
            pos: pPos,
            goals: pGoals,
            yc: pYc,
            rc: pRc,
            photo: pPhoto
          });
        }
      }

      let coachPhoto = document.getElementById("editTeamCoachPhoto")?.value || "";
      let managerPhoto = document.getElementById("editTeamManagerPhoto")?.value || "";
      const category = document.getElementById("editTeamCategory")?.value || "SMP";
      let logo = document.getElementById("editTeamLogo")?.value || "";

      // Compress official photos & logo if large
      if (coachPhoto && coachPhoto.startsWith("data:image") && coachPhoto.length > 200000) {
        try { coachPhoto = await this.compressImageToDataUrl(coachPhoto, 280, 0.7); } catch (_) { }
      }
      if (managerPhoto && managerPhoto.startsWith("data:image") && managerPhoto.length > 200000) {
        try { managerPhoto = await this.compressImageToDataUrl(managerPhoto, 280, 0.7); } catch (_) { }
      }
      if (logo && logo.startsWith("data:image") && logo.length > 250000) {
        try { logo = await this.compressImageToDataUrl(logo, 300, 0.75); } catch (_) { }
      }

      const teamPayload = {
        name,
        shortName: shortName || name.substring(0, 10).toUpperCase(),
        category,
        instansi,
        logo,
        group,
        badgeColor,
        city,
        official: {
          coach,
          coachPhoto,
          manager,
          managerPhoto,
          medic,
          phone,
          jerseyHome,
          jerseyAway
        },
        players
      };

      let targetTeamId = id;
      if (id) {
        // Robust lookup existing team
        let existing = (app.store && typeof app.store.getTeam === 'function') ? app.store.getTeam(id) : null;
        if (!existing && app.store && app.store.data && app.store.data.teams) {
          const query = String(id).trim().toLowerCase();
          existing = app.store.data.teams.find(t =>
            String(t.id).trim().toLowerCase() === query ||
            (t.name && t.name.trim().toLowerCase() === query) ||
            (t.shortName && t.shortName.trim().toLowerCase() === query)
          );
        }
        if (existing) {
          Object.assign(existing, teamPayload);
        } else {
          teamPayload.id = id;
          if (app.store && app.store.data && app.store.data.teams) {
            app.store.data.teams.push(teamPayload);
          }
        }
      } else {
        // Add new with collision-free ID (max numeric T-id + 1)
        const currentTeams = (app.store && app.store.data && app.store.data.teams) ? app.store.data.teams : [];
        let maxNum = currentTeams.length;
        currentTeams.forEach(t => {
          const n = parseInt(String(t.id || '').replace(/\D/g, ''), 10);
          if (!isNaN(n) && n > maxNum) maxNum = n;
        });
        const newId = "T" + String(maxNum + 1).padStart(2, "0");
        teamPayload.id = newId;
        targetTeamId = newId;
        if (app.store && app.store.data && app.store.data.teams) {
          app.store.data.teams.push(teamPayload);
        }
      }

      if (app.store && typeof app.store.syncPlayerStatsFromMatches === 'function') {
        app.store.syncPlayerStatsFromMatches();
      }
      if (app.store && typeof app.store.saveData === 'function') {
        app.store.saveData();
      }
      if (app.store && typeof app.store.syncKnockoutFromStandings === 'function') {
        app.store.syncKnockoutFromStandings();
      }

      // WAJIB: Simpan & tunggu konfirmasi langsung dari Database Online Supabase!
      let cloudSynced = false;
      let cloudErrMsg = "";
      if (window.SupabaseService && typeof window.SupabaseService.syncTeam === "function") {
        if (btnSubmit) btnSubmit.innerHTML = "<span>☁️</span> Mengunggah foto &amp; menyimpan ke Database...";
        const savedTeam = (app.store && typeof app.store.getTeam === 'function') ? app.store.getTeam(targetTeamId) : teamPayload;
        try {
          if (!window.SupabaseService.isConfigured && window.supabase && typeof window.SupabaseService.init === "function") {
            window.SupabaseService.init();
          }
          await this._migrateTeamBase64Assets(savedTeam);
          if (typeof app.store.saveData === "function") app.store.saveData();
          cloudSynced = await window.SupabaseService.syncTeam(savedTeam);
          if (!cloudSynced) {
            // Retry 1x jika koneksi sempat lambat
            await new Promise(r => setTimeout(r, 600));
            cloudSynced = await window.SupabaseService.syncTeam(savedTeam);
          }
          if (!cloudSynced) {
            cloudErrMsg = window.SupabaseService.lastError || "Periksa koneksi internet";
          }
        } catch (err) {
          cloudErrMsg = err && err.message ? err.message : "Koneksi terputus";
        }
      }

      // Bersihkan draft karena data sudah tersimpan permanen, lalu tutup modal
      this.clearTeamEditorDraft();
      const editorModal = document.getElementById("teamEditorModal");
      if (editorModal) editorModal.classList.remove("active");

      // Jika modal detail tim sedang aktif di belakangnya, segarkan tampilannya
      const teamModal = document.getElementById("teamModal");
      if (teamModal && teamModal.classList.contains("active")) {
        try { app.openTeamModal(targetTeamId); } catch (_) { }
      }

      // Refresh seluruh tampilan UI tanpa berpindah tab
      try {
        if (typeof app.renderTeams === 'function') app.renderTeams();
        if (typeof app.renderStandings === 'function') app.renderStandings();
        if (typeof app.renderStats === 'function') app.renderStats();
        if (app.currentTab === "draw" && typeof app.renderDrawView === 'function') app.renderDrawView();
      } catch (renderErr) {
        console.error("Render error after team save:", renderErr);
      }

      if (cloudSynced) {
        app.showToast(`☁️✅ Tim "${name}" berhasil disimpan permanen ke Database Online!`);
      } else {
        app.showToast(`⚠️ Tim "${name}" tersimpan lokal (Database Online: ${cloudErrMsg || 'offline'}).`);
      }
    } catch (saveError) {
      console.error("Error saving team:", saveError);
      alert("Terjadi kesalahan saat menyimpan data tim: " + saveError.message);
    } finally {
      if (btnSubmit) {
        btnSubmit.disabled = false;
        btnSubmit.innerHTML = origBtnText || "💾 Simpan Data Tim & Skuad";
      }
    }
  },

  // ==========================================
  // FITUR PENYELAMAT: PULIHKAN DATA & FOTO DARI CACHE LAPTOP
  // ==========================================
  async recoverDataFromLocalCache(silent = false) {
    let restoredPhotosCount = 0;
    let restoredTeamsCount = 0;
    const storagePrefixes = [
      "acc_futsal_tournament_2026_clean_zero_v5",
      "acc_futsal_tournament_2026_clean_zero_v4",
      "acc_futsal_tournament_2026_clean_zero_v3",
      "acc_futsal_tournament_2026_clean_zero_v2",
      "acc_futsal_tournament_2026_clean_zero_v1",
      "acc_futsal_tournament_2026_clean_zero",
      "acc_futsal_tournament_2026_clean_v6",
      "acc_futsal_tournament_2026_clean_v5",
      "acc_futsal_tournament_2026_v1",
      "acc_tournament_data_v1"
    ];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && !storagePrefixes.includes(k) && (k.includes("acc_") || k.includes("futsal") || k.includes("tournament"))) {
        storagePrefixes.push(k);
      }
    }

    const currentTeams = (app.store && app.store.data && app.store.data.teams) ? app.store.data.teams : [];
    const recoveredTeams = [];

    storagePrefixes.forEach(oldKey => {
      try {
        const raw = localStorage.getItem(oldKey);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.teams)) {
          parsed.teams.forEach(oldTeam => {
            if (!oldTeam || !oldTeam.id) return;
            const curTeam = currentTeams.find(ct => ct.id === oldTeam.id);
            if (!curTeam) return;

            let teamModified = false;
            // Logo
            if (oldTeam.logo && oldTeam.logo.length > 20 && (!curTeam.logo || curTeam.logo.length < oldTeam.logo.length)) {
              curTeam.logo = oldTeam.logo;
              restoredPhotosCount++;
              teamModified = true;
            }
            // Officials
            if (oldTeam.official) {
              if (!curTeam.official) curTeam.official = {};
              const oldC = oldTeam.official.coachPhoto || oldTeam.coach_photo || oldTeam.coachPhoto || "";
              if (oldC && oldC.length > 30 && (!curTeam.official.coachPhoto || curTeam.official.coachPhoto.length < oldC.length)) {
                curTeam.official.coachPhoto = oldC;
                restoredPhotosCount++;
                teamModified = true;
              }
              const oldM = oldTeam.official.managerPhoto || oldTeam.manager_photo || oldTeam.managerPhoto || "";
              if (oldM && oldM.length > 30 && (!curTeam.official.managerPhoto || curTeam.official.managerPhoto.length < oldM.length)) {
                curTeam.official.managerPhoto = oldM;
                restoredPhotosCount++;
                teamModified = true;
              }
              if (oldTeam.official.coach && !curTeam.official.coach) {
                curTeam.official.coach = oldTeam.official.coach;
                teamModified = true;
              }
              if (oldTeam.official.manager) {
                curTeam.official.manager = oldTeam.official.manager;
                teamModified = true;
              }
              if (oldTeam.official.phone && !curTeam.official.phone) {
                curTeam.official.phone = oldTeam.official.phone;
                teamModified = true;
              }
              if (oldTeam.official.jerseyHome && !curTeam.official.jerseyHome) {
                curTeam.official.jerseyHome = oldTeam.official.jerseyHome;
                teamModified = true;
              }
            }
            // Players
            if (Array.isArray(oldTeam.players) && oldTeam.players.length > 0) {
              const oldHasPhotos = oldTeam.players.some(p => p.photo && p.photo.length > 40);
              const curHasPhotos = curTeam.players && curTeam.players.some(p => p.photo && p.photo.length > 40);

              if (oldHasPhotos && !curHasPhotos) {
                curTeam.players = JSON.parse(JSON.stringify(oldTeam.players));
                restoredPhotosCount += oldTeam.players.filter(p => p.photo && p.photo.length > 30).length;
                teamModified = true;
              } else if (curTeam.players) {
                curTeam.players.forEach((p, pIdx) => {
                  const m = oldTeam.players[pIdx] || oldTeam.players.find(x => x.no === p.no || (x.name && x.name === p.name));
                  if (m && m.photo && m.photo.length > 30 && (!p.photo || p.photo.length < m.photo.length)) {
                    p.photo = m.photo;
                    restoredPhotosCount++;
                    teamModified = true;
                  }
                });
              }
            }

            if (teamModified && !recoveredTeams.includes(curTeam)) {
              recoveredTeams.push(curTeam);
              restoredTeamsCount++;
            }
          });
        }
      } catch (_) { }
    });

    if (restoredPhotosCount > 0 || restoredTeamsCount > 0) {
      if (app.store) app.store.saveData();
      if (typeof app.renderTeams === 'function') app.renderTeams();
      if (!silent) {
        app.showToast(`🛡️ Berhasil memulihkan ${restoredPhotosCount} foto & ${restoredTeamsCount} tim! Menyinkronkan ke Cloud...`);
      } else {
        console.log(`🛡️ Auto-recovery: Berhasil memulihkan ${restoredPhotosCount} foto & ${restoredTeamsCount} tim ke Cloud.`);
      }

      // Push recovered teams to Supabase Cloud
      if (window.SupabaseService) {
        for (const t of recoveredTeams) {
          try {
            if (window.SupabaseService.syncTeam) await window.SupabaseService.syncTeam(t);
            if (t.logo && window.SupabaseService.syncTeamLogo) await window.SupabaseService.syncTeamLogo(t.id, t.logo);
          } catch (_) { }
        }
      }
      if (!silent) {
        alert(`🎉 PEMULIHAN SUKSES!\n\nSebanyak ${restoredPhotosCount} foto & ${restoredTeamsCount} data tim berhasil diselamatkan dari memori laptop ini dan telah otomatis diunggah ke Cloud Supabase!`);
      }
    } else {
      if (!silent) {
        alert("ℹ️ Memori lokal laptop ini sudah selaras atau belum menemukan file backup lama. Jika Anda memiliki folder atau file ZIP foto, silakan gunakan fitur 'Unggah Berkas Tim Sekaligus (ZIP / Folder)' agar langsung masuk Cloud permanen!");
      }
    }
  },

  // ==========================================
  // MEDIA HUB (PUSAT UPLOAD FOTO & MEDIA)
  // ==========================================
  mediaHubSelectedFiles: [],

  openMediaHubModal() {
    if (!this.isAuthenticated) {
      this.openLoginModal();
      return;
    }
    this.mediaHubSelectedFiles = [];
    const controls = document.getElementById("mediaHubControls");
    const previewSec = document.getElementById("mediaHubPreviewSection");
    const previewGrid = document.getElementById("mediaHubPreviewGrid");
    const fileInput = document.getElementById("mediaHubFileInput");

    if (controls) controls.style.display = "none";
    if (previewSec) previewSec.style.display = "none";
    if (previewGrid) previewGrid.innerHTML = "";
    if (fileInput) fileInput.value = "";

    this.populateMediaHubTeams();
    this.updateMediaHubTargetOptions();

    const modal = document.getElementById("mediaHubModal");
    if (modal) modal.classList.add("active");
  },

  populateMediaHubTeams() {
    const select = document.getElementById("mediaHubTargetTeam");
    if (!select) return;
    const teams = app.store.data.teams || [];
    select.innerHTML = teams.map(t => `
      <option value="${_adminEsc(t.id)}">[${_adminEsc(t.category || 'SMP')}] ${_adminEsc(t.name)}</option>
    `).join("");
  },

  updateMediaHubTargetOptions() {
    const type = document.getElementById("mediaHubTargetType")?.value;
    const teamGroup = document.getElementById("mediaHubTeamGroup");
    const captionGroup = document.getElementById("mediaHubCaptionGroup");

    if (teamGroup) {
      teamGroup.style.display = (type === "teamLogo") ? "block" : "none";
    }
    if (captionGroup) {
      captionGroup.style.display = (type === "moment") ? "block" : "none";
    }
  },

  handleMediaHubFileSelect(event) {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    this.mediaHubSelectedFiles = [];
    const previewGrid = document.getElementById("mediaHubPreviewGrid");
    const countEl = document.getElementById("mediaHubSelectedCount");
    const controls = document.getElementById("mediaHubControls");
    const previewSec = document.getElementById("mediaHubPreviewSection");

    if (previewGrid) previewGrid.innerHTML = "";
    if (countEl) countEl.textContent = files.length;
    if (controls) controls.style.display = "block";
    if (previewSec) previewSec.style.display = "block";

    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const dataUrl = e.target.result;
        this.mediaHubSelectedFiles.push({ file, dataUrl, name: file.name });

        if (previewGrid) {
          const card = document.createElement("div");
          card.className = "media-preview-card";
          card.innerHTML = `
            <img src="${_adminEsc(_adminSafeImg(dataUrl, 'assets/acc_logo.webp'))}" alt="${_adminEsc(file.name)}">
            <div class="file-name" title="${_adminEsc(file.name)}">${_adminEsc(file.name)}</div>
          `;
          previewGrid.appendChild(card);
        }
      };
      reader.readAsDataURL(file);
    });

    app.showToast(`${files.length} foto siap ditugaskan!`);
  },

  async applyMediaHubUpload() {
    if (!this.mediaHubSelectedFiles || this.mediaHubSelectedFiles.length === 0) {
      alert("Harap pilih foto terlebih dahulu!");
      return;
    }

    const type = document.getElementById("mediaHubTargetType")?.value || "moment";
    const teamId = document.getElementById("mediaHubTargetTeam")?.value;
    const caption = document.getElementById("mediaHubCaptionInput")?.value.trim() || "";

    app.showToast("⏳ Menyimpan foto...");

    let cloudSynced = true;
    for (let i = 0; i < this.mediaHubSelectedFiles.length; i++) {
      const item = this.mediaHubSelectedFiles[i];
      let photoUrl = item.dataUrl;

      // Upload to Supabase Storage if online
      if (window.SupabaseService && window.SupabaseService.isConfigured && window.SupabaseService.uploadImage) {
        const cloudUrl = await window.SupabaseService.uploadImage(item.file, type);
        if (cloudUrl) photoUrl = cloudUrl;
        else cloudSynced = false;
      } else {
        cloudSynced = false;
      }

      if (type === "teamLogo" && teamId) {
        const team = app.store.getTeam(teamId);
        if (team) {
          team.logo = photoUrl;
          if (window.SupabaseService) {
            if (window.SupabaseService.syncTeamLogo) {
              const okLogo = await window.SupabaseService.syncTeamLogo(teamId, photoUrl);
              if (!okLogo) cloudSynced = false;
            }
            if (window.SupabaseService.syncTeam) {
              const okTeam = await window.SupabaseService.syncTeam(team);
              if (!okTeam) cloudSynced = false;
            }
          }
        }
      } else if (type === "banner") {
        if (!app.store.data.config) app.store.data.config = {};
        app.store.data.config.heroBannerImage = photoUrl;
        if (window.SupabaseService && typeof window.SupabaseService.syncConfig === "function") {
          const okCfg = await window.SupabaseService.syncConfig(app.store.data.config);
          if (!okCfg) cloudSynced = false;
        }
      } else if (type === "moment") {
        const newMoment = {
          id: "M_" + Date.now() + "_" + i,
          title: caption || "Momen Turnamen ACC 2026",
          player: "Sorotan Laga",
          team: teamId ? (app.store.getTeam(teamId)?.name || "ACC 2026") : "ACC 2026",
          tag: "NEW",
          badge: "🔥 HIGHLIGHT",
          image: photoUrl,
          caption: caption || "Dokumentasi aksi spektakuler turnamen futsal ACC 2026."
        };
        if (!app.store.data.moments) app.store.data.moments = [];
        app.store.data.moments.unshift(newMoment);
        if (app.store.data.homeData) {
          if (!app.store.data.homeData.moments) app.store.data.homeData.moments = [];
          app.store.data.homeData.moments.unshift(newMoment);
        }
        if (window.SupabaseService && window.SupabaseService.syncMoment) {
          const okMoment = await window.SupabaseService.syncMoment(newMoment);
          if (!okMoment) cloudSynced = false;
        }
      }
    }

    app.store.saveData();
    app.renderHeroBanner();
    app.renderCurrentView();
    if (app && typeof app.renderBracket === 'function') app.renderBracket();
    if (app && typeof app.renderMatches === 'function') app.renderMatches();
    if (app && typeof app.updateHeroLiveBadge === 'function') {
      app.updateHeroLiveBadge();
    }
    if (app && typeof app.refreshActiveMatchDetail === 'function') {
      app.refreshActiveMatchDetail();
    }

    document.getElementById("mediaHubModal")?.classList.remove("active");
    this._reportCloudSyncToast(cloudSynced, "🎉 Foto berhasil disimpan ke Cloud!", "Foto media");
  },

  async deleteTeam() {
    if (!this.isAuthenticated) {
      app.showToast("🔒 Akses ditolak. Anda belum login sebagai panitia!");
      return;
    }
    const id = (document.getElementById("editTeamId")?.value || "").trim();
    if (!id) return;

    let team = (app.store && typeof app.store.getTeam === 'function') ? app.store.getTeam(id) : null;
    if (!team && app.store && app.store.data && app.store.data.teams) {
      const query = String(id).trim().toLowerCase();
      team = app.store.data.teams.find(t =>
        String(t.id).trim().toLowerCase() === query ||
        (t.name && t.name.trim().toLowerCase() === query)
      );
    }
    if (!team) return;

    if (confirm(`Yakin ingin menghapus tim "${team.name}" beserta seluruh daftar pemainnya dari Database Online?`)) {
      app.store.data.teams = app.store.data.teams.filter(t => t.id !== team.id);
      app.store.saveData();
      app.store.syncKnockoutFromStandings();

      let cloudDeleted = false;
      if (window.SupabaseService && typeof window.SupabaseService.deleteTeam === "function") {
        app.showToast(`⏳ Menghapus ${team.name} dari Database Online...`);
        cloudDeleted = await window.SupabaseService.deleteTeam(team.id);
      }

      app.renderTeams();
      app.renderStandings();
      if (typeof app.renderStats === 'function') app.renderStats();
      if (typeof app.renderDrawPool === "function") app.renderDrawPool();

      this.clearTeamEditorDraft();
      document.getElementById("teamEditorModal")?.classList.remove("active");
      if (!document.querySelector(".modal-overlay.active")) {
        document.body.classList.remove("modal-open");
      }
      if (cloudDeleted) {
        app.showToast(`☁️ Tim ${team.name} telah dihapus dari Database Online!`);
      } else {
        app.showToast(`Tim ${team.name} dihapus di perangkat ini.`);
      }
    }
  },

  // ==========================================
  // SPONSORSHIP MANAGEMENT
  // ==========================================
  openSponsorEditorModal() {
    if (!this.isAuthenticated) {
      this.openLoginModal();
      return;
    }

    this.resetSponsorForm();
    this.renderSponsorsList();
    document.getElementById("sponsorEditorModal").classList.add("active");
  },

  resetSponsorForm() {
    document.getElementById("editSponsorId").value = "";
    document.getElementById("editSponsorImage").value = "";
    document.getElementById("sponsorNameInput").value = "";
    document.getElementById("sponsorTierSelect").value = "platinum";
    document.getElementById("sponsorRoleInput").value = "";
    document.getElementById("sponsorIconSelect").value = "🏦";

    const previewRow = document.getElementById("sponsorLogoPreviewRow");
    if (previewRow) previewRow.style.display = "none";

    const fileInput = document.getElementById("sponsorLogoFileInput");
    if (fileInput) fileInput.value = "";

    const formTitle = document.getElementById("sponsorFormTitle");
    if (formTitle) formTitle.textContent = "➕ Input Sponsor Baru";

    const cancelBtn = document.getElementById("btnCancelEditSponsor");
    if (cancelBtn) cancelBtn.style.display = "none";
  },

  async handleSponsorLogoUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    try {
      const dataUrl = await this.compressImageToDataUrl(file, 280, 0.78);
      const hiddenEl = document.getElementById("editSponsorImage");
      if (hiddenEl) hiddenEl.value = dataUrl;

      const previewRow = document.getElementById("sponsorLogoPreviewRow");
      const previewImg = document.getElementById("sponsorLogoPreviewImg");
      if (previewRow && previewImg) {
        previewImg.src = dataUrl;
        previewRow.style.display = "flex";
      }

      const cloudUrl = await this._uploadImageToStorage(file, "sponsor_logo", 320, 0.78);
      if (cloudUrl) {
        if (hiddenEl) hiddenEl.value = cloudUrl;
        if (previewImg) previewImg.src = cloudUrl;
        app.showToast("☁️ Logo sponsor terupload ke Storage!");
      }
    } catch (e) {
      console.warn("Sponsor logo upload error:", e);
    }
  },

  removeSponsorLogo() {
    document.getElementById("editSponsorImage").value = "";
    const previewRow = document.getElementById("sponsorLogoPreviewRow");
    if (previewRow) previewRow.style.display = "none";
    const fileInput = document.getElementById("sponsorLogoFileInput");
    if (fileInput) fileInput.value = "";
  },

  async saveSponsor() {
    const id = document.getElementById("editSponsorId").value.trim();
    const name = document.getElementById("sponsorNameInput").value.trim();
    const tier = document.getElementById("sponsorTierSelect").value;
    const role = document.getElementById("sponsorRoleInput").value.trim();
    const icon = document.getElementById("sponsorIconSelect").value;
    let image = document.getElementById("editSponsorImage").value;

    if (!name) {
      alert("Nama Sponsor wajib diisi!");
      return;
    }

    if (image && image.startsWith("data:image") && image.length > 30000) {
      try {
        image = await this.compressImageToDataUrl(image, 280, 0.75);
      } catch (_) { }
    }

    if (!app.store.data.sponsors) {
      app.store.data.sponsors = { platinum: [], gold: [], media: [] };
    }
    if (!Array.isArray(app.store.data.sponsors[tier])) {
      app.store.data.sponsors[tier] = [];
    }

    const sponsorObj = {
      id: id || ("sp_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7)),
      name,
      type: role,
      role,
      icon,
      image
    };

    if (id) {
      // Find and update across tiers (in case tier was changed)
      ['platinum', 'gold', 'media'].forEach(t => {
        const arr = app.store.data.sponsors[t] || [];
        const idx = arr.findIndex(s => (s.id && s.id === id) || s.name === id);
        if (idx !== -1) {
          arr.splice(idx, 1);
        }
      });
      app.store.data.sponsors[tier].push(sponsorObj);
    } else {
      // Add new sponsor (unlimited count)
      app.store.data.sponsors[tier].push(sponsorObj);
    }

    app.store.saveData();
    try {
      localStorage.setItem("acc_tournament_sponsors_backup", JSON.stringify(app.store.data.sponsors));
    } catch (_) { }
    app.renderSponsors();
    this.renderSponsorsList();
    this.resetSponsorForm();

    // Sinkronisasi ke Supabase Cloud (jika terhubung) agar HP & laptop sama-sama terupdate
    let cloudSynced = false;
    if (window.SupabaseService && window.SupabaseService.isConfigured) {
      try {
        cloudSynced = await window.SupabaseService.syncSponsor(sponsorObj, tier);
      } catch (err) {
        console.warn("Supabase syncSponsor notice:", err);
      }
    }

    this._reportCloudSyncToast(
      cloudSynced,
      `✅ Sponsor "${name}" tersimpan ke Cloud! Silakan input sponsor berikutnya.`,
      `Sponsor "${name}"`
    );

    // Auto-focus ke input nama agar panitia bisa langsung mengetik sponsor selanjutnya tanpa jeda
    setTimeout(() => {
      const nameInp = document.getElementById("sponsorNameInput");
      if (nameInp) nameInp.focus();
    }, 120);
  },

  editSponsor(tier, idOrName) {
    if (!this.isAuthenticated) {
      this.openLoginModal();
      return;
    }

    const sponsors = app.store.data.sponsors || {};
    const list = sponsors[tier] || [];
    const item = list.find(s => (s.id && s.id === idOrName) || s.name === idOrName);
    if (!item) return;

    this.openSponsorEditorModal();

    document.getElementById("editSponsorId").value = item.id || item.name;
    document.getElementById("sponsorNameInput").value = item.name;
    document.getElementById("sponsorTierSelect").value = (tier === 'platinum') ? 'platinum' : 'gold';
    document.getElementById("sponsorRoleInput").value = item.type || item.role || "";
    document.getElementById("sponsorIconSelect").value = item.icon || "🏦";
    document.getElementById("editSponsorImage").value = item.image || "";

    const previewRow = document.getElementById("sponsorLogoPreviewRow");
    const previewImg = document.getElementById("sponsorLogoPreviewImg");
    if (item.image) {
      previewImg.src = item.image;
      previewRow.style.display = "flex";
    } else {
      previewRow.style.display = "none";
    }

    document.getElementById("sponsorFormTitle").textContent = `✏️ Edit Sponsor: ${item.name}`;
    document.getElementById("btnCancelEditSponsor").style.display = "inline-flex";
  },

  async deleteSponsor(tier, idOrName) {
    if (!this.isAuthenticated) {
      this.openLoginModal();
      return;
    }

    if (confirm(`Hapus data sponsor ini?`)) {
      let deletedId = idOrName;
      if (app.store.data.sponsors && app.store.data.sponsors[tier]) {
        const item = app.store.data.sponsors[tier].find(s => (s.id ? s.id === idOrName : s.name === idOrName));
        if (item && item.id) deletedId = item.id;

        app.store.data.sponsors[tier] = app.store.data.sponsors[tier].filter(
          s => (s.id ? s.id !== idOrName : s.name !== idOrName)
        );
        app.store.saveData();
        app.renderSponsors();
        this.renderSponsorsList();

        // Hapus juga di Supabase jika terhubung
        if (window.SupabaseService && window.SupabaseService.isConfigured) {
          try {
            await window.SupabaseService.deleteSponsor(deletedId);
          } catch (e) { }
        }

        app.showToast("Sponsor telah dihapus.");
      }
    }
  },

  confirmClearAllSponsors() {
    if (!this.isAuthenticated) {
      this.openLoginModal();
      return;
    }

    if (confirm("Yakin ingin mengosongkan semua data sponsor? Tindakan ini menghapus seluruh daftar sponsor yang ada agar panitia bisa menginput sponsor resmi dari awal.")) {
      app.store.data.sponsors = { platinum: [], gold: [], media: [] };
      app.store.saveData();
      app.renderSponsors();
      this.renderSponsorsList();
      this.resetSponsorForm();
      app.showToast("Semua data sponsor telah dikosongkan. Silakan input sponsor baru!");
    }
  },

  renderSponsorsList() {
    const container = document.getElementById("adminSponsorsList");
    if (!container) return;

    let sponsors = app.store.data.sponsors || {};
    if (Array.isArray(sponsors) && typeof app.formatSponsorsFromDb === 'function') {
      sponsors = app.formatSponsorsFromDb(sponsors);
      app.store.data.sponsors = sponsors;
    }
    const primaryItems = Array.isArray(sponsors.platinum) ? sponsors.platinum : [];
    const secondaryItems = [
      ...(Array.isArray(sponsors.gold) ? sponsors.gold : []),
      ...(Array.isArray(sponsors.media) ? sponsors.media : [])
    ];

    let html = "";

    // 1. Sponsor Utama (Ukuran Besar - Baris Atas)
    html += `
      <div style="font-size: 0.78rem; font-weight: 800; color: #fbbf24; margin-top: 4px; margin-bottom: 6px; display: flex; align-items: center; justify-content: space-between;">
        <span>⭐ Sponsor Utama (Ukuran Besar - Baris Atas)</span>
        <span style="font-size: 0.7rem; opacity: 0.8;">${primaryItems.length} Sponsor</span>
      </div>
    `;

    if (primaryItems.length === 0) {
      html += `<div style="font-size: 0.72rem; color: var(--text-muted); padding: 4px; margin-bottom: 8px;">Belum ada Sponsor Utama di baris atas.</div>`;
    } else {
      primaryItems.forEach(s => {
        const idVal = _adminEsc(s.id || s.name || '');
        const sImgSafe = s.image ? _adminSafeImg(s.image, '') : '';
        html += `
          <div style="display: flex; align-items: center; justify-content: space-between; background: var(--bg-surface-elevated); padding: 8px 12px; border-radius: var(--radius-sm); border: 1px solid var(--border-color); margin-bottom: 6px;">
            <div style="display: flex; align-items: center; gap: 10px;">
              ${sImgSafe ? `<img src="${_adminEsc(sImgSafe)}" style="max-height: 28px; max-width: 50px; object-fit: contain; background: #fff; padding: 2px; border-radius: 4px;">` : `<span style="font-size: 1.2rem;">${_adminEsc(s.icon || '🏦')}</span>`}
              <div>
                <strong style="font-size: 0.85rem; color: var(--text-main);">${_adminEsc(s.name)}</strong>
                ${s.role || s.type ? `<div style="font-size: 0.72rem; color: var(--text-muted);">${_adminEsc(s.role || s.type)}</div>` : ''}
              </div>
            </div>
            <div style="display: flex; gap: 6px;">
              <button type="button" class="btn btn-outline btn-sm" data-admin-action="edit-sponsor" data-tier="platinum" data-sponsor-id="${idVal}" style="font-size: 0.7rem; padding: 2px 8px;">Edit</button>
              <button type="button" class="btn btn-outline btn-sm" data-admin-action="delete-sponsor" data-tier="platinum" data-sponsor-id="${idVal}" style="color: #ef4444; font-size: 0.7rem; padding: 2px 8px;">Hapus</button>
            </div>
          </div>
        `;
      });
    }

    // 2. Sponsor Kedua (Ukuran Lebih Kecil - Dua Baris Bawah)
    html += `
      <div style="font-size: 0.78rem; font-weight: 800; color: #60a5fa; margin-top: 10px; margin-bottom: 6px; display: flex; align-items: center; justify-content: space-between;">
        <span>🔹 Sponsor Kedua (Ukuran Lebih Kecil - Dua Baris Bawah)</span>
        <span style="font-size: 0.7rem; opacity: 0.8;">${secondaryItems.length} Sponsor</span>
      </div>
    `;

    if (secondaryItems.length === 0) {
      html += `<div style="font-size: 0.72rem; color: var(--text-muted); padding: 4px;">Belum ada Sponsor Kedua di dua baris bawah.</div>`;
    } else {
      secondaryItems.forEach(s => {
        const idVal = _adminEsc(s.id || s.name || '');
        const tierKey = (sponsors.gold && sponsors.gold.some(g => (g.id && g.id === s.id) || g.name === s.name)) ? 'gold' : 'media';
        const sImgSafe = s.image ? _adminSafeImg(s.image, '') : '';
        html += `
          <div style="display: flex; align-items: center; justify-content: space-between; background: var(--bg-surface-elevated); padding: 8px 12px; border-radius: var(--radius-sm); border: 1px solid var(--border-color); margin-bottom: 6px;">
            <div style="display: flex; align-items: center; gap: 10px;">
              ${sImgSafe ? `<img src="${_adminEsc(sImgSafe)}" style="max-height: 24px; max-width: 44px; object-fit: contain; background: #fff; padding: 2px; border-radius: 4px;">` : `<span style="font-size: 1.1rem;">${_adminEsc(s.icon || '⚽')}</span>`}
              <div>
                <strong style="font-size: 0.85rem; color: var(--text-main);">${_adminEsc(s.name)}</strong>
                ${s.role || s.type ? `<div style="font-size: 0.72rem; color: var(--text-muted);">${_adminEsc(s.role || s.type)}</div>` : ''}
              </div>
            </div>
            <div style="display: flex; gap: 6px;">
              <button type="button" class="btn btn-outline btn-sm" data-admin-action="edit-sponsor" data-tier="${_adminEsc(tierKey)}" data-sponsor-id="${idVal}" style="font-size: 0.7rem; padding: 2px 8px;">Edit</button>
              <button type="button" class="btn btn-outline btn-sm" data-admin-action="delete-sponsor" data-tier="${_adminEsc(tierKey)}" data-sponsor-id="${idVal}" style="color: #ef4444; font-size: 0.7rem; padding: 2px 8px;">Hapus</button>
            </div>
          </div>
        `;
      });
    }

    container.innerHTML = html;
  },

  // ==========================================
  // PANITIA: ACC 2026 MOMENTS MANAGEMENT
  // ==========================================
  openMomentEditorModal() {
    if (!this.isAuthenticated) {
      this.openLoginModal();
      return;
    }
    const momentPreviewModal = document.getElementById("momentModal");
    if (momentPreviewModal) momentPreviewModal.classList.remove("active");

    this.resetMomentForm();
    this.renderMomentsList();
    const modal = document.getElementById("momentEditorModal");
    if (modal) {
      modal.classList.add("active");
      const box = modal.querySelector(".modal-body") || modal;
      if (box.scrollTo) box.scrollTo({ top: 0, behavior: "smooth" });
    }
  },

  closeMomentEditorModal() {
    const modal = document.getElementById("momentEditorModal");
    if (modal) modal.classList.remove("active");
  },

  async handleMomentImageUpload(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      app.showToast("Harap pilih file gambar valid!");
      return;
    }

    try {
      const dataUrl = await this.compressImageToDataUrl(file, 800, 0.85);
      const hiddenEl = document.getElementById("editMomentImage");
      if (hiddenEl) hiddenEl.value = dataUrl;
      const previewImg = document.getElementById("momentPhotoPreviewImg");
      const previewRow = document.getElementById("momentPhotoPreviewRow");
      if (previewImg && previewRow) {
        previewImg.src = dataUrl;
        previewRow.style.display = "flex";
      }
      app.showToast("Foto momen siap disimpan!");

      const cloudUrl = await this._uploadImageToStorage(file, "moment", 800, 0.82);
      if (cloudUrl) {
        if (hiddenEl) hiddenEl.value = cloudUrl;
        if (previewImg) previewImg.src = cloudUrl;
        app.showToast("☁️ Foto momen terupload ke Storage!");
      }
    } catch (err) {
      console.warn("Moment upload error:", err);
    }
  },

  removeMomentPhoto() {
    document.getElementById("editMomentImage").value = "";
    const previewRow = document.getElementById("momentPhotoPreviewRow");
    if (previewRow) previewRow.style.display = "none";
    const fileInput = document.getElementById("momentFileInput");
    if (fileInput) fileInput.value = "";
  },

  resetMomentForm() {
    document.getElementById("editMomentId").value = "";
    document.getElementById("editMomentImage").value = "";
    document.getElementById("momentTitleInput").value = "";
    document.getElementById("momentPlayerInput").value = "";
    document.getElementById("momentTeamInput").value = "";
    document.getElementById("momentBadgeSelect").value = "🔥 MATCHDAY HIGHLIGHT";
    document.getElementById("momentTagSelect").value = "NEW";
    document.getElementById("momentCaptionInput").value = "";

    const fileInput = document.getElementById("momentFileInput");
    if (fileInput) fileInput.value = "";

    const previewRow = document.getElementById("momentPhotoPreviewRow");
    if (previewRow) previewRow.style.display = "none";

    document.getElementById("momentFormTitle").textContent = "📷 Kelola ACC 2026 Moments (Panitia)";
    document.getElementById("btnCancelEditMoment").style.display = "none";
  },

  async saveMoment(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (!this.isAuthenticated) {
      this.openLoginModal();
      return;
    }

    const id = (document.getElementById("editMomentId")?.value || "").trim();
    const title = (document.getElementById("momentTitleInput")?.value || "").trim();
    const player = (document.getElementById("momentPlayerInput")?.value || "").trim();
    const team = (document.getElementById("momentTeamInput")?.value || "").trim();
    const badge = document.getElementById("momentBadgeSelect")?.value || "🔥 MATCHDAY HIGHLIGHT";
    const tag = document.getElementById("momentTagSelect")?.value || "NEW";
    const caption = (document.getElementById("momentCaptionInput")?.value || "").trim();
    const image = document.getElementById("editMomentImage")?.value || "assets/moment_celebration.jpg";

    if (!title || !player || !team || !caption) {
      alert("⚠️ Harap isi semua kolom wajib (Judul, Pemain, Tim, dan Deskripsi)!");
      return;
    }

    if (!app.store.data.moments) {
      app.store.data.moments = [];
    }

    const momentObj = {
      id: id || `M${Date.now().toString().slice(-4)}`,
      title,
      player,
      team,
      category: "SMP",
      badge,
      tag,
      caption,
      image: image || "assets/hero_banner.jpg",
      mediaUrl: image || "assets/hero_banner.jpg",
      media_url: image || "assets/hero_banner.jpg",
      sort_order: 0,
      created_at: new Date().toISOString()
    };

    if (id) {
      // Edit
      const idx = app.store.data.moments.findIndex(m => String(m.id) === String(id));
      if (idx !== -1) {
        app.store.data.moments[idx] = {
          ...app.store.data.moments[idx],
          ...momentObj
        };
      } else {
        app.store.data.moments.unshift(momentObj);
      }
    } else {
      // Create new
      app.store.data.moments.unshift(momentObj);
    }

    if (!app.store.data.homeData) app.store.data.homeData = {};
    app.store.data.homeData.moments = app.store.data.moments;

    app.store.saveData();

    // Push ke Supabase Cloud (Single row + Full list registry)
    let cloudSynced = false;
    if (window.SupabaseService && typeof window.SupabaseService.syncMoment === "function") {
      const okOne = await window.SupabaseService.syncMoment(momentObj);
      const okList = typeof window.SupabaseService.syncMomentsList === "function"
        ? await window.SupabaseService.syncMomentsList(app.store.data.moments)
        : true;
      cloudSynced = Boolean(okOne && okList);
    }

    app.renderMoments();
    this.renderMomentsList();
    this.resetMomentForm();
    this._reportCloudSyncToast(
      cloudSynced,
      `✅ Momen "${title}" berhasil disimpan ke Beranda & Cloud!`,
      `Momen "${title}"`
    );
  },

  editMoment(id) {
    if (!this.isAuthenticated) {
      this.openLoginModal();
      return;
    }

    const moments = app.store.data.moments || [];
    const item = moments.find(m => String(m.id) === String(id));
    if (!item) return;

    // Tutup viewer modal jika sedang terbuka di Beranda
    const momentModal = document.getElementById("momentModal");
    if (momentModal) momentModal.classList.remove("active");

    this.openMomentEditorModal();

    document.getElementById("editMomentId").value = item.id;
    document.getElementById("momentTitleInput").value = item.title || "";
    document.getElementById("momentPlayerInput").value = item.player || "";
    document.getElementById("momentTeamInput").value = item.team || "";
    document.getElementById("momentBadgeSelect").value = item.badge || "🔥 MATCHDAY HIGHLIGHT";
    document.getElementById("momentTagSelect").value = item.tag || "NEW";
    document.getElementById("momentCaptionInput").value = item.caption || "";

    const photoUrl = item.image || item.media_url || item.mediaUrl || "";
    document.getElementById("editMomentImage").value = photoUrl;

    const previewRow = document.getElementById("momentPhotoPreviewRow");
    const previewImg = document.getElementById("momentPhotoPreviewImg");
    if (photoUrl) {
      previewImg.src = photoUrl;
      previewRow.style.display = "flex";
    } else {
      previewRow.style.display = "none";
    }

    document.getElementById("momentFormTitle").textContent = `✏️ Edit Momen: ${item.title}`;
    document.getElementById("btnCancelEditMoment").style.display = "inline-flex";

    // Scroll form ke atas
    const modalBox = document.querySelector("#momentEditorModal .modal-body");
    if (modalBox) modalBox.scrollTo({ top: 0, behavior: "smooth" });
  },

  async deleteMoment(id) {
    if (!this.isAuthenticated) {
      this.openLoginModal();
      return;
    }

    const moments = app.store.data.moments || [];
    const item = moments.find(m => String(m.id) === String(id));
    const title = item ? item.title : id;

    if (!confirm(`⚠️ Hapus sorotan momen "${title}" secara permanen dari Beranda & Cloud turnamen?`)) {
      return;
    }

    // Tutup viewer modal jika sedang terbuka di Beranda
    const momentModal = document.getElementById("momentModal");
    if (momentModal) momentModal.classList.remove("active");

    if (app.store.data.moments) {
      app.store.data.moments = app.store.data.moments.filter(m => String(m.id) !== String(id));
      if (app.store.data.homeData) {
        app.store.data.homeData.moments = app.store.data.moments;
      }
      app.store.saveData();

      // Hapus dari Supabase Cloud & sync registry
      if (window.SupabaseService) {
        await window.SupabaseService.deleteMoment(id);
        await window.SupabaseService.syncMomentsList(app.store.data.moments);
      }

      app.renderMoments();
      this.renderMomentsList();
      app.showToast(`🗑️ Momen "${title}" berhasil dihapus dari Beranda & Cloud!`);
    }
  },

  // ==========================================
  // MANAJEMEN BINTANG LAPANGAN (MVP SPOTLIGHT CAROUSEL)
  // ==========================================
  openManageMvpModal() {
    if (!this.isAuthenticated) {
      this.pendingOpenMvpManager = true;
      this.openLoginModal();
      app.showToast("🔒 Silakan login Mode Panitia untuk mengelola MVP!");
      return;
    }
    const dashModal = document.getElementById("adminDashboardModal");
    if (dashModal) dashModal.classList.remove("active");

    this.renderManageMvpList();
    const modal = document.getElementById("modalManageMvp");
    if (modal) {
      modal.style.display = "flex";
      modal.classList.add("active");
    }
  },

  closeManageMvpModal() {
    const modal = document.getElementById("modalManageMvp");
    if (modal) {
      modal.classList.remove("active");
      modal.style.display = "none";
    }
  },

  renderManageMvpList() {
    const container = document.getElementById("manageMvpListContainer");
    if (!container) return;

    const homeData = app.store.data.homeData || {};
    let mvps = Array.isArray(homeData.mvps) ? homeData.mvps : [];
    if (mvps.length === 0 && homeData.mvp && homeData.mvp.name) {
      mvps = [homeData.mvp];
      homeData.mvps = mvps;
    }

    if (mvps.length === 0) {
      container.innerHTML = `
        <div style="text-align: center; padding: 24px 16px; border: 1px dashed rgba(245, 158, 11, 0.4); border-radius: var(--radius-md); background: rgba(245, 158, 11, 0.04);">
          <div style="font-size: 1.8rem; margin-bottom: 6px;">⭐</div>
          <p style="font-size: 0.88rem; color: #fff; font-weight: 700; margin-bottom: 4px;">Belum Ada Pemain MVP</p>
          <p style="font-size: 0.78rem; color: var(--text-muted); margin-bottom: 12px;">Klik tombol "Tambah MVP Baru" di atas untuk menambahkan pemain terbaik pertama.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = mvps.map((m, idx) => {
      const pName = _adminEsc(m.name || "Bintang Lapangan");
      const pNum = m.number ? `(#${_adminEsc(m.number)})` : "";
      const pTeam = _adminEsc(m.team || "-");
      const pCat = m.category ? `[${_adminEsc(m.category)}] ` : "";
      const pPos = m.pos || m.position ? `• ${_adminEsc(m.pos || m.position)}` : "";
      const pBadge = _adminEsc(m.badge || "MVP MATCHDAY");
      const pPhoto = _adminSafeImg(m.photo, "/assets/acc_logo.webp");
      const pGoals = parseInt(m.goals, 10) || 0;
      const mId = _adminEsc(m.id || String(idx));

      return `
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(245, 158, 11, 0.25); border-radius: var(--radius-md); padding: 10px 14px; flex-wrap: wrap;">
          <div style="display: flex; align-items: center; gap: 12px; min-width: 220px; flex: 1;">
            <div style="width: 48px; height: 58px; border-radius: 6px; border: 1.5px solid var(--accent-gold); overflow: hidden; background: #000; flex-shrink: 0;">
              <img src="${_adminEsc(pPhoto)}" alt="${pName}" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.onerror=null;this.src='/assets/acc_logo.webp'">
            </div>
            <div>
              <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 2px;">
                <span style="font-size: 0.68rem; font-weight: 800; background: rgba(245, 158, 11, 0.2); color: var(--accent-gold); padding: 1px 6px; border-radius: 4px;">${pBadge}</span>
                <span style="font-size: 0.72rem; color: #94a3b8;">#${idx + 1}</span>
              </div>
              <div style="font-size: 0.95rem; font-weight: 800; color: #fff;">${pName} ${pNum}</div>
              <div style="font-size: 0.76rem; color: var(--text-muted);">${pCat}${pTeam} ${pPos} • ⚽ ${pGoals} Gol</div>
            </div>
          </div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <button type="button" class="btn btn-outline btn-sm" data-admin-action="edit-mvp" data-mvp-id="${mId}" style="font-size: 0.74rem; padding: 4px 10px;">
              ✏️ Edit
            </button>
            <button type="button" class="btn btn-outline btn-sm" data-admin-action="delete-mvp" data-mvp-id="${mId}" style="font-size: 0.74rem; padding: 4px 10px; color: #ef4444; border-color: rgba(239, 68, 68, 0.4);">
              🗑️ Hapus
            </button>
          </div>
        </div>
      `;
    }).join("");
  },

  openEditMvpItemModal(mvpId = null) {
    if (!this.isAuthenticated) {
      this.openLoginModal();
      return;
    }

    // Populate team select
    const teamSelect = document.getElementById("mvpSelectTeam");
    if (teamSelect) {
      const teams = (app.store.data && Array.isArray(app.store.data.teams)) ? app.store.data.teams : [];
      teamSelect.innerHTML = `<option value="">-- Pilih Tim (Opsional) --</option>` +
        teams.map(t => `<option value="${_adminEsc(t.id)}" data-cat="${_adminEsc(t.category || 'SMP')}">${_adminEsc(t.name)} (${_adminEsc(t.category || 'SMP')})</option>`).join("");
    }

    const playerSelect = document.getElementById("mvpSelectPlayer");
    if (playerSelect) {
      playerSelect.innerHTML = `<option value="">-- Pilih Tim Dahulu --</option>`;
    }

    const titleEl = document.getElementById("modalEditMvpTitle");
    const idInput = document.getElementById("mvpEditItemId");
    const nameInput = document.getElementById("mvpItemName");
    const numInput = document.getElementById("mvpItemNumber");
    const teamInput = document.getElementById("mvpItemTeam");
    const catInput = document.getElementById("mvpItemCategory");
    const posInput = document.getElementById("mvpItemPos");
    const badgeInput = document.getElementById("mvpItemBadge");
    const tagInput = document.getElementById("mvpItemTagline");
    const goalsInput = document.getElementById("mvpItemGoals");
    const motmInput = document.getElementById("mvpItemMotm");
    const ratingInput = document.getElementById("mvpItemRating");
    const quoteInput = document.getElementById("mvpItemQuote");
    const photoUrlInput = document.getElementById("mvpItemPhotoUrl");
    const photoPreview = document.getElementById("mvpItemPhotoPreview");

    const homeData = app.store.data.homeData || {};
    const mvps = Array.isArray(homeData.mvps) ? homeData.mvps : [];
    let item = null;
    if (mvpId !== null && mvpId !== undefined && mvpId !== "") {
      item = mvps.find(m => String(m.id) === String(mvpId)) || mvps[parseInt(mvpId, 10)] || null;
    }

    if (item) {
      if (titleEl) titleEl.textContent = `✏️ Edit Pemain MVP: ${item.name}`;
      if (idInput) idInput.value = item.id || `mvp_${Date.now()}`;
      if (nameInput) nameInput.value = item.name || "";
      if (numInput) numInput.value = item.number || "";
      if (teamInput) teamInput.value = item.team || "";
      if (catInput) catInput.value = item.category || "SMP";
      if (posInput) posInput.value = item.pos || item.position || "";
      if (badgeInput) badgeInput.value = item.badge || "MVP MATCHDAY";
      if (tagInput) tagInput.value = item.tagline || "PERFORMA GEMILANG & FAIR PLAY";
      if (goalsInput) goalsInput.value = item.goals || 0;
      if (motmInput) motmInput.value = item.motm || `${item.motmCount || 1}x`;
      if (ratingInput) ratingInput.value = item.rating || "9.5";
      if (quoteInput) quoteInput.value = item.quote || "";
      if (photoUrlInput) photoUrlInput.value = item.photo || "";
      if (photoPreview) photoPreview.src = item.photo || "/assets/acc_logo.webp";
    } else {
      if (titleEl) titleEl.textContent = "➕ Tambah Pemain MVP Baru";
      if (idInput) idInput.value = "";
      if (nameInput) nameInput.value = "";
      if (numInput) numInput.value = "";
      if (teamInput) teamInput.value = "";
      if (catInput) catInput.value = (app.currentCategory === "all" || !app.currentCategory) ? "SMP" : app.currentCategory;
      if (posInput) posInput.value = "Pivot";
      if (badgeInput) badgeInput.value = "MVP MATCHDAY";
      if (tagInput) tagInput.value = "PERFORMA GEMILANG & FAIR PLAY";
      if (goalsInput) goalsInput.value = 0;
      if (motmInput) motmInput.value = "1x";
      if (ratingInput) ratingInput.value = "9.5";
      if (quoteInput) quoteInput.value = "";
      if (photoUrlInput) photoUrlInput.value = "";
      if (photoPreview) photoPreview.src = "/assets/acc_logo.webp";
    }

    const modal = document.getElementById("modalEditMvpItem");
    if (modal) {
      modal.style.display = "flex";
      modal.classList.add("active");
    }
  },

  closeEditMvpItemModal() {
    const modal = document.getElementById("modalEditMvpItem");
    if (modal) {
      modal.classList.remove("active");
      modal.style.display = "none";
    }
  },

  onMvpTeamSelectChange() {
    const teamSelect = document.getElementById("mvpSelectTeam");
    const playerSelect = document.getElementById("mvpSelectPlayer");
    const teamInput = document.getElementById("mvpItemTeam");
    const catInput = document.getElementById("mvpItemCategory");
    if (!teamSelect || !playerSelect) return;

    const tId = teamSelect.value;
    if (!tId) {
      playerSelect.innerHTML = `<option value="">-- Pilih Tim Dahulu --</option>`;
      return;
    }

    const team = (app.store.data.teams || []).find(t => t.id === tId);
    if (!team) return;

    if (teamInput) teamInput.value = team.name;
    if (catInput && team.category) catInput.value = team.category;

    const players = Array.isArray(team.players) ? team.players : [];
    if (players.length === 0) {
      playerSelect.innerHTML = `<option value="">-- Belum Ada Skuad Pemain --</option>`;
    } else {
      playerSelect.innerHTML = `<option value="">-- Pilih Pemain --</option>` +
        players.map((p, idx) => `
          <option value="${idx}" data-name="${_adminEsc(p.name)}" data-num="${_adminEsc(p.number || '')}" data-pos="${_adminEsc(p.pos || p.position || '')}" data-goals="${parseInt(p.goals, 10) || 0}" data-photo="${_adminEsc(p.photo ? _adminSafeImg(p.photo, '') : '')}">
            #${_adminEsc(p.number || '-')} ${_adminEsc(p.name)} (${_adminEsc(p.pos || p.position || 'Pemain')})
          </option>
        `).join("");
    }
  },

  onMvpPlayerSelectChange() {
    const playerSelect = document.getElementById("mvpSelectPlayer");
    if (!playerSelect || playerSelect.value === "") return;

    const opt = playerSelect.selectedOptions[0];
    if (!opt) return;

    const name = opt.getAttribute("data-name");
    const num = opt.getAttribute("data-num");
    const pos = opt.getAttribute("data-pos");
    const goals = opt.getAttribute("data-goals");
    const photo = opt.getAttribute("data-photo");

    if (name && document.getElementById("mvpItemName")) document.getElementById("mvpItemName").value = name;
    if (num && document.getElementById("mvpItemNumber")) document.getElementById("mvpItemNumber").value = num;
    if (pos && document.getElementById("mvpItemPos")) document.getElementById("mvpItemPos").value = pos;
    if (goals !== null && document.getElementById("mvpItemGoals")) document.getElementById("mvpItemGoals").value = goals;
    if (photo) {
      if (document.getElementById("mvpItemPhotoUrl")) document.getElementById("mvpItemPhotoUrl").value = photo;
      if (document.getElementById("mvpItemPhotoPreview")) document.getElementById("mvpItemPhotoPreview").src = photo;
    }
  },

  async handleMvpPhotoUpload(fileInput) {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;

    try {
      const compressedBase64 = await this.compressImageToDataUrl(file, 540, 0.82);
      const urlInput = document.getElementById("mvpItemPhotoUrl");
      const preview = document.getElementById("mvpItemPhotoPreview");
      if (urlInput) urlInput.value = compressedBase64;
      if (preview) preview.src = compressedBase64;
      app.showToast("📷 Foto pemain berhasil dimuat!");

      const cloudUrl = await this._uploadImageToStorage(file, "mvp_photo", 540, 0.82);
      if (cloudUrl) {
        if (urlInput) urlInput.value = cloudUrl;
        if (preview) preview.src = cloudUrl;
        app.showToast("☁️ Foto MVP terupload ke Storage!");
      }
    } catch (err) {
      console.warn("MVP photo upload error:", err);
    }
  },

  async saveMvpItem(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (!this.isAuthenticated) {
      this.openLoginModal();
      return;
    }

    const idInput = document.getElementById("mvpEditItemId");
    const name = (document.getElementById("mvpItemName")?.value || "").trim();
    const team = (document.getElementById("mvpItemTeam")?.value || "").trim();

    if (!name || !team) {
      alert("⚠️ Nama Pemain dan Klub / Sekolah wajib diisi!");
      return;
    }

    const number = parseInt(document.getElementById("mvpItemNumber")?.value, 10) || null;
    const category = document.getElementById("mvpItemCategory")?.value || "SMP";
    const pos = (document.getElementById("mvpItemPos")?.value || "").trim();
    const badge = (document.getElementById("mvpItemBadge")?.value || "MVP MATCHDAY").trim();
    const tagline = (document.getElementById("mvpItemTagline")?.value || "PERFORMA GEMILANG & FAIR PLAY").trim();
    const goals = parseInt(document.getElementById("mvpItemGoals")?.value, 10) || 0;
    const motm = (document.getElementById("mvpItemMotm")?.value || "1x").trim();
    const rating = (document.getElementById("mvpItemRating")?.value || "9.5").trim();
    const quote = (document.getElementById("mvpItemQuote")?.value || "").trim();
    const photo = (document.getElementById("mvpItemPhotoUrl")?.value || "").trim() || "/assets/acc_logo.webp";

    if (!app.store.data.homeData) app.store.data.homeData = {};
    if (!Array.isArray(app.store.data.homeData.mvps)) {
      app.store.data.homeData.mvps = app.store.data.homeData.mvp ? [app.store.data.homeData.mvp] : [];
    }

    const mvps = app.store.data.homeData.mvps;
    const editId = idInput?.value || "";

    const payload = {
      id: editId || `mvp_${Date.now()}`,
      name,
      number,
      team,
      category,
      pos,
      position: pos,
      badge,
      tagline,
      goals,
      motm,
      rating,
      quote,
      photo
    };

    if (editId) {
      const idx = mvps.findIndex(m => String(m.id) === String(editId));
      if (idx !== -1) {
        mvps[idx] = payload;
      } else {
        mvps.push(payload);
      }
    } else {
      mvps.push(payload);
    }

    app.store.data.homeData.mvp = mvps[0] || null;
    app.store.saveData();

    // Push ke Supabase Cloud
    let cloudSynced = false;
    if (window.SupabaseService && typeof window.SupabaseService.syncMvpList === "function") {
      cloudSynced = await window.SupabaseService.syncMvpList(mvps);
    }

    this.closeEditMvpItemModal();
    this.renderManageMvpList();
    app.renderMvpSection();
    this._reportCloudSyncToast(
      cloudSynced,
      `⭐ Bintang Lapangan ${name} berhasil disimpan ke Cloud!`,
      `MVP ${name}`
    );
  },

  async deleteMvpItem(mvpId) {
    if (!this.isAuthenticated) {
      this.openLoginModal();
      return;
    }

    if (!confirm("⚠️ Hapus pemain MVP ini dari daftar sorotan?")) {
      return;
    }

    if (!app.store.data.homeData || !Array.isArray(app.store.data.homeData.mvps)) return;

    const mvps = app.store.data.homeData.mvps;
    const idx = mvps.findIndex((m, i) => String(m.id) === String(mvpId) || String(i) === String(mvpId));
    if (idx !== -1) {
      mvps.splice(idx, 1);
    }

    app.store.data.homeData.mvp = mvps[0] || null;
    app.store.saveData();

    if (window.SupabaseService && typeof window.SupabaseService.syncMvpList === "function") {
      await window.SupabaseService.syncMvpList(mvps);
    }

    this.renderManageMvpList();
    app.renderMvpSection();
    app.showToast("🗑️ Pemain MVP berhasil dihapus dari daftar!");
  },

  renderMomentsList() {
    const container = document.getElementById("adminMomentsList");
    if (!container) return;

    const moments = app.store.data.moments || [];

    if (moments.length === 0) {
      container.innerHTML = `<div style="font-size: 0.75rem; color: var(--text-muted); padding: 8px;">Belum ada momen yang tersimpan.</div>`;
      return;
    }

    container.innerHTML = moments.map(m => {
      const mPhoto = _adminSafeImg(m.image || m.media_url || m.mediaUrl, 'assets/moment_celebration.jpg');
      const mIdEsc = _adminEsc(m.id);
      return `
      <div style="display: flex; align-items: center; justify-content: space-between; background: var(--bg-surface-elevated); padding: 8px 12px; border-radius: var(--radius-sm); border: 1px solid var(--border-color); gap: 10px; margin-bottom: 6px;">
        <img src="${_adminEsc(mPhoto)}" alt="${_adminEsc(m.title)}" style="width: 48px; height: 48px; object-fit: cover; border-radius: 6px; flex-shrink: 0;">
        <div style="flex: 1; min-width: 0;">
          <div style="font-size: 0.85rem; font-weight: 800; color: var(--text-main); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${_adminEsc(m.title)}</div>
          <div style="font-size: 0.72rem; color: var(--secondary); font-weight: 600;">${_adminEsc(m.player)} • ${_adminEsc(m.team)}</div>
          <span style="font-size: 0.65rem; background: rgba(0,0,0,0.08); padding: 1px 6px; border-radius: 4px; color: var(--text-muted); font-weight: 700;">${_adminEsc(m.tag || 'NEW')}</span>
        </div>
        <div style="display: flex; gap: 6px; flex-shrink: 0;">
          <button type="button" class="btn btn-outline btn-sm" data-admin-action="edit-moment" data-moment-id="${mIdEsc}" style="font-size: 0.7rem; padding: 2px 7px;">Edit</button>
          <button type="button" class="btn btn-outline btn-sm" data-admin-action="delete-moment" data-moment-id="${mIdEsc}" style="color: #ef4444; font-size: 0.7rem; padding: 2px 7px;">Hapus</button>
        </div>
      </div>
    `;
    }).join("");
  },

  // ==========================================
  // DEMO SIMULATION & RESET (PRESENTASI YAYASAN & PANITIA)
  // ==========================================
  async resetAllData() {
    await this.resetDemo();
  },

  async resetDemo() {
    if (!this.isAuthenticated) {
      this.openLoginModal();
      app.showToast("🔒 Akses ditolak. Silakan login Mode Panitia.");
      return;
    }
    if (confirm("Reset seluruh data turnamen ke kondisi awal siap simulasi ulang?\n\nSemua skor, pencetak gol, dan kartu akan dikosongkan baik di HP/Laptop ini maupun di database Supabase Cloud agar seluruh penonton yang memiliki link langsung terupdate dari awal.")) {
      app.store.resetData();
      app.renderHeader();
      app.renderCurrentView();
      if (app && typeof app.updateHeroLiveBadge === 'function') {
        app.updateHeroLiveBadge();
      }
      app.showToast("Mengosongkan & menyinkronkan data ke Supabase Cloud...");
      if (window.SupabaseService) {
        try {
          await window.SupabaseService.syncAllData(app.store.data);
          app.showToast("Semua data turnamen bersih & tersinkronisasi ke Cloud!");
        } catch (e) {
          app.showToast("Data lokal bersih. Sinkronisasi Cloud sedang berjalan.");
        }
      } else {
        app.showToast("Data turnamen berhasil di-reset ke kondisi awal!");
      }
      const modal = document.getElementById("adminDashboardModal");
      if (modal) modal.classList.remove("active");
    }
  },

  async runDemoSimulation(scenario) {
    if (!this.isAuthenticated) {
      this.openLoginModal();
      return;
    }

    if (scenario === 'finish_groups') {
      // 1. Finish M20
      const m20 = app.store.data.matches.find(m => m.id === "M20");
      if (m20) {
        m20.status = "finished";
        m20.homeScore = 3;
        m20.awayScore = 2;
        delete m20.homeScoreLive;
        delete m20.awayScoreLive;
      }

      // 2. Finish all upcoming group stage matches
      const groupMatches = app.store.data.matches.filter(m => m.stage === "group" && m.status !== "finished");
      const sampleScores = [
        { h: 3, a: 1 }, { h: 2, a: 0 }, { h: 4, a: 2 }, { h: 1, a: 1 },
        { h: 2, a: 3 }, { h: 3, a: 2 }, { h: 0, a: 2 }, { h: 4, a: 1 },
        { h: 2, a: 2 }, { h: 3, a: 0 }, { h: 1, a: 2 }, { h: 2, a: 1 }
      ];

      groupMatches.forEach((m, idx) => {
        const sc = sampleScores[idx % sampleScores.length];
        m.status = "finished";
        m.homeScore = sc.h;
        m.awayScore = sc.a;
        delete m.homeScoreLive;
        delete m.awayScoreLive;
        if (!m.scorers || m.scorers.length === 0) {
          const homeTeam = app.store.getTeam(m.homeId);
          const awayTeam = app.store.getTeam(m.awayId);
          m.scorers = [];
          if (homeTeam && homeTeam.players && homeTeam.players.length > 3) {
            for (let g = 0; g < sc.h; g++) {
              const p = homeTeam.players[(g + 2) % homeTeam.players.length];
              m.scorers.push({ team: m.homeId, player: p.name, minute: `${(g + 1) * 7}'` });
              p.goals = (p.goals || 0) + 1;
            }
          }
          if (awayTeam && awayTeam.players && awayTeam.players.length > 3) {
            for (let g = 0; g < sc.a; g++) {
              const p = awayTeam.players[(g + 3) % awayTeam.players.length];
              m.scorers.push({ team: m.awayId, player: p.name, minute: `${(g + 1) * 9}'` });
              p.goals = (p.goals || 0) + 1;
            }
          }
        }
      });

      app.store.saveData();
      app.store.syncKnockoutFromStandings();
      app.renderCurrentView();
      if (app && typeof app.updateHeroLiveBadge === 'function') {
        app.updateHeroLiveBadge();
      }
      if (window.SupabaseService) {
        app.showToast("Menyinkronkan seluruh hasil grup ke Cloud...");
        window.SupabaseService.syncAllData(app.store.data).then(() => {
          app.showToast("Hasil grup tersimpan ke Cloud! Semua penonton terupdate.");
        });
      }
      app.switchTab("standings");
      const modal = document.getElementById("adminDashboardModal");
      if (modal) modal.classList.remove("active");
      app.showToast("⚡ Seluruh Laga Grup Tuntas! Bagan 8 Besar Otomatis Terisi Lengkap.");
      return;
    }

    if (scenario === 'finish_knockout') {
      // First ensure group stage is finished
      await this.runDemoSimulation('finish_groups');

      // Helper to finish match with score
      const finishMatch = (mId, hScore, aScore, defaultHome, defaultAway) => {
        const m = app.store.data.matches.find(x => x.id === mId);
        if (!m) return;
        if (!m.homeId && defaultHome) m.homeId = defaultHome;
        if (!m.awayId && defaultAway) m.awayId = defaultAway;
        m.status = "finished";
        m.homeScore = hScore;
        m.awayScore = aScore;
        const homeTeam = app.store.getTeam(m.homeId);
        const awayTeam = app.store.getTeam(m.awayId);
        m.scorers = [];
        if (homeTeam && homeTeam.players) {
          for (let g = 0; g < hScore; g++) {
            const p = homeTeam.players[(g + 2) % homeTeam.players.length];
            m.scorers.push({ team: m.homeId, player: p.name, minute: `${(g + 1) * 8}'` });
            p.goals = (p.goals || 0) + 1;
          }
        }
        if (awayTeam && awayTeam.players) {
          for (let g = 0; g < aScore; g++) {
            const p = awayTeam.players[(g + 3) % awayTeam.players.length];
            m.scorers.push({ team: m.awayId, player: p.name, minute: `${(g + 1) * 11}'` });
            p.goals = (p.goals || 0) + 1;
          }
        }
      };

      // 1. Finish QF SMP & SD
      finishMatch("QF1_SMP", 3, 2, "T01", "T06");
      finishMatch("QF2_SMP", 4, 1, "T09", "T14");
      finishMatch("QF3_SMP", 2, 3, "T05", "T02");
      finishMatch("QF4_SMP", 3, 1, "T13", "T10");

      finishMatch("QF1_SD", 3, 1, "T17", "T22");
      finishMatch("QF2_SD", 2, 0, "T25", "T30");
      finishMatch("QF3_SD", 1, 2, "T21", "T18");
      finishMatch("QF4_SD", 4, 2, "T32", "T26");

      app.store.syncKnockoutFromStandings();

      // 2. Finish SF SMP & SD (SF1: QF1 vs QF3, SF2: QF2 vs QF4)
      finishMatch("SF1_SMP", 3, 2, "T01", "T02");
      finishMatch("SF2_SMP", 1, 3, "T09", "T13");

      finishMatch("SF1_SD", 4, 3, "T17", "T18");
      finishMatch("SF2_SD", 2, 4, "T25", "T32");

      app.store.syncKnockoutFromStandings();

      // 3. Finish 3RD & FINAL
      finishMatch("3RD_SMP", 3, 1, "T02", "T09");
      finishMatch("FINAL_SMP", 2, 3, "T01", "T13");

      finishMatch("3RD_SD", 2, 0, "T18", "T25");
      finishMatch("FINAL_SD", 3, 4, "T17", "T32");

      app.store.saveData();
      app.store.syncKnockoutFromStandings();
      app.renderCurrentView();
      if (app && typeof app.updateHeroLiveBadge === 'function') {
        app.updateHeroLiveBadge();
      }
      if (window.SupabaseService) {
        app.showToast("Menyinkronkan babak gugur ke Cloud...");
        window.SupabaseService.syncAllData(app.store.data).then(() => {
          app.showToast("Babak gugur tersimpan ke Cloud! Semua penonton terupdate.");
        });
      }
      app.switchTab("bracket");
      const modal = document.getElementById("adminDashboardModal");
      if (modal) modal.classList.remove("active");
      app.showToast("🏆 Turnamen Tuntas! Juara 1, 2, 3 & Top Skor Telah Ditetapkan.");
    }
  },

  // ==========================================
  // BATCH UPLOAD 1 FOLDER TIM & PEMAIN OTOMATIS
  // ==========================================
  batchParsedTeams: [],

  // On-demand loader for heavy batch upload libraries (SheetJS XLSX + JSZip)
  // Keeps initial visitor bundle lightweight and saves ~222KB transfer and ~500ms CPU execution time!
  async loadBatchLibraries() {
    if (typeof XLSX !== "undefined" && typeof JSZip !== "undefined") return true;
    if (this._batchLibsPromise) return this._batchLibsPromise;

    this._batchLibsPromise = new Promise((resolve) => {
      let pending = 0;
      const onLoadOne = () => {
        pending--;
        if (pending <= 0) resolve(true);
      };

      if (typeof JSZip === "undefined") {
        pending++;
        const s1 = document.createElement("script");
        s1.src = "/vendor/jszip-3.10.1.min.js";
        s1.integrity = "sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG";
        s1.crossOrigin = "anonymous";
        s1.async = true;
        s1.onload = onLoadOne;
        s1.onerror = onLoadOne;
        document.head.appendChild(s1);
      }

      if (typeof XLSX === "undefined") {
        pending++;
        const s2 = document.createElement("script");
        s2.src = "/vendor/xlsx-0.20.3.full.min.js";
        s2.integrity = "sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT";
        s2.crossOrigin = "anonymous";
        s2.async = true;
        s2.onload = onLoadOne;
        s2.onerror = onLoadOne;
        document.head.appendChild(s2);
      }

      if (pending === 0) resolve(true);
    });

    return this._batchLibsPromise;
  },

  openBatchUploadModal() {
    this.loadBatchLibraries();
    const modal = document.getElementById("modalBatchUploadTeams");
    if (!modal) return;

    // Cek apakah masih ada draft / antrian folder tim yang belum disimpan agar TIDAK hilang!
    let hasExistingDraft = this.batchParsedTeams && this.batchParsedTeams.length > 0;
    if (!hasExistingDraft) {
      try {
        const rawDraft = localStorage.getItem(this.DRAFT_BATCH_KEY);
        if (rawDraft) {
          const parsed = JSON.parse(rawDraft);
          if (parsed && Array.isArray(parsed.teams) && parsed.teams.length > 0) {
            this.batchParsedTeams = parsed.teams;
            const pasteInput = document.getElementById("batchTextPasteInput");
            if (pasteInput && parsed.pasteText) pasteInput.value = parsed.pasteText;
            hasExistingDraft = true;
          }
        }
      } catch (_) { }
    }

    if (hasExistingDraft) {
      this.renderBatchUploadPreview();
      const btnSave = document.getElementById("btnBatchSaveTeams");
      if (btnSave) btnSave.style.display = "inline-flex";
      const statusEl = document.getElementById("batchUploadStatus");
      if (statusEl) {
        statusEl.style.display = "block";
        statusEl.innerHTML = `<div style="background:#ecfdf5; border:1px solid #10b981; color:#065f46; padding:10px 12px; border-radius:8px; font-size:0.8rem; font-weight:700;">🛡️ Data antrian folder sebelumnya (${this.batchParsedTeams.length} tim) masih tersimpan aman! Anda bisa langsung melanjutkan tanpa mengulang dari awal.</div>`;
      }
    } else {
      this.batchParsedTeams = [];
      this.resetBatchUploadUI();
    }

    modal.classList.add("active");
    try { history.pushState({ tab: app.currentTab, editing: true }, ""); } catch (_) { }
  },

  closeBatchUploadModal(force = false) {
    const modal = document.getElementById("modalBatchUploadTeams");
    if (!modal) return;
    const pasteVal = (document.getElementById("batchTextPasteInput")?.value || "").trim();
    if (!force && ((this.batchParsedTeams && this.batchParsedTeams.length > 0) || pasteVal.length > 0)) {
      const ok = confirm("⚠️ Data berkas / folder tim yang sedang Anda isi BELUM DISIMPAN ke turnamen.\n\nApakah Anda yakin ingin keluar dan mengosongkan antrian ini?\n(Klik Cancel untuk tetap melanjutkan pengisian)");
      if (!ok) return;
    }
    this.clearBatchUploadDraft();
    this.resetBatchUploadUI();
    modal.classList.remove("active");
    if (!document.querySelector(".modal-overlay.active")) {
      document.body.classList.remove("modal-open");
    }
  },

  resetBatchUploadUI() {
    this.batchParsedTeams = [];
    const statusEl = document.getElementById("batchUploadStatus");
    if (statusEl) {
      statusEl.style.display = "none";
      statusEl.innerHTML = "";
    }
    const previewEl = document.getElementById("batchUploadPreviewContainer");
    if (previewEl) {
      previewEl.style.display = "none";
      previewEl.innerHTML = "";
    }
    const btnSave = document.getElementById("btnBatchSaveTeams");
    if (btnSave) btnSave.style.display = "none";
    const dropzone = document.getElementById("batchUploadDropzone");
    if (dropzone) dropzone.style.display = "block";
    const folderInput = document.getElementById("batchFolderInput");
    if (folderInput) folderInput.value = "";
    const filesDirectInput = document.getElementById("batchFilesDirectInput");
    if (filesDirectInput) filesDirectInput.value = "";
    const zipInput = document.getElementById("batchZipInput");
    if (zipInput) zipInput.value = "";
  },

  // Compress image cleanly (defaults to crisp WebP q=0.92 with alpha support and JPEG fallback)
  async compressImageToDataUrl(fileOrBlob, maxDim = 512, quality = 0.92, preferredMime = "image/webp") {
    if (!fileOrBlob) return "";
    return new Promise((resolve) => {
      const processImage = (src) => {
        if (!src) return resolve("");
        const img = new Image();
        img.onload = () => {
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w > h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, w);
          canvas.height = Math.max(1, h);
          const ctx = canvas.getContext("2d");
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(img, 0, 0, w, h);
          let out = canvas.toDataURL(preferredMime, quality);
          if (!out || !out.startsWith("data:" + preferredMime)) {
            out = canvas.toDataURL("image/jpeg", Math.min(0.92, quality));
          }
          resolve(out);
        };
        img.onerror = () => {
          if (typeof src === 'string' && src.length < 250000) {
            resolve(src);
          } else {
            resolve("");
          }
        };
        img.src = src;
      };

      if (typeof fileOrBlob === 'string') {
        processImage(fileOrBlob);
      } else {
        const reader = new FileReader();
        reader.onload = (e) => processImage(e.target ? e.target.result : "");
        reader.onerror = () => resolve("");
        reader.readAsDataURL(fileOrBlob);
      }
    });
  },

  // Smart fuzzy match folder or text name to registered teams
  findBestMatchingTeam(folderName) {
    const teams = (app.store && app.store.data && app.store.data.teams) || [];
    if (!folderName) return null;
    const clean = folderName.trim().toLowerCase();

    // 1. Exact match by name or shortName
    let match = teams.find(t => t.name.toLowerCase() === clean || (t.shortName && t.shortName.toLowerCase() === clean));
    if (match) return match;

    // 2. Clean prefixes (SMP, SMPN, SMPIT, SD, SDN, SDIT, Pesantren, MTs, MI)
    const normalize = (str) => str.toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .replace(/^(smpn|smpit|smp|sdn|sdit|sd|pesantren|mts|mi|ponpes|mahad|sekolah)/g, "");

    const cleanNorm = normalize(clean);
    if (cleanNorm.length >= 3) {
      match = teams.find(t => {
        const tNorm = normalize(t.name);
        return tNorm === cleanNorm || tNorm.includes(cleanNorm) || cleanNorm.includes(tNorm);
      });
      if (match) return match;
    }

    // 3. Substring matching
    match = teams.find(t => {
      const tLow = t.name.toLowerCase();
      return clean.includes(tLow) || tLow.includes(clean);
    });
    if (match) return match;

    // 4. Token-based overlap
    const tokens = clean.split(/[\s\-_\/]+/).filter(tok => tok.length > 2 && !["smp", "sd", "dan", "cup", "fc", "maros", "tim"].includes(tok));
    if (tokens.length > 0) {
      match = teams.find(t => {
        const tLow = t.name.toLowerCase();
        return tokens.some(tok => tLow.includes(tok));
      });
      if (match) return match;
    }

    return null;
  },

  // Extract cleanest team folder name from relative file path
  extractTeamFolderFromPath(fullPath) {
    if (!fullPath) return null;
    const parts = fullPath.replace(/\\/g, "/").split("/").filter(Boolean);
    if (parts.length <= 1) return null;
    const dirParts = parts.slice(0, parts.length - 1);
    const generic = /^(?:berkas|data|upload|uploads|turnamen|acc|acc2026|futsal|dokumen|document|documents|file|files|pendaftaran|peserta|new\s*folder|folder)$/i;
    const meaningful = dirParts.filter(p => !generic.test(p.trim()));
    if (meaningful.length > 0) {
      return meaningful[meaningful.length - 1].trim();
    }
    return dirParts[dirParts.length - 1].trim();
  },

  // Parse Excel Files (.xlsx, .xls) using SheetJS
  async parseExcelFile(fileOrBuffer) {
    if (typeof XLSX === "undefined") {
      await this.loadBatchLibraries();
    }
    if (typeof XLSX === "undefined") {
      console.warn("SheetJS library is not loaded.");
      return [];
    }
    try {
      let arrayBuffer = null;
      if (fileOrBuffer instanceof ArrayBuffer) {
        arrayBuffer = fileOrBuffer;
      } else if (fileOrBuffer && typeof fileOrBuffer.arrayBuffer === "function") {
        arrayBuffer = await fileOrBuffer.arrayBuffer();
      }
      if (!arrayBuffer) return [];
      const data = new Uint8Array(arrayBuffer);
      const workbook = XLSX.read(data, { type: "array" });
      const parsedTeams = [];

      for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) continue;
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
        if (!rows || rows.length === 0) continue;

        const extracted = this.extractTeamsFromExcelRows(rows, sheetName);
        if (extracted && extracted.length > 0) {
          parsedTeams.push(...extracted);
        }
      }
      return parsedTeams;
    } catch (e) {
      console.warn("Excel parse error:", e);
      return [];
    }
  },

  // Extract team metadata and player rows from 2D Excel sheet array
  extractTeamsFromExcelRows(rows, sheetName = "") {
    let headerRowIdx = -1;
    let colTeam = -1;
    let colName = -1;
    let colNo = -1;
    let colPos = -1;

    for (let r = 0; r < Math.min(rows.length, 12); r++) {
      const row = rows[r];
      if (!Array.isArray(row)) continue;
      for (let c = 0; c < row.length; c++) {
        const val = String(row[c] || "").trim().toLowerCase();
        if (/^(?:tim|sekolah|klub|club|nama\s*tim|nama\s*sekolah|team)$/i.test(val)) colTeam = c;
        if (/^(?:nama|nama\s*pemain|nama\s*lengkap|player|name)$/i.test(val)) colName = c;
        if (/^(?:no|nomor|no\.?\s*punggung|punggung|jersey|#)$/i.test(val)) colNo = c;
        if (/^(?:posisi|position|pos)$/i.test(val)) colPos = c;
      }
      if (colName !== -1 || (colNo !== -1 && colPos !== -1)) {
        headerRowIdx = r;
        break;
      }
    }

    let metaTeam = "";
    let metaCoach = "";
    let metaPhone = "";
    let metaManager = "";
    let metaJersey = "";
    const phoneRegex = /(?:\+62|62|08)[\d\-\s]{8,15}/;

    for (let r = 0; r < rows.length; r++) {
      const rowStr = (rows[r] || []).join(" ");
      if (/^(?:nama\s*tim|sekolah|tim)\s*[\:\=]/i.test(rowStr)) {
        const m = rowStr.match(/(?:nama\s*tim|sekolah|tim)\s*[\:\=]\s*([^,\n\|]+)/i);
        if (m && !metaTeam) metaTeam = m[1].trim();
      }
      if (/pelatih|coach/i.test(rowStr)) {
        const mPhone = rowStr.match(phoneRegex);
        if (mPhone && !metaPhone) metaPhone = mPhone[0].replace(/[\-\s]/g, "");
        const m = rowStr.match(/(?:pelatih|coach|head\s*coach)\s*[\:\=]\s*([^,\n\(\d]+)/i);
        if (m && !metaCoach) metaCoach = m[1].trim();
      }
      if (/manajer|manager/i.test(rowStr)) {
        const m = rowStr.match(/(?:manajer|manager)\s*[\:\=]\s*([^,\n\(\d]+)/i);
        if (m && !metaManager) metaManager = m[1].trim();
      }
      if (/kostum|jersey|seragam/i.test(rowStr)) {
        const m = rowStr.match(/(?:kostum|jersey|seragam)\s*[\:\=]\s*([^,\n\|]+)/i);
        if (m && !metaJersey) metaJersey = m[1].trim();
      }
    }

    const defaultTeamName = metaTeam || (sheetName && !/^sheet\d+$/i.test(sheetName) ? sheetName : "Tim Turnamen");
    const teamGroups = {};

    const startRow = headerRowIdx !== -1 ? headerRowIdx + 1 : 0;
    for (let r = startRow; r < rows.length; r++) {
      const row = rows[r];
      if (!Array.isArray(row) || row.every(c => !String(c).trim())) continue;

      let tName = defaultTeamName;
      if (colTeam !== -1 && row[colTeam]) {
        const candidate = String(row[colTeam]).trim();
        if (candidate && !/^(?:tim|sekolah|klub)$/i.test(candidate)) {
          tName = candidate;
        }
      }

      let pName = colName !== -1 ? String(row[colName]).trim() : "";
      let pNo = colNo !== -1 && row[colNo] !== "" ? parseInt(row[colNo], 10) : null;
      let pPos = colPos !== -1 ? String(row[colPos]).trim() : "";

      if (!pName) {
        for (let c = 0; c < row.length; c++) {
          const val = String(row[c]).trim();
          if (!val) continue;
          if (!pNo && /^\d{1,2}$/.test(val)) {
            pNo = parseInt(val, 10);
            continue;
          }
          if (!pPos && /^(?:gk|kiper|anchor|bek|flank|sayap|pivot|striker)$/i.test(val)) {
            pPos = val;
            continue;
          }
          if (!pName && val.length >= 2 && val.length <= 40 && !/^(?:no|nomor|nama|posisi|tim|sekolah)$/i.test(val)) {
            pName = val;
          }
        }
      }

      if (!pName || /^(?:nama|pemain|player|total|subtotal|daftar)$/i.test(pName)) continue;

      let normPos = "Flank";
      if (/kiper|gk|goalie/i.test(pPos)) normPos = "Kiper";
      else if (/anchor|bek|def|cb/i.test(pPos)) normPos = "Anchor";
      else if (/pivot|striker|penyerang|fw/i.test(pPos)) normPos = "Pivot";
      else if (/flank|sayap|winger|mf/i.test(pPos)) normPos = "Flank";

      if (!teamGroups[tName]) {
        teamGroups[tName] = {
          teamName: tName,
          coach: metaCoach,
          phone: metaPhone,
          manager: metaManager,
          jerseyHome: metaJersey || "Hijau - Putih",
          jerseyAway: "Hitam - Emas",
          players: []
        };
      }

      const playerNo = (pNo && !isNaN(pNo)) ? pNo : (teamGroups[tName].players.length + 1);
      teamGroups[tName].players.push({
        no: playerNo,
        name: pName,
        pos: normPos,
        goals: 0,
        yc: 0,
        rc: 0,
        photo: ""
      });
    }

    return Object.values(teamGroups);
  },

  // Parse Microsoft Word (.docx) files using JSZip
  async parseDocxFile(fileOrBuffer) {
    if (typeof JSZip === "undefined") {
      await this.loadBatchLibraries();
    }
    if (typeof JSZip === "undefined") return "";
    try {
      const zip = await JSZip.loadAsync(fileOrBuffer);
      const docXml = await zip.file("word/document.xml")?.async("string");
      if (!docXml) return "";

      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(docXml, "application/xml");
      const lines = [];

      // Extract tables
      const tables = xmlDoc.getElementsByTagName("w:tbl");
      for (let t = 0; t < tables.length; t++) {
        const rows = tables[t].getElementsByTagName("w:tr");
        for (let r = 0; r < rows.length; r++) {
          const cells = rows[r].getElementsByTagName("w:tc");
          const cellTexts = [];
          for (let c = 0; c < cells.length; c++) {
            const texts = cells[c].getElementsByTagName("w:t");
            let cellStr = "";
            for (let k = 0; k < texts.length; k++) cellStr += texts[k].textContent;
            cellTexts.push(cellStr.trim());
          }
          if (cellTexts.some(Boolean)) lines.push(cellTexts.join(" | "));
        }
      }

      // Extract paragraphs
      const paragraphs = xmlDoc.getElementsByTagName("w:p");
      for (let p = 0; p < paragraphs.length; p++) {
        const texts = paragraphs[p].getElementsByTagName("w:t");
        let line = "";
        for (let k = 0; k < texts.length; k++) line += texts[k].textContent;
        if (line.trim()) lines.push(line.trim());
      }

      return lines.join("\n");
    } catch (e) {
      console.warn("DOCX parse error:", e);
      return "";
    }
  },

  // Ultra-smart Text / Document / WhatsApp Roster Parser
  parseTeamTextFile(content, fallbackTeamName = "") {
    if (!content) return [];
    const lines = content.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const phoneRegex = /(?:\+62|62|08)[\d\-\s]{8,15}/;

    const teams = [];
    let currentTeam = {
      teamName: fallbackTeamName || "",
      coach: "",
      phone: "",
      manager: "",
      jerseyHome: "",
      jerseyAway: "",
      players: []
    };

    const flushTeam = () => {
      if (currentTeam.players.length > 0 || currentTeam.coach || currentTeam.teamName) {
        if (!currentTeam.teamName) currentTeam.teamName = fallbackTeamName || "Tim Turnamen";
        teams.push(JSON.parse(JSON.stringify(currentTeam)));
      }
      currentTeam = {
        teamName: "",
        coach: "",
        phone: "",
        manager: "",
        jerseyHome: "",
        jerseyAway: "",
        players: []
      };
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Multi-team detection: line starting with TIM:, SEKOLAH:, or KLUB:
      if (/^(?:nama\s*tim|nama\s*sekolah|nama\s*klub|tim|sekolah)\s*[\:\=]/i.test(line)) {
        const val = line.replace(/^(?:nama\s*tim|nama\s*sekolah|nama\s*klub|tim|sekolah)\s*[\:\=]+/i, "").trim();
        if (currentTeam.players.length > 0) {
          flushTeam();
        }
        currentTeam.teamName = val;
        continue;
      }

      // Check registered team match on standalone title line
      const registeredMatch = this.findBestMatchingTeam(line);
      if (registeredMatch && registeredMatch.name.toLowerCase() === line.toLowerCase()) {
        if (currentTeam.players.length > 0) {
          flushTeam();
        }
        currentTeam.teamName = registeredMatch.name;
        continue;
      }

      // Coach detection
      if (/^(?:pelatih|coach|head\s*coach|pelatih\s*kepala)\b/i.test(line) || /pelatih\s*[\:\=]/i.test(line) || /coach\s*[\:\=]/i.test(line)) {
        const mPhone = line.match(phoneRegex);
        if (mPhone) currentTeam.phone = mPhone[0].replace(/[\-\s]/g, "");
        const namePart = line
          .replace(/^(?:pelatih|coach|head\s*coach|pelatih\s*kepala)[\s\:\=\-]+/i, "")
          .replace(phoneRegex, "")
          .replace(/[\(\)\[\]]/g, "")
          .trim();
        if (namePart) currentTeam.coach = namePart;
        continue;
      }

      // Manager detection
      if (/^(?:manager|manajer|ofisial|official|ketua\s*tim)\b/i.test(line) || /manajer\s*[\:\=]/i.test(line) || /manager\s*[\:\=]/i.test(line)) {
        const mPhone = line.match(phoneRegex);
        if (mPhone && !currentTeam.phone) currentTeam.phone = mPhone[0].replace(/[\-\s]/g, "");
        const namePart = line
          .replace(/^(?:manager|manajer|ofisial|official|ketua\s*tim)[\s\:\=\-]+/i, "")
          .replace(phoneRegex, "")
          .replace(/[\(\)\[\]]/g, "")
          .trim();
        if (namePart) currentTeam.manager = namePart;
        continue;
      }

      // Standalone phone detection
      if (/^(?:no\.?\s*hp|wa|whatsapp|telepon|kontak)\s*[\:\=\-]/i.test(line)) {
        const mPhone = line.match(phoneRegex);
        if (mPhone) currentTeam.phone = mPhone[0].replace(/[\-\s]/g, "");
        continue;
      }

      // Jersey detection
      if (/^(?:jersey|kostum|seragam|baju)\b/i.test(line)) {
        const val = line.replace(/^(?:jersey|kostum|seragam|baju)[\s\:\=\-]+/i, "").trim();
        if (val) currentTeam.jerseyHome = val;
        continue;
      }

      // Skip generic headers
      if (/^(?:daftar|list|nama|skuad|pemain|roster|formulir|biodata|tanda\s*tangan|no\s*urut|ttd|al-fayyadh)\b/i.test(line) && line.length < 35 && !/\d{2,}/.test(line)) {
        continue;
      }

      // Position check
      let pos = "Flank";
      if (/\b(?:gk|kiper|goalie|penjaga\s*gawang|keeper)\b/i.test(line)) pos = "Kiper";
      else if (/\b(?:anchor|bek|def|defender|bertahan|cb|belakang)\b/i.test(line)) pos = "Anchor";
      else if (/\b(?:pivot|striker|penyerang|fw|ujung\s*tombak|depan)\b/i.test(line)) pos = "Pivot";
      else if (/\b(?:flank|sayap|winger|gelandang|mf|tengah)\b/i.test(line)) pos = "Flank";

      // Number check
      let pNo = null;
      const numMatch = line.match(/^(?:no\.?\s*)?(\d{1,2})[\.\s\)\-\|\,\:]/i) ||
        line.match(/#(\d{1,2})\b/) ||
        line.match(/[\(\[\,\-\|]\s*(?:no\.?\s*)?(\d{1,2})\s*[\)\]\,\-\|]?$/i) ||
        line.match(/\b(?:no\.?\s*)(\d{1,2})\b/i);
      if (numMatch) {
        pNo = parseInt(numMatch[1], 10);
      }

      // Clean name
      let pName = line
        .replace(/^(?:no\.?\s*)?\d{1,2}[\.\s\)\-\|\,\:]+/i, "")
        .replace(/#\d{1,2}/g, "")
        .replace(/\b(?:gk|kiper|goalie|penjaga\s*gawang|keeper|anchor|bek|def|defender|bertahan|cb|belakang|pivot|striker|penyerang|fw|flank|sayap|winger|gelandang|mf|tengah)\b/gi, "")
        .replace(/[\(\)\[\]\|\,\:\-\t]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      if (pName && !/^\d+$/.test(pName) && pName.length >= 2 && pName.length <= 45) {
        if (!pNo) {
          pNo = currentTeam.players.length + 1;
          if (pNo === 1 && pos === "Flank") pos = "Kiper";
        }
        currentTeam.players.push({
          no: pNo,
          name: pName,
          pos: pos,
          goals: 0,
          yc: 0,
          rc: 0,
          photo: ""
        });
      }
    }

    if (currentTeam.players.length > 0 || currentTeam.coach || currentTeam.teamName) {
      flushTeam();
    }

    return teams;
  },

  // Main processing pipeline from raw files
  async processBatchFiles(rawFiles) {
    if (!rawFiles || rawFiles.length === 0) return;
    const statusEl = document.getElementById("batchUploadStatus");
    if (statusEl) {
      statusEl.style.display = "block";
      statusEl.innerHTML = `
        <div style="display:flex; align-items:center; gap:10px; color:#0284c7; font-weight:700;">
          <span class="pulse-dot" style="background:#0284c7;"></span>
          <span>Sedang membaca dan mengekstrak ${rawFiles.length} berkas (Excel, Word, Teks, & Foto)...</span>
        </div>
      `;
    }

    const excelFiles = rawFiles.filter(f => /\.(xlsx|xls)$/i.test(f.name));
    const docxFiles = rawFiles.filter(f => /\.(docx)$/i.test(f.name));
    const textFiles = rawFiles.filter(f => /\.(txt|csv|tsv|json)$/i.test(f.name));
    const imgFiles = rawFiles.filter(f => /\.(jpg|jpeg|png|webp|gif)$/i.test(f.name));

    const teamsMap = {};

    const registerTeamData = (teamObj) => {
      if (!teamObj || !teamObj.teamName) return;
      const key = teamObj.teamName.trim();
      if (!teamsMap[key]) {
        const matched = admin.findBestMatchingTeam(key);
        teamsMap[key] = {
          folderName: key,
          matchedTeamId: matched ? matched.id : "",
          teamName: matched ? matched.name : key,
          shortName: matched ? matched.shortName : key.substring(0, 10).toUpperCase(),
          category: matched ? matched.category : (/sd\b/i.test(key) ? "SD" : "SMP"),
          group: matched ? matched.group : "A",
          badgeColor: matched ? matched.badgeColor : "#0284c7",
          city: matched ? matched.city : "Maros",
          coach: teamObj.coach || (matched && matched.official && matched.official.coach) || "",
          phone: teamObj.phone || (matched && matched.official && matched.official.phone) || "",
          manager: teamObj.manager || (matched && matched.official && matched.official.manager) || "",
          coachPhoto: teamObj.coachPhoto || (matched && matched.official && matched.official.coachPhoto) || "",
          managerPhoto: teamObj.managerPhoto || (matched && matched.official && matched.official.managerPhoto) || "",
          jerseyHome: teamObj.jerseyHome || (matched && matched.official && matched.official.jerseyHome) || "Hijau - Putih",
          jerseyAway: teamObj.jerseyAway || (matched && matched.official && matched.official.jerseyAway) || "Hitam - Emas",
          logo: teamObj.logo || (matched && matched.logo) || "",
          players: teamObj.players && teamObj.players.length > 0 ? teamObj.players : (matched && matched.players ? JSON.parse(JSON.stringify(matched.players)) : []),
          rawFilesCount: 1
        };
      } else {
        if (teamObj.coach && !teamsMap[key].coach) teamsMap[key].coach = teamObj.coach;
        if (teamObj.phone && !teamsMap[key].phone) teamsMap[key].phone = teamObj.phone;
        if (teamObj.manager && !teamsMap[key].manager) teamsMap[key].manager = teamObj.manager;
        if (teamObj.jerseyHome && !teamsMap[key].jerseyHome) teamsMap[key].jerseyHome = teamObj.jerseyHome;
        if (teamObj.players && teamObj.players.length > 0) {
          teamsMap[key].players = teamObj.players;
        }
      }
    };

    // 1. Process Excel files
    for (const ef of excelFiles) {
      try {
        const ab = ef.readArrayBuffer ? await ef.readArrayBuffer() : (ef.file && ef.file.arrayBuffer ? await ef.file.arrayBuffer() : null);
        if (ab) {
          const parsed = await this.parseExcelFile(ab);
          parsed.forEach(t => registerTeamData(t));
        }
      } catch (e) {
        console.warn("Excel extraction notice:", e);
      }
    }

    // 2. Process DOCX files
    for (const df of docxFiles) {
      try {
        const ab = df.readArrayBuffer ? await df.readArrayBuffer() : (df.file && df.file.arrayBuffer ? await df.file.arrayBuffer() : null);
        if (ab) {
          const txt = await this.parseDocxFile(ab);
          const fallbackName = df.name.replace(/\.docx$/i, "").replace(/^(?:data|berkas|formulir)[\s\-_]*/i, "");
          const parsed = this.parseTeamTextFile(txt, fallbackName);
          parsed.forEach(t => registerTeamData(t));
        }
      } catch (e) {
        console.warn("DOCX extraction notice:", e);
      }
    }

    // 3. Process Text / CSV files
    for (const tf of textFiles) {
      try {
        const txt = await tf.readText();
        const fallbackName = admin.extractTeamFolderFromPath(tf.path) || tf.name.replace(/\.[^.]+$/i, "").replace(/^(?:data|berkas|pemain)[\s\-_]*/i, "");
        const parsed = this.parseTeamTextFile(txt, fallbackName);
        parsed.forEach(t => registerTeamData(t));
      } catch (e) {
        console.warn("Text extraction notice:", e);
      }
    }

    // Group files by relative folder if any folders were detected
    for (const item of rawFiles) {
      const folder = admin.extractTeamFolderFromPath(item.path);
      if (folder) {
        if (!teamsMap[folder]) {
          const matched = admin.findBestMatchingTeam(folder);
          teamsMap[folder] = {
            folderName: folder,
            matchedTeamId: matched ? matched.id : "",
            teamName: matched ? matched.name : folder,
            shortName: matched ? matched.shortName : folder.substring(0, 10).toUpperCase(),
            category: matched ? matched.category : (/sd\b/i.test(folder) ? "SD" : "SMP"),
            group: matched ? matched.group : "A",
            badgeColor: matched ? matched.badgeColor : "#0284c7",
            city: matched ? matched.city : "Maros",
            coach: (matched && matched.official && matched.official.coach) || "",
            phone: (matched && matched.official && matched.official.phone) || "",
            manager: (matched && matched.official && matched.official.manager) || "",
            coachPhoto: (matched && matched.official && matched.official.coachPhoto) || "",
            managerPhoto: (matched && matched.official && matched.official.managerPhoto) || "",
            jerseyHome: (matched && matched.official && matched.official.jerseyHome) || "Hijau - Putih",
            jerseyAway: (matched && matched.official && matched.official.jerseyAway) || "Hitam - Emas",
            logo: (matched && matched.logo) || "",
            players: matched && matched.players ? JSON.parse(JSON.stringify(matched.players)) : [],
            rawFilesCount: 0
          };
        }
        teamsMap[folder].rawFilesCount++;
      }
    }

    // If still no teams, create 1 team entry from first registered team or candidate
    if (Object.keys(teamsMap).length === 0) {
      let matchedCandidate = null;
      for (const f of rawFiles) {
        const m = admin.findBestMatchingTeam(f.name);
        if (m) { matchedCandidate = m; break; }
      }
      const initialTeam = matchedCandidate || (app.store && app.store.data && app.store.data.teams && app.store.data.teams[0]);
      const initialName = initialTeam ? initialTeam.name : "Tim Turnamen";
      registerTeamData({
        teamName: initialName,
        coach: initialTeam && initialTeam.official ? initialTeam.official.coach : "",
        phone: initialTeam && initialTeam.official ? initialTeam.official.phone : "",
        manager: initialTeam && initialTeam.official ? initialTeam.official.manager : "",
        players: initialTeam && initialTeam.players ? JSON.parse(JSON.stringify(initialTeam.players)) : []
      });
    }

    // 4. Attach image files to matching teams
    for (const imgF of imgFiles) {
      try {
        const dataUrl = await imgF.readDataUrl();
        const fNameLow = imgF.name.toLowerCase();
        const targetFolder = admin.extractTeamFolderFromPath(imgF.path);

        let targetTeam = targetFolder && teamsMap[targetFolder] ? teamsMap[targetFolder] : null;
        if (!targetTeam) {
          for (const key of Object.keys(teamsMap)) {
            const cleanKey = key.toLowerCase().replace(/[^a-z0-9]/g, "");
            if (cleanKey.length >= 3 && fNameLow.includes(cleanKey)) {
              targetTeam = teamsMap[key];
              break;
            }
          }
        }
        if (!targetTeam) {
          const keys = Object.keys(teamsMap);
          if (keys.length === 1) targetTeam = teamsMap[keys[0]];
        }
        if (!targetTeam) continue;

        // Coach photo
        if (/pelatih|coach|headcoach/i.test(fNameLow)) {
          targetTeam.coachPhoto = dataUrl;
          const mPhone = fNameLow.match(/(?:\+62|62|08)[\d]{8,13}/);
          if (mPhone && !targetTeam.phone) targetTeam.phone = mPhone[0];
          continue;
        }

        // Manager photo
        if (/manager|manajer|ofisial|official/i.test(fNameLow)) {
          targetTeam.managerPhoto = dataUrl;
          continue;
        }

        // Logo
        if (/logo|crest|lambang/i.test(fNameLow)) {
          targetTeam.logo = dataUrl;
          continue;
        }

        // Player photo matching
        const pNumMatch = fNameLow.match(/^(?:no\.?\s*)?(\d{1,2})[\b_\-\s\.]/i) || fNameLow.match(/[\b_\-\s](\d{1,2})\.(?:jpg|jpeg|png|webp)$/i);
        let assigned = false;
        if (pNumMatch) {
          const pNo = parseInt(pNumMatch[1], 10);
          const pObj = targetTeam.players.find(p => p.no === pNo);
          if (pObj) {
            pObj.photo = dataUrl;
            assigned = true;
          }
        }

        if (!assigned) {
          for (const p of targetTeam.players) {
            const cleanPName = p.name.toLowerCase().replace(/[^a-z0-9]/g, "");
            if (cleanPName.length >= 3 && fNameLow.includes(cleanPName)) {
              p.photo = dataUrl;
              assigned = true;
              break;
            }
          }
        }

        if (!assigned && targetTeam.players.length < 16) {
          const numPart = pNumMatch ? parseInt(pNumMatch[1], 10) : (targetTeam.players.length + 1);
          let namePart = imgF.name.replace(/\.[^/.]+$/, "").replace(/^\d+[\s\-_\.]+/, "").replace(/[\-_]/g, " ").trim();
          if (!namePart || /^(?:foto|img|image|pemain|player)$/i.test(namePart)) namePart = `Pemain #${numPart}`;
          targetTeam.players.push({
            no: numPart,
            name: namePart,
            pos: /gk|kiper/i.test(fNameLow) ? "Kiper" : (/pivot|striker/i.test(fNameLow) ? "Pivot" : (/bek|anchor/i.test(fNameLow) ? "Anchor" : "Flank")),
            goals: 0,
            yc: 0,
            rc: 0,
            photo: dataUrl
          });
        }
      } catch (e) {
        console.warn("Image file parse notice:", e);
      }
    }

    this.batchParsedTeams = Object.values(teamsMap);
    this.renderBatchUploadPreview();
  },

  // Render the interactive preview cards in the modal
  renderBatchUploadPreview() {
    const statusEl = document.getElementById("batchUploadStatus");
    const previewEl = document.getElementById("batchUploadPreviewContainer");
    const btnSave = document.getElementById("btnBatchSaveTeams");
    const dropzone = document.getElementById("batchUploadDropzone");
    const teams = (app.store && app.store.data && app.store.data.teams) || [];

    if (!previewEl) return;
    if (dropzone) dropzone.style.display = "none";
    previewEl.style.display = "flex";
    if (btnSave) btnSave.style.display = "inline-flex";

    const totalTeams = this.batchParsedTeams.length;
    let totalPlayers = 0;
    this.batchParsedTeams.forEach(t => totalPlayers += (t.players ? t.players.length : 0));

    if (statusEl) {
      statusEl.style.display = "block";
      statusEl.innerHTML = `
        <div style="background:#ecfdf5; border:1px solid #a7f3d0; border-radius:var(--radius-md); padding:10px 14px; color:#065f46; font-size:0.84rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <strong>✅ Berhasil Mengekstrak:</strong> Terdeteksi <strong>${totalTeams} Tim</strong> dan <strong>${totalPlayers} Pemain</strong>. Silakan periksa atau sesuaikan data di bawah ini sebelum disimpan:
          </div>
          <div style="display:flex; gap:6px;">
            <button type="button" class="btn btn-outline btn-sm" onclick="admin.addBatchTeamManual()" style="font-size:0.74rem; padding:3px 8px; color:#0284c7; border-color:#0284c7;">
              ➕ Tambah Tim
            </button>
            <button type="button" class="btn btn-outline btn-sm" onclick="admin.resetBatchUploadUI()" style="font-size:0.74rem; padding:3px 8px;">
              🔄 Ganti Berkas
            </button>
          </div>
        </div>
      `;
    }

    let html = "";
    this.batchParsedTeams.forEach((tData, idx) => {
      const isMatched = Boolean(tData.matchedTeamId);

      const teamOptionsHtml = teams.map(t => {
        const isSel = t.id === tData.matchedTeamId;
        return `<option value="${_adminEsc(t.id)}" ${isSel ? 'selected' : ''}>[${_adminEsc(t.category)}] ${_adminEsc(t.name)} (Grup ${_adminEsc(t.group || '-')})</option>`;
      }).join("");

      const playersTableRows = (tData.players || []).map((p, pIdx) => {
        const pPhotoSafe = p.photo ? _adminSafeImg(p.photo, '') : '';
        return `
        <tr>
          <td style="width:40px; text-align:center;">
            <div style="position:relative; display:inline-block; cursor:pointer;" data-admin-action="trigger-single-photo" data-idx="${idx}" data-pidx="${pIdx}" title="Klik untuk Ganti/Upload Foto Pemain">
              ${pPhotoSafe ? `<img src="${_adminEsc(pPhotoSafe)}" class="batch-player-thumb" alt="${_adminEsc(p.name)}">` : `<span style="display:inline-block; width:26px; height:26px; border-radius:50%; background:#e2e8f0; text-align:center; line-height:26px; font-size:0.7rem;">📷</span>`}
              <span style="position:absolute; bottom:-3px; right:-3px; background:#0284c7; color:#fff; font-size:0.55rem; border-radius:50%; width:12px; height:12px; display:flex; align-items:center; justify-content:center;">+</span>
            </div>
          </td>
          <td style="width:48px;">
            <input type="number" class="batch-player-input" value="${_adminEsc(p.no)}" style="width:42px; text-align:center; font-weight:800; color:#0284c7;" data-admin-change="batch-player-field" data-idx="${idx}" data-pidx="${pIdx}" data-field="no" min="1" max="99">
          </td>
          <td>
            <input type="text" class="batch-player-input" value="${_adminEsc(p.name)}" style="width:100%; font-weight:700;" data-admin-change="batch-player-field" data-idx="${idx}" data-pidx="${pIdx}" data-field="name" placeholder="Nama Lengkap Pemain">
          </td>
          <td style="width:90px;">
            <select class="batch-player-input" style="width:100%; font-weight:700;" data-admin-change="batch-player-field" data-idx="${idx}" data-pidx="${pIdx}" data-field="pos">
              <option value="Kiper" ${p.pos === 'Kiper' ? 'selected' : ''}>Kiper</option>
              <option value="Anchor" ${p.pos === 'Anchor' ? 'selected' : ''}>Anchor</option>
              <option value="Flank" ${p.pos === 'Flank' ? 'selected' : ''}>Flank</option>
              <option value="Pivot" ${p.pos === 'Pivot' ? 'selected' : ''}>Pivot</option>
            </select>
          </td>
          <td style="width:30px; text-align:center;">
            <button type="button" data-admin-action="remove-batch-player" data-idx="${idx}" data-pidx="${pIdx}" title="Hapus Pemain" style="background:none; border:none; cursor:pointer; color:#ef4444; font-size:0.85rem;">🗑️</button>
          </td>
        </tr>
      `;
      }).join("");

      const coachPhotoSafe = tData.coachPhoto ? _adminSafeImg(tData.coachPhoto, '') : '';
      const managerPhotoSafe = tData.managerPhoto ? _adminSafeImg(tData.managerPhoto, '') : '';

      html += `
        <div class="batch-team-card ${isMatched ? 'matched' : 'unmatched'}" id="batchTeamCard_${idx}">
          <div class="batch-team-header">
            <div>
              <span class="batch-team-title">📁 Tim: ${_adminEsc(tData.teamName || tData.folderName)}</span>
              <div style="margin-top: 4px; display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                <label style="font-size:0.74rem; font-weight:700; color:#475569;">Target Tim Turnamen:</label>
                <select class="form-select" style="font-size:0.75rem; padding:3px 8px; width:auto; max-width:260px;" data-admin-change="batch-team-mapping" data-idx="${idx}">
                  <option value="">➕ Tambah Sebagai Tim Baru</option>
                  ${teamOptionsHtml}
                </select>
              </div>
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
              <span class="batch-team-badge ${isMatched ? 'badge-matched' : 'badge-new'}">
                ${isMatched ? '✅ Terhubung ke Turnamen' : '⚠️ Tim Baru'}
              </span>
              <button type="button" data-admin-action="remove-batch-team" data-idx="${idx}" title="Hapus Tim Ini" style="background:none; border:none; cursor:pointer; color:#ef4444; font-size:0.85rem;">❌</button>
            </div>
          </div>

          <div class="batch-official-preview">
            <div class="batch-official-item">
              <div style="position:relative; cursor:pointer;" data-admin-action="trigger-coach-photo" data-idx="${idx}" title="Upload Foto Pelatih">
                ${coachPhotoSafe ? `<img src="${_adminEsc(coachPhotoSafe)}" class="batch-official-thumb" alt="Pelatih">` : `<span class="batch-official-thumb" style="display:inline-flex; align-items:center; justify-content:center; font-size:0.9rem;">👔</span>`}
                <span style="position:absolute; bottom:-3px; right:-3px; background:#0284c7; color:#fff; font-size:0.55rem; border-radius:50%; width:12px; height:12px; display:flex; align-items:center; justify-content:center;">+</span>
              </div>
              <div style="flex:1;">
                <div style="font-size:0.68rem; color:#64748b;">Pelatih (Coach):</div>
                <input type="text" class="batch-player-input" value="${_adminEsc(tData.coach || '')}" placeholder="Nama Pelatih" data-admin-change="batch-team-field" data-idx="${idx}" data-field="coach" style="width:100%;">
              </div>
            </div>

            <div class="batch-official-item">
              <div style="position:relative; cursor:pointer;" data-admin-action="trigger-manager-photo" data-idx="${idx}" title="Upload Foto Asisten Pelatih">
                ${managerPhotoSafe ? `<img src="${_adminEsc(managerPhotoSafe)}" class="batch-official-thumb" alt="Asisten Pelatih">` : `<span class="batch-official-thumb" style="display:inline-flex; align-items:center; justify-content:center; font-size:0.9rem;">💼</span>`}
                <span style="position:absolute; bottom:-3px; right:-3px; background:#0284c7; color:#fff; font-size:0.55rem; border-radius:50%; width:12px; height:12px; display:flex; align-items:center; justify-content:center;">+</span>
              </div>
              <div style="flex:1;">
                <div style="font-size:0.68rem; color:#64748b;">Asisten Pelatih & Kostum:</div>
                <input type="text" class="batch-player-input" value="${_adminEsc(tData.manager || '')}" placeholder="Nama Asisten Pelatih" data-admin-change="batch-team-field" data-idx="${idx}" data-field="manager" style="width:100%; margin-bottom:2px;">
                <input type="text" class="batch-player-input" value="${_adminEsc(tData.jerseyHome || 'Hijau - Putih')}" placeholder="Warna Kostum" data-admin-change="batch-team-field" data-idx="${idx}" data-field="jerseyHome" style="width:100%;">
              </div>
            </div>
          </div>

          <div style="margin-top: 8px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
              <span style="font-size:0.76rem; font-weight:800; color:#334155;">Daftar Skuad Pemain (${tData.players ? tData.players.length : 0} Pemain)</span>
              <div style="display:flex; gap:6px;">
                <button type="button" class="btn-batch-action" data-admin-action="add-batch-player" data-idx="${idx}">
                  <span>➕</span> Tambah Pemain
                </button>
                <button type="button" class="btn-batch-action" data-admin-action="open-paste-batch" data-idx="${idx}">
                  <span>📝</span> Tempel Teks Skuad
                </button>
              </div>
            </div>

            ${tData.players && tData.players.length > 0 ? `
              <div style="max-height:220px; overflow-y:auto; border:1px solid #e2e8f0; border-radius:var(--radius-sm);">
                <table class="batch-players-table">
                  <thead>
                    <tr>
                      <th style="width:40px; text-align:center;">Foto</th>
                      <th style="width:48px;">No</th>
                      <th>Nama Pemain</th>
                      <th style="width:90px;">Posisi</th>
                      <th style="width:30px; text-align:center;">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${playersTableRows}
                  </tbody>
                </table>
              </div>
            ` : `
              <div style="padding:14px; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:var(--radius-sm); text-align:center; font-size:0.76rem; color:#64748b;">
                <div>Belum ada pemain di tim ini.</div>
                <div style="margin-top:6px; display:flex; justify-content:center; gap:8px;">
                  <button type="button" class="btn btn-sm btn-primary" data-admin-action="add-batch-player" data-idx="${idx}" style="font-size:0.72rem; padding:3px 10px;">➕ Tambah Pemain Manual</button>
                  <button type="button" class="btn btn-sm btn-outline" data-admin-action="open-paste-batch" data-idx="${idx}" style="font-size:0.72rem; padding:3px 10px;">📝 Tempel Teks Daftar Pemain</button>
                </div>
              </div>
            `}
          </div>
        </div>
      `;
    });

    previewEl.innerHTML = html;
    this.scheduleBatchUploadDraftSave();
  },

  updateBatchTeamMapping(idx, teamId) {
    if (!this.batchParsedTeams[idx]) return;
    this.batchParsedTeams[idx].matchedTeamId = teamId;
    if (teamId) {
      const existing = app.store.getTeam(teamId);
      if (existing) {
        this.batchParsedTeams[idx].teamName = existing.name;
        this.batchParsedTeams[idx].shortName = existing.shortName;
        this.batchParsedTeams[idx].category = existing.category;
        this.batchParsedTeams[idx].group = existing.group;
      }
    }
    this.renderBatchUploadPreview();
  },

  updateBatchPlayerField(teamIdx, playerIdx, field, val) {
    const t = this.batchParsedTeams[teamIdx];
    if (!t || !t.players || !t.players[playerIdx]) return;
    if (field === 'no') {
      t.players[playerIdx].no = parseInt(val, 10) || (playerIdx + 1);
    } else {
      t.players[playerIdx][field] = val;
    }
    this.scheduleBatchUploadDraftSave();
  },

  addBatchPlayer(teamIdx) {
    const t = this.batchParsedTeams[teamIdx];
    if (!t) return;
    if (!t.players) t.players = [];
    const nextNo = t.players.length + 1;
    t.players.push({
      no: nextNo,
      name: `Pemain #${nextNo}`,
      pos: nextNo === 1 ? "Kiper" : "Flank",
      goals: 0,
      yc: 0,
      rc: 0,
      photo: ""
    });
    this.renderBatchUploadPreview();
  },

  removeBatchPlayer(teamIdx, playerIdx) {
    const t = this.batchParsedTeams[teamIdx];
    if (!t || !t.players) return;
    t.players.splice(playerIdx, 1);
    this.renderBatchUploadPreview();
  },

  openPasteTextForTeam(teamIdx) {
    const t = this.batchParsedTeams[teamIdx];
    if (!t) return;
    const currentList = (t.players || []).map(p => `${p.no}. ${p.name} - ${p.pos}`).join("\n");
    const res = prompt(`Tempelkan daftar pemain untuk tim "${t.teamName}" (format: 1. Nama - Posisi):\n\nContoh:\n1. Haikal - Kiper\n3. Budi - Anchor\n8. Doni - Flank\n9. Andi - Pivot`, currentList);
    if (res !== null && res.trim()) {
      const parsed = this.parseTeamTextFile(res, t.teamName);
      if (parsed && parsed.length > 0 && parsed[0].players.length > 0) {
        t.players = parsed[0].players;
        if (parsed[0].coach && !t.coach) t.coach = parsed[0].coach;
        if (parsed[0].phone && !t.phone) t.phone = parsed[0].phone;
        if (parsed[0].manager && !t.manager) t.manager = parsed[0].manager;
        this.renderBatchUploadPreview();
      }
    }
  },

  addBatchTeamManual() {
    const registered = (app.store && app.store.data && app.store.data.teams) || [];
    const name = prompt("Masukkan Nama Tim / Sekolah Baru:");
    if (!name || !name.trim()) return;
    const clean = name.trim();
    const matched = this.findBestMatchingTeam(clean);
    this.batchParsedTeams.push({
      folderName: clean,
      matchedTeamId: matched ? matched.id : "",
      teamName: matched ? matched.name : clean,
      shortName: matched ? matched.shortName : clean.substring(0, 10).toUpperCase(),
      category: matched ? matched.category : "SMP",
      group: matched ? matched.group : "A",
      badgeColor: matched ? matched.badgeColor : "#0284c7",
      city: matched ? matched.city : "Maros",
      coach: (matched && matched.official && matched.official.coach) || "",
      phone: (matched && matched.official && matched.official.phone) || "",
      manager: (matched && matched.official && matched.official.manager) || "",
      coachPhoto: "",
      managerPhoto: "",
      jerseyHome: "Hijau - Putih",
      jerseyAway: "Hitam - Emas",
      logo: "",
      players: matched && matched.players ? JSON.parse(JSON.stringify(matched.players)) : [],
      rawFilesCount: 0
    });
    this.renderBatchUploadPreview();
  },

  removeBatchTeam(teamIdx) {
    if (confirm("Hapus tim ini dari daftar yang akan diimpor?")) {
      this.batchParsedTeams.splice(teamIdx, 1);
      if (this.batchParsedTeams.length === 0) {
        this.resetBatchUploadUI();
      } else {
        this.renderBatchUploadPreview();
      }
    }
  },

  // Photo Upload Helpers for Individual Players and Officials
  _currentPhotoTarget: null,

  triggerSinglePhotoUpload(teamIdx, playerIdx) {
    this._currentPhotoTarget = { type: 'player', teamIdx, playerIdx };
    const input = document.getElementById("batchSinglePhotoInput");
    if (input) {
      input.value = "";
      input.click();
    }
  },

  triggerCoachPhotoUpload(teamIdx) {
    this._currentPhotoTarget = { type: 'coach', teamIdx };
    const input = document.getElementById("batchCoachPhotoInput");
    if (input) {
      input.value = "";
      input.click();
    }
  },

  triggerManagerPhotoUpload(teamIdx) {
    this._currentPhotoTarget = { type: 'manager', teamIdx };
    const input = document.getElementById("batchManagerPhotoInput");
    if (input) {
      input.value = "";
      input.click();
    }
  },

  async handleSinglePhotoUpload(input) {
    if (!input || !input.files || input.files.length === 0 || !this._currentPhotoTarget) return;
    const file = input.files[0];
    const dataUrl = await this.compressImageToDataUrl(file);
    const { teamIdx, playerIdx } = this._currentPhotoTarget;
    if (this.batchParsedTeams[teamIdx] && this.batchParsedTeams[teamIdx].players[playerIdx]) {
      this.batchParsedTeams[teamIdx].players[playerIdx].photo = dataUrl;
      this.renderBatchUploadPreview();
    }
    this._currentPhotoTarget = null;
  },

  async handleBatchCoachPhotoUpload(input) {
    if (!input || !input.files || input.files.length === 0 || !this._currentPhotoTarget) return;
    const file = input.files[0];
    const dataUrl = await this.compressImageToDataUrl(file);
    const { teamIdx } = this._currentPhotoTarget;
    if (this.batchParsedTeams[teamIdx]) {
      this.batchParsedTeams[teamIdx].coachPhoto = dataUrl;
      this.renderBatchUploadPreview();
    }
    this._currentPhotoTarget = null;
  },

  async handleBatchManagerPhotoUpload(input) {
    if (!input || !input.files || input.files.length === 0 || !this._currentPhotoTarget) return;
    const file = input.files[0];
    const dataUrl = await this.compressImageToDataUrl(file);
    const { teamIdx } = this._currentPhotoTarget;
    if (this.batchParsedTeams[teamIdx]) {
      this.batchParsedTeams[teamIdx].managerPhoto = dataUrl;
      this.renderBatchUploadPreview();
    }
    this._currentPhotoTarget = null;
  },

  // Save all parsed teams to local store and sync across devices & Supabase
  async saveBatchUploadedTeams() {
    if (!this.isAuthenticated) {
      this.pendingBatchSave = true;
      this.openLoginModal();
      if (window.app && typeof app.showToast === "function") {
        app.showToast("🔒 Silakan login akun Panitia untuk menyimpan berkas tim!");
      }
      return;
    }
    if (!this.batchParsedTeams || this.batchParsedTeams.length === 0) {
      alert("Belum ada data tim yang diekstrak.");
      return;
    }

    const btnSave = document.getElementById("btnBatchSaveTeams");
    if (btnSave) {
      btnSave.disabled = true;
      btnSave.textContent = "⏳ Menyimpan & Menyinkronkan...";
    }

    let updatedCount = 0;
    let newCount = 0;

    for (const tData of this.batchParsedTeams) {
      if (tData.matchedTeamId) {
        const existing = app.store.getTeam(tData.matchedTeamId);
        if (existing) {
          if (!existing.official) existing.official = {};
          if (tData.coach) existing.official.coach = tData.coach;
          existing.official.phone = "";
          if (tData.manager) existing.official.manager = tData.manager;
          if (tData.coachPhoto) existing.official.coachPhoto = tData.coachPhoto;
          if (tData.managerPhoto) existing.official.managerPhoto = tData.managerPhoto;
          if (tData.jerseyHome) existing.official.jerseyHome = tData.jerseyHome;
          if (tData.jerseyAway) existing.official.jerseyAway = tData.jerseyAway;
          if (tData.logo) existing.logo = tData.logo;
          if (tData.players && tData.players.length > 0) {
            existing.players = tData.players;
          }
          updatedCount++;
        }
      } else {
        const newId = "T" + String(app.store.data.teams.length + 1).padStart(2, "0");
        tData.id = newId;
        const newTeamObj = {
          id: newId,
          name: tData.teamName || tData.folderName,
          shortName: tData.shortName || (tData.teamName || tData.folderName).substring(0, 10).toUpperCase(),
          category: tData.category || "SMP",
          logo: tData.logo || "",
          group: tData.group || "A",
          badgeColor: tData.badgeColor || "#0284c7",
          city: tData.city || "Maros",
          official: {
            coach: tData.coach || "",
            coachPhoto: tData.coachPhoto || "",
            manager: tData.manager || "",
            managerPhoto: tData.managerPhoto || "",
            medic: "",
            phone: "",
            jerseyHome: tData.jerseyHome || "Hijau - Putih",
            jerseyAway: tData.jerseyAway || "Hitam - Emas"
          },
          players: tData.players || []
        };
        app.store.data.teams.push(newTeamObj);
        newCount++;
      }
    }

    if (app.store && typeof app.store.syncPlayerStatsFromMatches === 'function') {
      app.store.syncPlayerStatsFromMatches();
    }
    app.store.saveData();
    app.store.syncKnockoutFromStandings();

    // Render UI updates
    app.renderTeams();
    app.renderStandings();
    app.renderMatches();
    if (typeof app.renderTopScorer === "function") app.renderTopScorer();
    if (typeof app.renderDisciplinary === "function") app.renderDisciplinary();

    // Push to Supabase Cloud granularly so other devices' edits aren't overwritten
    let cloudSynced = true;
    if (window.SupabaseService && this.batchParsedTeams && this.batchParsedTeams.length > 0) {
      try {
        for (const bTeam of this.batchParsedTeams) {
          const targetId = bTeam.matchedTeamId || bTeam.id;
          const teamObj = targetId ? app.store.getTeam(targetId) : null;
          if (teamObj) {
            await this._migrateTeamBase64Assets(teamObj);
            if (window.SupabaseService.syncTeam) {
              const okT = await window.SupabaseService.syncTeam(teamObj);
              if (!okT) cloudSynced = false;
            }
            if (teamObj.logo && window.SupabaseService.syncTeamLogo) {
              const okL = await window.SupabaseService.syncTeamLogo(teamObj.id, teamObj.logo);
              if (!okL) cloudSynced = false;
            }
          }
        }
        if (typeof app.store.saveData === "function") app.store.saveData();
        if (cloudSynced) {
          console.log(`☁️ Supabase Cloud: ${this.batchParsedTeams.length} tim batch berhasil tersinkron!`);
        }
      } catch (e) {
        cloudSynced = false;
        console.warn("Supabase batch sync notice:", e);
      }
    } else {
      cloudSynced = false;
    }

    if (btnSave) {
      btnSave.disabled = false;
      btnSave.textContent = "💾 Terapkan & Simpan ke Turnamen (Semua HP & Cloud)";
    }

    this.clearBatchUploadDraft();
    this.closeBatchUploadModal(true);
    this._reportCloudSyncToast(
      cloudSynced,
      `🎉 Sukses! ${updatedCount} tim diperbarui & ${newCount} tim baru ditambahkan. Otomatis tersinkron ke Cloud & semua HP!`,
      `Batch ${updatedCount + newCount} tim`
    );
  },

  // Handlers for Folder, Multi-Files, Zip & Text Paste selection
  async handleBatchFolderInput(input) {
    if (!input || !input.files || input.files.length === 0) return;
    const rawFiles = [];
    for (let i = 0; i < input.files.length; i++) {
      const f = input.files[i];
      rawFiles.push({
        file: f,
        path: f.webkitRelativePath || f.name,
        name: f.name,
        readText: () => f.text(),
        readArrayBuffer: () => f.arrayBuffer(),
        readDataUrl: () => admin.compressImageToDataUrl(f)
      });
    }
    await this.processBatchFiles(rawFiles);
  },

  async handleBatchDirectFilesInput(input) {
    if (!input || !input.files || input.files.length === 0) return;
    const rawFiles = [];
    for (let i = 0; i < input.files.length; i++) {
      const f = input.files[i];
      rawFiles.push({
        file: f,
        path: f.webkitRelativePath || f.name,
        name: f.name,
        readText: () => f.text(),
        readArrayBuffer: () => f.arrayBuffer(),
        readDataUrl: () => admin.compressImageToDataUrl(f)
      });
    }
    await this.processBatchFiles(rawFiles);
  },

  async handleBatchZipInput(input) {
    if (!input || !input.files || input.files.length === 0) return;
    if (typeof JSZip === "undefined") {
      await this.loadBatchLibraries();
    }
    const file = input.files[0];
    if (typeof JSZip === "undefined") {
      alert("Pustaka JSZip gagal dimuat. Periksa koneksi internet Anda.");
      return;
    }
    try {
      const zip = await JSZip.loadAsync(file);
      const rawFiles = [];
      const entries = [];
      zip.forEach((relPath, entry) => {
        if (!entry.dir) entries.push({ relPath, entry });
      });

      for (const item of entries) {
        const parts = item.relPath.split("/");
        const fName = parts[parts.length - 1];
        rawFiles.push({
          path: item.relPath,
          name: fName,
          file: item.entry,
          readText: () => item.entry.async("string"),
          readArrayBuffer: () => item.entry.async("arraybuffer"),
          readDataUrl: async () => {
            const b64 = await item.entry.async("base64");
            const ext = fName.split(".").pop().toLowerCase();
            const mime = ext === "png" ? "image/png" : (ext === "webp" ? "image/webp" : "image/jpeg");
            const rawUrl = `data:${mime};base64,${b64}`;
            const res = await fetch(rawUrl);
            const blob = await res.blob();
            return admin.compressImageToDataUrl(blob);
          }
        });
      }

      await this.processBatchFiles(rawFiles);
    } catch (e) {
      console.error("ZIP extract error:", e);
      alert("Gagal membaca file ZIP: " + e.message);
    }
  },

  async handleBatchTextPaste() {
    const input = document.getElementById("batchTextPasteInput");
    const text = input ? input.value.trim() : "";
    if (!text) {
      alert("Silakan tempelkan teks pendaftaran terlebih dahulu.");
      return;
    }
    const rawFiles = [{
      name: "data_manual_paste.txt",
      path: "data_manual_paste.txt",
      readText: () => Promise.resolve(text),
      readArrayBuffer: () => Promise.resolve(new TextEncoder().encode(text).buffer),
      readDataUrl: () => Promise.resolve("")
    }];
    await this.processBatchFiles(rawFiles);
  },

  // ==========================================
  // AUTO-DRAFT ENGINE (ANTI-HILANG & ANTI-ISI ULANG)
  // ==========================================
  scheduleTeamEditorDraftSave() {
    if (this._draftSaveTimer) clearTimeout(this._draftSaveTimer);
    this._draftSaveTimer = setTimeout(() => {
      this.saveTeamEditorDraft();
    }, 350);
  },

  saveTeamEditorDraft() {
    const modal = document.getElementById("teamEditorModal");
    if (!modal || !modal.classList.contains("active")) return;
    try {
      const rows = document.querySelectorAll("#teamEditorPlayersTbody .player-input-row");
      const players = [];
      for (const r of rows) {
        const pName = (r.querySelector(".player-name-input")?.value || "").trim();
        const pNo = parseInt(r.querySelector(".player-no-input")?.value, 10);
        const pPos = r.querySelector(".player-pos-select")?.value || "Flank";
        const pGoals = parseInt(r.querySelector(".player-goals-input")?.value, 10) || 0;
        const pYc = parseInt(r.querySelector(".player-yc-input")?.value, 10) || 0;
        const pRc = parseInt(r.querySelector(".player-rc-input")?.value, 10) || 0;
        const pPhoto = r.querySelector(".player-photo-input")?.value || "";
        players.push({
          no: isNaN(pNo) ? (players.length + 1) : pNo,
          name: pName,
          pos: pPos,
          goals: pGoals,
          yc: pYc,
          rc: pRc,
          photo: pPhoto
        });
      }

      const draft = {
        savedAt: Date.now(),
        id: (document.getElementById("editTeamId")?.value || "").trim(),
        name: (document.getElementById("editTeamName")?.value || ""),
        shortName: (document.getElementById("editTeamShortName")?.value || ""),
        instansi: (document.getElementById("editTeamInstansi")?.value || ""),
        category: document.getElementById("editTeamCategory")?.value || "SMP",
        group: document.getElementById("editTeamGroup")?.value || "A",
        city: (document.getElementById("editTeamCity")?.value || ""),
        badgeColor: (document.getElementById("editTeamColor")?.value || "#10b981"),
        logo: document.getElementById("editTeamLogo")?.value || "",
        coach: (document.getElementById("editTeamCoach")?.value || ""),
        coachPhoto: document.getElementById("editTeamCoachPhoto")?.value || "",
        manager: (document.getElementById("editTeamManager")?.value || ""),
        managerPhoto: document.getElementById("editTeamManagerPhoto")?.value || "",
        medic: (document.getElementById("editTeamMedic")?.value || ""),
        phone: (document.getElementById("editTeamPhone")?.value || ""),
        jerseyHome: (document.getElementById("editTeamJerseyHome")?.value || ""),
        jerseyAway: (document.getElementById("editTeamJerseyAway")?.value || ""),
        players
      };

      try {
        localStorage.setItem(this.DRAFT_TEAM_KEY, JSON.stringify(draft));
      } catch (quotaErr) {
        // Fallback jika kuota penuh: simpan semua teks & foto yang ukuran kecil
        const lightDraft = {
          ...draft,
          logo: draft.logo.length < 60000 ? draft.logo : "",
          coachPhoto: draft.coachPhoto.length < 60000 ? draft.coachPhoto : "",
          managerPhoto: draft.managerPhoto.length < 60000 ? draft.managerPhoto : "",
          players: draft.players.map(p => ({ ...p, photo: (p.photo && p.photo.length < 40000) ? p.photo : "" }))
        };
        try { localStorage.setItem(this.DRAFT_TEAM_KEY, JSON.stringify(lightDraft)); } catch (_) { }
      }
    } catch (_) { }
  },

  clearTeamEditorDraft() {
    this.teamEditorDirty = false;
    try { localStorage.removeItem(this.DRAFT_TEAM_KEY); } catch (_) { }
  },

  closeTeamEditorModal(force = false) {
    const modal = document.getElementById("teamEditorModal");
    if (!modal) return;
    if (!force && this.teamEditorDirty) {
      const ok = confirm("⚠️ Perubahan data tim ini belum disimpan.\n\nApakah Anda yakin ingin keluar dan membatalkan perubahan ini?\n(Klik Cancel untuk tetap melanjutkan pengisian)");
      if (!ok) return;
    }
    this.clearTeamEditorDraft();
    modal.classList.remove("active");
    if (!document.querySelector(".modal-overlay.active")) {
      document.body.classList.remove("modal-open");
    }
  },

  scheduleBatchUploadDraftSave() {
    if (this._batchDraftSaveTimer) clearTimeout(this._batchDraftSaveTimer);
    this._batchDraftSaveTimer = setTimeout(() => {
      this.saveBatchUploadDraft();
    }, 350);
  },

  saveBatchUploadDraft() {
    const modal = document.getElementById("modalBatchUploadTeams");
    if (!modal || !modal.classList.contains("active")) return;
    const pasteVal = (document.getElementById("batchTextPasteInput")?.value || "").trim();
    if ((!this.batchParsedTeams || this.batchParsedTeams.length === 0) && !pasteVal) {
      this.clearBatchUploadDraft();
      return;
    }
    try {
      const payload = {
        savedAt: Date.now(),
        pasteText: pasteVal,
        teams: this.batchParsedTeams || []
      };
      try {
        localStorage.setItem(this.DRAFT_BATCH_KEY, JSON.stringify(payload));
      } catch (quotaErr) {
        // Fallback tanpa foto besar jika kuota localStorage hampir penuh
        const lightPayload = {
          savedAt: Date.now(),
          pasteText: pasteVal,
          teams: (this.batchParsedTeams || []).map(t => ({
            ...t,
            logo: (t.logo && t.logo.length < 50000) ? t.logo : "",
            coachPhoto: (t.coachPhoto && t.coachPhoto.length < 50000) ? t.coachPhoto : "",
            managerPhoto: (t.managerPhoto && t.managerPhoto.length < 50000) ? t.managerPhoto : "",
            players: (t.players || []).map(p => ({ ...p, photo: (p.photo && p.photo.length < 30000) ? p.photo : "" }))
          }))
        };
        try { localStorage.setItem(this.DRAFT_BATCH_KEY, JSON.stringify(lightPayload)); } catch (_) { }
      }
    } catch (_) { }
  },

  clearBatchUploadDraft() {
    try { localStorage.removeItem(this.DRAFT_BATCH_KEY); } catch (_) { }
  },

  saveAllActiveDrafts() {
    this.saveTeamEditorDraft();
    this.saveBatchUploadDraft();
  },

  restorePendingDraftsOnBoot() {
    try {
      let draftType = null;
      let draftLabel = "";

      const rawBatch = localStorage.getItem(this.DRAFT_BATCH_KEY);
      if (rawBatch) {
        const parsedBatch = JSON.parse(rawBatch);
        const ageMs = Date.now() - (parsedBatch.savedAt || 0);
        if (ageMs < 12 * 3600 * 1000 && ((parsedBatch.teams && parsedBatch.teams.length > 0) || parsedBatch.pasteText)) {
          draftType = "batch";
          draftLabel = `Folder Tim (${(parsedBatch.teams || []).length} tim)`;
        } else {
          this.clearBatchUploadDraft();
        }
      }

      if (!draftType) {
        const rawTeam = localStorage.getItem(this.DRAFT_TEAM_KEY);
        if (rawTeam) {
          const draft = JSON.parse(rawTeam);
          const ageMs = Date.now() - (draft.savedAt || 0);
          if (ageMs < 12 * 3600 * 1000 && (draft.name || draft.coach || (draft.players && draft.players.some(p => p.name)))) {
            draftType = "team";
            draftLabel = draft.name || "Tim Baru";
          } else {
            this.clearTeamEditorDraft();
          }
        }
      }

      if (!draftType) return;

      // Tampilkan banner pengingat non-blocking di pojok bawah agar TIDAK pernah menghalangi klik layar utama
      const existing = document.getElementById("draftRecoveryBanner");
      if (existing) existing.remove();

      const banner = document.createElement("div");
      banner.id = "draftRecoveryBanner";
      banner.style.cssText = "position:fixed; bottom:74px; right:16px; z-index:1800; background:#065f46; color:#ffffff; padding:12px 16px; border-radius:12px; box-shadow:0 10px 25px rgba(0,0,0,0.3); display:flex; align-items:center; gap:10px; max-width:92vw; flex-wrap:wrap; font-size:0.8rem; border:1.5px solid #34d399;";
      banner.innerHTML = `
        <span>🛡️ Draft <strong>${_adminEsc(draftLabel)}</strong> belum tersimpan!</span>
        <button type="button" data-admin-action="resume-draft" data-draft-type="${_adminEsc(draftType)}" style="background:#10b981; color:#fff; border:none; border-radius:8px; padding:5px 12px; font-weight:700; cursor:pointer; font-size:0.78rem;">▶️ Lanjutkan</button>
        <button type="button" data-admin-action="discard-draft" data-draft-type="${_adminEsc(draftType)}" style="background:rgba(255,255,255,0.18); color:#fff; border:none; border-radius:8px; padding:5px 10px; font-weight:600; cursor:pointer; font-size:0.75rem;">✕ Buang</button>
      `;
      document.body.appendChild(banner);
    } catch (_) { }
  },

  discardSavedDraft(type) {
    if (type === "batch") this.clearBatchUploadDraft();
    if (type === "team") this.clearTeamEditorDraft();
    const el = document.getElementById("draftRecoveryBanner");
    if (el) el.remove();
  },

  resumeSavedDraft(type) {
    const el = document.getElementById("draftRecoveryBanner");
    if (el) el.remove();
    try {
      if (type === "batch") {
        this.openBatchUploadModal();
        return;
      }
      if (type === "team") {
        const rawTeam = localStorage.getItem(this.DRAFT_TEAM_KEY);
        if (!rawTeam) return;
        const draft = JSON.parse(rawTeam);
        if (!this.isAuthenticated) {
          this.isAuthenticated = true;
          this.updateAdminUi();
        }
        this.populateTeamEditorSelect(draft.id || "");
        const titleEl = document.getElementById("teamEditorModalTitle");
        if (titleEl) titleEl.textContent = draft.id ? `✏️ Lanjutkan Edit Tim: ${draft.name || draft.id}` : "➕ Lanjutkan Input Tim Baru (Draft)";
        const setVal = (elId, v) => { const inp = document.getElementById(elId); if (inp) inp.value = v || ""; };
        setVal("editTeamId", draft.id);
        setVal("editTeamName", draft.name);
        setVal("editTeamShortName", draft.shortName);
        setVal("editTeamInstansi", draft.instansi);
        setVal("editTeamCategory", draft.category || "SMP");
        setVal("editTeamGroup", draft.group || "A");
        setVal("editTeamCity", draft.city);
        setVal("editTeamColor", draft.badgeColor || "#10b981");
        setVal("editTeamColorPicker", draft.badgeColor || "#10b981");
        setVal("editTeamLogo", draft.logo);
        setVal("editTeamCoach", draft.coach);
        setVal("editTeamCoachPhoto", draft.coachPhoto);
        setVal("editTeamManager", draft.manager);
        setVal("editTeamManagerPhoto", draft.managerPhoto);
        setVal("editTeamMedic", draft.medic);
        setVal("editTeamPhone", draft.phone);
        setVal("editTeamJerseyHome", draft.jerseyHome);
        setVal("editTeamJerseyAway", draft.jerseyAway);

        const logoThumb = document.getElementById("teamLogoThumb");
        if (logoThumb) logoThumb.src = draft.logo || "assets/acc_logo.png";
        const coachThumb = document.getElementById("coachPhotoThumb");
        if (coachThumb) {
          coachThumb.src = draft.coachPhoto || "";
          coachThumb.style.display = draft.coachPhoto ? "block" : "none";
        }
        const managerThumb = document.getElementById("managerPhotoThumb");
        if (managerThumb) {
          managerThumb.src = draft.managerPhoto || "";
          managerThumb.style.display = draft.managerPhoto ? "block" : "none";
        }
        const btnDelete = document.getElementById("btnDeleteTeam");
        if (btnDelete) btnDelete.style.display = draft.id ? "inline-flex" : "none";

        this.renderPlayerRows(Array.isArray(draft.players) ? draft.players : []);
        this.teamEditorDirty = true;
        const modal = document.getElementById("teamEditorModal");
        if (modal) modal.classList.add("active");
      }
    } catch (_) { }
  },

  async logout() {
    this.isAuthenticated = false;
    this.currentUserEmail = "";
    if (window.SupabaseService && typeof window.SupabaseService.signOut === 'function') {
      await window.SupabaseService.signOut().catch(() => {});
    }
    this._clearLegacyAdminStorage();
    this.updateAdminUi();
    const modal = document.getElementById("adminDashboardModal");
    if (modal) modal.classList.remove("active");
    if (window.app && typeof app.showToast === 'function') {
      app.showToast("Anda telah keluar dari Mode Panitia (kembali ke Mode Peserta).");
    }
  }
});

window.admin = Object.assign(window.admin || {}, admin);
window.recoverLocalData = () => admin.recoverDataFromLocalCache();

// Initialize Admin
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    try { admin.init(); } catch (e) { console.warn("Admin init:", e); }
  });
} else {
  try { admin.init(); } catch (e) { console.warn("Admin init:", e); }
}

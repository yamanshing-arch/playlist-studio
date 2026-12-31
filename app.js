const DEFAULT_CLIENT_ID = "1061284018846-i3rj1351g3n538k0h5cpjfote8nc9ihm.apps.googleusercontent.com";
    const PUBLIC_API_KEY = "AIzaSyBN2Vng20BQpVBKIZTPbWPOm9XbX0cG0wo";

    function withGuestKey(url) {
      if (accessToken || !PUBLIC_API_KEY) return url;
      return url + (url.includes("?") ? "&" : "?") + `key=${encodeURIComponent(PUBLIC_API_KEY)}`;
    }
    let activeClientId = localStorage.getItem("custom_yt_client_id") || DEFAULT_CLIENT_ID;

    // Developer Email List for Auto-VIP Lifetime Access
    const DEVELOPER_EMAILS = ["yamanshing@gmail.com", "yamansiingh2000@gmail.com"];

    let accessToken = null;
    let tokenClient;
    let isMergeCancelled = false;
    let isGuestSession = false;
    let isActiveBuildRunning = false;

    window.addEventListener("beforeunload", (e) => {
      if (isActiveBuildRunning) {
        e.preventDefault();
        e.returnValue = "";
      }
    });

    function getBatchCheckpoint() {
      try {
        return JSON.parse(localStorage.getItem("ps_batch_checkpoint") || "null");
      } catch (e) {
        return null;
      }
    }

    function saveBatchCheckpoint(data) {
      try {
        localStorage.setItem("ps_batch_checkpoint", JSON.stringify(data));
      } catch (e) {
        console.warn("Could not save checkpoint:", e);
      }
    }

    function clearBatchCheckpoint() {
      localStorage.removeItem("ps_batch_checkpoint");
    }

    function buildBatchSignature(selectedIds, sortOrder, sourceType) {
      return JSON.stringify({
        ids: [...selectedIds].sort(),
        sortOrder,
        sourceType
      });
    }
    // Library State
    let libraryPlaylists = [];
    let selectedLibraryIds = new Set();
    let nextLibraryPageToken = null;

    // Creator State
    let currentCreatorData = null;
    let creatorMode = "playlists";
    let creatorPlaylists = [];
    let creatorVideos = [];
    let selectedCreatorItemIds = new Set();
    let nextCreatorPlaylistsPageToken = null;
    let nextCreatorVideosPageToken = null;
    let totalCreatorVideosCount = 0;

    // Focused Playlist for Inspection in Videos Tab
    let activeInspectedPlaylist = null;

    // Subscription & Quota Tracking State
    const PLAN_LIMITS = {
      starter: { maxPlaylistsPerDay: 2, maxVideosPerBatch: 20, name: "Starter Free", shortName: "Starter" },
      monthly: { maxPlaylistsPerDay: 50, maxVideosPerBatch: 100, name: "1-Month Pass", shortName: "1-Month" },
      quarterly: { maxPlaylistsPerDay: 50, maxVideosPerBatch: 100, name: "Quarterly Pass", shortName: "Quarterly" },
      annual: { maxPlaylistsPerDay: 100, maxVideosPerBatch: 100, name: "Annual VIP", shortName: "Annual VIP" },
      developer: { maxPlaylistsPerDay: 1000, maxVideosPerBatch: 5000, name: "Developer VIP (Lifetime)", shortName: "Dev VIP" }
    };
    let studioQuotaPool = 100000;

    function formatPoolShort(units) {
      if (units >= 1000000) return `${+(units / 1000000).toFixed(1)}M`;
      if (units >= 1000) return `${Math.round(units / 1000)}k`;
      return String(units);
    }

    async function loadRemoteConfig() {
      try {
        const res = await fetch(`./config.json?t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) return;
        const cfg = await res.json();

        if (Number.isFinite(cfg.studioQuotaPool) && cfg.studioQuotaPool > 0) {
          studioQuotaPool = cfg.studioQuotaPool;
        }
        if (cfg.planLimits && typeof cfg.planLimits === "object") {
          Object.keys(cfg.planLimits).forEach(key => {
            if (PLAN_LIMITS[key]) {
              Object.assign(PLAN_LIMITS[key], cfg.planLimits[key]);
            }
          });
        }
        initSubscriptionState();
        updateQuotaMonitorUI();
      } catch (e) {
        // Offline or local file:// fallback — silently keep built-in defaults
      }
    }
   window.addEventListener("DOMContentLoaded", () => {

      if (!localStorage.getItem("ps_has_onboarded")) {
        document.getElementById("onboardingModal").classList.remove("hidden");
      }

      const customInput = document.getElementById("customClientIdInput");
      if (customInput && localStorage.getItem("custom_yt_client_id")) {
        customInput.value = localStorage.getItem("custom_yt_client_id");
      }

      initSubscriptionState();
      updateQuotaMonitorUI();
      startQuotaCountdown();
      loadRemoteConfig();

      const cachedToken = localStorage.getItem("yt_access_token");
      const expiry = localStorage.getItem("yt_token_expiry");

      if (cachedToken && expiry && Date.now() < parseInt(expiry, 10)) {
        accessToken = cachedToken;
        isGuestSession = false;
        document.getElementById("authGateScreen").classList.add("hidden");
        updateSessionUI(true);
        setStatus("Restored session successfully.", false);
        checkDeveloperAccountStatus();
        loadMyPlaylists(true);
      } else if (cachedToken) {
        disconnectAccount(false);
      }
    });

    // ================= PRIVACY POLICY MODAL CONTROLS =================
    function openPrivacyModal() {
      const drawer = document.getElementById("sideDrawer");
      if (drawer && !drawer.classList.contains("-translate-x-full")) toggleDrawer();
      document.getElementById("privacyModal").classList.remove("hidden");
    }

    function closePrivacyModal() {
      document.getElementById("privacyModal").classList.add("hidden");
    }

   // ================= ONE-TIME WELCOME VOUCHER =================
    function claimOneTimeTrial() {
      if (localStorage.getItem("ps_welcome_trial_claimed") || localStorage.getItem("ps_promo_redeemed_yaman246")) {
        alert("Your one-time 14-day welcome voucher has already been claimed on this browser.");
        initSubscriptionState();
        return;
      }

      const expiry = Date.now() + (14 * 24 * 60 * 60 * 1000);
      localStorage.setItem("ps_user_plan", JSON.stringify({ plan: "monthly", expiresAt: expiry, isWelcomeTrial: true }));
      localStorage.setItem("ps_welcome_trial_claimed", "true");
      initSubscriptionState();
      alert("🎉 2-Week Welcome Pass Activated!\n\nYou now have 14 days of Full Studio Access.");
    }
    // ================= DEVELOPER ACCOUNT RECOGNITION =================
    async function checkDeveloperAccountStatus() {
      if (!accessToken) return;
      try {
        const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
          headers: { Authorization: `Bearer ${accessToken}` }
        });
        if (res.ok) {
          const user = await res.json();
          if (user.email && DEVELOPER_EMAILS.includes(user.email.toLowerCase())) {
            localStorage.setItem("ps_user_plan", JSON.stringify({ plan: "developer", expiresAt: null, email: user.email }));
            initSubscriptionState();
          }
        }
      } catch (e) {
        console.warn("Could not check developer email status:", e);
      }
    }

    // ================= ONBOARDING CAROUSEL =================
    let currentOnboardSlide = 1;

    function nextOnboardingSlide() {
      document.getElementById(`onboard-slide-${currentOnboardSlide}`).classList.add("hidden");
      currentOnboardSlide++;
      if (currentOnboardSlide > 3) {
        skipOnboarding();
        return;
      }
      document.getElementById(`onboard-slide-${currentOnboardSlide}`).classList.remove("hidden");

      const dots = document.getElementById("onboardDots").children;
      for (let i = 0; i < dots.length; i++) {
        dots[i].className = i === currentOnboardSlide - 1 ? "w-2.5 h-1.5 rounded-full bg-purple-500" : "w-1.5 h-1.5 rounded-full bg-slate-700";
      }

      if (currentOnboardSlide === 3) {
        document.getElementById("onboardNextBtn").innerText = "Get Started ✓";
      }
    }

    function skipOnboarding() {
      localStorage.setItem("ps_has_onboarded", "true");
      document.getElementById("onboardingModal").classList.add("hidden");
    }

    function enterGuestMode() {
      isGuestSession = true;
      accessToken = null;
      document.getElementById("authGateScreen").classList.add("hidden");
      updateSessionUI(false);
      navigateTo("search");
      setStatus("Exploring in Guest Mode. Connect YouTube when ready to create playlists.", false);
    }

    function updateSessionUI(isConnected) {
      const connBadge = document.getElementById("headerConnectionBadge");
      const sessionText = document.getElementById("drawerSessionStatus");
      const sessionSub = document.getElementById("drawerSessionSub");
      const authBtn = document.getElementById("drawerAuthBtn");

      if (isConnected) {
        connBadge.className = "text-[11px] bg-emerald-950 text-emerald-400 border border-emerald-800 px-2 py-0.5 rounded-full font-semibold flex items-center gap-1 whitespace-nowrap";
        connBadge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> Connected`;
        sessionText.className = "text-[11px] text-emerald-400 flex items-center gap-1.5 font-medium";
        sessionText.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span> Auto-Login Session Active`;
        sessionSub.innerText = "Your token is preserved across browser reloads.";
        authBtn.className = "w-full bg-rose-950/40 hover:bg-rose-900 border border-rose-800/80 text-rose-300 text-xs py-2 rounded-lg font-semibold transition";
        authBtn.innerText = "Disconnect Account";
        authBtn.onclick = () => disconnectAccount(false);
      } else {
        connBadge.className = "text-[11px] bg-slate-800 text-slate-400 border border-slate-700 px-2 py-0.5 rounded-full font-semibold flex items-center gap-1 whitespace-nowrap";
        connBadge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-amber-400"></span> Guest Mode`;
        sessionText.className = "text-[11px] text-amber-400 flex items-center gap-1.5 font-medium";
        sessionText.innerHTML = `<span>👀</span> Browsing as Guest`;
        sessionSub.innerText = "Connect your account to save playlists directly.";
        authBtn.className = "w-full bg-emerald-700 hover:bg-emerald-600 text-white text-xs py-2.5 rounded-lg font-bold shadow transition";
        authBtn.innerText = "Connect YouTube Account";
        authBtn.onclick = () => { toggleDrawer(); handleAuth(); };
      }
    }

    // ================= SUBSCRIPTION & BILLING ENGINE =================
    function getSubscriptionData() {
      try {
        const stored = localStorage.getItem("ps_user_plan");
        if (stored) return JSON.parse(stored);
      } catch (e) {}
      return { plan: "starter", expiresAt: null };
    }

    function initSubscriptionState() {
      let sub = getSubscriptionData();
      if (sub.plan !== "developer" && sub.expiresAt && sub.expiresAt <= Date.now()) {
        sub = { plan: "starter", expiresAt: null };
        localStorage.setItem("ps_user_plan", JSON.stringify(sub));
      }
      const planKey = sub.plan || "starter";
      const plan = PLAN_LIMITS[planKey] || PLAN_LIMITS.starter;

      const headerText = document.getElementById("headerPlanText");
      if (headerText) headerText.innerText = plan.shortName || plan.name;

      const drawerBadge = document.getElementById("drawerPlanBadge");
      if (drawerBadge) drawerBadge.innerText = planKey;

      const planDisplayName = document.getElementById("planDisplayName");
      if (planDisplayName) planDisplayName.innerText = plan.name;

      const planStatusTag = document.getElementById("planStatusTag");
      if (planStatusTag) planStatusTag.innerText = planKey;

      const descNote = document.getElementById("planDescNote");
      if (descNote) {
        if (planKey === "developer") {
          descNote.innerText = "Developer VIP Access: Uncapped playlist creation, up to 5,000 videos per playlist (YouTube max), and unlimited delta syncing.";
        } else if (planKey === "starter") {
          descNote.innerText = "Includes up to 2 created playlists per day (capped at 20 videos each) with chronological sequencing & library combining.";
        } else {
          descNote.innerText = "Full Studio Access: Up to 100 videos per batch, automatic multi-part batch splitting, and smart delta syncing.";
        }
      }

      const promoCard = document.getElementById("promoBoxCard");
      if (promoCard) {
        const alreadyClaimed = !!localStorage.getItem("ps_welcome_trial_claimed") || !!localStorage.getItem("ps_promo_redeemed_yaman246");
        if (alreadyClaimed || planKey === "developer" || (sub.expiresAt && sub.expiresAt > Date.now())) {
          promoCard.classList.add("hidden");
        } else {
          promoCard.classList.remove("hidden");
        }
      }

      const daysLeftLabel = document.getElementById("planDaysLeft");
      if (daysLeftLabel) {
        if (!sub.expiresAt) {
          daysLeftLabel.innerText = planKey === "developer" ? "Permanent Developer Access" : "Lifetime Free Access";
          daysLeftLabel.className = "text-xs text-emerald-400 font-medium";
        } else {
          const diffMs = sub.expiresAt - Date.now();
          const days = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
          daysLeftLabel.innerText = `${days} days remaining`;
          daysLeftLabel.className = days <= 3 ? "text-xs text-rose-400 font-bold" : "text-xs text-emerald-400 font-semibold";
        }
      }

      const planBtnLabels = {
        starter: "Switch to Free",
        monthly: "Activate Pass",
        quarterly: "Activate Pass",
        annual: "Activate VIP"
      };
      Object.keys(planBtnLabels).forEach(key => {
        const btn = document.getElementById(`planBtn-${key}`);
        if (!btn) return;
        const isActive = key === planKey;
        btn.innerText = isActive ? "Current Plan" : planBtnLabels[key];
        btn.disabled = isActive;
        btn.classList.toggle("opacity-60", isActive);
        btn.classList.toggle("cursor-default", isActive);
      });

      updateQuotaMonitorUI();
    }

    function selectPlan(planKey) {
      if (planKey === "starter") {
        localStorage.setItem("ps_user_plan", JSON.stringify({ plan: "starter", expiresAt: null }));
        initSubscriptionState();
        alert("Switched to Starter Free Tier.");
        return;
      }

      let durationDays = 30;
      if (planKey === "quarterly") durationDays = 90;
      if (planKey === "annual") durationDays = 365;

      const expiry = Date.now() + (durationDays * 24 * 60 * 60 * 1000);
      localStorage.setItem("ps_user_plan", JSON.stringify({ plan: planKey, expiresAt: expiry }));
      initSubscriptionState();
      alert(`Success! Activated ${PLAN_LIMITS[planKey].name} (${durationDays} days). In Google Play, this initiates Google Play Billing.`);
    }

   function getQuotaDateKey() {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Los_Angeles",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).format(new Date());
    }

    function getDailyCreationUsage() {
      const today = getQuotaDateKey();
      try {
        const data = JSON.parse(localStorage.getItem(`ps_usage_${today}`) || "{}");
        return { count: data.count || 0, units: data.units || 0 };
      } catch (e) {
        return { count: 0, units: 0 };
      }
    }

   function recordCreationUsage(videosAdded, playlistsCreated = 1) {
      const today = getQuotaDateKey();
      const cur = getDailyCreationUsage();
      const safePlaylists = Math.max(0, Number(playlistsCreated) || 0);
      const unitsUsed = (safePlaylists * 50) + (videosAdded * 50);
      localStorage.setItem(`ps_usage_${today}`, JSON.stringify({
        count: cur.count + safePlaylists,
        units: cur.units + unitsUsed
      }));
      updateQuotaMonitorUI();
    }

    function getActiveQuotaPool() {
      return localStorage.getItem("custom_yt_client_id") ? 10000 : studioQuotaPool;
    }

    function markQuotaExhausted() {
      const today = getQuotaDateKey();
      const cur = getDailyCreationUsage();
      const totalPool = getActiveQuotaPool();
      if (cur.units < totalPool) {
        localStorage.setItem(`ps_usage_${today}`, JSON.stringify({
          count: cur.count,
          units: totalPool
        }));
      }
      updateQuotaMonitorUI();
    }

   function updateQuotaMonitorUI() {
      const isCustomId = !!localStorage.getItem("custom_yt_client_id");
      const totalPool = getActiveQuotaPool();
      const usage = getDailyCreationUsage();
      const remainingUnits = Math.max(0, totalPool - usage.units);

      const sub = getSubscriptionData();
      const plan = PLAN_LIMITS[sub.plan] || PLAN_LIMITS.starter;
      const batchSize = plan.maxVideosPerBatch || 20;

      const quotaPoolTag = document.getElementById("quotaPoolTag");
      if (quotaPoolTag) {
        const poolShort = formatPoolShort(totalPool);
        quotaPoolTag.innerText = isCustomId ? `Custom Client (${poolShort})` : `Studio ${poolShort} Pool`;
        quotaPoolTag.className = isCustomId
          ? "text-[10px] font-mono text-purple-300 bg-purple-950 px-2 py-0.5 rounded border border-purple-800/60 whitespace-nowrap shrink-0"
          : "text-[10px] font-mono text-emerald-300 bg-emerald-950/70 px-2 py-0.5 rounded border border-emerald-800/60 whitespace-nowrap shrink-0";
      }

      const quotaUnitDisplay = document.getElementById("quotaUnitDisplay");
      if (quotaUnitDisplay) quotaUnitDisplay.innerText = `~${remainingUnits.toLocaleString()} / ${totalPool.toLocaleString()}`;

      const quotaBarFill = document.getElementById("quotaBarFill");
      if (quotaBarFill) {
        const pct = Math.max(0, Math.min(100, Math.round((remainingUnits / totalPool) * 100)));
        quotaBarFill.style.width = `${pct}%`;
        if (pct <= 10) {
          quotaBarFill.className = "bg-rose-500 h-2 rounded-full transition-all duration-300";
        } else if (pct <= 25) {
          quotaBarFill.className = "bg-amber-400 h-2 rounded-full transition-all duration-300";
        } else {
          quotaBarFill.className = "bg-gradient-to-r from-purple-500 to-emerald-400 h-2 rounded-full transition-all duration-300";
        }
      }

      const quotaCapacityText = document.getElementById("quotaCapacityText");
      if (quotaCapacityText) {
        const sampleBatch = Math.min(batchSize, 200);
        const unitsPerPlaylist = 50 + (sampleBatch * 50);
        const potentialPlaylists = Math.floor(remainingUnits / unitsPerPlaylist);
        const maxSingleRunVids = Math.max(0, Math.floor((remainingUnits - 50) / 50));
        quotaCapacityText.innerHTML = `Sufficient quota to create <strong>~${potentialPlaylists.toLocaleString()} playlists</strong> (at ${sampleBatch} vids each) or <strong>1 large collection</strong> with up to <strong>${maxSingleRunVids.toLocaleString()} videos</strong>.`;
      }
    }

    function startQuotaCountdown() {
      function tick() {
        const now = new Date();
        const ptString = now.toLocaleString("en-US", { timeZone: "America/Los_Angeles" });
        const ptNow = new Date(ptString);

        const ptMidnight = new Date(ptNow);
        ptMidnight.setDate(ptMidnight.getDate() + 1);
        ptMidnight.setHours(0, 0, 0, 0);

        const diff = Math.max(0, ptMidnight.getTime() - ptNow.getTime());
        const hrs = String(Math.floor(diff / (1000 * 60 * 60))).padStart(2, '0');
        const mins = String(Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60))).padStart(2, '0');
        const secs = String(Math.floor((diff % (1000 * 60)) / 1000)).padStart(2, '0');

        const timerEl = document.getElementById("quotaResetTimer");
        if (timerEl) timerEl.innerText = `${hrs}h ${mins}m ${secs}s`;
      }
      tick();
      setInterval(tick, 1000);
    }

    // ================= GEMINI AI ASSISTANT DEEP-LINK =================
    const GEMINI_PROMPT_TEXT = "I am using the Playlist Studio app. Please guide me step-by-step to create a Google Cloud project, enable YouTube Data API v3, create an OAuth 2.0 Web Application Client ID with authorized origins, and request a 100k daily quota extension.";

    function openGeminiGuidePrompt() {
      const encoded = encodeURIComponent(GEMINI_PROMPT_TEXT);
      window.open(`https://gemini.google.com/app?q=${encoded}`, '_blank');
    }

    function copyGeminiPrompt() {
      navigator.clipboard.writeText(GEMINI_PROMPT_TEXT).then(() => {
        alert("Prompt copied to clipboard! Paste it directly into Gemini.");
      }).catch(() => {
        prompt("Copy this prompt for Gemini:", GEMINI_PROMPT_TEXT);
      });
    }

    function saveCustomClientId() {
      const val = document.getElementById("customClientIdInput").value.trim();
      if (!val) return alert("Please enter a valid Google Cloud Client ID.");
      localStorage.setItem("custom_yt_client_id", val);
      localStorage.removeItem("custom_yt_quota_pool");
      activeClientId = val;
      tokenClient = null;
      disconnectAccount(false);
      updateQuotaMonitorUI();
      alert("Custom Client ID saved! Connect using your dedicated project.");
    }

    function resetCustomClientId() {
      localStorage.removeItem("custom_yt_client_id");
      localStorage.removeItem("custom_yt_quota_pool");
      activeClientId = DEFAULT_CLIENT_ID;
      document.getElementById("customClientIdInput").value = "";
      tokenClient = null;
      disconnectAccount(false);
      updateQuotaMonitorUI();
      alert("Restored default Client ID.");
    }

    function openQuotaGuideModal() {
      const drawer = document.getElementById("sideDrawer");
      if (!drawer.classList.contains("-translate-x-full")) toggleDrawer();
      document.getElementById("quotaGuideModal").classList.remove("hidden");
    }

    function closeQuotaGuideModal() {
      document.getElementById("quotaGuideModal").classList.add("hidden");
    }

    let activePreviewItem = null;
    let isExportingTracklist = false;

    function openPreviewSheet(id, title, subtitle, thumb, extraInfo, watchUrl, itemType = "video") {
      const cleanedExtra = (extraInfo || "")
        .replace(/\n*\[PS-SRC:[^\]]+\]/g, "")
        .trim();
      activePreviewItem = { id, title, itemType };

      document.getElementById("previewTitle").innerText = title;
      document.getElementById("previewSubtitle").innerText = subtitle;
      document.getElementById("previewThumb").src = thumb;
      document.getElementById("previewExtra").innerText = cleanedExtra || "No additional description available.";
      document.getElementById("previewWatchBtn").href = watchUrl;

      const exportBtn = document.getElementById("previewExportBtn");
      if (exportBtn) {
        exportBtn.disabled = false;
        exportBtn.innerHTML = `<span>📄</span> Export Tracklist (.txt)`;
        if (itemType === "playlist") {
          exportBtn.classList.remove("hidden");
        } else {
          exportBtn.classList.add("hidden");
        }
      }

      const sheet = document.getElementById("previewSheet");
      sheet.removeAttribute("inert");
      sheet.setAttribute("aria-hidden", "false");
      document.getElementById("previewSheetOverlay").classList.remove("hidden");
      sheet.classList.remove("translate-y-full");
    }

    function closePreviewSheet() {
      const sheet = document.getElementById("previewSheet");
      document.getElementById("previewSheetOverlay").classList.add("hidden");
      sheet.classList.add("translate-y-full");
      sheet.setAttribute("aria-hidden", "true");
      sheet.setAttribute("inert", "");
    }

    async function exportPreviewTracklist() {
      if (isExportingTracklist || !activePreviewItem || activePreviewItem.itemType !== "playlist") return;

      const exportBtn = document.getElementById("previewExportBtn");
      const { id, title } = activePreviewItem;
      const authHeader = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};

      isExportingTracklist = true;
      if (exportBtn) {
        exportBtn.disabled = true;
        exportBtn.innerHTML = `<span>⏳</span> Reading playlist...`;
      }
      setStatus(`Exporting tracklist for "${title}"...`, true);

      try {
        const rows = [];
        let pageToken = "";

        do {
          let url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(id)}&maxResults=50`;
          if (pageToken) url += `&pageToken=${pageToken}`;

          const res = await fetch(withGuestKey(url), { headers: authHeader });
          if (res.status === 401 && accessToken) {
            disconnectAccount(true);
            return;
          }
          if (res.status === 403) {
            const errData = await res.json().catch(() => ({}));
            const reason = errData.error?.errors?.[0]?.reason || "quotaExceeded";
            const msg = reason === "quotaExceeded"
              ? "⚠️ Daily YouTube API quota reached while exporting tracklist."
              : `⚠️ Cannot export playlist: ${errData.error?.message || reason}`;
            setStatus(msg, false, "warning");
            return;
          }
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData.error?.message || `HTTP ${res.status}`);
          }

          const data = await res.json();
          (data.items || []).forEach(item => {
            const vId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId || "";
            const vTitle = item.snippet?.title || "Untitled Video";
            const owner = item.snippet?.videoOwnerChannelTitle || "Unknown Creator";
            const rawDate = item.contentDetails?.videoPublishedAt || item.snippet?.publishedAt || "";
            const dateStr = rawDate ? new Date(rawDate).toISOString().slice(0, 10) : "Unknown Date";
            rows.push({ index: rows.length + 1, dateStr, owner, vTitle, vId });
          });

          if (exportBtn) {
            exportBtn.innerHTML = `<span>⏳</span> Exporting (${rows.length} videos)...`;
          }
          pageToken = data.nextPageToken || "";
        } while (pageToken);

        const header = [
          `Playlist: ${title}`,
          `URL: https://www.youtube.com/playlist?list=${id}`,
          `Exported: ${new Date().toISOString().slice(0, 10)}`,
          `Total Videos: ${rows.length}`,
          "==================================================",
          ""
        ];

        const body = rows.map(r =>
          `${r.index}. [${r.dateStr}] ${r.owner} — ${r.vTitle}` +
          (r.vId ? `\n   https://www.youtube.com/watch?v=${r.vId}` : "")
        );

        const content = header.concat(body).join("\n");
        const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
        const blobUrl = URL.createObjectURL(blob);
        const safeName = (title || "playlist").replace(/[^a-z0-9\-_ ]/gi, "").trim().slice(0, 60) || "playlist";

        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = `${safeName}_tracklist.txt`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);

        setStatus(`Exported ${rows.length} videos from "${title}".`, false);
      } catch (err) {
        setStatus(`Tracklist export failed: ${err.message}`, false, "error");
      } finally {
        isExportingTracklist = false;
        if (exportBtn) {
          exportBtn.disabled = false;
          exportBtn.innerHTML = `<span>📄</span> Export Tracklist (.txt)`;
        }
      }
    }

    function setStatus(msg, isLoading = false, type = "info") {
      const card = document.getElementById("statusCard");
      const box = document.getElementById("statusBox");
      const spinner = document.getElementById("statusSpinner");

      box.innerText = msg;
      if (typeof msg === "string" && msg.includes("Daily YouTube API quota reached")) {
        markQuotaExhausted();
      }
      isLoading ? spinner.classList.remove("hidden") : spinner.classList.add("hidden");

      if (type === "error") {
        card.className = "bg-rose-950/60 border border-rose-800 rounded-xl p-3 text-xs text-rose-200 flex items-center justify-between";
        box.className = "font-mono text-[11px] text-rose-300 font-semibold";
      } else if (type === "warning") {
        card.className = "bg-amber-950/50 border border-amber-800/80 rounded-xl p-3 text-xs text-amber-200 flex items-center justify-between";
        box.className = "font-mono text-[11px] text-amber-300 font-semibold";
      } else {
        card.className = "bg-slate-900/70 border border-slate-800 rounded-xl p-3 text-xs text-slate-300 flex items-center justify-between";
        box.className = "font-mono text-[11px] text-slate-400";
      }
    }

    function toggleDrawer() {
      const drawer = document.getElementById("sideDrawer");
      const overlay = document.getElementById("drawerOverlay");
      drawer.classList.toggle("-translate-x-full");
      overlay.classList.toggle("hidden");
    }

    function openAboutModal() {
      toggleDrawer();
      document.getElementById("aboutModal").classList.remove("hidden");
    }

    function closeAboutModal() {
      document.getElementById("aboutModal").classList.add("hidden");
    }

    function openTutorialModal() {
      const drawer = document.getElementById("sideDrawer");
      if (!drawer.classList.contains("-translate-x-full")) toggleDrawer();
      document.getElementById("tutorialModal").classList.remove("hidden");
    }

    function closeTutorialModal() {
      document.getElementById("tutorialModal").classList.add("hidden");
    }

    function closeSuccessModal() {
      document.getElementById("successModal").classList.add("hidden");
    }

    function requestStopMerge() {
      if (confirm("Are you sure you want to stop adding videos?")) {
        isMergeCancelled = true;
        const btn = document.getElementById("stopProcessBtn");
        btn.innerText = "Stopping...";
        btn.disabled = true;
      }
    }

    function navigateTo(view) {
      const drawer = document.getElementById("sideDrawer");
      if (!drawer.classList.contains("-translate-x-full")) toggleDrawer();

      document.getElementById("view-library").classList.add("hidden");
      document.getElementById("view-search").classList.add("hidden");
      document.getElementById("view-plans").classList.add("hidden");

      document.getElementById("nav-library").className = "w-full text-left px-3 py-2.5 rounded-lg text-xs font-bold text-slate-400 hover:bg-slate-800 flex items-center gap-3";
      document.getElementById("nav-search").className = "w-full text-left px-3 py-2.5 rounded-lg text-xs font-bold text-slate-400 hover:bg-slate-800 flex items-center gap-3";
      document.getElementById("nav-plans").className = "w-full text-left px-3 py-2.5 rounded-lg text-xs font-bold text-slate-400 hover:bg-slate-800 flex items-center justify-between";

      if (view === "library") {
        document.getElementById("view-library").classList.remove("hidden");
        document.getElementById("nav-library").className = "w-full text-left px-3 py-2.5 rounded-lg text-xs font-bold bg-slate-800 text-purple-300 flex items-center gap-3";
        document.getElementById("screenTitle").innerText = "My Library";
        if (!accessToken) {
          loadMyPlaylists(true);
          if (!isActiveBuildRunning) setStatus("Guest Mode — connect YouTube to load your library.", false);
        } else if (!isActiveBuildRunning) {
          setStatus(`Loaded ${libraryPlaylists.length} playlists from your library.`, false);
        }
      } else if (view === "search") {
        document.getElementById("view-search").classList.remove("hidden");
        document.getElementById("nav-search").className = "w-full text-left px-3 py-2.5 rounded-lg text-xs font-bold bg-slate-800 text-purple-300 flex items-center gap-3";
        document.getElementById("screenTitle").innerText = "Creator Explorer";
        if (!isActiveBuildRunning) {
          setStatus(currentCreatorData ? `Exploring ${currentCreatorData.snippet?.title || "creator"}.` : "Ready to search any creator, @handle, or URL.", false);
        }
      } else if (view === "plans") {
        document.getElementById("view-plans").classList.remove("hidden");
        document.getElementById("nav-plans").className = "w-full text-left px-3 py-2.5 rounded-lg text-xs font-bold bg-slate-800 text-amber-300 flex items-center justify-between";
        document.getElementById("screenTitle").innerText = "Plans & Quota";
        updateQuotaMonitorUI();
        if (!isActiveBuildRunning) setStatus("Plans & Quota Monitor.", false);
      }
    }

    function initTokenClient() {
      tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: activeClientId,
        scope: "https://www.googleapis.com/auth/youtube https://www.googleapis.com/auth/userinfo.email",
        callback: (resp) => {
          if (resp.error) {
            document.getElementById("authGateStatus").innerText = "Error: " + resp.error;
            return;
          }
          accessToken = resp.access_token;
          isGuestSession = false;
          const expiresInSec = resp.expires_in || 3500;
          const expiryTimestamp = Date.now() + (expiresInSec * 1000);
          localStorage.setItem("yt_access_token", accessToken);
          localStorage.setItem("yt_token_expiry", expiryTimestamp.toString());

          document.getElementById("authGateScreen").classList.add("hidden");
          updateSessionUI(true);
          setStatus("Connected successfully!", false);
          checkDeveloperAccountStatus();
          loadMyPlaylists(true);
        },
      });
    }

    let gsiLoadPromise = null;
    let isAuthLoading = false;

    function loadGoogleIdentity() {
      if (window.google?.accounts?.oauth2) return Promise.resolve();
      if (!gsiLoadPromise) {
        gsiLoadPromise = new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = "https://accounts.google.com/gsi/client";
          script.async = true;
          script.onload = () => resolve();
          script.onerror = () => {
            gsiLoadPromise = null;
            reject(new Error("Failed to load Google Identity Services."));
          };
          document.head.appendChild(script);
        });
      }
      return gsiLoadPromise;
    }

    async function handleAuth() {
      // If already loaded, trigger OAuth popup synchronously (avoids popup blockers)
      if (window.google?.accounts?.oauth2) {
        if (!tokenClient) initTokenClient();
        tokenClient.requestAccessToken();
        return;
      }

      if (isAuthLoading) return;
      isAuthLoading = true;
      const statusEl = document.getElementById("authGateStatus");

      try {
        if (statusEl) statusEl.innerText = "Loading Google Sign-In...";
        setStatus("Loading Google Sign-In...", true);
        await loadGoogleIdentity();
        if (statusEl) statusEl.innerText = "Secure authorization via Google Identity";
        setStatus("Opening Google Sign-In...", false);
        if (!tokenClient) initTokenClient();
        tokenClient.requestAccessToken();
      } catch (err) {
        const msg = "Could not load Google Sign-In. Check your connection and try again.";
        if (statusEl) statusEl.innerText = msg;
        setStatus(msg, false, "error");
      } finally {
        isAuthLoading = false;
      }
    }

    function disconnectAccount(showAlert = true) {
      localStorage.removeItem("yt_access_token");
      localStorage.removeItem("yt_token_expiry");
      accessToken = null;
      isGuestSession = false;

      const drawer = document.getElementById("sideDrawer");
      if (drawer && !drawer.classList.contains("-translate-x-full")) {
        toggleDrawer();
      }

      document.getElementById("authGateScreen").classList.remove("hidden");
      document.getElementById("libraryPlaylistsContainer").innerHTML = `<div class="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center text-xs text-slate-400">Connect account to view playlists.</div>`;
      updateSessionUI(false);

      const authStatus = document.getElementById("authGateStatus");
      if (showAlert) {
        setStatus("Session expired. Please reconnect.", false);
        if (authStatus) {
          authStatus.className = "text-xs font-medium text-amber-300 bg-amber-950/50 border border-amber-800/60 rounded-lg px-3 py-2";
          authStatus.innerText = "⚠️ Your YouTube session expired. Please reconnect to continue.";
        }
      } else {
        setStatus("Logged out.", false);
        if (authStatus) {
          authStatus.className = "text-[11px] font-mono text-slate-400";
          authStatus.innerText = "Secure authorization via Google Identity";
        }
      }
    }

    function getTrackedSources() {
      try {
        return JSON.parse(localStorage.getItem("yt_tracked_sources") || "{}");
      } catch (e) {
        return {};
      }
    }

    function saveTrackedSource(targetId, sourceInfo) {
      const sources = getTrackedSources();
      sources[targetId] = sourceInfo;
      localStorage.setItem("yt_tracked_sources", JSON.stringify(sources));
    }

    function parseTrackedSourceFromDescription(desc, title) {
      if (!desc) return null;
      const match = desc.match(/\[PS-SRC:([a-z_]+):([a-zA-Z0-9_,-]+)(?::filter=([^\]]+))?\]/);
      if (!match) return null;
      const sourceIds = match[2].split(",").filter(Boolean);
      if (!sourceIds.length) return null;
      const record = { type: match[1], sourceIds, title: title || "Synced Playlist" };
      if (match[3]) {
        try {
          record.titleFilter = decodeURIComponent(match[3]).toLowerCase();
        } catch (e) {
          record.titleFilter = match[3].toLowerCase();
        }
      }
      return record;
    }

    // ================= VIEW 1: LIBRARY LOGIC =================
    async function loadMyPlaylists(reset = false) {
      const container = document.getElementById("libraryPlaylistsContainer");

      if (!accessToken) {
        container.innerHTML = `<div class="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center text-xs text-slate-400">Browsing as Guest. Connect YouTube to load your library.</div>`;
        return;
      }

      const refreshBtn = document.getElementById("refreshBtn");
      refreshBtn.innerText = "⏳ Refreshing playlists...";
      refreshBtn.disabled = true;
      setStatus("Syncing playlists with YouTube...", true);

      if (reset) {
        libraryPlaylists = [];
        selectedLibraryIds.clear();
        nextLibraryPageToken = null;
      }

      try {
        let url = "https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&mine=true&maxResults=50";
        if (nextLibraryPageToken) url += `&pageToken=${nextLibraryPageToken}`;

        const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });

        if (res.status === 401) {
          disconnectAccount(true);
          return;
        }

        if (res.status === 403) {
          const errData = await res.json().catch(() => ({}));
          const reason = errData.error?.errors?.[0]?.reason || "quotaExceeded";
          const msg = reason === "quotaExceeded"
            ? "⚠️ Daily YouTube API quota reached. Enter a personal Client ID in the drawer or wait for the Midnight PST reset."
            : `⚠️ YouTube access denied: ${errData.error?.message || reason}`;

          setStatus(msg, false, "warning");
          if (libraryPlaylists.length === 0) {
            container.innerHTML = `<div class="bg-amber-950/40 border border-amber-800/70 rounded-xl p-4 text-center text-xs text-amber-200">${msg}</div>`;
          }
          return;
        }

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          const errMsg = errData.error?.message || `HTTP ${res.status}`;
          throw new Error(`YouTube API error (${errMsg})`);
        }

        const data = await res.json();
        nextLibraryPageToken = data.nextPageToken || null;

        const fetched = (data.items || []).map(p => ({
          id: p.id,
          title: p.snippet.title,
          description: p.snippet.description,
          count: p.contentDetails?.itemCount || 0,
          thumb: p.snippet.thumbnails?.medium?.url || p.snippet.thumbnails?.default?.url || ""
        }));
        libraryPlaylists = libraryPlaylists.concat(fetched);

        const trackedNow = getTrackedSources();
        fetched.forEach(pl => {
          if (!trackedNow[pl.id]) {
            const recovered = parseTrackedSourceFromDescription(pl.description, pl.title);
            if (recovered) saveTrackedSource(pl.id, recovered);
          }
        });

        renderLibraryPlaylists();

        const loadMoreBtn = document.getElementById("loadMoreLibraryBtn");
        nextLibraryPageToken ? loadMoreBtn.classList.remove("hidden") : loadMoreBtn.classList.add("hidden");
        setStatus(`Loaded ${libraryPlaylists.length} playlists from your library.`, false);
      } catch (err) {
        const msg = `Failed to load library: ${err.message}`;
        setStatus(msg, false, "error");
        if (libraryPlaylists.length === 0) {
          container.innerHTML = `<div class="bg-rose-950/40 border border-rose-800 rounded-xl p-4 text-center text-xs text-rose-200">⚠️ ${msg}</div>`;
        }
      } finally {
        refreshBtn.innerText = "Refresh";
        refreshBtn.disabled = false;
      }
    }

    function renderLibraryPlaylists() {
      const container = document.getElementById("libraryPlaylistsContainer");
      const localFilter = (document.getElementById("libraryLocalFilterInput")?.value || "").toLowerCase().trim();
      const trackedSources = getTrackedSources();
      container.innerHTML = "";
      document.getElementById("librarySelectedCount").innerText = `${selectedLibraryIds.size} selected`;

      const libEstBar = document.getElementById("libraryQuotaEstimatorBar");
      if (libEstBar) {
        let videoCount = 0;
        libraryPlaylists.forEach(pl => {
          if (selectedLibraryIds.has(pl.id)) {
            videoCount += parseInt(pl.count || 0, 10);
          }
        });
        const estUnits = videoCount > 0 ? 50 + (videoCount * 50) : 0;
        const label = videoCount === 1 ? "video" : "videos";
        libEstBar.innerHTML = `<span class="text-slate-400">Est. Quota Cost:</span> <span class="font-bold text-purple-300">${estUnits > 0 ? "~" : ""}${estUnits.toLocaleString()} units (${videoCount.toLocaleString()} ${label})</span>`;
      }

      const visiblePlaylists = localFilter
        ? libraryPlaylists.filter(p => p.title.toLowerCase().includes(localFilter))
        : libraryPlaylists;

      const selectAllBtn = document.querySelector("button[onclick*='toggleSelectAllLibrary']");
      if (selectAllBtn) {
        const allVisibleSelected = visiblePlaylists.length > 0 && visiblePlaylists.every(pl => selectedLibraryIds.has(pl.id));
        selectAllBtn.textContent = allVisibleSelected ? "Deselect All" : "Select All";
      }

      if (!visiblePlaylists.length) {
        container.innerHTML = `<div class="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center text-xs text-slate-400">No playlists found.</div>`;
        return;
      }

      visiblePlaylists.forEach(pl => {
        const isChecked = selectedLibraryIds.has(pl.id);
        const hasTrackedSource = !!trackedSources[pl.id];
        const safeId = escapeHtml(pl.id);
        const safeTitle = escapeHtml(pl.title);
        const safeThumb = escapeHtml(pl.thumb);

        const row = document.createElement("div");
        row.className = `flex flex-col gap-2 p-3 rounded-xl border text-xs cursor-pointer transition ${
          isChecked ? 'bg-purple-950/30 border-purple-600/70' : 'bg-slate-900 border-slate-800 hover:border-slate-700'
        }`;
        row.onclick = () => toggleLibrarySelection(pl.id);

        row.innerHTML = `
          <div class="flex items-start gap-3">
            <input type="checkbox" value="${safeId}" ${isChecked ? 'checked' : ''} onclick="event.stopPropagation(); toggleLibrarySelection('${safeId}')" class="mt-1 rounded border-slate-700 text-purple-600 w-4 h-4 shrink-0 cursor-pointer" />
            <img src="${safeThumb}" onclick="event.stopPropagation(); showPlaylistDetail('${safeId}')" class="w-16 h-11 object-cover rounded-lg bg-slate-950 shrink-0 cursor-pointer hover:opacity-80 transition" />
            <div class="flex-1 min-w-0" onclick="event.stopPropagation(); showPlaylistDetail('${safeId}')">
              <p class="font-bold text-slate-100 line-clamp-2 leading-snug">${safeTitle}</p>
              <p class="text-[11px] text-slate-400 mt-1">${Number(pl.count || 0)} videos • Tap to preview</p>
            </div>
          </div>
          ${hasTrackedSource ? `
            <div class="pt-2 border-t border-slate-800/80 flex items-center justify-between">
              <span class="text-[10px] text-purple-400 font-medium flex items-center gap-1">
                <span>🔗</span> Linked to Source
              </span>
              <button onclick="event.stopPropagation(); syncPlaylist('${safeId}')" class="bg-purple-950 hover:bg-purple-900 text-purple-300 border border-purple-700/60 px-2.5 py-1 rounded-lg text-[11px] font-semibold active:scale-95 transition">
                🔄 Check for New Videos
              </button>
            </div>
          ` : ''}
        `;
        container.appendChild(row);
      });
    }

    function showPlaylistDetail(id) {
      const pl = libraryPlaylists.find(p => p.id === id);
      if (!pl) return;
      openPreviewSheet(pl.id, pl.title, `${pl.count} videos in playlist`, pl.thumb, pl.description, `https://www.youtube.com/playlist?list=${pl.id}`, "playlist");
    }

    function toggleLibrarySelection(id) {
      selectedLibraryIds.has(id) ? selectedLibraryIds.delete(id) : selectedLibraryIds.add(id);

      const nameInput = document.getElementById("combinedTitleInput");
      if (nameInput) {
        if (selectedLibraryIds.size === 1) {
          const singleId = Array.from(selectedLibraryIds)[0];
          const found = libraryPlaylists.find(p => p.id === singleId);
          nameInput.value = found ? `${found.title} (Chronological)` : "";
        } else {
          nameInput.value = "";
        }
      }

      renderLibraryPlaylists();
    }

    function toggleSelectAllLibrary() {
      const selectAllBtn = document.querySelector("button[onclick*='toggleSelectAllLibrary']");
      const localFilter = (document.getElementById("libraryLocalFilterInput")?.value || "").toLowerCase().trim();
      const visiblePlaylists = localFilter
        ? libraryPlaylists.filter(p => p.title.toLowerCase().includes(localFilter))
        : libraryPlaylists;

      const allSelected = visiblePlaylists.length > 0 && visiblePlaylists.every(pl => selectedLibraryIds.has(pl.id));
      const nameInput = document.getElementById("combinedTitleInput");

      if (allSelected) {
        visiblePlaylists.forEach(pl => selectedLibraryIds.delete(pl.id));
        if (selectAllBtn) selectAllBtn.textContent = "Select All";
      } else {
        visiblePlaylists.forEach(pl => selectedLibraryIds.add(pl.id));
        if (selectAllBtn) selectAllBtn.textContent = "Deselect All";
      }

      if (nameInput) {
        nameInput.value = "";
      }

      renderLibraryPlaylists();
    }

    let isCombiningLibrary = false;

    async function combineLibraryPlaylists() {
      if (isCombiningLibrary) return;

      if (!accessToken) {
        alert("Please connect your YouTube account to compile playlists.");
        handleAuth();
        return;
      }

      const sub = getSubscriptionData();
      const plan = PLAN_LIMITS[sub.plan] || PLAN_LIMITS.starter;
      const usage = getDailyCreationUsage();

      if (usage.count >= plan.maxPlaylistsPerDay) {
        alert(`You have reached your daily creation limit (${plan.maxPlaylistsPerDay} playlists/day on ${plan.name}). Upgrade your plan in Plans & Quota Monitor to unlock higher limits.`);
        navigateTo("plans");
        return;
      }

      if (selectedLibraryIds.size < 1) return alert("Select at least one playlist to combine.");
      let title = document.getElementById("combinedTitleInput")?.value?.trim() || "";

      if (!title) {
        if (selectedLibraryIds.size === 1) {
          const singleId = Array.from(selectedLibraryIds)[0];
          const found = libraryPlaylists.find(p => p.id === singleId);
          title = found ? `${found.title} (Chronological)` : "My Playlist";
        } else {
          const names = Array.from(selectedLibraryIds)
            .map(id => libraryPlaylists.find(p => p.id === id)?.title)
            .filter(Boolean);
          title = names.slice(0, 2).join(" + ") + (names.length > 2 ? ` & ${names.length - 2} more` : "");
        }
      }

      const sortOrder = document.getElementById("librarySortOrder").value;
      const privacyStatus = document.getElementById("libraryPrivacyStatus")?.value || "private";

      const confirmAction = confirm(`Create "${title}" (${privacyStatus}) by combining ${selectedLibraryIds.size} playlist(s)?`);
      if (!confirmAction) return;

      const btn = document.getElementById("libraryCombineBtn");
      const originalText = btn.innerText;

      isCombiningLibrary = true;
      btn.disabled = true;
      btn.innerText = "⏳ Combining...";
      btn.classList.add("opacity-60", "cursor-not-allowed");

      try {
        await executeBatchMerge([...selectedLibraryIds], title, sortOrder, "playlists", privacyStatus);
        selectedLibraryIds.clear();
        document.getElementById("combinedTitleInput").value = "";
        await loadMyPlaylists(true);
      } finally {
        isCombiningLibrary = false;
        btn.disabled = false;
        btn.innerText = originalText;
        btn.classList.remove("opacity-60", "cursor-not-allowed");
      }
    }
    // ================= SMART DELTA SYNC ENGINE =================
    let isSyncingPlaylist = false;

    async function syncPlaylist(targetPlaylistId) {
      if (isSyncingPlaylist) return;
      if (!accessToken) {
        setStatus("Connect your YouTube account to run Delta Sync.", false, "warning");
        handleAuth();
        return;
      }

      const trackedSources = getTrackedSources();
      const sourceMeta = trackedSources[targetPlaylistId];
      if (!sourceMeta) {
        setStatus("No source playlist tracked for this item.", false, "warning");
        return;
      }

      const siblingIds = Array.isArray(sourceMeta.siblingIds) && sourceMeta.siblingIds.length > 0
        ? sourceMeta.siblingIds
        : [targetPlaylistId];
      const titleFilter = (sourceMeta.titleFilter || "").toLowerCase().trim();

      const progressModal = document.getElementById("progressModal");
      const progressFill = document.getElementById("progressBarFill");
      const progressTitle = document.getElementById("progressModalTitle");
      const progressSubtitle = document.getElementById("progressModalSubtitle");
      const progressCount = document.getElementById("progressCountLabel");
      const stopBtn = document.getElementById("stopProcessBtn");

      isSyncingPlaylist = true;
      isActiveBuildRunning = true;
      isMergeCancelled = false;
      stopBtn.innerText = "🛑 Stop Process";
      stopBtn.disabled = false;

      progressModal.classList.remove("hidden");
      progressFill.style.width = "0%";
      progressTitle.innerText = "Checking Source for New Videos...";
      progressSubtitle.innerText = siblingIds.length > 1
        ? `Comparing source uploads across all ${siblingIds.length} parts...`
        : "Reading source uploads and comparing...";
      progressCount.innerText = "0 of 0 new videos added";

      const handleSyncApiError = async (res) => {
        if (res.status === 401) {
          disconnectAccount(true);
          return true;
        }
        if (res.status === 403) {
          const errData = await res.json().catch(() => ({}));
          const reason = errData.error?.errors?.[0]?.reason || "quotaExceeded";
          const msg = reason === "quotaExceeded"
            ? "⚠️ Daily YouTube API quota reached during Delta Sync. Try again after Midnight PST."
            : `⚠️ YouTube access denied: ${errData.error?.message || reason}`;
          setStatus(msg, false, "warning");
          return true;
        }
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error?.message || `HTTP ${res.status}`);
        }
        return false;
      };

      try {
        const existingVideoIds = new Set();
        const siblingLists = [];

        for (const sibId of siblingIds) {
          if (isMergeCancelled) break;
          const sibEntry = { id: sibId, items: [] };
          let token = "";
          do {
            if (isMergeCancelled) break;
            let url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${sibId}&maxResults=50`;
            if (token) url += `&pageToken=${token}`;
            const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
            if (await handleSyncApiError(res)) return;

            const data = await res.json();
            (data.items || []).forEach(item => {
              const vId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId || null;
              if (vId) existingVideoIds.add(vId);
              const ts = isUnavailableVideo(item) ? null : getSafeTimestamp(item);
              sibEntry.items.push({ id: vId, publishedAt: ts });
            });
            token = data.nextPageToken;
          } while (token);
          siblingLists.push(sibEntry);
        }

        if (isMergeCancelled) {
          setStatus("Delta Sync cancelled.", false, "warning");
          return;
        }

        let sourceVideos = [];
        const sourceIds = Array.isArray(sourceMeta.sourceIds) ? sourceMeta.sourceIds : [sourceMeta.sourceIds];

        for (const sId of sourceIds) {
          if (isMergeCancelled) break;
          let sToken = "";
          do {
            if (isMergeCancelled) break;
            let url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${sId}&maxResults=50`;
            if (sToken) url += `&pageToken=${sToken}`;
            const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
            if (await handleSyncApiError(res)) return;

            const data = await res.json();
            for (const item of (data.items || [])) {
              if (isUnavailableVideo(item)) continue;
              if (titleFilter && !(item.snippet?.title || "").toLowerCase().includes(titleFilter)) continue;
              const vId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
              if (!vId) continue;
              sourceVideos.push({ id: vId, publishedAt: getSafeTimestamp(item) });
            }
            sToken = data.nextPageToken;
          } while (sToken);
        }

        if (isMergeCancelled) {
          setStatus("Delta Sync cancelled.", false, "warning");
          return;
        }

        const newVideos = sourceVideos.filter(v => !existingVideoIds.has(v.id));
        const uniqueMap = new Map();
        newVideos.forEach(v => { if (!uniqueMap.has(v.id)) uniqueMap.set(v.id, v); });
        let finalNewVideos = Array.from(uniqueMap.values());

        if (finalNewVideos.length === 0) {
          setStatus("Your playlist is already up-to-date! No new uploads found.", false);
          return;
        }

        // Auto-detect whether this playlist is sorted Oldest-first or Newest-first
        const validExistingTs = siblingLists
          .flatMap(s => s.items)
          .map(i => i.publishedAt)
          .filter(ts => ts !== null);
        let ascPairs = 0;
        let descPairs = 0;
        for (let i = 1; i < validExistingTs.length; i++) {
          if (validExistingTs[i] > validExistingTs[i - 1]) ascPairs++;
          else if (validExistingTs[i] < validExistingTs[i - 1]) descPairs++;
        }
        const isNewestFirst = descPairs > ascPairs;

        finalNewVideos.sort((a, b) => {
          if (a.publishedAt === null && b.publishedAt === null) return 0;
          if (a.publishedAt === null) return 1;
          if (b.publishedAt === null) return -1;
          return isNewestFirst ? b.publishedAt - a.publishedAt : a.publishedAt - b.publishedAt;
        });

        const sub = getSubscriptionData();
        const plan = PLAN_LIMITS[sub.plan] || PLAN_LIMITS.starter;
        const maxSyncBatch = plan.maxVideosPerBatch || 20;
        const totalFound = finalNewVideos.length;
        let capNote = "";

        if (finalNewVideos.length > maxSyncBatch) {
          finalNewVideos = finalNewVideos.slice(0, maxSyncBatch);
          capNote = `\n\n(${plan.name} caps each sync at ${maxSyncBatch} videos; ${totalFound - maxSyncBatch} remaining can be synced in a follow-up run.)`;
        }

        const estCost = finalNewVideos.length * 50;
        const orderLabel = isNewestFirst ? "Newest to Oldest" : "Oldest to Newest";
        const filterNote = titleFilter ? ` matching "${titleFilter}"` : "";
        const confirmSync = confirm(`Found ${totalFound} missing/new video(s)${filterNote}! Inserting ${finalNewVideos.length} in exact chronological order (${orderLabel}) uses ~${estCost.toLocaleString()} API quota units (instead of regenerating from scratch).${capNote}\n\nProceed?`);
        if (!confirmSync) {
          setStatus("Delta Sync cancelled.", false);
          return;
        }

        progressTitle.innerText = "Inserting Episodes in Order...";
        let inserted = 0;
        let failed = 0;
        let hitQuotaLimit = false;
        const total = finalNewVideos.length;

        for (const item of finalNewVideos) {
          if (isMergeCancelled) break;

          // Pick matching part for multi-part playlists
          let targetSibling = siblingLists[siblingLists.length - 1];
          if (siblingLists.length > 1 && item.publishedAt !== null) {
            for (const sib of siblingLists) {
              let lastValidTs = null;
              for (let i = sib.items.length - 1; i >= 0; i--) {
                if (sib.items[i].publishedAt !== null) {
                  lastValidTs = sib.items[i].publishedAt;
                  break;
                }
              }
              if (lastValidTs !== null) {
                const fitsHere = isNewestFirst
                  ? item.publishedAt >= lastValidTs
                  : item.publishedAt <= lastValidTs;
                if (fitsHere) {
                  targetSibling = sib;
                  break;
                }
              }
            }
          }

          // Calculate exact 0-based chronological slot inside the target playlist
          let insertPos = null;
          if (item.publishedAt !== null) {
            const idx = targetSibling.items.findIndex(existing =>
              existing.publishedAt !== null && (
                isNewestFirst
                  ? existing.publishedAt < item.publishedAt
                  : existing.publishedAt > item.publishedAt
              )
            );
            if (idx !== -1) insertPos = idx;
          }

          try {
            const ok = await insertVideoToPlaylist(targetSibling.id, item.id, insertPos);
            if (ok) {
              inserted++;
              const insertedRecord = { id: item.id, publishedAt: item.publishedAt };
              if (insertPos !== null) {
                targetSibling.items.splice(insertPos, 0, insertedRecord);
              } else {
                targetSibling.items.push(insertedRecord);
              }
            } else {
              failed++;
            }
          } catch (err) {
            if (err.message === "QUOTA_EXCEEDED") {
              hitQuotaLimit = true;
              break;
            }
            throw err;
          }

          const pct = Math.round(((inserted + failed) / total) * 100);
          progressFill.style.width = `${pct}%`;
          progressSubtitle.innerText = `Inserting episode in chronological order (${pct}%)...`;
          progressCount.innerText = `${inserted} of ${total} new videos added`;
        }

        if (inserted > 0) {
          recordCreationUsage(inserted, 0);
        }

        const failNote = failed > 0 ? ` (${failed} skipped by YouTube)` : "";
        setStatus(
          hitQuotaLimit
            ? `⚠️ Daily YouTube API quota reached. Inserted ${inserted} of ${total} episodes before stopping.`
            : (isMergeCancelled
              ? `Sync stopped early. Inserted ${inserted} of ${total} episodes.`
              : `Sync complete! Inserted ${inserted} episode(s) in chronological order${failNote}.`),
          false,
          (hitQuotaLimit || isMergeCancelled || failed > 0) ? "warning" : "info"
        );
        if (!hitQuotaLimit) await loadMyPlaylists(true);
      } catch (err) {
        if (err.message !== "AUTH_EXPIRED") {
          setStatus(`Delta Sync failed: ${err.message}`, false, "error");
        }
      } finally {
        isSyncingPlaylist = false;
        isActiveBuildRunning = false;
        progressModal.classList.add("hidden");
      }
    }

    // ================= VIEW 2: CREATOR EXPLORER LOGIC =================

let isSearchingCreator = false;

    function parseCreatorInput(raw) {
      let cleaned = (raw || "").trim();

      // Match direct /channel/UC... URLs or raw 24-char Channel IDs
      const channelIdMatch = cleaned.match(/(?:youtube\.com\/channel\/|^)(UC[a-zA-Z0-9_-]{22})(?:[/?#&]|$)/i);
      if (channelIdMatch) {
        return { type: "id", value: channelIdMatch[1] };
      }

      // Match /@handle URLs (with or without /videos, /playlists, query params)
      const urlHandleMatch = cleaned.match(/youtube\.com\/@([^/?#&\s]+)/i);
      if (urlHandleMatch) {
        return { type: "handle", value: decodeURIComponent(urlHandleMatch[1]) };
      }

      // Match legacy /c/name or /user/name URLs
      const legacyUrlMatch = cleaned.match(/youtube\.com\/(?:c|user)\/([^/?#&\s]+)/i);
      if (legacyUrlMatch) {
        return { type: "query", value: decodeURIComponent(legacyUrlMatch[1]) };
      }

      // Match direct @handle input
      if (cleaned.startsWith("@")) {
        return { type: "handle", value: cleaned.replace(/^@+/, "").split(/[/?#&\s]/)[0] };
      }

      return { type: "query", value: cleaned };
    }

    async function executeCreatorSearch() {
      if (isSearchingCreator) return;

      const rawInput = document.getElementById("searchCreatorInput").value.trim();
      if (!rawInput) {
        setStatus("Please enter a creator name, @handle, or channel URL.", false, "warning");
        return;
      }

      const parsed = parseCreatorInput(rawInput);
      if (!parsed.value) {
        setStatus("Could not read a valid channel name or handle from that input.", false, "warning");
        return;
      }

      const btn = document.getElementById("creatorSearchBtn");
      const originalHtml = btn ? btn.innerHTML : "";

      isSearchingCreator = true;
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<span>⏳</span> Searching...`;
        btn.classList.add("opacity-60", "cursor-not-allowed");
      }

      setStatus(`Finding creator "${parsed.value}"...`, true);
      const authHeader = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};

      const handleApiError = async (res) => {
        if (res.status === 401 && accessToken) {
          disconnectAccount(true);
          return true;
        }
        if (res.status === 403) {
          const errData = await res.json().catch(() => ({}));
          const reason = errData.error?.errors?.[0]?.reason || "quotaExceeded";
          const msg = reason === "quotaExceeded"
            ? "⚠️ Daily YouTube API quota reached. Enter a personal Client ID in the drawer or wait for the Midnight PST reset."
            : `⚠️ YouTube access denied: ${errData.error?.message || reason}`;
          setStatus(msg, false, "warning");
          return true;
        }
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error?.message || `HTTP ${res.status}`);
        }
        return false;
      };

      try {
        currentCreatorData = null;

        // 1. Direct Channel ID lookup (1 quota unit)
        if (parsed.type === "id") {
          const idRes = await fetch(withGuestKey(`https://www.googleapis.com/youtube/v3/channels?part=snippet,contentDetails,statistics&id=${encodeURIComponent(parsed.value)}`), {
            headers: authHeader
          });
          if (await handleApiError(idRes)) return;

          const idData = await idRes.json();
          if (idData.items && idData.items.length > 0) {
            currentCreatorData = idData.items[0];
          }
        }

        // 2. Handle lookup (1 quota unit) if input is a @handle or single-word name
        if (!currentCreatorData && (parsed.type === "handle" || (parsed.type === "query" && !parsed.value.includes(" ")))) {
          const handleRes = await fetch(withGuestKey(`https://www.googleapis.com/youtube/v3/channels?part=snippet,contentDetails,statistics&forHandle=${encodeURIComponent(parsed.value)}`), {
            headers: authHeader
          });
          if (await handleApiError(handleRes)) return;

          const handleData = await handleRes.json();
          if (handleData.items && handleData.items.length > 0) {
            currentCreatorData = handleData.items[0];
          }
        }

        // 3. Fallback to channel search (100 quota units)
        if (!currentCreatorData) {
          const chRes = await fetch(withGuestKey(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=channel&q=${encodeURIComponent(parsed.value)}&maxResults=1`), {
            headers: authHeader
          });
          if (await handleApiError(chRes)) return;

          const chData = await chRes.json();
          if (!chData.items || chData.items.length === 0) {
            setStatus(`No YouTube channel found matching "${parsed.value}".`, false, "warning");
            return;
          }
          const channelId = chData.items[0].id?.channelId || chData.items[0].snippet?.channelId;

          const detailsRes = await fetch(withGuestKey(`https://www.googleapis.com/youtube/v3/channels?part=snippet,contentDetails,statistics&id=${channelId}`), {
            headers: authHeader
          });
          if (await handleApiError(detailsRes)) return;

          const details = await detailsRes.json();
          if (!details.items || details.items.length === 0) {
            setStatus("Creator details could not be retrieved.", false, "error");
            return;
          }
          currentCreatorData = details.items[0];
        }

        totalCreatorVideosCount = parseInt(currentCreatorData.statistics?.videoCount || 0, 10);
        document.getElementById("creatorTitle").innerText = currentCreatorData.snippet?.title || "Creator";
        document.getElementById("creatorAvatar").src = currentCreatorData.snippet?.thumbnails?.default?.url || "";
        document.getElementById("creatorStats").innerText = `${Number(currentCreatorData.statistics?.subscriberCount || 0).toLocaleString()} subscribers • ${totalCreatorVideosCount.toLocaleString()} total videos`;
        document.getElementById("creatorResultsArea").classList.remove("hidden");

        selectedCreatorItemIds.clear();
        updateCreatorSelectedBadge();

        activeInspectedPlaylist = null;
        document.getElementById("videoSourceBanner").classList.add("hidden");

        creatorPlaylists = [];
        nextCreatorPlaylistsPageToken = null;
        creatorVideos = [];
        nextCreatorVideosPageToken = null;

        if (creatorMode === "playlists") {
          resetAndLoadCreatorPlaylists();
        } else {
          resetAndLoadCreatorVideos();
        }
      } catch (err) {
        setStatus(`Search failed: ${err.message}`, false, "error");
      } finally {
        isSearchingCreator = false;
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = originalHtml;
          btn.classList.remove("opacity-60", "cursor-not-allowed");
        }
      }
    }
    function toggleCreatorItemSelection(id) {
      if (selectedCreatorItemIds.has(id)) {
        selectedCreatorItemIds.delete(id);
      } else {
        selectedCreatorItemIds.add(id);
      }
      updateCreatorSelectedBadge();
      renderCreatorList();
    }

    function updateCreatorSelectedBadge() {
      const badge = document.getElementById("creatorSelectedBadge");
      if (badge) {
        badge.innerText = `${selectedCreatorItemIds.size} selected`;
      }
      const estBar = document.getElementById("quotaEstimatorBar");
      if (estBar) {
        let videoCount = 0;
        if (creatorMode === "playlists") {
          creatorPlaylists.forEach(pl => {
            if (selectedCreatorItemIds.has(pl.id)) {
              videoCount += parseInt(pl.contentDetails?.itemCount || 0, 10);
            }
          });
        } else {
          videoCount = selectedCreatorItemIds.size;
        }
        const estUnits = videoCount > 0 ? 50 + (videoCount * 50) : 0;
        const label = videoCount === 1 ? "video" : "videos";
        estBar.innerHTML = `<span class="text-slate-400">Est. Quota Cost:</span> <span class="font-bold text-purple-300">${estUnits > 0 ? "~" : ""}${estUnits.toLocaleString()} units (${videoCount.toLocaleString()} ${label})</span>`;
      }
    }

    function setCreatorMode(mode) {
      creatorMode = mode;
      selectedCreatorItemIds.clear();
      updateCreatorSelectedBadge();

      if (mode === "playlists") {
        activeInspectedPlaylist = null;
        document.getElementById("videoSourceBanner").classList.add("hidden");
        document.getElementById("mode-playlists").className = "py-2 rounded-lg text-xs font-bold bg-purple-600 text-white";
        document.getElementById("mode-videos").className = "py-2 rounded-lg text-xs font-bold text-slate-400";
        resetAndLoadCreatorPlaylists();
      } else {
        document.getElementById("mode-videos").className = "py-2 rounded-lg text-xs font-bold bg-purple-600 text-white";
        document.getElementById("mode-playlists").className = "py-2 rounded-lg text-xs font-bold text-slate-400";

        creatorVideos = [];
        nextCreatorVideosPageToken = null;

        const keyword = document.getElementById("searchKeywordInput").value.trim().toLowerCase();
        if (!activeInspectedPlaylist && keyword && creatorPlaylists.length > 0) {
          const match = creatorPlaylists.find(p => p.snippet.title.toLowerCase().includes(keyword));
          if (match) {
            inspectPlaylistVideos(match.id, match.snippet.title);
            return;
          }
        }

        resetAndLoadCreatorVideos();
      }
    }

    function inspectPlaylistVideos(playlistId, playlistTitle) {
      activeInspectedPlaylist = { id: playlistId, title: playlistTitle };
      creatorMode = "videos";

      document.getElementById("mode-videos").className = "py-2 rounded-lg text-xs font-bold bg-purple-600 text-white";
      document.getElementById("mode-playlists").className = "py-2 rounded-lg text-xs font-bold text-slate-400";

      document.getElementById("videoSourceTitle").innerText = playlistTitle;
      document.getElementById("videoSourceBanner").classList.remove("hidden");

      selectedCreatorItemIds.clear();
      updateCreatorSelectedBadge();
      resetAndLoadCreatorVideos();
    }

    function resetVideoSourceToUploads() {
      activeInspectedPlaylist = null;
      document.getElementById("videoSourceBanner").classList.add("hidden");
      resetAndLoadCreatorVideos();
    }

    function resetAndLoadCreatorPlaylists() {
      creatorPlaylists = [];
      nextCreatorPlaylistsPageToken = null;
      selectedCreatorItemIds.clear();
      updateCreatorSelectedBadge();
      document.getElementById("creatorItemsList").innerHTML = "";
      fetchNextCreatorBatch();
    }

    function resetAndLoadCreatorVideos() {
      creatorVideos = [];
      nextCreatorVideosPageToken = null;
      selectedCreatorItemIds.clear();
      updateCreatorSelectedBadge();
      document.getElementById("creatorItemsList").innerHTML = "";
      fetchNextCreatorBatch();
    }

   async function fetchNextCreatorBatch() {
      if (!currentCreatorData) return;

      const keyword = document.getElementById("searchKeywordInput").value.trim();
      const loadMoreBtn = document.getElementById("loadMoreCreatorBtn");
      const listEl = document.getElementById("creatorItemsList");
      const authHeader = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};

      const isCurrentListEmpty = () =>
        creatorMode === "playlists" ? creatorPlaylists.length === 0 : creatorVideos.length === 0;

      const handleApiError = async (res) => {
        if (res.status === 401 && accessToken) {
          disconnectAccount(true);
          return true;
        }
        if (res.status === 403) {
          const errData = await res.json().catch(() => ({}));
          const reason = errData.error?.errors?.[0]?.reason || "quotaExceeded";
          const msg = reason === "quotaExceeded"
            ? "⚠️ Daily YouTube API quota reached. Enter a personal Client ID in the drawer or wait for the Midnight PST reset."
            : `⚠️ YouTube access denied: ${errData.error?.message || reason}`;
          setStatus(msg, false, "warning");
          if (isCurrentListEmpty()) {
            listEl.innerHTML = `<div class="bg-amber-950/40 border border-amber-800/70 rounded-xl p-4 text-center text-xs text-amber-200">${msg}</div>`;
          }
          return true;
        }
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error?.message || `HTTP ${res.status}`);
        }
        return false;
      };

      loadMoreBtn.disabled = true;

      try {
        if (creatorMode === "playlists") {
          setStatus(`Loading creator playlists...`, true);
          let url = `https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&channelId=${currentCreatorData.id}&maxResults=50`;
          if (nextCreatorPlaylistsPageToken) url += `&pageToken=${nextCreatorPlaylistsPageToken}`;

          const res = await fetch(withGuestKey(url), { headers: authHeader });
          if (await handleApiError(res)) return;

          const data = await res.json();
          nextCreatorPlaylistsPageToken = data.nextPageToken || null;

          const rawItems = data.items || [];
          const kw = (keyword || "").trim().toLowerCase();
          const items = kw
            ? rawItems.filter(p => (p.snippet?.title || "").toLowerCase().includes(kw))
            : rawItems;
          creatorPlaylists = creatorPlaylists.concat(items);
          renderCreatorList();

          nextCreatorPlaylistsPageToken ? loadMoreBtn.classList.remove("hidden") : loadMoreBtn.classList.add("hidden");
          loadMoreBtn.innerText = "⬇️ Load More Playlists (Next 50)";
          setStatus(`Loaded ${creatorPlaylists.length} ${creatorPlaylists.length === 1 ? "playlist" : "playlists"}.`, false);
        } else {
          if (activeInspectedPlaylist) {
            setStatus(`Loading episodes from "${activeInspectedPlaylist.title}"...`, true);
            let url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${activeInspectedPlaylist.id}&maxResults=50`;
            if (nextCreatorVideosPageToken) url += `&pageToken=${nextCreatorVideosPageToken}`;

            const res = await fetch(withGuestKey(url), { headers: authHeader });
            if (await handleApiError(res)) return;

            const data = await res.json();
            nextCreatorVideosPageToken = data.nextPageToken || null;

            creatorVideos = creatorVideos.concat(data.items || []);
            renderCreatorList();

            nextCreatorVideosPageToken ? loadMoreBtn.classList.remove("hidden") : loadMoreBtn.classList.add("hidden");
            loadMoreBtn.innerText = "⬇️ Load More Episodes (Next 50)";
            setStatus(`Loaded ${creatorVideos.length} ${creatorVideos.length === 1 ? "video" : "videos"} from "${activeInspectedPlaylist.title}".`, false);
          } else if (keyword) {
            setStatus(`Searching all ${totalCreatorVideosCount} videos for "${keyword}"...`, true);
            let url = `https://www.googleapis.com/youtube/v3/search?part=snippet&channelId=${currentCreatorData.id}&q=${encodeURIComponent(keyword)}&type=video&maxResults=50`;
            if (nextCreatorVideosPageToken) url += `&pageToken=${nextCreatorVideosPageToken}`;

            const res = await fetch(withGuestKey(url), { headers: authHeader });
            if (await handleApiError(res)) return;

            const data = await res.json();
            nextCreatorVideosPageToken = data.nextPageToken || null;

            const transformed = (data.items || []).map(item => ({
              id: item.id.videoId,
              snippet: item.snippet,
              contentDetails: { videoId: item.id.videoId, videoPublishedAt: item.snippet.publishedAt }
            }));

            creatorVideos = creatorVideos.concat(transformed);
            renderCreatorList();

            nextCreatorVideosPageToken ? loadMoreBtn.classList.remove("hidden") : loadMoreBtn.classList.add("hidden");
            loadMoreBtn.innerText = "⬇️ Load More Matching Videos";
            setStatus(`Found ${creatorVideos.length} ${creatorVideos.length === 1 ? "video" : "videos"} matching "${keyword}".`, false);
          } else {
            setStatus(`Loading recent uploads...`, true);
            const uploadsId = currentCreatorData.contentDetails?.relatedPlaylists?.uploads;
            if (!uploadsId) {
              setStatus("Could not retrieve channel uploads feed.", false, "warning");
              return;
            }

            let url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${uploadsId}&maxResults=50`;
            if (nextCreatorVideosPageToken) url += `&pageToken=${nextCreatorVideosPageToken}`;

            const res = await fetch(withGuestKey(url), { headers: authHeader });
            if (await handleApiError(res)) return;

            const data = await res.json();
            nextCreatorVideosPageToken = data.nextPageToken || null;

            creatorVideos = creatorVideos.concat(data.items || []);
            renderCreatorList();

            nextCreatorVideosPageToken ? loadMoreBtn.classList.remove("hidden") : loadMoreBtn.classList.add("hidden");
            loadMoreBtn.innerText = "⬇️ Load More Videos (Next 50)";
            setStatus(`Displaying ${creatorVideos.length} of ${totalCreatorVideosCount.toLocaleString()} uploads.`, false);
          }
        }
      } catch (err) {
        const msg = `Failed to load creator content: ${err.message}`;
        setStatus(msg, false, "error");
        if (isCurrentListEmpty()) {
          listEl.innerHTML = `<div class="bg-rose-950/40 border border-rose-800 rounded-xl p-4 text-center text-xs text-rose-200">⚠️ ${msg}</div>`;
        }
      } finally {
        loadMoreBtn.disabled = false;
      }
    }

    function escapeHtml(str) {
      return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function inspectCreatorPlaylistById(id) {
      const pl = creatorPlaylists.find(p => p.id === id);
      inspectPlaylistVideos(id, pl?.snippet?.title || "Playlist");
    }

    function renderCreatorList() {
      const list = document.getElementById("creatorItemsList");
      const localFilter = (document.getElementById("creatorLocalFilterInput")?.value || "").toLowerCase().trim();
      list.innerHTML = "";
      const isPlMode = creatorMode === "playlists";
      const sourceItems = isPlMode ? creatorPlaylists : creatorVideos;

      const visibleItems = localFilter
        ? sourceItems.filter(item => (item.snippet?.title || "").toLowerCase().includes(localFilter))
        : sourceItems;

      const selectBtn = document.querySelector("button[onclick*='toggleSelectAllCreatorItems']");
      if (selectBtn) {
        const allSelected = visibleItems.length > 0 && visibleItems.every(item => {
          const itemId = isPlMode ? item.id : (item.snippet?.resourceId?.videoId || item.contentDetails?.videoId || item.id?.videoId || item.id);
          return itemId && selectedCreatorItemIds.has(itemId);
        });
        selectBtn.textContent = allSelected ? "Deselect All" : "Select All";
      }

      const countEl = document.getElementById("contentCountLabel");
      if (isPlMode) {
        if (countEl) countEl.innerText = `${creatorPlaylists.length} ${creatorPlaylists.length === 1 ? "playlist" : "playlists"} loaded`;
      } else {
        const hasKeyword = !!(document.getElementById("searchKeywordInput")?.value || "").trim();
        const showChannelTotal = !activeInspectedPlaylist && !hasKeyword && totalCreatorVideosCount;
        const totalNote = showChannelTotal ? ` / ${totalCreatorVideosCount.toLocaleString()} total` : "";
        if (countEl) countEl.innerText = `${creatorVideos.length} ${creatorVideos.length === 1 ? "video" : "videos"} loaded${totalNote}`;
      }

      if (!visibleItems.length) {
        list.innerHTML = `<div class="p-3 text-center text-xs text-slate-500">No matching items found.</div>`;
        return;
      }

      visibleItems.forEach(item => {
        const id = isPlMode ? item.id : (item.snippet?.resourceId?.videoId || item.contentDetails?.videoId || item.id);
        if (!id) return;

        const title = item.snippet?.title || "Untitled";
        const safeId = escapeHtml(id);
        const safeTitle = escapeHtml(title);
        const safeThumb = escapeHtml(item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url || "");
        const plCount = item.contentDetails?.itemCount || 0;
        const subtitle = isPlMode ? `${plCount} ${plCount === 1 ? "video" : "videos"}` : "Single Video";
        const rawDate = item.contentDetails?.videoPublishedAt || item.snippet?.publishedAt || "";
        const publishedDate = rawDate ? new Date(rawDate).toLocaleDateString() : "";
        const isChecked = selectedCreatorItemIds.has(id);

        const row = document.createElement("div");
        row.className = `flex flex-col gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition ${
          isChecked ? 'bg-purple-950/30 border-purple-600/70' : 'bg-slate-950 border-slate-800 hover:border-slate-700'
        }`;
        row.onclick = () => toggleCreatorItemSelection(id);

        row.innerHTML = `
          <div class="flex items-start gap-3">
            <input type="checkbox" value="${safeId}" ${isChecked ? 'checked' : ''} onclick="event.stopPropagation(); toggleCreatorItemSelection('${safeId}')" class="mt-1 rounded border-slate-700 text-purple-600 w-4 h-4 shrink-0 cursor-pointer" />
            <img src="${safeThumb}" onclick="event.stopPropagation(); showCreatorItemDetail('${safeId}')" class="w-16 h-11 object-cover rounded-lg bg-slate-900 shrink-0 cursor-pointer hover:opacity-80 transition" />
            <div class="flex-1 min-w-0" onclick="event.stopPropagation(); showCreatorItemDetail('${safeId}')">
              <span class="font-bold text-slate-100 block line-clamp-2 leading-snug">${safeTitle}</span>
              <span class="text-[11px] text-slate-500 mt-1 block">${escapeHtml(subtitle)} ${publishedDate ? '• ' + escapeHtml(publishedDate) : ''}</span>
            </div>
          </div>
          ${isPlMode ? `
            <div class="pt-1.5 border-t border-slate-800 flex items-center justify-end">
              <button type="button"
                onclick="event.stopPropagation(); inspectCreatorPlaylistById('${safeId}')"
                class="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-2 py-1 rounded-md text-[11px] font-semibold active:scale-95 transition flex items-center gap-1">
                <span>🔍 Inspect</span>
              </button>
            </div>
          ` : ''}
        `;
        list.appendChild(row);
      });
    }

    function showCreatorItemDetail(id) {
      const isPlMode = creatorMode === "playlists";
      if (isPlMode) {
        const pl = creatorPlaylists.find(p => p.id === id);
        if (!pl) return;
        openPreviewSheet(
          pl.id,
          pl.snippet?.title || "Playlist",
          `${currentCreatorData?.snippet?.title || "Creator"} • ${pl.contentDetails?.itemCount || 0} videos`,
          pl.snippet?.thumbnails?.medium?.url || pl.snippet?.thumbnails?.default?.url || "",
          pl.snippet?.description || "No description provided.",
          `https://www.youtube.com/playlist?list=${pl.id}`,
          "playlist"
        );
      } else {
        const vid = creatorVideos.find(v => (v.snippet?.resourceId?.videoId === id || v.contentDetails?.videoId === id || v.id === id));
        if (!vid) return;
        const rawDate = vid.contentDetails?.videoPublishedAt || vid.snippet?.publishedAt || "";
        const dateStr = rawDate ? new Date(rawDate).toLocaleDateString() : "";
        const vId = vid.contentDetails?.videoId || vid.snippet?.resourceId?.videoId || vid.id;
        openPreviewSheet(
          vId,
          vid.snippet?.title || "Video",
          `${currentCreatorData?.snippet?.title || "Creator"} • ${dateStr}`,
          vid.snippet?.thumbnails?.medium?.url || vid.snippet?.thumbnails?.default?.url || "",
          vid.snippet?.description || "No description provided.",
          `https://www.youtube.com/watch?v=${vId}`,
          "video"
        );
      }
    }

    function toggleSelectAllCreatorItems() {
      const isPlMode = creatorMode === "playlists";
      const sourceItems = isPlMode ? creatorPlaylists : creatorVideos;
      const localFilter = (document.getElementById("creatorLocalFilterInput")?.value || "").toLowerCase().trim();
      const visibleItems = localFilter
        ? sourceItems.filter(item => (item.snippet?.title || "").toLowerCase().includes(localFilter))
        : sourceItems;

      const getItemId = (item) => isPlMode
        ? item.id
        : (item.snippet?.resourceId?.videoId || item.contentDetails?.videoId || item.id?.videoId || item.id);

      const allSelected = visibleItems.length > 0 && visibleItems.every(item => {
        const id = getItemId(item);
        return id && selectedCreatorItemIds.has(id);
      });

      const selectBtn = document.querySelector("button[onclick*='toggleSelectAllCreatorItems']");

      if (allSelected) {
        visibleItems.forEach(item => {
          const id = getItemId(item);
          if (id) selectedCreatorItemIds.delete(id);
        });
        if (selectBtn) selectBtn.textContent = "Select All";
      } else {
        visibleItems.forEach(item => {
          const id = getItemId(item);
          if (id) selectedCreatorItemIds.add(id);
        });
        if (selectBtn) selectBtn.textContent = "Deselect All";
      }

      const creatorTitleInput = document.getElementById("creatorNewPlaylistTitle");
      if (creatorTitleInput) creatorTitleInput.value = "";

      renderCreatorList();
      updateCreatorSelectedBadge();
    }

    let isCreatingFromCreator = false;

    async function saveCreatorSelectionToPlaylist() {
      if (isCreatingFromCreator) return;

      if (!accessToken) {
        alert("Please connect your YouTube account to compile playlists.");
        handleAuth();
        return;
      }

      const sub = getSubscriptionData();
      const plan = PLAN_LIMITS[sub.plan] || PLAN_LIMITS.starter;
      const usage = getDailyCreationUsage();

      if (usage.count >= plan.maxPlaylistsPerDay) {
        alert(`You have reached your daily creation limit (${plan.maxPlaylistsPerDay} playlists/day on ${plan.name}). Upgrade your plan in Plans & Quota Monitor to unlock higher limits.`);
        navigateTo("plans");
        return;
      }

      if (selectedCreatorItemIds.size < 1) return alert("Select at least one item.");
      let title = document.getElementById("creatorNewPlaylistTitle")?.value?.trim() || "";

      if (!title) {
        const isPlMode = creatorMode === "playlists";
        const items = isPlMode ? creatorPlaylists : creatorVideos;
        if (selectedCreatorItemIds.size === 1) {
          const singleId = Array.from(selectedCreatorItemIds)[0];
          const found = items.find(item => (isPlMode ? item.id : (item.snippet?.resourceId?.videoId || item.contentDetails?.videoId || item.id)) === singleId);
          title = found ? `${found.snippet?.title || found.title || "Creator Item"} (Chronological)` : "Creator Playlist";
        } else if (currentCreatorData?.snippet?.title) {
          title = `${currentCreatorData.snippet.title} Compilation`;
        } else {
          title = "Curated Marathon";
        }
      }

      const sortOrder = document.getElementById("creatorSortOrder").value;
      const privacyStatus = document.getElementById("creatorPrivacyStatus")?.value || "private";

      const btn = document.getElementById("creatorCreateBtn");
      const originalText = btn.innerText;

      isCreatingFromCreator = true;
      btn.disabled = true;
      btn.innerText = "⏳ Creating...";
      btn.classList.add("opacity-60", "cursor-not-allowed");

      try {
        await executeBatchMerge([...selectedCreatorItemIds], title, sortOrder, creatorMode, privacyStatus);
        selectedCreatorItemIds.clear();
        updateCreatorSelectedBadge();
        document.getElementById("creatorNewPlaylistTitle").value = "";
        renderCreatorList();
        await loadMyPlaylists(true);
      } finally {
        isCreatingFromCreator = false;
        btn.disabled = false;
        btn.innerText = originalText;
        btn.classList.remove("opacity-60", "cursor-not-allowed");
      }
    }

    function extractSeasonNumbers(title) {
      const text = String(title || "");
      const found = [];
      const explicitMatches = text.matchAll(/\bseason\s*#?\s*(\d{1,2})\b/gi);
      for (const m of explicitMatches) {
        const n = parseInt(m[1], 10);
        if (n >= 1 && n <= 99) found.push(n);
      }
      if (found.length === 0) {
        const shortMatches = text.matchAll(/(?:^|[\s(\[\-|:/])s0?([1-9]|[1-2]\d)(?=(?:[\s)\]\-|:/.,!?]|ep?\b|e\d|$))/gi);
        for (const m of shortMatches) {
          const n = parseInt(m[1], 10);
          if (n >= 1 && n <= 29) found.push(n);
        }
      }
      return found;
    }

    function formatSeasonList(seasonSet) {
      const count = seasonSet.size;
      if (!count) return "";
      return count === 1 ? "(1 Season)" : `(${count} seasons)`;
    }

    function buildPlaylistDescription(videos, sortOrder, srcTag = "", partInfo = "") {
      const sanitize = (str) => String(str || "").replace(/[<>]/g, "");
      const sortLabels = {
        oldest_first: "Oldest to Newest",
        newest_first: "Newest to Oldest",
        original: "Original Order"
      };
      const sortLabel = sortLabels[sortOrder] || "Chronological";

      const creatorMap = new Map();
      const validTimestamps = [];

      videos.forEach(v => {
        const name = (v.creator || "Unknown Creator").trim() || "Unknown Creator";
        if (!creatorMap.has(name)) {
          creatorMap.set(name, { name, count: 0, seasons: new Set(), earliestSeason2Ts: Infinity, unlabeledTimestamps: [] });
        }
        const entry = creatorMap.get(name);
        entry.count++;
        const detectedSeasons = extractSeasonNumbers(v.title);
        if (detectedSeasons.length > 0) {
          detectedSeasons.forEach(s => {
            entry.seasons.add(s);
            if (s === 2 && Number.isFinite(v.publishedAt) && v.publishedAt < entry.earliestSeason2Ts) {
              entry.earliestSeason2Ts = v.publishedAt;
            }
          });
        } else if (Number.isFinite(v.publishedAt)) {
          entry.unlabeledTimestamps.push(v.publishedAt);
        }
        if (Number.isFinite(v.publishedAt)) validTimestamps.push(v.publishedAt);
      });

      // Infer unlabeled Season 1 when a creator has Season 2 videos plus earlier unlabeled episodes
      creatorMap.forEach(entry => {
        if (entry.seasons.has(2) && !entry.seasons.has(1) && Number.isFinite(entry.earliestSeason2Ts)) {
          const earlierUnlabeled = entry.unlabeledTimestamps.filter(ts => ts < entry.earliestSeason2Ts).length;
          if (earlierUnlabeled >= 2) entry.seasons.add(1);
        }
      });

      const creators = Array.from(creatorMap.values())
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

      let dateSpan = "";
      if (validTimestamps.length > 0) {
        const fmt = (ts) => new Date(ts).toLocaleDateString("en-US", { month: "short", year: "numeric" });
        const startStr = fmt(Math.min(...validTimestamps));
        const endStr = fmt(Math.max(...validTimestamps));
        dateSpan = startStr === endStr ? startStr : `${startStr} – ${endStr}`;
      }

      const summaryParts = [
        `${videos.length.toLocaleString()} ${videos.length === 1 ? "video" : "videos"}`,
        `${creators.length} ${creators.length === 1 ? "creator" : "creators"}`
      ];
      if (dateSpan) summaryParts.push(dateSpan);

      const headerLine = partInfo
        ? `Compiled with Playlist Studio • ${sortLabel} • ${partInfo}`
        : `Compiled with Playlist Studio • ${sortLabel}`;
      const prefix = `${headerLine}\n${summaryParts.join(" • ")}\n\nCreators Included:`;

      const footer = srcTag ? `\n\n${srcTag}` : "";
      const maxBodyLen = 4800 - footer.length;
      const lines = [prefix];
      let currentLen = prefix.length;

      for (let i = 0; i < creators.length; i++) {
        const c = creators[i];
        const seasonNote = formatSeasonList(c.seasons);
        const line = `• ${sanitize(c.name)} — ${c.count.toLocaleString()} ${c.count === 1 ? "video" : "videos"}${seasonNote ? " " + seasonNote : ""}`;
        const overflowReserve = i < creators.length - 1 ? 35 : 0;

        if (currentLen + 1 + line.length + overflowReserve > maxBodyLen) {
          const left = creators.length - i;
          lines.push(`• ...and ${left} more ${left === 1 ? "creator" : "creators"}`);
          break;
        }
        lines.push(line);
        currentLen += 1 + line.length;
      }

      const fullDesc = sanitize(lines.join("\n")) + footer;
      return fullDesc.length <= 5000 ? fullDesc : fullDesc.slice(0, 5000);
    }

    // ================= UNIFIED SORTING & AUTO-CHUNKING CREATION ENGINE =================
   async function executeBatchMerge(selectedIds, newTitle, sortOrder, sourceType, privacyStatus = "private") {
      const progressModal = document.getElementById("progressModal");
      const progressFill = document.getElementById("progressBarFill");
      const progressTitle = document.getElementById("progressModalTitle");
      const progressSubtitle = document.getElementById("progressModalSubtitle");
      const progressCount = document.getElementById("progressCountLabel");
      const stopBtn = document.getElementById("stopProcessBtn");

      isMergeCancelled = false;
      isActiveBuildRunning = true;
      stopBtn.innerText = "🛑 Stop Process";
      stopBtn.disabled = false;

      progressModal.classList.remove("hidden");
      progressFill.style.width = "0%";
      progressTitle.innerText = `Collecting Videos...`;
      progressSubtitle.innerText = `Gathering video information and timestamps...`;
      progressCount.innerText = `0 of 0 videos inserted`;

      try {
        let videoObjects = [];
        let skippedUnavailableCount = 0;

        if (sourceType === "playlists") {
          for (const plId of selectedIds) {
            if (isMergeCancelled) break;
            let token = "";
            do {
              if (isMergeCancelled) break;
              let url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${plId}&maxResults=50`;
              if (token) url += `&pageToken=${token}`;
              const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });

              if (res.status === 401) {
                disconnectAccount(true);
                return;
              }
              if (res.status === 403) {
                const errData = await res.json().catch(() => ({}));
                const reason = errData.error?.errors?.[0]?.reason || "quotaExceeded";
                const msg = reason === "quotaExceeded"
                  ? "⚠️ Daily YouTube API quota reached. Enter a personal Client ID in the drawer or wait for the Midnight PST reset."
                  : `⚠️ YouTube access denied: ${errData.error?.message || reason}`;
                setStatus(msg, false, "warning");
                return;
              }
              if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.error?.message || `HTTP ${res.status} while reading playlist`);
              }

              const data = await res.json();
              for (const item of (data.items || [])) {
                if (isUnavailableVideo(item)) {
                  skippedUnavailableCount++;
                  continue;
                }
                const vId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
                if (!vId) continue;
                videoObjects.push({
                  id: vId,
                  publishedAt: getSafeTimestamp(item),
                  title: item.snippet?.title || "",
                  creator: item.snippet?.videoOwnerChannelTitle || "Unknown Creator"
                });
              }
              token = data.nextPageToken;
            } while (token);
          }
        } else {
          selectedIds.forEach(id => {
            const v = creatorVideos.find(item => (item.snippet?.resourceId?.videoId === id || item.contentDetails?.videoId === id || item.id === id));
            if (isUnavailableVideo(v)) {
              skippedUnavailableCount++;
              return;
            }
            videoObjects.push({
              id: id,
              publishedAt: getSafeTimestamp(v),
              title: v?.snippet?.title || "",
              creator: v?.snippet?.videoOwnerChannelTitle || v?.snippet?.channelTitle || currentCreatorData?.snippet?.title || "Unknown Creator"
            });
          });
        }

        if (isMergeCancelled) {
          setStatus("Process stopped before playlist creation.", false, "warning");
          return;
        }

        if (videoObjects.length === 0) {
          const emptyMsg = skippedUnavailableCount > 0
            ? `Skipped ${skippedUnavailableCount} private/deleted video(s). No valid videos left to add.`
            : "No valid videos could be retrieved from your selection.";
          setStatus(emptyMsg, false, "warning");
          return;
        }

        const uniqueMap = new Map();
        videoObjects.forEach(vo => {
          if (!uniqueMap.has(vo.id)) uniqueMap.set(vo.id, vo);
        });
        let finalVideos = Array.from(uniqueMap.values());
        const duplicateCount = videoObjects.length - finalVideos.length;

        if (sortOrder === "oldest_first" || sortOrder === "newest_first") {
          const ascending = sortOrder === "oldest_first";
          finalVideos.sort((a, b) => {
            if (a.publishedAt === null && b.publishedAt === null) return 0;
            if (a.publishedAt === null) return 1;
            if (b.publishedAt === null) return -1;
            return ascending ? a.publishedAt - b.publishedAt : b.publishedAt - a.publishedAt;
          });
        }

        const sub = getSubscriptionData();
        const plan = PLAN_LIMITS[sub.plan] || PLAN_LIMITS.starter;
        const CHUNK_SIZE = plan.maxVideosPerBatch || 20;

        // Check for an unfinished build matching this exact selection
        const signature = buildBatchSignature(selectedIds, sortOrder, sourceType);
        const existingCp = getBatchCheckpoint();
        let activeCheckpoint = null;
        let insertedSet = new Set();

        if (existingCp && existingCp.signature === signature && Array.isArray(existingCp.insertedIds) && existingCp.insertedIds.length > 0) {
          const remainingCount = finalVideos.filter(v => !existingCp.insertedIds.includes(v.id)).length;
          if (remainingCount > 0) {
            const shouldResume = confirm(
              `Found an unfinished build for "${existingCp.newTitle}" (${existingCp.insertedIds.length} of ${finalVideos.length} videos already added).\n\nClick OK to resume and skip completed parts/videos, or Cancel to start fresh.`
            );
            if (shouldResume) {
              activeCheckpoint = existingCp;
              newTitle = existingCp.newTitle || newTitle;
              insertedSet = new Set(existingCp.insertedIds);
            } else {
              clearBatchCheckpoint();
            }
          } else {
            clearBatchCheckpoint();
          }
        }

        let chunks = [];
        const dupNote = duplicateCount > 0 ? ` (skipped ${duplicateCount} duplicate${duplicateCount === 1 ? "" : "s"})` : "";

        if (finalVideos.length > CHUNK_SIZE) {
          const numParts = Math.ceil(finalVideos.length / CHUNK_SIZE);
          if (!activeCheckpoint) {
            const autoSplit = confirm(`You selected ${finalVideos.length} unique videos${dupNote}. Under your ${plan.name}, batches are sectioned into maximum ${CHUNK_SIZE} videos per playlist to protect your daily quota.\n\nClick OK to automatically split this into ${numParts} chronological parts (Part 1, Part 2, etc.), or Cancel to abort.`);
            if (!autoSplit) {
              setStatus("Playlist creation cancelled.", false);
              return;
            }
          }

          for (let i = 0; i < finalVideos.length; i += CHUNK_SIZE) {
            chunks.push({
              partNum: Math.floor(i / CHUNK_SIZE) + 1,
              videos: finalVideos.slice(i, i + CHUNK_SIZE)
            });
          }
        } else {
          chunks.push({ partNum: 0, videos: finalVideos });
        }

        if (!activeCheckpoint) {
          activeCheckpoint = {
            signature,
            newTitle,
            partIds: {},
            insertedIds: []
          };
          saveBatchCheckpoint(activeCheckpoint);
        }

       const uploadFilterKeyword = (sourceType !== "playlists" && !activeInspectedPlaylist)
          ? ((document.getElementById("creatorLocalFilterInput")?.value || "").trim() || (document.getElementById("searchKeywordInput")?.value || "").trim())
          : "";
        const shouldTrackUploads = (sourceType !== "playlists" && !activeInspectedPlaylist) &&
          !!currentCreatorData?.contentDetails?.relatedPlaylists?.uploads &&
          (!!uploadFilterKeyword || (creatorVideos.length > 0 && selectedIds.length >= creatorVideos.length));

        let createdPlaylists = [];
        let totalInsertedOverall = insertedSet.size;
        let newlyInsertedCount = 0;
        let newlyCreatedPlaylistsCount = 0;
        let failedInsertCount = 0;
        let apiErrorMsg = null;

        for (const chunk of chunks) {
          if (isMergeCancelled) break;

          const partTitle = chunk.partNum > 0 ? `${newTitle} (Part ${chunk.partNum})` : newTitle;
          const remainingInChunk = chunk.videos.filter(v => !insertedSet.has(v.id));
          let targetId = activeCheckpoint.partIds[chunk.partNum] || null;

          // Skip parts that are already 100% completed
          if (remainingInChunk.length === 0 && targetId) {
            createdPlaylists.push({ title: partTitle, id: targetId, count: chunk.videos.length });
            continue;
          }

          if (!targetId) {
            progressTitle.innerText = `Creating "${partTitle}"`;
            progressSubtitle.innerText = `Registering playlist with YouTube...`;

            const createRes = await fetch("https://www.googleapis.com/youtube/v3/playlists?part=snippet,status", {
              method: "POST",
              headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
              body: JSON.stringify({
                snippet: {
                  title: partTitle,
                  description: (() => {
                    let srcTag = "";
                    if (sourceType === "playlists" && selectedIds.length) {
                      srcTag = `[PS-SRC:playlists:${selectedIds.join(",")}]`;
                    } else if (activeInspectedPlaylist) {
                      srcTag = `[PS-SRC:playlists:${activeInspectedPlaylist.id}]`;
                    } else if (shouldTrackUploads) {
                      const uploadsId = currentCreatorData.contentDetails.relatedPlaylists.uploads;
                      const filterSuffix = uploadFilterKeyword ? `:filter=${encodeURIComponent(uploadFilterKeyword)}` : "";
                      srcTag = `[PS-SRC:channel_uploads:${uploadsId}${filterSuffix}]`;
                    }
                    const partInfo = chunk.partNum > 0 ? `Part ${chunk.partNum} of ${chunks.length}` : "";
                    return buildPlaylistDescription(chunk.videos, sortOrder, srcTag, partInfo);
                  })()
                },
               status: { privacyStatus: ["private", "unlisted", "public"].includes(privacyStatus) ? privacyStatus : "private" }
              })
            });
            if (createRes.status === 401) {
              disconnectAccount(true);
              return;
            }

            if (!createRes.ok) {
              const errInfo = await createRes.json().catch(() => ({}));
              const reason = errInfo.error?.errors?.[0]?.reason || "";
              apiErrorMsg = reason === "quotaExceeded"
                ? "⚠️ Daily YouTube API quota reached while creating playlists."
                : `YouTube API Error: ${errInfo.error?.message || `HTTP ${createRes.status}`}`;
              setStatus(apiErrorMsg, false, reason === "quotaExceeded" ? "warning" : "error");
              break;
            }

            const createdData = await createRes.json();
            targetId = createdData.id;
            newlyCreatedPlaylistsCount++;
            activeCheckpoint.partIds[chunk.partNum] = targetId;
            saveBatchCheckpoint(activeCheckpoint);
          } else {
            progressTitle.innerText = `Resuming "${partTitle}"`;
            progressSubtitle.innerText = `Skipping already-added videos...`;
          }

          const partEntry = { title: partTitle, id: targetId, count: chunk.videos.length - remainingInChunk.length };
          createdPlaylists.push(partEntry);

          for (const item of remainingInChunk) {
            if (isMergeCancelled) break;

            let success = false;
            try {
              success = await insertVideoToPlaylist(targetId, item.id);
            } catch (err) {
              if (err.message === "QUOTA_EXCEEDED") {
                apiErrorMsg = "⚠️ Daily YouTube API quota reached while adding videos.";
                setStatus(apiErrorMsg, false, "warning");
                break;
              }
              throw err;
            }
            if (success) {
              insertedSet.add(item.id);
              activeCheckpoint.insertedIds.push(item.id);
              totalInsertedOverall++;
              newlyInsertedCount++;
              partEntry.count++;
              saveBatchCheckpoint(activeCheckpoint);
            } else {
              failedInsertCount++;
            }

            const pct = Math.round(((totalInsertedOverall + failedInsertCount) / finalVideos.length) * 100);
            progressFill.style.width = `${pct}%`;
            progressSubtitle.innerText = `Adding to ${partTitle} (${pct}%)...`;
            progressCount.innerText = `${totalInsertedOverall} of ${finalVideos.length} total videos added`;
          }
          if (apiErrorMsg) break;
        }

        // Link all parts together so Delta Sync checks across every sibling part
        const allPartIds = createdPlaylists.map(p => p.id);
        createdPlaylists.forEach(pl => {
          if (sourceType === "playlists") {
            saveTrackedSource(pl.id, { type: "playlists", sourceIds: selectedIds, siblingIds: allPartIds, title: newTitle });
          } else if (activeInspectedPlaylist) {
            saveTrackedSource(pl.id, { type: "playlists", sourceIds: [activeInspectedPlaylist.id], siblingIds: allPartIds, title: newTitle });
          } else if (shouldTrackUploads) {
            const sourceRecord = {
              type: "channel_uploads",
              sourceIds: [currentCreatorData.contentDetails.relatedPlaylists.uploads],
              siblingIds: allPartIds,
              title: newTitle
            };
            if (uploadFilterKeyword) {
              sourceRecord.titleFilter = uploadFilterKeyword.toLowerCase();
            }
            saveTrackedSource(pl.id, sourceRecord);
          }
        });

        if (newlyInsertedCount > 0 || newlyCreatedPlaylistsCount > 0) {
          recordCreationUsage(newlyInsertedCount, newlyCreatedPlaylistsCount);
        }

        if (!isMergeCancelled && !apiErrorMsg) {
          clearBatchCheckpoint();
        }

        if (createdPlaylists.length === 0) {
          if (!apiErrorMsg) setStatus("No playlists were created.", false, "warning");
          return;
        }

        const linksContainer = document.getElementById("successLinksContainer");
        linksContainer.innerHTML = "";
        const failNote = failedInsertCount > 0 ? ` (${failedInsertCount} skipped by YouTube)` : "";

        document.getElementById("successModalHeading").innerText = isMergeCancelled
          ? "Process Stopped"
          : (apiErrorMsg ? "Partially Completed" : "Playlists Ready!");
        document.getElementById("successModalDetail").innerText = isMergeCancelled
          ? `Stopped early. Added ${totalInsertedOverall} of ${finalVideos.length} videos. Re-run the same selection anytime to resume.`
          : (apiErrorMsg
            ? `Stopped due to an API error after adding ${totalInsertedOverall} videos across ${createdPlaylists.length} playlist(s). Re-run anytime to resume.`
            : `Successfully compiled ${totalInsertedOverall} unique videos${dupNote}${failNote} across ${createdPlaylists.length} playlist(s) in chronological order.`);

        createdPlaylists.forEach(pl => {
          const link = document.createElement("a");
          link.href = `https://www.youtube.com/playlist?list=${pl.id}`;
          link.target = "_blank";
          link.className = "w-full bg-emerald-700 hover:bg-emerald-600 text-white font-bold py-2.5 px-3 rounded-xl text-xs flex items-center justify-between shadow-md transition";
          link.innerHTML = `<span>▶ ${escapeHtml(pl.title)}</span><span class="text-[10px] opacity-80">${Number(pl.count || 0)} vids</span>`;
          linksContainer.appendChild(link);
        });

        document.getElementById("successModal").classList.remove("hidden");
        if (!apiErrorMsg) {
          setStatus(`Compiled ${totalInsertedOverall} videos${dupNote}${failNote} across ${createdPlaylists.length} playlist(s).`, false, failedInsertCount > 0 ? "warning" : "info");
        }
      } catch (err) {
        if (err.message !== "AUTH_EXPIRED") {
          setStatus(`Merge failed: ${err.message}`, false, "error");
        }
      } finally {
        isActiveBuildRunning = false;
        progressModal.classList.add("hidden");
      }
    }

   async function insertVideoToPlaylist(playlistId, videoId, position = null, maxRetries = 5) {
      let delayMs = 600;
      const snippet = {
        playlistId: playlistId,
        resourceId: { kind: "youtube#video", videoId: videoId }
      };
      if (Number.isInteger(position) && position >= 0) {
        snippet.position = position;
      }

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          const res = await fetch("https://www.googleapis.com/youtube/v3/playlistItems?part=snippet", {
            method: "POST",
            headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ snippet })
          });
          if (res.ok) return true;

          if (res.status === 401) {
            disconnectAccount(true);
            throw new Error("AUTH_EXPIRED");
          }
          if (res.status === 403) {
            const errData = await res.json().catch(() => ({}));
            if (errData.error?.errors?.[0]?.reason === "quotaExceeded") {
              markQuotaExhausted();
              throw new Error("QUOTA_EXCEEDED");
            }
            return false;
          }

          if ((res.status === 409 || res.status === 429 || res.status >= 500) && attempt < maxRetries) {
            await new Promise(r => setTimeout(r, delayMs));
            delayMs *= 2;
            continue;
          }
          return false;
        } catch (e) {
          if (e.message === "QUOTA_EXCEEDED" || e.message === "AUTH_EXPIRED") throw e;
          if (attempt < maxRetries) {
            await new Promise(r => setTimeout(r, delayMs));
            delayMs *= 2;
            continue;
          }
          return false;
        }
      }
      return false;
    }

    // ================= SEQUENCE STUDIO TOOLS =================
   function isUnavailableVideo(item) {
      const title = (item?.snippet?.title || "").trim().toLowerCase();
      return title === "private video" || title === "deleted video";
    }

    function getSafeTimestamp(item) {
      const rawDate = item?.contentDetails?.videoPublishedAt || item?.snippet?.publishedAt || "";
      if (!rawDate) return null;
      const ms = new Date(rawDate).getTime();
      return Number.isFinite(ms) ? ms : null;
    }

    function sortCreatorItemsChrono(ascending = true) {
      const list = creatorMode === "playlists" ? creatorPlaylists : creatorVideos;
      if (list.length < 2) return;

      list.sort((a, b) => {
        const timeA = getSafeTimestamp(a);
        const timeB = getSafeTimestamp(b);
        if (timeA === null && timeB === null) return 0;
        if (timeA === null) return 1;
        if (timeB === null) return -1;
        return ascending ? timeA - timeB : timeB - timeA;
      });

      renderCreatorList();
      setStatus(`Sorted ${list.length} items ${ascending ? 'Oldest to Newest' : 'Newest to Oldest'}.`, false);
    }

    function invertCreatorOrder() {
      const list = creatorMode === "playlists" ? creatorPlaylists : creatorVideos;
      if (list.length < 2) return;
      list.reverse();
      renderCreatorList();
      setStatus("Inverted list order.", false);
    }

    function shuffleCreatorOrder() {
      const list = creatorMode === "playlists" ? creatorPlaylists : creatorVideos;
      if (list.length < 2) return;
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      renderCreatorList();
      setStatus("Randomly shuffled sequence.", false);
    }

    function excludeVideosByKeyword() {
      const input = document.getElementById("keywordExclusionInput");
      const term = input.value.trim().toLowerCase();
      if (!term) return alert("Enter a keyword (e.g. #shorts, trailer) to filter out.");

      const isPlMode = creatorMode === "playlists";
      const initialCount = isPlMode ? creatorPlaylists.length : creatorVideos.length;

      if (isPlMode) {
        creatorPlaylists = creatorPlaylists.filter(p => !p.snippet.title.toLowerCase().includes(term));
      } else {
        creatorVideos = creatorVideos.filter(v => !v.snippet.title.toLowerCase().includes(term));
      }

      selectedCreatorItemIds.forEach(id => {
        const exists = isPlMode
          ? creatorPlaylists.some(p => p.id === id)
          : creatorVideos.some(v => (v.snippet?.resourceId?.videoId === id || v.contentDetails?.videoId === id || v.id === id));
        if (!exists) selectedCreatorItemIds.delete(id);
      });

      const removed = initialCount - (isPlMode ? creatorPlaylists.length : creatorVideos.length);
      input.value = "";
      renderCreatorList();
      updateCreatorSelectedBadge();
      alert(`Stripped ${removed} item(s) matching "${term}".`);
    }
    // ================= PWA SERVICE WORKER REGISTRATION =================
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js").catch((err) => {
          console.warn("Service worker registration failed:", err);
        });
      });
    }
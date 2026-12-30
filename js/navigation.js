// Navigation principale, menus déroulants (dont Étude), routage par hash et initialisation

const menuView = document.getElementById("menu-view");
const gameView = document.getElementById("game-view");
const studyView = document.getElementById("study-view");
const modeNavbar = document.getElementById("mode-navbar");

const navDailyDropdown = document.getElementById("nav-dropdown-daily");
const navDailyTrigger = document.getElementById("nav-daily-trigger");
const navDailyLabel = document.getElementById("nav-daily-label");
const navDailyMenu = document.getElementById("nav-daily-menu");

const navPracticeDropdown = document.getElementById("nav-dropdown-practice");
const navPracticeTrigger = document.getElementById("nav-practice-trigger");
const navPracticeLabel = document.getElementById("nav-practice-label");
const navPracticeMenu = document.getElementById("nav-practice-menu");

const navStudyDropdown = document.getElementById("nav-dropdown-study");
const navStudyTrigger = document.getElementById("nav-study-trigger");
const navStudyLabel = document.getElementById("nav-study-label");
const navStudyMenu = document.getElementById("nav-study-menu");

const navSurvivalDropdown = document.getElementById("nav-dropdown-survival");
const navSurvivalTrigger = document.getElementById("nav-survival-trigger");
const navSurvivalLabel = document.getElementById("nav-survival-label");
const navSurvivalMenu = document.getElementById("nav-survival-menu");

const navSpeedrunDropdown = document.getElementById("nav-dropdown-speedrun");
const navSpeedrunTrigger = document.getElementById("nav-speedrun-trigger");
const navSpeedrunLabel = document.getElementById("nav-speedrun-label");
const navSpeedrunMenu = document.getElementById("nav-speedrun-menu");

const ALL_NAV_DROPDOWNS = [
  [navDailyDropdown, navDailyMenu, navDailyTrigger],
  [navPracticeDropdown, navPracticeMenu, navPracticeTrigger],
  [navStudyDropdown, navStudyMenu, navStudyTrigger],
  [navSurvivalDropdown, navSurvivalMenu, navSurvivalTrigger],
  [navSpeedrunDropdown, navSpeedrunMenu, navSpeedrunTrigger]
];

function closeAllNavDropdowns() {
  ALL_NAV_DROPDOWNS.forEach(([dropdownEl, menuEl, triggerEl]) => {
    if (!dropdownEl) return;
    dropdownEl.classList.remove("open");
    menuEl.classList.add("hidden");
    triggerEl.setAttribute("aria-expanded", "false");
  });
}

function toggleNavDropdown(dropdownEl, menuEl, triggerEl) {
  const isOpen = dropdownEl.classList.contains("open");
  closeAllNavDropdowns();
  if (!isOpen) {
    dropdownEl.classList.add("open");
    menuEl.classList.remove("hidden");
    triggerEl.setAttribute("aria-expanded", "true");
  }
}

function updateDailyMenuButtons() {
  const dailyButtons = [
    { id: "menu-start-daily-btn", mode: "daily" },
    { id: "menu-start-daily-remix-btn", mode: "dailyRemix" },
    { id: "menu-start-daily-expert-btn", mode: "dailyExpert" },
    { id: "menu-start-daily-image-btn", mode: "dailyImage" }
  ];

  dailyButtons.forEach(({ id, mode }) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.classList.toggle("daily-completed", isDailyModeCompletedToday(mode));
  });
}

function updateNavbarActiveState() {
  const variantNames = {
    classic: "Standard",
    remix: "Mélangé",
    expert: "Expert",
    image: "Portrait"
  };

  const studySectionNames = {
    roster: "Alignement",
    games: "Matchs",
    standings: "Classements",
    rules: "Règles"
  };

  document.querySelectorAll(".nav-tab[data-target]").forEach(tab => {
    tab.classList.toggle("active", tab.dataset.target === currentView);
  });

  // Quotidien
  const isDailyActive = isDailyMode(currentView);
  navDailyTrigger.classList.toggle("active", isDailyActive);
  navDailyLabel.textContent = isDailyActive
    ? `Quotidien : ${variantNames[sessions[currentView]?.variant] || "Standard"}`
    : "Quotidien";
  navDailyMenu.querySelectorAll(".nav-dropdown-item").forEach(item => {
    item.classList.toggle("selected-variant", item.dataset.mode === currentView);
  });

  // Pratique
  const isPracticeActive = currentView === "practice";
  navPracticeTrigger.classList.toggle("active", isPracticeActive);
  navPracticeLabel.textContent = isPracticeActive
    ? `Pratique : ${variantNames[sessions.practice.variant] || "Standard"}`
    : "Pratique";
  navPracticeMenu.querySelectorAll(".nav-dropdown-item").forEach(item => {
    item.classList.toggle(
      "selected-variant",
      isPracticeActive && item.dataset.practiceVariant === sessions.practice.variant
    );
  });

  // Étude
  const isStudyActive = currentView === "study";
  navStudyTrigger.classList.toggle("active", isStudyActive);
  navStudyLabel.textContent = isStudyActive
    ? `Étude : ${studySectionNames[currentStudySection] || "Alignement"}`
    : "Étude";
  navStudyMenu.querySelectorAll(".nav-dropdown-item").forEach(item => {
    item.classList.toggle(
      "selected-variant",
      isStudyActive && item.dataset.studySection === currentStudySection
    );
  });

  // Survie
  const isSurvivalActive = currentView === "survival";
  navSurvivalTrigger.classList.toggle("active", isSurvivalActive);
  navSurvivalLabel.textContent = isSurvivalActive
    ? `Survie : ${variantNames[sessions.survival.variant] || "Standard"}`
    : "Survie";
  navSurvivalMenu.querySelectorAll(".nav-dropdown-item").forEach(item => {
    item.classList.toggle(
      "selected-variant",
      isSurvivalActive && item.dataset.survivalVariant === sessions.survival.variant
    );
  });

  // Contre-la-montre
  const isSpeedrunActive = currentView === "speedrun";
  navSpeedrunTrigger.classList.toggle("active", isSpeedrunActive);
  navSpeedrunLabel.textContent = isSpeedrunActive
    ? `Contre-la-montre : ${variantNames[sessions.speedrun.variant] || "Standard"}`
    : "Contre-la-montre";
  navSpeedrunMenu.querySelectorAll(".nav-dropdown-item").forEach(item => {
    item.classList.toggle(
      "selected-variant",
      isSpeedrunActive && item.dataset.speedrunVariant === sessions.speedrun.variant
    );
  });
}

// --- ROUTAGE PAR HASH ---
function buildHashForRoute(target, option) {
  if (target === "menu") return "#menu";
  if (target === "daily") return "#daily-standard";
  if (target === "dailyRemix") return "#daily-remix";
  if (target === "dailyExpert") return "#daily-expert";
  if (target === "dailyImage") return "#daily-image";
  if (target === "practice") {
    const rawOpt = option === "image-configure" ? "image" : option;
    const v = typeof rawOpt === "string" ? rawOpt : (sessions.practice.variant || "classic");
    return `#practice-${v}`;
  }
  if (target === "survival") {
    const v = typeof option === "string" ? option : (sessions.survival.variant || "classic");
    return `#survival-${v}`;
  }
  if (target === "speedrun") {
    const v = typeof option === "string" ? option : (sessions.speedrun.variant || "classic");
    return `#speedrun-${v}`;
  }
  if (target === "custom") return "#custom";
  if (target === "study") {
    const sec = typeof option === "string" ? option : (currentStudySection || "roster");
    if (sec === "games") return "#study-games";
    if (sec === "standings") return "#study-standings";
    if (sec === "rules") return "#study-rules";
    return "#study";
  }
  return "#menu";
}

function parseRouteFromHash(hashStr) {
  const clean = (hashStr || "").replace(/^#/, "");
  if (clean === "daily-standard" || clean === "daily") return { target: "daily", option: null };
  if (clean === "daily-remix") return { target: "dailyRemix", option: null };
  if (clean === "daily-expert") return { target: "dailyExpert", option: null };
  if (clean === "daily-image") return { target: "dailyImage", option: null };
  if (clean.startsWith("practice-")) {
    const variant = clean.replace("practice-", "");
    return { target: "practice", option: ["classic", "remix", "expert", "image"].includes(variant) ? variant : "classic" };
  }
  if (clean.startsWith("survival-")) {
    const variant = clean.replace("survival-", "");
    return { target: "survival", option: ["classic", "remix", "expert", "image"].includes(variant) ? variant : "classic" };
  }
  if (clean.startsWith("speedrun-")) {
    const variant = clean.replace("speedrun-", "");
    return { target: "speedrun", option: ["classic", "remix", "expert", "image"].includes(variant) ? variant : "classic" };
  }
  if (clean === "custom") return { target: "custom", option: null };
  if (clean === "study" || clean === "study-roster") return { target: "study", option: "roster" };
  if (clean === "study-games") return { target: "study", option: "games" };
  if (clean === "study-standings") return { target: "study", option: "standings" };
  if (clean === "study-rules") return { target: "study", option: "rules" };
  return { target: "menu", option: null };
}

// --- CHANGEMENT DE VUE ---
function switchView(target, option = null, pushHistory = true) {
  const prevView = currentView;
  closeAllNavDropdowns();
  confirmEndSurvivalModal.classList.add("hidden");
  rosterModal.classList.add("hidden");

  if (prevView === "survival" && target !== "survival") {
    resetSurvivalSession();
  }
  if (prevView === "speedrun" && target !== "speedrun") {
    resetSpeedrunSession();
  }

  currentView = target;
  autocompleteEl.classList.add("hidden");

  const isGameView =
    isDailyMode(target) ||
    target === "practice" ||
    target === "custom" ||
    target === "survival" ||
    target === "speedrun";

  menuView.classList.toggle("hidden", target !== "menu");
  gameView.classList.toggle("hidden", !isGameView);
  studyView.classList.toggle("hidden", target !== "study");
  modeNavbar.classList.toggle("hidden", target === "menu");

  if (target === "daily") {
    activeGameMode = "daily";
    customConfigPanel.classList.add("hidden");
    imageConfigPanel.classList.add("hidden");
    loadDailySession();
    renderActiveGameSession();
  } else if (target === "dailyRemix") {
    activeGameMode = "dailyRemix";
    customConfigPanel.classList.add("hidden");
    imageConfigPanel.classList.add("hidden");
    loadDailyRemixSession();
    renderActiveGameSession();
  } else if (target === "dailyExpert") {
    activeGameMode = "dailyExpert";
    customConfigPanel.classList.add("hidden");
    imageConfigPanel.classList.add("hidden");
    loadDailyExpertSession();
    renderActiveGameSession();
  } else if (target === "dailyImage") {
    activeGameMode = "dailyImage";
    customConfigPanel.classList.add("hidden");
    imageConfigPanel.classList.add("hidden");
    loadDailyImageSession();
    renderActiveGameSession();
  } else if (target === "practice") {
    activeGameMode = "practice";
    customConfigPanel.classList.add("hidden");
    const wantImageConfig = option === "image-configure";
    const variantOpt = wantImageConfig ? "image" : option;

    if (typeof variantOpt === "string") {
      if (!sessions.practice.secretPlayer || sessions.practice.variant !== variantOpt) {
        startNewPracticeGame(variantOpt);
      } else {
        renderActiveGameSession();
      }
    } else if (!sessions.practice.secretPlayer) {
      startNewPracticeGame("classic");
    } else {
      renderActiveGameSession();
    }

    if (wantImageConfig) {
      openImageConfigPanel();
    } else {
      imageConfigPanel.classList.add("hidden");
    }
  } else if (target === "custom") {
    activeGameMode = "custom";
    imageConfigPanel.classList.add("hidden");
    if (!sessions.custom.secretPlayer) {
      startNewCustomGame(false);
      openCustomConfigPanel();
    } else {
      renderActiveGameSession();
      if (option === "configure") {
        openCustomConfigPanel();
      } else {
        customConfigPanel.classList.add("hidden");
      }
    }
  } else if (target === "survival") {
    activeGameMode = "survival";
    customConfigPanel.classList.add("hidden");
    imageConfigPanel.classList.add("hidden");
    const variant = typeof option === "string" ? option : (sessions.survival.variant || "classic");
    const sameActiveRun =
      prevView === "survival" &&
      sessions.survival.secretPlayer &&
      sessions.survival.variant === variant &&
      !sessions.survival.runOver;

    if (!sameActiveRun) {
      startNewSurvivalGame(variant);
    } else {
      renderActiveGameSession();
    }
  } else if (target === "speedrun") {
    activeGameMode = "speedrun";
    customConfigPanel.classList.add("hidden");
    imageConfigPanel.classList.add("hidden");
    const variant = typeof option === "string" ? option : (sessions.speedrun.variant || "classic");
    const sameActiveRun =
      prevView === "speedrun" &&
      sessions.speedrun.secretPlayer &&
      sessions.speedrun.variant === variant &&
      !sessions.speedrun.runOver;

    if (!sameActiveRun) {
      startNewSpeedrunGame(variant);
    } else {
      renderActiveGameSession();
    }
  } else if (target === "study") {
    if (["roster", "games", "standings", "rules"].includes(option)) {
      currentStudySection = option;
    } else if (!["roster", "games", "standings", "rules"].includes(currentStudySection)) {
      currentStudySection = "roster";
    }
    renderActiveStudySubView();
  }

  updateDailyMenuButtons();
  updateNavbarActiveState();

  if (pushHistory) {
    const routeOption = target === "study" ? currentStudySection : option;
    const newHash = buildHashForRoute(target, routeOption);
    if (window.location.hash !== newHash) {
      window.history.pushState({ target, option: routeOption }, "", newHash);
    }
  }
}

// --- ÉVÉNEMENTS DU MENU PRINCIPAL ---
document.getElementById("menu-start-daily-btn").addEventListener("click", () => switchView("daily"));
document.getElementById("menu-start-daily-remix-btn").addEventListener("click", () => switchView("dailyRemix"));
document.getElementById("menu-start-daily-expert-btn").addEventListener("click", () => switchView("dailyExpert"));
document.getElementById("menu-start-daily-image-btn").addEventListener("click", () => switchView("dailyImage"));

document.getElementById("menu-start-practice-classic-btn").addEventListener("click", () => {
  startNewPracticeGame("classic");
  switchView("practice", "classic");
});
document.getElementById("menu-start-practice-remix-btn").addEventListener("click", () => {
  startNewPracticeGame("remix");
  switchView("practice", "remix");
});
document.getElementById("menu-start-practice-expert-btn").addEventListener("click", () => {
  startNewPracticeGame("expert");
  switchView("practice", "expert");
});
document.getElementById("menu-start-practice-image-btn").addEventListener("click", () => {
  switchView("practice", "image-configure");
});

document.getElementById("menu-start-study-roster-btn").addEventListener("click", () => switchView("study", "roster"));
document.getElementById("menu-start-study-games-btn").addEventListener("click", () => switchView("study", "games"));
document.getElementById("menu-start-study-standings-btn").addEventListener("click", () => switchView("study", "standings"));
document.getElementById("menu-start-study-rules-btn").addEventListener("click", () => switchView("study", "rules"));

document.getElementById("menu-start-custom-btn").addEventListener("click", () => switchView("custom", "configure"));

document.getElementById("menu-start-survival-classic-btn").addEventListener("click", () => switchView("survival", "classic"));
document.getElementById("menu-start-survival-remix-btn").addEventListener("click", () => switchView("survival", "remix"));
document.getElementById("menu-start-survival-expert-btn").addEventListener("click", () => switchView("survival", "expert"));
document.getElementById("menu-start-survival-image-btn").addEventListener("click", () => switchView("survival", "image"));

document.getElementById("menu-start-speedrun-classic-btn").addEventListener("click", () => switchView("speedrun", "classic"));
document.getElementById("menu-start-speedrun-remix-btn").addEventListener("click", () => switchView("speedrun", "remix"));
document.getElementById("menu-start-speedrun-expert-btn").addEventListener("click", () => switchView("speedrun", "expert"));
document.getElementById("menu-start-speedrun-image-btn").addEventListener("click", () => switchView("speedrun", "image"));

// --- ÉVÉNEMENTS DE LA BARRE DE NAVIGATION ---
document.querySelectorAll(".nav-tab[data-target]").forEach(tab => {
  tab.addEventListener("click", () => switchView(tab.dataset.target));
});

ALL_NAV_DROPDOWNS.forEach(([dropdownEl, menuEl, triggerEl]) => {
  if (!triggerEl) return;
  triggerEl.addEventListener("click", e => {
    e.stopPropagation();
    toggleNavDropdown(dropdownEl, menuEl, triggerEl);
  });
});

navDailyMenu.querySelectorAll(".nav-dropdown-item").forEach(item => {
  item.addEventListener("click", () => switchView(item.dataset.mode));
});

navPracticeMenu.querySelectorAll(".nav-dropdown-item").forEach(item => {
  item.addEventListener("click", () => {
    const variant = item.dataset.practiceVariant;
    if (variant === "image") {
      switchView("practice", "image-configure");
      return;
    }
    if (sessions.practice.variant !== variant || !sessions.practice.secretPlayer) {
      startNewPracticeGame(variant);
    }
    switchView("practice", variant);
  });
});

navStudyMenu.querySelectorAll(".nav-dropdown-item").forEach(item => {
  item.addEventListener("click", () => switchView("study", item.dataset.studySection));
});

navSurvivalMenu.querySelectorAll(".nav-dropdown-item").forEach(item => {
  item.addEventListener("click", () => switchView("survival", item.dataset.survivalVariant));
});

navSpeedrunMenu.querySelectorAll(".nav-dropdown-item").forEach(item => {
  item.addEventListener("click", () => switchView("speedrun", item.dataset.speedrunVariant));
});

// --- CLICS GLOBAUX, CLAVIER, HISTORIQUE & #ADMIN ---
document.addEventListener("click", e => {
  if (!e.target.closest(".nav-dropdown")) {
    closeAllNavDropdowns();
  }
  if (!e.target.closest("#search-wrapper")) {
    autocompleteEl.classList.add("hidden");
  }
});

document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    closeAllNavDropdowns();
    autocompleteEl.classList.add("hidden");
    activeAutocompleteIndex = -1;
    rosterModal.classList.add("hidden");
    studyProfileModal.classList.add("hidden");
    confirmEndSurvivalModal.classList.add("hidden");
    if (statusModal && !statusModal.classList.contains("hidden")) {
      closeAdminModal();
    }
  }
});

const headerHomeTrigger = document.getElementById("header-home-trigger");
let adminTapCount = 0;
let adminTapResetTimer = null;

headerHomeTrigger.addEventListener("click", () => {
  adminTapCount++;
  clearTimeout(adminTapResetTimer);

  if (adminTapCount >= 5) {
    adminTapCount = 0;
    openServiceStatusModal();
    return;
  }

  adminTapResetTimer = setTimeout(() => {
    adminTapCount = 0;
  }, 1500);

  if (currentView !== "menu") {
    switchView("menu");
  }
});

window.addEventListener("popstate", () => {
  rosterModal.classList.add("hidden");
  studyProfileModal.classList.add("hidden");
  confirmEndSurvivalModal.classList.add("hidden");
  const route = parseRouteFromHash(window.location.hash);
  switchView(route.target, route.option, false);
});

window.addEventListener("hashchange", () => {
  if (window.location.hash === "#admin") {
    openServiceStatusModal();
  }
});

// --- INITIALISATION AU CHARGEMENT ---
const isInitialAdmin = window.location.hash === "#admin";
const initialRoute = parseRouteFromHash(isInitialAdmin ? "#menu" : window.location.hash);
if (!isInitialAdmin) {
  window.history.replaceState(initialRoute, "", buildHashForRoute(initialRoute.target, initialRoute.option));
}
switchView(initialRoute.target, initialRoute.option, false);
if (isInitialAdmin) {
  openServiceStatusModal();
}

syncWithNHLAPI(false).then(() => {
  if (isDailyMode(currentView) || ["practice", "custom", "survival", "speedrun"].includes(currentView)) {
    renderActiveGameSession();
    if (currentView === "custom" && !customConfigPanel.classList.contains("hidden")) {
      renderCustomConfigUI();
    }
  } else if (currentView === "study") {
    renderActiveStudySubView();
  }
  if (window.location.hash === "#admin" || (statusModal && !statusModal.classList.contains("hidden"))) {
    openServiceStatusModal();
  }
});
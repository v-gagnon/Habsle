// Moteur de jeu principal, mode Portrait (flou), panneaux de configuration et carte de fin de manche

const modeTitleEl = document.getElementById("current-mode-title");
const modeActivePill = document.getElementById("mode-active-pill");

const topControlsEl = document.getElementById("top-controls");
const searchWrapperEl = document.getElementById("search-wrapper");
const gameBoardEl = document.getElementById("game-board");
const resultContentEl = document.getElementById("result-content");

const boardHeaderEl = document.getElementById("board-header");
const boardLegendEl = document.getElementById("board-legend");
const legendExtendedCloseEl = document.getElementById("legend-extended-close");

const imageClueStage = document.getElementById("image-clue-stage");
const mysteryPlayerImg = document.getElementById("mystery-player-img");
const blurLevelText = document.getElementById("blur-level-text");

const revealStatsHeading = document.getElementById("reveal-stats-heading");
const revealStatsToggle = document.getElementById("reveal-stats-toggle");

const imageConfigPanel = document.getElementById("image-config-panel");
const imageRoundsGrid = document.getElementById("image-rounds-grid");
const imageRoundsBadge = document.getElementById("image-rounds-badge");
const applyImageGameBtn = document.getElementById("apply-image-game-btn");
const cancelImageConfigBtn = document.getElementById("cancel-image-config-btn");
const customizeRoundsBtn = document.getElementById("customize-rounds-btn");
const endCustomizeRoundsBtn = document.getElementById("end-customize-rounds-btn");

const customConfigPanel = document.getElementById("custom-config-panel");
const customCluesGrid = document.getElementById("custom-clues-grid");
const customCountBadge = document.getElementById("custom-count-badge");
const customArrowsToggle = document.getElementById("custom-arrows-toggle");
const applyCustomGameBtn = document.getElementById("apply-custom-game-btn");
const cancelCustomConfigBtn = document.getElementById("cancel-custom-config-btn");
const customizeCluesBtn = document.getElementById("customize-clues-btn");
const endCustomizeCluesBtn = document.getElementById("end-customize-clues-btn");

const inputEl = document.getElementById("player-input");
const autocompleteEl = document.getElementById("autocomplete-list");
const guessesContainer = document.getElementById("guesses-container");
const attemptCountEl = document.getElementById("attempt-count");
const studyModeCheckbox = document.getElementById("study-mode");
const studyModeToggleEl = studyModeCheckbox.closest(".study-toggle");
const rosterBtn = document.getElementById("roster-btn");
const topActionButtonsEl = topControlsEl.querySelector(".action-buttons");
const resultCard = document.getElementById("result-card");
const giveUpBtn = document.getElementById("give-up-btn");
const newGameBtn = document.getElementById("new-game-btn");
const practiceEndActions = document.getElementById("practice-end-actions");
const nextRoundBtn = document.getElementById("next-round-btn");
const endSurvivalBtn = document.getElementById("end-survival-btn");
const playAgainBtn = document.getElementById("play-again-btn");
const backToMenuBtn = document.getElementById("back-to-menu-btn");
const dailyNextInfo = document.getElementById("daily-next-info");
const dailyBackToMenuBtn = document.getElementById("daily-back-to-menu-btn");
const challengePlayAgainBtn = document.getElementById("challenge-play-again-btn");
const challengeBackToMenuBtn = document.getElementById("challenge-back-to-menu-btn");

// --- MODE PORTRAIT / FLOU ---
function getImageBlurPct(session) {
  if (session.gameOver) return 0;
  if (session === sessions.survival) {
    return Math.max(0, 100 - session.guesses.length * 20);
  }
  const totalMaxSteps = IMAGE_MAX_ATTEMPTS - 1;
  const sessionMaxAttempts = getMaxAttempts(session);
  const remainingSteps = Math.max(0, (sessionMaxAttempts - 1) - session.guesses.length);
  return Math.round((remainingSteps / totalMaxSteps) * 100);
}

function getImageBlurPx(session) {
  return (getImageBlurPct(session) / 100) * INITIAL_BLUR_PX;
}

function updateImageStageDOM(session) {
  const secret = session.secretPlayer;
  if (!secret) return;

  const mugUrl = getPlayerPhotoUrl(secret);
  const fallbackUrl = getPlayerFallbackPhotoUrl(secret);

  if (mysteryPlayerImg.dataset.playerId !== String(secret.id)) {
    mysteryPlayerImg.dataset.playerId = String(secret.id);
    mysteryPlayerImg.src = mugUrl;
    mysteryPlayerImg.onerror = () => {
      mysteryPlayerImg.src = fallbackUrl;
    };
  }

  const blurPct = getImageBlurPct(session);
  const blurPx = getImageBlurPx(session);
  mysteryPlayerImg.style.filter = `blur(${blurPx}px)`;
  mysteryPlayerImg.style.transform = blurPx > 0 ? "scale(1.08)" : "scale(1)";
  blurLevelText.textContent = `Flou : ${blurPct}%`;
}

function appendImageGuessRowDOM(player, secretPlayer, attemptNumber) {
  const isCorrect = player.id === secretPlayer.id;
  const row = document.createElement("div");
  row.className = `image-guess-row ${isCorrect ? "exact" : "wrong"}`;
  row.innerHTML = `
    <div class="image-guess-left">
      <span class="image-attempt-badge">Essai #${attemptNumber}</span>
      <span>${player.name}</span>
    </div>
    <span class="image-guess-status">${isCorrect ? "✓ Bonne réponse" : "✕ Incorrect"}</span>
  `;
  guessesContainer.appendChild(row);
}

// --- PANNEAUX DE CONFIGURATION (PERSONNALISÉ & PRATIQUE VISUELLE) ---
function renderCustomConfigUI() {
  customCluesGrid.innerHTML = "";
  customArrowsToggle.checked = customShowArrows;

  ALL_AVAILABLE_COLUMNS.forEach(colKey => {
    const def = CLUE_DEFINITIONS[colKey];
    const selectedIdx = customSelectedColumns.indexOf(colKey);
    const isSelected = selectedIdx !== -1;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `custom-clue-option ${isSelected ? "selected" : ""} ${def.isStat ? "stat-option" : ""}`;
    btn.innerHTML = `
      <div class="clue-opt-top">
        <span class="clue-opt-label">${def.fullName}</span>
        ${isSelected ? `<span class="clue-opt-order">${selectedIdx + 1}</span>` : ""}
      </div>
      <span class="clue-opt-meta">${def.isStat ? "Statistique / Secondaire" : "Indice standard"} ${formatClueInterval(def)}</span>
    `;

    btn.addEventListener("click", () => {
      const idx = customSelectedColumns.indexOf(colKey);
      if (idx !== -1) {
        customSelectedColumns.splice(idx, 1);
      } else if (customSelectedColumns.length < 6) {
        customSelectedColumns.push(colKey);
        customSelectedColumns = sortColumnsInCanonicalOrder(customSelectedColumns);
      }
      renderCustomConfigUI();
    });

    customCluesGrid.appendChild(btn);
  });

  const count = customSelectedColumns.length;
  customCountBadge.textContent = `${count} / 6`;
  applyCustomGameBtn.disabled = count < 1 || count > 6;
  cancelCustomConfigBtn.classList.toggle("hidden", !sessions.custom.secretPlayer);
}

function openCustomConfigPanel() {
  renderCustomConfigUI();
  customConfigPanel.classList.remove("hidden");
  customConfigPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function renderImageConfigUI() {
  imageRoundsGrid.innerHTML = "";
  const totalSteps = IMAGE_MAX_ATTEMPTS - 1;

  for (let r = 1; r <= IMAGE_MAX_ATTEMPTS; r++) {
    const startBlurPct = Math.round(((r - 1) / totalSteps) * 100);
    const isSelected = r === pendingImageRounds;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `custom-clue-option ${isSelected ? "selected" : ""}`;
    btn.innerHTML = `
      <div class="clue-opt-top">
        <span class="clue-opt-label">${r} ronde${r > 1 ? "s" : ""}</span>
        ${isSelected ? `<span class="clue-opt-order">✓</span>` : ""}
      </div>
      <span class="clue-opt-meta">Flou initial : ${startBlurPct}%</span>
    `;

    btn.addEventListener("click", () => {
      pendingImageRounds = r;
      renderImageConfigUI();
    });

    imageRoundsGrid.appendChild(btn);
  }

  const badgeBlur = Math.round(((pendingImageRounds - 1) / totalSteps) * 100);
  imageRoundsBadge.textContent = `${pendingImageRounds} ronde${pendingImageRounds > 1 ? "s" : ""} • Flou ${badgeBlur}%`;
  applyImageGameBtn.textContent = `Lancer la partie (${pendingImageRounds} ronde${pendingImageRounds > 1 ? "s" : ""})`;
  cancelImageConfigBtn.classList.toggle("hidden", !sessions.practice.secretPlayer);
}

function openImageConfigPanel() {
  pendingImageRounds = practiceImageRounds;
  renderImageConfigUI();
  imageConfigPanel.classList.remove("hidden");
  imageConfigPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// --- DÉMARRAGE PRATIQUE & PERSONNALISÉ ---
function startNewPracticeGame(variant = sessions.practice.variant || "classic") {
  const prevId = sessions.practice.secretPlayer?.id ?? null;
  sessions.practice.secretPlayer = pickRandomPlayablePlayer(prevId);
  sessions.practice.guesses = [];
  sessions.practice.gameOver = false;
  sessions.practice.endReason = null;
  sessions.practice.variant = variant;
  sessions.practice.hideArrows = variant === "expert" || variant === "image";
  sessions.practice.imageMaxAttempts = practiceImageRounds;
  sessions.practice.columns = buildColumnsForVariant(variant);

  updateNavbarActiveState();
  renderActiveGameSession();
}

function startNewCustomGame(hideConfigPanel = true) {
  if (customSelectedColumns.length < 1) {
    customSelectedColumns = [...CLASSIC_COLUMNS];
  }
  customSelectedColumns = sortColumnsInCanonicalOrder(customSelectedColumns);
  saveCustomPrefs();

  const prevId = sessions.custom.secretPlayer?.id ?? null;
  sessions.custom.secretPlayer = pickRandomPlayablePlayer(prevId);
  sessions.custom.guesses = [];
  sessions.custom.gameOver = false;
  sessions.custom.endReason = null;
  sessions.custom.variant = "custom";
  sessions.custom.hideArrows = !customShowArrows;
  sessions.custom.columns = [...customSelectedColumns];

  if (hideConfigPanel) {
    customConfigPanel.classList.add("hidden");
  }
  renderActiveGameSession();
}

function restartCurrentGameSameType() {
  if (activeGameMode === "practice") {
    startNewPracticeGame(sessions.practice.variant);
  } else if (activeGameMode === "custom") {
    startNewCustomGame(true);
  } else if (activeGameMode === "survival") {
    startNewSurvivalGame(sessions.survival.variant);
  } else if (activeGameMode === "speedrun") {
    startNewSpeedrunGame(sessions.speedrun.variant);
  }
}

// --- RENDU DE LA GRILLE ET DE LA SESSION ---
function renderBoardHeader(columns, extendedClose = false) {
  const colCount = columns.length;
  const boardEl = boardHeaderEl.parentElement;
  boardEl.style.setProperty("--col-count", String(colCount));
  boardEl.style.setProperty("--board-min-width", `${175 + colCount * 85}px`);

  boardHeaderEl.innerHTML = `<div class="header-col-cell"><span>Joueur</span></div>`;
  columns.forEach(colKey => {
    const def = CLUE_DEFINITIONS[colKey];
    const intervalText = formatClueInterval(def, { extendedClose });
    const div = document.createElement("div");
    div.className = "header-col-cell";
    div.innerHTML = `
      <span>${def.label}</span>
      ${intervalText ? `<span class="header-interval">${intervalText}</span>` : ""}
    `;
    boardHeaderEl.appendChild(div);
  });
}

function applyVariantPill(variant) {
  if (variant === "remix") {
    modeActivePill.textContent = "Mélangé";
    modeActivePill.className = "mode-pill remix-pill";
  } else if (variant === "expert") {
    modeActivePill.textContent = "Expert";
    modeActivePill.className = "mode-pill expert-pill";
  } else if (variant === "image") {
    modeActivePill.textContent = "Portrait";
    modeActivePill.className = "mode-pill image-pill";
  } else {
    modeActivePill.textContent = "Standard";
    modeActivePill.className = "mode-pill classic-pill";
  }
}

function setChallengeEndScreenVisibility(isEndScreen) {
  const session = sessions[activeGameMode];
  const imageMode = isImageSession(session);

  topControlsEl.classList.toggle("hidden", isEndScreen);
  searchWrapperEl.classList.toggle("hidden", isEndScreen);
  gameBoardEl.classList.toggle("hidden", isEndScreen);
  resultContentEl.classList.toggle("hidden", isEndScreen);
  resultCard.classList.toggle("challenge-final-card", isEndScreen);

  if (isEndScreen) {
    imageClueStage.classList.add("hidden");
    boardLegendEl.classList.add("hidden");
  } else {
    imageClueStage.classList.toggle("hidden", !imageMode);
    boardLegendEl.classList.toggle("hidden", imageMode);
  }
}

let resultCardTimer = null;

function renderActiveGameSession() {
  if (resultCardTimer) {
    clearTimeout(resultCardTimer);
    resultCardTimer = null;
  }

  const session = sessions[activeGameMode];
  const isAnyDaily = isDailyMode(activeGameMode);
  const isCustom = activeGameMode === "custom";
  const isChallenge = isChallengeMode(activeGameMode);
  const imageMode = isImageSession(session);
  const extendedClose = hasExtendedClose(session);
  const isSurvival = activeGameMode === "survival";

  if (activeGameMode === "daily") {
    modeTitleEl.textContent = "Défi Quotidien";
    applyVariantPill("classic");
  } else if (activeGameMode === "dailyRemix") {
    modeTitleEl.textContent = "Défi Quotidien";
    applyVariantPill("remix");
  } else if (activeGameMode === "dailyExpert") {
    modeTitleEl.textContent = "Défi Quotidien";
    applyVariantPill("expert");
  } else if (activeGameMode === "dailyImage") {
    modeTitleEl.textContent = "Défi Quotidien";
    applyVariantPill("image");
  } else if (activeGameMode === "practice") {
    modeTitleEl.textContent = "Mode Pratique";
    applyVariantPill(session.variant);
  } else if (activeGameMode === "custom") {
    modeTitleEl.textContent = "Partie Personnalisée";
    modeActivePill.textContent = "Personnalisé";
    modeActivePill.className = "mode-pill custom-pill";
  } else if (activeGameMode === "survival") {
    modeTitleEl.textContent = "Mode Survie";
    applyVariantPill(session.variant);
  } else if (activeGameMode === "speedrun") {
    modeTitleEl.textContent = "Contre-la-montre";
    applyVariantPill(session.variant);
  }

  updateChallengeHUD();

  giveUpBtn.classList.toggle("hidden", isChallenge);
  newGameBtn.classList.toggle("hidden", isAnyDaily || (isChallenge && !session.runOver));
  customizeCluesBtn.classList.toggle("hidden", !isCustom);
  endCustomizeCluesBtn.classList.toggle("hidden", !isCustom);
  const isPracticeImage = activeGameMode === "practice" && imageMode;
  customizeRoundsBtn.classList.toggle("hidden", !isPracticeImage);
  endCustomizeRoundsBtn.classList.toggle("hidden", !isPracticeImage);
  practiceEndActions.classList.toggle("hidden", isAnyDaily);
  dailyNextInfo.classList.toggle("hidden", !isAnyDaily);
  studyModeToggleEl.classList.toggle("hidden", isSurvival);
  rosterBtn.classList.toggle("hidden", isSurvival);
  topActionButtonsEl.classList.toggle("hidden", isSurvival);

  setChallengeEndScreenVisibility(false);
  boardHeaderEl.classList.toggle("hidden", imageMode);
  if (legendExtendedCloseEl) {
    legendExtendedCloseEl.classList.toggle("hidden", !extendedClose);
  }

  if (imageMode) {
    boardHeaderEl.parentElement.style.setProperty("--board-min-width", "100%");
    updateImageStageDOM(session);
  } else {
    renderBoardHeader(session.columns, extendedClose);
  }

  attemptCountEl.textContent = `${session.guesses.length} / ${getMaxAttempts(session)}`;
  guessesContainer.innerHTML = "";
  resultCard.classList.add("hidden");
  challengeEndSummary.classList.add("hidden");

  session.guesses.forEach((playerId, index) => {
    const player = PLAYERS.find(p => p.id === playerId);
    if (!player) return;
    if (imageMode) {
      appendImageGuessRowDOM(player, session.secretPlayer, index + 1);
    } else {
      appendGuessRowDOM(player, session.secretPlayer, session.columns, false, session.hideArrows, extendedClose);
    }
  });

  inputEl.disabled = session.gameOver;
  giveUpBtn.disabled = session.gameOver;
  inputEl.value = "";

  if (session.gameOver) {
    showEndGameCard(session, false);
  } else if (
    customConfigPanel.classList.contains("hidden") &&
    imageConfigPanel.classList.contains("hidden")
  ) {
    inputEl.focus();
  }
}

// --- AUTOCOMPLÉTION ---
let activeAutocompleteIndex = -1;

function getPlayableAutocompleteItems() {
  return Array.from(autocompleteEl.querySelectorAll(".autocomplete-item:not(.disabled)"));
}

function setActiveAutocompleteIndex(index) {
  const items = getPlayableAutocompleteItems();
  items.forEach(el => el.classList.remove("active"));

  if (items.length === 0 || index < 0) {
    activeAutocompleteIndex = -1;
    return;
  }

  activeAutocompleteIndex = ((index % items.length) + items.length) % items.length;
  const activeEl = items[activeAutocompleteIndex];
  activeEl.classList.add("active");
  activeEl.scrollIntoView({ block: "nearest" });
}

function updateAutocomplete() {
  const session = sessions[activeGameMode];
  const query = normalizeStr(inputEl.value.trim());
  autocompleteEl.innerHTML = "";
  activeAutocompleteIndex = -1;

  if (!query || session.gameOver) {
    autocompleteEl.classList.add("hidden");
    return;
  }

  const guessedSet = new Set(session.guesses);
  const matches = PLAYERS.filter(
    p =>
      !guessedSet.has(p.id) &&
      (normalizeStr(p.name).includes(query) || String(p.number).startsWith(query))
  );

  if (matches.length === 0) {
    autocompleteEl.classList.add("hidden");
    return;
  }

  const showHints = activeGameMode !== "survival" && studyModeCheckbox.checked;
  let playableIdx = 0;

  matches.forEach(player => {
    const playable = isPlayablePlayer(player);
    const item = document.createElement("div");
    item.className = `autocomplete-item ${playable ? "" : "disabled"}`;
    item.innerHTML = `
      <strong>${player.name}</strong>
      ${showHints ? `<span class="hint-pill">#${player.number} • ${player.pos} • ${player.unit}</span>` : ""}
    `;
    if (playable) {
      const currentPlayableIdx = playableIdx++;
      item.addEventListener("mouseenter", () => setActiveAutocompleteIndex(currentPlayableIdx));
      item.addEventListener("click", () => submitGuess(player));
    }
    autocompleteEl.appendChild(item);
  });

  autocompleteEl.classList.remove("hidden");
}

// --- SOUMISSION D'UN ESSAI & FIN DE MANCHE ---
function submitGuess(player) {
  const session = sessions[activeGameMode];
  if (!isPlayablePlayer(player) || session.gameOver || session.guesses.includes(player.id)) return;

  session.guesses.push(player.id);
  const attemptNumber = session.guesses.length;
  const maxAttempts = getMaxAttempts(session);
  attemptCountEl.textContent = `${attemptNumber} / ${maxAttempts}`;
  inputEl.value = "";
  autocompleteEl.classList.add("hidden");

  const imageMode = isImageSession(session);

  if (imageMode) {
    appendImageGuessRowDOM(player, session.secretPlayer, attemptNumber);
  } else {
    appendGuessRowDOM(
      player,
      session.secretPlayer,
      session.columns,
      true,
      session.hideArrows,
      hasExtendedClose(session)
    );
  }

  if (player.id === session.secretPlayer.id) {
    finishSession("win");
  } else if (session.guesses.length >= maxAttempts) {
    finishSession("lose");
  } else {
    if (imageMode) {
      updateImageStageDOM(session);
    }
    if (isDailyMode(activeGameMode)) {
      saveDailySession(activeGameMode);
    }
  }
}

function appendGuessRowDOM(
  player,
  secretPlayer,
  columns,
  animate,
  hideArrows = false,
  extendedClose = false
) {
  const nameStatus = player.id === secretPlayer.id ? "exact" : "name-cell";

  const cellsData = [
    { text: player.name, status: nameStatus, sub: "" },
    ...columns.map(colKey =>
      CLUE_DEFINITIONS[colKey].evaluate(player, secretPlayer, { extendedClose })
    )
  ];

  const row = document.createElement("div");
  row.className = "guess-row";

  cellsData.forEach((cellInfo, index) => {
    const cell = document.createElement("div");
    cell.className = `cell ${cellInfo.status}`;
    cell.style.animationDelay = animate ? `${index * 90}ms` : "0ms";
    const arrowText = !hideArrows && cellInfo.sub ? cellInfo.sub : "";
    cell.innerHTML = `
      <span>${cellInfo.text}</span>
      ${arrowText ? `<span class="arrow-hint">${arrowText}</span>` : ""}
    `;
    row.appendChild(cell);
  });

  guessesContainer.appendChild(row);
}

function finishSession(reason) {
  const session = sessions[activeGameMode];
  session.gameOver = true;
  session.endReason = reason;
  inputEl.disabled = true;
  giveUpBtn.disabled = true;
  autocompleteEl.classList.add("hidden");

  if (activeGameMode === "survival") {
    if (reason === "win") {
      session.score += 1;
      session.runOver = false;
    } else {
      session.runOver = true;
      session.previousRecord = getRecord("survival", session.variant);
      session.isNewRecord =
        session.score > 0 && updateRecordIfBetter("survival", session.variant, session.score);
      newGameBtn.classList.remove("hidden");
    }
    updateChallengeHUD();
  } else if (activeGameMode === "speedrun") {
    if (reason === "win") {
      session.score += 1;
      if (session.score >= session.targetScore) {
        session.elapsedMs = performance.now() - session.startTime;
        stopSpeedrunTimer();
        session.runOver = true;
        session.previousRecord = getRecord("speedrun", session.variant);
        session.isNewRecord = updateRecordIfBetter("speedrun", session.variant, session.elapsedMs);
        newGameBtn.classList.remove("hidden");
      } else {
        session.runOver = false;
      }
    } else {
      session.runOver = false;
    }
    updateChallengeHUD();
  }

  if (isImageSession(session)) {
    updateImageStageDOM(session);
  }

  if (isDailyMode(activeGameMode)) {
    saveDailySession(activeGameMode);
    updateDailyMenuButtons();
  }

  showEndGameCard(session, reason !== "giveup" && !isImageSession(session));
}

function showEndGameCard(session, waitAnimation) {
  const secretPlayer = session.secretPlayer;
  const reason = session.endReason;
  const attemptsCount = session.guesses.length;
  const isChallenge = isChallengeMode(activeGameMode);
  const isChallengeFinal = isChallenge && session.runOver;

  const banner = document.getElementById("result-banner");

  if (activeGameMode === "survival" && session.runOver) {
    if (session.endedManually) {
      banner.className = "result-banner win";
      banner.textContent = "Partie de survie terminée !";
    } else {
      banner.className = "result-banner lose";
      banner.textContent = `Survie terminée ! Le joueur mystère était ${secretPlayer.name} (#${secretPlayer.number}).`;
    }
  } else if (activeGameMode === "speedrun" && session.runOver) {
    banner.className = "result-banner win";
    banner.textContent = `Contre-la-montre terminé en ${formatSpeedrunTime(session.elapsedMs)} !`;
  } else {
    banner.className = `result-banner ${reason === "win" ? "win" : "lose"}`;
    if (reason === "win") {
      banner.textContent = `Bravo ! Tu as trouvé ${secretPlayer.name} en ${attemptsCount} essai${attemptsCount > 1 ? "s" : ""} !`;
    } else if (reason === "giveup") {
      banner.textContent = `Réponse révélée : le joueur mystère était ${secretPlayer.name} (#${secretPlayer.number}).`;
    } else {
      banner.textContent = `Manche terminée ! Le joueur mystère était ${secretPlayer.name} (#${secretPlayer.number}).`;
    }
  }

  renderChallengeEndSummary(session);

  if (!isChallengeFinal) {
    if (isChallenge && !session.runOver) {
      nextRoundBtn.classList.remove("hidden");
      endSurvivalBtn.classList.toggle("hidden", activeGameMode !== "survival");
      playAgainBtn.classList.add("hidden");
      backToMenuBtn.classList.add("hidden");
    } else {
      nextRoundBtn.classList.add("hidden");
      endSurvivalBtn.classList.add("hidden");
      playAgainBtn.classList.remove("hidden");
      backToMenuBtn.classList.remove("hidden");
    }

    const photoEl = document.getElementById("player-photo");
    photoEl.src = getPlayerPhotoUrl(secretPlayer);
    photoEl.onerror = () => {
      photoEl.src = getPlayerFallbackPhotoUrl(secretPlayer);
    };

    setupXhekajEasterEgg(photoEl.closest(".photo-wrapper"), secretPlayer);

    document.getElementById("player-jersey-badge").textContent = `#${secretPlayer.number}`;
    document.getElementById("reveal-name").textContent = secretPlayer.name;
    document.getElementById("reveal-role").textContent = secretPlayer.note;

    const outStatus = getPlayerOutStatus(secretPlayer);
    const inRocket = isPlayerInRocket(secretPlayer);
    let statusBoxHTML = "";
    if (inRocket) {
      statusBoxHTML = `<div class="stat-box status-rocket-box"><div class="stat-label">Statut</div><div class="stat-val">Rocket de Laval (LAH)</div></div>`;
    } else if (outStatus) {
      statusBoxHTML = `<div class="stat-box ${outStatus === "Blessé" ? "status-injured-box" : "status-scratched-box"}"><div class="stat-label">Statut</div><div class="stat-val">${outStatus}</div></div>`;
    }

    document.getElementById("reveal-stats").innerHTML = `
      <div class="stat-box"><div class="stat-label">Position</div><div class="stat-val">${secretPlayer.pos} (${secretPlayer.unit})</div></div>
      ${statusBoxHTML}
      <div class="stat-box"><div class="stat-label">Unités spéc.</div><div class="stat-val">${formatSpecialTeams(secretPlayer)}</div></div>
      <div class="stat-box"><div class="stat-label">Âge</div><div class="stat-val">${secretPlayer.age} ans</div></div>
      <div class="stat-box"><div class="stat-label">Taille / Lancer</div><div class="stat-val">${secretPlayer.height} • ${secretPlayer.shoots}</div></div>
      <div class="stat-box"><div class="stat-label">Origine</div><div class="stat-val">${secretPlayer.hometown}</div></div>
    `;

    const revealSeasonStatsEl = document.getElementById("reveal-season-stats");
    const hasAhl = Boolean(getPlayerAhlStats(secretPlayer));
    if (revealStatsHeading) {
      revealStatsHeading.textContent = "Statistiques — Saison 2026-2027 (LNH)";
    }
    if (revealStatsToggle) {
      revealStatsToggle.innerHTML = `
        <button type="button" class="scope-toggle-btn active" data-scope="season">Saison 26-27</button>
        <button type="button" class="scope-toggle-btn" data-scope="career">Carrière</button>
        ${hasAhl ? `<button type="button" class="scope-toggle-btn" data-scope="ahl">Rocket (LAH)</button>` : ""}
      `;
    }
    revealSeasonStatsEl.innerHTML = buildSeasonStatsHTML(secretPlayer, true, "season");
  }

  if (resultCardTimer) {
    clearTimeout(resultCardTimer);
  }

  const revealCardNow = () => {
    resultCardTimer = null;
    if (isChallengeFinal) {
      setChallengeEndScreenVisibility(true);
    }
    resultCard.classList.remove("hidden");

    if (isChallengeFinal) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      resultCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    let focusTarget = dailyBackToMenuBtn;
    if (!isDailyMode(activeGameMode)) {
      if (isChallengeFinal) {
        focusTarget = challengePlayAgainBtn;
      } else if (isChallenge && !session.runOver) {
        focusTarget = nextRoundBtn;
      } else {
        focusTarget = playAgainBtn;
      }
    }
    if (focusTarget && !focusTarget.classList.contains("hidden")) {
      focusTarget.focus({ preventScroll: true });
    }
  };

  if (!waitAnimation && isChallengeFinal) {
    revealCardNow();
  } else {
    const delay = activeGameMode === "speedrun"
      ? (waitAnimation ? 180 : 40)
      : (waitAnimation ? 650 : 60);
    resultCardTimer = setTimeout(revealCardNow, delay);
  }
}

// --- ÉVÉNEMENTS DE JEU ET CONFIGURATION ---
customArrowsToggle.addEventListener("change", e => {
  customShowArrows = e.target.checked;
});

document.querySelectorAll(".preset-chip").forEach(chip => {
  chip.addEventListener("click", () => {
    const preset = chip.dataset.preset;
    if (preset === "classic") {
      customSelectedColumns = [...CLASSIC_COLUMNS];
    } else if (preset === "offense") {
      customSelectedColumns = ["g", "a", "pts", "shots", "toi"];
    } else if (preset === "physical") {
      customSelectedColumns = sortColumnsInCanonicalOrder(["height", "weight", "pim", "hits", "blocks"]);
    } else if (preset === "random") {
      const randomCount = 3 + Math.floor(Math.random() * 4);
      customSelectedColumns = sortColumnsInCanonicalOrder(
        shuffleArray(ALL_AVAILABLE_COLUMNS).slice(0, randomCount)
      );
    } else if (preset === "clear") {
      customSelectedColumns = [];
    }
    renderCustomConfigUI();
  });
});

applyCustomGameBtn.addEventListener("click", () => {
  if (customSelectedColumns.length >= 1 && customSelectedColumns.length <= 6) {
    startNewCustomGame(true);
  }
});

cancelCustomConfigBtn.addEventListener("click", () => customConfigPanel.classList.add("hidden"));
customizeCluesBtn.addEventListener("click", openCustomConfigPanel);
endCustomizeCluesBtn.addEventListener("click", openCustomConfigPanel);

applyImageGameBtn.addEventListener("click", () => {
  practiceImageRounds = pendingImageRounds;
  imageConfigPanel.classList.add("hidden");
  startNewPracticeGame("image");
});

cancelImageConfigBtn.addEventListener("click", () => imageConfigPanel.classList.add("hidden"));
customizeRoundsBtn.addEventListener("click", openImageConfigPanel);
endCustomizeRoundsBtn.addEventListener("click", openImageConfigPanel);

newGameBtn.addEventListener("click", restartCurrentGameSameType);
playAgainBtn.addEventListener("click", restartCurrentGameSameType);
challengePlayAgainBtn.addEventListener("click", restartCurrentGameSameType);
backToMenuBtn.addEventListener("click", () => switchView("menu"));
dailyBackToMenuBtn.addEventListener("click", () => switchView("menu"));
challengeBackToMenuBtn.addEventListener("click", () => switchView("menu"));

nextRoundBtn.addEventListener("click", () => {
  if (activeGameMode === "survival") {
    advanceSurvivalRound();
  } else if (activeGameMode === "speedrun") {
    advanceSpeedrunRound();
  }
});

endSurvivalBtn.addEventListener("click", openEndSurvivalConfirmModal);

inputEl.addEventListener("input", updateAutocomplete);
studyModeCheckbox.addEventListener("change", updateAutocomplete);

inputEl.addEventListener("keydown", e => {
  const items = getPlayableAutocompleteItems();
  if (autocompleteEl.classList.contains("hidden") || items.length === 0) return;

  if (e.key === "ArrowDown") {
    e.preventDefault();
    setActiveAutocompleteIndex(activeAutocompleteIndex === -1 ? 0 : activeAutocompleteIndex + 1);
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    setActiveAutocompleteIndex(activeAutocompleteIndex === -1 ? items.length - 1 : activeAutocompleteIndex - 1);
  } else if (e.key === "Enter" && !e.repeat) {
    e.preventDefault();
    const target = items[activeAutocompleteIndex >= 0 ? activeAutocompleteIndex : 0];
    if (target) target.click();
  }
});

giveUpBtn.addEventListener("click", () => {
  if (isChallengeMode(activeGameMode)) return;
  const session = sessions[activeGameMode];
  if (!session.gameOver) finishSession("giveup");
});

rosterBtn.addEventListener("click", () => {
  if (activeGameMode === "survival") return;
  openRosterModal();
});

if (revealStatsToggle) {
  revealStatsToggle.addEventListener("click", async e => {
    const btn = e.target.closest(".scope-toggle-btn");
    if (!btn) return;

    const session = sessions[activeGameMode];
    if (!session || !session.secretPlayer) return;
    const scope = btn.dataset.scope;

    revealStatsToggle.querySelectorAll(".scope-toggle-btn").forEach(b => {
      b.classList.toggle("active", b === btn);
    });

    if (revealStatsHeading) {
      if (scope === "career") {
        revealStatsHeading.textContent = "Statistiques — Carrière LNH";
      } else if (scope === "ahl") {
        revealStatsHeading.textContent = "Statistiques — Rocket de Laval (LAH)";
      } else {
        revealStatsHeading.textContent = "Statistiques — Saison 2026-2027 (LNH)";
      }
    }

    const revealSeasonStatsEl = document.getElementById("reveal-season-stats");
    revealSeasonStatsEl.innerHTML = buildSeasonStatsHTML(session.secretPlayer, true, scope);

    if (scope === "career" && typeof fetchPlayerCareerFromAPI === "function") {
      const updated = await fetchPlayerCareerFromAPI(session.secretPlayer);
      if (updated && btn.classList.contains("active")) {
        revealSeasonStatsEl.innerHTML = buildSeasonStatsHTML(session.secretPlayer, true, "career");
      }
    }
  });
}
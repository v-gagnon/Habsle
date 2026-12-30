// Modes Survie & Contre-la-montre : chronomètre, HUD, séries et résumé final

const challengeHud = document.getElementById("challenge-hud");
const hudScoreVal = document.getElementById("hud-score-val");
const hudTimerPill = document.getElementById("hud-timer-pill");
const hudTimerVal = document.getElementById("hud-timer-val");
const hudRecordVal = document.getElementById("hud-record-val");
const challengeEndSummary = document.getElementById("challenge-end-summary");
const challengeSummaryStats = document.getElementById("challenge-summary-stats");
const challengeNewRecordSlot = document.getElementById("challenge-new-record-slot");

const confirmEndSurvivalModal = document.getElementById("confirm-end-survival-modal");
const confirmSurvivalMessage = document.getElementById("confirm-survival-message");
const closeConfirmSurvivalBtn = document.getElementById("close-confirm-survival-btn");
const cancelEndSurvivalBtn = document.getElementById("cancel-end-survival-btn");
const confirmEndSurvivalBtn = document.getElementById("confirm-end-survival-btn");

let speedrunTimerInterval = null;

function stopSpeedrunTimer() {
  if (speedrunTimerInterval) {
    clearInterval(speedrunTimerInterval);
    speedrunTimerInterval = null;
  }
}

function startSpeedrunTimer() {
  stopSpeedrunTimer();
  speedrunTimerInterval = setInterval(() => {
    const session = sessions.speedrun;
    if (activeGameMode !== "speedrun" || session.runOver || session.startTime === null) {
      stopSpeedrunTimer();
      return;
    }
    session.elapsedMs = performance.now() - session.startTime;
    hudTimerVal.textContent = formatSpeedrunTime(session.elapsedMs);
  }, 50);
}

function resetSurvivalSession() {
  const s = sessions.survival;
  s.secretPlayer = null;
  s.guesses = [];
  s.gameOver = false;
  s.endReason = null;
  s.roundNumber = 1;
  s.score = 0;
  s.runOver = false;
  s.endedManually = false;
  s.isNewRecord = false;
  s.previousRecord = null;
}

function resetSpeedrunSession() {
  stopSpeedrunTimer();
  const s = sessions.speedrun;
  s.secretPlayer = null;
  s.guesses = [];
  s.gameOver = false;
  s.endReason = null;
  s.roundNumber = 1;
  s.score = 0;
  s.startTime = null;
  s.elapsedMs = 0;
  s.runOver = false;
  s.isNewRecord = false;
  s.previousRecord = null;
}

function updateChallengeHUD() {
  if (!isChallengeMode(activeGameMode)) {
    challengeHud.classList.add("hidden");
    return;
  }

  challengeHud.classList.remove("hidden");

  if (activeGameMode === "survival") {
    const session = sessions.survival;
    const best = getRecord("survival", session.variant);
    hudScoreVal.textContent = `${session.score}`;
    hudTimerPill.classList.add("hidden");
    hudRecordVal.textContent = best !== null ? `${best}` : "—";
  } else if (activeGameMode === "speedrun") {
    const session = sessions.speedrun;
    const best = getRecord("speedrun", session.variant);
    hudScoreVal.textContent = `${session.score} / ${session.targetScore}`;
    hudTimerPill.classList.remove("hidden");
    hudTimerVal.textContent = formatSpeedrunTime(session.elapsedMs);
    hudRecordVal.textContent = best !== null ? formatSpeedrunTime(best) : "—";
  }
}

function startNewSurvivalGame(variant = sessions.survival.variant || "classic") {
  const s = sessions.survival;
  s.variant = variant;
  s.roundNumber = 1;
  s.score = 0;
  s.runOver = false;
  s.endedManually = false;
  s.isNewRecord = false;
  s.previousRecord = getRecord("survival", variant);
  s.secretPlayer = pickRandomPlayablePlayer();
  s.guesses = [];
  s.gameOver = false;
  s.endReason = null;
  s.hideArrows = variant === "expert" || variant === "image";
  s.columns = buildColumnsForVariant(variant);
  s.maxAttempts = getSurvivalMaxAttempts(variant, 1);

  activeGameMode = "survival";
  updateNavbarActiveState();
  renderActiveGameSession();
}

function advanceSurvivalRound() {
  const s = sessions.survival;
  if (s.runOver || !s.gameOver) return;

  const prevId = s.secretPlayer?.id ?? null;
  s.roundNumber += 1;
  s.secretPlayer = pickRandomPlayablePlayer(prevId);
  s.guesses = [];
  s.gameOver = false;
  s.endReason = null;
  s.columns = buildColumnsForVariant(s.variant);
  s.maxAttempts = getSurvivalMaxAttempts(s.variant, s.roundNumber);

  renderActiveGameSession();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function endSurvivalRunManually() {
  const s = sessions.survival;
  if (activeGameMode !== "survival" || s.runOver || !s.gameOver) return;

  s.runOver = true;
  s.endedManually = true;
  s.previousRecord = getRecord("survival", s.variant);
  s.isNewRecord = s.score > 0 && updateRecordIfBetter("survival", s.variant, s.score);

  const newGameBtnEl = document.getElementById("new-game-btn");
  if (newGameBtnEl) newGameBtnEl.classList.remove("hidden");
  updateChallengeHUD();
  showEndGameCard(s, false);
}

function startNewSpeedrunGame(variant = sessions.speedrun.variant || "classic") {
  stopSpeedrunTimer();
  const s = sessions.speedrun;
  s.variant = variant;
  s.roundNumber = 1;
  s.score = 0;
  s.targetScore = SPEEDRUN_TARGETS[variant] || 5;
  s.startTime = performance.now();
  s.elapsedMs = 0;
  s.runOver = false;
  s.isNewRecord = false;
  s.previousRecord = getRecord("speedrun", variant);
  s.secretPlayer = pickRandomPlayablePlayer();
  s.guesses = [];
  s.gameOver = false;
  s.endReason = null;
  s.hideArrows = variant === "expert" || variant === "image";
  s.columns = buildColumnsForVariant(variant);

  activeGameMode = "speedrun";
  updateNavbarActiveState();
  renderActiveGameSession();
  startSpeedrunTimer();
}

function advanceSpeedrunRound() {
  const s = sessions.speedrun;
  if (s.runOver || !s.gameOver) return;

  const prevId = s.secretPlayer?.id ?? null;
  s.roundNumber += 1;
  s.secretPlayer = pickRandomPlayablePlayer(prevId);
  s.guesses = [];
  s.gameOver = false;
  s.endReason = null;
  s.columns = buildColumnsForVariant(s.variant);

  renderActiveGameSession();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderChallengeEndSummary(session) {
  if (!isChallengeMode(activeGameMode) || !session.runOver) {
    challengeEndSummary.classList.add("hidden");
    challengeSummaryStats.innerHTML = "";
    challengeNewRecordSlot.innerHTML = "";
    return;
  }

  challengeNewRecordSlot.innerHTML = session.isNewRecord
    ? `<span class="new-record-badge">★ Nouveau record !</span>`
    : "";

  if (activeGameMode === "survival") {
    const best = getRecord("survival", session.variant);
    challengeSummaryStats.innerHTML = `
      <div class="challenge-summary-box">
        <div class="challenge-summary-label">Score final</div>
        <div class="challenge-summary-val">${session.score}</div>
      </div>
      <div class="challenge-summary-box record-box">
        <div class="challenge-summary-label">Record</div>
        <div class="challenge-summary-val">${best !== null ? best : "—"}</div>
      </div>
    `;
  } else if (activeGameMode === "speedrun") {
    const best = getRecord("speedrun", session.variant);
    challengeSummaryStats.innerHTML = `
      <div class="challenge-summary-box">
        <div class="challenge-summary-label">Temps final</div>
        <div class="challenge-summary-val">${formatSpeedrunTime(session.elapsedMs)}</div>
      </div>
      <div class="challenge-summary-box record-box">
        <div class="challenge-summary-label">Record</div>
        <div class="challenge-summary-val">${best !== null ? formatSpeedrunTime(best) : "—"}</div>
      </div>
    `;
  }

  challengeEndSummary.classList.remove("hidden");
}

function openEndSurvivalConfirmModal() {
  const score = sessions.survival.score;
  confirmSurvivalMessage.textContent =
    `Veux-tu vraiment terminer cette partie de survie ? Ton score actuel (${score}) sera enregistré comme résultat final.`;
  confirmEndSurvivalModal.classList.remove("hidden");
}

closeConfirmSurvivalBtn.addEventListener("click", () => confirmEndSurvivalModal.classList.add("hidden"));
cancelEndSurvivalBtn.addEventListener("click", () => confirmEndSurvivalModal.classList.add("hidden"));
confirmEndSurvivalModal.addEventListener("click", e => {
  if (e.target === confirmEndSurvivalModal) confirmEndSurvivalModal.classList.add("hidden");
});
confirmEndSurvivalBtn.addEventListener("click", () => {
  confirmEndSurvivalModal.classList.add("hidden");
  endSurvivalRunManually();
});
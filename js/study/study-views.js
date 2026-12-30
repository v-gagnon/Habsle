// Sous-vues du Mode Étude : Alignement, Matchs précédents, Classements LNH et Règles de la LNH

const studySearchInput = document.getElementById("study-search-input");
const rulesSearchInput = document.getElementById("rules-search-input");
const rulesCategoryFiltersEl = document.getElementById("rules-category-filters");
const rulesCollapseAllBtn = document.getElementById("rules-collapse-all-btn");
const standingsModeToggle = document.getElementById("standings-mode-toggle");

let activeStandingsMode = "division"; // "division" | "league"
let activeRuleCategory = "all";

function escapeHTML(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// =========================================================
// 1. ALIGNEMENT DES CANADIENS (+ ROCKET DE LAVAL)
// =========================================================
function renderStudyDirectory(filterText = "") {
  const studyDirectoryContent = document.getElementById("study-directory-content");
  if (!studyDirectoryContent) return;

  const query = normalizeStr(filterText.trim());
  studyDirectoryContent.innerHTML = "";

  UNITS_ORDER.forEach(unitName => {
    const unitPlayers = sortPlayersForUnit(
      PLAYERS.filter(p => {
        if (p.unit !== unitName) return false;
        if (!query) return true;
        const specStr = formatSpecialTeams(p);
        const outStatusStr = getPlayerOutStatus(p) || "";
        const rocketStr = isPlayerInRocket(p) ? "rocket laval lah ahl" : "";
        return (
          normalizeStr(p.name).includes(query) ||
          String(p.number).includes(query) ||
          normalizeStr(p.pos).includes(query) ||
          normalizeStr(p.unit).includes(query) ||
          normalizeStr(specStr).includes(query) ||
          normalizeStr(outStatusStr).includes(query) ||
          rocketStr.includes(query)
        );
      })
    );

    if (unitPlayers.length === 0) return;

    const sectionTitle = UNIT_SECTION_TITLES[unitName] || unitName;
    const section = document.createElement("div");
    section.innerHTML = `<div class="unit-group-title">${sectionTitle}</div>`;

    const grid = document.createElement("div");
    grid.className = "study-cards-grid";

    unitPlayers.forEach(player => {
      const card = document.createElement("div");
      card.className = "study-player-card";
      const mugUrl = getPlayerPhotoUrl(player);
      const fallbackUrl = getPlayerFallbackPhotoUrl(player);
      const specText = formatSpecialTeams(player);
      const outStatus = getPlayerOutStatus(player);
      const inRocket = isPlayerInRocket(player);

      let statusBadgeHTML = "";
      if (inRocket) {
        statusBadgeHTML = `<div class="study-status-row"><span class="out-status-badge rocket">Rocket de Laval</span></div>`;
      } else if (outStatus) {
        statusBadgeHTML = `<div class="study-status-row"><span class="out-status-badge ${outStatus === "Blessé" ? "injured" : "scratched"}">${outStatus}</span></div>`;
      }

      card.innerHTML = `
        <img class="study-avatar" src="${mugUrl}" alt="${escapeHTML(player.name)}" onerror="this.onerror=null;this.src='${fallbackUrl}';" />
        <div class="study-info">
          <div class="study-info-top">
            <span class="roster-num">#${player.number}</span>
            <h4>${escapeHTML(player.name)}</h4>
          </div>
          ${statusBadgeHTML}
          <div class="study-specs">
            ${player.pos} • ${player.age} ans • Lancer ${player.shoots} • Unités spéc. : ${specText}
          </div>
          <div class="study-note">${escapeHTML(player.note)} (${escapeHTML(player.hometown)})</div>
        </div>
      `;

      card.addEventListener("click", () => openStudyProfileModal(player));
      grid.appendChild(card);
    });

    section.appendChild(grid);
    studyDirectoryContent.appendChild(section);
  });

  if (!studyDirectoryContent.children.length) {
    studyDirectoryContent.innerHTML = `<div class="study-empty-state">Aucun joueur ne correspond à cette recherche.</div>`;
  }
}

// =========================================================
// 2. MATCHS PRÉCÉDENTS (ACCORDÉONS)
// =========================================================
const MONTHS_FR_SHORT = [
  "janv.", "févr.", "mars", "avr.", "mai", "juin",
  "juil.", "août", "sept.", "oct.", "nov.", "déc."
];

function formatGameDateShort(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return "";
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return dateStr;
  const day = parseInt(m[3], 10);
  const monthIdx = parseInt(m[2], 10) - 1;
  return `${day} ${MONTHS_FR_SHORT[monthIdx] || ""}`;
}

function getGameResultTone(resultCode) {
  if (!resultCode) return "loss";
  if (resultCode.startsWith("V")) return "win";
  if (resultCode === "D.P." || resultCode === "D.F.") return "otl";
  return "loss";
}

function formatPeriodLabel(periodNum, periodType) {
  const pt = (periodType || "REG").toUpperCase();
  if (pt === "OT") return periodNum > 4 ? `${periodNum - 3}e prolongation` : "Prolongation";
  if (pt === "SO") return "Fusillade";
  if (periodNum === 1) return "1re période";
  if (periodNum === 2) return "2e période";
  if (periodNum === 3) return "3e période";
  return `Période ${periodNum}`;
}

function getGoalSituationTags(goal) {
  const tags = [];
  if (goal.strength === "pp") tags.push("AN");
  if (goal.strength === "sh") tags.push("DN");
  if (goal.goalModifier === "empty-net") tags.push("FD");
  if (goal.goalModifier === "penalty-shot") tags.push("TP");
  return tags;
}

function buildGameDetailsHTML(game) {
  const goals = Array.isArray(game.goals) ? game.goals : [];
  const stars = Array.isArray(game.threeStars) ? game.threeStars : [];

  // Groupement des buts par période
  let goalsHTML = "";
  if (goals.length === 0) {
    goalsHTML = `<div class="goal-assists">Aucun but marqué en temps réglementaire ou en prolongation.</div>`;
  } else {
    const groups = [];
    goals.forEach(g => {
      const key = `${g.period}-${g.periodType}`;
      let group = groups.find(gr => gr.key === key);
      if (!group) {
        group = { key, label: formatPeriodLabel(g.period, g.periodType), items: [] };
        groups.push(group);
      }
      group.items.push(g);
    });

    goalsHTML = groups
      .map(group => {
        const rows = group.items
          .map(g => {
            const isMtl = g.team === "MTL";
            const assistsText =
              Array.isArray(g.assists) && g.assists.length > 0
                ? `(${g.assists.map(escapeHTML).join(", ")})`
                : "(sans aide)";
            const tagsHTML = getGoalSituationTags(g)
              .map(tag => `<span class="goal-tag">${tag}</span>`)
              .join("");

            return `
              <div class="game-goal-row ${isMtl ? "is-mtl" : ""}">
                <span class="goal-time">${escapeHTML(g.time || "—")}</span>
                <span class="goal-team-tag ${isMtl ? "is-mtl" : ""}">${escapeHTML(g.team || "—")}</span>
                <div class="goal-info">
                  <span class="goal-scorer">${escapeHTML(g.scorer)}</span>
                  <span class="goal-assists">${assistsText}</span>
                  ${tagsHTML}
                </div>
              </div>
            `;
          })
          .join("");

        return `
          <div class="game-period-block">
            <div class="game-period-label">${group.label}</div>
            ${rows}
          </div>
        `;
      })
      .join("");
  }

  let starsHTML = "";
  if (stars.length > 0) {
    const starCards = stars
      .map((s, idx) => {
        const rank = s.star || idx + 1;
        const starsGlyph = "★".repeat(Math.min(3, Math.max(1, rank)));
        const isMtl = s.team === "MTL";
        const metaParts = [s.team, s.sweaterNo ? `#${s.sweaterNo}` : "", s.position].filter(Boolean);

        return `
          <div class="game-star-card ${isMtl ? "is-mtl" : ""}">
            <span class="star-rank">${starsGlyph}</span>
            <span class="star-name">${escapeHTML(s.name)}</span>
            <span class="star-meta">${escapeHTML(metaParts.join(" • "))}</span>
          </div>
        `;
      })
      .join("");

    starsHTML = `
      <div class="game-detail-block">
        <div class="profile-section-title">Trois étoiles du match</div>
        <div class="game-stars-grid">${starCards}</div>
      </div>
    `;
  }

  return `
    <div class="game-detail-block">
      <div class="profile-section-title">Sommaire des buts</div>
      ${goalsHTML}
    </div>
    ${starsHTML}
  `;
}

async function renderStudyGames() {
  const container = document.getElementById("study-games-list");
  const recordPill = document.getElementById("study-games-record-pill");
  if (!container) return;

  if (!TEAMS_DATA) {
    await loadTeamsData();
  }

  const games = Array.isArray(LIVE_DATA.games) ? LIVE_DATA.games : [];

  // Pastille de fiche globale des Canadiens en haut
  if (recordPill) {
    const mtlStanding = (LIVE_DATA.standings || []).find(t => t.abbrev === "MTL");
    if (mtlStanding) {
      recordPill.innerHTML = `Fiche : <strong>${mtlStanding.w}-${mtlStanding.l}-${mtlStanding.otl}</strong> (${mtlStanding.pts} pts)`;
      recordPill.classList.remove("hidden");
    } else if (games.length > 0) {
      const regGames = games.filter(g => g.gameType === 2);
      const w = regGames.filter(g => g.result?.startsWith("V")).length;
      const otl = regGames.filter(g => g.result === "D.P." || g.result === "D.F.").length;
      const l = regGames.length - w - otl;
      recordPill.innerHTML = `Fiche : <strong>${w}-${l}-${otl}</strong> (${w * 2 + otl} pts)`;
      recordPill.classList.remove("hidden");
    } else {
      recordPill.classList.add("hidden");
    }
  }

  container.innerHTML = "";
  if (games.length === 0) {
    container.innerHTML = `<div class="study-empty-state">Aucun match chargé pour le moment. Clique sur « Actualiser » pour récupérer les données.</div>`;
    return;
  }

  games.forEach(game => {
    const oppInfo = getTeamDisplayInfo(game.opponent);
    const matchupLabel = game.isHome
      ? `${oppInfo.shortName} @ Canadiens`
      : `Canadiens @ ${oppInfo.shortName}`;
    const tone = getGameResultTone(game.result);
    const dateLabel = formatGameDateShort(game.date);
    const scoreText = `${game.result} ${game.mtlScore}-${game.oppScore}`;

    const item = document.createElement("article");
    item.className = `game-accordion result-${tone}`;

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "game-accordion-trigger";
    trigger.setAttribute("aria-expanded", "false");
    trigger.innerHTML = `
      <div class="game-summary-main">
        <span class="game-date">${escapeHTML(dateLabel)}</span>
        <span class="game-matchup">${escapeHTML(matchupLabel)}</span>
      </div>
      <div class="game-summary-right">
        <span class="game-result-badge ${tone}">${escapeHTML(scoreText)}</span>
        <span class="accordion-caret">▾</span>
      </div>
    `;

    const body = document.createElement("div");
    body.className = "game-accordion-body hidden";

    trigger.addEventListener("click", () => {
      const willOpen = !item.classList.contains("open");
      if (willOpen && !body.dataset.rendered) {
        body.innerHTML = buildGameDetailsHTML(game);
        body.dataset.rendered = "1";
      }
      item.classList.toggle("open", willOpen);
      body.classList.toggle("hidden", !willOpen);
      trigger.setAttribute("aria-expanded", String(willOpen));
    });

    item.appendChild(trigger);
    item.appendChild(body);
    container.appendChild(item);
  });
}

// =========================================================
// 3. CLASSEMENTS LNH (DIVISION / TOUTES LES ÉQUIPES)
// =========================================================
function formatStreakFr(code, count) {
  if (!code || !count) return { text: "—", cls: "" };
  const c = String(code).toUpperCase();
  if (c === "W") return { text: `${count}V`, cls: "win" };
  if (c === "L") return { text: `${count}D`, cls: "loss" };
  if (c === "OT" || c === "OTL") return { text: `${count}DP`, cls: "otl" };
  return { text: `${count}${c}`, cls: "" };
}

function getPlayoffRowClass(team) {
  if (team.divisionSeq >= 1 && team.divisionSeq <= 3) return "playoff-division";
  if (team.wildcardSeq === 1 || team.wildcardSeq === 2) return "playoff-wildcard";
  return "";
}

function buildStandingsTableHTML(teams, useLeaguePosition = false) {
  const rowsHTML = teams
    .map((team, idx) => {
      const info = getTeamDisplayInfo(team.abbrev);
      const pos = useLeaguePosition ? (team.leagueSeq || idx + 1) : (team.divisionSeq || idx + 1);
      const playoffCls = getPlayoffRowClass(team);
      const mtlCls = team.abbrev === "MTL" ? "is-mtl" : "";
      const rowClasses = [playoffCls, mtlCls].filter(Boolean).join(" ");

      const diffVal = team.goalDiff ?? 0;
      const diffText = diffVal > 0 ? `+${diffVal}` : `${diffVal}`;
      const diffCls = diffVal > 0 ? "diff-pos" : diffVal < 0 ? "diff-neg" : "diff-zero";

      const streak = formatStreakFr(team.streakCode, team.streakCount);
      const logoHTML = team.logo
        ? `<img class="standings-team-logo" src="${escapeHTML(team.logo)}" alt="${escapeHTML(info.shortName)}" loading="lazy" />`
        : "";

      return `
        <tr class="${rowClasses}">
          <td>${pos}</td>
          <td>
            <div class="standings-team-cell">
              ${logoHTML}
              <span class="standings-team-name">${escapeHTML(info.fullName)}</span>
            </div>
          </td>
          <td>${team.gp}</td>
          <td class="standings-pts-cell">${team.pts}</td>
          <td>${team.w}</td>
          <td>${team.l}</td>
          <td>${team.otl}</td>
          <td class="${diffCls}">${diffText}</td>
          <td><span class="streak-pill ${streak.cls}">${escapeHTML(streak.text)}</span></td>
        </tr>
      `;
    })
    .join("");

  return `
    <div class="standings-table-wrap">
      <table class="standings-table">
        <thead>
          <tr>
            <th>#</th>
            <th class="col-team">Équipe</th>
            <th>PJ</th>
            <th>PTS</th>
            <th>V</th>
            <th>D</th>
            <th>DP</th>
            <th>Diff</th>
            <th>Séq</th>
          </tr>
        </thead>
        <tbody>${rowsHTML}</tbody>
      </table>
    </div>
  `;
}

async function renderStudyStandings() {
  const container = document.getElementById("study-standings-content");
  if (!container) return;

  if (!TEAMS_DATA) {
    await loadTeamsData();
  }

  const standings = Array.isArray(LIVE_DATA.standings) ? LIVE_DATA.standings : [];
  container.innerHTML = "";

  if (standings.length === 0) {
    container.innerHTML = `<div class="study-empty-state">Aucun classement chargé pour le moment. Clique sur « Actualiser » pour récupérer les données.</div>`;
    return;
  }

  if (activeStandingsMode === "league") {
    const sorted = [...standings].sort(
      (a, b) => (a.leagueSeq || 99) - (b.leagueSeq || 99) || b.pts - a.pts
    );
    const group = document.createElement("div");
    group.className = "standings-group";
    group.innerHTML = `
      <div class="unit-group-title">Classement général de la LNH (32 équipes)</div>
      ${buildStandingsTableHTML(sorted, true)}
    `;
    container.appendChild(group);
    return;
  }

  // Mode par division : Atlantique (Canadiens) toujours en premier
  const divNamesFr = TEAMS_DATA?.divisionNamesFr || {
    Atlantic: "Atlantique",
    Metropolitan: "Métropolitaine",
    Central: "Centrale",
    Pacific: "Pacifique"
  };
  const divisionOrder = TEAMS_DATA?.divisionOrder || [
    "Atlantique",
    "Métropolitaine",
    "Centrale",
    "Pacifique"
  ];

  const grouped = new Map();
  divisionOrder.forEach(divFr => grouped.set(divFr, []));

  standings.forEach(team => {
    const info = getTeamDisplayInfo(team.abbrev);
    const divFr = divNamesFr[team.division] || info.division || team.division || "Autre";
    if (!grouped.has(divFr)) grouped.set(divFr, []);
    grouped.get(divFr).push(team);
  });

  grouped.forEach((teams, divName) => {
    if (teams.length === 0) return;
    const sorted = [...teams].sort(
      (a, b) => (a.divisionSeq || 99) - (b.divisionSeq || 99) || b.pts - a.pts
    );
    const group = document.createElement("div");
    group.className = "standings-group";
    group.innerHTML = `
      <div class="unit-group-title">Division ${escapeHTML(divName)}</div>
      ${buildStandingsTableHTML(sorted, false)}
    `;
    container.appendChild(group);
  });
}

// =========================================================
// 4. RÈGLES DE LA LNH (RECHERCHE BILINGUE & ACCORDÉONS)
// =========================================================
function renderRulesCategoryChips() {
  if (!rulesCategoryFiltersEl || !RULES_DATA) return;
  rulesCategoryFiltersEl.innerHTML = "";

  const allChip = document.createElement("button");
  allChip.type = "button";
  allChip.className = `rules-filter-chip ${activeRuleCategory === "all" ? "active" : ""}`;
  allChip.textContent = "Toutes";
  allChip.addEventListener("click", () => {
    activeRuleCategory = "all";
    renderRulesCategoryChips();
    renderStudyRulesList();
  });
  rulesCategoryFiltersEl.appendChild(allChip);

  (RULES_DATA.categories || []).forEach(cat => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `rules-filter-chip ${activeRuleCategory === cat.id ? "active" : ""}`;
    btn.textContent = cat.label;
    btn.addEventListener("click", () => {
      activeRuleCategory = cat.id;
      renderRulesCategoryChips();
      renderStudyRulesList();
    });
    rulesCategoryFiltersEl.appendChild(btn);
  });
}

function ruleMatchesQuery(rule, query) {
  if (!query) return true;
  const tokens = query.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const haystack = normalizeStr(
    [
      `regle ${rule.number}`,
      `rule ${rule.number}`,
      rule.titleFr,
      rule.titleEn,
      rule.penalty,
      ...(rule.aliases || []),
      ...(rule.summary || []),
      ...(rule.details || []).map(d => `${d.heading} ${d.text}`)
    ].join(" ")
  );

  return tokens.every(tok => haystack.includes(tok));
}

function renderStudyRulesList() {
  const container = document.getElementById("study-rules-content");
  if (!container || !RULES_DATA) return;

  const query = normalizeStr((rulesSearchInput?.value || "").trim());
  const filtered = (RULES_DATA.rules || []).filter(rule => {
    if (activeRuleCategory !== "all" && rule.category !== activeRuleCategory) {
      return false;
    }
    return ruleMatchesQuery(rule, query);
  });

  container.innerHTML = "";
  if (filtered.length === 0) {
    container.innerHTML = `<div class="study-empty-state">Aucune règle trouvée pour cette recherche.</div>`;
    return;
  }

  filtered.forEach(rule => {
    const article = document.createElement("article");
    article.className = "rule-accordion";

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "rule-accordion-trigger";
    trigger.setAttribute("aria-expanded", "false");
    trigger.innerHTML = `
      <div class="rule-header-main">
        <div class="rule-title-row">
          <span class="rule-num-badge">Règle ${escapeHTML(rule.number)}</span>
          <span class="rule-title-fr">${escapeHTML(rule.titleFr)}</span>
          <span class="rule-title-en">${escapeHTML(rule.titleEn)}</span>
        </div>
        <div class="rule-penalty-line"><strong>Sanction :</strong> ${escapeHTML(rule.penalty)}</div>
      </div>
      <span class="accordion-caret">▾</span>
    `;

    const summaryItems = (rule.summary || [])
      .map(line => `<li>${escapeHTML(line)}</li>`)
      .join("");
    const detailsBlocks = (rule.details || [])
      .map(
        d => `
          <div class="rule-detail-block">
            <h4>${escapeHTML(d.heading)}</h4>
            <p>${escapeHTML(d.text)}</p>
          </div>
        `
      )
      .join("");

    const body = document.createElement("div");
    body.className = "rule-accordion-body hidden";
    body.innerHTML = `
      <div class="rule-summary-box">
        <div class="rule-summary-title">En bref</div>
        <ul class="rule-summary-list">${summaryItems}</ul>
      </div>
      ${detailsBlocks ? `<div class="rule-details-blocks">${detailsBlocks}</div>` : ""}
    `;

    trigger.addEventListener("click", () => {
      const willOpen = !article.classList.contains("open");
      article.classList.toggle("open", willOpen);
      body.classList.toggle("hidden", !willOpen);
      trigger.setAttribute("aria-expanded", String(willOpen));
    });

    article.appendChild(trigger);
    article.appendChild(body);
    container.appendChild(article);
  });
}

async function renderStudyRules() {
  const container = document.getElementById("study-rules-content");
  if (!container) return;

  if (!RULES_DATA) {
    container.innerHTML = `<div class="study-empty-state">Chargement des règles de la LNH...</div>`;
    const loaded = await loadRulesData();
    if (!loaded) {
      container.innerHTML = `<div class="study-empty-state">Impossible de charger data/nhl-rules.json.</div>`;
      return;
    }
  }

  renderRulesCategoryChips();
  renderStudyRulesList();
}

// =========================================================
// DISPATCHER DES SOUS-VUES ÉTUDE & CONTRÔLES
// =========================================================
function renderActiveStudySubView() {
  const validSections = ["roster", "games", "standings", "rules"];
  if (!validSections.includes(currentStudySection)) {
    currentStudySection = "roster";
  }

  document.querySelectorAll(".study-subpanel[data-study-panel]").forEach(panel => {
    panel.classList.toggle("hidden", panel.dataset.studyPanel !== currentStudySection);
  });

  if (currentStudySection === "roster") {
    renderStudyDirectory(studySearchInput?.value || "");
  } else if (currentStudySection === "games") {
    renderStudyGames();
  } else if (currentStudySection === "standings") {
    renderStudyStandings();
  } else if (currentStudySection === "rules") {
    renderStudyRules();
  }
}

// Recherche Alignement
if (studySearchInput) {
  studySearchInput.addEventListener("input", e => renderStudyDirectory(e.target.value));
}

// Bascule Par division / Toutes les équipes (Classements)
if (standingsModeToggle) {
  standingsModeToggle.querySelectorAll(".scope-toggle-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.standingsMode;
      if (!mode || mode === activeStandingsMode) return;
      activeStandingsMode = mode;
      standingsModeToggle.querySelectorAll(".scope-toggle-btn").forEach(b => {
        b.classList.toggle("active", b === btn);
      });
      renderStudyStandings();
    });
  });
}

// Recherche & Tout replier (Règles LNH)
if (rulesSearchInput) {
  rulesSearchInput.addEventListener("input", renderStudyRulesList);
}

if (rulesCollapseAllBtn) {
  rulesCollapseAllBtn.addEventListener("click", () => {
    document.querySelectorAll("#study-rules-content .rule-accordion.open").forEach(acc => {
      acc.classList.remove("open");
      acc.querySelector(".rule-accordion-body")?.classList.add("hidden");
      acc.querySelector(".rule-accordion-trigger")?.setAttribute("aria-expanded", "false");
    });
  });
}

// Boutons « Actualiser » (Alignement, Matchs, Classements)
["study-refresh-btn", "study-games-refresh-btn", "study-standings-refresh-btn"].forEach(btnId => {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  btn.addEventListener("click", async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = "Actualisation...";

    try {
      await loadLatestDataFromGitHubRaw();
      btn.textContent = "Actualisé ✓";
    } catch (err) {
      btn.textContent = "Erreur";
    } finally {
      setTimeout(() => {
        btn.textContent = "Actualiser";
        btn.disabled = false;
      }, 1800);
    }
  });
});
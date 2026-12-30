// Synchronisation des données dynamiques (data/nhl-live.json), JSON statiques et GitHub Actions
const LIVE_DATA_PATH = "data/nhl-live.json";
const TEAMS_DATA_PATH = "data/nhl-teams.json";
const RULES_DATA_PATH = "data/nhl-rules.json";

const LIVE_DATA = {
  teamGP: null,
  standings: [],
  games: []
};

let TEAMS_DATA = null;
let RULES_DATA = null;
let teamsDataPromise = null;
let rulesDataPromise = null;

// État des 8 services pour le tableau #admin
const SERVICE_STATUS = {
  source: "Données locales intégrées (players.js)",
  lastUpdated: null,
  nhlRoster: { ok: false, detail: "En attente de synchronisation" },
  nhlStats: { ok: false, detail: "En attente de synchronisation" },
  nhlCareer: { ok: false, detail: "En attente de synchronisation" },
  nhlRealtime: { ok: false, detail: "En attente de synchronisation" },
  nhlEdge: { ok: false, detail: "En attente de synchronisation" },
  dailyFaceoff: { ok: false, detail: "En attente de synchronisation" },
  nhlStandings: { ok: false, detail: "En attente de synchronisation" },
  nhlSchedule: { ok: false, detail: "En attente de synchronisation" }
};

function notifyStudyViewDataUpdated() {
  if (typeof renderActiveStudySubView === "function" && typeof currentView !== "undefined" && currentView === "study") {
    renderActiveStudySubView();
  } else if (typeof renderStudyDirectory === "function" && typeof currentView !== "undefined" && currentView === "study") {
    renderStudyDirectory(document.getElementById("study-search-input")?.value || "");
  }
}

async function loadTeamsData() {
  if (TEAMS_DATA) return TEAMS_DATA;
  if (!teamsDataPromise) {
    teamsDataPromise = fetch(`./${TEAMS_DATA_PATH}`)
      .then(resp => {
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        return resp.json();
      })
      .then(data => {
        TEAMS_DATA = data;
        return data;
      })
      .catch(() => {
        teamsDataPromise = null;
        return null;
      });
  }
  return teamsDataPromise;
}

async function loadRulesData() {
  if (RULES_DATA) return RULES_DATA;
  if (!rulesDataPromise) {
    rulesDataPromise = fetch(`./${RULES_DATA_PATH}`)
      .then(resp => {
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        return resp.json();
      })
      .then(data => {
        RULES_DATA = data;
        return data;
      })
      .catch(() => {
        rulesDataPromise = null;
        return null;
      });
  }
  return rulesDataPromise;
}

function getTeamDisplayInfo(abbrev) {
  const info = TEAMS_DATA?.teams?.[abbrev];
  if (info) return info;
  return {
    shortName: abbrev || "—",
    fullName: abbrev || "—",
    division: "",
    conference: ""
  };
}

function applyNHLAPIData(payload) {
  if (!payload || typeof payload !== "object") return;

  const rosterData = payload.roster || null;
  const statsData = payload.stats || null;
  const careerData = payload.career || null;
  const ahlData = payload.ahlStats || null;
  const profilesData = payload.profiles || null;
  const linesData = payload.lines || null;
  const metaData = payload.meta || null;
  const realtimeData = payload.realtime || null;
  const edgeData = payload.edge || null;

  if (typeof payload.teamGP === "number" && payload.teamGP > 0) {
    LIVE_DATA.teamGP = payload.teamGP;
  }
  if (Array.isArray(payload.standings)) {
    LIVE_DATA.standings = payload.standings;
  }
  if (Array.isArray(payload.games)) {
    LIVE_DATA.games = payload.games;
  }

  const allRosterEntries = rosterData
    ? [
        ...(rosterData.forwards || []),
        ...(rosterData.defensemen || []),
        ...(rosterData.goalies || [])
      ]
    : [];

  const rosterIds = new Set(allRosterEntries.map(e => e.id).filter(Boolean));

  const allStatsEntries = statsData
    ? [
        ...(statsData.skaters || []),
        ...(statsData.goalies || [])
      ]
    : [];

  // 0. Ajout propre des joueurs présents sur Daily Faceoff mais absents des joueurs de base
  if (linesData && typeof linesData === "object" && Object.keys(linesData).length >= 15) {
    for (let i = PLAYERS.length - 1; i >= 0; i--) {
      if (!CORE_PLAYER_IDS.has(PLAYERS[i].id)) {
        PLAYERS.splice(i, 1);
      }
    }

    const matchedDfKeys = new Set();
    PLAYERS.forEach(corePlayer => {
      const match = findLineEntryForPlayer(corePlayer, linesData, matchedDfKeys);
      if (match) matchedDfKeys.add(match.key);
    });

    let extraIndex = 1;
    for (const [dfKey, dfInfo] of Object.entries(linesData)) {
      if (matchedDfKeys.has(dfKey)) continue;
      const dynamicPlayer = buildDynamicPlayerFromDailyFaceoff(
        dfKey,
        dfInfo,
        allRosterEntries,
        allStatsEntries,
        extraIndex++
      );
      PLAYERS.push(dynamicPlayer);
    }
  }

  // 0b. Métadonnées portrait / bio issues de player/{id}/landing (utile pour les joueurs à Laval)
  if (profilesData && typeof profilesData === "object") {
    PLAYERS.forEach(player => {
      const prof = profilesData[String(player.id)] || profilesData[player.id];
      if (!prof) return;
      if (prof.headshot) player.headshotUrl = prof.headshot;
      if (typeof prof.sweaterNumber === "number") player.number = prof.sweaterNumber;
      if (prof.shootsCatches) player.shoots = prof.shootsCatches === "L" ? "G" : "D";
      if (prof.birthCountry) player.country = prof.birthCountry;
      if (prof.birthDate) player.birthDate = prof.birthDate;
      if (typeof prof.weightInPounds === "number") player.weight = prof.weightInPounds;
      if (typeof prof.heightInInches === "number") player.height = formatInchesToHeight(prof.heightInInches);
    });
  }

  // 1. Alignement et positions depuis le fichier de la LNH (prioritaire si le joueur est avec le CH)
  const rosterCount = allRosterEntries.length;
  allRosterEntries.forEach(entry => {
    const player = PLAYERS.find(p => p.id === entry.id);
    if (!player) return;

    if (entry.positionCode && NHL_POS_CODE_MAP[entry.positionCode]) {
      const mapped = NHL_POS_CODE_MAP[entry.positionCode];
      player.pos = mapped.pos;
      player.posGroup = mapped.group;
      player.unitGroup = mapped.group;
    }

    if (typeof entry.sweaterNumber === "number") {
      player.number = entry.sweaterNumber;
    }
    if (entry.shootsCatches) {
      player.shoots = entry.shootsCatches === "L" ? "G" : "D";
    }
    if (entry.birthCountry) {
      player.country = entry.birthCountry;
    }
    if (entry.birthDate) {
      player.birthDate = entry.birthDate;
    }
    if (entry.headshot) {
      player.headshotUrl = entry.headshot;
    }
    if (typeof entry.weightInPounds === "number") {
      player.weight = entry.weightInPounds;
    }
    if (typeof entry.heightInInches === "number") {
      player.height = formatInchesToHeight(entry.heightInInches);
    }
    if (!player.hometown || player.hometown === "—") {
      player.hometown = formatHometownFromRoster(entry);
    }
  });

  // 2. Statistiques LNH de la saison actuelle (jamais de stats LAH dans player.stats)
  let statsCount = 0;
  if (statsData) {
    if (Array.isArray(statsData.skaters)) {
      statsCount += statsData.skaters.length;
      statsData.skaters.forEach(s => {
        const player = PLAYERS.find(p => p.id === s.playerId);
        if (!player || player.posGroup === "GAR") return;

        const prevHits = player.stats?.hits ?? null;
        const prevBlocks = player.stats?.blocks ?? null;
        const prevTakeaways = player.stats?.takeaways ?? null;
        const prevSkating = player.stats?.skatingSpeed ?? "—";
        const prevShot = player.stats?.shotSpeed ?? "—";

        player.stats = {
          gp: s.gamesPlayed ?? 0,
          g: s.goals ?? 0,
          a: s.assists ?? 0,
          pts: s.points ?? 0,
          plusMinus: s.plusMinus ?? 0,
          pim: s.penaltyMinutes ?? 0,
          ppg: s.powerPlayGoals ?? 0,
          shots: s.shots ?? 0,
          shPct: typeof s.shootingPctg === "number" ? `${(s.shootingPctg * 100).toFixed(1)}%` : "0.0%",
          toi: formatSecondsToMMSS(s.avgTimeOnIcePerGame),
          fowPct: typeof s.faceoffWinPctg === "number" && s.faceoffWinPctg > 0
            ? `${(s.faceoffWinPctg * 100).toFixed(1)}%`
            : "—",
          hits: prevHits,
          blocks: prevBlocks,
          takeaways: prevTakeaways,
          skatingSpeed: prevSkating,
          shotSpeed: prevShot
        };
      });
    }

    if (Array.isArray(statsData.goalies)) {
      statsCount += statsData.goalies.length;
      statsData.goalies.forEach(g => {
        const player = PLAYERS.find(p => p.id === g.playerId);
        if (!player || player.posGroup !== "GAR") return;

        player.stats = {
          gp: g.gamesPlayed ?? 0,
          gs: g.gamesStarted ?? 0,
          w: g.wins ?? 0,
          l: g.losses ?? 0,
          otl: g.overtimeLosses ?? 0,
          gaa: typeof g.goalsAgainstAverage === "number" ? g.goalsAgainstAverage.toFixed(2) : "—",
          svPct: typeof g.savePercentage === "number" ? g.savePercentage.toFixed(3).replace(/^0/, "") : "—",
          so: g.shutouts ?? 0,
          saves: g.saves ?? 0,
          shotsAgainst: g.shotsAgainst ?? 0
        };
      });
    }
  }

  // 3. Statistiques en carrière LNH
  let careerCount = 0;
  if (careerData && typeof careerData === "object") {
    careerCount = Object.keys(careerData).length;
    PLAYERS.forEach(player => {
      const reg = careerData[String(player.id)] || careerData[player.id];
      if (reg) {
        applyCareerRegularSeasonObj(player, reg);
      }
    });
  }

  // 3a. Statistiques LAH (Rocket de Laval) — réservées à l'affichage en fiche Étude
  if (ahlData && typeof ahlData === "object") {
    PLAYERS.forEach(player => {
      const ahl = ahlData[String(player.id)] || ahlData[player.id] || null;
      player.ahlStats = ahl;
    });
  }

  // 3b. Statistiques temps réel LNH (mises en échec, tirs bloqués, revirements)
  const rtSeasonMap = realtimeData?.season && typeof realtimeData.season === "object" ? realtimeData.season : null;
  const rtCareerMap = realtimeData?.career && typeof realtimeData.career === "object" ? realtimeData.career : null;
  const rtSeasonCount = rtSeasonMap ? Object.keys(rtSeasonMap).length : 0;

  if (rtSeasonMap || rtCareerMap) {
    PLAYERS.forEach(player => {
      if (player.posGroup === "GAR") return;
      const key = String(player.id);

      if (rtSeasonMap) {
        const rt = rtSeasonMap[key] || rtSeasonMap[player.id];
        if (rt) {
          player.stats.hits = rt.hits ?? 0;
          player.stats.blocks = rt.blockedShots ?? 0;
          player.stats.takeaways = rt.takeaways ?? 0;
        } else if (rtSeasonCount > 0 && (player.stats?.gp ?? 0) === 0) {
          player.stats.hits = 0;
          player.stats.blocks = 0;
          player.stats.takeaways = 0;
        }
      }

      if (rtCareerMap) {
        const rtc = rtCareerMap[key] || rtCareerMap[player.id];
        if (rtc) {
          player.careerStats.hits = rtc.hits ?? 0;
          player.careerStats.blocks = rtc.blockedShots ?? 0;
          player.careerStats.takeaways = rtc.takeaways ?? 0;
        }
      }
    });
  }

  // 3c. Vitesses NHL EDGE (patinage et tir)
  let edgeCount = 0;
  if (edgeData && typeof edgeData === "object") {
    edgeCount = Object.keys(edgeData).length;
    PLAYERS.forEach(player => {
      if (player.posGroup === "GAR") return;
      const edge = edgeData[String(player.id)] || edgeData[player.id];
      if (!edge) return;
      player.stats.skatingSpeed = formatSpeedKmh(edge.skatingSpeedKmh);
      player.stats.shotSpeed = formatSpeedKmh(edge.shotSpeedKmh);
    });
  }

  // 4. Trios, Blessés / Hors alignement, Rocket de Laval et Unités spéciales
  let dfCount = 0;
  if (linesData && typeof linesData === "object") {
    const dfKeys = Object.keys(linesData);
    dfCount = dfKeys.length;

    if (dfCount >= 15) {
      const usedKeys = new Set();
      PLAYERS.forEach(player => {
        const match = findLineEntryForPlayer(player, linesData, usedKeys);
        const info = match ? match.info : null;
        if (match) usedKeys.add(match.key);

        player.unitGroup = player.posGroup;

        if (info) {
          if (info.pos) {
            player.pos = info.pos;
          }

          if (info.unit && info.unit !== INJURED_UNIT) {
            player.unit = info.unit;
            player.outStatus = null;
          } else {
            player.unit = INJURED_UNIT;
            player.outStatus =
              info.outStatus || (info.injured ? "Blessé" : "Laissé de côté");
          }

          if (Array.isArray(info.specialTeams) && info.specialTeams.length > 0) {
            player.specialTeams = info.specialTeams;
          } else {
            player.specialTeams = ["Aucune"];
          }
        } else if (ROCKET_WATCH_IDS.has(player.id) && rosterIds.size > 0 && !rosterIds.has(player.id)) {
          // Joueur suivi absent de Daily Faceoff ET absent du roster LNH -> Rocket de Laval
          player.unit = ROCKET_UNIT;
          player.outStatus = null;
          player.specialTeams = ["Aucune"];
        } else {
          player.unit = INJURED_UNIT;
          player.outStatus = "Laissé de côté";
          player.specialTeams = ["Aucune"];
        }
      });
    }
  } else if (rosterIds.size > 0) {
    // Repli sans Daily Faceoff : classe au moins les joueurs du Rocket absents du roster LNH
    PLAYERS.forEach(player => {
      if (ROCKET_WATCH_IDS.has(player.id) && !rosterIds.has(player.id)) {
        player.unit = ROCKET_UNIT;
        player.outStatus = null;
        player.specialTeams = ["Aucune"];
      }
    });
  }

  // 5. Mise à jour du rapport d'état pour #admin
  if (metaData && metaData.updatedAt) {
    SERVICE_STATUS.lastUpdated = metaData.updatedAt;
  }

  if (metaData && metaData.services) {
    const sv = metaData.services;
    if (sv.nhlRoster) SERVICE_STATUS.nhlRoster = sv.nhlRoster;
    if (sv.nhlStats) SERVICE_STATUS.nhlStats = sv.nhlStats;
    if (sv.nhlCareer) SERVICE_STATUS.nhlCareer = sv.nhlCareer;
    if (sv.dailyFaceoff) SERVICE_STATUS.dailyFaceoff = sv.dailyFaceoff;
    if (sv.nhlRealtime) SERVICE_STATUS.nhlRealtime = sv.nhlRealtime;
    if (sv.nhlEdge) SERVICE_STATUS.nhlEdge = sv.nhlEdge;
    if (sv.nhlStandings) SERVICE_STATUS.nhlStandings = sv.nhlStandings;
    if (sv.nhlSchedule) SERVICE_STATUS.nhlSchedule = sv.nhlSchedule;
  } else {
    SERVICE_STATUS.nhlRoster = {
      ok: rosterCount > 0,
      detail: rosterCount > 0 ? `Opérationnel (${rosterCount} joueurs LNH)` : "Non disponible (fallback local)"
    };
    SERVICE_STATUS.nhlStats = {
      ok: statsCount > 0,
      detail: statsCount > 0 ? `Opérationnel (${statsCount} fiches saison)` : "Non disponible (fallback local)"
    };
    SERVICE_STATUS.nhlCareer = {
      ok: careerCount > 0,
      detail: careerCount > 0 ? `Opérationnel (${careerCount} fiches carrière)` : "Préchargé dans players.js / À la demande"
    };
    SERVICE_STATUS.dailyFaceoff = {
      ok: dfCount > 0,
      detail: dfCount > 0 ? `Opérationnel (${dfCount} joueurs extraits)` : "Non disponible (trios par défaut actifs)"
    };
    SERVICE_STATUS.nhlRealtime = {
      ok: rtSeasonCount > 0,
      detail: rtSeasonCount > 0 ? `Opérationnel (${rtSeasonCount} fiches temps réel)` : "Non disponible"
    };
    SERVICE_STATUS.nhlEdge = {
      ok: edgeCount > 0,
      detail: edgeCount > 0 ? `Opérationnel (${edgeCount} fiches EDGE)` : "Non disponible"
    };
    SERVICE_STATUS.nhlStandings = {
      ok: LIVE_DATA.standings.length > 0,
      detail: LIVE_DATA.standings.length > 0 ? `Opérationnel (${LIVE_DATA.standings.length} équipes)` : "Non disponible"
    };
    SERVICE_STATUS.nhlSchedule = {
      ok: LIVE_DATA.games.length > 0,
      detail: LIVE_DATA.games.length > 0 ? `Opérationnel (${LIVE_DATA.games.length} matchs)` : "Non disponible"
    };
  }
}

function saveLiveDataToBrowserCache(data) {
  try {
    localStorage.setItem(
      NHL_CACHE_KEY,
      JSON.stringify({
        timestamp: Date.now(),
        teamGP: data.teamGP,
        roster: data.roster,
        stats: data.stats,
        career: data.career,
        ahlStats: data.ahlStats,
        profiles: data.profiles,
        lines: data.lines,
        meta: data.meta,
        realtime: data.realtime,
        edge: data.edge,
        standings: data.standings,
        games: data.games
      })
    );
  } catch (e) {}
}

async function fetchViaCORSFallback(targetUrl) {
  const proxies = [
    url => `https://corsproxy.io/?${encodeURIComponent(url)}`,
    url => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`
  ];

  for (const buildProxyUrl of proxies) {
    try {
      const response = await fetch(buildProxyUrl(targetUrl));
      if (response.ok) {
        return await response.json();
      }
    } catch (e) {}
  }
  return null;
}

async function fetchPlayerCareerFromAPI(player) {
  if (!player || player._careerSynced || typeof player.id !== "number" || player.id < 8000000) {
    return false;
  }
  const data = await fetchViaCORSFallback(`https://api-web.nhle.com/v1/player/${player.id}/landing`);
  const reg = data?.careerTotals?.regularSeason;
  if (!reg) return false;

  applyCareerRegularSeasonObj(player, reg);
  return true;
}

async function syncWithNHLAPI(forceRefresh = false) {
  // Précharge le référentiel léger des 32 équipes en parallèle
  loadTeamsData();

  let cached = null;
  if (!forceRefresh) {
    try {
      const parsed = JSON.parse(localStorage.getItem(NHL_CACHE_KEY) || "null");
      if (parsed && Date.now() - parsed.timestamp < 6 * 3600 * 1000) {
        cached = parsed;
      }
    } catch (e) {}
  }

  let localData = null;
  try {
    const localResp = await fetch(`./${LIVE_DATA_PATH}`, { cache: "no-store" });
    if (localResp.ok) {
      localData = await localResp.json();
    }
  } catch (e) {}

  const cachedTime = cached?.meta?.updatedAt ? (Date.parse(cached.meta.updatedAt) || 0) : 0;
  const localTime = localData?.meta?.updatedAt ? (Date.parse(localData.meta.updatedAt) || 0) : 0;

  if (cached && (!localData || cachedTime > localTime)) {
    SERVICE_STATUS.source = "Cache navigateur (localStorage)";
    applyNHLAPIData(cached);
    notifyStudyViewDataUpdated();
    return;
  }

  if (localData) {
    SERVICE_STATUS.source = `${LIVE_DATA_PATH} (GitHub Actions)`;
    applyNHLAPIData(localData);
    notifyStudyViewDataUpdated();
    return;
  }

  const [rosterData, statsData] = await Promise.all([
    fetchViaCORSFallback("https://api-web.nhle.com/v1/roster/MTL/current"),
    fetchViaCORSFallback("https://api-web.nhle.com/v1/club-stats/MTL/now")
  ]);

  if (rosterData || statsData) {
    SERVICE_STATUS.source = "Direct via proxy CORS (api-web.nhle.com)";
    applyNHLAPIData({ roster: rosterData, stats: statsData });
    saveLiveDataToBrowserCache({ roster: rosterData, stats: statsData });
    notifyStudyViewDataUpdated();
  } else {
    SERVICE_STATUS.source = "Données locales de secours (players.js)";
  }
}

// --- DÉCLENCHEMENT GITHUB ACTIONS (#admin) & MISE À JOUR RAPIDE ---
const GITHUB_REPO_OWNER = "v-gagnon";
const GITHUB_REPO_NAME = "Habsle";
const GITHUB_WORKFLOW_FILE = "update-nhl.yml";
const GITHUB_BRANCH = "main";
const GITHUB_PAT_STORAGE_KEY = "habsle_github_pat_v1";

function getStoredGitHubToken() {
  try {
    return (localStorage.getItem(GITHUB_PAT_STORAGE_KEY) || "").trim();
  } catch (e) {
    return "";
  }
}

function saveStoredGitHubToken(token) {
  const clean = (token || "").trim();
  if (clean) {
    localStorage.setItem(GITHUB_PAT_STORAGE_KEY, clean);
  } else {
    localStorage.removeItem(GITHUB_PAT_STORAGE_KEY);
  }
}

function buildGitHubHeaders(token = "") {
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28"
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function loadLatestDataFromGitHubRaw(token = getStoredGitHubToken()) {
  let latestSha = GITHUB_BRANCH;

  try {
    const commitsUrl =
      `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}` +
      `/commits?sha=${GITHUB_BRANCH}&path=${encodeURIComponent(LIVE_DATA_PATH)}&per_page=1`;

    const commitsResp = await fetch(commitsUrl, {
      headers: buildGitHubHeaders(token),
      cache: "no-store"
    });

    if (commitsResp.ok) {
      const commits = await commitsResp.json();
      if (Array.isArray(commits) && commits[0]?.sha) {
        latestSha = commits[0].sha;
      }
    }
  } catch (e) {}

  const cacheBuster = latestSha === GITHUB_BRANCH ? `?t=${Date.now()}` : "";
  const rawUrl = `https://raw.githubusercontent.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/${latestSha}/${LIVE_DATA_PATH}${cacheBuster}`;
  const rawResp = await fetch(rawUrl, { cache: "no-store" });
  if (!rawResp.ok) {
    throw new Error(`Impossible de télécharger ${LIVE_DATA_PATH} (HTTP ${rawResp.status})`);
  }

  const freshData = await rawResp.json();
  const shaLabel = latestSha === GITHUB_BRANCH ? "main" : latestSha.slice(0, 7);
  SERVICE_STATUS.source = `${LIVE_DATA_PATH} (GitHub Raw • ${shaLabel})`;

  applyNHLAPIData(freshData);
  saveLiveDataToBrowserCache(freshData);
  notifyStudyViewDataUpdated();

  return { sha: latestSha, updatedAt: freshData.meta?.updatedAt || null };
}

async function triggerGitHubWorkflowUpdate(onProgress = () => {}) {
  const token = getStoredGitHubToken();
  if (!token) {
    throw new Error("Enregistre d'abord ton jeton GitHub (Fine-grained PAT) ci-dessus.");
  }

  const baseRunsUrl =
    `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}` +
    `/actions/workflows/${GITHUB_WORKFLOW_FILE}/runs?event=workflow_dispatch&per_page=5`;

  let previousRunId = 0;
  try {
    const prevResp = await fetch(baseRunsUrl, {
      headers: buildGitHubHeaders(token),
      cache: "no-store"
    });
    if (prevResp.ok) {
      const prevJson = await prevResp.json();
      previousRunId = prevJson.workflow_runs?.[0]?.id || 0;
    }
  } catch (e) {}

  onProgress("Envoi de la requête POST à GitHub Actions...");
  const dispatchUrl =
    `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}` +
    `/actions/workflows/${GITHUB_WORKFLOW_FILE}/dispatches`;

  const dispatchResp = await fetch(dispatchUrl, {
    method: "POST",
    headers: {
      ...buildGitHubHeaders(token),
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ ref: GITHUB_BRANCH })
  });

  if (dispatchResp.status === 401 || dispatchResp.status === 403) {
    throw new Error("Jeton refusé (HTTP " + dispatchResp.status + "). Vérifie la permission Actions : Read and write.");
  }
  if (!dispatchResp.ok) {
    throw new Error(`Échec du déclenchement (HTTP ${dispatchResp.status})`);
  }

  onProgress("Action déclenchée (HTTP 204). Attente du démarrage du runner...");

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  let trackedRun = null;

  for (let attempt = 1; attempt <= 30; attempt++) {
    await sleep(4000);

    const pollResp = await fetch(baseRunsUrl, {
      headers: buildGitHubHeaders(token),
      cache: "no-store"
    });
    if (!pollResp.ok) continue;

    const pollData = await pollResp.json();
    const runs = pollData.workflow_runs || [];
    const found = trackedRun
      ? runs.find(r => r.id === trackedRun.id)
      : runs.find(r => r.id > previousRunId);

    if (!found) {
      onProgress(`En attente de création du run GitHub (${attempt * 4} s)...`);
      continue;
    }

    trackedRun = found;

    if (found.status === "queued" || found.status === "waiting" || found.status === "requested") {
      onProgress(`Run #${found.run_number} en file d'attente...`);
    } else if (found.status === "in_progress") {
      onProgress(`Run #${found.run_number} en cours (LNH + Daily Faceoff)...`);
    } else if (found.status === "completed") {
      if (found.conclusion !== "success") {
        throw new Error(`Run #${found.run_number} terminé avec le statut « ${found.conclusion} ».`);
      }

      onProgress(`Run #${found.run_number} réussi ! Téléchargement rapide de ${LIVE_DATA_PATH}...`);
      const loaded = await loadLatestDataFromGitHubRaw(token);
      return { runNumber: found.run_number, ...loaded };
    }
  }

  throw new Error("Délai dépassé (2 min). Vérifie l'onglet Actions sur GitHub.");
}
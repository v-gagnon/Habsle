// Définitions des colonnes d'indices, comparaisons et bornes dynamiques
const CLASSIC_COLUMNS = ["number", "pos", "unit", "shoots", "age"];
const STAT_POOL_COLUMNS = [
  "specialTeams",
  "country",
  "height",
  "weight",
  "gp",
  "g",
  "a",
  "pts",
  "plusMinus",
  "pim",
  "shots",
  "toi",
  "hits",
  "blocks",
  "takeaways"
];

// Ordre constant d'affichage des colonnes d'indices :
// i. Standard (avec Unités spéciales juste après Unité)
// ii. Autres infos permanentes (origine, taille, poids)
// iii. Autres statistiques (ordre du mode Étude)
const COLUMN_DISPLAY_ORDER = [
  "number",
  "pos",
  "unit",
  "specialTeams",
  "shoots",
  "age",
  "country",
  "height",
  "weight",
  "gp",
  "g",
  "a",
  "pts",
  "plusMinus",
  "pim",
  "shots",
  "toi",
  "hits",
  "blocks",
  "takeaways"
];

const ALL_AVAILABLE_COLUMNS = [...COLUMN_DISPLAY_ORDER];

function sortColumnsInCanonicalOrder(columns) {
  return [...columns].sort((a, b) => {
    const idxA = COLUMN_DISPLAY_ORDER.indexOf(a);
    const idxB = COLUMN_DISPLAY_ORDER.indexOf(b);
    return (idxA === -1 ? 999 : idxA) - (idxB === -1 ? 999 : idxB);
  });
}

function parseHeightToInches(heightStr) {
  if (!heightStr) return 72;
  const match = heightStr.match(/(\d+)'(\d+)/);
  if (!match) return 72;
  return parseInt(match[1], 10) * 12 + parseInt(match[2], 10);
}

function parseMMSS(mmss) {
  if (!mmss || mmss === "—") return null;
  const parts = mmss.split(":");
  if (parts.length !== 2) return null;
  return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
}

const EXPERT_EXTENDED_MULTIPLIER = 2;

// Nombre de matchs joués par les Canadiens (n dans b(n) = max(K, f(n)))
function getTeamGP() {
  if (
    typeof LIVE_DATA !== "undefined" &&
    typeof LIVE_DATA.teamGP === "number" &&
    LIVE_DATA.teamGP > 0
  ) {
    return LIVE_DATA.teamGP;
  }
  const maxGp = PLAYERS.reduce((max, p) => Math.max(max, p.stats?.gp ?? 0), 0);
  return maxGp > 0 ? maxGp : 24;
}

// Formule linéaire : b(n) = max(K, round(a * n))
function linearThreshold(minVal, slope) {
  return n => Math.max(minVal, Math.round(slope * n));
}

// Formule racine carrée (pour le différentiel +/-) : b(n) = max(K, round(c * sqrt(n)))
function sqrtThreshold(minVal, factor) {
  return n => Math.max(minVal, Math.round(factor * Math.sqrt(n)));
}

function getClueCloseThreshold(def, teamGP = getTeamGP()) {
  if (!def) return null;
  if (typeof def.getCloseThreshold === "function") {
    return def.getCloseThreshold(teamGP);
  }
  if (typeof def.closeThreshold === "number") {
    return def.closeThreshold;
  }
  return null;
}

function compareNumericClue(
  guessVal,
  secretVal,
  closeThreshold,
  displayStr,
  { upLabel = "▲ Plus haut", downLabel = "▼ Plus bas", extendedClose = false } = {}
) {
  if (guessVal === null || secretVal === null || isNaN(guessVal) || isNaN(secretVal)) {
    const bothMissing = guessVal === secretVal;
    return {
      text: displayStr,
      status: bothMissing ? "exact" : "wrong",
      sub: ""
    };
  }

  const diff = secretVal - guessVal;
  const absDiff = Math.abs(diff);

  let status = "wrong";
  if (diff === 0) {
    status = "exact";
  } else if (absDiff <= closeThreshold) {
    status = "close";
  } else if (extendedClose && absDiff <= closeThreshold * EXPERT_EXTENDED_MULTIPLIER) {
    status = "far-close";
  }

  const sub = diff === 0 ? "" : diff > 0 ? upLabel : downLabel;
  return { text: displayStr, status, sub };
}

function formatClueInterval(def, { extendedClose = false } = {}) {
  if (!def) return "";
  const threshold = getClueCloseThreshold(def);
  if (typeof threshold === "number") {
    const formatVal = def.formatThreshold || (val => String(val));
    const closeText = `±${formatVal(threshold)}`;
    if (extendedClose) {
      const extendedVal = threshold * EXPERT_EXTENDED_MULTIPLIER;
      return `(${closeText} / ±${formatVal(extendedVal)})`;
    }
    return `(${closeText})`;
  }
  return def.interval || "";
}

const CLUE_DEFINITIONS = {
  number: {
    label: "#",
    fullName: "Numéro (#)",
    closeThreshold: 5,
    isStat: false,
    evaluate(player, secret, options) {
      return compareNumericClue(
        player.number,
        secret.number,
        getClueCloseThreshold(this),
        `#${player.number}`,
        options
      );
    }
  },
  pos: {
    label: "Pos",
    fullName: "Position",
    interval: "(Groupe)",
    isStat: false,
    evaluate(player, secret) {
      const status =
        player.pos === secret.pos
          ? "exact"
          : player.posGroup === secret.posGroup
          ? "close"
          : "wrong";
      return { text: player.pos, status, sub: "" };
    }
  },
  unit: {
    label: "Unité",
    fullName: "Unité / Trio",
    interval: "(Groupe)",
    isStat: false,
    evaluate(player, secret) {
      const status = player.unit === secret.unit
        ? "exact"
        : player.unitGroup === secret.unitGroup
        ? "close"
        : "wrong";
      return { text: player.unit, status, sub: "" };
    }
  },
  shoots: {
    label: "Lancer",
    fullName: "Lancer (G/D)",
    interval: "",
    isStat: false,
    evaluate(player, secret) {
      return {
        text: player.shoots,
        status: player.shoots === secret.shoots ? "exact" : "wrong",
        sub: ""
      };
    }
  },
  age: {
    label: "Âge",
    fullName: "Âge",
    closeThreshold: 2,
    isStat: false,
    evaluate(player, secret, options) {
      const gAge = getPlayerAge(player);
      const sAge = getPlayerAge(secret);
      return compareNumericClue(
        gAge,
        sAge,
        getClueCloseThreshold(this),
        gAge !== null ? `${gAge} ans` : "—",
        { ...options, upLabel: "▲ Plus vieux", downLabel: "▼ Plus jeune" }
      );
    }
  },
  specialTeams: {
    label: "Unités spéc.",
    fullName: "Unités spéciales",
    interval: "(SN/IN)",
    isStat: true,
    evaluate(player, secret) {
      const gList = getSpecialTeamsList(player);
      const sList = getSpecialTeamsList(secret);
      const gText = formatSpecialTeams(player);

      const isExact =
        gList.length === sList.length && gList.every(u => sList.includes(u));
      if (isExact) {
        return { text: gText, status: "exact", sub: "" };
      }

      const sharesExactUnit = gList.some(u => u !== "Aucune" && sList.includes(u));
      const gHasSN = gList.some(u => u.startsWith("SN"));
      const sHasSN = sList.some(u => u.startsWith("SN"));
      const gHasIN = gList.some(u => u.startsWith("IN"));
      const sHasIN = sList.some(u => u.startsWith("IN"));

      const isClose = sharesExactUnit || (gHasSN && sHasSN) || (gHasIN && sHasIN);
      return {
        text: gText,
        status: isClose ? "close" : "wrong",
        sub: ""
      };
    }
  },
  country: {
    label: "Pays",
    fullName: "Pays",
    interval: "",
    isStat: true,
    evaluate(player, secret) {
      return {
        text: player.country,
        status: player.country === secret.country ? "exact" : "wrong",
        sub: ""
      };
    }
  },
  gp: {
    label: "MJ",
    fullName: "Matchs joués",
    getCloseThreshold: linearThreshold(2, 0.10),
    isStat: true,
    evaluate(player, secret, options) {
      const gVal = player.stats?.gp ?? 0;
      const sVal = secret.stats?.gp ?? 0;
      return compareNumericClue(gVal, sVal, getClueCloseThreshold(this), `${gVal} MJ`, options);
    }
  },
  g: {
    label: "Buts",
    fullName: "Buts",
    getCloseThreshold: linearThreshold(1, 0.06),
    isStat: true,
    evaluate(player, secret, options) {
      const gVal = player.stats?.g ?? 0;
      const sVal = secret.stats?.g ?? 0;
      return compareNumericClue(gVal, sVal, getClueCloseThreshold(this), `${gVal} B`, options);
    }
  },
  a: {
    label: "Passes",
    fullName: "Passes",
    getCloseThreshold: linearThreshold(2, 0.075),
    isStat: true,
    evaluate(player, secret, options) {
      const gVal = player.stats?.a ?? 0;
      const sVal = secret.stats?.a ?? 0;
      return compareNumericClue(gVal, sVal, getClueCloseThreshold(this), `${gVal} A`, options);
    }
  },
  pts: {
    label: "Points",
    fullName: "Points",
    getCloseThreshold: linearThreshold(2, 0.10),
    isStat: true,
    evaluate(player, secret, options) {
      const gVal = player.stats?.pts ?? 0;
      const sVal = secret.stats?.pts ?? 0;
      return compareNumericClue(gVal, sVal, getClueCloseThreshold(this), `${gVal} Pts`, options);
    }
  },
  plusMinus: {
    label: "+/-",
    fullName: "Différentiel (+/-)",
    getCloseThreshold: sqrtThreshold(2, 0.55),
    isStat: true,
    evaluate(player, secret, options) {
      const gIsGoalie = player.posGroup === "GAR";
      const sIsGoalie = secret.posGroup === "GAR";
      if (gIsGoalie || sIsGoalie) {
        const gText = gIsGoalie
          ? "—"
          : (player.stats?.plusMinus > 0 ? `+${player.stats.plusMinus}` : `${player.stats?.plusMinus ?? 0}`);
        return {
          text: gText,
          status: gIsGoalie && sIsGoalie ? "exact" : "wrong",
          sub: ""
        };
      }
      const gVal = player.stats?.plusMinus ?? 0;
      const sVal = secret.stats?.plusMinus ?? 0;
      const formatted = gVal > 0 ? `+${gVal}` : `${gVal}`;
      return compareNumericClue(gVal, sVal, getClueCloseThreshold(this), formatted, options);
    }
  },
  pim: {
    label: "PUN",
    fullName: "Punitions (PUN)",
    getCloseThreshold: linearThreshold(4, 0.12),
    isStat: true,
    evaluate(player, secret, options) {
      const gVal = player.stats?.pim ?? 0;
      const sVal = secret.stats?.pim ?? 0;
      return compareNumericClue(gVal, sVal, getClueCloseThreshold(this), `${gVal} min`, options);
    }
  },
  shots: {
    label: "Tirs",
    fullName: "Tirs au but",
    getCloseThreshold: linearThreshold(5, 0.25),
    isStat: true,
    evaluate(player, secret, options) {
      const gVal = player.stats?.shots ?? 0;
      const sVal = secret.stats?.shots ?? 0;
      return compareNumericClue(gVal, sVal, getClueCloseThreshold(this), `${gVal} tirs`, options);
    }
  },
  toi: {
    label: "TG/M",
    fullName: "Temps de glace",
    closeThreshold: 120,
    formatThreshold: formatSecondsToMMSS,
    isStat: true,
    evaluate(player, secret, options) {
      const gStr = player.posGroup === "GAR" ? (player.stats?.gp > 0 ? "60:00" : "—") : (player.stats?.toi || "—");
      const sStr = secret.posGroup === "GAR" ? (secret.stats?.gp > 0 ? "60:00" : "—") : (secret.stats?.toi || "—");
      const gSec = parseMMSS(gStr);
      const sSec = parseMMSS(sStr);
      return compareNumericClue(gSec, sSec, getClueCloseThreshold(this), gStr, options);
    }
  },
  height: {
    label: "Taille",
    fullName: "Taille",
    closeThreshold: 2,
    formatThreshold: val => `${val}"`,
    isStat: true,
    evaluate(player, secret, options) {
      const gIn = parseHeightToInches(player.height);
      const sIn = parseHeightToInches(secret.height);
      return compareNumericClue(
        gIn,
        sIn,
        getClueCloseThreshold(this),
        player.height,
        { ...options, upLabel: "▲ Plus grand", downLabel: "▼ Plus petit" }
      );
    }
  },
  weight: {
    label: "Poids",
    fullName: "Poids (lb)",
    closeThreshold: 5,
    isStat: true,
    evaluate(player, secret, options) {
      return compareNumericClue(
        player.weight,
        secret.weight,
        getClueCloseThreshold(this),
        `${player.weight} lb`,
        { ...options, upLabel: "▲ Plus lourd", downLabel: "▼ Plus léger" }
      );
    }
  },
  hits: {
    label: "Mises en éch.",
    fullName: "Mises en échec",
    getCloseThreshold: linearThreshold(4, 0.20),
    isStat: true,
    evaluate(player, secret, options) {
      const gIsGoalie = player.posGroup === "GAR";
      const sIsGoalie = secret.posGroup === "GAR";
      if (gIsGoalie || sIsGoalie) {
        const gVal = gIsGoalie ? null : (typeof player.stats?.hits === "number" ? player.stats.hits : null);
        return {
          text: gVal === null ? "—" : `${gVal}`,
          status: gIsGoalie && sIsGoalie ? "exact" : "wrong",
          sub: ""
        };
      }
      const gVal = typeof player.stats?.hits === "number" ? player.stats.hits : null;
      const sVal = typeof secret.stats?.hits === "number" ? secret.stats.hits : null;
      return compareNumericClue(gVal, sVal, getClueCloseThreshold(this), gVal === null ? "—" : `${gVal}`, options);
    }
  },
  blocks: {
    label: "Tirs bloqués",
    fullName: "Tirs bloqués",
    getCloseThreshold: linearThreshold(3, 0.15),
    isStat: true,
    evaluate(player, secret, options) {
      const gIsGoalie = player.posGroup === "GAR";
      const sIsGoalie = secret.posGroup === "GAR";
      if (gIsGoalie || sIsGoalie) {
        const gVal = gIsGoalie ? null : (typeof player.stats?.blocks === "number" ? player.stats.blocks : null);
        return {
          text: gVal === null ? "—" : `${gVal}`,
          status: gIsGoalie && sIsGoalie ? "exact" : "wrong",
          sub: ""
        };
      }
      const gVal = typeof player.stats?.blocks === "number" ? player.stats.blocks : null;
      const sVal = typeof secret.stats?.blocks === "number" ? secret.stats.blocks : null;
      return compareNumericClue(gVal, sVal, getClueCloseThreshold(this), gVal === null ? "—" : `${gVal}`, options);
    }
  },
  takeaways: {
    label: "Revirements",
    fullName: "Revirements",
    getCloseThreshold: linearThreshold(2, 0.06),
    isStat: true,
    evaluate(player, secret, options) {
      const gIsGoalie = player.posGroup === "GAR";
      const sIsGoalie = secret.posGroup === "GAR";
      if (gIsGoalie || sIsGoalie) {
        const gVal = gIsGoalie ? null : (typeof player.stats?.takeaways === "number" ? player.stats.takeaways : null);
        return {
          text: gVal === null ? "—" : `${gVal}`,
          status: gIsGoalie && sIsGoalie ? "exact" : "wrong",
          sub: ""
        };
      }
      const gVal = typeof player.stats?.takeaways === "number" ? player.stats.takeaways : null;
      const sVal = typeof secret.stats?.takeaways === "number" ? secret.stats.takeaways : null;
      return compareNumericClue(gVal, sVal, getClueCloseThreshold(this), gVal === null ? "—" : `${gVal}`, options);
    }
  }
};
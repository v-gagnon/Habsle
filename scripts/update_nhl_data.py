#!/usr/bin/env python3
"""
Script quotidien pour Habsle :
1. Récupère l'alignement (et les positions) depuis l'API LNH (roster/MTL/current)
2. Récupère les statistiques de la saison depuis l'API LNH (club-stats/MTL/now)
3. Récupère les fiches joueur (carrière, stats LAH saison courante, portrait) en parallèle (player/{id}/landing)
4. Récupère les trios, paires, blessés et unités spéciales (SN 1, SN 2, IN 1, IN 2) sur Daily Faceoff
5. Récupère les statistiques temps réel et NHL EDGE
6. Récupère les classements LNH (standings/now) et les matchs précédents du CH (club-schedule-season + gamecenter)
7. Enregistre le tout dans data/nhl-live.json avec un rapport d'état (meta) pour #admin.
"""

from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
import argparse
import json
import re
import sys
import ssl
import unicodedata
import urllib.request
import urllib.parse
import urllib.error

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
PLAYERS_JS_PATH = ROOT_DIR / "js" / "data" / "players.js"
LEGACY_DATA_JS_PATH = ROOT_DIR / "js" / "data.js"
OUTPUT_JSON_PATH = DATA_DIR / "nhl-live.json"
LEGACY_JSON_PATH = ROOT_DIR / "nhl-data.json"

NHL_SEARCH_URL = "https://search.d3.nhle.com/api/v1/search/player?culture=en-us&limit=5&q={query}"
NHL_ROSTER_URL = "https://api-web.nhle.com/v1/roster/MTL/current"
NHL_STATS_URL = "https://api-web.nhle.com/v1/club-stats/MTL/now"
NHL_PLAYER_URL = "https://api-web.nhle.com/v1/player/{pid}/landing"
NHL_REALTIME_URL = "https://api.nhle.com/stats/rest/en/skater/realtime"
NHL_EDGE_SKATER_URL = "https://api-web.nhle.com/v1/edge/skater-detail/{pid}/now"
NHL_EDGE_SKATER_SEASON_URL = "https://api-web.nhle.com/v1/edge/skater-detail/{pid}/{season}/{game_type}"
NHL_SCHEDULE_URL = "https://api-web.nhle.com/v1/club-schedule-season/MTL/now"
NHL_GAMECENTER_LANDING_URL = "https://api-web.nhle.com/v1/gamecenter/{game_id}/landing"
NHL_STANDINGS_URL = "https://api-web.nhle.com/v1/standings/now"
DAILY_FACEOFF_URL = "https://www.dailyfaceoff.com/teams/montreal-canadiens/line-combinations"

# 4 joueurs clés suivis entre Montréal et le Rocket de Laval :
# David Reinbacher (8484220), Florian Xhekaj (8484403), Owen Beck (8483424), Adam Engström (8483686)
ROCKET_WATCH_IDS = {8484220, 8484403, 8483424, 8483686}

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, Gecko) Chrome/128.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
    "Accept-Language": "fr-CA,fr;q=0.9,en-US;q=0.8,en;q=0.7",
}

UNIT_MAP = {
    "f1": "Trio 1",
    "f2": "Trio 2",
    "f3": "Trio 3",
    "f4": "Trio 4",
    "d1": "Paire 1",
    "d2": "Paire 2",
    "d3": "Paire 3",
    "g": "Gardien",
}

POS_MAP = {
    "lw": "AG",
    "c": "C",
    "rw": "AD",
    "ld": "D",
    "rd": "D",
    "g": "G",
}

SPECIAL_TEAMS_MAP = {
    "pp1": "SN 1",
    "pp2": "SN 2",
    "pk1": "IN 1",
    "pk2": "IN 2",
}

INJURY_GROUPS = {"ir", "ltir", "out", "injured", "inj"}
SCRATCH_GROUPS = {"scratch", "scratches", "extra", "extras", "healthy_scratch"}


def text_val(val) -> str:
    """Extrait proprement une chaîne depuis un objet LNH {'default': '...'} ou une str."""
    if isinstance(val, dict):
        return str(val.get("default") or val.get("fr") or "").strip()
    if val is None:
        return ""
    return str(val).strip()


def normalize_name(name: str) -> str:
    nfd = unicodedata.normalize("NFD", name or "")
    clean = "".join(c for c in nfd if unicodedata.category(c) != "Mn")
    clean = clean.replace("-", " ").replace("'", " ").replace(".", " ")
    return re.sub(r"\s+", " ", clean).strip().lower()


def create_ssl_context():
    ctx = ssl.create_default_context()
    macos_cert = Path("/etc/ssl/cert.pem")
    if macos_cert.exists():
        try:
            ctx.load_verify_locations(cafile=str(macos_cert))
        except Exception:
            pass
    return ctx


SSL_CTX = create_ssl_context()
FALLBACK_SSL_CTX = ssl._create_unverified_context()


def fetch_bytes(url: str, timeout: int = 15) -> bytes:
    req = urllib.request.Request(url, headers=HEADERS)
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=SSL_CTX) as resp:
            return resp.read()
    except Exception as e:
        if "CERTIFICATE_VERIFY_FAILED" in str(e):
            with urllib.request.urlopen(req, timeout=timeout, context=FALLBACK_SSL_CTX) as resp:
                return resp.read()
        raise


def fetch_json(url: str, timeout: int = 15):
    return json.loads(fetch_bytes(url, timeout=timeout).decode("utf-8", errors="ignore"))


def fetch_text(url: str, timeout: int = 15) -> str:
    return fetch_bytes(url, timeout=timeout).decode("utf-8", errors="ignore")


def load_previous_nhl_data() -> dict:
    for path in (OUTPUT_JSON_PATH, LEGACY_JSON_PATH):
        if path.exists():
            try:
                return json.loads(path.read_text(encoding="utf-8"))
            except Exception:
                pass
    return {}


def extract_ids_from_players_js() -> set[int]:
    ids = set(ROCKET_WATCH_IDS)
    source_path = PLAYERS_JS_PATH if PLAYERS_JS_PATH.exists() else LEGACY_DATA_JS_PATH
    if source_path.exists():
        content = source_path.read_text(encoding="utf-8")
        for match in re.findall(r"id:\s*(\d+)", content):
            ids.add(int(match))
    return ids


def _extract_ahl_season_entry(season_totals: list, season_id: str):
    """Extrait les statistiques LAH de la saison régulière courante depuis seasonTotals."""
    if not isinstance(season_totals, list):
        return None

    ahl_rows = [
        row for row in season_totals
        if isinstance(row, dict)
        and str(row.get("season", "")) == str(season_id)
        and row.get("gameTypeId") == 2
        and (row.get("leagueAbbrev") or "").upper() == "AHL"
    ]
    if not ahl_rows:
        return None

    # Priorise le Rocket de Laval s'il y a plusieurs entrées (sinon prend la dernière)
    row = next(
        (r for r in ahl_rows if "laval" in text_val(r.get("teamName")).lower()),
        ahl_rows[-1],
    )

    is_goalie = any(k in row for k in ("goalsAgainstAvg", "savePctg", "wins"))
    if is_goalie:
        return {
            "teamName": text_val(row.get("teamName")) or "Rocket de Laval",
            "isGoalie": True,
            "gp": row.get("gamesPlayed", 0),
            "w": row.get("wins", 0),
            "l": row.get("losses", 0),
            "otl": row.get("otLosses", 0),
            "gaa": f"{row['goalsAgainstAvg']:.2f}" if isinstance(row.get("goalsAgainstAvg"), (int, float)) else "—",
            "svPct": f"{row['savePctg']:.3f}".lstrip("0") if isinstance(row.get("savePctg"), (int, float)) else "—",
            "so": row.get("shutouts", 0),
        }

    return {
        "teamName": text_val(row.get("teamName")) or "Rocket de Laval",
        "isGoalie": False,
        "gp": row.get("gamesPlayed", 0),
        "g": row.get("goals", 0),
        "a": row.get("assists", 0),
        "pts": row.get("points", 0),
        "plusMinus": row.get("plusMinus"),
        "pim": row.get("pim", 0),
    }


def fetch_player_landing_bundle(pid: int, season_id: str):
    """Récupère carrière, stats LAH de la saison et métadonnées portrait en un seul appel."""
    url = NHL_PLAYER_URL.format(pid=pid)
    try:
        data = fetch_json(url, timeout=12)
        if not isinstance(data, dict):
            return str(pid), None, None, None

        reg = data.get("careerTotals", {}).get("regularSeason")
        career = reg if isinstance(reg, dict) else None
        ahl = _extract_ahl_season_entry(data.get("seasonTotals", []), season_id)

        profile = {
            "headshot": data.get("headshot"),
            "sweaterNumber": data.get("sweaterNumber"),
            "position": data.get("position"),
            "shootsCatches": data.get("shootsCatches"),
            "heightInInches": data.get("heightInInches"),
            "weightInPounds": data.get("weightInPounds"),
            "birthDate": data.get("birthDate"),
            "birthCountry": data.get("birthCountry"),
        }
        profile = {k: v for k, v in profile.items() if v is not None}

        return str(pid), career, ahl, (profile or None)
    except Exception as e:
        print(f"[Landing LNH] Erreur pour {pid}: {e}", file=sys.stderr)
    return str(pid), None, None, None


def merge_preserved_club_stats(fresh_stats: dict, prev_stats: dict, tracked_ids: set[int]) -> dict:
    """Conserve les stats LNH déjà connues d'un joueur suivi s'il disparaît de club-stats."""
    if not isinstance(fresh_stats, dict) or not isinstance(prev_stats, dict):
        return fresh_stats

    merged = dict(fresh_stats)
    for key in ("skaters", "goalies"):
        fresh_list = list(fresh_stats.get(key) or [])
        fresh_ids = {int(item["playerId"]) for item in fresh_list if "playerId" in item}
        for old_item in (prev_stats.get(key) or []):
            pid = old_item.get("playerId")
            if pid is not None and int(pid) in tracked_ids and int(pid) not in fresh_ids:
                fresh_list.append(old_item)
                fresh_ids.add(int(pid))
        merged[key] = fresh_list

    return merged


def _extract_realtime_map(rows: list) -> dict:
    result = {}
    for row in rows:
        pid = row.get("playerId")
        if pid is None:
            continue
        result[str(pid)] = {
            "hits": row.get("hits", 0),
            "blockedShots": row.get("blockedShots", 0),
            "takeaways": row.get("takeaways", 0),
            "giveaways": row.get("giveaways", 0),
        }
    return result


def _build_realtime_url(cayenne_exp: str, start: int = 0, limit: int = 100) -> str:
    sort_param = json.dumps(
        [
            {"property": "hits", "direction": "DESC"},
            {"property": "playerId", "direction": "ASC"},
        ],
        separators=(",", ":"),
    )
    params = {
        "isAggregate": "false",
        "isGame": "false",
        "sort": sort_param,
        "start": str(start),
        "limit": str(limit),
        "factCayenneExp": "gamesPlayed>=1",
        "cayenneExp": cayenne_exp,
    }
    return f"{NHL_REALTIME_URL}?{urllib.parse.urlencode(params, quote_via=urllib.parse.quote)}"


def _format_http_error(err: Exception) -> str:
    if isinstance(err, urllib.error.HTTPError):
        try:
            body = err.read().decode("utf-8", errors="ignore").strip()
            if body:
                return f"{err} — {body[:200]}"
        except Exception:
            pass
    return str(err)


def fetch_realtime_stats(
    player_ids: set[int],
    season_id: str,
    game_type: int = 2,
    prev_realtime: dict | None = None,
) -> tuple[dict, int]:
    """Récupère hits, blockedShots et takeaways (format strict NHL.com déc. 2026) et met à jour la carrière par delta."""
    prev_season = (prev_realtime or {}).get("season") or {}
    prev_career = (prev_realtime or {}).get("career") or {}
    wanted_ids = {str(pid) for pid in player_ids}
    fresh_season_map = {}

    # 1. Essai rapide en 1 requête filtrée sur la franchise des Canadiens (franchiseId=1)
    mtl_cayenne = (
        f"franchiseId=1 and gameTypeId={game_type} "
        f"and seasonId<={season_id} and seasonId>={season_id}"
    )
    try:
        payload = fetch_json(_build_realtime_url(mtl_cayenne, start=0, limit=100), timeout=15)
        rows = payload.get("data", []) if isinstance(payload, dict) else []
        if rows:
            fresh_season_map = _extract_realtime_map(rows)
    except Exception as e:
        print(f"[Realtime Saison LNH] Essai MTL échoué : {_format_http_error(e)}", file=sys.stderr)

    # 2. Repli paginé (tranches de 100) sur toute la ligue, filtré localement sur nos joueurs
    if not fresh_season_map:
        league_cayenne = (
            f"gameTypeId={game_type} "
            f"and seasonId<={season_id} and seasonId>={season_id}"
        )
        start = 0
        total = None
        while total is None or start < total:
            try:
                payload = fetch_json(_build_realtime_url(league_cayenne, start=start, limit=100), timeout=15)
                rows = payload.get("data", []) if isinstance(payload, dict) else []
                total = int(payload.get("total") or 0) if isinstance(payload, dict) else 0
                if not rows:
                    break
                page_map = _extract_realtime_map(rows)
                for pid_str, entry in page_map.items():
                    if pid_str in wanted_ids:
                        fresh_season_map[pid_str] = entry
                start += 100
            except Exception as e:
                print(f"[Realtime Saison LNH] Pagination échouée (start={start}) : {_format_http_error(e)}", file=sys.stderr)
                break

    # Fusionne avec le cache précédent pour préserver les joueurs suivis cédés à Laval
    merged_season = {k: dict(v) for k, v in prev_season.items() if isinstance(v, dict)}
    merged_season.update(fresh_season_map)

    # Mise à jour incrémentale (delta) des totaux en carrière sans perdre les saisons hors-MTL
    merged_career = {k: dict(v) for k, v in prev_career.items() if isinstance(v, dict)}
    for pid_str, new_entry in fresh_season_map.items():
        if pid_str in merged_career and pid_str in prev_season:
            old_s = prev_season[pid_str]
            for field in ("hits", "blockedShots", "takeaways", "giveaways"):
                delta = max(0, (new_entry.get(field) or 0) - (old_s.get(field) or 0))
                merged_career[pid_str][field] = (merged_career[pid_str].get(field) or 0) + delta
        elif pid_str not in merged_career:
            merged_career[pid_str] = dict(new_entry)

    return {"season": merged_season, "career": merged_career}, len(fresh_season_map)


def _extract_speed_kmh(val):
    if isinstance(val, dict):
        if isinstance(val.get("metric"), (int, float)) and val["metric"] > 0:
            return round(float(val["metric"]), 1)
        if isinstance(val.get("imperial"), (int, float)) and val["imperial"] > 0:
            return round(float(val["imperial"]) * 1.60934, 1)
    elif isinstance(val, (int, float)) and val > 0:
        return round(float(val), 1)
    return None


def fetch_edge_for_skater(pid: int, season_id: str, game_type: int = 2):
    urls = [
        NHL_EDGE_SKATER_URL.format(pid=pid),
        NHL_EDGE_SKATER_SEASON_URL.format(pid=pid, season=season_id, game_type=game_type),
    ]
    for url in urls:
        try:
            data = fetch_json(url, timeout=12)
            if not isinstance(data, dict):
                continue

            skating_block = data.get("skatingSpeed") or {}
            shot_block = data.get("shotSpeed") or {}

            skating_kmh = (
                _extract_speed_kmh(skating_block.get("speedMax"))
                or _extract_speed_kmh(skating_block.get("maxSkatingSpeed"))
                or _extract_speed_kmh(data.get("topSkatingSpeed"))
                or _extract_speed_kmh(data.get("maxSkatingSpeed"))
            )
            shot_kmh = (
                _extract_speed_kmh(data.get("topShotSpeed"))
                or _extract_speed_kmh(shot_block.get("hardestShot"))
                or _extract_speed_kmh(shot_block.get("topShotSpeed"))
                or _extract_speed_kmh(data.get("hardestShot"))
            )

            if skating_kmh is not None or shot_kmh is not None:
                return str(pid), {
                    "skatingSpeedKmh": skating_kmh,
                    "shotSpeedKmh": shot_kmh,
                }
        except Exception:
            continue
    return str(pid), None


def _format_player_name_from_goal(obj: dict) -> str:
    first = text_val(obj.get("firstName"))
    last = text_val(obj.get("lastName"))
    if first and last:
        return f"{first} {last}"
    return text_val(obj.get("name")) or "Inconnu"


def _compute_result_code(mtl_score: int, opp_score: int, last_period_type: str) -> str:
    is_win = mtl_score > opp_score
    pt = (last_period_type or "REG").upper()
    if pt == "OT":
        return "V.P." if is_win else "D.P."
    if pt == "SO":
        return "V.F." if is_win else "D.F."
    return "V" if is_win else "D"


def _fetch_game_details(game_id: int) -> dict:
    """Récupère les buts et les 3 étoiles d'un match via gamecenter/{id}/landing."""
    data = fetch_json(NHL_GAMECENTER_LANDING_URL.format(game_id=game_id), timeout=12)
    summary = data.get("summary") or {}

    goals = []
    for period_block in (summary.get("scoring") or []):
        p_desc = period_block.get("periodDescriptor") or {}
        p_num = p_desc.get("number", 0)
        p_type = (p_desc.get("periodType") or "REG").upper()

        for g in (period_block.get("goals") or []):
            assists = [
                _format_player_name_from_goal(a)
                for a in (g.get("assists") or [])
                if isinstance(a, dict)
            ]
            goals.append({
                "period": p_num,
                "periodType": p_type,
                "time": g.get("timeInPeriod") or "",
                "team": text_val(g.get("teamAbbrev")),
                "scorer": _format_player_name_from_goal(g),
                "scorerId": g.get("playerId"),
                "assists": assists,
                "strength": (g.get("strength") or "ev").lower(),
                "goalModifier": (g.get("goalModifier") or "none").lower(),
            })

    three_stars = []
    for s in (summary.get("threeStars") or []):
        if not isinstance(s, dict):
            continue
        star_name = text_val(s.get("name")) or _format_player_name_from_goal(s)
        three_stars.append({
            "star": s.get("star"),
            "name": star_name,
            "team": text_val(s.get("teamAbbrev")),
            "position": s.get("position") or "",
            "sweaterNo": s.get("sweaterNo"),
        })

    three_stars.sort(key=lambda x: x.get("star") or 99)
    return {"goals": goals, "threeStars": three_stars}


def fetch_mtl_games(prev_games: list) -> tuple[list, int]:
    """Récupère les matchs complétés du CH (du plus récent au plus ancien) de façon incrémentale."""
    schedule = fetch_json(NHL_SCHEDULE_URL, timeout=15)
    raw_games = schedule.get("games") or []

    prev_by_id = {
        int(g["id"]): g
        for g in (prev_games or [])
        if isinstance(g, dict) and g.get("id") is not None
    }

    today_utc = datetime.now(timezone.utc).date()
    base_games = []
    to_fetch_ids = []

    for g in raw_games:
        game_type = g.get("gameType")
        if game_type not in (2, 3):
            continue
        state = (g.get("gameState") or "").upper()
        if state not in ("OFF", "FINAL"):
            continue

        gid = int(g["id"])
        home = g.get("homeTeam") or {}
        away = g.get("awayTeam") or {}
        home_abbrev = text_val(home.get("abbrev"))
        away_abbrev = text_val(away.get("abbrev"))
        is_home = home_abbrev == "MTL"

        mtl_team = home if is_home else away
        opp_team = away if is_home else home
        mtl_score = int(mtl_team.get("score") or 0)
        opp_score = int(opp_team.get("score") or 0)
        outcome_type = (
            (g.get("gameOutcome") or {}).get("lastPeriodType")
            or (g.get("periodDescriptor") or {}).get("periodType")
            or "REG"
        ).upper()
        game_date = g.get("gameDate") or ""

        entry = {
            "id": gid,
            "date": game_date,
            "gameType": game_type,
            "isHome": is_home,
            "opponent": text_val(opp_team.get("abbrev")),
            "mtlScore": mtl_score,
            "oppScore": opp_score,
            "outcome": outcome_type,
            "result": _compute_result_code(mtl_score, opp_score, outcome_type),
        }

        cached = prev_by_id.get(gid)
        is_recent = False
        if game_date:
            try:
                days_ago = (today_utc - datetime.strptime(game_date, "%Y-%m-%d").date()).days
                is_recent = days_ago <= 2
            except ValueError:
                pass

        has_complete_cache = (
            cached is not None
            and isinstance(cached.get("goals"), list)
            and (len(cached.get("threeStars") or []) >= 3 or not is_recent)
            and cached.get("mtlScore") == mtl_score
            and cached.get("oppScore") == opp_score
        )

        if has_complete_cache:
            entry["goals"] = cached["goals"]
            entry["threeStars"] = cached.get("threeStars", [])
        else:
            to_fetch_ids.append(gid)

        base_games.append(entry)

    fetched_details = {}
    if to_fetch_ids:
        def _safe_fetch(gid: int):
            try:
                return gid, _fetch_game_details(gid)
            except Exception as e:
                print(f"[Gamecenter LNH] Erreur pour {gid}: {e}", file=sys.stderr)
                return gid, None

        with ThreadPoolExecutor(max_workers=6) as pool:
            for gid, details in pool.map(_safe_fetch, to_fetch_ids):
                if details is not None:
                    fetched_details[gid] = details

    for entry in base_games:
        gid = entry["id"]
        if gid in fetched_details:
            entry["goals"] = fetched_details[gid]["goals"]
            entry["threeStars"] = fetched_details[gid]["threeStars"]
        elif "goals" not in entry:
            cached = prev_by_id.get(gid) or {}
            entry["goals"] = cached.get("goals", [])
            entry["threeStars"] = cached.get("threeStars", [])

    # Du plus récent au plus ancien
    base_games.sort(key=lambda x: (x.get("date", ""), x.get("id", 0)), reverse=True)
    return base_games, len(fetched_details)


def fetch_standings() -> tuple[list, int | None]:
    """Récupère les classements des 32 équipes via standings/now."""
    payload = fetch_json(NHL_STANDINGS_URL, timeout=15)
    raw_rows = payload.get("standings") or []

    standings = []
    mtl_gp = None

    for row in raw_rows:
        abbrev = text_val(row.get("teamAbbrev"))
        if not abbrev:
            continue

        gp = int(row.get("gamesPlayed") or 0)
        if abbrev == "MTL":
            mtl_gp = gp

        standings.append({
            "abbrev": abbrev,
            "logo": row.get("teamLogo") or "",
            "division": row.get("divisionName") or "",
            "conference": row.get("conferenceName") or "",
            "divisionSeq": int(row.get("divisionSequence") or 0),
            "wildcardSeq": int(row.get("wildcardSequence") or 0),
            "leagueSeq": int(row.get("leagueSequence") or 0),
            "gp": gp,
            "w": int(row.get("wins") or 0),
            "l": int(row.get("losses") or 0),
            "otl": int(row.get("otLosses") or 0),
            "pts": int(row.get("points") or 0),
            "goalDiff": int(row.get("goalDifferential") or 0),
            "streakCode": row.get("streakCode") or "",
            "streakCount": int(row.get("streakCount") or 0),
        })

    standings.sort(key=lambda x: (x["leagueSeq"] or 99, -x["pts"]))
    return standings, mtl_gp


def find_df_players_list(node):
    if isinstance(node, dict):
        if "players" in node and isinstance(node["players"], list) and len(node["players"]) >= 10:
            sample = node["players"][0]
            if isinstance(sample, dict) and ("name" in sample or "groupIdentifier" in sample):
                return node["players"]
        for val in node.values():
            found = find_df_players_list(val)
            if found:
                return found
    elif isinstance(node, list):
        for item in node:
            found = find_df_players_list(item)
            if found:
                return found
    return None


def fetch_daily_faceoff_html() -> str:
    last_err = None

    try:
        from curl_cffi import requests as cffi_requests
        resp = cffi_requests.get(DAILY_FACEOFF_URL, impersonate="chrome", timeout=15)
        if resp.status_code == 200 and "__NEXT_DATA__" in resp.text:
            return resp.text
        last_err = RuntimeError(f"HTTP {resp.status_code} via curl_cffi")
    except ImportError:
        pass
    except Exception as e:
        last_err = e

    try:
        html = fetch_text(DAILY_FACEOFF_URL, timeout=15)
        if "__NEXT_DATA__" in html:
            return html
    except Exception as e:
        last_err = e

    encoded_url = urllib.parse.quote(DAILY_FACEOFF_URL, safe="")
    proxy_urls = [
        f"https://api.allorigins.win/raw?url={encoded_url}",
        f"https://corsproxy.io/?{encoded_url}",
    ]
    for proxy_url in proxy_urls:
        try:
            html = fetch_text(proxy_url, timeout=20)
            if "__NEXT_DATA__" in html:
                return html
        except Exception as e:
            last_err = e

    raise last_err or RuntimeError("Impossible de récupérer Daily Faceoff")


def fetch_daily_faceoff_lines():
    html = fetch_daily_faceoff_html()
    match = re.search(
        r'<script id="__NEXT_DATA__" type="application/json">(.*?)</script>',
        html,
        re.DOTALL,
    )
    if not match:
        raise ValueError("Balise __NEXT_DATA__ introuvable sur Daily Faceoff")

    next_data = json.loads(match.group(1))
    players_raw = find_df_players_list(next_data)
    if not players_raw:
        raise ValueError("Liste de joueurs introuvable dans __NEXT_DATA__")

    lines = {}
    for entry in players_raw:
        name = entry.get("name")
        group_id = (entry.get("groupIdentifier") or "").lower().strip()
        pos_id = (entry.get("positionIdentifier") or "").lower().strip()
        if not name or not group_id:
            continue

        key = normalize_name(name)
        info = lines.setdefault(
            key,
            {
                "name": name,
                "unit": None,
                "pos": None,
                "injured": False,
                "scratched": False,
                "outStatus": None,
                "specialTeams": [],
            },
        )

        if pos_id in POS_MAP and not info["pos"]:
            info["pos"] = POS_MAP[pos_id]

        if group_id in UNIT_MAP:
            info["unit"] = UNIT_MAP[group_id]
            if pos_id in POS_MAP:
                info["pos"] = POS_MAP[pos_id]
        elif group_id in SPECIAL_TEAMS_MAP:
            st_label = SPECIAL_TEAMS_MAP[group_id]
            if st_label not in info["specialTeams"]:
                info["specialTeams"].append(st_label)
        elif group_id in INJURY_GROUPS:
            info["injured"] = True
        elif group_id in SCRATCH_GROUPS:
            info["scratched"] = True

        injury_status = (entry.get("injuryStatus") or "").strip().lower()
        if injury_status and injury_status not in {"healthy", "active", "none"}:
            info["injured"] = True

        jersey_num = entry.get("jerseyNumber") or entry.get("number")
        if jersey_num is not None and "number" not in info:
            try:
                info["number"] = int(jersey_num)
            except (ValueError, TypeError):
                pass

    order = {"SN 1": 1, "SN 2": 2, "IN 1": 3, "IN 2": 4}
    for info in lines.values():
        if info["specialTeams"]:
            info["specialTeams"].sort(key=lambda x: order.get(x, 99))
        else:
            info["specialTeams"] = ["Aucune"]

        if not info["unit"] or info["unit"] == "Hors alignement":
            info["unit"] = "Hors alignement"
            info["outStatus"] = "Blessé" if info["injured"] else "Laissé de côté"
        else:
            info["outStatus"] = None

    return lines


def names_match(key_a: str, key_b: str) -> bool:
    if not key_a or not key_b:
        return False
    if key_a == key_b:
        return True
    parts_a = key_a.split(" ")
    parts_b = key_b.split(" ")
    if len(parts_a) < 2 or len(parts_b) < 2:
        return False
    return parts_a[0][0] == parts_b[0][0] and parts_a[-1] == parts_b[-1]


def enrich_missing_df_players(lines_data: dict, roster_data: dict, career_data: dict, ahl_data: dict, season_id: str):
    """Cherche dans l'API LNH tout joueur présent sur Daily Faceoff mais absent de roster_data."""
    if not isinstance(lines_data, dict) or not isinstance(roster_data, dict):
        return

    existing_keys = set()
    for group in ("forwards", "defensemen", "goalies"):
        for p in roster_data.get(group, []):
            full_name = f"{text_val(p.get('firstName'))} {text_val(p.get('lastName'))}"
            existing_keys.add(normalize_name(full_name))

    for df_key, df_info in lines_data.items():
        if any(names_match(df_key, ek) for ek in existing_keys):
            for group in ("forwards", "defensemen", "goalies"):
                for p in roster_data.get(group, []):
                    full_name = f"{text_val(p.get('firstName'))} {text_val(p.get('lastName'))}"
                    if names_match(df_key, normalize_name(full_name)):
                        df_info["id"] = p.get("id")
            continue

        raw_name = df_info.get("name") or df_key
        try:
            q = urllib.parse.quote(raw_name)
            results = fetch_json(NHL_SEARCH_URL.format(query=q), timeout=10)
            if not isinstance(results, list) or not results:
                continue

            chosen = next(
                (r for r in results if r.get("teamAbbrev") == "MTL" or r.get("lastTeamAbbrev") == "MTL"),
                results[0],
            )
            pid = int(chosen["playerId"])
            landing = fetch_json(NHL_PLAYER_URL.format(pid=pid), timeout=12)
            if not isinstance(landing, dict):
                continue

            df_info["id"] = pid
            pos_code = landing.get("position", "C")
            synthetic_entry = {
                "id": pid,
                "headshot": landing.get("headshot"),
                "firstName": landing.get("firstName", {"default": raw_name.split(" ")[0]}),
                "lastName": landing.get("lastName", {"default": " ".join(raw_name.split(" ")[1:])}),
                "sweaterNumber": landing.get("sweaterNumber") or df_info.get("number"),
                "positionCode": pos_code,
                "shootsCatches": landing.get("shootsCatches"),
                "heightInInches": landing.get("heightInInches"),
                "weightInPounds": landing.get("weightInPounds"),
                "birthDate": landing.get("birthDate"),
                "birthCity": landing.get("birthCity"),
                "birthCountry": landing.get("birthCountry"),
                "birthStateProvince": landing.get("birthStateProvince"),
            }

            target_group = "goalies" if pos_code == "G" else "defensemen" if pos_code == "D" else "forwards"
            roster_data.setdefault(target_group, []).append(synthetic_entry)
            existing_keys.add(df_key)

            reg = landing.get("careerTotals", {}).get("regularSeason")
            if isinstance(reg, dict):
                career_data[str(pid)] = reg

            ahl = _extract_ahl_season_entry(landing.get("seasonTotals", []), season_id)
            if ahl is not None:
                ahl_data[str(pid)] = ahl
        except Exception as e:
            print(f"[Enrichissement DF -> LNH] Erreur pour {raw_name}: {e}", file=sys.stderr)


def main():
    parser = argparse.ArgumentParser(description="Mise à jour des données Habsle.")
    parser.add_argument(
        "--mode",
        choices=("full", "lines", "stats"),
        default="full",
        help="full = complet, lines = alignement + Daily Faceoff, stats = stats + matchs + classements",
    )
    args = parser.parse_args()
    mode = args.mode

    run_lines = mode in ("full", "lines")
    run_stats = mode in ("full", "stats")

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    prev = load_previous_nhl_data()
    prev_services = (prev.get("meta") or {}).get("services") or {}
    services_status = {}

    # 1. Alignement LNH
    if run_lines or not prev.get("roster"):
        try:
            roster_data = fetch_json(NHL_ROSTER_URL)
            r_count = (
                len(roster_data.get("forwards", []))
                + len(roster_data.get("defensemen", []))
                + len(roster_data.get("goalies", []))
            )
            services_status["nhlRoster"] = {
                "ok": r_count > 0,
                "count": r_count,
                "detail": f"Opérationnel ({r_count} joueurs reçus)",
            }
        except Exception as e:
            print(f"[Roster LNH] Erreur: {e}", file=sys.stderr)
            roster_data = prev.get("roster", {})
            services_status["nhlRoster"] = {
                "ok": False,
                "count": 0,
                "detail": f"Échec API ({e}) — cache conservé",
            }
    else:
        roster_data = prev.get("roster", {})
        services_status["nhlRoster"] = prev_services.get(
            "nhlRoster", {"ok": True, "detail": "Cache conservé (mode stats)"}
        )

    # 2. Statistiques Saison LNH (avec conservation des joueurs suivis renvoyés à Laval)
    tracked_ids = extract_ids_from_players_js()
    if run_stats or not prev.get("stats"):
        try:
            fresh_stats = fetch_json(NHL_STATS_URL)
            stats_data = merge_preserved_club_stats(fresh_stats, prev.get("stats", {}), tracked_ids)
            s_count = len(stats_data.get("skaters", [])) + len(stats_data.get("goalies", []))
            services_status["nhlStats"] = {
                "ok": s_count > 0,
                "count": s_count,
                "detail": f"Opérationnel ({s_count} fiches de saison)",
            }
        except Exception as e:
            print(f"[Stats LNH] Erreur: {e}", file=sys.stderr)
            stats_data = prev.get("stats", {})
            services_status["nhlStats"] = {
                "ok": False,
                "count": 0,
                "detail": f"Échec API ({e}) — cache conservé",
            }
    else:
        stats_data = prev.get("stats", {})
        services_status["nhlStats"] = prev_services.get(
            "nhlStats", {"ok": True, "detail": "Cache conservé (mode lines)"}
        )

    season_id = str(stats_data.get("season", "20262027"))
    game_type = int(stats_data.get("gameType", 2))

    # 3. Fiches joueur : Carrière LNH + Stats LAH (Rocket) + Portraits
    all_ids = set(tracked_ids)
    for group in ("forwards", "defensemen", "goalies"):
        for p in roster_data.get(group, []):
            if "id" in p:
                all_ids.add(int(p["id"]))
    for group in ("skaters", "goalies"):
        for p in stats_data.get(group, []):
            if "playerId" in p:
                all_ids.add(int(p["playerId"]))

    career_data = dict(prev.get("career", {}))
    ahl_data = dict(prev.get("ahlStats", {}))
    profiles_data = dict(prev.get("profiles", {}))

    if run_stats:
        fetched_career_count = 0
        with ThreadPoolExecutor(max_workers=6) as pool:
            futures = [
                pool.submit(fetch_player_landing_bundle, pid, season_id)
                for pid in sorted(all_ids)
            ]
            for fut in as_completed(futures):
                pid_str, reg, ahl, profile = fut.result()
                if reg is not None:
                    career_data[pid_str] = reg
                    fetched_career_count += 1
                if ahl is not None:
                    ahl_data[pid_str] = ahl
                if profile is not None:
                    profiles_data[pid_str] = profile

        services_status["nhlCareer"] = {
            "ok": fetched_career_count > 0,
            "count": fetched_career_count,
            "detail": f"Opérationnel ({fetched_career_count}/{len(all_ids)} carrière, {len(ahl_data)} fiches LAH)",
        }
    else:
        services_status["nhlCareer"] = prev_services.get(
            "nhlCareer", {"ok": True, "detail": "Cache conservé (mode lines)"}
        )

    # 4. Daily Faceoff (Trios, Hors alignement, SN/IN)
    if run_lines:
        try:
            lines_data = fetch_daily_faceoff_lines()
            enrich_missing_df_players(lines_data, roster_data, career_data, ahl_data, season_id)
            for group in ("forwards", "defensemen", "goalies"):
                for p in roster_data.get(group, []):
                    if "id" in p:
                        all_ids.add(int(p["id"]))
            active_count = sum(1 for v in lines_data.values() if v.get("unit") and v.get("unit") != "Hors alignement")
            injured_count = sum(1 for v in lines_data.values() if v.get("unit") == "Hors alignement" and v.get("outStatus") == "Blessé")
            scratched_count = sum(1 for v in lines_data.values() if v.get("unit") == "Hors alignement" and v.get("outStatus") != "Blessé")
            services_status["dailyFaceoff"] = {
                "ok": len(lines_data) > 0,
                "count": len(lines_data),
                "detail": f"Opérationnel ({active_count} alignés, {injured_count} blessés, {scratched_count} laissés de côté)",
            }
        except Exception as e:
            print(f"[Daily Faceoff] Erreur: {e}", file=sys.stderr)
            lines_data = prev.get("lines", {})
            services_status["dailyFaceoff"] = {
                "ok": False,
                "count": len(lines_data),
                "detail": f"Échec d'extraction ({e}) — cache conservé",
            }
    else:
        lines_data = prev.get("lines", {})
        services_status["dailyFaceoff"] = prev_services.get(
            "dailyFaceoff", {"ok": True, "detail": "Cache conservé (mode stats)"}
        )

    # 5. Statistiques temps réel
    goalie_ids = {int(p["id"]) for p in roster_data.get("goalies", []) if "id" in p}
    goalie_ids.update(int(g["playerId"]) for g in stats_data.get("goalies", []) if "playerId" in g)
    skater_ids = {pid for pid in all_ids if pid not in goalie_ids}

    prev_realtime = prev.get("realtime", {"season": {}, "career": {}})
    if run_stats:
        try:
            realtime_data, fresh_rt_count = fetch_realtime_stats(
                skater_ids, season_id, game_type, prev_realtime
            )
            rt_season_count = len(realtime_data.get("season", {}))
            rt_career_count = len(realtime_data.get("career", {}))
            services_status["nhlRealtime"] = {
                "ok": fresh_rt_count > 0,
                "count": fresh_rt_count,
                "detail": (
                    f"Opérationnel ({fresh_rt_count} à jour, {rt_season_count} saison, {rt_career_count} carrière)"
                    if fresh_rt_count > 0
                    else "Échec API — cache conservé"
                ),
            }
        except Exception as e:
            print(f"[Realtime LNH] Erreur: {e}", file=sys.stderr)
            realtime_data = prev_realtime
            services_status["nhlRealtime"] = {
                "ok": False,
                "count": 0,
                "detail": f"Échec API ({e}) — cache conservé",
            }
    else:
        realtime_data = prev_realtime
        services_status["nhlRealtime"] = prev_services.get(
            "nhlRealtime", {"ok": True, "detail": "Cache conservé (mode lines)"}
        )

    # 6. Données NHL EDGE
    edge_data = dict(prev.get("edge", {}))
    if run_stats:
        fetched_edge_count = 0
        with ThreadPoolExecutor(max_workers=6) as pool:
            futures = [
                pool.submit(fetch_edge_for_skater, pid, season_id, game_type)
                for pid in sorted(skater_ids)
            ]
            for fut in as_completed(futures):
                pid_str, entry = fut.result()
                if entry is not None:
                    edge_data[pid_str] = entry
                    fetched_edge_count += 1

        services_status["nhlEdge"] = {
            "ok": fetched_edge_count > 0,
            "count": fetched_edge_count,
            "detail": (
                f"Opérationnel ({fetched_edge_count}/{len(skater_ids)} fiches EDGE)"
                if fetched_edge_count > 0
                else "Non disponible — cache conservé"
            ),
        }
    else:
        services_status["nhlEdge"] = prev_services.get(
            "nhlEdge", {"ok": True, "detail": "Cache conservé (mode lines)"}
        )

    # 7. Classements LNH (32 équipes + teamGP)
    mtl_gp = None
    if run_stats:
        try:
            standings_data, mtl_gp = fetch_standings()
            services_status["nhlStandings"] = {
                "ok": len(standings_data) > 0,
                "count": len(standings_data),
                "detail": f"Opérationnel ({len(standings_data)} équipes classées)",
            }
        except Exception as e:
            print(f"[Classements LNH] Erreur: {e}", file=sys.stderr)
            standings_data = prev.get("standings", [])
            services_status["nhlStandings"] = {
                "ok": False,
                "count": len(standings_data),
                "detail": f"Échec API ({e}) — cache conservé",
            }
    else:
        standings_data = prev.get("standings", [])
        mtl_gp = prev.get("teamGP")
        services_status["nhlStandings"] = prev_services.get(
            "nhlStandings", {"ok": True, "detail": "Cache conservé (mode lines)"}
        )

    # 8. Matchs précédents des Canadiens
    if run_stats:
        try:
            games_data, new_games_fetched = fetch_mtl_games(prev.get("games", []))
            services_status["nhlSchedule"] = {
                "ok": True,
                "count": len(games_data),
                "detail": f"Opérationnel ({len(games_data)} matchs, {new_games_fetched} téléchargés)",
            }
        except Exception as e:
            print(f"[Calendrier LNH] Erreur: {e}", file=sys.stderr)
            games_data = prev.get("games", [])
            services_status["nhlSchedule"] = {
                "ok": False,
                "count": len(games_data),
                "detail": f"Échec API ({e}) — cache conservé",
            }
    else:
        games_data = prev.get("games", [])
        services_status["nhlSchedule"] = prev_services.get(
            "nhlSchedule", {"ok": True, "detail": "Cache conservé (mode lines)"}
        )

    # Calcul de teamGP
    if mtl_gp is None:
        reg_games = sum(1 for g in games_data if g.get("gameType") == 2)
        if reg_games > 0:
            mtl_gp = reg_games
        else:
            skater_gps = [int(s.get("gamesPlayed") or 0) for s in stats_data.get("skaters", [])]
            mtl_gp = max(skater_gps) if skater_gps else int(prev.get("teamGP") or 24)

    output = {
        "meta": {
            "updatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "mode": mode,
            "services": services_status,
        },
        "teamGP": mtl_gp,
        "roster": roster_data,
        "stats": stats_data,
        "career": career_data,
        "ahlStats": ahl_data,
        "profiles": profiles_data,
        "realtime": realtime_data,
        "edge": edge_data,
        "lines": lines_data,
        "standings": standings_data,
        "games": games_data,
    }

    OUTPUT_JSON_PATH.write_text(
        json.dumps(output, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(
        f"data/nhl-live.json généré [mode={mode}] "
        f"({len(all_ids)} joueurs, {len(games_data)} matchs, {len(standings_data)} équipes, teamGP={mtl_gp})."
    )


if __name__ == "__main__":
    main()
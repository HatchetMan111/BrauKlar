#!/usr/bin/env bash
# =============================================================================
#  🍺  BrauKlar – One-Click-Installer für Proxmox VE
#  Repo: https://github.com/HatchetMan111/BrauKlar
#
#  Erstellt einen unprivilegierten Debian-LXC und installiert BrauKlar –
#  die selfhostbare Brauerei- und Biersteuerakte für kleine Brauereien:
#  Rezepte, Sude, Gärüberwachung, Tanks, Rohstoffe, Gebinde mit QR/Rück-
#  verfolgbarkeit, Biersteuerbuch, Etiketten, Kunden, Lieferungen, Rechnungen
#  und Verkostungsnotizen. Offline-PWA inklusive.
#
#  Architektur im Container:
#    - Django 5 + DRF + gunicorn (Port 8840), PostgreSQL (lokal)
#    - React/Vite-PWA (vorgebautes dist/ im Repo, inkl. Service Worker)
#    - systemd-Service brauklar.service (User brauklar, Sandbox)
#    - Daten in PostgreSQL (bleiben bei --update erhalten)
#
#  Installation (auf dem Proxmox-Host als root):
#    bash -c "$(wget --no-cache --no-cookies -qLO - https://raw.githubusercontent.com/HatchetMan111/BrauKlar/main/install/brauklar.sh)"
#
#  Optionen (hinter dem schließenden Anführungszeichen):
#    ... " --id 210 --ip 192.168.1.50/24 --gateway 192.168.1.1
#    ... " --update | --status | --uninstall | --debug | --non-interactive | --yes
#
#  Nicht-interaktiv (Automation):
#    CTID=210 APP_PASSWORD='…' bash -c "$(wget --no-cache -qLO - <RAW-URL>)" -- --non-interactive
# =============================================================================

set -Eeuo pipefail

# ── Metadaten / Defaults ────────────────────────────────────────────────────
INSTALLER_VERSION="1.0.0"
APP_NAME="BrauKlar"
SERVICE_NAME="brauklar"
APP_PORT="8840"
REPO_OWNER="HatchetMan111"
REPO_NAME="BrauKlar"
REPO_BRANCH="main"
SOURCE_TARBALL_URL="${SOURCE_TARBALL_URL:-https://codeload.github.com/${REPO_OWNER}/${REPO_NAME}/tar.gz/refs/heads/${REPO_BRANCH}}"
RAW_URL="https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${REPO_BRANCH}/install/brauklar.sh"
TZ_NAME="${TZ_NAME:-Europe/Berlin}"

# shellcheck disable=SC2016  # Absicht: Literal für Ausgabe/Hinweise
ONE_LINER='bash -c "$(wget --no-cache --no-cookies -qLO - https://raw.githubusercontent.com/HatchetMan111/BrauKlar/main/install/brauklar.sh)"'

CT_ID="${CTID:-}"
CT_HOSTNAME="${CT_HOSTNAME:-brauklar}"
CT_CORES="${CPU:-2}"
CT_MEMORY="${RAM:-2048}"
CT_SWAP="${SWAP:-1024}"
CT_ROOTFS="${DISK:-8}"
CT_BRIDGE="${BRIDGE:-vmbr0}"
CT_STORAGE="${STORAGE:-}"
TEMPLATE_STORAGE="${TEMPLATE_STORAGE:-}"
CT_IP="${STATIC_IP:-}"
CT_GATEWAY="${GATEWAY:-}"
CT_PASSWORD="${CT_PASSWORD:-}"
APP_PASSWORD="${APP_PASSWORD:-}"
CT_UNPRIV="${UNPRIV:-1}"

UPDATE="false"
UNINSTALL="false"
STATUS_CHECK="false"
ASSUME_YES="false"
NON_INTERACTIVE=0
ERROR_REPORTED="0"
CURRENT_STAGE="Initialisierung"
TMP_DIR=""
CT_IP_ADDR=""
TEMPLATE_VOLID=""
TEMPLATE_STORAGE_CHOSEN=""

TMP_DIR=$(mktemp -d /tmp/brauklar-install.XXXXXX)

# ── Farben & Logging ────────────────────────────────────────────────────────
if [[ -t 1 ]]; then
  GN=$'\033[1;32m'; YW=$'\033[1;33m'; RD=$'\033[1;31m'
  BL=$'\033[1;34m'; CY=$'\033[1;36m'; CL=$'\033[0m'
else
  GN=""; YW=""; RD=""; BL=""; CY=""; CL=""
fi
info()   { printf '%s[INFO]%s %s\n' "$BL" "$CL" "$*"; }
ok()     { printf '%s[ OK ]%s %s\n' "$GN" "$CL" "$*"; }
warn()   { printf '%s[WARN]%s %s\n' "$YW" "$CL" "$*" >&2; }
err()    { printf '%s[FAIL]%s %s\n' "$RD" "$CL" "$*" >&2; }
header() { printf '\n%s━━━ %s ━━━%s\n' "$CY" "$*" "$CL"; }
die() {
  local line="${BASH_LINENO[0]:-$LINENO}"
  err "$*"
  if [[ "${ERROR_REPORTED:-0}" != "1" ]]; then
    on_error 1 "$line" "die: $*"
  fi
  exit 1
}

cleanup() {
  if [[ -n "${TMP_DIR:-}" && -d "${TMP_DIR:-}" ]]; then
    rm -rf "$TMP_DIR"
  fi
}

on_error() {
  local exit_code=$1 line=$2 cmd=$3
  ERROR_REPORTED="1"
  trap - ERR
  {
    printf '\n==================== FEHLER ====================\n'
    printf 'Exit-Code : %s\n' "$exit_code"
    printf 'Zeile     : %s\n' "$line"
    printf 'Befehl    : %s\n' "$cmd"
    printf 'Phase     : %s\n' "$CURRENT_STAGE"
    printf 'CTID      : %s\n' "${CT_ID:-<noch nicht gesetzt>}"
    printf '================================================\n'
    if [[ -n "${CT_ID:-}" ]] && command -v pct >/dev/null 2>&1; then
      if pct status "$CT_ID" &>/dev/null; then
        printf '\n--- Container-Diagnose (%s) ---\n' "$CT_ID"
        pct status "$CT_ID" 2>&1 || true
        if pct status "$CT_ID" 2>/dev/null | grep -q running; then
          pct exec "$CT_ID" -- systemctl status "$SERVICE_NAME" --no-pager -l 2>&1 || true
          pct exec "$CT_ID" -- journalctl -u "$SERVICE_NAME" -n 40 --no-pager 2>&1 || true
          pct exec "$CT_ID" -- sh -c 'tail -n 40 /var/log/brauklar-setup.log 2>/dev/null || true' 2>&1 || true
        fi
      fi
    fi
    printf 'Komplette Ausgabe steht oben. Container bleibt zur Inspektion bestehen:\n'
    printf '  pct enter %s\n' "${CT_ID:-<id>}"
    printf 'Für den vollen bash -x-Trace erneut mit --debug starten.\n'
  } >&2
}

on_exit() {
  local ec=$?
  if (( ec != 0 )) && [[ "${ERROR_REPORTED:-0}" != "1" ]]; then
    on_error "$ec" "${BASH_LINENO[0]:-$LINENO}" "(Exit ohne ERR-Trap)"
  fi
  cleanup
}
trap on_exit EXIT
trap 'on_error "$?" "$LINENO" "$BASH_COMMAND"' ERR

usage() {
  cat <<EOF
${APP_NAME} – Proxmox-VE-Installer (v${INSTALLER_VERSION})

  bash brauklar.sh [Optionen]

Aktion (ohne Angabe = Installation):
  --update             Vorhandene Installation aktualisieren (Code + Abhängigkeiten, Daten bleiben)
  --uninstall          Container stoppen und löschen (Daten gehen verloren; mit --yes ohne Rückfrage)
  --status             Status der Installation anzeigen
  --debug, -x          Bash-Trace (set -x) für die Fehlersuche
  --non-interactive    Keine Rückfragen; Defaults + Umgebungsvariablen (APP_PASSWORD, CT_PASSWORD, CTID …)
  --yes, -y            Rückfragen automatisch bejahen
  -h, --help           Diese Hilfe

Container-Optionen:
  --id <CTID>          Container-ID (Standard: nächste freie ID)
  --hostname <NAME>    Hostname (Standard: brauklar)
  --cores <N>          vCPU-Kerne (Standard: 2)
  --memory <MB>        RAM in MB (Standard: 2048)
  --disk <GB>          Disk in GB (Standard: 8; für viele Daten z. B. 20)
  --storage <NAME>     rootfs-Storage (Standard: automatisch, Thin-Pool bevorzugt)
  --bridge <NAME>      Netzwerk-Bridge (Standard: vmbr0)
  --ip <CIDR>          statische IP statt DHCP, z. B. 192.168.1.50/24
  --gateway <IP>       Gateway zur statischen IP

Umgebungsvariablen: CTID CPU RAM DISK SWAP UNPRIV BRIDGE STATIC_IP GATEWAY STORAGE
                    TEMPLATE_STORAGE CT_PASSWORD APP_PASSWORD

Beispiel (One-Liner aus dem README):
  ${ONE_LINER} -- --id 210 --ip 192.168.1.50/24 --gateway 192.168.1.1
EOF
}

need_val() {
  if (( $# < 2 )) || [[ -z "${2:-}" ]]; then
    die "Option $1 benötigt einen Wert."
  fi
}

parse_args() {
  local -a args=("$@")
  # `bash -c "$(wget …)" --id 150` setzt $0 auf "--id" – als Argument behandeln.
  if [[ "$0" == -* && "$0" != "--" ]]; then
    args=("$0" "${args[@]}")
  fi
  local arg
  local i=0
  local count=${#args[@]}
  while (( i < count )); do
    arg="${args[$i]}"
    case "$arg" in
      ""|"--"|"\""|"'") ;;
      --update)          UPDATE="true" ;;
      --uninstall)       UNINSTALL="true" ;;
      --status)          STATUS_CHECK="true" ;;
      --yes|-y)          ASSUME_YES="true" ;;
      --debug|-x)        set -x ;;
      --non-interactive) NON_INTERACTIVE=1 ;;
      -h|--help)         usage; exit 0 ;;
      --id)
        need_val "$arg" "${args[$((i+1))]:-}"; CT_ID="${args[$((i+1))]}"; i=$((i+1)) ;;
      --hostname)
        need_val "$arg" "${args[$((i+1))]:-}"; CT_HOSTNAME="${args[$((i+1))]}"; i=$((i+1)) ;;
      --cores)
        need_val "$arg" "${args[$((i+1))]:-}"; CT_CORES="${args[$((i+1))]}"; i=$((i+1)) ;;
      --memory)
        need_val "$arg" "${args[$((i+1))]:-}"; CT_MEMORY="${args[$((i+1))]}"; i=$((i+1)) ;;
      --disk)
        need_val "$arg" "${args[$((i+1))]:-}"; CT_ROOTFS="${args[$((i+1))]}"; i=$((i+1)) ;;
      --storage)
        need_val "$arg" "${args[$((i+1))]:-}"; CT_STORAGE="${args[$((i+1))]}"; i=$((i+1)) ;;
      --bridge)
        need_val "$arg" "${args[$((i+1))]:-}"; CT_BRIDGE="${args[$((i+1))]}"; i=$((i+1)) ;;
      --ip)
        need_val "$arg" "${args[$((i+1))]:-}"; CT_IP="${args[$((i+1))]}"; i=$((i+1)) ;;
      --gateway)
        need_val "$arg" "${args[$((i+1))]:-}"; CT_GATEWAY="${args[$((i+1))]}"; i=$((i+1)) ;;
      *)
        err "Unbekannte Option: $arg"; usage; exit 1 ;;
    esac
    i=$((i+1))
  done
}

validate_args() {
  [[ "$CT_ID" =~ ^$ || "$CT_ID" =~ ^[0-9]+$ ]] || die "CTID muss numerisch sein (erhalten: '$CT_ID')."
  [[ "$CT_CORES" =~ ^[0-9]+$ ]] && (( CT_CORES >= 1 && CT_CORES <= 64 )) || die "CPU-Kerne müssen zwischen 1 und 64 liegen."
  [[ "$CT_MEMORY" =~ ^[0-9]+$ ]] && (( CT_MEMORY >= 512 && CT_MEMORY <= 262144 )) || die "RAM muss zwischen 512 und 262144 MB liegen."
  [[ "$CT_ROOTFS" =~ ^[0-9]+$ ]] && (( CT_ROOTFS >= 8 && CT_ROOTFS <= 4096 )) || die "Disk muss zwischen 8 und 4096 GB liegen."
  [[ "$CT_UNPRIV" == "0" || "$CT_UNPRIV" == "1" ]] || die "UNPRIV muss 0 oder 1 sein."
  [[ "$APP_PORT" =~ ^[0-9]+$ ]] || die "Interner Fehler: ungültiger Port."
}

require_root() {
  [[ ${EUID:-$(id -u)} -eq 0 ]] || die "Bitte als root ausführen (Proxmox-Shell oder sudo -i)."
}

require_pct() {
  command -v pct >/dev/null 2>&1 || die "pct nicht gefunden – läuft das auf einem Proxmox-VE-Host?"
}

# ── Container-/ID-Helfer ────────────────────────────────────────────────────
id_in_use() {
  local id=$1
  pct status "$id" &>/dev/null && return 0
  qm status "$id" &>/dev/null && return 0
  return 1
}

find_ct_id_by_hostname() {
  pct list 2>/dev/null | awk -v n="$CT_HOSTNAME" 'NR>1 { for (i=2; i<=NF; i++) if ($i==n) { print $1; exit } }'
}

find_free_id() {
  local id
  id=$(pvesh get /cluster/nextid --output-format json 2>/dev/null | tr -d '"' || true)
  if ! [[ "$id" =~ ^[0-9]+$ ]]; then id=100; fi
  while id_in_use "$id"; do
    id=$((id+1))
  done
  printf '%s\n' "$id"
}

validate_ctid_for_install() {
  local id=$1
  [[ "$id" =~ ^[0-9]+$ ]] || die "CTID muss numerisch sein."
  (( id >= 100 && id <= 999999999 )) || die "CTID muss zwischen 100 und 999999999 liegen."
  if id_in_use "$id"; then
    die "ID $id ist bereits belegt (Container oder VM). Bitte --id <frei> wählen."
  fi
}

resolve_ct_id_or_die() {
  if [[ -n "$CT_ID" ]]; then
    [[ "$CT_ID" =~ ^[0-9]+$ ]] || die "CT-ID '$CT_ID' ist nicht numerisch."
    pct status "$CT_ID" &>/dev/null || die "Container ${CT_ID} existiert nicht."
  else
    CT_ID=$(find_ct_id_by_hostname || true)
    if [[ -z "$CT_ID" ]]; then
      die "Kein Container mit Hostname '${CT_HOSTNAME}' gefunden.
  Installieren: ${ONE_LINER}"
    fi
  fi
}

container_running() {
  local st
  st=$(pct status "$CT_ID" 2>/dev/null) || return 1
  [[ "$st" == *running* ]]
}

ensure_ct_running() {
  if container_running; then return 0; fi
  warn "Container ${CT_ID} läuft nicht – starte ihn …"
  pct start "$CT_ID" || die "Container ${CT_ID} konnte nicht gestartet werden."
}

wait_for_ct_ip() {
  local id=$1 i ip=""
  for ((i = 1; i <= 90; i++)); do
    ip=$(pct exec "$id" -- ip -4 -o addr show dev eth0 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | head -n1 || true)
    if [[ -z "$ip" ]]; then
      ip=$(pct exec "$id" -- hostname -I 2>/dev/null | awk '{print $1}' || true)
    fi
    [[ -n "$ip" ]] && break
    sleep 1
  done
  [[ -n "$ip" ]] || {
    pct status "$id" 2>&1 || true
    pct exec "$id" -- ip addr 2>&1 || true
    die "Container ${id} hat keine IPv4-Adresse erhalten."
  }
  CT_IP_ADDR="$ip"
  ok "Container-IP: ${ip}"
}

verify_ct_started() {
  CURRENT_STAGE="Container-Start"
  local id=$1 i state=""
  for ((i = 1; i <= 30; i++)); do
    state=$(pct status "$id" 2>/dev/null || true)
    if [[ "$state" == *running* ]]; then
      ok "Container ${id} läuft"
      return 0
    fi
    sleep 1
  done
  die "Container ${id} läuft nach pct create nicht (Status: ${state:-unbekannt}).
  Häufigste Ursache: falsche Template-Architektur. Prüfe: pct config ${id} | grep -E 'rootfs|arch' && pveam list local"
}

verify_ct_dns() {
  CURRENT_STAGE="DNS-Prüfung"
  local id=$1 ok_count=0 tries=0 host_ns="" ns_list=""
  info "Prüfe DNS im Container (3× bestätigt nötig) …"
  while true; do
    if pct exec "$id" -- getent hosts codeload.github.com >/dev/null 2>&1; then
      ok_count=$((ok_count + 1))
      if (( ok_count >= 3 )); then
        ok "DNS im Container funktioniert"
        return 0
      fi
    else
      ok_count=0
    fi
    tries=$((tries + 1))
    if (( tries >= 8 )); then break; fi
    sleep 2
  done

  host_ns=$(grep -h '^nameserver' /etc/resolv.conf 2>/dev/null | awk '{print $2}' | grep -v '^127\.' | head -n1 || true)
  ns_list="1.1.1.1 9.9.9.9"
  if [[ -n "$host_ns" ]]; then ns_list="${host_ns} ${ns_list}"; fi
  warn "DNS im Container gestört – schreibe Fallback-Nameserver (${ns_list})"
  {
    printf 'nameserver %s\n' $ns_list
  } | pct exec "$id" -- tee /etc/resolv.conf >/dev/null
  pct exec "$id" -- bash -c 'mkdir -p /etc/dhcp/dhclient-enter-hooks.d && printf "make_resolv_conf() { :; }\n" > /etc/dhcp/dhclient-enter-hooks.d/no-dns' || true
  if pct exec "$id" -- getent hosts codeload.github.com >/dev/null 2>&1; then
    ok "DNS-Fallback aktiv"
    return 0
  fi
  die "DNS im Container weiterhin ohne Funktion. Prüfe: pct exec ${id} -- cat /etc/resolv.conf"
}

# ── Storage: Thin-Pools zuerst, aber nur mit Reserve ────────────────────────
select_storage() {
  CURRENT_STAGE="Storage-Auswahl"
  local listing=""
  listing=$(pvesm status --content rootdir 2>/dev/null || true)
  [[ -n "$listing" ]] || die "pvesm status --content rootdir lieferte keine Storage-Liste."

  if [[ -n "$CT_STORAGE" ]]; then
    awk 'NR>1 {print $1}' <<< "$listing" | grep -qx "$CT_STORAGE" || die "Storage '${CT_STORAGE}' existiert nicht oder unterstützt kein rootdir."
    warn "Storage '${CT_STORAGE}' explizit vorgegeben – Platz/Reserve bitte selbst geprüft."
    return 0
  fi

  # PVE 9 druckt KiB (Header enthält "KiB"), ältere Versionen Bytes.
  local -a rows=()
  mapfile -t rows < <(LC_ALL=C awk '
    NR==1 { kib = ($0 ~ /KiB/) ? 1 : 0; next }
    $3 != "active" { next }
    {
      total = $4; avail = $(NF-1)
      div = kib ? 1048576 : 1073741824
      printf "%s %s %.1f %.1f\n", $1, $2, total / div, avail / div
    }' <<< "$listing")

  local thin_pick="" thin_avail="" other_pick="" other_avail=""
  local row name type total_gb avail_gb reserve_gb fits
  for row in "${rows[@]}"; do
    read -r name type total_gb avail_gb <<< "$row"
    case "$type" in
      lvmthin|zfspool|btrfs)
        reserve_gb=$(LC_ALL=C awk -v t="$total_gb" 'BEGIN { r = t + 0; r = r * 0.25; if (r < 5) r = 5; printf "%.1f", r }')
        fits=$(LC_ALL=C awk -v a="$avail_gb" -v d="$CT_ROOTFS" -v r="$reserve_gb" \
          'BEGIN { a += 0; d += 0; r += 0; print (a - d >= r) ? "1" : "0" }')
        if [[ "$fits" == "1" && -z "$thin_pick" ]]; then thin_pick="$name"; thin_avail="$avail_gb"; fi
        ;;
      dir|lvm)
        fits=$(LC_ALL=C awk -v a="$avail_gb" -v d="$CT_ROOTFS" 'BEGIN { a += 0; d += 0; print (a >= d) ? "1" : "0" }')
        if [[ "$fits" == "1" && -z "$other_pick" ]]; then other_pick="$name"; other_avail="$avail_gb"; fi
        ;;
    esac
  done

  if [[ -n "$thin_pick" ]]; then
    CT_STORAGE="$thin_pick"
    info "Storage automatisch gewählt: ${CT_STORAGE} (Thin-Pool, ${thin_avail} GB frei)"
  elif [[ -n "$other_pick" ]]; then
    CT_STORAGE="$other_pick"
    info "Storage automatisch gewählt: ${CT_STORAGE} (${other_avail} GB frei)"
    info "Hinweis: Thin-Pool hatte nicht genug Platz/Reserve – daher ${CT_STORAGE}."
  else
    die "Kein Storage hat genug freien Platz für ${CT_ROOTFS} GB (Thin-Pool zusätzlich mit 25 %/min. 5 GB Reserve).
  pvesm status prüfen, aufräumen, kleineres --disk wählen oder STORAGE explizit setzen."
  fi
}

choose_template_storage() {
  local listing=""
  listing=$(pvesm status --content vztmpl 2>/dev/null || true)
  if [[ -z "$listing" ]]; then
    die "Kein Storage mit vztmpl-Unterstützung gefunden (pvesm status --content vztmpl)."
  fi
  if [[ -n "$TEMPLATE_STORAGE" ]]; then
    awk 'NR>1 {print $1}' <<< "$listing" | grep -qx "$TEMPLATE_STORAGE" || die "Template-Storage '${TEMPLATE_STORAGE}' nicht verfügbar."
    TEMPLATE_STORAGE_CHOSEN="$TEMPLATE_STORAGE"
    return 0
  fi
  if awk 'NR>1 {print $1}' <<< "$listing" | grep -qx "local"; then
    TEMPLATE_STORAGE_CHOSEN="local"
  else
    TEMPLATE_STORAGE_CHOSEN=$(awk 'NR>1 {print $1; exit}' <<< "$listing")
  fi
}

host_arch() {
  local m=""
  m=$(dpkg --print-architecture 2>/dev/null || true)
  if [[ -z "$m" ]]; then
    case "$(uname -m)" in
      x86_64) m="amd64" ;;
      aarch64|arm64) m="arm64" ;;
      *) m="amd64" ;;
    esac
  fi
  printf '%s\n' "$m"
}

select_template() {
  CURRENT_STAGE="Template"
  local arch tpl="" candidate
  arch=$(host_arch)
  info "Aktualisiere Template-Liste (pveam update)"
  pveam update >/dev/null 2>&1 || warn "pveam update fehlgeschlagen – nutze vorhandene Liste"

  local available=""
  available=$(pveam available --section system 2>/dev/null || true)
  [[ -n "$available" ]] || die "pveam available lieferte keine Template-Liste."

  # Debian 13 bevorzugt, Debian 12 als Fallback – immer passend zur Host-Architektur.
  for candidate in debian-13 debian-12; do
    tpl=$(LC_ALL=C awk -v p="^${candidate}-standard_" -v a="_${arch}.tar" \
      '$2 ~ p && index($2, a) {print $2}' <<< "$available" | sort -V | tail -n1)
    if [[ -n "$tpl" ]]; then break; fi
  done
  [[ -n "$tpl" ]] || die "Kein Debian-13/12-Standard-Template für Architektur '${arch}' verfügbar."

  choose_template_storage
  info "Lade Template ${tpl} nach ${TEMPLATE_STORAGE_CHOSEN}"
  pveam download "$TEMPLATE_STORAGE_CHOSEN" "$tpl" >/dev/null 2>&1 || true

  TEMPLATE_VOLID=$(pveam list "$TEMPLATE_STORAGE_CHOSEN" 2>/dev/null | LC_ALL=C awk -v b="$tpl" '
    {
      line = $0
      sub(/^.*\//, "", line)
      sub(/[[:space:]].*$/, "", line)
      if (line == b) { print $1; exit }
    }') || true
  [[ -n "$TEMPLATE_VOLID" ]] || die "Template ${tpl} wurde nicht in '${TEMPLATE_STORAGE_CHOSEN}' gefunden (pveam list ${TEMPLATE_STORAGE_CHOSEN})."
  ok "Template: ${TEMPLATE_VOLID}"
}

# ── Interaktion ─────────────────────────────────────────────────────────────
ask_text() {
  local prompt=$1 default=$2 __var=$3 answer=""
  if (( NON_INTERACTIVE )); then
    printf -v "$__var" '%s' "$default"
    return
  fi
  if [[ -n "$default" ]]; then
    read -erp "${prompt} [${default}]: " answer
  else
    read -erp "${prompt}: " answer
  fi
  printf -v "$__var" '%s' "${answer:-$default}"
}

ask_yes_no() {
  local prompt=$1 default=${2:-n} answer=""
  if (( NON_INTERACTIVE )); then
    [[ "$default" == "y" ]]
    return
  fi
  read -r -p "${prompt} [j/N]: " answer
  answer=${answer:-$default}
  [[ "$answer" =~ ^[jJyY]$ ]]
}

gen_password() {
  openssl rand -hex 12 2>/dev/null || printf '%s%s' "$(date +%s%N)" "$RANDOM" | sha256sum | cut -c1-24
}

# Admin-/Root-Passwort verdeckt abfragen; leer = automatisch generieren.
ask_password() {
  local prompt=$1 __var=$2 p1="" p2=""
  if (( NON_INTERACTIVE )); then
    return 0
  fi
  while true; do
    read -rsp "${prompt} (leer = automatisch generieren): " p1; echo
    if [[ -z "$p1" ]]; then
      printf -v "$__var" ''
      return 0
    fi
    if ((${#p1} < 12)); then
      warn "Mindestens 12 Zeichen."
      continue
    fi
    read -rsp "Passwort wiederholen: " p2; echo
    if [[ "$p1" == "$p2" ]]; then
      printf -v "$__var" '%s' "$p1"
      return 0
    fi
    warn "Passwörter stimmen nicht überein."
  done
}

prompt_install_options() {
  if (( NON_INTERACTIVE )); then return 0; fi
  local input=""
  if [[ -z "$CT_ID" ]]; then CT_ID=$(find_free_id); fi
  ask_text "Container-ID" "$CT_ID" input
  while ! [[ "$input" =~ ^[0-9]+$ && "$input" -ge 100 && "$input" -le 999999999 ]] || id_in_use "$input"; do
    warn "ID ungültig oder belegt – bitte andere Container-ID wählen."
    ask_text "Container-ID" "$CT_ID" input
  done
  CT_ID="$input"

  ask_text "CPU-Kerne" "$CT_CORES" CT_CORES
  ask_text "RAM in MB" "$CT_MEMORY" CT_MEMORY
  ask_text "Disk in GB" "$CT_ROOTFS" CT_ROOTFS

  if ask_yes_no "Unprivileged Container (empfohlen)?" y; then
    CT_UNPRIV=1
  else
    CT_UNPRIV=0
    warn "Privileged Container: mehr Rechte im Host-Kernel. Nur wenn die App es zwingend braucht."
  fi

  ask_text "Statische IP (CIDR, leer = DHCP)" "$CT_IP" CT_IP
  if [[ -n "$CT_IP" ]]; then
    ask_text "Gateway" "${CT_GATEWAY:-}" CT_GATEWAY
  fi
  ask_password "Root-Passwort für Container ${CT_ID}" CT_PASSWORD
  [[ -n "$CT_PASSWORD" ]] || CT_PASSWORD=$(gen_password)

  ask_password "Admin-Passwort für ${APP_NAME} (mind. 12 Zeichen, änderbar in der App)" APP_PASSWORD
  if [[ -z "$APP_PASSWORD" ]]; then
    APP_PASSWORD=$(gen_password)
    warn "Kein Admin-Passwort angegeben – Zufallspasswort generiert (wird in der Zusammenfassung angezeigt)."
  fi
}

# ── Container erstellen ─────────────────────────────────────────────────────
create_container() {
  CURRENT_STAGE="Container-Erstellung"
  local net="name=eth0,bridge=${CT_BRIDGE}"
  if [[ -n "$CT_IP" ]]; then
    net+=",ip=${CT_IP}"
    [[ -n "$CT_GATEWAY" ]] && net+=",gw=${CT_GATEWAY}"
  else
    net+=",ip=dhcp"
  fi

  local -a args=(
    "$CT_ID" "$TEMPLATE_VOLID"
    --hostname "$CT_HOSTNAME"
    --cores "$CT_CORES"
    --memory "$CT_MEMORY"
    --swap "$CT_SWAP"
    --rootfs "${CT_STORAGE}:${CT_ROOTFS}"
    --net0 "$net"
    --unprivileged "$CT_UNPRIV"
    --features "nesting=1,keyctl=1"
    --onboot 1
    --start 1
    --description "BrauKlar - brewery and beer tax records (${REPO_OWNER}/${REPO_NAME})"
  )
  [[ -n "$CT_PASSWORD" ]] && args+=(--password "$CT_PASSWORD")

  info "Erstelle Container ${CT_ID}: ${CT_CORES} vCPU, ${CT_MEMORY} MB RAM, ${CT_ROOTFS} GB Disk auf ${CT_STORAGE}, unprivileged=${CT_UNPRIV}"
  if ! pct create "${args[@]}"; then
    if pct status "$CT_ID" &>/dev/null; then
      pct destroy "$CT_ID" --purge >/dev/null 2>&1 || true
    fi
    die "pct create ${CT_ID} fehlgeschlagen."
  fi
  # PVE 9 setzt onboot nicht immer zuverlässig aus --onboot → explizit setzen und prüfen.
  pct set "$CT_ID" --onboot 1 >/dev/null
  ok "Container ${CT_ID} erstellt und gestartet"
}

# ── In-Container-Setup (idempotent, safe für Update & Re-Run) ───────────────
write_inner_script() {
  cat > "$TMP_DIR/setup-inner.sh" <<'INNEREOF'
#!/usr/bin/env bash
# =============================================================================
# BrauKlar – In-Container-Setup (idempotent, safe für Update & Re-Run)
# Variablen via env: PORT, HOST_DNS, SOURCE_TARBALL_URL, TZ_NAME, ADMIN_USERNAME,
#                    SET_ADMIN_PASSWORD (1 = Admin-Passwort wird von stdin gelesen)
# Daten liegen in PostgreSQL und bleiben bei --update erhalten.
# =============================================================================
set -Eeuo pipefail
export DEBIAN_FRONTEND=noninteractive
# C.UTF-8 statt C: PostgreSQL (initdb) muss die Datenbank in UTF8 anlegen.
export LC_ALL=C.UTF-8
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
trap 'echo "✘ Setup-Fehler: exit $? in Zeile $LINENO: $BASH_COMMAND" >&2' ERR

: "${PORT:?PORT fehlt (env)}"
: "${SOURCE_TARBALL_URL:?SOURCE_TARBALL_URL fehlt (env)}"
: "${HOST_DNS:=1.1.1.1}"
: "${TZ_NAME:=Europe/Berlin}"
: "${ADMIN_USERNAME:=admin}"
: "${SET_ADMIN_PASSWORD:=0}"

err()  { echo "✘ $1" >&2; }
die()  { err "$1"; exit 1; }
apt_get() { apt-get "$@" || apt-get -o APT::Sandbox::User=root "$@"; }

ADMIN_PASSWORD=""
if [[ "$SET_ADMIN_PASSWORD" == "1" ]]; then
  IFS= read -r ADMIN_PASSWORD || true
  [[ -n "$ADMIN_PASSWORD" ]] || die "Kein Admin-Passwort auf stdin erhalten."
fi

echo ">>> Pakete installieren (python3-venv, postgresql, curl, ca-certificates) ..."
apt_ok=0
for attempt in 1 2 3 4 5; do
  if apt_get update -qq \
    && apt_get install -y -qq --no-install-recommends \
         python3 python3-venv postgresql curl ca-certificates tzdata openssl >/dev/null; then
    apt_ok=1
    break
  fi
  echo "apt-Versuch ${attempt} fehlgeschlagen (evtl. Lock) – warte 10 s" >&2
  sleep 10
done
[[ "$apt_ok" -eq 1 ]] || die "Paketinstallation nach 5 Versuchen fehlgeschlagen."
apt-get check >/dev/null

echo ">>> Zeitzone setzen (${TZ_NAME}) ..."
if command -v timedatectl >/dev/null 2>&1; then
  timedatectl set-timezone "$TZ_NAME" >/dev/null 2>&1 || true
else
  ln -sf "/usr/share/zoneinfo/${TZ_NAME}" /etc/localtime 2>/dev/null || true
fi

echo ">>> DNS prüfen/festschreiben ..."
if ! getent hosts codeload.github.com >/dev/null 2>&1; then
  mkdir -p /etc/dhcp/dhclient-enter-hooks.d
  printf 'make_resolv_conf() { :; }\n' > /etc/dhcp/dhclient-enter-hooks.d/no-dns
  printf 'nameserver %s\nnameserver 1.1.1.1\nnameserver 9.9.9.9\n' "$HOST_DNS" > /etc/resolv.conf
fi

echo ">>> BrauKlar-Quellcode von GitHub laden ..."
if ! curl -fSL --retry 3 "$SOURCE_TARBALL_URL" -o /tmp/brauklar.tar.gz; then
  die "Download fehlgeschlagen: ${SOURCE_TARBALL_URL}
  Ursachen: DNS, Firewall oder fehlendes Repo/Release."
fi
rm -rf /tmp/bk-src && mkdir -p /tmp/bk-src
tar -xzf /tmp/brauklar.tar.gz -C /tmp/bk-src --strip-components=1 || die "Tarball konnte nicht entpackt werden."
for f in app/backend/manage.py app/backend/requirements.txt app/frontend/dist/index.html deploy/brauklar.service; do
  [[ -f "/tmp/bk-src/$f" ]] || die "Unerwartete Repo-Struktur: $f fehlt im Tarball."
done

echo ">>> Quellcode kopieren (Daten bleiben in PostgreSQL erhalten) ..."
rm -rf /opt/brauklar/backend /opt/brauklar/frontend
mkdir -p /opt/brauklar/backend /opt/brauklar/frontend/dist
cp -a /tmp/bk-src/app/backend/. /opt/brauklar/backend/
cp -a /tmp/bk-src/app/frontend/dist/. /opt/brauklar/frontend/dist/
cp /tmp/bk-src/deploy/brauklar.service /etc/systemd/system/brauklar.service
chmod 0644 /etc/systemd/system/brauklar.service

echo ">>> Python-Umgebung anlegen + Abhängigkeiten installieren ..."
if [[ ! -x /opt/brauklar/.venv/bin/python ]]; then
  python3 -m venv /opt/brauklar/.venv
fi
/opt/brauklar/.venv/bin/pip install --quiet --disable-pip-version-check --upgrade pip
/opt/brauklar/.venv/bin/pip install --quiet --disable-pip-version-check -r /opt/brauklar/backend/requirements.txt
if ! /opt/brauklar/.venv/bin/python -c 'import django, rest_framework, psycopg, gunicorn, whitenoise, reportlab, qrcode' 2>/dev/null; then
  die "Python-Abhängigkeiten konnten nicht importiert werden."
fi

echo ">>> Systemuser anlegen ..."
if ! id -u brauklar >/dev/null 2>&1; then
  useradd --system --home-dir /opt/brauklar --no-create-home --shell /usr/sbin/nologin brauklar
fi

echo ">>> Umgebungsdatei (Secrets bleiben bei Update erhalten) ..."
ENV_FILE=/opt/brauklar/.env
get_env() { awk -F= -v k="$1" '$1==k { sub(/^[^=]*=/, ""); print; exit }' "$ENV_FILE" 2>/dev/null || true; }
DJANGO_SECRET_KEY=""; POSTGRES_PASSWORD=""; BRAUKLAR_SECURE_COOKIES=""
if [[ -f "$ENV_FILE" ]]; then
  DJANGO_SECRET_KEY="$(get_env DJANGO_SECRET_KEY)"
  POSTGRES_PASSWORD="$(get_env POSTGRES_PASSWORD)"
  BRAUKLAR_SECURE_COOKIES="$(get_env BRAUKLAR_SECURE_COOKIES)"
fi
[[ -n "$DJANGO_SECRET_KEY" ]] || DJANGO_SECRET_KEY="$(openssl rand -hex 40)"
[[ -n "$POSTGRES_PASSWORD" ]] || POSTGRES_PASSWORD="$(openssl rand -hex 24)"
[[ -n "$BRAUKLAR_SECURE_COOKIES" ]] || BRAUKLAR_SECURE_COOKIES="0"
umask 027
cat > "$ENV_FILE" <<ENVEOF
DJANGO_SECRET_KEY=${DJANGO_SECRET_KEY}
DJANGO_DEBUG=0
DJANGO_ALLOWED_HOSTS=*
POSTGRES_DB=brauklar
POSTGRES_USER=brauklar
POSTGRES_PASSWORD=${POSTGRES_PASSWORD}
POSTGRES_HOST=127.0.0.1
POSTGRES_PORT=5432
BRAUKLAR_FRONTEND_DIST=/opt/brauklar/frontend/dist
BRAUKLAR_SECURE_COOKIES=${BRAUKLAR_SECURE_COOKIES}
TZ=${TZ_NAME}
PYTHONUNBUFFERED=1
PYTHONDONTWRITEBYTECODE=1
ENVEOF
chown root:brauklar "$ENV_FILE"
chmod 640 "$ENV_FILE"

echo ">>> PostgreSQL starten, Rolle und Datenbank sicherstellen ..."
systemctl enable postgresql >/dev/null 2>&1 || true
systemctl start postgresql || die "PostgreSQL konnte nicht gestartet werden."
pg_ok=0
for _ in $(seq 1 60); do
  if runuser -u postgres -- pg_isready -q; then pg_ok=1; break; fi
  sleep 1
done
[[ "$pg_ok" -eq 1 ]] || die "PostgreSQL ist nach 60 s nicht bereit."

echo ">>> PostgreSQL-Zeichensatz prüfen (UTF8) ..."
PG_VER=$(ls /etc/postgresql 2>/dev/null | sort -V | tail -n1 || true)
TEMPLATE_ENC=""
if [[ -n "$PG_VER" ]]; then
  TEMPLATE_ENC=$(runuser -u postgres -- psql -Atqc "SELECT pg_encoding_to_char(encoding) FROM pg_database WHERE datname = 'template1'" 2>/dev/null || true)
fi
if [[ -n "$TEMPLATE_ENC" && "$TEMPLATE_ENC" != "UTF8" ]]; then
  DB_EXISTS=$(runuser -u postgres -- psql -Atqc "SELECT 1 FROM pg_database WHERE datname = 'brauklar'" 2>/dev/null || true)
  if [[ -z "$DB_EXISTS" ]]; then
    echo "    Cluster ${PG_VER}/main hat ${TEMPLATE_ENC} – initialisiere mit C.UTF-8/UTF8 neu ..."
    pg_dropcluster --stop "$PG_VER" main >/dev/null 2>&1 || true
    pg_createcluster "$PG_VER" main --locale=C.UTF-8 --start >/dev/null
    pg_ok=0
    for _ in $(seq 1 60); do
      if runuser -u postgres -- pg_isready -q; then pg_ok=1; break; fi
      sleep 1
    done
    [[ "$pg_ok" -eq 1 ]] || die "PostgreSQL nach Neuinitialisierung nicht bereit."
  else
    echo "    WARNUNG: Cluster-Kodierung ${TEMPLATE_ENC}; bestehende Datenbank brauklar bleibt unverändert." >&2
  fi
fi

runuser -u postgres -- psql -v ON_ERROR_STOP=1 -q >/dev/null <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'brauklar') THEN
    CREATE ROLE brauklar LOGIN PASSWORD '${POSTGRES_PASSWORD}';
  ELSE
    ALTER ROLE brauklar WITH LOGIN PASSWORD '${POSTGRES_PASSWORD}';
  END IF;
END
\$\$;
SELECT 'CREATE DATABASE brauklar OWNER brauklar ENCODING ''UTF8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'brauklar')\gexec
GRANT ALL PRIVILEGES ON DATABASE brauklar TO brauklar;
SQL

echo ">>> Datenbank migrieren und Systemcheck ..."
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a
cd /opt/brauklar/backend
/opt/brauklar/.venv/bin/python manage.py migrate --noinput >/dev/null || die "Datenbank-Migration fehlgeschlagen."
/opt/brauklar/.venv/bin/python manage.py check >/dev/null || die "Django-Systemcheck fehlgeschlagen."

echo ">>> Admin-Konto ..."
if [[ "$SET_ADMIN_PASSWORD" == "1" ]]; then
  printf '%s\n' "$ADMIN_PASSWORD" | /opt/brauklar/.venv/bin/python manage.py create_admin --username "$ADMIN_USERNAME" --password-stdin --if-missing \
    || die "Admin-Konto konnte nicht angelegt werden."
else
  if ! /opt/brauklar/.venv/bin/python manage.py shell -c "from django.contrib.auth import get_user_model; import sys; sys.exit(0 if get_user_model().objects.exists() else 1)" >/dev/null 2>&1; then
    echo "WARNUNG: Kein Admin-Benutzer vorhanden – bitte Update mit APP_PASSWORD erneut ausführen." >&2
  fi
fi

echo ">>> Dateirechte setzen ..."
chown -R root:root /opt/brauklar/backend /opt/brauklar/frontend /opt/brauklar/.venv
chmod -R a+rX /opt/brauklar/backend /opt/brauklar/frontend /opt/brauklar/.venv
chown root:brauklar "$ENV_FILE"
chmod 640 "$ENV_FILE"

echo ">>> Service aktivieren + starten ..."
systemctl daemon-reload
systemctl enable brauklar >/dev/null 2>&1 || true
systemctl restart brauklar

echo ">>> Healthcheck im Container (Port ${PORT}) ..."
PORT_OK=0
for _ in $(seq 1 90); do
  if curl -fsS --max-time 2 "http://127.0.0.1:${PORT}/health" >/dev/null 2>&1; then PORT_OK=1; break; fi
  sleep 1
done
if [[ "$PORT_OK" -ne 1 ]]; then
  systemctl status brauklar --no-pager -l 2>/dev/null || true
  journalctl -u brauklar -n 60 --no-pager 2>/dev/null || true
  die "brauklar antwortet nicht auf Port ${PORT}. Debug: journalctl -u brauklar -e"
fi
echo ">>> Healthcheck OK (HTTP 200 auf /health)."

APP_VER=$(sed -n 's/^__version__ = "\(.*\)"/\1/p' /opt/brauklar/backend/brauklar/__init__.py 2>/dev/null | head -n1)
echo "${APP_VER:-1.0.0}" > /opt/brauklar/.version
rm -rf /tmp/bk-src /tmp/brauklar.tar.gz
echo ">>> Setup abgeschlossen."
INNEREOF
}

run_inner_setup() {
  CURRENT_STAGE="App-Installation"
  local ct_id=$1 set_admin_password=$2 host_dns=""
  header "⚙️  Installiere BrauKlar im Container ${ct_id}"
  host_dns=$(grep -h '^nameserver' /etc/resolv.conf 2>/dev/null | awk '{print $2}' | grep -v '^127\.' | head -n1 || true)
  [[ -n "$host_dns" ]] || host_dns="1.1.1.1"
  write_inner_script
  pct push "$ct_id" "$TMP_DIR/setup-inner.sh" /root/setup-inner.sh

  if [[ "$set_admin_password" == "1" ]]; then
    # Passwort nur über stdin – erscheint nicht in ps oder Logs.
    printf '%s' "$APP_PASSWORD" | pct exec "$ct_id" -- env \
      PORT="$APP_PORT" HOST_DNS="$host_dns" SOURCE_TARBALL_URL="$SOURCE_TARBALL_URL" TZ_NAME="$TZ_NAME" \
      SET_ADMIN_PASSWORD=1 ADMIN_USERNAME=admin \
      bash -c 'set -o pipefail; bash /root/setup-inner.sh 2>&1 | tee /var/log/brauklar-setup.log'
  else
    pct exec "$ct_id" -- env \
      PORT="$APP_PORT" HOST_DNS="$host_dns" SOURCE_TARBALL_URL="$SOURCE_TARBALL_URL" TZ_NAME="$TZ_NAME" \
      SET_ADMIN_PASSWORD=0 ADMIN_USERNAME=admin \
      bash -c 'set -o pipefail; bash /root/setup-inner.sh 2>&1 | tee /var/log/brauklar-setup.log' </dev/null
  fi
}

# ── Verifikation ────────────────────────────────────────────────────────────
http_login_check() {
  local ip=$1 port=$2 tmp cj csrf esc login_body me_body
  tmp=$(mktemp -d)
  cj="$tmp/cookies.txt"
  if ! curl -fsS --max-time 10 -c "$cj" -o /dev/null "http://${ip}:${port}/api/auth/me/"; then
    rm -rf "$tmp"; return 1
  fi
  csrf=$(awk '$6=="csrftoken" {print $7}' "$cj" | tail -n1 || true)
  esc=${APP_PASSWORD//\\/\\\\}
  esc=${esc//\"/\\\"}
  if ! printf '{"username":"admin","password":"%s"}' "$esc" | curl -fsS --max-time 10 -b "$cj" -c "$cj" \
      -H 'Content-Type: application/json' -H "X-CSRFToken: ${csrf}" --data-binary @- \
      -o "$tmp/login.json" "http://${ip}:${port}/api/auth/login/"; then
    rm -rf "$tmp"; return 1
  fi
  login_body=$(cat "$tmp/login.json" 2>/dev/null || true)
  me_body=$(curl -fsS --max-time 10 -b "$cj" "http://${ip}:${port}/api/auth/me/" 2>/dev/null || true)
  rm -rf "$tmp"
  [[ "$login_body" == *'"authenticated":true'* && "$me_body" == *'"authenticated":true'* ]]
}

verify_installation() {
  CURRENT_STAGE="Verifikation"
  local all_ok=1 i active=0 http_ok=0

  for ((i = 1; i <= 30; i++)); do
    if pct exec "$CT_ID" -- systemctl is-active --quiet "$SERVICE_NAME" 2>/dev/null; then active=1; break; fi
    sleep 2
  done
  if (( active )); then ok "Service ${SERVICE_NAME} ist aktiv"; else err "Service ${SERVICE_NAME} ist NICHT aktiv"; all_ok=0; fi

  for ((i = 1; i <= 45; i++)); do
    if curl -fsSL --max-time 10 "http://${CT_IP_ADDR}:${APP_PORT}/health" >/dev/null 2>&1; then http_ok=1; break; fi
    sleep 2
  done
  if (( http_ok )); then ok "Web-UI antwortet unter http://${CT_IP_ADDR}:${APP_PORT}/"; else err "Web-UI antwortet nach 90 s nicht auf Port ${APP_PORT}"; all_ok=0; fi

  if [[ -n "$APP_PASSWORD" ]]; then
    if http_login_check "$CT_IP_ADDR" "$APP_PORT"; then
      ok "Login mit Admin-Passwort funktioniert"
    else
      err "Login mit Admin-Passwort fehlgeschlagen"; all_ok=0
    fi
  fi

  if (( !all_ok )); then
    info "---- Diagnose ----"
    pct exec "$CT_ID" -- systemctl status "$SERVICE_NAME" --no-pager -l || true
    pct exec "$CT_ID" -- journalctl -u "$SERVICE_NAME" -n 100 --no-pager || true
    pct exec "$CT_ID" -- ss -ltnp 2>/dev/null || true
    die "Installation unvollständig – siehe Ausgabe oben."
  fi
}

print_summary() {
  printf '\n'
  ok "${APP_NAME} wurde erfolgreich installiert."
  printf '  URL       : %shttp://%s:%s%s\n' "$GN" "$CT_IP_ADDR" "$APP_PORT" "$CL"
  printf '  Hostname  : %s\n' "$CT_HOSTNAME"
  printf '  CTID      : %s\n' "$CT_ID"
  local rootfs storage_info disk_info
  rootfs=$(pct config "$CT_ID" 2>/dev/null | LC_ALL=C awk -F': ' '/^rootfs/ {print $2; exit}' || true)
  storage_info="${CT_STORAGE:-}"
  [[ -z "$storage_info" && -n "$rootfs" ]] && storage_info="${rootfs%%:*}"
  disk_info=$(printf '%s\n' "$rootfs" | sed -n 's/.*size=\([^,]*\).*/\1/p')
  [[ -n "$disk_info" ]] || disk_info="${CT_ROOTFS}G"
  printf '  Ressourcen: %s vCPU, %s MB RAM, %s Disk' "$CT_CORES" "$CT_MEMORY" "$disk_info"
  [[ -n "$storage_info" ]] && printf ' (%s)' "$storage_info"
  printf '\n'
  if [[ -n "$CT_PASSWORD" ]]; then
    printf '  Root-PW   : %s (einmalig angezeigt – bitte sicher speichern/ändern)\n' "$CT_PASSWORD"
  fi
  if [[ -n "$APP_PASSWORD" ]]; then
    printf '  Admin-PW  : %s (Benutzer: admin – einmalig angezeigt; in der App unter Einstellungen änderbar)\n' "$APP_PASSWORD"
  fi
  printf '  Update    : CTID=%s bash -c "$(wget --no-cache --no-cookies -qLO - %s)" -- --update\n' "$CT_ID" "$RAW_URL"
  printf '  Status    : CTID=%s bash -c "$(wget --no-cache --no-cookies -qLO - %s)" -- --status\n' "$CT_ID" "$RAW_URL"
  printf '  Entfernen : CTID=%s bash -c "$(wget --no-cache --no-cookies -qLO - %s)" -- --uninstall --yes\n' "$CT_ID" "$RAW_URL"
  printf '  Konsole   : pct enter %s\n' "$CT_ID"
}

get_installed_version() {
  pct exec "$1" -- sh -c 'cat /opt/brauklar/.version 2>/dev/null' 2>/dev/null | tr -d '\r' || true
}

# ── Aktionen ────────────────────────────────────────────────────────────────
do_install() {
  require_root
  require_pct
  validate_args
  prompt_install_options
  [[ -n "$CT_ID" ]] || CT_ID=$(find_free_id)
  validate_args
  validate_ctid_for_install "$CT_ID"
  [[ -n "$CT_PASSWORD" ]] || CT_PASSWORD=$(gen_password)
  [[ -n "$APP_PASSWORD" ]] || { APP_PASSWORD=$(gen_password); warn "Kein Admin-Passwort angegeben – Zufallspasswort generiert (wird in der Zusammenfassung angezeigt)."; }

  select_storage
  select_template
  create_container
  verify_ct_started "$CT_ID"
  wait_for_ct_ip "$CT_ID"
  verify_ct_dns "$CT_ID"
  run_inner_setup "$CT_ID" 1
  verify_installation
  print_summary
}

do_update() {
  require_root
  require_pct
  CURRENT_STAGE="Update"
  resolve_ct_id_or_die
  ensure_ct_running
  wait_for_ct_ip "$CT_ID"
  # Admin-Passwort wird beim Update nicht zurückgesetzt (SET_ADMIN_PASSWORD=0).
  APP_PASSWORD=""
  run_inner_setup "$CT_ID" 0
  verify_installation
  msg_update_ok
  print_summary
}

msg_update_ok() {
  ok "Update abgeschlossen – Daten und Admin-Passwort bleiben erhalten."
}

do_status() {
  require_root
  require_pct
  CURRENT_STAGE="Status"
  resolve_ct_id_or_die
  local state="stopped" ip="" svc="inactive" http_code="000" version=""
  container_running && state="running"
  if [[ "$state" == "running" ]]; then
    if pct exec "$CT_ID" -- systemctl is-active --quiet "$SERVICE_NAME" 2>/dev/null; then svc="active"; fi
    ip=$(pct exec "$CT_ID" -- hostname -I 2>/dev/null | tr ' ' '\n' | sed -n '1p' || true)
    version=$(get_installed_version "$CT_ID")
    if [[ -n "$ip" ]]; then
      http_code=$(curl -sSL -o /dev/null -w '%{http_code}' --max-time 10 "http://${ip}:${APP_PORT}/health" 2>/dev/null || true)
      [[ -n "$http_code" ]] || http_code="000"
    fi
  fi
  printf '  Container : %s (%s)\n' "$CT_ID" "$CT_HOSTNAME"
  printf '  Zustand   : %s\n' "$state"
  printf '  Service   : %s (%s)\n' "$svc" "$SERVICE_NAME"
  printf '  IP        : %s\n' "${ip:-<keine>}"
  printf '  Version   : %s\n' "${version:-<unbekannt>}"
  printf '  HTTP      : %s -> http://%s:%s/health\n' "$http_code" "${ip:-<ip>}" "$APP_PORT"
  [[ "$state" == "running" && "$svc" == "active" ]] || exit 1
}

do_uninstall() {
  require_root
  require_pct
  CURRENT_STAGE="Uninstall"
  resolve_ct_id_or_die
  if [[ "$ASSUME_YES" != "true" ]]; then
    if (( NON_INTERACTIVE )); then
      die "Uninstall im non-interactive Modus benötigt --yes."
    fi
    if ! ask_yes_no "Container ${CT_ID} (${APP_NAME}) inkl. Daten wirklich löschen?" n; then
      info "Abgebrochen."
      exit 0
    fi
  fi
  if container_running; then
    if ! pct stop "$CT_ID"; then
      warn "pct stop ${CT_ID} fehlgeschlagen – versuche Destroy mit --forceStop."
      pct destroy "$CT_ID" --purge --forceStop || true
    fi
  fi
  pct destroy "$CT_ID" --purge
  ok "Container ${CT_ID} (${APP_NAME}) entfernt. Eigene Backups/Snapshots bitte separat löschen."
}

main() {
  parse_args "$@"
  if [[ "$UPDATE" == "true" ]]; then do_update; exit 0; fi
  if [[ "$STATUS_CHECK" == "true" ]]; then do_status; exit 0; fi
  if [[ "$UNINSTALL" == "true" ]]; then do_uninstall; exit 0; fi

  require_root
  require_pct
  validate_args

  # Idempotenz: existierender Container → Update anbieten.
  if [[ -n "$CT_ID" ]]; then
    if pct status "$CT_ID" &>/dev/null; then
      warn "Container ${CT_ID} existiert bereits."
      if ask_yes_no "Update von ${APP_NAME} in ${CT_ID} durchführen? (Daten bleiben erhalten)" y; then
        do_update
        exit 0
      fi
      info "Kein Update gewünscht – beende."
      exit 0
    fi
  else
    local existing
    existing=$(find_ct_id_by_hostname || true)
    if [[ -n "$existing" ]]; then
      CT_ID="$existing"
      warn "Container ${CT_ID} (${CT_HOSTNAME}) existiert bereits."
      if ask_yes_no "Update von ${APP_NAME} in ${CT_ID} durchführen? (Daten bleiben erhalten)" y; then
        do_update
        exit 0
      fi
      info "Kein Update gewünscht – beende."
      exit 0
    fi
  fi

  do_install
}

main "$@"

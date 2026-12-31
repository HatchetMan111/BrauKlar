#!/usr/bin/env bash
# =============================================================================
#  BrauKlar – Mock-PVE-Harness (testet den Installer ohne Proxmox-Host)
#  Aufruf:  bash harness/run.sh [install/brauklar.sh]
# =============================================================================
set -Eeuo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
SCRIPT="${1:-$ROOT/install/brauklar.sh}"
[[ -f "$SCRIPT" ]] || { echo "Installer nicht gefunden: $SCRIPT" >&2; exit 1; }
APP_SLUG="brauklar"

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
BIN="$TMP/bin"; STATE="$TMP/state"; mkdir -p "$BIN" "$STATE"
export MOCK_STATE="$STATE"

# ── Mocks ───────────────────────────────────────────────────────────────────
cat > "$BIN/pct" <<'MOCK'
#!/usr/bin/env bash
STATE="${MOCK_STATE:?}"
cmd="${1:-}"; shift || true
case "$cmd" in
  list)
    echo "VMID       Status     Lock         Name"
    for f in "$STATE"/ct-*; do
      [[ -e "$f" ]] || continue
      id="${f##*/ct-}"
      [[ "$id" =~ ^[0-9]+$ ]] || continue
      name="app"
      [[ -f "$STATE/ct-${id}-hostname" ]] && name="$(cat "$STATE/ct-${id}-hostname")"
      echo "${id}        running                 ${name}"
    done ;;
  status)
    id="${1:-}"
    if [[ "$id" =~ ^[0-9]+$ && -f "$STATE/ct-$id" ]]; then echo "status: running"; exit 0; fi
    echo "Configuration file 'nodes/pve/lxc/$id.conf' does not exist" >&2; exit 1 ;;
  create)
    id="$1"; shift
    printf '%s\n' "$*" > "$STATE/ct-$id-create.log"
    hostname="app"; prev=""
    for a in "$@"; do
      if [[ "$prev" == "--hostname" ]]; then hostname="$a"; fi
      prev="$a"
    done
    echo "$hostname" > "$STATE/ct-${id}-hostname"
    touch "$STATE/ct-$id"
    exit 0 ;;
  set) echo "set $*" >> "$STATE/set.log"; exit 0 ;;
  push) echo "push $*" >> "$STATE/push.log"; exit 0 ;;
  stop) echo "stop $*" >> "$STATE/stop.log"; exit 0 ;;
  destroy) echo "destroy $*" >> "$STATE/destroy.log"; rm -f "$STATE/ct-${1:-}" "$STATE/ct-${1:-}-hostname"; exit 0 ;;
  config)
    id="${1:-}"
    hostname="app"; [[ -f "$STATE/ct-${id}-hostname" ]] && hostname="$(cat "$STATE/ct-${id}-hostname")"
    storage="local"
    if [[ -f "$STATE/ct-${id}-create.log" ]]; then
      storage=$(sed -n 's/.*--rootfs \([^: ]*\):.*/\1/p' "$STATE/ct-${id}-create.log" | head -n1)
      [[ -n "$storage" ]] || storage="local"
    fi
    echo "hostname: $hostname"
    echo "onboot: 1"
    echo "unprivileged: 1"
    echo "rootfs: ${storage}:vm-${id}-disk-0,size=20G"
    exit 0 ;;
  exec)
    id="${1:-}"; shift || true; [[ "${1:-}" == "--" ]] && shift
    echo "exec $*" >> "$STATE/exec.log"
    if [[ "$*" == *"ip -4 -o addr"* ]]; then
      echo "2: eth0    inet 10.120.1.99/24 scope global eth0"
      exit 0
    fi
    if [[ "$*" == *"hostname -I"* ]]; then echo "10.120.1.99"; exit 0; fi
    if [[ "$*" == *"/opt/brauklar/.version"* ]]; then echo "1.0.0"; exit 0; fi
    if [[ "$*" == *"systemctl is-active"* ]]; then exit 0; fi
    if [[ "$*" == *"getent hosts"* ]]; then exit 0; fi
    if [[ ! -t 0 ]]; then cat >/dev/null 2>&1 || true; fi
    exit 0 ;;
  *) exit 0 ;;
esac
MOCK

cat > "$BIN/pvesm" <<'MOCK'
#!/usr/bin/env bash
content="rootdir"
prev=""
for a in "$@"; do [[ "$prev" == "--content" ]] && content="$a"; prev="$a"; done
if [[ "$content" == "vztmpl" ]]; then
  echo "Name             Type     Status     Total (KiB)      Used (KiB) Available (KiB)        %"
  echo "local             dir     active        71126168        40547060        26920356   57.01%"
  echo "templates         dir     active        71126168        40547060        26920356   57.01%"
  exit 0
fi
echo "Name             Type     Status     Total (KiB)      Used (KiB) Available (KiB)        %"
case "${MOCK_PVESM:-host}" in
  thin)
    echo "local             dir     active        71126168        43867428        23599988   61.68%"
    echo "local-lvm     lvmthin     active       165195776        20000000       145195776   12.00%" ;;
  full)
    echo "local             dir     active        71126168        70000000         1126168   98.42%"
    echo "local-lvm     lvmthin     active       165195776       164000000         1195776   99.28%" ;;
  *)
    echo "local             dir     active        71126168        40547060        26920356   57.01%"
    echo "local-lvm     lvmthin     active       165195776       132206179        32989596   80.03%" ;;
esac
MOCK

cat > "$BIN/pveam" <<'MOCK'
#!/usr/bin/env bash
case "${1:-}" in
  available)
    echo "system          debian-12-standard_12.12-1_amd64.tar.zst"
    echo "system          debian-13-standard_13.6-1_amd64.tar.zst"
    echo "system          debian-13-standard_13.6-1_arm64.tar.zst" ;;
  list)
    echo "NAME                                                         SIZE"
    echo 'local:vztmpl/debian-13-standard_13.6-1_amd64.tar.zst     118.00MB'
    echo 'local:vztmpl/debian-12-standard_12.12-1_amd64.tar.zst     116.00MB' ;;
  download) exit 0 ;;
  *) exit 0 ;;
esac
MOCK

cat > "$BIN/pvesh" <<'MOCK'
#!/usr/bin/env bash
if [[ "${1:-} ${2:-}" == "get /cluster/nextid" ]]; then
  if [[ -n "${MOCK_NEXTID:-}" ]]; then echo "\"${MOCK_NEXTID}\""; else echo '"125"'; fi
fi
exit 0
MOCK

cat > "$BIN/qm" <<'MOCK'
#!/usr/bin/env bash
if [[ "${1:-}" == "status" && -n "${MOCK_VM_ID:-}" && "${2:-}" == "${MOCK_VM_ID}" ]]; then
  echo "status: running"; exit 0
fi
exit 1
MOCK

cat > "$BIN/curl" <<'MOCK'
#!/usr/bin/env bash
out_file=""; cookie_out=""; write_fmt=""; url=""; data_stdin=0
args=("$@"); i=0
while (( i < ${#args[@]} )); do
  a="${args[$i]}"
  case "$a" in
    -c) i=$((i+1)); cookie_out="${args[$i]:-}" ;;
    -b) i=$((i+1)) ;;
    -o) i=$((i+1)); out_file="${args[$i]:-}" ;;
    -w) i=$((i+1)); write_fmt="${args[$i]:-}" ;;
    --data-binary) i=$((i+1)); [[ "${args[$i]:-}" == "@-" ]] && data_stdin=1 ;;
    http://*|https://*) url="$a" ;;
  esac
  i=$((i+1))
done
if (( data_stdin )); then cat >/dev/null 2>&1 || true; fi
if [[ -n "$cookie_out" ]]; then
  printf '# Netscape HTTP Cookie File\n127.0.0.1\tFALSE\t/\tFALSE\t0\tcsrftoken\tmockcsrf\n' > "$cookie_out"
fi
if [[ "$url" == *"/api/auth/login/"* ]]; then
  printf '{"authenticated":true,"username":"admin"}' > "${out_file:-/dev/stdout}"
  exit 0
fi
if [[ "$url" == *"/api/auth/me/"* ]]; then
  if [[ -n "$out_file" ]]; then : > "$out_file"; else printf '{"authenticated":true,"username":"admin"}'; fi
  exit 0
fi
if [[ -n "$write_fmt" ]]; then printf '200'; fi
exit 0
MOCK

cat > "$BIN/dpkg" <<'MOCK'
#!/usr/bin/env bash
[[ "${1:-}" == "--print-architecture" ]] && echo amd64
exit 0
MOCK

chmod +x "$BIN"/*
export PATH="$BIN:$PATH"

# Root-Check im Test überspringen (Harness läuft nicht als root).
sed 's/^require_root() {$/require_root() { return 0  # MOCK/' "$SCRIPT" > "$TMP/install-under-test.sh"
UNDER_TEST="$TMP/install-under-test.sh"

FAILED=0
LAST_OUT=""
run_case() { # <name> <erwarteter_exit> <befehl...>
  local name="$1" expected="$2"; shift 2
  local out rc
  set +e
  out=$("$@" 2>&1); rc=$?
  set -e
  if [[ "$rc" -ne "$expected" ]]; then
    echo "FAIL: $name (exit $rc, erwartet $expected)"
    printf '%s\n' "$out" | tail -n 25
    FAILED=1
  else
    echo "PASS: $name (exit $rc)"
  fi
  LAST_OUT="$out"
}

expect_contains() { # <name> <haystack> <needle>
  if [[ "$2" == *"$3"* ]]; then echo "PASS: $1"; else echo "FAIL: $1 – fehlt: $3"; FAILED=1; fi
}

reset_state() { rm -f "$STATE"/*; }

# 0) Syntax: Installer + extrahiertes Inner-Script
echo "== Syntax =="
bash -n "$SCRIPT" && echo "PASS: bash -n Installer" || { echo "FAIL: bash -n Installer"; FAILED=1; }
awk "/<<'INNEREOF'/{flag=1;next} /^INNEREOF\$/{flag=0} flag" "$SCRIPT" > "$TMP/inner-extracted.sh"
[[ -s "$TMP/inner-extracted.sh" ]] || { echo "FAIL: Inner-Script nicht extrahierbar"; FAILED=1; }
bash -n "$TMP/inner-extracted.sh" && echo "PASS: bash -n Inner-Script" || { echo "FAIL: bash -n Inner-Script"; FAILED=1; }

# 1) --help
run_case "help" 0 bash "$UNDER_TEST" --help
expect_contains "help zeigt Optionen" "$LAST_OUT" "--non-interactive"
expect_contains "help zeigt Update-Hinweis" "$LAST_OUT" "--update"

# 2) Install mit vollem Thin-Pool → Fallback auf dir-Storage
reset_state
export MOCK_CT_NAME="$APP_SLUG" MOCK_PVESM=host
run_case "install (host, Thin-Pool fast voll)" 0 env CTID=125 CT_PASSWORD=testpass APP_PASSWORD=SehrSicheresPasswort123 bash "$UNDER_TEST" --non-interactive
expect_contains "Storage-Fallback auf local" "$LAST_OUT" "local ("
expect_contains "Summary-URL" "$LAST_OUT" "http://10.120.1.99:8840"
expect_contains "Admin-Passwort in Summary" "$LAST_OUT" "Admin-PW  : SehrSicheresPasswort123"
expect_contains "Login-Check grün" "$LAST_OUT" "Login mit Admin-Passwort funktioniert"
expect_contains "Template Debian 13" "$LAST_OUT" "debian-13-standard_13.6-1_amd64.tar.zst"
create_args=$(cat "$STATE/ct-125-create.log" 2>/dev/null || true)
expect_contains "pct create unprivileged" "$create_args" "--unprivileged 1"
expect_contains "pct create hostname" "$create_args" "--hostname brauklar"
expect_contains "pct create rootfs auf local" "$create_args" "--rootfs local:8"
expect_contains "pct create features" "$create_args" "--features nesting=1,keyctl=1"
expect_contains "pct create onboot" "$create_args" "--onboot 1"
expect_contains "onboot explizit gesetzt" "$(cat "$STATE/set.log" 2>/dev/null || true)" "--onboot 1"
expect_contains "Inner-Script ausgeführt" "$(cat "$STATE/exec.log" 2>/dev/null || true)" "setup-inner.sh"
expect_contains "Admin-Passwort per stdin (SET_ADMIN_PASSWORD=1)" "$(cat "$STATE/exec.log" 2>/dev/null || true)" "SET_ADMIN_PASSWORD=1"
expect_contains "Summary Update-URL mit RAW_URL" "$LAST_OUT" "raw.githubusercontent.com/HatchetMan111/BrauKlar/main/install/brauklar.sh"
expect_contains "Summary Status-URL" "$LAST_OUT" "--status"

# 3) Gesunder Thin-Pool → local-lvm
reset_state
run_case "install (Thin-Pool frei)" 0 env CTID=125 CT_PASSWORD=testpass APP_PASSWORD=SehrSicheresPasswort123 MOCK_PVESM=thin bash "$UNDER_TEST" --non-interactive
expect_contains "Thin-Pool gewählt" "$LAST_OUT" "local-lvm (Thin-Pool"
expect_contains "rootfs auf local-lvm" "$(cat "$STATE/ct-125-create.log" 2>/dev/null || true)" "--rootfs local-lvm:8"

# 4) Alles voll → Abbruch vor pct create
reset_state
run_case "install (alles voll)" 1 env CTID=125 CT_PASSWORD=testpass APP_PASSWORD=SehrSicheresPasswort123 MOCK_PVESM=full bash "$UNDER_TEST" --non-interactive
expect_contains "Abbruchmeldung" "$LAST_OUT" "Kein Storage hat genug freien Platz"
[[ ! -f "$STATE/ct-125-create.log" ]] && echo "PASS: kein pct create bei vollem Storage" || { echo "FAIL: pct create trotz vollem Storage"; FAILED=1; }

# 5) ID-Kollision mit VM → nächste freie ID
reset_state
run_case "install (VM-ID 125 belegt → 126)" 0 env CT_PASSWORD=testpass APP_PASSWORD=SehrSicheresPasswort123 MOCK_PVESM=host MOCK_VM_ID=125 bash "$UNDER_TEST" --non-interactive
[[ -f "$STATE/ct-126-create.log" ]] && echo "PASS: freie ID 126 gewählt" || { echo "FAIL: VM-ID-Kollision nicht behandelt"; FAILED=1; }

# 6) One-Liner-Formen
reset_state
code=$(cat "$UNDER_TEST")
export MOCK_PVESM=host
run_case "one-liner mit --" 0 env CTID=125 CT_PASSWORD=testpass APP_PASSWORD=SehrSicheresPasswort123 bash -c "$code" -- --non-interactive
expect_contains "Install ok über One-Liner" "$LAST_OUT" "BrauKlar wurde erfolgreich installiert"
reset_state
run_case "one-liner ohne Trenner (\$0=--non-interactive)" 0 env CTID=125 CT_PASSWORD=testpass APP_PASSWORD=SehrSicheresPasswort123 bash -c "$code" --non-interactive
reset_state
run_case "one-liner mit überzähligem Anführungszeichen" 0 env CTID=125 CT_PASSWORD=testpass APP_PASSWORD=SehrSicheresPasswort123 bash -c "$code" -- --non-interactive '"'
reset_state
run_case "one-liner mit --id 150" 0 env CT_PASSWORD=testpass APP_PASSWORD=SehrSicheresPasswort123 bash -c "$code" -- --id 150 --non-interactive
[[ -f "$STATE/ct-150-create.log" ]] && echo "PASS: CTID 150 aus One-Liner-Argument" || { echo "FAIL: --id 150 nicht übernommen"; FAILED=1; }

# 7) Update über One-Liner (Daten/Passwort bleiben; SET_ADMIN_PASSWORD=0)
reset_state
run_case "install (Basis für Update)" 0 env CTID=125 CT_PASSWORD=testpass APP_PASSWORD=SehrSicheresPasswort123 bash "$UNDER_TEST" --non-interactive
: > "$STATE/exec.log"
run_case "update über one-liner" 0 env CTID=125 bash -c "$code" -- --update
expect_contains "Update ok" "$LAST_OUT" "Update abgeschlossen"
expect_contains "Update setzt Admin-Passwort nicht" "$(cat "$STATE/exec.log" 2>/dev/null || true)" "SET_ADMIN_PASSWORD=0"

# 8) Idempotenz: erneuter Install-Aufruf auf bestehendem CT → Update
reset_state
run_case "install + rerun (bestehender CT)" 0 env CTID=125 CT_PASSWORD=testpass APP_PASSWORD=SehrSicheresPasswort123 bash "$UNDER_TEST" --non-interactive
run_case "rerun auf bestehendem CT" 0 env CTID=125 bash "$UNDER_TEST" --non-interactive
expect_contains "Rerun macht Update" "$LAST_OUT" "existiert bereits"
expect_contains "Rerun Update ok" "$LAST_OUT" "Update abgeschlossen"

# 9) Status / Uninstall
run_case "status" 0 env CTID=125 bash "$UNDER_TEST" --status
expect_contains "Status zeigt Service active" "$LAST_OUT" "Service   : active"
expect_contains "Status zeigt Version" "$LAST_OUT" "Version   : 1.0.0"
run_case "uninstall non-interactive ohne --yes" 1 env CTID=125 bash "$UNDER_TEST" --uninstall --non-interactive
expect_contains "Uninstall --yes Hinweis" "$LAST_OUT" "benötigt --yes"
run_case "uninstall mit --yes" 0 env CTID=125 bash "$UNDER_TEST" --uninstall --yes
expect_contains "destroy aufgerufen" "$(cat "$STATE/destroy.log" 2>/dev/null || true)" "destroy 125 --purge"
run_case "status nach Uninstall" 1 env CTID=125 bash "$UNDER_TEST" --status
expect_contains "Status: existiert nicht" "$LAST_OUT" "existiert nicht"

# 10) Fehlerfälle
run_case "unbekannte Option" 1 bash "$UNDER_TEST" --gibtwirklichnicht
expect_contains "Fehlermeldung unbekannte Option" "$LAST_OUT" "Unbekannte Option"
run_case "ungültige CTID" 1 bash "$UNDER_TEST" --id abc --non-interactive
expect_contains "CTID numerisch" "$LAST_OUT" "CTID muss numerisch"
run_case "unbekannter Storage" 1 env CT_PASSWORD=testpass APP_PASSWORD=SehrSicheresPasswort123 STORAGE=quatsch bash "$UNDER_TEST" --non-interactive
expect_contains "Storage-Fehler" "$LAST_OUT" "existiert nicht oder unterstützt kein rootdir"
run_case "zu kleine Disk" 1 bash "$UNDER_TEST" --disk 4 --non-interactive
expect_contains "Disk-Validierung" "$LAST_OUT" "zwischen 8 und 4096"
run_case "Update ohne Container" 1 bash "$UNDER_TEST" --update --non-interactive
expect_contains "Update ohne Container" "$LAST_OUT" "Kein Container mit Hostname"

if ((FAILED)); then
  echo "ERGEBNIS: FEHLGESCHLAGEN"
  exit 1
fi
echo "ERGEBNIS: ALLE CASES GRÜN"

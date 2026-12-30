#!/bin/bash
# What a deploy does on the server, as the user `dolanan`. Sent and run by `npm run deploy` (scripts/deploy.ts).
#   start <word...>   runs one of these by itself, so that it goes on when the laptop is gone; `follow` shows how it goes
#   update <version>  a version that was sent to releases/; back: the one before; renew: the same one, with new settings
#   copy: the matches, into copies/, of which the last 7 stay; restore: puts copies/in.dump back
#   status, link, set-open yes|no
# WAIT: how long matches may go on, s.
set -euo pipefail
export LC_ALL=C.UTF-8
cd /srv/dolanan
WAIT=${WAIT:-600}
KEEP=3
COPIES=7
say() { echo "$*"; }
now() { cat current 2>/dev/null || true; }

# The Docker network of the web server that stands in front, on a server that has other things on it. Nothing where the server is ours.
behind() { sed -n 's/^BEHIND=//p' site.env 2>/dev/null || true; }

# The relay is wanted, and the version in $1 has one.
with_relay() { grep -q '^SITE_RELAY=' site.env && [ -f "$1/relay.yaml" ]; }

box() {
  local version=$1; shift
  local files=(-f "${BOX:-box}/compose.yaml")
  [ -z "$(behind)" ] || files+=(-f "${BOX:-box}/beside.yaml")
  ! grep -q '^SITE_STUN=' site.env || [ ! -f "${BOX:-box}/stun.yaml" ] || files+=(-f "${BOX:-box}/stun.yaml") # an older version has none
  ! with_relay "${BOX:-box}" || files+=(-f "${BOX:-box}/relay.yaml")
  RELAY_SUM=$(md5sum relay/turnserver.conf 2>/dev/null | cut -c1-32) VERSION=$version docker compose --progress quiet --env-file secrets.env --env-file site.env --env-file open.env "${files[@]}" "$@"
}
asks() { docker exec dolanan-game-1 node site.js ask "$1" 2>/dev/null; }
# Not well within a minute, or fallen over three times.
well() {
  local i
  for i in $(seq 30); do
    if asks health >/dev/null; then
      # One that was told to make ready for an update takes no rooms any more, though it answers.
      case "$(asks counts)" in *'"draining"'*) ;; *) return 0 ;; esac
    fi
    [ "$(docker inspect -f '{{.RestartCount}}' dolanan-game-1 2>/dev/null || echo 0)" -lt 3 ] || return 1
    sleep 2
  done
  return 1
}

# The files beside the game: where Caddy looks, and always at the same place.
lay_out() {
  local before after
  before=$(cat box/caddy/* 2>/dev/null | md5sum); mkdir -p box
  rsync -a --delete "releases/$1/deploy/" box/
  after=$(cat box/caddy/* | md5sum)
  [ "$before" = "$after" ] || echo changed
}

# The database and Caddy, before anything is stopped: a line may be slow, or break.
fetch() {
  local i
  BOX="releases/$1/deploy" box "$1" config --quiet || { say "Its compose.yaml cannot be read. Nothing was changed."; return 1; }
  local what=(db caddy); [ -z "$(behind)" ] || what=(db)
  for i in 1 2 3 4; do
    BOX="releases/$1/deploy" box "$1" pull --quiet --policy missing "${what[@]}" && fetch_relay "$1" && return 0
    say "they could not be fetched; again in 10 s"; sleep 10
  done
  say "The images cannot be fetched. Nothing was changed."; return 1
}

# The relay is only ever a help: whatever is wrong with it, the game goes on.
fetch_relay() {
  with_relay "releases/$1/deploy" || return 0
  BOX="releases/$1/deploy" box "$1" pull --quiet --policy missing relay || say "The relay cannot be fetched. All goes on without it."
}
start_relay() {
  with_relay "${BOX:-box}" || return 0
  box "$1" up -d --no-deps relay || say "THE RELAY DOES NOT START. All goes on without it."
}

# Whether the inner network is ours already, or free. Docker says it only once the game has stopped, and of a network of the server itself not at all.
front_free() {
  local front is taken
  front=$(behind)
  if [ -n "$front" ]; then
    docker network inspect "$front" >/dev/null 2>&1 && return 0
    say "There is no Docker network \"$front\" on this server (BEHIND in .env). Nothing was changed."; return 1
  fi
  front=$(sed -n 's/^FRONT=//p' site.env); front=${front:-10.213.77}
  is=$(docker network inspect -f '{{range .IPAM.Config}}{{.Subnet}}{{end}}' dolanan_front 2>/dev/null || true)
  [ "$is" != "$front.0/24" ] || return 0
  # What lies in it, and what it lies in.
  taken=$({ ip -4 route show to root "$front.0/24"; ip -4 route show to match "$front.0/24"; } | grep -v '^default' | sed -n 1p || true)
  [ -n "$taken" ] || return 0
  say "The inner network $front.x is taken on this server (${taken%% *}). Put another into .env, such as FRONT=10.99.5. Nothing was changed."
  return 1
}

# Whether the helper's UDP port (SITE_STUN) is ours already, or free: else the game could not start, nor the one before it.
stun_free() {
  local port; port=$(sed -n 's/^SITE_STUN=//p' site.env)
  [ -n "$port" ] || return 0
  [ -z "$(docker port dolanan-game-1 "$port/udp" 2>/dev/null || true)" ] || return 0
  [ -n "$(ss -Hlnu "sport = :$port" 2>/dev/null || true)" ] || return 0
  say "UDP port $port is taken on this server. Put another into .env (SITE_STUN). Nothing was changed."
  return 1
}

# The relay's secret, which never leaves the server, and its settings. $1: version.
relay_ready() {
  with_relay "releases/$1/deploy" || return 0
  local port ports ip mine
  of() { sed -n "s/^$1=//p" site.env; }
  port=$(of SITE_RELAY); ports=$(of SITE_RELAY_PORTS); ip=$(of SITE_RELAY_IP)
  if [ -z "$(docker ps -q --filter name='^dolanan-relay-1$')" ] && [ -n "$(ss -Hlnu "sport = :$port" 2>/dev/null || true)" ]; then
    say "UDP port $port is taken on this server. Put another into .env (SITE_RELAY). Nothing was changed."; return 1
  fi
  mine=$(ip -4 route get 1.1.1.1 | sed -nE 's/.* src ([0-9.]+).*/\1/p' | sed -n 1p)
  [ -n "$mine" ] || { say "This server does not know its own address. Nothing was changed."; return 1; }
  grep -q '^SITE_RELAY_SECRET=' secrets.env || printf 'SITE_RELAY_SECRET=%s\n' "$(head -c 24 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=\n')" >> secrets.env
  mkdir -p relay; chmod 700 relay # nobody else here gets to the file; the relay, which is nobody, has to read it
  relay_settings "$port" "$ports" "$ip" "$mine" "$(sed -n 's/^SITE_NAMES=//p' site.env | cut -d, -f1)" "$(sed -n 's/^SITE_RELAY_SECRET=//p' secrets.env)" > relay/new
  chmod 644 relay/new; mv relay/new relay/turnserver.conf
}

# $1 port, $2 from-to, $3 its address on the internet, $4 the one it has itself, $5 name of the site, $6 secret
relay_settings() {
  local outside=$3; [ "$3" = "$4" ] || outside="$3/$4"
  cat <<END
listening-ip=$4
listening-port=$1
relay-ip=$4
external-ip=$outside
min-port=${2%-*}
max-port=${2#*-}
realm=$5
use-auth-secret
static-auth-secret=$6
fingerprint
no-tcp
no-tls
no-tcp-relay
no-multicast-peers
no-cli
# From one of its own ends to another, and nowhere else: anyone may start a game and gets a password.
denied-peer-ip=0.0.0.0-255.255.255.255
allowed-peer-ip=$3
# So many bytes a second are set aside for each end, whether it sends or not: all of them together have to fit, or the next one is turned away.
user-quota=40
total-quota=300
max-bps=150000
bps-capacity=45000000
# Nobody is to write down who came from where, and it would.
# Without simple-log it makes a name with the date out of it, and then writes to /tmp.
no-stdout-log
simple-log
log-file=/dev/null
END
}

let_finish() {
  asks health >/dev/null || return 0
  asks drain >/dev/null || return 0
  local end=$((SECONDS + WAIT)) n told=-1
  while :; do
    n=$(asks counts | sed -nE 's/.*"matches":([0-9]+).*/\1/p'); n=${n:-0}
    [ "$n" = 0 ] && break
    if [ $SECONDS -ge $end ]; then say "$n still play; that was long enough"; break; fi
    if [ "$n" != "$told" ] || [ $((SECONDS % 30)) -lt 2 ]; then say "waiting for $n matches, $((end - SECONDS)) s at most"; told=$n; fi
    sleep 2
  done
  asks finish >/dev/null || true
  sleep 1
}

start_version() {
  local changed; changed=$(lay_out "$1")
  local old new; old=$(docker inspect -f '{{.Id}}' dolanan-game-1 2>/dev/null || true)
  local what=(game db caddy); [ -z "$(behind)" ] || what=(game db)
  box "$1" up -d --remove-orphans "${what[@]}" || return 1
  # What is the same is left as it is by Docker. But the game that ran has been told to end: it has to begin anew in any case.
  new=$(docker inspect -f '{{.Id}}' dolanan-game-1 2>/dev/null || true)
  if [ -n "$old" ] && [ "$old" = "$new" ]; then box "$1" up -d --no-deps --force-recreate game || return 1; fi
  start_relay "$1"
  [ -z "$changed" ] || docker exec dolanan-caddy-1 caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1 || true
  well
}

# Whole or not at all. $1: file, $2: what it says.
note() { echo "$2" > "$1.new" && mv "$1.new" "$1"; }

# The game goes on without its database, and nobody would notice.
database() {
  local i
  for i in $(seq 20); do [ "$(docker inspect -f '{{.State.Health.Status}}' dolanan-db-1 2>/dev/null)" = healthy ] && return 0; sleep 3; done
  say "THE DATABASE IS NOT WELL: people can play, but no match is kept. Its log:"
  docker logs --tail 5 dolanan-db-1 2>&1 | cut -c1-200 || true
}

# $1: version. Leaves the one before running when this one does not come up.
change_to() {
  local version=$1 old; old=$(now)
  front_free || return 1
  stun_free || return 1
  relay_ready "$version" || return 1
  fetch "$version" || return 1
  let_finish
  say "starting $version"
  if start_version "$version"; then
    if [ "$old" != "$version" ]; then [ -z "$old" ] || note before "$old"; note current "$version"; fi
    say "$version runs"
    database
    return 0
  fi
  say "$version does not come up. The end of its log:"
  docker logs --tail 8 dolanan-game-1 2>&1 | cut -c1-300 || true
  if [ -n "$old" ] && [ "$old" != "$version" ]; then
    say "going back to $old"
    if start_version "$old"; then say "$old runs again"; else say "$old does not come up either"; fi
  fi
  return 1
}

tidy() {
  local v n=0 stay; stay=" $(now) $(cat before 2>/dev/null || true) "
  # The newest first; what runs and the one before stay in any case.
  for v in $(ls -t releases); do
    n=$((n + 1))
    if [ $n -le $KEEP ] || [[ "$stay" == *" $v "* ]]; then continue; fi
    rm -rf "releases/${v:?}"
    docker image rm "dolanan:$v" >/dev/null 2>&1 || true
  done
  # What else lies here is somebody else's.
  [ -z "$(behind)" ] || return 0
  # The database, Caddy and Node of versions that are gone.
  local needed; needed=$(grep -rhoE '(postgres|caddy|node):[A-Za-z0-9._-]+' releases/*/deploy/compose.yaml releases/*/deploy/Dockerfile | sort -u)
  for v in $(docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E '^(postgres|caddy|node):' || true); do
    grep -qxF "$v" <<< "$needed" || docker image rm "$v" >/dev/null 2>&1 || true
  done
  docker image prune -f >/dev/null || say "old images could not be taken away"
  docker builder prune -f --filter until=168h >/dev/null || say "what was left of building could not be taken away"
}

# Whole or not at all: it has its name only once it can be read to its end. $1: name.
copy_to() {
  local part="copies/.$1.part"
  rm -f copies/.*.part # of one that was cut off
  if (umask 077; docker exec dolanan-db-1 sh -c 'pg_dump -U "$POSTGRES_USER" -Fc site' > "$part") && docker exec -i dolanan-db-1 pg_restore --list < "$part" >/dev/null 2>&1; then
    mv "$part" "copies/$1"
  else
    rm -f "$part"; say "The copy did not come about. The ones before are as they were."; return 1
  fi
}

copy() {
  copy_to "$(date -u +%F).dump" || return 1
  ls -t copies/20*.dump | tail -n +$((COPIES + 1)) | xargs -r rm -f
  say "a copy of $(matches) matches: copies/$(date -u +%F).dump, $(du -h "copies/$(date -u +%F).dump" | cut -f1)"
}
matches() { docker exec dolanan-db-1 sh -c 'psql -U "$POSTGRES_USER" site -Atc "SELECT count(*) FROM matches"'; }

restore() {
  [ -s copies/in.dump ] || { say "nothing was sent"; return 1; }
  docker exec -i dolanan-db-1 pg_restore --list < copies/in.dump >/dev/null 2>&1 || { say "That is no copy that can be read. Nothing was changed."; rm -f copies/in.dump; return 1; }
  say "first a copy of what is there now: copies/before-restore.dump"
  copy_to before-restore.dump || return 1
  # All of it or nothing.
  if docker exec -i dolanan-db-1 sh -c 'pg_restore -U "$POSTGRES_USER" -d site --clean --if-exists --single-transaction' < copies/in.dump; then
    say "there are $(matches) matches now"; rm -f copies/in.dump
  else
    say "It could not be put back. What was there is still there."; rm -f copies/in.dump; return 1
  fi
}

# How old the last copy is, in words that cannot be overlooked when it is too old.
last_copy() {
  local last; last=$(ls -t copies/20*.dump 2>/dev/null | sed -n 1p)
  if [ -z "$last" ]; then echo "none yet"; return; fi
  local hours=$((($(date +%s) - $(stat -c %Y "$last")) / 3600))
  if [ $hours -gt 26 ]; then echo "$last, $hours HOURS OLD: the nightly copy does not work"; else echo "$last, $hours hours old"; fi
}

name_ok() { [[ "$1" =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,60}$ ]] || { say "\"$1\" is no version" >&2; exit 1; }; }

work() {
  local word=$1; shift
  case "$word" in
    update)
      name_ok "$1"; [ -f "releases/$1/site.js" ] || { say "$1 was not sent here"; return 1; }
      touch "releases/$1"
      say "making the image of $1"
      docker build -q -t "dolanan:$1" -f "releases/$1/deploy/Dockerfile" "releases/$1" >/dev/null
      change_to "$1" && tidy ;;
    back)
      local v; v=$(cat before 2>/dev/null || true)
      [ -n "$v" ] && [ -f "releases/$v/site.js" ] || { say "there is no version before this one"; return 1; }
      docker image inspect "dolanan:$v" >/dev/null 2>&1 || docker build -q -t "dolanan:$v" -f "releases/$v/deploy/Dockerfile" "releases/$v" >/dev/null
      change_to "$v" ;;
    copy) copy ;;
    restore) restore ;;
    renew) [ -n "$(now)" ] || { say "nothing runs yet"; return 1; }; change_to "$(now)" ;;
    *) say "unknown: $word"; return 1 ;;
  esac
}

case "${1:-}" in
  start)
    shift; mkdir -p log
    exec 9> lock
    flock -n 9 || { echo "Another update is under way." >&2; exit 3; }
    rm -f log/code; : > log/last
    # A session of its own, which holds the lock until it is done.
    WAIT=$WAIT setsid nohup bash -c 'bash bin/on-server.sh work "$@"; echo $? > log/code' - "$@" > log/last 2>&1 < /dev/null &
    disown ;;
  work) shift; work "$@" ;;
  follow)
    shown=0
    while :; do
      done_=$(cat log/code 2>/dev/null || true)
      size=$(stat -c %s log/last); [ "$size" -gt "$shown" ] && { tail -c +$((shown + 1)) log/last | head -c $((size - shown)) || true; shown=$size; }
      [ -z "$done_" ] || exit "$done_"
      flock -n lock true && [ ! -f log/code ] && { sleep 1; [ -f log/code ] || { echo "It ended without a word."; exit 1; }; }
      sleep 1
    done ;;
  set-open)
    case "${2:-}" in yes|no) ;; *) echo "yes or no" >&2; exit 1 ;; esac
    note open.env "SITE_OPEN=$2" ;;
  link)
    of() { sed -n "s/^$2=//p" "$1"; }
    names=$(of site.env SITE_NAMES)
    echo "https://${names%%,*}/#try=$(of secrets.env SITE_PASS)" ;;
  status)
    echo "version: $(now) (before: $(cat before 2>/dev/null || echo none))"
    is=$(docker inspect -f '{{.Config.Image}}' dolanan-game-1 2>/dev/null || true)
    [ "$is" = "dolanan:$(now)" ] || echo "BUT WHAT RUNS IS ${is:-NOTHING}: deploy once more"
    echo "open to everyone: $(sed -n 's/^SITE_OPEN=//p' open.env)"
    echo "health: $(asks health || echo 'NOT WELL')"
    echo "now: $(asks counts || echo '-')"
    docker ps -a --filter name=dolanan- --format '{{.Names}}: {{.Status}}' | sort
    echo "last copy: $(last_copy)"
    echo "disk: $(df -h --output=used,size,pcent / | tail -1 | xargs)"
    docker logs dolanan-game-1 2>&1 | grep '^\[site\] rooms' | tail -3 || true ;;
  *) sed -n '2,7p' "$0" >&2; exit 1 ;;
esac

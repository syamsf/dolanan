#!/bin/bash
# Makes a fresh server ready for the public site. Run by `npm run deploy -- setup`, as root, in two halves:
#   setup.sh first    all but the last step; may be run again, and changes nothing that is as it should be
#   setup.sh beside <network>   on a server that has other things on it: only a folder, secrets and the nightly copy, for the user who came
#   setup.sh second   SSH takes keys only, and never root: after the laptop has shown that it gets in as `dolanan`
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive LC_ALL=C.UTF-8
HOME_DIR=/srv/dolanan
WHO=dolanan
APT=(apt-get -q -y -o DPkg::Lock::Timeout=300 -o Dpkg::Options::=--force-confold)
say() { echo "[setup] $*"; }

# Writes a file only when its content is another one. $1: path, $2: mode; the content comes in.
put() {
  local new; new=$(mktemp); cat > "$new"
  if cmp -s "$new" "$1"; then rm "$new"; return 1; fi
  install -D -m "$2" "$new" "$1"; rm "$new"
}

[ "$(id -u)" = 0 ] || { echo "This has to be run as root." >&2; exit 1; }
. /etc/os-release
case "$ID" in debian|ubuntu) ;; *) echo "This is $PRETTY_NAME. The setup knows Debian and Ubuntu." >&2; exit 1 ;; esac

# $1: the port by which the laptop is here.
first() {
  # A server that was made a minute ago is still busy with itself, and one that was cut off in the middle has something to finish.
  if command -v cloud-init >/dev/null; then say "waiting until the server has made itself ready"; timeout 300 cloud-init status --wait >/dev/null 2>&1 || true; fi
  dpkg --configure -a >/dev/null
  if [ "$(timedatectl show -p Timezone --value 2>/dev/null)" != UTC ]; then timedatectl set-timezone UTC 2>/dev/null || true; fi # the hours below go by it
  say "$PRETTY_NAME: getting the latest updates, which can take some minutes"
  local i; for i in 1 2 3 4 5 6; do "${APT[@]}" update >/dev/null 2>&1 && break; [ $i -lt 6 ] || "${APT[@]}" update >/dev/null; sleep 10; done
  "${APT[@]}" upgrade >/dev/null
  "${APT[@]}" install ca-certificates curl gpg rsync ufw unattended-upgrades sudo >/dev/null

  if ! command -v docker >/dev/null; then
    say "Docker, from its own makers"
    local key=/etc/apt/keyrings/docker.asc
    install -m 0755 -d /etc/apt/keyrings
    curl -fsSL --retry 3 "https://download.docker.com/linux/$ID/gpg" -o "$key"
    gpg --show-keys --with-colons "$key" 2>/dev/null | grep > /dev/null '^fpr:::::::::9DC858229FC7DD38854AE2D88D81803C0EBFCD88:' || { echo "The key of Docker's packages is not the one it should be. Stopped." >&2; rm "$key"; exit 1; }
    chmod a+r "$key"
    printf 'Types: deb\nURIs: https://download.docker.com/linux/%s\nSuites: %s\nComponents: stable\nArchitectures: %s\nSigned-By: %s\n' "$ID" "$VERSION_CODENAME" "$(dpkg --print-architecture)" "$key" > /etc/apt/sources.list.d/docker.sources
    "${APT[@]}" update >/dev/null
    "${APT[@]}" install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin >/dev/null
  fi
  systemctl enable --now docker >/dev/null 2>&1

  if ! id "$WHO" >/dev/null 2>&1; then
    say "a user of its own: $WHO"
    useradd -m -s /bin/bash "$WHO"
  fi
  # Whoever may use Docker could do everything here anyway; so sudo asks for no password, of which there is none.
  id -nG "$WHO" | grep -w docker >/dev/null || usermod -aG docker "$WHO"
  echo "$WHO ALL=(ALL) NOPASSWD: ALL" | put /etc/sudoers.d/dolanan 440 || true
  # The key that got in here gets in as this user too.
  local from; from=$(getent passwd "${SUDO_USER:-root}" | cut -d: -f6)/.ssh/authorized_keys
  if [ "${SUDO_USER:-root}" != "$WHO" ]; then
    grep -qE '^[^#]*(ssh-|ecdsa-|sk-)' "$from" 2>/dev/null || { echo "There is no key in $from. Give the server your public key first." >&2; exit 1; }
    # Some providers put a command before root's key that only says to use another name.
    # A key that was added by hand stays.
    { cat "/home/$WHO/.ssh/authorized_keys" 2>/dev/null || true; sed -nE 's/^[^#]*((ssh-(ed25519|rsa)|ecdsa-sha2-[a-z0-9-]+|sk-[a-z0-9@.-]+) [A-Za-z0-9+\/=]+.*)$/\1/p' "$from"; } | awk '!seen[$0]++' | put "/home/$WHO/.ssh/authorized_keys" 600 || true
    chown -R "$WHO:$WHO" "/home/$WHO/.ssh"; chmod 700 "/home/$WHO/.ssh"
  fi

  if [ -z "$(swapon --noheadings --show)" ] && ! systemd-detect-virt -cq; then
    say "1 GB of swap"
    fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
    grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi

  local ssh_port; ssh_port=$(sshd -T 2>/dev/null | awk '$1 == "port" && !n++ { print $2 }') || true
  local came=${1:-}; [[ "$came" =~ ^[0-9]+$ ]] || came=
  if ! ufw status | grep >/dev/null '^Status: active' || ! ufw status | grep >/dev/null '^443/tcp'; then
    say "the firewall: only ${ssh_port:-22}, 80 and 443"
    ufw default deny incoming >/dev/null; ufw default allow outgoing >/dev/null
    for p in "${ssh_port:-22}" $came 80 443; do ufw allow "$p/tcp" >/dev/null; done
    ufw --force enable >/dev/null
  fi

  # Security updates by themselves, and a restart for them at 4:30 in Jakarta (21:30 UTC, the server's clock) when one is needed.
  printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\nAPT::Periodic::AutocleanInterval "7";\n' | put /etc/apt/apt.conf.d/20auto-upgrades 644 && say "security updates by themselves" || true
  printf 'Unattended-Upgrade::Automatic-Reboot "true";\nUnattended-Upgrade::Automatic-Reboot-Time "21:30";\nUnattended-Upgrade::Remove-Unused-Dependencies "true";\n' | put /etc/apt/apt.conf.d/60dolanan 644 || true
  systemctl enable --now unattended-upgrades >/dev/null 2>&1 || true

  belongings
  say "ready, but for SSH"
}

# The folder, the secrets and the copy of each night, of the user $WHO.
belongings() {
  install -d -m 750 -o "$WHO" -g "$WHO" "$HOME_DIR" "$HOME_DIR/releases" "$HOME_DIR/copies" "$HOME_DIR/bin"
  if [ ! -s "$HOME_DIR/secrets.env" ]; then
    say "secrets, which never leave the server"
    local word; word() { head -c 24 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=\n'; }
    ( umask 077; printf 'POSTGRES_USER=site\nPOSTGRES_PASSWORD=%s\nSITE_PASS=%s\n' "$(word)" "$(word)" > "$HOME_DIR/secrets.new" )
    chown "$WHO:$WHO" "$HOME_DIR/secrets.new"; mv "$HOME_DIR/secrets.new" "$HOME_DIR/secrets.env"
  fi
  printf '[Unit]\nDescription=A copy of the matches of the public site\nAfter=docker.service\nConditionPathExists=/srv/dolanan/current\n[Service]\nType=oneshot\nUser=%s\nExecStart=/bin/bash /srv/dolanan/bin/on-server.sh work copy\n' "$WHO" | put /etc/systemd/system/dolanan-copy.service 644 || true
  # 3:30 in Jakarta; when the server was off then, as soon as it is on again.
  printf '[Unit]\nDescription=Each night\n[Timer]\nOnCalendar=*-*-* 20:30:00 UTC\nPersistent=true\n[Install]\nWantedBy=timers.target\n' | put /etc/systemd/system/dolanan-copy.timer 644 && say "a copy of the matches each night" || true
  systemctl daemon-reload
  systemctl enable --now dolanan-copy.timer >/dev/null 2>&1
}

# $1: the Docker network of the web server in front. Nothing is installed, and nothing that is there is changed.
beside() {
  WHO=${SUDO_USER:-root}
  command -v docker >/dev/null && command -v rsync >/dev/null || { echo "This needs Docker and rsync, and does not install them on a server that has other things on it." >&2; exit 1; }
  local v; v=$(docker compose version --short 2>/dev/null | sed 's/^v//')
  [ -n "$v" ] && [ "$(printf '2.24.4\n%s\n' "$v" | sort -V | head -n 1)" = 2.24.4 ] || { echo "This needs Docker Compose 2.24.4 or later; here is ${v:-none}." >&2; exit 1; }
  id -nG "$WHO" | grep -w docker >/dev/null || [ "$WHO" = root ] || { echo "$WHO may not use Docker." >&2; exit 1; }
  docker network inspect "$1" >/dev/null 2>&1 || { echo "There is no Docker network \"$1\" here. There are: $(docker network ls --format '{{.Name}}' | xargs)" >&2; exit 1; }
  if [ -n "$(ls -A "$HOME_DIR" 2>/dev/null)" ] && [ ! -s "$HOME_DIR/secrets.env" ]; then echo "$HOME_DIR is there already, and not ours." >&2; exit 1; fi
  belongings
  say "ready, for $WHO, beside what is there"
}

second() {
  # The first file that says something counts: so this one is named before all others.
  if printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin no\nPubkeyAuthentication yes\nX11Forwarding no\n' | put /etc/ssh/sshd_config.d/00-dolanan.conf 644; then
    if ! sshd -t; then rm /etc/ssh/sshd_config.d/00-dolanan.conf; echo "SSH would not take its new settings; they are as before." >&2; exit 1; fi
    systemctl reload ssh 2>/dev/null || systemctl reload sshd
    say "SSH takes keys only from now on, and never root"
  fi
  local now; now=$(sshd -T -C user=root,host=x,addr=203.0.113.1)
  for want in 'passwordauthentication no' 'permitrootlogin no' 'kbdinteractiveauthentication no'; do
    grep -qx "$want" <<< "$now" || { echo "SSH does not hold to \"$want\": look at /etc/ssh/sshd_config." >&2; exit 1; }
  done
  say "done"
}

case "${1:-}" in first) first "${2:-}" ;; beside) beside "${2:?the network}" ;; second) second ;; *) echo "setup.sh first|second|beside" >&2; exit 1 ;; esac

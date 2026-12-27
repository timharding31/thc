#!/usr/bin/env bash
# Installs or updates the spec runner on the lab server. Run as root from a copy of apps/runner,
# after "pnpm --filter @thc/runner build": sudo box/install.sh
# It copies loop.sh, archive.mjs and the Claude skills from tim, so run it again after changing those. An update ends a run in progress.
set -euo pipefail
cd "$(dirname "$0")/.."
from=/home/tim
user=spec-runner
home=/home/$user
as_user() { (cd "$home" && sudo -u "$user" env HOME="$home" PATH="$home/.local/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin" XDG_RUNTIME_DIR=/run/user/1100 DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1100/bus "$@"); }

# The units name this user id. The user has no sudo and cannot read /home/tim.
id "$user" >/dev/null 2>&1 || useradd --create-home --uid 1100 --shell /bin/bash "$user"
chmod 700 "$home"
loginctl enable-linger "$user"
until [ -S /run/user/1100/bus ]; do sleep 0.2; done

# Root owns the code, so an agent in a run cannot change what the next run does.
install -d /opt/spec-runner/dist
install -m 644 package.json /opt/spec-runner/
install -m 644 dist/*.js /opt/spec-runner/dist/
rm -f /opt/spec-runner/dist/*.test.js
install -m 755 "$from/.claude/scripts/loop.sh" /opt/spec-runner/loop.sh
install -m 644 "$from/.claude/skills/archive-specs/archive.mjs" /opt/spec-runner/
[ -e /etc/spec-runner.json ] || install -m 644 box/settings.json /etc/spec-runner.json

install -d -o "$user" -g "$user" "$home/.claude" "$home/.cache"
rsync -a --delete --chown="$user:$user" "$from/.claude/skills" "$home/.claude/"
install -o "$user" -g "$user" -m 644 "$from/.claude/CLAUDE.md" "$home/.claude/"
install -o "$user" -g "$user" -m 644 "$from/.claude-allowed-tools.txt" "$home/"
rsync -a --chown="$user:$user" "$from/.cache/ms-playwright" "$home/.cache/"

as_user git config --global user.name harding-hermes
as_user git config --global user.email 369672140+harding-hermes@users.noreply.github.com
[ -x "$home/.local/bin/claude" ] || as_user bash -c 'curl -fsSL https://claude.ai/install.sh | bash'

# The tests need Docker. This daemon is separate from tim's, and from the one that runs Hermes and THC.
[ -e "$home/.config/systemd/user/docker.service" ] || as_user dockerd-rootless-setuptool.sh install
# The studio's development database. Port 54329 is tim's.
as_user env DOCKER_HOST=unix:///run/user/1100/docker.sock bash -c 'docker inspect studio-dev-db >/dev/null 2>&1 || docker run -d --name studio-dev-db --restart unless-stopped \
  -p 127.0.0.1:54330:5432 -e POSTGRES_USER=studio -e POSTGRES_PASSWORD=studio -e POSTGRES_DB=studio -v studio-dev-db:/var/lib/postgresql/data postgres:17.11-alpine'

install -d -o tim -g tim "$from/hermes/spec-runner/run"
install -m 644 box/spec-runner.socket box/spec-runner.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now spec-runner.socket spec-runner.service
systemctl restart spec-runner.service

for _ in $(seq 30); do
  curl -fsS -m 2 --unix-socket "$from/hermes/spec-runner/run/runner.sock" http://runner/runs >/dev/null 2>&1 && { echo "The spec runner is up."; exit; }
  sleep 1
done
echo "The spec runner does not answer. See: journalctl -u spec-runner" >&2
exit 1

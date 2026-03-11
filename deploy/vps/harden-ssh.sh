#!/usr/bin/env bash
set -euo pipefail

SSHD_CONFIG="/etc/ssh/sshd_config"

sed -i -E 's/^[#[:space:]]*PermitRootLogin[[:space:]].*/PermitRootLogin no/' "${SSHD_CONFIG}"
sed -i -E 's/^[#[:space:]]*PasswordAuthentication[[:space:]].*/PasswordAuthentication no/' "${SSHD_CONFIG}"
sed -i -E 's/^[#[:space:]]*KbdInteractiveAuthentication[[:space:]].*/KbdInteractiveAuthentication no/' "${SSHD_CONFIG}"
sed -i -E 's/^[#[:space:]]*ChallengeResponseAuthentication[[:space:]].*/ChallengeResponseAuthentication no/' "${SSHD_CONFIG}"

if ! grep -q '^PubkeyAuthentication yes' "${SSHD_CONFIG}"; then
  echo 'PubkeyAuthentication yes' >> "${SSHD_CONFIG}"
fi

sshd -t
systemctl reload ssh

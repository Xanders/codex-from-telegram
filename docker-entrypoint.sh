#!/bin/sh
set -eu

CODEX_HOME_DIR="${CODEX_HOME:-/root/.codex}"
CODEX_CONFIG_FILE="$CODEX_HOME_DIR/config.toml"

mkdir -p "$CODEX_HOME_DIR"

if [ ! -f "$CODEX_CONFIG_FILE" ]; then
  cat > "$CODEX_CONFIG_FILE" <<'EOF'
[cli_auth]
credentials_store = "file"
EOF
elif ! grep -q "credentials_store" "$CODEX_CONFIG_FILE"; then
  cat >> "$CODEX_CONFIG_FILE" <<'EOF'

[cli_auth]
credentials_store = "file"
EOF
fi

exec "$@"

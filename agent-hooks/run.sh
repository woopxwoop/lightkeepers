#!/bin/sh
# Runs a hook script with Node. Agent shells on Windows often lack the Node
# that fnm puts on PATH in an interactive terminal, so fall back to fnm.
# Exit 2 is the "block" code, so a missing Node must use a different one.
dir=$(cd "$(dirname "$0")" && pwd) || exit 1
script="$dir/$1"

if command -v node >/dev/null 2>&1; then
  exec node "$script"
fi
if command -v fnm >/dev/null 2>&1; then
  node_bin=$(fnm exec --using=default node -p process.execPath 2>/dev/null)
  if [ -n "$node_bin" ]; then
    exec "$node_bin" "$script"
  fi
fi
echo "agent-hooks: Node not found, so $1 did not run" >&2
exit 1

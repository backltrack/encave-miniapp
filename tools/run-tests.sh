#!/usr/bin/env bash
# Lance les tests de la mini-app dans Chrome headless.
# Usage : miniapp/tools/run-tests.sh   (sert miniapp/ sur un port libre le temps des tests ; PORT=… pour le changer)
set -euo pipefail
dir="$(cd "$(dirname "$0")/.." && pwd)"
port="${PORT:-8799}"
python3 -I -m http.server "$port" --bind 127.0.0.1 --directory "$dir" >/dev/null 2>&1 &
srv=$!
trap 'kill $srv 2>/dev/null' EXIT
sleep 0.7
chrome="$(command -v google-chrome-stable || command -v google-chrome || command -v chromium)"
"$chrome" --headless=new --disable-gpu --no-sandbox --virtual-time-budget=20000 \
  --dump-dom "http://127.0.0.1:$port/tests/index.html" 2>/dev/null \
  | python3 -I -c 'import html, re, sys; m = re.search(r"<pre id=\"out\">(.*?)</pre>", sys.stdin.read(), re.S); print(html.unescape(m.group(1)) if m else "RESULT FAIL (page de tests illisible)")'

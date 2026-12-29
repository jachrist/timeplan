#!/usr/bin/env bash
# Kontrollerer en utrulling utenfra: riktig commit, og at alt annet er stengt.
#   bash scripts/royktest.sh <nettsidens adresse> <Function App-ens adresse> <commit>
set -uo pipefail
swa="${1:?mangler nettsidens adresse}"; swa="${swa%/}"
api="${2:?mangler Function App-ens adresse}"; api="${api%/}"
commit="${3:?mangler commit}"
forsok="${ROYKTEST_FORSOK:-24}"; pause="${ROYKTEST_PAUSE:-10}"

hent() { curl -sS --max-time 20 "$1" 2>/dev/null; }
kode() { curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$@" 2>/dev/null; }

ok=nei
for ((i = 1; i <= forsok; i++)); do
  a="$(hent "$swa/api/ping")"; f="$(hent "$swa/js/bygg.js")"
  if [[ "$a" == *"\"commit\":\"$commit\""* && "$f" == *"\"commit\":\"$commit\""* ]]; then ok=ja; break; fi
  echo "Forsøk $i av $forsok: venter på $commit"
  [[ $i -lt $forsok ]] && sleep "$pause"
done
if [[ $ok != ja ]]; then
  echo "::error::Riktig versjon svarer ikke. /api/ping: ${a:0:200} | /js/bygg.js: ${f:0:200}"
  exit 1
fi
echo "OK: nettsiden og API-et kjører $commit"

feil=0
stengt() { # beskrivelse, godtatte koder, curl-argumenter
  local navn="$1" godtatt="$2"; shift 2
  local k; k="$(kode "$@")"
  if [[ " $godtatt " == *" $k "* ]]; then echo "OK: $navn er stengt ($k)"
  else echo "::error::$navn svarte $k, ventet en av: $godtatt"; feil=1; fi
}
stengt "forsiden uten innlogging" "302 401" "$swa/"
stengt "/api/meg uten innlogging" "302 401" "$swa/api/meg"
stengt "/api/diagnose uten innlogging" "302 401" -X POST "$swa/api/diagnose"
stengt "direkte kall til Function App-en" "401 403" "$api/api/ping"
exit $feil

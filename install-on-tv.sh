#!/bin/bash
# Packages every 4lii TV app from source and installs it on the TV.
# Needs the webOS CLI (npm install -g @webos-tools/cli) and a TV added with: ares-setup-device (named "tv").
# Usage: ./install-on-tv.sh            all apps
#        ./install-on-tv.sh player files   only these apps
set -e
cd "$(dirname "$0")"
DEVICE=${DEVICE:-tv}
mkdir -p ipk
apps=("$@")
if [ ${#apps[@]} -eq 0 ]; then
  apps=(home player files web sat calendar weather photos gamepad today ambient screentime)
  for w in webapps/*/app; do apps+=("$(dirname "$w")"); done
fi
for a in "${apps[@]}"; do
  [ -f "$a/app/appinfo.json" ] || { echo "No app in $a"; exit 1; }
  if [ -d "$a/service" ]; then ares-package "$a/app" "$a/service" -o ipk >/dev/null
  else ares-package "$a/app" -o ipk >/dev/null; fi
  id=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['id'])" "$a/app/appinfo.json")
  f=$(ls -t ipk/${id}_*.ipk | head -1)
  echo "Installing $f"
  ares-install -d "$DEVICE" "$f"
done
ares-install -d "$DEVICE" --list

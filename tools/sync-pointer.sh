#!/bin/bash
# Copies tools/pointer.js (Magic Remote and mouse support) into every app and links it in the app's page.
cd "$(dirname "$0")/.."
for d in home player files web sat calendar weather photos gamepad today ambient screentime; do
  cp tools/pointer.js "$d/app/pointer.js"
  grep -q 'src="pointer.js"' "$d/app/index.html" || sed -i 's|</head>|<script src="pointer.js"></script>\n</head>|' "$d/app/index.html"
done
echo "pointer.js is in every app"

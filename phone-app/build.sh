#!/bin/bash
# Builds 4lii-tv-phone.apk without Gradle: aapt + javac + dx + zipalign + apksigner.
set -euo pipefail
cd "$(dirname "$0")"
T=${TOOLS:-~/.local/share/tvapp-tools}   # holds jdk-17* and sdk/ (aapt, dx, zipalign, apksigner, android-23 android.jar)
S=$T/sdk
JAVA_HOME=$(echo $T/jdk-17*)
export PATH=$JAVA_HOME/bin:$PATH
export LD_LIBRARY_PATH=$S/usr/lib/x86_64-linux-gnu/android:$S/usr/lib/x86_64-linux-gnu:$S/usr/lib
BT=$S/usr/lib/android-sdk/build-tools/debian
JAR=$S/usr/lib/android-sdk/platforms/android-23/android.jar
APKSIG_CP=$S/usr/share/java/apksigner.jar:$S/usr/share/java/apksig.jar

rm -rf build && mkdir -p build/gen build/classes assets

# The remote page gets LG's pairing message built in (WebView can't read local files with fetch).
python3 -I - <<'EOF'
import json
p = json.load(open('pairing.json'))
s = open('remote.src.html', encoding='utf-8').read().replace('/*PAIRING*/null', json.dumps(p))
open('assets/remote.html', 'w', encoding='utf-8').write(s)
EOF
cp pairing.json assets/pairing.json   # the screen-time monitor pairs with the TV using the same request

$BT/aapt package -f -m -M AndroidManifest.xml -S res -A assets -I "$JAR" -J build/gen -F build/app.unaligned.apk
javac -nowarn -source 8 -target 8 -encoding UTF-8 -bootclasspath "$JAR" -d build/classes \
  $(find src build/gen -name '*.java') 2>&1 | grep -v "bootstrap class path\|^1 warning\|source value 8\|target value 8\|To suppress warnings" || true
[ -f build/classes/com/alii/tvbrowser/CaptureService.class ] || { echo "javac failed"; exit 1; }
java -jar $BT/lib/dx.jar --dex --min-sdk-version=23 --output=build/classes.dex build/classes
(cd build && $BT/aapt add app.unaligned.apk classes.dex >/dev/null)
$BT/zipalign -f 4 build/app.unaligned.apk build/app.aligned.apk

# A signing key of our own, made once and kept next to the project (same key = updates install over the old app).
if [ ! -f keys/sign.jks ]; then
  mkdir -p keys && chmod 700 keys
  head -c 18 /dev/urandom | base64 | tr -d '/+=' > keys/pass && chmod 600 keys/pass
  keytool -genkeypair -keystore keys/sign.jks -storepass "$(cat keys/pass)" -keypass "$(cat keys/pass)" \
    -alias tv -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=4lii TV" >/dev/null 2>&1
fi
java -cp "$APKSIG_CP" com.android.apksigner.ApkSignerTool sign --ks keys/sign.jks --ks-pass file:keys/pass \
  --ks-key-alias tv --out 4lii-tv-phone.apk build/app.aligned.apk
java -cp "$APKSIG_CP" com.android.apksigner.ApkSignerTool verify --min-sdk-version 23 4lii-tv-phone.apk && echo "Signed OK"
ls -la 4lii-tv-phone.apk


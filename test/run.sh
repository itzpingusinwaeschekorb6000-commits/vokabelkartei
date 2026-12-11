#!/bin/bash
cd "$(dirname "$0")"; P=/home/pingus/Work/Projects/Apps/vokabelkartei
cp $P/app.js $P/app.css $P/beispiel.json .
sed 's#<script src="app.js"></script>#<script src="fake.js"></script><script src="app.js"></script><script src="drive.js"></script><script src="t.js"></script>#' $P/index.html > index.html
B=http://127.0.0.1:8765/index.html
go(){ echo "== $1 $2"; node cdp.mjs "$B?t=$1&$2" shots/t-$1.png 1200 900 ${3:-4500}; }
for x in ${@:-nicht undo beenden dup merge editor drop chat chatneu foto lesen tempo karte speicherfehler}; do case $x in
 dup|merge) go $x dup=1 6000;; chat) go chat fail1=1;; chatneu) go chatneu "" 7000;; foto) go foto same=1 6500;; lesen) go lesen slow=1500;; speicherfehler) go $x badwrite=1;; *) go $x "";; esac; done

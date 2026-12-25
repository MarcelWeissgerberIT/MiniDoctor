#!/usr/bin/env bash
# Rohaudio (assets-src/audio) -> spielfertige MP3s: Musik als nahtlose Schleife, Effekte ohne Stille am Anfang, Pegel normalisiert.
set -euo pipefail
cd "$(dirname "$0")/.."; S=assets-src/audio; O=../public/nachtglut/audio; mkdir -p $O
FF="ffmpeg -hide_banner -loglevel error -y"
loop(){ # name start length crossfade lufs kbps
  local n=$1 s=$2 l=$3 x=$4 v=$5 k=$6
  $FF -i $S/$n.mp3 -filter_complex "[0:a]atrim=$s:$(echo "$s+$l"|bc),asetpts=PTS-STARTPTS[a];[0:a]atrim=$(echo "$s+$l"|bc):$(echo "$s+$l+$x"|bc),asetpts=PTS-STARTPTS,afade=t=out:d=$x:curve=qsin[t];[a]afade=t=in:d=$x:curve=qsin[h];[h][t]amix=inputs=2:duration=first:normalize=0,loudnorm=I=$v:TP=-2,aresample=44100" -c:a libmp3lame -b:a ${k}k $O/$n.mp3; }
loop music_mine 4 84 6 -20 112
loop music_boss 3 68 4 -17 112
loop music_final 2 78 5 -16.5 112
$FF -i $S/music_end.mp3 -af "afade=t=out:st=96:d=4,loudnorm=I=-18:TP=-2,aresample=44100" -c:a libmp3lame -b:a 112k $O/music_end.mp3 # läuft einmal durch, keine Schleife
loop music_title 3 48 6 -20 112
loop amb 1 15 3 -28 80
for f in $S/vo_*.mp3; do $FF -i $f -af "loudnorm=I=-17:TP=-2,aecho=0.8:0.6:60|110:0.18|0.1" -ac 1 -ar 44100 -c:a libmp3lame -b:a 80k $O/$(basename $f); done
for f in $S/*.mp3; do n=$(basename $f .mp3); case $n in music_*|vo_*|amb) continue;; esac
  $FF -i $f -af "silenceremove=start_periods=1:start_threshold=-38dB,volume=-1dB" -ac 1 -ar 44100 -c:a libmp3lame -b:a 80k $O/$n.mp3; done
du -ch $O/*.mp3 | tail -1

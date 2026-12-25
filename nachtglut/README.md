# Nachtglut

Ein düsteres Hack-and-Slay fürs Handy: Eine Köhlerin trägt die letzte Glut des Tals in ein ertrunkenes Bergwerk hinab. Unten läutet jemand eine zersprungene Glocke. Eigene Welt, eigene Figuren, eigene Musik.

- **Endlose Tiefe:** Jede Sohle entsteht zufällig neu und wird schwerer. Auf jeder dritten wartet der Glöckner der Tiefe. Jeder Tod beim Boss schwächt ihn um 12 % (höchstens 60 %), und ein Lichtschacht führt zurück nach oben.
- **Endboss:** Auf Sohle 12 steht der Nachtgießer (drei Phasen). Nach dem Sieg folgen Epilog und Abspann, dann geht es mit Figur und Ausrüstung endlos weiter; auf jeder zwölften Sohle kehrt sein Schatten zurück.
- **Sohlen:** Ein Wächter versiegelt den Schacht. Dazu Glocken (drei Wellen, reiche Beute), Runensteine (Segen auf Zeit), Hinterhalte an Truhen und Sporenschlote, die auch Gegner treffen.
- **Kampf:** Dreierkette mit Zielhilfe, Glutlanze, Wirbel (ab Stufe 2), Erdbrand (ab Stufe 4), Rolle und Tränke.
- **Aufstieg:** Pro Stufe eine von drei Gaben wählen, ohne Höchststufe.
- **Beute:** vier Seltenheiten, sechs Plätze, schmieden bis +9, einschmelzen.
- **Spielstand** liegt im Browser (`localStorage`). Beim Tod verlierst du 25 % des Kupfers, nicht die Figur.

## Steuerung

| Handy | Tastatur | Aktion |
|---|---|---|
| links ziehen | WASD / Pfeile | laufen |
| große Taste (halten) | Maus / J / Leertaste | angreifen |
| Fähigkeitstasten | 1, 2, 3 | Lanze, Wirbel, Erdbrand |
| Stiefel | Umschalt | Rolle (kurz unverwundbar) |
| Flasche | Q | Trank |
| Taste in der Bildmitte | E | rasten, Glocke, Runenstein, hinabsteigen |
| Beutel | I / Tab | Tasche |

## Technik

`npm run dev` starten und `/nachtglut/` öffnen. Der Build legt die Seite unter `dist/nachtglut/` ab. `?debug` in der Adresse macht das Spielobjekt als `window.__game` zugänglich.

| Datei | Inhalt |
|---|---|
| `src/game.js` | Kampf, Gegner, Boss, Beute, Kamera, Licht |
| `src/dungeon.js`, `items.js`, `monsters.js`, `rng.js` | reine Logik, getestet in `test/nachtglut.test.js` |
| `src/shaft.js` | der Schacht für den Fall zwischen zwei Sohlen (Szenen: `play()` in `game.js`) |
| `src/world.js`, `stylize.js`, `fx.js`, `actor.js` | Darstellung mit three.js |
| `src/final.js` | Endboss: Angriffe, Phasen, Sieg |
| `src/intro.js`, `ending.js` | bebildertes Intro, Epilog und Abspann |
| `src/hud.js`, `input.js`, `audio.js` | Anzeige, Eingabe, Ton |
| `tools/` | macht aus den Rohdateien (`assets-src/`, nicht im Repo) die Dateien in `public/nachtglut/` |

Die Grafik regelt sich selbst herunter, wenn das Gerät unter 40 Bilder pro Sekunde fällt.

3D-Figuren und Animationen: Meshy über Higgsfield. Bilder, Musik, Geräusche und Stimmen: Higgsfield. Schriften: Grenze und Grenze Gotisch (OFL).

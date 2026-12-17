# Race Car Manager · Illustrierte Retro-Arcade

Maßstab ist das gemalte Titelbild in `art/ui/title-hd.jpg`. Vom sonnigen Vorort bis zur Umlaufbahn bleibt das Fahrzeug die klarste Form.

- **Klassenkarten** zeigen drei Ebenen. Hinten liegt ein heller Horizont mit wenig Kontrast. Zwei typische Motive rahmen die Strecke. Vorn steht das Fahrzeug in Teamfarben auf einem klaren Schlagschatten. Form und Farbe müssen auch bei 320 Pixel Breite erkennbar sein.
- **Fahrzeuge** haben eine dunkle Außenkante, gestufte Schatten und einen Lichtsaum oben links. Breitere Reifen, Verkleidung und Flügel machen den Aufstieg sichtbar. Das App-Symbol übernimmt die roten und blauen Flächen der Originalzeichnung mit 32 Farbstufen. `python tools/prep-arcade-icons.py` erstellt die vier Größen aus dem erhaltenen Original.
- **Farben** wechseln von Holz und Sonnengelb über Grün, Asphalt und Rennrot zu Nachtblau, Cyan und Violett. Gold markiert Hauptaktionen und Erfolge. Warnungen haben zusätzlich ein Symbol.
- **Bedienung** nutzt kräftige Systemschrift ab 12 Pixel und 44 Pixel große Schaltflächen. Pixelschrift bleibt Logo, Platzierung und kurzen Überschriften vorbehalten. HUD und Abzeichen nutzen kompakte, kontrastreiche Formen.
- **Rennen** halten Horizont und Kurvenausgang frei. Kerbs führen den Blick. Blaue Strömung zeigt Windschatten, ein kurzer goldener Impuls den Schwung. Die Kamera folgt weich. Seitliche Fahrten gehören in die Wiederholung.
- **Ton** verwendet dasselbe kurze Motiv, zuerst trocken und verspielt, später mit längerem Nachklang. Bei Funksprüchen tritt die Musik zurück.

FrameTone-Referenzen für die Gestaltung sind FT65 (Tiefenstaffelung), FT24 (Kurvenführung), FT17 (Weltraumfarben), FT35 (Bewegungslinien) und FT19 (klare Pixelsilhouetten).

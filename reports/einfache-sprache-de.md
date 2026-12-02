# Deutsche Fassung in Einfacher Sprache

## Umfang und Grundlage

- Eigene Ausgabe: `de-x-einfach` (Deutsch mit privater BCP-47-Kennung für diese Ausgabe).
- Startseite: `/de-x-einfach/`; Kapitel: `/book/de-x-einfach/`.
- Bedienung: In der Sprachauswahl steht nur „Deutsch“. Die Pebble-Checkbox „Einfache Sprache“ darunter wechselt zwischen beiden deutschen Fassungen derselben Seite. Ohne JavaScript gibt es dafür einen Link.
- Der Wechsel lädt die Seite mit dem Astro-Clientrouter ohne Überblendung nach. Der genaue Scrollabstand, Checkbox-Fokus und ein geöffnetes mobiles Menü bleiben erhalten. Es gibt keine Neuberechnung anhand der unterschiedlich langen Textabschnitte, damit die Seitennavigation möglichst ruhig bleibt. Nur beim Schalter im Footer bleibt stattdessen der Footer an derselben Bildschirmposition. Normale Links und Formulare nutzen weiterhin vollständige Seitennavigation. Zurück/Vorwärts verwaltet der Clientrouter. Seitenfunktionen werden nach dem Austausch neu eingerichtet; alte globale Listener und laufende Kapitelwiedergabe werden vorher aufgeräumt.
- Startseite, sechs Kapitel, Glossar mit allen 28 Begriffen und deutsche Bedienoberfläche.
- Grundlage: aktueller deutscher Inhalt und `reports/lesbarkeit-de.md` vom 2. Dezember 2026. Der Bericht zitiert teilweise ältere Texte. Deshalb wurden Hinweise am aktuellen Inhalt geprüft, nicht alte Zitate zurückkopiert.
- Die vorhandenen deutschen, englischen und slowenischen Texte bleiben unverändert.

## Redaktionelle Entscheidungen

- Lange Sätze und Einschübe aufteilen, Gedanken nacheinander erklären.
- Konkrete Verben und direkte Ansprache statt unnötiger Passivsätze und abstrakter Formulierungen.
- Fachbegriffe beim ersten Einsatz erklären. Namen von Werkzeugen bleiben auffindbar.
- Neutrale Personenbezeichnungen bevorzugen, ohne die angesprochenen Gruppen einzuschränken.
- Anleitungen, Quellen, Zahlen, Bildnachweise, Aufgaben und interaktive Fragen erhalten.
- Echte Zitate nicht stillschweigend umschreiben.
- Tabellenzellen und Rückmeldungen der Fragen ebenfalls vereinfachen.
- Wortschatzwarnungen und falsch zusammengezogene Textblöcke aus dem Bericht nicht automatisch als Fehler behandeln.
- Keine starre Grenze von zehn oder zwölf Wörtern. Ziel ist Einfache Sprache, nicht eine vollständige Umsetzung der Regeln für Leichte Sprache.

## Grenzen und weitere Prüfung

Diese Ausgabe ist ein redaktioneller Entwurf. Sie wurde nicht erneut mit der API aus dem Lesbarkeitsbericht bewertet. Es gibt keinen neuen HIX-Score und keine behauptete Zertifizierung oder Prüfung durch die Zielgruppe. Ein gemeinsamer Lesetest mit der Zielgruppe steht noch aus.

Verlinkte Quellen, eingebundene Grafiken und Videos sind nicht automatisch in Einfacher Sprache. Darauf weist die Startseite hin. Fehlende Bildbeschreibungen und Bildnachweise aus der bisherigen Fassung sind nicht erfunden worden und bleiben redaktionell zu ergänzen.

PDF und EPUB entstehen aus derselben Ausgabe mit den bestehenden Exportwerkzeugen. Für diese Ausgabe gibt es keine eigene Audioaufnahme. Die bestehende deutsche Aufnahme wird ihr nicht zugeordnet. Neue Textausgaben werden erst bei eigener Stimmenkonfiguration in die Audioplanung aufgenommen.

## Technische Prüfung

- Website-Build, Typecheck, Konfigurationsprüfung und Glossarprüfung erfolgreich.
- Alle vier Ausgaben sind in Suche, Sitemap und Sprachauswahl enthalten. Die neue Ausgabe hat zehn indexierte Seiten.
- Eigene Regressionstests prüfen Vollständigkeit, unabhängige Glossardefinitionen, deutsche Anführungszeichen und die Trennung von der Audioplanung.
- Struktur und Quellen der neuen Ausgabe werden gegen die aktuelle deutsche Grundlage geprüft. Die bestehenden Übersetzungsvergleiche Deutsch/Slowenisch gegen Englisch melden bereits Abweichungen bei Bildern und Quellen; diese bestehenden Ausgaben wurden nicht geändert.
- Lokale PDF-/EPUB-Erzeugung wurde wegen fehlender Python-Exportabhängigkeiten übersprungen. Die Downloadpfade sind eingerichtet, die Dateien müssen vor Veröffentlichung mit den Exportabhängigkeiten gebaut werden.

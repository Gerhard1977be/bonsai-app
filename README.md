# Bonsai-Sammlung – Web-App (PWA) v1.0

Läuft im Browser auf Handy und Computer, offline-fähig, Daten bleiben lokal auf dem Gerät (IndexedDB). Keine Abhängigkeiten, kein Build-Schritt.

## Funktionen
- Bäume mit Art, Stil, Alter, Herkunft, Einkaufspreis, Standort, Schale, Substrat, Gestaltungsziel, Status (aktiv/verkauft/abgegeben/eingegangen)
- Pflege-Einträge (Düngen inkl. Dünger, Umtopfen, Schnitt, Drahten …) mit optionalen Kosten
- Pflegetermine, auch wiederkehrend; «Erledigt» trägt die Pflege ein und setzt den nächsten Termin
- Fotos mit Datum als Zeitverlauf, Titelbild, Vergleich erstes ↔ neuestes Foto (Fotos werden auf max. 1600 px verkleinert)
- Gestaltungsnotizen mit Datum
- PDF der Sammlung (Daten → PDF erstellen → im Druckdialog «Als PDF sichern")
- Backup als eine JSON-Datei inkl. Fotos; Import auf neuem Gerät (zusammenführen oder ersetzen)

## Lokal ausprobieren
Service Worker brauchen http://localhost oder HTTPS:
    npx http-server . -p 8080   →  http://localhost:8080

## Auf dem Handy nutzen
Ordner auf einen HTTPS-Host legen (z. B. GitHub Pages, Netlify, Cloudflare Pages), URL am Handy öffnen,
dann iPhone: Teilen → «Zum Home-Bildschirm» / Android: ⋮ → «App installieren».

## Später in die App Stores
Mit Capacitor (capacitorjs.com) lässt sich derselbe Code in eine Android- und iOS-App verpacken.
Nötig: Apple Developer Program (99 USD/Jahr, Mac mit Xcode), Google Play Konto (25 USD einmalig).
Bei Updates von sw.js die VERSION erhöhen.

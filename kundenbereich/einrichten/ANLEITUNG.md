# Kundenbereich echt einschalten

Bis dahin läuft das Muster mit erfundenen Daten (Code immer `123456`). Es verschickt nichts und speichert nichts.

1. **Konto** bei supabase.com anlegen, neues Projekt, Region **Frankfurt (eu-central-1)**. Den Vertrag zur Auftragsverarbeitung (DPA) im Konto abschließen.
2. **SQL Editor:** `datenbank.sql` komplett einfügen und ausführen. Danach sich selbst eintragen: `insert into chefs values ('deine@adresse.de');`
3. **Authentication → Hooks:** „Before User Created“ einschalten, Funktion `nur_eingetragene` wählen. Sonst bekommt jede fremde Adresse einen Code.
4. **Authentication → E-Mail:** eigenen Mailversand (SMTP) eintragen, sonst gehen Codes nur an das eigene Team. Länge des Codes auf **6** stellen, gültig 10 Minuten. In den Vorlagen „Magic Link“ **und** „Confirm signup“ den Code einsetzen: `Ihr Code: {{ .Token }}`
5. **`konfig.js`:** Adresse und öffentlichen Schlüssel („anon“ oder „publishable“) eintragen. Nie den „service_role“- oder „secret“-Schlüssel.
6. Mit einer eigenen Test-Adresse einmal alles durchspielen, auch „nicht bezahlt“.
7. In der Datenschutzerklärung den Abschnitt „Kundenbereich“ freischalten.

**Im Alltag:** Kommt eine Zahlung fürs Pflege-Paket, trägst du unter „Bezahlt bis“ das neue Datum ein. Danach schließt der Bereich von selbst.

**Grenzen:** Im kostenlosen Tarif pausiert das Projekt nach etwa einer Woche ohne Nutzung und hat keine Sicherungen. Änderungen aus „Selbst bearbeiten“ gehen nicht sofort online: Du lädst die neue `index.html` hoch und hakst sie ab. `../bearbeiten.html` ist eine Kopie aus `Website-Business-2/vorlage` mit vier kleinen Anschlüssen (`KB`); wird die Vorlage geändert, hier nachziehen.

Prüfen: `bash datenbank.test.sh` (Regeln) und `NODE_PATH=$(npm root -g) node tests/kundenbereich.test.js` (Oberfläche).

# Connection Analyser (web app)

Find the right people in your LinkedIn network. Filter your connections by company, role and seniority by tapping the charts, then message or email them. It works in any browser on a phone or a computer, and can be installed like an app.

Private by design: the LinkedIn file is read in the browser, and everything is kept in that browser's storage on the device. There is no server, no account and no tracking.

## Files

| File | What it is |
|---|---|
| `index.html` | The whole interface: Get data, Analytics and Settings pages, and the message panel |
| `app.js` | The app logic: reading Connections.csv, roles and seniority, company merging, charts, filters, templates and settings |
| `zip.js` | Opens the LinkedIn ZIP (including ZIPs inside ZIPs) and finds Connections.csv |
| `platform.js` | Saves data in the browser (IndexedDB) |
| `sw.js` | Works offline after the first visit; on Android it also receives a ZIP shared from another app |
| `manifest.webmanifest`, `icons/` | App name, icons and colours used when it is installed on a home screen or desktop |

## Put it online (free)

It is a static site: upload the folder as it is. HTTPS is needed to install it as an app; all of these provide it.

- **Vercel or Netlify:** drag the `webapp` folder onto their "deploy" page, or connect a GitHub repo.
- **GitHub Pages:** push the files to a repository, then Settings → Pages → Deploy from branch.
- **Your own domain:** point it at any of the above in their domain settings.

To publish an update, upload the changed files and raise `V` at the top of `sw.js` (for example `ca-v1.0.1`), so installed copies pick up the new version.

## Try it on your computer

From inside the folder, run `python3 -m http.server 8000` and open http://localhost:8000. (Opening `index.html` directly works too, but offline mode and installing need a web address.)

## Install it

- **Android (Chrome):** menu ⋮ → Add to Home screen / Install app.
- **iPhone (Safari):** Share → Add to Home Screen.
- **Computer (Chrome or Edge):** the install icon at the right of the address bar.

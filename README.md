# Shift Checker

A small iPhone web app (PWA) that shows whether each worker is on shift on a given date, and what hours.

- **Day**: pick a date and see each worker's status, including overnight shifts finishing that morning.
- **Month**: a calendar with a bar per worker. Days when everyone is off are shaded green.
- **Settings**: name, colour, the repeating cycle (date of day 1 and each day's shift), plus one-off changes for holidays, swaps and overtime.
- **Share setup**: makes a link with the whole setup inside it. Opening the link offers to import it.

Data stays on each phone (localStorage). Nothing is sent to a server.

## Run locally
    npm test          # cycle maths tests (node --test)
    npm run serve     # http://localhost:8080

## Deploy (GitHub Pages)
Push to a GitHub repo, then go to Settings → Pages and deploy from the `main` branch root.
On the iPhone, open the URL in Safari, tap Share, then "Add to Home Screen".

Bump `VERSION` in `sw.js` on every deploy. Phones show the cached copy first and fetch the new files in the background, so an update appears the second time the app is opened.

On iPhone, a tapped share link opens in Safari, which keeps its data apart from the Home Screen app. To import into the installed app, paste the link into Settings → Import a shared setup.

# Reference Python API

These are the original Vercel Python serverless handlers (`simulate.py`, `chat.py`).
The deployed web app now runs the same SEIR engine in JavaScript
(`lib/epi.js`), both in the browser and behind the Next.js API routes in
`pages/api/`, so the site has no Python runtime dependency.

They are kept here as the reference implementation. To serve them as Vercel
functions again, move them back to a top-level `api/` folder and remove the
matching files from `pages/api/` (both cannot own `/api/simulate`).

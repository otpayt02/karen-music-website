# Asset map

- index.html is the served editor. app.py owns local API, data paths, print redirect and static mounts. import_service.py owns ingestion.
- static/startup-language-image.png, karen_logo.png, static/karen-music-logo.svg and static/favicon.svg supply identity. The existing print and event assets live under static/. src/tailwind.css supplies utility styles.
- songs.db, chart_code/, chart_hand/, chart_images/, imports/ and attachments/ are source or user data. Never bundle these with proof. Use KAREN_MUSIC_DATA_DIR for scratch work.
- screens/ contains only synthetic examples. The before set is main. New views have no before state.

- static/edition.css and static/score.svg provide the opening spread and editor styling. static/type contains Fontsource WOFF2 subsets of Fraunces, Instrument Sans, IBM Plex Mono, Noto Sans Myanmar and Noto Sans Thai with licenses. static/html2canvas.min.js is the MIT capture dependency, version 1.4.1.
- static/keys.js forwards touch shortcuts. static/packets.js isolates print rendering. static/director.css and static/director.js provide the responsive Director. static/terms.js and static/locale.js contain the reviewed-source list and unreviewed machine labels. No source-language strings are inferred.
- director.py owns analysis, the allowlisted scan inventory under chart_hand/Youth and director.sqlite3. Static PDFs, recordings, private captures and cloud credentials are not added to the branch.
- tests/handwriting contains OFL Latin subsets from Fontsource Patrick Hand, Kalam and Caveat for the import accuracy fixtures. Tools prefer existing Windows typefaces when installed.
- Screens are named by stage, view and viewport. Print images use a physical Letter render. The first audit paragraph describes the pre-edit baseline.

- static/listening-worker.js performs local listening estimates and approximate harmonic/percussive separation. static/locale.css styles language modes. pytest.ini sets the local import path for backend tests.

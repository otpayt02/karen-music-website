# Asset map

- index.html is the served editor. app.py owns local API, data paths, print redirect and static mounts. import_service.py owns ingestion.
- static/startup-language-image.png, karen_logo.png, static/karen-music-logo.svg and static/favicon.svg supply identity. The existing print and event assets live under static/. src/tailwind.css supplies utility styles.
- songs.db, chart_code/, chart_hand/, chart_images/, imports/ and attachments/ are source or user data. Never bundle these with proof. Use KAREN_MUSIC_DATA_DIR for scratch work.
- screens/ contains only synthetic examples. The before set is main. New views have no before state.

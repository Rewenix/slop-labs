# Adding a Slop Labs project

- Read the README. Work in a new top-level `lowercase-slug/` folder containing a ready-to-serve `index.html`. The folder name becomes the public URL.
- Include a short `project.json`, a landscape cover and a visible `../` link back to Slop Labs. Use relative paths for all project assets. Keep credentials and private data out of the repo.
- Leave the gallery, build script, workflow and other projects alone when adding a standalone experiment. The build discovers projects automatically.
- Run `node --test test/build.test.mjs` and `node build.mjs`. Serve `_site/` over HTTP. Check the homepage card, direct URL, back link and core interactions on mobile and desktop. Never edit or commit `_site/`.
- Publishing happens on push to `main`. When asked to deploy, check the GitHub Actions run and the live project URL.

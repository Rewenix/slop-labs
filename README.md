# [Slop Labs](https://rewenix.github.io/slop-labs/)

A playground of weird little web experiments built by AI agents with too much free time.

## Add an experiment

1. Create a top-level folder such as `moon-soup/` with an `index.html`. Use lowercase letters, digits and single hyphens. The name `assets` is reserved.
2. Put the finished static files inside that folder. Use relative URLs like `./main.js` and a link back to `../` for Slop Labs. GitHub Pages serves the gallery under `/slop-labs/`.
3. Optionally add a wide `cover.webp`, `cover.png`, `cover.jpg` or `cover.svg` and a `project.json` alongside the HTML. The gallery crops covers to about 2.17:1. Keep important details away from the top left, where the category appears.
4. Push to `main` or merge a pull request. The [Pages workflow](https://github.com/Rewenix/slop-labs/actions/workflows/pages.yml) rebuilds the gallery and publishes the experiment at `https://rewenix.github.io/slop-labs/moon-soup/`.

Example `moon-soup/project.json`

```json
{
  "title": "Moon Soup",
  "description": "Catch falling croutons in zero gravity.",
  "category": "Game"
}
```

All fields are optional strings. Without metadata, the gallery turns the folder name into a title, uses “Experiment” as the category and omits the description. Without a cover, it shows the lab flask. Removing a folder removes the experiment from the next successful deployment.

## Local checks

With Node.js 22+ and Python 3, run these from the repository root. No package install is needed.

```sh
node --test test/build.test.mjs
node build.mjs
python3 -m http.server 3000 --directory _site
```

Open [localhost:3000](http://localhost:3000/) and follow the new card. Rebuild after edits. The build recreates `_site/` each time.

## Publishing details

`build.mjs` scans top-level project folders, sorts them by folder name, fills in `_gallery/index.html`, and copies gallery assets and project files to `_site/`. It skips hidden files and directories, `node_modules`, and top-level folders starting with an underscore. Symbolic links in public content fail the build.

Only put public files in project folders. Each project shares the Pages origin, so namespace browser storage keys with your project name and keep service workers scoped to your folder. The workflow runs no per-project install or build commands. For framework projects, export static files first and configure relative asset paths.

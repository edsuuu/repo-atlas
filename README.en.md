# repostroll

One command reads a Git repository and writes a navigable 3D map as a single HTML file. Folders are districts and files are buildings: area is lines of code, height is number of commits, color is last change (or language). Every place you visit becomes a numbered stop, linked by a path along the streets. The interface and messages are in Brazilian Portuguese. [Leia em português](README.md).

## Run

Requires Git 2.45+ and Node 22.18+. Not on npm yet.

```
git clone https://github.com/edsuuu/repostroll
cd repostroll
npm ci
npm run build
node dist/cli.js /path/to/repository
```

Options: `-o <file.html>`, `--no-open`, `--since <date>`, `--share`, `--editor <vscode|zed|cursor>`, `--json`, `--help`.

## Privacy

By default the file contains the absolute folder path, author names (no e-mail addresses) and the branch name. Use `--share` before attaching or publishing it. File and folder names are always part of the map. The page makes no network requests. See [SECURITY.md](SECURITY.md) (Portuguese).

## Known limits

Dependencies are read for Rust, TypeScript/JavaScript, Python, Go and PHP only, as an approximation. Renames are not followed. The index shows only the top three authors of a folder; for the full list use `git shortlog`. Tested on macOS (Apple Silicon) with Chrome and Playwright's Chromium, Firefox and WebKit, from 320 to 1920 px. The Safari app, screen readers, real touch devices, Linux and Windows are untested. Full list in [README.md](README.md#limites-conhecidos).

## License

[Apache-2.0](LICENSE). Third-party components in [NOTICE](NOTICE).

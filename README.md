# Unity Build Log

A small **native Windows desktop app** for taking notes across Unity tutorials.
Notes are saved on your computer. An "AI decides" option uses **your own Claude
API key** to auto-clean and categorize each note. Built with **Tauri** (tiny app,
no bundled browser).

---

## What you need to install (one time)

These install globally and are reused by every future Tauri project — they are
**not** copied into each app, so they don't pile up.

1. **Node.js** (LTS) — https://nodejs.org  → download, run installer, click through.
2. **Rust** — https://www.rust-lang.org/tools/install → run `rustup-init.exe`, accept defaults.
3. **Microsoft C++ Build Tools** — Rust's installer will prompt you if these are
   missing. If not, get "Desktop development with C++" from the Visual Studio
   Build Tools installer: https://visualstudio.microsoft.com/visual-cpp-build-tools/
4. **WebView2** — already on Windows 10/11. If missing, Tauri prompts you.

To confirm Node and Rust are ready, open a terminal and run:

```
node -v
cargo -v
```

Both should print a version number.

---

## Run the app (development)

Open a terminal **in this project folder** and run:

```
npm install
npm run tauri dev
```

- `npm install` downloads the frontend dependencies (creates `node_modules/`).
- `npm run tauri dev` compiles the Rust backend and opens the app in its own window.
  The first compile takes a few minutes; later runs are fast.

---

## Add your Claude API key (to enable AI organizing)

1. Get a key at https://console.anthropic.com  (Billing → add a little credit;
   you can also set a monthly spending cap there so it can never surprise you).
2. In the app, click the **⚙ Settings** button (top right).
3. Paste your key, pick **Claude Haiku 4.5** (cheapest), click **Save**.
4. Click **Test key** to confirm it works.

Your key is stored in your OS app-data folder, **not** in this project folder,
so it can never be uploaded to GitHub by accident.

Without a key, the app still works — the "AI decides" option falls back to an
offline keyword categorizer, and you can always pick a category manually.

---

## Build the real installer (.exe)

When you're happy with it:

```
npm run tauri build
```

The finished Windows installer appears in:

```
src-tauri/target/release/bundle/nsis/
```

Double-click that `.exe` to install "Unity Build Log" like any Windows program.
It'll get a Start-menu entry and its own icon.

---

## Where your data lives

- Notes:     `%AppData%\com.kenny.unitybuildlog\entries.json`
- Settings:  `%AppData%\com.kenny.unitybuildlog\settings.json`

Use the in-app **Backup (.json)** button regularly. **Restore backup** loads a
backup on another machine or browser. **Export notes (.md)** gives a clean
readable file.

---

## Putting this on GitHub (when you're ready)

The `.gitignore` file already excludes the big/secret stuff (`node_modules`,
`target`, build output, any env/secret files). When you want to upload, ask me
and I'll walk you through it. The short version:

```
git init
git add .
git commit -m "First version of Unity Build Log"
# then create an empty repo on github.com and follow its "push existing repo" lines
```

Before your first `git commit`, run `git status` and make sure you do NOT see
`node_modules`, `target`, or any file with your API key in the list. If the
`.gitignore` is working, you won't.

---

## Swapping the AI model later

The AI call lives in one place: `organize_note` in `src-tauri/src/lib.rs`.
To use a different Claude model, change it in Settings. To experiment with a
free local model later (e.g. via Ollama), that's the only function we'd rewrite.

# WeeSearch!

A calm reader for research papers and articles. Open a PDF, a Word file or a web article, highlight passages by type (research question, method, result, key idea, limitation), write your own notes, and export everything to Obsidian.

It runs as a normal Windows app. No account, no AI, no internet needed for reading. Everything is saved on your own PC.

Made by Rafa Akter.

## Features

- Read PDFs, Word (.docx) files and web articles on a scroll-style page
- Highlight text in six colours, each with its own meaning
- Notes as floating bubbles on the page, or in the side panel
- Add an article from a link: WeeSearch downloads it and keeps only the readable text and pictures
- Export to Obsidian: one note per paper, or save straight into your vault
- Full backup (.zip) of all notes and files

## Where your things are saved

`Documents\WeeSearch`

| Folder | What is inside |
|---|---|
| `library\` | One `.json` file per paper with your highlights and notes |
| `files\` | The papers themselves (`.pdf`, and articles or Word files as `.html`) |

Export → **Open my WeeSearch folder** opens it. Back this folder up (or put it in OneDrive or Google Drive) and you never lose anything.

## Install (for users)

1. Go to the **Actions** tab of this repository and open the latest green run, or go to **Releases**.
2. Download **WeeSearch-Windows** and unzip it.
3. Run **WeeSearch-Setup** (installs it, adds a Start menu icon) or **WeeSearch-Portable** (runs without installing).

Windows may show "Windows protected your PC" because the app isn't signed (signing costs money). Click **More info → Run anyway**.

### Moving notes from the Claude version

In the old WeeSearch (inside Claude): Export → **Full backup (.zip)**. In the PC app: Export → **Restore a backup…** and pick that .zip file.

## How the code works

The app has three files you will edit:

| File | Job | Think of it as |
|---|---|---|
| `index.html` | Everything you see and click: the scroll, buttons, highlighting, notes | The front of a shop |
| `main.js` | Opens the window, saves files to your PC, downloads articles | The storeroom in the back |
| `preload.js` | A short list of what the window may ask `main.js` to do | The small window between them |

The window never touches your computer directly. When you highlight something, `index.html` calls `wee.save(...)`. `preload.js` passes that message to `main.js`, and `main.js` writes the file in `Documents\WeeSearch\library`. Keeping them apart is what makes the app safe.

Inside `index.html`:

- `<style>`: colours and layout
- the HTML in the middle: buttons and boxes
- `<script>`: what happens when you click. `const NATIVE` checks whether it is running as the PC app; `Store` decides where things are saved.

`package.json` lists the outside code WeeSearch uses:

- **pdf.js** (Mozilla): draws PDF pages
- **mammoth**: turns Word files into a web page
- **Readability** (Mozilla): pulls the article out of a messy web page
- **DOMPurify**: removes anything unsafe from downloaded pages
- **JSZip**: makes .zip files
- **Electron**: turns a web page into a Windows app
- **electron-builder**: packs it into an .exe

## Run it on your own PC (for learning)

You need [Node.js](https://nodejs.org) (the LTS version) and this folder.

```
npm install     # downloads the outside code into node_modules (once)
npm start       # opens WeeSearch
```

Change something in `index.html`, close the app, and `npm start` again to see the change.

To build the .exe yourself: `npm run dist`. It appears in the `dist` folder. Usually you don't need to: GitHub builds it every time you push (see `.github/workflows/build.yml`).

## Make a release

In VS Code's terminal:

```
git tag v1.0.1
git push --tags
```

GitHub builds the app and puts the .exe files on the **Releases** page. Change `"version"` in `package.json` to match.

## License

MIT

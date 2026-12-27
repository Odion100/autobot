// CAPTURE THE STELLAR LOGOS — `node_modules/.bin/electron brand/capture.cjs` from the repo root.
//
// Renders brand/stellar-logos.html in an offscreen window and photographs each figure three
// ways: transparent (the usable asset), dark ground, light ground. Every PNG lands beside the
// source, so the folder is the whole brand: geometry in, pictures out, regenerable forever.
//
// TRANSPARENCY IS VERIFIED, NOT ASSUMED: capturePage on a transparent window has had quirks
// across Electron versions, so after writing each transparent PNG this checks the file's
// colour type byte actually carries alpha and says so either way.
const fs = require("fs");
const path = require("path");
const { app, BrowserWindow } = require("electron");

const HERE = __dirname;
const FIGURES = ["mark", "node", "system"];
const GROUNDS = [
  { name: "transparent", cls: "", transparent: true },
  { name: "dark", cls: "dark", transparent: false },
  { name: "light", cls: "light", transparent: false },
];

app.whenReady().then(async () => {
  // ONE offscreen transparent window for every ground: the dark and light grounds are the
  // page's own body classes painting an opaque background, so the window never has to be
  // recreated — a second BrowserWindow after an offscreen one failed its load outright
  // (ERR_FAILED -2, measured here 2026-12-27), and one window sidesteps that entirely.
  const win = new BrowserWindow({
    width: 1700, height: 560, show: false,
    transparent: true,
    frame: false,
    webPreferences: { offscreen: true },
  });
  await win.loadFile(path.join(HERE, "stellar-logos.html"));
  for (const ground of GROUNDS) {
    await win.webContents.executeJavaScript(
      `document.body.className = ${JSON.stringify(ground.cls)}; true`
    );
    await new Promise((r) => setTimeout(r, 600));
    for (const fig of FIGURES) {
      const rect = await win.webContents.executeJavaScript(
        `(() => { const r = document.getElementById(${JSON.stringify(fig)}).getBoundingClientRect();
           return { x: Math.floor(r.x) - 10, y: Math.floor(r.y) - 10,
                    width: Math.ceil(r.width) + 20, height: Math.ceil(r.height) + 20 }; })()`
      );
      const img = await win.capturePage(rect);
      const out = path.join(HERE, `stellar-${fig}-${ground.name}.png`);
      fs.writeFileSync(out, img.toPNG());
      let note = "";
      if (ground.transparent) {
        // PNG colour type is byte 25 of the file (IHDR): 6 = truecolour with alpha.
        const colourType = fs.readFileSync(out)[25];
        note = colourType === 6 ? " · alpha carried" : ` · NO ALPHA (colour type ${colourType}) — use the dark/light grounds`;
      }
      console.log(`  stellar-${fig}-${ground.name}.png ${img.getSize().width}x${img.getSize().height}${note}`);
    }
  }
  win.destroy();
  app.exit(0);
});

// CAPTURE THE STELLAR LOGOS — `node_modules/.bin/electron brand/capture.cjs` from the repo root.
//
// THE EXACT IMAGES, NOT RECREATIONS — his correction 2026-12-27: "I didn't say can you recreate
// it, I said can you get THAT image." Each capture loads the REAL page, hides everything except
// the element itself, makes the ground transparent, zooms the renderer (vector CSS + SVG, so
// zoom is resolution, not blur), and photographs the element with its glow riding as alpha:
//
//   stellar-mark.png    — the mark, exactly as home-c draws it at the chart's centre
//   stellar-node.png    — the node logo: the corner icon exactly as home-n2 wears it
//   stellar-system.png  — a node in the distance, exactly as home-n1 draws it (text hidden)
//
// All transparent; alpha is verified from the written file's own bytes, never assumed.
const fs = require("fs");
const path = require("path");
const { app, BrowserWindow, ipcMain } = require("electron");

const ROOT = path.join(__dirname, "..", "electron");
ipcMain.handle("tabs", () => ({ apps: [] }));
ipcMain.on("app:theme", (e) => { e.returnValue = { dark: true }; });
ipcMain.on("home:version", (e) => { e.returnValue = "c"; });
ipcMain.handle("home:nodes", () => ({ known: null }));

const ZOOM = 6;
const PAD = 30; // CSS px of breathing room so the glow is not clipped

const TARGETS = [
  { page: "home-c.html", selector: ".core .mark", out: "stellar-mark.png" },
  { page: "home-n2.html", selector: "#nodebtn .nicon", out: "stellar-node.png", margin: 12 },
  { page: "home-n1.html", selector: ".distance .dnode", out: "stellar-system.png",
    alsoHide: ".dname, .daccess" },
];

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1400, height: 1100, show: false,
    transparent: true, frame: false,
    webPreferences: { preload: path.join(ROOT, "home-preload.cjs"), contextIsolation: true, sandbox: false, offscreen: true },
  });

  for (const t of TARGETS) {
    await win.webContents.setZoomFactor(1);
    await win.loadFile(path.join(ROOT, t.page));
    await new Promise((r) => setTimeout(r, 900));

    // Strip the world down to the element: transparent ground, everything hidden, the target
    // made visible again (visibility inherits down) and parked top-left so zoom cannot push
    // it off the window.
    await win.webContents.executeJavaScript(`(() => {
      const s = document.createElement("style");
      s.textContent = [
        "html, body { background: none !important; }",
        "body > * { visibility: hidden !important; }",
        ${JSON.stringify(t.alsoHide ? "" : "")} ,
      ].join("\\n");
      document.head.appendChild(s);
      const el = document.querySelector(${JSON.stringify(t.selector)});
      el.style.visibility = "visible";
      el.style.position = "fixed";
      el.style.left = "${PAD}px";
      el.style.top = "${PAD}px";
      el.style.margin = "0";
      el.style.transform = "none";
      ${t.alsoHide ? `for (const h of el.querySelectorAll(${JSON.stringify(t.alsoHide)})) h.style.visibility = "hidden";` : ""}
      const r = el.getBoundingClientRect();
      return { w: r.width, h: r.height };
    })()`).then(async (r) => {
      await win.webContents.setZoomFactor(ZOOM);
      await new Promise((rs) => setTimeout(rs, 500));
      const rect = {
        x: 0, y: 0,
        width: Math.ceil((r.w + PAD * 2) * ZOOM),
        height: Math.ceil((r.h + PAD * 2) * ZOOM),
      };
      const shot = await win.capturePage(rect);
      // TRIM BY THE IMAGE'S OWN ALPHA — scan the bitmap for where content actually is and crop
      // to that plus a small margin. Geometry arithmetic (zoom × scale × pad) was wrong twice
      // in two different ways; the pixels cannot be.
      const { width: W, height: H } = shot.getSize();
      const bmp = shot.toBitmap(); // BGRA
      let minX = W, minY = H, maxX = -1, maxY = -1;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (bmp[(y * W + x) * 4 + 3] > 0) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      const M = 24; // image px of margin around the content
      const img = maxX < 0 ? shot : shot.crop({
        x: Math.max(0, minX - M),
        y: Math.max(0, minY - M),
        width: Math.min(W, maxX - minX + 1 + M * 2),
        height: Math.min(H, maxY - minY + 1 + M * 2),
      });
      const out = path.join(__dirname, t.out);
      fs.writeFileSync(out, img.toPNG());
      const colourType = fs.readFileSync(out)[25]; // PNG IHDR colour type: 6 = truecolour + alpha
      console.log(`  ${t.out} ${img.getSize().width}x${img.getSize().height}` +
        (colourType === 6 ? " · alpha carried" : ` · NO ALPHA (colour type ${colourType})`));
    });
  }
  app.exit(0);
});

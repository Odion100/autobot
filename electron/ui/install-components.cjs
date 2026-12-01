// RFC-080 slice 3 — INSTALL THE COMPONENT LIBRARY FOR THE CHROME TO CONSUME.
//
// The library lives in the systemview repo (`src/components/`, RFC-080's topology decision) and
// emits a self-contained esbuild bundle. SystemView's own window source-imports the components
// and shares its React 17; autobot's chrome is React 19, so it consumes the BUNDLE instead —
// its own runtime rides inside it, sealed behind the shadow boundary, which is what makes the
// version mismatch a byte cost rather than a correctness one.
//
// IT IS COPIED IN, NOT FETCHED. The RFC's "no UI code crossing a connection" line is binding, and
// the chrome is loaded with `loadFile(ui/dist/index.html)` over `file://` — where a runtime ESM
// `import()` of a sibling bundle is blocked by the opaque origin anyway. So the bundle is installed
// as a build input and goes through autobot's own vite, which also means the chrome's output holds
// only what the chat actually reaches (the heavy chat is a dynamic import in the entry).
//
// THE SOURCE PATH IS NOT HARDCODED: the harness already knows where every project lives, so this
// reads `~/.autobot/projects.json` — the same registry the shell resolves a project code with.
const fs = require("fs");
const os = require("os");
const path = require("path");

const DEST = path.join(__dirname, "vendor", "sv-components");
const PROJECT = "systemview-test";

function sourceDir() {
  if (process.env.SV_COMPONENTS) return path.resolve(process.env.SV_COMPONENTS);
  let map = {};
  try {
    map = JSON.parse(fs.readFileSync(path.join(os.homedir(), ".autobot", "projects.json"), "utf8")) || {};
  } catch {
    die(`cannot read ~/.autobot/projects.json, so there is no way to find ${PROJECT} — set SV_COMPONENTS to the bundle directory`);
  }
  const repo = map[PROJECT];
  if (!repo) die(`no "${PROJECT}" in ~/.autobot/projects.json — register it, or set SV_COMPONENTS to the bundle directory`);
  return path.join(path.resolve(repo), "components.build");
}

// LOUD, WITH THE NEXT COMMAND IN IT. A missing bundle is the ordinary case on a fresh checkout, so
// the failure has to say what to run rather than leaving a vite error to be decoded later.
function die(why) {
  console.error(`install-components: ${why}`);
  process.exit(1);
}

const src = sourceDir();
if (!fs.existsSync(path.join(src, "lib.entry.js")))
  die(`no lib.entry.js in ${src} — build it first: (cd <systemview> && yarn build:components)`);

fs.rmSync(DEST, { recursive: true, force: true });
fs.mkdirSync(path.dirname(DEST), { recursive: true });
fs.cpSync(src, DEST, { recursive: true });

const files = fs.readdirSync(DEST).filter((f) => f.endsWith(".js"));
const bytes = files.reduce((n, f) => n + fs.statSync(path.join(DEST, f)).size, 0);
console.log(
  `install-components: ${files.length} modules, ${(bytes / 1048576).toFixed(2)} MB installed\n` +
    `  from ${src}\n  to   ${path.relative(process.cwd(), DEST)}`
);

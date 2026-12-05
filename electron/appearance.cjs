// LIGHT AND DARK — whose decision reaches a website.
//
// His, 2026-12-05: "We have our own toggle for light and dark mode. But then they got the system's
// light and dark mode. Now you visit websites and they respond to the system's light and dark mode,
// but I want them to respond to OURS. Can we apply ours? Maybe even toggle the system, optionally."
//
// TWO DIFFERENT THINGS WERE BOTH CALLED "THE THEME" HERE and only one of them ever reached a page
// the shell did not write:
//
//   1. OUR pages — the chrome, the landing page, the apps page, hosted apps — are told over IPC
//      (`broadcastTheme`). That has always worked and has nothing to do with this.
//   2. EVERY OTHER PAGE answers `prefers-color-scheme`, which Chromium decides, and Chromium was
//      taking it from macOS. So a website sat in the system's scheme no matter what the toggle in
//      the window said — which is exactly what he is describing.
//
// `nativeTheme.themeSource` is the one switch for (2): set it and every WebContents reports what we
// say. So the toggle finally means the same thing everywhere.
//
// AND THE SYSTEM ITSELF IS OPT-IN, deliberately. Flipping macOS changes every other app he has
// open, which is a thing to offer and never a thing to assume — so it is a setting that defaults
// off, and it is the only part of this that reaches outside the window.
const { execFile } = require("child_process");

/**
 * What Chromium should report to pages.
 * @param {"dark"|"light"|"system"} choice
 */
function themeSourceFor(choice) {
  // "system" is a real position, not an absence: it hands the decision back to macOS, which is
  // what someone who likes their machine's schedule actually wants.
  return choice === "system" ? "system" : choice === "light" ? "light" : "dark";
}

/** Our own pages take a boolean; "system" has to resolve against what the OS currently says. */
const darkFor = (choice, systemIsDark) => (choice === "system" ? !!systemIsDark : choice !== "light");

/**
 * FLIP macOS ITSELF — opt-in, and the only thing here that leaves the window.
 * Best-effort: a refusal (no automation permission, a locked screen) is reported, never thrown,
 * because the in-window theme has already changed and must not be rolled back over it.
 */
function systemAppearanceCommand(dark) {
  // Split out so the command can be CHECKED without being RUN. Testing this by calling it would
  // flip his actual desktop — the same mistake as probing a Keychain read to see whether it works.
  return {
    bin: "/usr/bin/osascript",
    args: ["-e", `tell application "System Events" to tell appearance preferences to set dark mode to ${dark ? "true" : "false"}`],
  };
}

function setSystemAppearance(dark, cb = () => {}, exec = execFile) {
  if (process.platform !== "darwin") return cb(new Error("macOS only"));
  const { bin, args } = systemAppearanceCommand(dark);
  exec(bin, args, { timeout: 4000 }, (err) => cb(err || null));
}

module.exports = { themeSourceFor, darkFor, setSystemAppearance, systemAppearanceCommand };

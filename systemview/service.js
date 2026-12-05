// SystemLynx service that connects autobot to the SystemView hub.
// Run from the repo root: `npm run hub` (SystemView must be running — see SYSTEMVIEW_HOST).
import "dotenv/config";
import { App } from "systemlynx";
import SystemViewPlugin from "systemview-plugin";
import Autobot from "./modules/Autobot.js";
import Automation from "./modules/Automation.js";
import Test from "./modules/Test.js";
import fixture from "./modules/fixture.js";

const route = "autobot/api";
const port = process.env.AUTOBOT_SERVICE_PORT || 6100;
const connection = process.env.SYSTEMVIEW_HOST || "http://localhost:3000/systemview/api";

App.startService({ route, port })
  .module("Autobot", Autobot)
  .module("Automation", Automation)
  .module("Test", Test);

App.use(
  SystemViewPlugin({
    connection,
    specs: "./specs",
    projectCode: "autobot",
    serviceId: "Autobot",
    // Test-side logic, EXTENDED onto the Plugin module — the fixture server a spec's Before
    // stands its page on (what a user cannot do goes here, per the spec doctrine).
    module: fixture,
  })
);

console.log(`[autobot] SystemLynx service on :${port}/${route} → hub at ${connection}`);

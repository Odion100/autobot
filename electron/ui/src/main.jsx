import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { installAgentHost } from "./agentHostGlobal.js";
import "./app.css";

// Before the first render: the side panel mounts the library's chat, and the chat finds its
// conversation door on `window.systemview.agent` — published here so it exists before any
// component asks (the check is a render-time read, and a door that appears late reads as absent).
installAgentHost();

createRoot(document.getElementById("root")).render(<App />);

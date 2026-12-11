/*
 * Sky Hopper — entry point. Loaded as an ES module from index.html.
 */

import { init } from "./app.js";

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}

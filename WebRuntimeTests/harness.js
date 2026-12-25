"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const REPO_ROOT = path.resolve(__dirname, "..");
const CSS_PATH = path.join(
  REPO_ROOT,
  "Marketplace",
  "Resources",
  "WebRuntime",
  "marketplace.css"
);
const JS_PATH = path.join(
  REPO_ROOT,
  "Marketplace",
  "Resources",
  "WebRuntime",
  "marketplace.js"
);

const BUNDLED_CSS = fs.readFileSync(CSS_PATH, "utf8");
const BUNDLED_JS = fs.readFileSync(JS_PATH, "utf8");

function createRuntimeEnv({
  url = "https://www.facebook.com/marketplace/",
  html,
  layoutEnabled = true,
  quickMessageDelayMs,
  quickMessageDebounceMs,
}) {
  const messages = {
    routeChanged: [],
    blockedRoute: [],
    filtersStateChanged: [],
    openMessenger: [],
  };
  const redirects = [];

  const dom = new JSDOM(html, {
    url,
    runScripts: "outside-only",
    pretendToBeVisual: true,
    beforeParse(window) {
      window.webkit = {
        messageHandlers: {
          routeChanged: {
            postMessage(payload) {
              messages.routeChanged.push(JSON.parse(JSON.stringify(payload)));
            },
          },
          blockedRoute: {
            postMessage(payload) {
              messages.blockedRoute.push(JSON.parse(JSON.stringify(payload)));
            },
          },
          filtersStateChanged: {
            postMessage(payload) {
              messages.filtersStateChanged.push(JSON.parse(JSON.stringify(payload)));
            },
          },
          openMessenger: {
            postMessage(payload) {
              messages.openMessenger.push(JSON.parse(JSON.stringify(payload)));
            },
          },
        },
      };

      const runtimeConfig = {
        layoutEnabled,
        navigateTo(destinationURL) {
          redirects.push(destinationURL);
        },
      };
      if (typeof quickMessageDelayMs === "number") {
        runtimeConfig.quickMessageDelayMs = quickMessageDelayMs;
      }
      if (typeof quickMessageDebounceMs === "number") {
        runtimeConfig.quickMessageDebounceMs = quickMessageDebounceMs;
      }
      window.__marketplaceRuntimeConfig = runtimeConfig;
    },
  });

  const { window } = dom;
  const { document } = window;

  // Inject the exact bundled stylesheet into <style id="mp-runtime-style">
  // just as WebRuntimeInjector.swift does at document start.
  const styleEl = document.createElement("style");
  styleEl.id = "mp-runtime-style";
  styleEl.textContent = BUNDLED_CSS;
  (document.head || document.documentElement).appendChild(styleEl);

  // Execute the exact bundled document-start runtime script inside the JSDOM realm.
  window.eval(BUNDLED_JS);

  function clearRecordedEvents() {
    messages.routeChanged.length = 0;
    messages.blockedRoute.length = 0;
    messages.filtersStateChanged.length = 0;
    messages.openMessenger.length = 0;
    redirects.length = 0;
  }

  function reinjectScript() {
    window.eval(BUNDLED_JS);
  }

  function cleanup() {
    if (window.__marketplaceRuntime && typeof window.__marketplaceRuntime.destroy === "function") {
      window.__marketplaceRuntime.destroy();
    }
    window.close();
  }

  return {
    dom,
    window,
    document,
    messages,
    redirects,
    clearRecordedEvents,
    reinjectScript,
    cleanup,
  };
}

module.exports = {
  CSS_PATH,
  JS_PATH,
  BUNDLED_CSS,
  BUNDLED_JS,
  createRuntimeEnv,
};

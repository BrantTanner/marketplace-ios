"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  MARKETPLACE_BROWSE_HTML,
  MARKETPLACE_FEED_GRID_HTML,
  MARKETPLACE_LISTING_DETAIL_HTML,
  MARKETPLACE_FILTER_SIDEBAR_HTML,
  AUTH_AND_CONSENT_HTML,
} = require("./fixtures");
const { BUNDLED_CSS, BUNDLED_JS, createRuntimeEnv } = require("./harness");

const MARKETPLACE_HOME_URL = "https://www.facebook.com/marketplace/";
const EXPECTED_MOBILE_VIEWPORT =
  "width=device-width, initial-scale=1.0, maximum-scale=5.0, viewport-fit=cover";

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isHidden(window, element) {
  assert.ok(element, "Expected element to exist in fixture");
  return window.getComputedStyle(element).display === "none";
}

function dispatchElementClick(window, element) {
  const event = new window.MouseEvent("click", {
    bubbles: true,
    cancelable: true,
  });
  element.dispatchEvent(event);
  return event;
}

// ============================================================================
// 1. Bundled Asset Integrity (Zero Remote Loading & Semantic Selectors)
// ============================================================================

test("bundled CSS and JS contain no remote loading or obfuscated Facebook class names", () => {
  assert.ok(BUNDLED_CSS.trim().length > 0, "marketplace.css must not be empty");
  assert.ok(BUNDLED_JS.trim().length > 0, "marketplace.js must not be empty");

  // No remote imports or asset URLs in CSS.
  assert.doesNotMatch(BUNDLED_CSS, /@import/i);
  assert.doesNotMatch(BUNDLED_CSS, /url\(\s*['"]?https?:/i);

  // Every CSS rule block must be scoped under html.mp-layout-active
  // (with optional runtime-owned .mp-filters-open state modifier on html).
  const ALLOWED_ROOT_PREFIXES = [
    "html.mp-layout-active.mp-filters-open",
    "html.mp-layout-active",
  ];
  const cssWithoutComments = BUNDLED_CSS.replace(/\/\*[\s\S]*?\*\//g, "");
  const selectorBlocks = cssWithoutComments
    .split("}")
    .map((block) => block.split("{")[0].trim())
    .filter(Boolean);
  assert.ok(selectorBlocks.length > 0, "Expected at least one CSS rule block");
  for (const block of selectorBlocks) {
    for (const selector of block.split(",")) {
      const trimmed = selector.trim();
      const matchedPrefix = ALLOWED_ROOT_PREFIXES.find(
        (prefix) => trimmed === prefix || trimmed.startsWith(prefix + " ")
      );
      assert.ok(
        matchedPrefix,
        `Every stylesheet selector must be scoped under html.mp-layout-active; found: ${trimmed}`
      );
      // Guard against brittle obfuscated Facebook class names (e.g. .x1n2onr6, ._2s25)
      // outside quoted attribute values (e.g. href^="/home.php").
      const withoutScopeAndQuotedValues = trimmed
        .slice(matchedPrefix.length)
        .replace(/"[^"]*"|'[^']*'/g, '""');
      assert.doesNotMatch(
        withoutScopeAndQuotedValues,
        /\.[a-z0-9_-]+/i,
        `Selector must use semantic attributes instead of class names: ${trimmed}`
      );
    }
  }

  // No remote script loading or network calls in JS.
  assert.doesNotMatch(BUNDLED_JS, /<script/i);
  assert.doesNotMatch(BUNDLED_JS, /\bfetch\s*\(/i);
  assert.doesNotMatch(BUNDLED_JS, /\bXMLHttpRequest\b/i);
  assert.doesNotMatch(BUNDLED_JS, /\bimport\s*\(/i);
});

// ============================================================================
// 2. Auth, 2FA, Checkpoint, and Cookie-Consent Route Exemption
// ============================================================================

test("auth, 2FA, security checkpoint, and cookie-consent routes omit mp-layout-active and keep sign-in UI intact", () => {
  const authURLs = [
    "https://www.facebook.com/login",
    "https://www.facebook.com/login.php?next=https%3A%2F%2Fwww.facebook.com%2Fmarketplace%2F",
    "https://m.facebook.com/login/device-based/regular/login/",
    "https://www.facebook.com/two_step_verification/two_factor/",
    "https://www.facebook.com/two_factor/remember_browser/",
    "https://www.facebook.com/checkpoint/1501092823525282/",
    "https://www.facebook.com/checkpoint.php",
    "https://www.facebook.com/privacy/consent/gdp/?params=1",
    "https://www.facebook.com/cookie/consent_prompt/",
    "https://www.facebook.com/consent/",
    "https://www.facebook.com/recover/initiate/",
    "https://www.facebook.com/device-based/login/",
    "https://www.facebook.com/confirmemail.php?e=test",
  ];

  for (const authURL of authURLs) {
    const env = createRuntimeEnv({ url: authURL, html: AUTH_AND_CONSENT_HTML });
    try {
      const { window, document, messages, redirects } = env;

      assert.equal(
        document.documentElement.classList.contains("mp-layout-active"),
        false,
        `Expected mp-layout-active to be omitted on ${authURL}`
      );
      assert.equal(redirects.length, 0, `Expected no redirect on auth route ${authURL}`);
      assert.equal(messages.blockedRoute.length, 0);
      assert.deepEqual(messages.routeChanged, [{ url: authURL }]);

      // Even banner, home link, login form, inputs, and cookie dialog must stay visible.
      for (const id of [
        "auth-banner",
        "auth-home-link",
        "login-form",
        "email-input",
        "password-input",
        "twofa-code",
        "login-submit",
        "cookie-dialog",
        "accept-cookies",
      ]) {
        assert.equal(
          isHidden(window, document.getElementById(id)),
          false,
          `Expected #${id} to stay visible on auth route ${authURL}`
        );
      }

      // Calling setLayoutEnabled(true) explicitly must still respect auth-route exemption.
      window.__marketplaceRuntime.setLayoutEnabled(true);
      assert.equal(
        document.documentElement.classList.contains("mp-layout-active"),
        false,
        `Auth route ${authURL} must remain exempt even when setLayoutEnabled(true) is called`
      );
    } finally {
      env.cleanup();
    }
  }
});

// ============================================================================
// 3. Distraction-Free Chrome, Chat Docks, Non-Marketplace & Selling Hiding
// ============================================================================

test("Marketplace routes activate mp-layout-active and hide top nav, chat docks, non-Marketplace links, and selling prompts while preserving listings", () => {
  const allowedRoutes = [
    "https://www.facebook.com/marketplace/",
    "https://www.facebook.com/marketplace/item/111111111/",
    "https://www.facebook.com/marketplace/you/saved",
    "https://www.facebook.com/commerce/profile/999888/",
  ];

  for (const route of allowedRoutes) {
    const env = createRuntimeEnv({ url: route, html: MARKETPLACE_BROWSE_HTML });
    try {
      const { window, document, messages, redirects } = env;

      assert.equal(
        document.documentElement.classList.contains("mp-layout-active"),
        true,
        `Expected mp-layout-active on ${route}`
      );
      assert.equal(redirects.length, 0);
      assert.equal(messages.blockedRoute.length, 0);
      assert.deepEqual(messages.routeChanged, [{ url: route }]);

      // Top navigation bar chrome must be hidden.
      for (const id of ["top-nav", "fb-global-nav", "account-controls", "blue-bar"]) {
        assert.equal(
          isHidden(window, document.getElementById(id)),
          true,
          `Expected top nav element #${id} to be hidden on ${route}`
        );
      }

      // Floating web chat docks & "New message" popups must be hidden.
      for (const id of [
        "chat-dock-mw",
        "chat-tab",
        "chat-dock",
        "messenger-dock",
        "new-message-fab",
        "chat-launcher",
        "chat-complementary",
        "new-message-dialog",
      ]) {
        assert.equal(
          isHidden(window, document.getElementById(id)),
          true,
          `Expected chat element #${id} to be hidden on ${route}`
        );
      }

      // Non-Marketplace links must be hidden.
      for (const id of [
        "link-home-root",
        "link-home-php",
        "link-groups",
        "link-groups-abs",
        "link-watch",
        "link-watch-mobile",
        "link-reel",
        "link-reels",
        "link-gaming",
        "link-friends",
        "link-stories",
        "link-notifications",
        "link-profile-php",
      ]) {
        assert.equal(
          isHidden(window, document.getElementById(id)),
          true,
          `Expected non-Marketplace link #${id} to be hidden on ${route}`
        );
      }

      // v1 selling-only links & prompts must be hidden.
      for (const id of [
        "selling-create",
        "selling-create-item",
        "selling-create-abs",
        "selling-dashboard",
        "selling-create-btn",
        "selling-dashboard-prompt",
        "selling-pagelet",
      ]) {
        assert.equal(
          isHidden(window, document.getElementById(id)),
          true,
          `Expected v1 selling element #${id} to be hidden on ${route}`
        );
      }

      // Marketplace listings, Saved, Commerce seller profiles, and inline listing quick-message form must remain visible.
      for (const id of [
        "marketplace-feed",
        "listing-card-1",
        "listing-link-1",
        "sidebar-browse",
        "sidebar-saved",
        "sidebar-buying",
        "seller-commerce-profile",
        "inline-quick-message",
      ]) {
        assert.equal(
          isHidden(window, document.getElementById(id)),
          false,
          `Expected Marketplace content #${id} to remain visible on ${route}`
        );
      }
    } finally {
      env.cleanup();
    }
  }
});

test("runtime supports live layout toggle and survives Facebook overwriting <html> className", async () => {
  const env = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: MARKETPLACE_BROWSE_HTML,
  });

  try {
    const { window, document } = env;

    assert.equal(document.documentElement.classList.contains("mp-layout-active"), true);
    assert.equal(isHidden(window, document.getElementById("top-nav")), true);

    // Disabling custom layout (Diagnostics escape hatch) removes root class and restores chrome.
    window.__marketplaceRuntime.setLayoutEnabled(false);
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), false);
    assert.equal(isHidden(window, document.getElementById("top-nav")), false);
    assert.equal(isHidden(window, document.getElementById("chat-dock-mw")), false);

    // Re-enabling restores mp-layout-active immediately.
    window.__marketplaceRuntime.setLayoutEnabled(true);
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), true);
    assert.equal(isHidden(window, document.getElementById("top-nav")), true);

    // If Facebook hydration overwrites <html class="...">, MutationObserver re-asserts mp-layout-active.
    document.documentElement.className = "_9dls __fb-light-mode";
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), true);
    assert.equal(document.documentElement.classList.contains("__fb-light-mode"), true);
  } finally {
    env.cleanup();
  }
});

// ============================================================================
// 4. Client-Side SPA Interception (history.pushState, replaceState, popstate)
// ============================================================================

test("history.pushState and history.replaceState intercept blocked routes and allow Marketplace/auth transitions", () => {
  const env = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: MARKETPLACE_BROWSE_HTML,
  });

  try {
    const { window, document, messages, redirects, clearRecordedEvents } = env;
    clearRecordedEvents();

    const blockedPaths = [
      "/",
      "/home.php",
      "/groups/123456789/",
      "/watch/?v=42",
      "/reel/998877",
      "/reels/",
      "/friends",
      "/gaming",
      "/stories/555",
      "/notifications",
      "/profile.php?id=10001",
      "/jane.doe.42",
      "/marketplace/create",
      "/marketplace/create/item",
      "/marketplace/you/selling",
      "/marketplace/you/selling/active",
    ];

    for (const method of ["pushState", "replaceState"]) {
      for (const blockedPath of blockedPaths) {
        clearRecordedEvents();
        const urlBefore = window.location.href;

        window.history[method]({}, "", blockedPath);

        assert.equal(
          window.location.href,
          urlBefore,
          `${method} must prevent SPA URL from changing to ${blockedPath}`
        );
        assert.equal(
          messages.blockedRoute.length,
          1,
          `${method} must emit blockedRoute for ${blockedPath}`
        );
        assert.equal(
          messages.blockedRoute[0].url,
          new URL(blockedPath, MARKETPLACE_HOME_URL).href
        );
        assert.deepEqual(
          redirects,
          [MARKETPLACE_HOME_URL],
          `${method} must redirect blocked route ${blockedPath} to Marketplace`
        );
        assert.equal(messages.routeChanged.length, 0);
      }
    }

    // Allowed Marketplace and Commerce SPA transitions succeed, keep mp-layout-active, and emit routeChanged.
    clearRecordedEvents();
    window.history.pushState({}, "", "/marketplace/item/777/");
    assert.equal(window.location.href, "https://www.facebook.com/marketplace/item/777/");
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), true);
    assert.deepEqual(messages.routeChanged, [
      { url: "https://www.facebook.com/marketplace/item/777/" },
    ]);
    assert.equal(messages.blockedRoute.length, 0);
    assert.equal(redirects.length, 0);

    clearRecordedEvents();
    window.history.replaceState({}, "", "/marketplace/you/saved");
    assert.equal(window.location.href, "https://www.facebook.com/marketplace/you/saved");
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), true);
    assert.deepEqual(messages.routeChanged, [
      { url: "https://www.facebook.com/marketplace/you/saved" },
    ]);

    clearRecordedEvents();
    window.history.pushState({}, "", "/commerce/profile/456/");
    assert.equal(window.location.href, "https://www.facebook.com/commerce/profile/456/");
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), true);
    assert.deepEqual(messages.routeChanged, [
      { url: "https://www.facebook.com/commerce/profile/456/" },
    ]);

    // Transitioning to an auth or checkpoint path succeeds and immediately removes mp-layout-active.
    clearRecordedEvents();
    window.history.pushState({}, "", "/checkpoint/1501092823525282/");
    assert.equal(
      window.location.href,
      "https://www.facebook.com/checkpoint/1501092823525282/"
    );
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), false);
    assert.equal(isHidden(window, document.getElementById("top-nav")), false);
    assert.deepEqual(messages.routeChanged, [
      { url: "https://www.facebook.com/checkpoint/1501092823525282/" },
    ]);
    assert.equal(messages.blockedRoute.length, 0);
    assert.equal(redirects.length, 0);

    // Returning from auth back to Marketplace re-activates mp-layout-active.
    clearRecordedEvents();
    window.history.pushState({}, "", "/marketplace/");
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), true);
    assert.equal(isHidden(window, document.getElementById("top-nav")), true);
    assert.deepEqual(messages.routeChanged, [{ url: MARKETPLACE_HOME_URL }]);
  } finally {
    env.cleanup();
  }
});

test("popstate intercepts blocked history entries and syncs auth-safe root class", () => {
  const env = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: MARKETPLACE_BROWSE_HTML,
  });

  try {
    const { dom, window, document, messages, redirects, clearRecordedEvents } = env;
    clearRecordedEvents();

    // Simulate popstate onto an allowed Marketplace route.
    dom.reconfigure({ url: "https://www.facebook.com/marketplace/you/saved" });
    window.dispatchEvent(new window.PopStateEvent("popstate"));
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), true);
    assert.deepEqual(messages.routeChanged, [
      { url: "https://www.facebook.com/marketplace/you/saved" },
    ]);
    assert.equal(messages.blockedRoute.length, 0);
    assert.equal(redirects.length, 0);

    // Simulate popstate onto a login/auth route.
    clearRecordedEvents();
    dom.reconfigure({ url: "https://www.facebook.com/login" });
    window.dispatchEvent(new window.PopStateEvent("popstate"));
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), false);
    assert.deepEqual(messages.routeChanged, [{ url: "https://www.facebook.com/login" }]);
    assert.equal(redirects.length, 0);

    // Simulate popstate onto a blocked Groups route.
    clearRecordedEvents();
    dom.reconfigure({ url: "https://www.facebook.com/groups/456789/" });
    window.dispatchEvent(new window.PopStateEvent("popstate"));
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), false);
    assert.equal(messages.blockedRoute.length, 1);
    assert.equal(
      messages.blockedRoute[0].url,
      "https://www.facebook.com/groups/456789/"
    );
    assert.deepEqual(redirects, [MARKETPLACE_HOME_URL]);

    // Simulate popstate onto a blocked v1 selling route.
    clearRecordedEvents();
    dom.reconfigure({ url: "https://www.facebook.com/marketplace/you/selling" });
    window.dispatchEvent(new window.PopStateEvent("popstate"));
    assert.equal(messages.blockedRoute.length, 1);
    assert.equal(
      messages.blockedRoute[0].url,
      "https://www.facebook.com/marketplace/you/selling"
    );
    assert.deepEqual(redirects, [MARKETPLACE_HOME_URL]);
  } finally {
    env.cleanup();
  }
});

// ============================================================================
// 5. Capturing Anchor Click Interception
// ============================================================================

test("capturing click listener intercepts blocked Facebook links, v1 selling links, shimmed blocked links, and fb:// deep links", () => {
  const env = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: MARKETPLACE_BROWSE_HTML,
  });

  try {
    const { window, document, messages, redirects, clearRecordedEvents } = env;

    // Attach a bubbling click listener simulating React's delegated root click handler.
    let reactBubbleClicks = 0;
    document.body.addEventListener("click", () => {
      reactBubbleClicks += 1;
    });

    // 1. Blocked Facebook routes & v1 selling routes redirect to Marketplace and stop propagation.
    const redirectedClickTargets = [
      { id: "link-home-root", expectedURL: "https://www.facebook.com/" },
      { id: "link-groups", clickChild: true, expectedURL: "https://www.facebook.com/groups/123456789/" },
      { id: "link-groups-abs", expectedURL: "https://www.facebook.com/groups/localbuysell/permalink/999/" },
      { id: "link-watch", expectedURL: "https://www.facebook.com/watch/?v=42" },
      { id: "link-reel", expectedURL: "https://www.facebook.com/reel/12345" },
      { id: "link-friends", expectedURL: "https://www.facebook.com/friends/" },
      { id: "link-gaming", expectedURL: "https://www.facebook.com/gaming/" },
      { id: "link-stories", expectedURL: "https://www.facebook.com/stories/98765" },
      { id: "link-notifications", expectedURL: "https://www.facebook.com/notifications/" },
      { id: "link-regular-profile", clickChild: true, expectedURL: "https://www.facebook.com/jane.doe.42" },
      { id: "selling-create", expectedURL: "https://www.facebook.com/marketplace/create" },
      { id: "selling-create-item", clickChild: true, expectedURL: "https://www.facebook.com/marketplace/create/item" },
      { id: "selling-dashboard", expectedURL: "https://www.facebook.com/marketplace/you/selling" },
      { id: "shimmed-groups-link", expectedURL: "https://www.facebook.com/groups/555555" },
      { id: "shimmed-selling-link", expectedURL: "https://www.facebook.com/marketplace/create/item" },
    ];

    for (const target of redirectedClickTargets) {
      clearRecordedEvents();
      reactBubbleClicks = 0;

      const anchor = document.getElementById(target.id);
      const clickNode = target.clickChild ? anchor.firstElementChild : anchor;
      const event = dispatchElementClick(window, clickNode);

      assert.equal(event.defaultPrevented, true, `Expected click on #${target.id} to be prevented`);
      assert.equal(
        reactBubbleClicks,
        0,
        `Expected capture listener to block React bubbling for #${target.id}`
      );
      assert.equal(messages.blockedRoute.length, 1);
      assert.equal(messages.blockedRoute[0].url, target.expectedURL);
      assert.deepEqual(redirects, [MARKETPLACE_HOME_URL]);
    }

    // 2. Facebook native app deep links are silently blocked (NO redirect away from current listing).
    const deepLinkTargets = [
      { id: "deeplink-fb", expectedURL: "fb://profile/12345" },
      { id: "deeplink-fbapi", expectedURL: "fbapi://authorize" },
      { id: "deeplink-fbauth2", expectedURL: "fbauth2://authorize?client_id=1" },
      { id: "deeplink-fbshare", expectedURL: "fbshareextension://share" },
      { id: "shimmed-deeplink-fb", expectedURL: "fb://feed" },
    ];

    for (const target of deepLinkTargets) {
      clearRecordedEvents();
      reactBubbleClicks = 0;

      const anchor = document.getElementById(target.id);
      const event = dispatchElementClick(window, anchor);

      assert.equal(event.defaultPrevented, true, `Expected deep link #${target.id} to be prevented`);
      assert.equal(reactBubbleClicks, 0);
      assert.equal(messages.blockedRoute.length, 1);
      assert.equal(messages.blockedRoute[0].url, target.expectedURL);
      assert.equal(
        redirects.length,
        0,
        `Expected deep link #${target.id} to be silently blocked without redirecting`
      );
    }

    // 3. Allowed Marketplace, Commerce, UI hash/js anchors, and external links are NOT blocked by JS.
    const allowedClickTargets = [
      "listing-link-1",
      "seller-commerce-profile",
      "external-specs-link",
      "shimmed-external-link",
      "ui-hash-anchor",
      "ui-js-anchor",
    ];

    // Prevent jsdom's default link navigation error while verifying our runtime did NOT cancel the click.
    let observedDefaultPreventedByRuntime = null;
    document.body.addEventListener("click", (ev) => {
      observedDefaultPreventedByRuntime = ev.defaultPrevented;
      ev.preventDefault();
    });

    for (const id of allowedClickTargets) {
      clearRecordedEvents();
      reactBubbleClicks = 0;
      observedDefaultPreventedByRuntime = null;

      const anchor = document.getElementById(id);
      dispatchElementClick(window, anchor);

      assert.equal(
        observedDefaultPreventedByRuntime,
        false,
        `Expected allowed click on #${id} NOT to be cancelled by runtime`
      );
      assert.equal(reactBubbleClicks, 1, `Expected click on #${id} to bubble to React`);
      assert.equal(messages.blockedRoute.length, 0);
      assert.equal(redirects.length, 0);
    }
  } finally {
    env.cleanup();
  }
});

// ============================================================================
// 6. Direct Load on Blocked Route & Script Idempotency
// ============================================================================

test("direct load on a blocked route omits mp-layout-active, emits blockedRoute, and redirects to Marketplace", () => {
  const env = createRuntimeEnv({
    url: "https://www.facebook.com/groups/999999/",
    html: MARKETPLACE_BROWSE_HTML,
  });

  try {
    const { document, messages, redirects } = env;

    assert.equal(document.documentElement.classList.contains("mp-layout-active"), false);
    assert.equal(messages.blockedRoute.length, 1);
    assert.equal(messages.blockedRoute[0].url, "https://www.facebook.com/groups/999999/");
    assert.deepEqual(redirects, [MARKETPLACE_HOME_URL]);
    assert.equal(messages.routeChanged.length, 0);
  } finally {
    env.cleanup();
  }
});

test("re-injecting marketplace.js is idempotent and does not duplicate bridge events", () => {
  const env = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: MARKETPLACE_BROWSE_HTML,
  });

  try {
    const { window, messages, redirects, clearRecordedEvents, reinjectScript } = env;
    clearRecordedEvents();

    // Execute bundled script a second time.
    reinjectScript();

    window.history.pushState({}, "", "/groups/111/");
    assert.equal(messages.blockedRoute.length, 1);
    assert.equal(redirects.length, 1);

    clearRecordedEvents();
    window.history.pushState({}, "", "/marketplace/item/222/");
    assert.equal(messages.routeChanged.length, 1);
  } finally {
    env.cleanup();
  }
});

// ============================================================================
// 7. Mobile Viewport Enforcement & Zero Horizontal Overflow (Ticket #6)
// ============================================================================

test("enforces mobile viewport meta tag and overflow guards on Marketplace routes and restores cleanly on disable or auth", () => {
  // 1. Desktop viewport meta tag is updated to mobile viewport and restored on disable / auth.
  const feedEnv = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: MARKETPLACE_FEED_GRID_HTML,
  });

  try {
    const { window, document } = feedEnv;
    const viewportMeta = document.querySelector('meta[name="viewport"]');
    assert.ok(viewportMeta, "Expected viewport meta tag to exist");
    assert.equal(viewportMeta.getAttribute("content"), EXPECTED_MOBILE_VIEWPORT);

    // Zero horizontal overflow guards on html, body, [role="main"], and desktop flow wrapper.
    const htmlStyle = window.getComputedStyle(document.documentElement);
    const bodyStyle = window.getComputedStyle(document.body);
    const mainStyle = window.getComputedStyle(document.getElementById("marketplace-feed-main"));
    const wrapperStyle = window.getComputedStyle(document.getElementById("desktop-feed-wrapper"));

    assert.equal(htmlStyle.overflowX, "hidden");
    assert.equal(htmlStyle.maxWidth, "100vw");
    assert.equal(bodyStyle.overflowX, "hidden");
    assert.equal(bodyStyle.maxWidth, "100vw");
    assert.equal(mainStyle.overflowX, "hidden");
    assert.equal(mainStyle.maxWidth, "100%");
    assert.equal(mainStyle.minWidth, "0");
    assert.equal(wrapperStyle.overflowX, "hidden");
    assert.equal(wrapperStyle.maxWidth, "100%");
    assert.equal(wrapperStyle.minWidth, "0");

    // Disabling layout restores original desktop viewport content and removes overflow overrides.
    window.__marketplaceRuntime.setLayoutEnabled(false);
    assert.equal(viewportMeta.getAttribute("content"), "width=1024");
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), false);
    assert.notEqual(window.getComputedStyle(document.documentElement).overflowX, "hidden");
    assert.equal(
      window.getComputedStyle(document.getElementById("desktop-feed-wrapper")).minWidth,
      "1080px"
    );

    // Re-enabling restores mobile viewport and overflow guards.
    window.__marketplaceRuntime.setLayoutEnabled(true);
    assert.equal(viewportMeta.getAttribute("content"), EXPECTED_MOBILE_VIEWPORT);
    assert.equal(window.getComputedStyle(document.documentElement).overflowX, "hidden");

    // Navigating via SPA to an auth/checkpoint route restores original viewport cleanly.
    window.history.pushState({}, "", "/checkpoint/1501092823525282/");
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), false);
    assert.equal(viewportMeta.getAttribute("content"), "width=1024");
  } finally {
    feedEnv.cleanup();
  }

  // 2. When a Marketplace page has no initial viewport meta, runtime injects one and removes it when disabled.
  const noMetaEnv = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: MARKETPLACE_BROWSE_HTML,
  });
  try {
    const { window, document } = noMetaEnv;
    const createdMeta = document.querySelector('meta[name="viewport"]');
    assert.ok(createdMeta, "Expected runtime to inject viewport meta when absent");
    assert.equal(createdMeta.getAttribute("content"), EXPECTED_MOBILE_VIEWPORT);

    window.__marketplaceRuntime.setLayoutEnabled(false);
    assert.equal(
      document.querySelector('meta[name="viewport"]'),
      null,
      "Expected runtime-created viewport meta to be removed when layout is disabled"
    );
  } finally {
    noMetaEnv.cleanup();
  }

  // 3. Auth/login route never receives mobile viewport mutation or overflow overrides.
  const authHTMLWithViewport = AUTH_AND_CONSENT_HTML.replace(
    "<title>",
    '<meta name="viewport" content="width=980" /><title>'
  );
  const authEnv = createRuntimeEnv({
    url: "https://www.facebook.com/login",
    html: authHTMLWithViewport,
  });
  try {
    const { window, document } = authEnv;
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), false);
    assert.equal(
      document.querySelector('meta[name="viewport"]').getAttribute("content"),
      "width=980"
    );
    assert.notEqual(window.getComputedStyle(document.documentElement).overflowX, "hidden");
  } finally {
    authEnv.cleanup();
  }
});

// ============================================================================
// 8. Browse Feed Semantic Tagging & 2-Column Square-Thumbnail Reflow
// ============================================================================

test("browse feed tags repeating listing cards (including dynamically appended items) and reflows into a 2-column square-thumbnail grid", async () => {
  const env = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: MARKETPLACE_FEED_GRID_HTML,
  });

  try {
    const { window, document } = env;
    const grid = document.getElementById("feed-grid");
    assert.equal(grid.getAttribute("data-mp-browse-grid"), "true");

    // Verify computed 2-column edge-to-edge grid styles.
    const gridStyle = window.getComputedStyle(grid);
    assert.equal(gridStyle.display, "grid");
    assert.equal(
      gridStyle.getPropertyValue("grid-template-columns"),
      "repeat(2, minmax(0, 1fr))"
    );
    assert.equal(gridStyle.getPropertyValue("gap"), "6px");
    assert.equal(gridStyle.width, "100%");
    assert.equal(gridStyle.minWidth, "0");

    // Verify all 4 initial cards (normal, discounted + crossed-out, Free, multi-link) are tagged & styled.
    for (let idx = 1; idx <= 4; idx += 1) {
      const card = document.getElementById(`grid-card-${idx}`);
      const img = document.getElementById(`grid-img-${idx}`);
      const mediaBox = document.getElementById(`grid-media-box-${idx}`);
      const price = document.getElementById(`grid-price-${idx}`);
      const title = document.getElementById(`grid-title-${idx}`);

      assert.equal(card.getAttribute("data-mp-listing-card"), "true", `card ${idx}`);
      assert.equal(img.getAttribute("data-mp-listing-media"), "true", `img ${idx}`);
      assert.equal(mediaBox.getAttribute("data-mp-listing-media-box"), "true", `media box ${idx}`);
      assert.equal(price.getAttribute("data-mp-listing-price"), "true", `price ${idx}`);
      assert.equal(title.getAttribute("data-mp-listing-title"), "true", `title ${idx}`);

      const imgStyle = window.getComputedStyle(img);
      assert.equal(imgStyle.getPropertyValue("aspect-ratio"), "1 / 1");
      assert.equal(imgStyle.getPropertyValue("object-fit"), "cover");
      assert.equal(imgStyle.width, "100%");

      const priceStyle = window.getComputedStyle(price);
      assert.equal(priceStyle.fontWeight, "700");

      const titleStyle = window.getComputedStyle(title);
      assert.equal(titleStyle.minWidth, "0");
      assert.equal(titleStyle.overflow, "hidden");
    }

    // Crossed-out original price on card 2 must NOT be mis-tagged as the title.
    assert.equal(
      document.getElementById("grid-old-price-2").hasAttribute("data-mp-listing-title"),
      false
    );

    // Non-card spinner and sidebar listing link must NOT be tagged as listing cards.
    assert.equal(
      document.getElementById("feed-spinner").hasAttribute("data-mp-listing-card"),
      false
    );
    assert.equal(
      document.getElementById("sidebar-item-shortcut").hasAttribute("data-mp-listing-card"),
      false
    );

    // Simulate Facebook infinite scroll appending a burst of new listing cards dynamically.
    const spinner = document.getElementById("feed-spinner");
    for (let next = 5; next <= 7; next += 1) {
      const card = document.createElement("article");
      card.id = `grid-card-${next}`;
      card.className = "fb-desktop-card";
      card.innerHTML = `
        <a href="/marketplace/item/${next}0${next}0${next}0/">
          <div id="grid-media-box-${next}" class="fb-desktop-thumb-box">
            <img id="grid-img-${next}" src="https://scontent.xx.fbcdn.net/v/item-${next}.jpg" alt="Item ${next}" />
          </div>
          <div>
            <span id="grid-price-${next}">$${next * 25}</span>
            <span id="grid-title-${next}">Dynamically Loaded Item #${next}</span>
          </div>
        </a>
      `;
      grid.insertBefore(card, spinner);
    }

    // Wait for throttled MutationObserver pass (~50ms throttle).
    await wait(100);

    for (let next = 5; next <= 7; next += 1) {
      const card = document.getElementById(`grid-card-${next}`);
      const img = document.getElementById(`grid-img-${next}`);
      const price = document.getElementById(`grid-price-${next}`);
      const title = document.getElementById(`grid-title-${next}`);

      assert.equal(card.getAttribute("data-mp-listing-card"), "true", `dynamic card ${next}`);
      assert.equal(img.getAttribute("data-mp-listing-media"), "true", `dynamic img ${next}`);
      assert.equal(price.getAttribute("data-mp-listing-price"), "true", `dynamic price ${next}`);
      assert.equal(title.getAttribute("data-mp-listing-title"), "true", `dynamic title ${next}`);

      const imgStyle = window.getComputedStyle(img);
      assert.equal(imgStyle.getPropertyValue("aspect-ratio"), "1 / 1");
      assert.equal(imgStyle.getPropertyValue("object-fit"), "cover");
      assert.equal(window.getComputedStyle(price).fontWeight, "700");
    }

    // Disabling layout clears browse tags and restores desktop grid styling.
    window.__marketplaceRuntime.setLayoutEnabled(false);
    assert.equal(grid.hasAttribute("data-mp-browse-grid"), false);
    assert.equal(document.getElementById("grid-card-1").hasAttribute("data-mp-listing-card"), false);
    assert.equal(window.getComputedStyle(grid).display, "flex");
  } finally {
    env.cleanup();
  }
});

// ============================================================================
// 9. Listing Detail Split-Pane Semantic Tagging & Vertical Mobile Stack
// ============================================================================

test("listing detail split pane is semantically tagged and stacked vertically above seller details and quick-message box", async () => {
  const detailURL = "https://www.facebook.com/marketplace/item/555555555/";
  const env = createRuntimeEnv({
    url: detailURL,
    html: MARKETPLACE_LISTING_DETAIL_HTML,
  });

  try {
    const { window, document } = env;

    // Mobile viewport & overflow guards are active on listing detail page.
    assert.equal(
      document.querySelector('meta[name="viewport"]').getAttribute("content"),
      EXPECTED_MOBILE_VIEWPORT
    );
    assert.equal(window.getComputedStyle(document.documentElement).overflowX, "hidden");
    assert.equal(
      window.getComputedStyle(document.getElementById("detail-outer-wrapper")).minWidth,
      "0"
    );

    // Split container, photo gallery pane, and info pane are tagged accurately.
    const splitContainer = document.getElementById("detail-split-container");
    const mediaPane = document.getElementById("detail-media-pane");
    const infoPane = document.getElementById("detail-info-pane");

    assert.equal(splitContainer.getAttribute("data-mp-detail-layout"), "true");
    assert.equal(mediaPane.getAttribute("data-mp-detail-media"), "true");
    assert.equal(infoPane.getAttribute("data-mp-detail-info"), "true");

    // Computed styles stack photo gallery cleanly above details/seller/quick-message box.
    const splitStyle = window.getComputedStyle(splitContainer);
    const mediaStyle = window.getComputedStyle(mediaPane);
    const infoStyle = window.getComputedStyle(infoPane);

    assert.equal(splitStyle.display, "flex");
    assert.equal(splitStyle.flexDirection, "column");
    assert.equal(splitStyle.width, "100%");
    assert.equal(splitStyle.maxWidth, "100%");
    assert.equal(splitStyle.minWidth, "0");

    assert.equal(mediaStyle.order, "1");
    assert.equal(mediaStyle.width, "100%");
    assert.equal(mediaStyle.maxWidth, "100%");
    assert.equal(mediaStyle.minWidth, "0");

    assert.equal(infoStyle.order, "2");
    assert.equal(infoStyle.width, "100%");
    assert.equal(infoStyle.maxWidth, "100%");
    assert.equal(infoStyle.minWidth, "0");

    // Hero listing image fills mobile width cleanly while seller link & quick-message box remain visible.
    const heroImgStyle = window.getComputedStyle(document.getElementById("detail-hero-img"));
    assert.equal(heroImgStyle.width, "100%");
    assert.equal(heroImgStyle.getPropertyValue("object-fit"), "contain");

    assert.equal(isHidden(window, document.getElementById("detail-seller-profile-link")), false);
    assert.equal(isHidden(window, document.getElementById("detail-quick-message")), false);
    assert.equal(isHidden(window, document.getElementById("detail-message-input")), false);
    assert.equal(isHidden(window, document.getElementById("detail-message-send")), false);

    // Top nav and floating chat dock remain hidden on detail pages.
    assert.equal(isHidden(window, document.getElementById("top-nav")), true);
    assert.equal(isHidden(window, document.getElementById("chat-dock-mw")), true);

    // Diagnostics disable removes vertical stack reflow and restores original desktop split-pane layout & viewport.
    window.__marketplaceRuntime.setLayoutEnabled(false);
    assert.equal(splitContainer.hasAttribute("data-mp-detail-layout"), false);
    assert.equal(mediaPane.hasAttribute("data-mp-detail-media"), false);
    assert.equal(infoPane.hasAttribute("data-mp-detail-info"), false);
    assert.equal(window.getComputedStyle(splitContainer).flexDirection, "row");
    assert.equal(
      document.querySelector('meta[name="viewport"]').getAttribute("content"),
      "width=1280"
    );

    // Re-enabling restores vertical stack immediately.
    window.__marketplaceRuntime.setLayoutEnabled(true);
    assert.equal(splitContainer.getAttribute("data-mp-detail-layout"), "true");
    assert.equal(window.getComputedStyle(splitContainer).flexDirection, "column");

    // SPA navigation away from listing detail to browse feed cleans up stale detail tags.
    window.history.pushState({}, "", "/marketplace/");
    assert.equal(splitContainer.hasAttribute("data-mp-detail-layout"), false);
    assert.equal(mediaPane.hasAttribute("data-mp-detail-media"), false);
    assert.equal(infoPane.hasAttribute("data-mp-detail-info"), false);
  } finally {
    env.cleanup();
  }
});

test("dynamic SPA transition from browse feed to listing detail tags asynchronously rendered split pane via MutationObserver", async () => {
  const env = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: MARKETPLACE_FEED_GRID_HTML,
  });

  try {
    const { window, document } = env;
    assert.equal(
      document.getElementById("feed-grid").getAttribute("data-mp-browse-grid"),
      "true"
    );

    // Simulate tapping a listing card: React calls pushState, then asynchronously mounts the detail dialog.
    window.history.pushState({}, "", "/marketplace/item/777888999/");

    const detailDialog = document.createElement("div");
    detailDialog.id = "spa-detail-dialog";
    detailDialog.setAttribute("role", "dialog");
    detailDialog.setAttribute("aria-label", "Listing details");
    detailDialog.innerHTML = `
      <div id="spa-split" class="fb-spa-split">
        <div id="spa-info" class="fb-spa-info">
          <h1>Vintage Coffee Grinder</h1>
          <span>$45</span>
          <a href="/marketplace/profile/12345/">Seller Name</a>
          <form aria-label="Send seller a message">
            <input type="text" value="Is this available?" />
            <button type="submit">Send</button>
          </form>
        </div>
        <div id="spa-media" class="fb-spa-media">
          <img src="https://scontent.xx.fbcdn.net/v/grinder.jpg" alt="Coffee Grinder" />
          <button type="button" aria-label="Next photo">Next</button>
        </div>
      </div>
    `;
    document.body.appendChild(detailDialog);

    // Wait for throttled MutationObserver pass.
    await wait(100);

    const spaSplit = document.getElementById("spa-split");
    const spaMedia = document.getElementById("spa-media");
    const spaInfo = document.getElementById("spa-info");

    assert.equal(spaSplit.getAttribute("data-mp-detail-layout"), "true");
    assert.equal(spaMedia.getAttribute("data-mp-detail-media"), "true");
    assert.equal(spaInfo.getAttribute("data-mp-detail-info"), "true");

    // Even when info appears before media in source order, CSS order stacks media on top.
    assert.equal(window.getComputedStyle(spaSplit).flexDirection, "column");
    assert.equal(window.getComputedStyle(spaMedia).order, "1");
    assert.equal(window.getComputedStyle(spaInfo).order, "2");

    // Returning to Marketplace feed cleans up stale detail tags cleanly.
    window.history.pushState({}, "", "/marketplace/");
    assert.equal(spaSplit.hasAttribute("data-mp-detail-layout"), false);
    assert.equal(spaMedia.hasAttribute("data-mp-detail-media"), false);
    assert.equal(spaInfo.hasAttribute("data-mp-detail-info"), false);
    assert.equal(
      document.getElementById("feed-grid").getAttribute("data-mp-browse-grid"),
      "true"
    );
  } finally {
    env.cleanup();
  }
});

// ============================================================================
// 10. Slide-Over Marketplace Filter Drawer & Backdrop Scrim (Ticket #7)
// ============================================================================

test("filter sidebar is semantically tagged, hidden off-canvas by default, and slides over a dimmed backdrop when toggled", async () => {
  const env = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: MARKETPLACE_FILTER_SIDEBAR_HTML,
  });

  try {
    const { window, document, messages, clearRecordedEvents } = env;
    clearRecordedEvents();

    const sidebar = document.getElementById("marketplace-filter-sidebar");
    const main = document.getElementById("marketplace-feed-main");
    const feedGrid = document.getElementById("feed-grid");
    const globalNav = document.getElementById("fb-global-nav");
    const chatDock = document.getElementById("chat-dock-mw");

    // 1. Only the Marketplace filter sidebar is tagged (never global nav, chat dock, or main).
    assert.equal(sidebar.getAttribute("data-mp-filter-sidebar"), "true");
    assert.equal(globalNav.hasAttribute("data-mp-filter-sidebar"), false);
    assert.equal(chatDock.hasAttribute("data-mp-filter-sidebar"), false);
    assert.equal(main.hasAttribute("data-mp-filter-sidebar"), false);
    assert.equal(
      document.querySelectorAll('[data-mp-filter-sidebar="true"]').length,
      1
    );

    // 2. Hidden off-canvas by default (position: fixed removes it from flow so listings get 100% width).
    assert.equal(window.__marketplaceRuntime.isFiltersDrawerOpen(), false);
    assert.equal(document.documentElement.classList.contains("mp-filters-open"), false);
    assert.equal(document.documentElement.getAttribute("data-mp-filters-open"), "false");

    const closedSidebarStyle = window.getComputedStyle(sidebar);
    assert.equal(closedSidebarStyle.position, "fixed");
    assert.equal(closedSidebarStyle.transform, "translateX(-100%)");
    assert.equal(closedSidebarStyle.visibility, "hidden");
    assert.equal(closedSidebarStyle.pointerEvents, "none");

    // Listing feed occupies full screen width with 2-column grid.
    const mainStyle = window.getComputedStyle(main);
    assert.equal(mainStyle.width, "100%");
    assert.equal(mainStyle.maxWidth, "100%");
    assert.equal(feedGrid.getAttribute("data-mp-browse-grid"), "true");

    // Selling link inside the sidebar stays hidden.
    assert.equal(isHidden(window, document.getElementById("sidebar-create-selling")), true);

    // Single dimmed backdrop scrim exists and is hidden by default.
    const backdrops = document.querySelectorAll('[data-mp-filter-backdrop="true"]');
    assert.equal(backdrops.length, 1);
    const backdrop = backdrops[0];
    const closedBackdropStyle = window.getComputedStyle(backdrop);
    assert.equal(closedBackdropStyle.position, "fixed");
    assert.equal(closedBackdropStyle.opacity, "0");
    assert.equal(closedBackdropStyle.visibility, "hidden");
    assert.equal(closedBackdropStyle.pointerEvents, "none");

    // 3. Opening drawer slides sidebar onscreen, dims backdrop, locks background scroll, and notifies native.
    const opened = window.__marketplaceRuntime.toggleFiltersDrawer();
    assert.equal(opened, true);
    assert.equal(window.__marketplaceRuntime.isFiltersDrawerOpen(), true);
    assert.equal(document.documentElement.classList.contains("mp-filters-open"), true);
    assert.equal(document.documentElement.getAttribute("data-mp-filters-open"), "true");
    assert.deepEqual(messages.filtersStateChanged, [{ isOpen: true }]);

    const openSidebarStyle = window.getComputedStyle(sidebar);
    assert.equal(openSidebarStyle.transform, "translateX(0)");
    assert.equal(openSidebarStyle.visibility, "visible");
    assert.equal(openSidebarStyle.pointerEvents, "auto");

    const openBackdropStyle = window.getComputedStyle(backdrop);
    assert.equal(openBackdropStyle.opacity, "1");
    assert.equal(openBackdropStyle.visibility, "visible");
    assert.equal(openBackdropStyle.pointerEvents, "auto");

    assert.equal(window.getComputedStyle(document.documentElement).overflow, "hidden");
    assert.equal(window.getComputedStyle(document.body).overflow, "hidden");

    // Calling setFiltersDrawerOpen(true) again when already open is idempotent (no duplicate event).
    window.__marketplaceRuntime.setFiltersDrawerOpen(true);
    assert.equal(messages.filtersStateChanged.length, 1);

    // If Facebook overwrites <html class="..."> while open, both mp-layout-active and mp-filters-open are preserved.
    document.documentElement.className = "_9dls __fb-dark-mode";
    await wait(0);
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), true);
    assert.equal(document.documentElement.classList.contains("mp-filters-open"), true);

    // 4. Toggling closed slides sidebar back off-canvas, hides backdrop, and emits filtersStateChanged(false).
    clearRecordedEvents();
    const afterToggle = window.__marketplaceRuntime.toggleFiltersDrawer();
    assert.equal(afterToggle, false);
    assert.equal(window.__marketplaceRuntime.isFiltersDrawerOpen(), false);
    assert.equal(document.documentElement.classList.contains("mp-filters-open"), false);
    assert.equal(document.documentElement.getAttribute("data-mp-filters-open"), "false");
    assert.deepEqual(messages.filtersStateChanged, [{ isOpen: false }]);

    assert.equal(window.getComputedStyle(sidebar).transform, "translateX(-100%)");
    assert.equal(window.getComputedStyle(sidebar).visibility, "hidden");
    assert.equal(window.getComputedStyle(backdrop).opacity, "0");
    assert.equal(window.getComputedStyle(backdrop).pointerEvents, "none");

    // 5. closeFiltersDrawer() closes an open drawer and emits filtersStateChanged(false).
    clearRecordedEvents();
    window.__marketplaceRuntime.setFiltersDrawerOpen(true);
    assert.deepEqual(messages.filtersStateChanged, [{ isOpen: true }]);
    window.__marketplaceRuntime.closeFiltersDrawer();
    assert.equal(window.__marketplaceRuntime.isFiltersDrawerOpen(), false);
    assert.deepEqual(messages.filtersStateChanged, [{ isOpen: true }, { isOpen: false }]);
  } finally {
    env.cleanup();
  }
});

test("clicking dimmed backdrop or selecting a category closes the filter drawer while search and filter controls keep it open", () => {
  const env = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: MARKETPLACE_FILTER_SIDEBAR_HTML,
  });

  try {
    const { window, document, messages, clearRecordedEvents } = env;

    // Prevent jsdom default navigation on allowed category anchors while recording whether runtime cancelled them.
    let lastBubbleDefaultPrevented = null;
    let bodyClickCount = 0;
    document.body.addEventListener("click", (ev) => {
      bodyClickCount += 1;
      lastBubbleDefaultPrevented = ev.defaultPrevented;
      ev.preventDefault();
    });

    // 1. Clicking dimmed backdrop dismisses the open drawer, stops propagation, and notifies native.
    window.__marketplaceRuntime.setFiltersDrawerOpen(true);
    clearRecordedEvents();
    bodyClickCount = 0;

    const backdrop = document.querySelector('[data-mp-filter-backdrop="true"]');
    const backdropEvent = dispatchElementClick(window, backdrop);
    assert.equal(backdropEvent.defaultPrevented, true);
    assert.equal(bodyClickCount, 0, "Backdrop dismiss click must not bubble through to underlying feed");
    assert.equal(window.__marketplaceRuntime.isFiltersDrawerOpen(), false);
    assert.equal(document.documentElement.classList.contains("mp-filters-open"), false);
    assert.deepEqual(messages.filtersStateChanged, [{ isOpen: false }]);

    // 2. Interacting with search input, clear button, location, price inputs, sort select,
    //    filter toggle buttons, "See all categories" expander, or sidebar heading keeps drawer OPEN.
    window.__marketplaceRuntime.setFiltersDrawerOpen(true);
    clearRecordedEvents();

    const stayOpenControlIDs = [
      "sidebar-heading",
      "sidebar-search-input",
      "sidebar-clear-search",
      "sidebar-location-btn",
      "sidebar-min-price",
      "sidebar-max-price",
      "sidebar-sort-select",
      "sidebar-local-pickup-toggle",
      "categories-see-all",
    ];

    for (const id of stayOpenControlIDs) {
      dispatchElementClick(window, document.getElementById(id));
      assert.equal(
        window.__marketplaceRuntime.isFiltersDrawerOpen(),
        true,
        `Clicking #${id} inside drawer must keep filter drawer open`
      );
      assert.equal(
        messages.filtersStateChanged.length,
        0,
        `Clicking #${id} must not emit filtersStateChanged`
      );
    }

    // 3. Clicking a category link (including nested <span>) auto-closes drawer without blocking navigation.
    clearRecordedEvents();
    bodyClickCount = 0;
    lastBubbleDefaultPrevented = null;

    const vehiclesSpan = document.querySelector("#category-vehicles span");
    dispatchElementClick(window, vehiclesSpan);

    assert.equal(window.__marketplaceRuntime.isFiltersDrawerOpen(), false);
    assert.equal(document.documentElement.classList.contains("mp-filters-open"), false);
    assert.equal(lastBubbleDefaultPrevented, false, "Category link click must still navigate normally");
    assert.equal(bodyClickCount, 1);
    assert.deepEqual(messages.filtersStateChanged, [{ isOpen: false }]);

    // 4. Clicking an absolute Facebook category URL also auto-closes drawer cleanly.
    window.__marketplaceRuntime.setFiltersDrawerOpen(true);
    clearRecordedEvents();
    dispatchElementClick(window, document.getElementById("category-electronics"));
    assert.equal(window.__marketplaceRuntime.isFiltersDrawerOpen(), false);
    assert.deepEqual(messages.filtersStateChanged, [{ isOpen: false }]);

    // 5. Clicking a button-based category item inside the Categories section also auto-closes drawer.
    window.__marketplaceRuntime.setFiltersDrawerOpen(true);
    clearRecordedEvents();
    dispatchElementClick(window, document.getElementById("category-garden-btn"));
    assert.equal(window.__marketplaceRuntime.isFiltersDrawerOpen(), false);
    assert.deepEqual(messages.filtersStateChanged, [{ isOpen: false }]);
  } finally {
    env.cleanup();
  }
});

test("filter sidebar rendered dynamically via MutationObserver is tagged and lifecycle teardown closes drawer cleanly", async () => {
  const dynamicHTML = `<!DOCTYPE html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Marketplace</title></head>
  <body>
    <div id="shell">
      <main role="main" id="feed-main">
        <div id="grid">
          <div><a href="/marketplace/item/111/"><img src="a.jpg" /><span>$10</span><span>Lamp</span></a></div>
          <div><a href="/marketplace/item/222/"><img src="b.jpg" /><span>$20</span><span>Table</span></a></div>
        </div>
      </main>
    </div>
  </body>
</html>`;

  const env = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: dynamicHTML,
  });

  try {
    const { window, document, messages, clearRecordedEvents } = env;

    // Initially no sidebar exists yet.
    assert.equal(document.querySelector('[data-mp-filter-sidebar="true"]'), null);

    // Mount Facebook's desktop filter sidebar dynamically after initial render.
    const shell = document.getElementById("shell");
    const dynamicSidebar = document.createElement("div");
    dynamicSidebar.id = "dynamic-left-rail";
    dynamicSidebar.setAttribute("role", "navigation");
    dynamicSidebar.setAttribute("aria-label", "Marketplace");
    dynamicSidebar.innerHTML = `
      <input type="search" aria-label="Search Marketplace" />
      <a href="/marketplace/category/vehicles">Vehicles</a>
      <a href="/marketplace/category/electronics">Electronics</a>
    `;
    shell.insertBefore(dynamicSidebar, document.getElementById("feed-main"));

    await wait(100);

    assert.equal(dynamicSidebar.getAttribute("data-mp-filter-sidebar"), "true");
    assert.equal(window.getComputedStyle(dynamicSidebar).position, "fixed");
    assert.equal(window.getComputedStyle(dynamicSidebar).transform, "translateX(-100%)");
    assert.equal(document.querySelectorAll('[data-mp-filter-backdrop="true"]').length, 1);

    // 1. Disabling custom layout while drawer is open closes drawer, removes backdrop, and notifies native.
    window.__marketplaceRuntime.setFiltersDrawerOpen(true);
    clearRecordedEvents();

    window.__marketplaceRuntime.setLayoutEnabled(false);
    assert.equal(window.__marketplaceRuntime.isFiltersDrawerOpen(), false);
    assert.equal(document.documentElement.classList.contains("mp-filters-open"), false);
    assert.equal(dynamicSidebar.hasAttribute("data-mp-filter-sidebar"), false);
    assert.equal(document.querySelector('[data-mp-filter-backdrop="true"]'), null);
    assert.deepEqual(messages.filtersStateChanged, [{ isOpen: false }]);

    // Trying to open drawer while layout is disabled stays closed and notifies native { isOpen: false }.
    clearRecordedEvents();
    const openedWhileDisabled = window.__marketplaceRuntime.setFiltersDrawerOpen(true);
    assert.equal(openedWhileDisabled, false);
    assert.equal(window.__marketplaceRuntime.isFiltersDrawerOpen(), false);
    assert.deepEqual(messages.filtersStateChanged, [{ isOpen: false }]);

    // 2. Re-enable layout, open drawer, then SPA-navigate to checkpoint/auth -> closes drawer & removes backdrop.
    window.__marketplaceRuntime.setLayoutEnabled(true);
    window.__marketplaceRuntime.setFiltersDrawerOpen(true);
    clearRecordedEvents();

    window.history.pushState({}, "", "/checkpoint/1501092823525282/");
    assert.equal(window.__marketplaceRuntime.isFiltersDrawerOpen(), false);
    assert.equal(document.documentElement.classList.contains("mp-filters-open"), false);
    assert.equal(document.querySelector('[data-mp-filter-backdrop="true"]'), null);
    assert.deepEqual(messages.filtersStateChanged, [{ isOpen: false }]);

    // 3. Return to Marketplace, open drawer, then destroy() -> closes drawer, removes backdrop, emits false.
    window.history.pushState({}, "", "/marketplace/");
    window.__marketplaceRuntime.setFiltersDrawerOpen(true);
    clearRecordedEvents();

    window.__marketplaceRuntime.destroy();
    assert.equal(document.documentElement.classList.contains("mp-filters-open"), false);
    assert.equal(document.documentElement.hasAttribute("data-mp-filters-open"), false);
    assert.equal(document.querySelector('[data-mp-filter-backdrop="true"]'), null);
    assert.deepEqual(messages.filtersStateChanged, [{ isOpen: false }]);
  } finally {
    env.cleanup();
  }
});

// ============================================================================
// 11. Standalone Messenger Handoff & Sidebar Inbox Link Hiding (Ticket #8)
// ============================================================================

test("Marketplace sidebar Inbox and Messenger links are hidden while inline quick-message forms remain visible", () => {
  const browseEnv = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: MARKETPLACE_BROWSE_HTML,
  });

  try {
    const { window, document } = browseEnv;
    for (const id of [
      "sidebar-inbox",
      "sidebar-inbox-abs",
      "sidebar-messages",
      "sidebar-messaging",
      "sidebar-messenger-com",
      "sidebar-m-me",
    ]) {
      assert.equal(
        isHidden(window, document.getElementById(id)),
        true,
        `Expected messaging link #${id} to be hidden under mp-layout-active`
      );
    }

    // Inline quick-message form must remain visible.
    assert.equal(isHidden(window, document.getElementById("inline-quick-message")), false);
  } finally {
    browseEnv.cleanup();
  }

  const sidebarEnv = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: MARKETPLACE_FILTER_SIDEBAR_HTML,
  });

  try {
    const { window, document } = sidebarEnv;
    assert.equal(isHidden(window, document.getElementById("sidebar-inbox-link")), true);
    assert.equal(isHidden(window, document.getElementById("sidebar-messages-link")), true);
    assert.equal(isHidden(window, document.getElementById("sidebar-browse-all")), false);
    assert.equal(isHidden(window, document.getElementById("sidebar-saved-link")), false);
  } finally {
    sidebarEnv.cleanup();
  }
});

test("SPA pushState, replaceState, popstate, initial load, and anchor clicks intercept all Messenger routes", () => {
  const env = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: MARKETPLACE_BROWSE_HTML,
  });

  try {
    const { dom, window, document, messages, redirects, clearRecordedEvents } = env;

    // 1. history.pushState & history.replaceState intercept Facebook messaging paths.
    const messengerPaths = [
      "/marketplace/inbox",
      "/marketplace/inbox/",
      "/marketplace/inbox/t/12345",
      "/messages",
      "/messages/t/999888",
      "/messaging",
      "/messaging/thread/777",
    ];

    for (const method of ["pushState", "replaceState"]) {
      for (const targetPath of messengerPaths) {
        clearRecordedEvents();
        const urlBefore = window.location.href;

        window.history[method]({}, "", targetPath);

        assert.equal(
          window.location.href,
          urlBefore,
          `${method} must prevent SPA URL from changing to ${targetPath}`
        );
        assert.deepEqual(messages.openMessenger, [
          {
            source: "spa_route",
            url: new URL(targetPath, MARKETPLACE_HOME_URL).href,
          },
        ]);
        assert.equal(messages.blockedRoute.length, 0);
        assert.equal(messages.routeChanged.length, 0);
        assert.equal(redirects.length, 0);
      }
    }

    // Lookalike paths do not falsely match Messenger prefixes (redirected as non-Marketplace).
    for (const lookalikePath of ["/messages-help", "/messagingfake"]) {
      clearRecordedEvents();
      window.history.pushState({}, "", lookalikePath);
      assert.equal(messages.openMessenger.length, 0);
      assert.equal(messages.blockedRoute.length, 1);
      assert.deepEqual(redirects, [MARKETPLACE_HOME_URL]);
    }

    // 2. Capturing anchor click intercepts Messenger schemes, domains, web paths, and shimmed links.
    let reactBubbleClicks = 0;
    document.body.addEventListener("click", () => {
      reactBubbleClicks += 1;
    });

    const messengerClickTargets = [
      { id: "sidebar-inbox", clickChild: true, expectedURL: "https://www.facebook.com/marketplace/inbox" },
      { id: "sidebar-inbox-abs", expectedURL: "https://www.facebook.com/marketplace/inbox/t/12345" },
      { id: "sidebar-messages", expectedURL: "https://www.facebook.com/messages/t/999888" },
      { id: "sidebar-messaging", expectedURL: "https://www.facebook.com/messaging/thread/777" },
      { id: "sidebar-messenger-com", expectedURL: "https://www.messenger.com/t/555" },
      { id: "sidebar-m-me", expectedURL: "https://m.me/alex.seller" },
      { id: "messenger-scheme-link", expectedURL: "fb-messenger://user-thread/12345" },
      { id: "messenger-public-scheme-link", expectedURL: "fb-messenger-public://user-thread/12345" },
      { id: "shimmed-m-me-link", expectedURL: "https://m.me/seller.handle" },
      { id: "shimmed-messenger-com-link", expectedURL: "https://www.messenger.com/t/999" },
      { id: "shimmed-inbox-link", expectedURL: "https://www.facebook.com/marketplace/inbox" },
      { id: "shimmed-messenger-scheme-link", expectedURL: "fb-messenger://user-thread/42" },
    ];

    for (const target of messengerClickTargets) {
      clearRecordedEvents();
      reactBubbleClicks = 0;

      const anchor = document.getElementById(target.id);
      const clickNode = target.clickChild ? anchor.firstElementChild : anchor;
      const event = dispatchElementClick(window, clickNode);

      assert.equal(event.defaultPrevented, true, `Expected click on #${target.id} to be prevented`);
      assert.equal(reactBubbleClicks, 0, `Expected capture listener to block bubbling for #${target.id}`);
      assert.deepEqual(messages.openMessenger, [
        { source: "link_click", url: target.expectedURL },
      ]);
      assert.equal(messages.blockedRoute.length, 0);
      assert.equal(redirects.length, 0);
    }

    // 3. popstate onto a messaging URL emits openMessenger and redirects to Marketplace home.
    clearRecordedEvents();
    dom.reconfigure({ url: "https://www.facebook.com/marketplace/inbox" });
    window.dispatchEvent(new window.PopStateEvent("popstate"));
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), false);
    assert.deepEqual(messages.openMessenger, [
      { source: "popstate", url: "https://www.facebook.com/marketplace/inbox" },
    ]);
    assert.deepEqual(redirects, [MARKETPLACE_HOME_URL]);

    clearRecordedEvents();
    dom.reconfigure({ url: "https://www.facebook.com/messages/t/456789" });
    window.dispatchEvent(new window.PopStateEvent("popstate"));
    assert.deepEqual(messages.openMessenger, [
      { source: "popstate", url: "https://www.facebook.com/messages/t/456789" },
    ]);
    assert.deepEqual(redirects, [MARKETPLACE_HOME_URL]);
  } finally {
    env.cleanup();
  }

  // 4. Direct initial load on a web messaging route emits openMessenger and redirects away.
  const directInboxEnv = createRuntimeEnv({
    url: "https://www.facebook.com/marketplace/inbox",
    html: MARKETPLACE_BROWSE_HTML,
  });
  try {
    const { document, messages, redirects } = directInboxEnv;
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), false);
    assert.deepEqual(messages.openMessenger, [
      { source: "initial_route", url: "https://www.facebook.com/marketplace/inbox" },
    ]);
    assert.deepEqual(redirects, [MARKETPLACE_HOME_URL]);
    assert.equal(messages.routeChanged.length, 0);
  } finally {
    directInboxEnv.cleanup();
  }
});

// ============================================================================
// 12. Listing Detail Quick-Message Debounced Auto-Handoff (~950 ms)
// ============================================================================

test("listing detail quick-message Send click and Enter-to-send wait before emitting a single debounced openMessenger", async () => {
  const detailURL = "https://www.facebook.com/marketplace/item/555555555/";

  // Verify default 950ms delay and 2500ms debounce constants when not overridden.
  const defaultConfigEnv = createRuntimeEnv({
    url: detailURL,
    html: MARKETPLACE_LISTING_DETAIL_HTML,
  });
  try {
    assert.equal(defaultConfigEnv.window.__marketplaceRuntime.quickMessageDelayMs, 950);
    assert.equal(defaultConfigEnv.window.__marketplaceRuntime.quickMessageDebounceMs, 2500);
  } finally {
    defaultConfigEnv.cleanup();
  }

  // Exercise timing, non-preventDefault, and debounce behavior with fast deterministic test config.
  const env = createRuntimeEnv({
    url: detailURL,
    html: MARKETPLACE_LISTING_DETAIL_HTML,
    quickMessageDelayMs: 60,
    quickMessageDebounceMs: 160,
  });

  try {
    const { window, document, messages, clearRecordedEvents } = env;
    clearRecordedEvents();

    const textarea = document.getElementById("detail-message-input");
    const sendButton = document.getElementById("detail-message-send");

    // Simulate Facebook's own form/button handler clearing input on click without breaking capture detection.
    let facebookSendHandlerCount = 0;
    let observedDefaultPreventedOnClick = null;
    sendButton.addEventListener("click", (ev) => {
      facebookSendHandlerCount += 1;
      observedDefaultPreventedOnClick = ev.defaultPrevented;
      ev.preventDefault(); // Prevent jsdom form submit navigation
    });

    // 1. Clicking Send triggers Facebook's handler, waits delay, and emits ONE openMessenger event.
    dispatchElementClick(window, sendButton);
    assert.equal(facebookSendHandlerCount, 1);
    assert.equal(
      observedDefaultPreventedOnClick,
      false,
      "Runtime must NOT preventDefault on quick-message Send click"
    );
    assert.equal(
      messages.openMessenger.length,
      0,
      "Must wait for delay before emitting openMessenger"
    );

    // Rapid second tap while pending must be debounced.
    dispatchElementClick(window, sendButton);
    await wait(25);
    assert.equal(messages.openMessenger.length, 0, "Must still be waiting before delay elapses");

    await wait(60);
    assert.deepEqual(messages.openMessenger, [
      { source: "quick_message", url: detailURL },
    ]);

    // Click immediately after emission (still within debounce window) is ignored.
    dispatchElementClick(window, sendButton);
    await wait(80);
    assert.equal(messages.openMessenger.length, 1);

    // Wait for debounce window to expire, then test Enter-to-send + simultaneous submit click.
    await wait(120);
    clearRecordedEvents();

    let facebookKeydownCount = 0;
    let observedDefaultPreventedOnEnter = null;
    textarea.addEventListener("keydown", (ev) => {
      facebookKeydownCount += 1;
      observedDefaultPreventedOnEnter = ev.defaultPrevented;
    });

    const enterEvent = new window.KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    textarea.dispatchEvent(enterEvent);
    // Simulate form also triggering a click on Send right after Enter.
    dispatchElementClick(window, sendButton);

    assert.equal(facebookKeydownCount, 1);
    assert.equal(
      observedDefaultPreventedOnEnter,
      false,
      "Runtime must NOT preventDefault on Enter-to-send"
    );
    assert.equal(messages.openMessenger.length, 0);

    await wait(85);
    assert.deepEqual(messages.openMessenger, [
      { source: "quick_message", url: detailURL },
    ]);
  } finally {
    env.cleanup();
  }
});

test("quick-message handoff supports React contenteditable + role=button and ignores modifiers, empty input, disabled Send, unrelated buttons, and non-listing routes", async () => {
  const detailURL = "https://www.facebook.com/marketplace/item/888888888/";
  const reactDetailHTML = `<!DOCTYPE html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Listing</title></head>
  <body>
    <main role="main">
      <div id="detail-info">
        <h1>Espresso Machine</h1>
        <button id="save-btn" type="button" aria-label="Save">Save</button>
        <button id="share-btn" type="button" aria-label="Share">Share</button>
        <div id="react-quick-msg" aria-label="Send seller a message">
          <div id="react-msg-input" contenteditable="true" role="textbox" aria-label="Message to seller">Is this still available?</div>
          <div id="react-msg-send" role="button" aria-label="Send"><span>Send</span></div>
        </div>
      </div>
    </main>
  </body>
</html>`;

  const env = createRuntimeEnv({
    url: detailURL,
    html: reactDetailHTML,
    quickMessageDelayMs: 40,
    quickMessageDebounceMs: 80,
  });

  try {
    const { window, document, messages, clearRecordedEvents } = env;
    clearRecordedEvents();

    const msgInput = document.getElementById("react-msg-input");
    const sendBtn = document.getElementById("react-msg-send");
    const saveBtn = document.getElementById("save-btn");
    const shareBtn = document.getElementById("share-btn");

    // 1. Unrelated buttons on listing detail page never trigger openMessenger.
    dispatchElementClick(window, saveBtn);
    dispatchElementClick(window, shareBtn);
    await wait(60);
    assert.equal(messages.openMessenger.length, 0);

    // 2. Shift+Enter, Ctrl+Enter, Alt+Enter, Meta+Enter, and isComposing Enter do not trigger handoff.
    for (const opts of [
      { shiftKey: true },
      { ctrlKey: true },
      { altKey: true },
      { metaKey: true },
      { isComposing: true },
    ]) {
      msgInput.dispatchEvent(
        new window.KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
          ...opts,
        })
      );
    }
    await wait(60);
    assert.equal(messages.openMessenger.length, 0);

    // 3. Empty or whitespace-only input does not trigger on Send click or Enter.
    msgInput.textContent = "   \n  ";
    dispatchElementClick(window, sendBtn);
    msgInput.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
    );
    await wait(60);
    assert.equal(messages.openMessenger.length, 0);

    // 4. Disabled Send control does not trigger even with non-empty text.
    msgInput.textContent = "Can I pick up today?";
    sendBtn.setAttribute("aria-disabled", "true");
    dispatchElementClick(window, sendBtn);
    await wait(60);
    assert.equal(messages.openMessenger.length, 0);
    sendBtn.removeAttribute("aria-disabled");

    // 5. Clicking nested <span> inside enabled React role="button" triggers handoff after delay.
    dispatchElementClick(window, sendBtn.firstElementChild);
    await wait(60);
    assert.deepEqual(messages.openMessenger, [
      { source: "quick_message", url: detailURL },
    ]);

    // 6. After debounce expires, Enter inside contenteditable triggers handoff.
    await wait(100);
    clearRecordedEvents();
    msgInput.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
    );
    await wait(60);
    assert.deepEqual(messages.openMessenger, [
      { source: "quick_message", url: detailURL },
    ]);
  } finally {
    env.cleanup();
  }

  // 7. Quick-message form on non-listing browse route must NOT trigger handoff.
  const browseEnv = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: MARKETPLACE_BROWSE_HTML,
    quickMessageDelayMs: 40,
    quickMessageDebounceMs: 80,
  });
  try {
    const { window, document, messages, clearRecordedEvents } = browseEnv;
    clearRecordedEvents();

    const form = document.getElementById("inline-quick-message");
    const input = form.querySelector("input");
    const submitBtn = form.querySelector("button");
    submitBtn.addEventListener("click", (ev) => ev.preventDefault());

    dispatchElementClick(window, submitBtn);
    input.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
    );
    await wait(60);
    assert.equal(messages.openMessenger.length, 0);
  } finally {
    browseEnv.cleanup();
  }
});

test("pending quick-message handoff timer is cancelled on navigation away from listing or destroy()", async () => {
  const detailURL = "https://www.facebook.com/marketplace/item/555555555/";

  // 1. Navigating back to Marketplace browse cancels pending handoff.
  const navEnv = createRuntimeEnv({
    url: detailURL,
    html: MARKETPLACE_LISTING_DETAIL_HTML,
    quickMessageDelayMs: 60,
    quickMessageDebounceMs: 120,
  });
  try {
    const { window, document, messages, clearRecordedEvents } = navEnv;
    clearRecordedEvents();

    const sendButton = document.getElementById("detail-message-send");
    sendButton.addEventListener("click", (ev) => ev.preventDefault());

    dispatchElementClick(window, sendButton);
    window.history.pushState({}, "", "/marketplace/");
    await wait(90);
    assert.equal(
      messages.openMessenger.length,
      0,
      "Navigating away from listing must cancel pending quick-message handoff"
    );
  } finally {
    navEnv.cleanup();
  }

  // 2. Navigating to a different listing item cancels pending handoff.
  const otherItemEnv = createRuntimeEnv({
    url: detailURL,
    html: MARKETPLACE_LISTING_DETAIL_HTML,
    quickMessageDelayMs: 60,
    quickMessageDebounceMs: 120,
  });
  try {
    const { window, document, messages, clearRecordedEvents } = otherItemEnv;
    clearRecordedEvents();

    const sendButton = document.getElementById("detail-message-send");
    sendButton.addEventListener("click", (ev) => ev.preventDefault());

    dispatchElementClick(window, sendButton);
    window.history.pushState({}, "", "/marketplace/item/999999999/");
    await wait(90);
    assert.equal(
      messages.openMessenger.length,
      0,
      "Navigating to a different listing must cancel pending quick-message handoff"
    );
  } finally {
    otherItemEnv.cleanup();
  }

  // 3. Calling destroy() before delay completes cancels pending handoff cleanly.
  const destroyEnv = createRuntimeEnv({
    url: detailURL,
    html: MARKETPLACE_LISTING_DETAIL_HTML,
    quickMessageDelayMs: 60,
    quickMessageDebounceMs: 120,
  });
  try {
    const { window, document, messages, clearRecordedEvents } = destroyEnv;
    clearRecordedEvents();

    const sendButton = document.getElementById("detail-message-send");
    sendButton.addEventListener("click", (ev) => ev.preventDefault());

    dispatchElementClick(window, sendButton);
    window.__marketplaceRuntime.destroy();
    await wait(90);
    assert.equal(
      messages.openMessenger.length,
      0,
      "destroy() must cancel pending quick-message handoff"
    );
  } finally {
    destroyEnv.cleanup();
  }
});

// ============================================================================
// 13. Diagnostics Live Mobile Reflow Escape Hatch (Ticket #9)
// ============================================================================

test("live toggling setLayoutEnabled(false -> true) cleanly disables and restores browse grid, detail split pane, and open filter drawer", () => {
  // 1. Browse feed grid: disabling removes mp-layout-active, restores viewport, clears grid/card tags; re-enabling restores them.
  const browseEnv = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: MARKETPLACE_FEED_GRID_HTML,
  });
  try {
    const { window, document } = browseEnv;
    const grid = document.getElementById("feed-grid");
    const card1 = document.getElementById("grid-card-1");
    const viewportMeta = document.querySelector('meta[name="viewport"]');

    assert.equal(document.documentElement.classList.contains("mp-layout-active"), true);
    assert.equal(grid.getAttribute("data-mp-browse-grid"), "true");
    assert.equal(card1.getAttribute("data-mp-listing-card"), "true");
    assert.equal(window.getComputedStyle(grid).display, "grid");
    assert.equal(viewportMeta.getAttribute("content"), EXPECTED_MOBILE_VIEWPORT);

    // Disable live via Diagnostics escape hatch.
    window.__marketplaceRuntime.setLayoutEnabled(false);
    assert.equal(window.__marketplaceRuntime.isLayoutEnabled(), false);
    assert.equal(window.__marketplaceRuntime.isLayoutActive(), false);
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), false);
    assert.equal(viewportMeta.getAttribute("content"), "width=1024");
    assert.equal(grid.hasAttribute("data-mp-browse-grid"), false);
    assert.equal(card1.hasAttribute("data-mp-listing-card"), false);
    assert.equal(document.querySelectorAll("[data-mp-browse-grid], [data-mp-listing-card], [data-mp-listing-price], [data-mp-listing-title], [data-mp-flow-container]").length, 0);
    assert.equal(window.getComputedStyle(grid).display, "flex");

    // Re-enable live without reload.
    window.__marketplaceRuntime.setLayoutEnabled(true);
    assert.equal(window.__marketplaceRuntime.isLayoutEnabled(), true);
    assert.equal(window.__marketplaceRuntime.isLayoutActive(), true);
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), true);
    assert.equal(viewportMeta.getAttribute("content"), EXPECTED_MOBILE_VIEWPORT);
    assert.equal(grid.getAttribute("data-mp-browse-grid"), "true");
    assert.equal(card1.getAttribute("data-mp-listing-card"), "true");
    assert.equal(window.getComputedStyle(grid).display, "grid");
  } finally {
    browseEnv.cleanup();
  }

  // 2. Listing detail split pane: disabling clears detail stack tags & restores desktop flex-row; re-enabling re-stacks.
  const detailEnv = createRuntimeEnv({
    url: "https://www.facebook.com/marketplace/item/555555555/",
    html: MARKETPLACE_LISTING_DETAIL_HTML,
  });
  try {
    const { window, document } = detailEnv;
    const split = document.getElementById("detail-split-container");
    const mediaPane = document.getElementById("detail-media-pane");
    const infoPane = document.getElementById("detail-info-pane");
    const viewportMeta = document.querySelector('meta[name="viewport"]');

    assert.equal(split.getAttribute("data-mp-detail-layout"), "true");
    assert.equal(mediaPane.getAttribute("data-mp-detail-media"), "true");
    assert.equal(infoPane.getAttribute("data-mp-detail-info"), "true");
    assert.equal(window.getComputedStyle(split).flexDirection, "column");
    assert.equal(viewportMeta.getAttribute("content"), EXPECTED_MOBILE_VIEWPORT);

    window.__marketplaceRuntime.setLayoutEnabled(false);
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), false);
    assert.equal(viewportMeta.getAttribute("content"), "width=1280");
    assert.equal(split.hasAttribute("data-mp-detail-layout"), false);
    assert.equal(mediaPane.hasAttribute("data-mp-detail-media"), false);
    assert.equal(infoPane.hasAttribute("data-mp-detail-info"), false);
    assert.equal(window.getComputedStyle(split).flexDirection, "row");
    assert.equal(isHidden(window, document.getElementById("top-nav")), false);

    window.__marketplaceRuntime.setLayoutEnabled(true);
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), true);
    assert.equal(viewportMeta.getAttribute("content"), EXPECTED_MOBILE_VIEWPORT);
    assert.equal(split.getAttribute("data-mp-detail-layout"), "true");
    assert.equal(mediaPane.getAttribute("data-mp-detail-media"), "true");
    assert.equal(infoPane.getAttribute("data-mp-detail-info"), "true");
    assert.equal(window.getComputedStyle(split).flexDirection, "column");
    assert.equal(isHidden(window, document.getElementById("top-nav")), true);
  } finally {
    detailEnv.cleanup();
  }

  // 3. Open filter drawer: disabling closes drawer, emits filtersStateChanged(false), removes backdrop & sidebar tag; re-enabling restores drawer.
  const filterEnv = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: MARKETPLACE_FILTER_SIDEBAR_HTML,
  });
  try {
    const { window, document, messages, clearRecordedEvents } = filterEnv;
    const sidebar = document.getElementById("marketplace-filter-sidebar");

    window.__marketplaceRuntime.setFiltersDrawerOpen(true);
    assert.equal(window.__marketplaceRuntime.isFiltersDrawerOpen(), true);
    assert.equal(document.documentElement.classList.contains("mp-filters-open"), true);
    assert.equal(sidebar.getAttribute("data-mp-filter-sidebar"), "true");
    assert.ok(document.querySelector('[data-mp-filter-backdrop="true"]'));

    clearRecordedEvents();
    window.__marketplaceRuntime.setLayoutEnabled(false);

    assert.equal(document.documentElement.classList.contains("mp-layout-active"), false);
    assert.equal(document.documentElement.classList.contains("mp-filters-open"), false);
    assert.equal(document.documentElement.hasAttribute("data-mp-filters-open"), false);
    assert.equal(window.__marketplaceRuntime.isFiltersDrawerOpen(), false);
    assert.equal(sidebar.hasAttribute("data-mp-filter-sidebar"), false);
    assert.equal(document.querySelector('[data-mp-filter-backdrop="true"]'), null);
    assert.deepEqual(messages.filtersStateChanged, [{ isOpen: false }]);

    // Attempting to open filter drawer while layout is disabled stays closed and notifies native.
    clearRecordedEvents();
    assert.equal(window.__marketplaceRuntime.setFiltersDrawerOpen(true), false);
    assert.equal(window.__marketplaceRuntime.isFiltersDrawerOpen(), false);
    assert.deepEqual(messages.filtersStateChanged, [{ isOpen: false }]);

    // Re-enabling restores sidebar tagging and slide-over drawer behavior.
    clearRecordedEvents();
    window.__marketplaceRuntime.setLayoutEnabled(true);
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), true);
    assert.equal(sidebar.getAttribute("data-mp-filter-sidebar"), "true");
    assert.ok(document.querySelector('[data-mp-filter-backdrop="true"]'));

    assert.equal(window.__marketplaceRuntime.setFiltersDrawerOpen(true), true);
    assert.equal(document.documentElement.classList.contains("mp-filters-open"), true);
    assert.deepEqual(messages.filtersStateChanged, [{ isOpen: true }]);
  } finally {
    filterEnv.cleanup();
  }
});

test("booting with layoutEnabled=false keeps mp-layout-active inactive and desktop markup untouched until live-enabled", () => {
  const env = createRuntimeEnv({
    url: MARKETPLACE_HOME_URL,
    html: MARKETPLACE_FILTER_SIDEBAR_HTML,
    layoutEnabled: false,
  });

  try {
    const { window, document, messages, redirects, clearRecordedEvents } = env;
    const sidebar = document.getElementById("marketplace-filter-sidebar");
    const viewportMeta = document.querySelector('meta[name="viewport"]');

    // Desktop markup, top nav, sidebar, and desktop viewport remain completely untouched on boot.
    assert.equal(window.__marketplaceRuntime.isLayoutEnabled(), false);
    assert.equal(window.__marketplaceRuntime.isLayoutActive(), false);
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), false);
    assert.equal(document.documentElement.hasAttribute("data-mp-filters-open"), false);
    assert.equal(viewportMeta.getAttribute("content"), "width=1280");
    assert.equal(isHidden(window, document.getElementById("top-nav")), false);
    assert.equal(sidebar.hasAttribute("data-mp-filter-sidebar"), false);
    assert.equal(document.querySelector('[data-mp-filter-backdrop="true"]'), null);
    assert.equal(document.querySelectorAll("[data-mp-browse-grid], [data-mp-listing-card]").length, 0);

    // Distraction-free SPA route guardrails still block disallowed routes while layout reflow is off.
    clearRecordedEvents();
    window.history.pushState({}, "", "/groups/123456/");
    assert.equal(messages.blockedRoute.length, 1);
    assert.deepEqual(redirects, [MARKETPLACE_HOME_URL]);
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), false);

    // Live-enabling via setLayoutEnabled(true) immediately applies mobile reflow and semantic tags.
    window.__marketplaceRuntime.setLayoutEnabled(true);
    assert.equal(window.__marketplaceRuntime.isLayoutEnabled(), true);
    assert.equal(window.__marketplaceRuntime.isLayoutActive(), true);
    assert.equal(document.documentElement.classList.contains("mp-layout-active"), true);
    assert.equal(viewportMeta.getAttribute("content"), EXPECTED_MOBILE_VIEWPORT);
    assert.equal(isHidden(window, document.getElementById("top-nav")), true);
    assert.equal(sidebar.getAttribute("data-mp-filter-sidebar"), "true");
    assert.ok(document.querySelector('[data-mp-filter-backdrop="true"]'));
  } finally {
    env.cleanup();
  }
});

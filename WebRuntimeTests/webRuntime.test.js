"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { MARKETPLACE_BROWSE_HTML, AUTH_AND_CONSENT_HTML } = require("./fixtures");
const { BUNDLED_CSS, BUNDLED_JS, createRuntimeEnv } = require("./harness");

const MARKETPLACE_HOME_URL = "https://www.facebook.com/marketplace/";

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

  // Every CSS rule block must be scoped under html.mp-layout-active.
  const cssWithoutComments = BUNDLED_CSS.replace(/\/\*[\s\S]*?\*\//g, "");
  const selectorBlocks = cssWithoutComments
    .split("}")
    .map((block) => block.split("{")[0].trim())
    .filter(Boolean);
  assert.ok(selectorBlocks.length > 0, "Expected at least one CSS rule block");
  for (const block of selectorBlocks) {
    for (const selector of block.split(",")) {
      const trimmed = selector.trim();
      assert.ok(
        trimmed.startsWith("html.mp-layout-active "),
        `Every stylesheet selector must be scoped under html.mp-layout-active; found: ${trimmed}`
      );
      // Guard against brittle obfuscated Facebook class names (e.g. .x1n2onr6, ._2s25)
      // outside quoted attribute values (e.g. href^="/home.php").
      const withoutScopeAndQuotedValues = trimmed
        .slice("html.mp-layout-active ".length)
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

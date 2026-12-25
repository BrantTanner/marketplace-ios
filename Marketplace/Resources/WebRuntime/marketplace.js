/*
 * Bundled Marketplace iOS Web Runtime Script (Ticket #5)
 *
 * Injected at document start (main frame only) from the local app bundle with
 * zero remote script loading.
 *
 * Responsibilities:
 *   1. Auth-safe root layout class (`mp-layout-active`) management.
 *   2. Client-side SPA route guardrails (`history.pushState`, `history.replaceState`,
 *      `popstate`, and capturing anchor click interception).
 *   3. Structured native bridge notifications (`routeChanged`, `blockedRoute`).
 */
(function initMarketplaceWebRuntime(win, doc) {
  "use strict";

  if (!win || !doc) {
    return;
  }

  if (win.__marketplaceRuntime && win.__marketplaceRuntime.initialized) {
    win.__marketplaceRuntime.syncLayout();
    return;
  }

  var ROOT_LAYOUT_CLASS = "mp-layout-active";
  var MARKETPLACE_HOME_URL = "https://www.facebook.com/marketplace/";
  var MAX_LINK_SHIM_DEPTH = 3;

  var BLOCKED_FACEBOOK_APP_SCHEMES = {
    fb: true,
    fbapi: true,
    fbauth2: true,
    fbshareextension: true,
  };

  var FACEBOOK_WEB_ROOT_DOMAINS = ["facebook.com", "fb.com"];

  var FACEBOOK_INFRASTRUCTURE_DOMAINS = [
    "fbcdn.net",
    "fbsbx.com",
    "facebook.net",
    "akamaihd.net",
  ];

  var BLOCKED_MARKETPLACE_PATH_PREFIXES = [
    "/marketplace/create",
    "/marketplace/you/selling",
  ];

  var ALLOWED_MARKETPLACE_PATH_PREFIXES = ["/marketplace", "/commerce"];

  var ALLOWED_AUTH_AND_CONSENT_PATH_PREFIXES = [
    "/login",
    "/login.php",
    "/checkpoint",
    "/checkpoint.php",
    "/two_step_verification",
    "/two_factor",
    "/authentication",
    "/recover",
    "/cookie",
    "/cookies",
    "/privacy/consent",
    "/consent",
    "/user_cookie_prompt",
    "/device-based",
    "/confirmemail",
    "/confirmemail.php",
    "/auth",
    "/dialog/oauth",
    "/x/oauth",
  ];

  var externalConfig =
    win.__marketplaceRuntimeConfig &&
    typeof win.__marketplaceRuntimeConfig === "object"
      ? win.__marketplaceRuntimeConfig
      : {};

  var state = {
    layoutEnabled:
      typeof externalConfig.layoutEnabled === "boolean"
        ? externalConfig.layoutEnabled
        : true,
    navigateTo:
      typeof externalConfig.navigateTo === "function"
        ? externalConfig.navigateTo
        : null,
    destroyed: false,
  };

  function matchesDomain(host, rootDomain) {
    return host === rootDomain || host.endsWith("." + rootDomain);
  }

  function isFacebookWebHost(host) {
    for (var i = 0; i < FACEBOOK_WEB_ROOT_DOMAINS.length; i += 1) {
      if (matchesDomain(host, FACEBOOK_WEB_ROOT_DOMAINS[i])) {
        return true;
      }
    }
    return false;
  }

  function isFacebookInfrastructureHost(host) {
    for (var i = 0; i < FACEBOOK_INFRASTRUCTURE_DOMAINS.length; i += 1) {
      if (matchesDomain(host, FACEBOOK_INFRASTRUCTURE_DOMAINS[i])) {
        return true;
      }
    }
    return false;
  }

  function normalizePath(pathname) {
    var lower = String(pathname || "/").toLowerCase();
    var collapsed = lower.replace(/\/+/g, "/");
    while (collapsed.length > 1 && collapsed.endsWith("/")) {
      collapsed = collapsed.slice(0, -1);
    }
    return collapsed || "/";
  }

  function pathMatchesAnyPrefix(normalizedPath, prefixes) {
    for (var i = 0; i < prefixes.length; i += 1) {
      var prefix = prefixes[i];
      if (normalizedPath === prefix || normalizedPath.startsWith(prefix + "/")) {
        return true;
      }
    }
    return false;
  }

  function unwrapFacebookLinkShim(parsedURL) {
    var target = null;
    if (parsedURL.searchParams) {
      parsedURL.searchParams.forEach(function (value, key) {
        if (target === null && String(key).toLowerCase() === "u") {
          target = value;
        }
      });
    }
    if (typeof target !== "string") {
      return null;
    }
    var trimmed = target.trim();
    if (!trimmed) {
      return null;
    }
    try {
      var unwrapped = new URL(trimmed);
      if (!unwrapped.protocol) {
        return null;
      }
      return unwrapped.href;
    } catch (_) {
      return null;
    }
  }

  function classifyURL(rawURL, baseURL, shimDepth) {
    var depth = typeof shimDepth === "number" ? shimDepth : 0;
    var base = baseURL || (win.location && win.location.href) || MARKETPLACE_HOME_URL;

    if (rawURL === null || rawURL === undefined) {
      return {
        action: "block",
        url: "",
        reason: "missing_url",
        isAuthRoute: false,
        isMarketplaceLayoutRoute: false,
      };
    }

    var trimmed = String(rawURL).trim();
    if (!trimmed) {
      return {
        action: "allow",
        url: base,
        reason: "empty_relative_url",
        isAuthRoute: false,
        isMarketplaceLayoutRoute: false,
      };
    }

    var parsed;
    try {
      parsed = new URL(trimmed, base);
    } catch (_) {
      return {
        action: "block",
        url: trimmed,
        reason: "invalid_url",
        isAuthRoute: false,
        isMarketplaceLayoutRoute: false,
      };
    }

    var scheme = parsed.protocol.replace(/:$/, "").toLowerCase();

    if (BLOCKED_FACEBOOK_APP_SCHEMES[scheme]) {
      return {
        action: "block",
        url: parsed.href,
        reason: "blocked_facebook_scheme",
        isAuthRoute: false,
        isMarketplaceLayoutRoute: false,
      };
    }

    if (scheme === "about") {
      var loweredAbout = parsed.href.toLowerCase();
      var allowedAbout =
        loweredAbout === "about:blank" || loweredAbout === "about:srcdoc";
      return {
        action: allowedAbout ? "allow" : "block",
        url: parsed.href,
        reason: allowedAbout ? "about_blank" : "blocked_about_scheme",
        isAuthRoute: false,
        isMarketplaceLayoutRoute: false,
      };
    }

    if (scheme === "javascript" || scheme === "blob" || scheme === "data") {
      return {
        action: "allow",
        url: parsed.href,
        reason: "inline_scheme",
        isAuthRoute: false,
        isMarketplaceLayoutRoute: false,
      };
    }

    if (scheme !== "http" && scheme !== "https") {
      return {
        action: "block",
        url: parsed.href,
        reason: "unsupported_scheme",
        isAuthRoute: false,
        isMarketplaceLayoutRoute: false,
      };
    }

    var host = (parsed.hostname || "").toLowerCase();
    if (!host) {
      return {
        action: "block",
        url: parsed.href,
        reason: "missing_host",
        isAuthRoute: false,
        isMarketplaceLayoutRoute: false,
      };
    }

    if (isFacebookInfrastructureHost(host)) {
      return {
        action: "allow",
        url: parsed.href,
        reason: "facebook_infrastructure",
        isAuthRoute: false,
        isMarketplaceLayoutRoute: false,
      };
    }

    if (isFacebookWebHost(host)) {
      var normalizedPath = normalizePath(parsed.pathname);

      if (normalizedPath === "/l.php") {
        if (depth >= MAX_LINK_SHIM_DEPTH) {
          return {
            action: "block",
            url: parsed.href,
            reason: "link_shim_depth_exceeded",
            isAuthRoute: false,
            isMarketplaceLayoutRoute: false,
          };
        }
        var unwrappedURL = unwrapFacebookLinkShim(parsed);
        if (!unwrappedURL) {
          return {
            action: "block",
            url: parsed.href,
            reason: "invalid_link_shim",
            isAuthRoute: false,
            isMarketplaceLayoutRoute: false,
          };
        }
        return classifyURL(unwrappedURL, base, depth + 1);
      }

      if (pathMatchesAnyPrefix(normalizedPath, BLOCKED_MARKETPLACE_PATH_PREFIXES)) {
        return {
          action: "redirectToMarketplace",
          url: parsed.href,
          reason: "selling_route",
          isAuthRoute: false,
          isMarketplaceLayoutRoute: false,
        };
      }

      if (pathMatchesAnyPrefix(normalizedPath, ALLOWED_MARKETPLACE_PATH_PREFIXES)) {
        return {
          action: "allow",
          url: parsed.href,
          reason: "marketplace_route",
          isAuthRoute: false,
          isMarketplaceLayoutRoute: true,
        };
      }

      if (pathMatchesAnyPrefix(normalizedPath, ALLOWED_AUTH_AND_CONSENT_PATH_PREFIXES)) {
        return {
          action: "allow",
          url: parsed.href,
          reason: "auth_or_consent_route",
          isAuthRoute: true,
          isMarketplaceLayoutRoute: false,
        };
      }

      return {
        action: "redirectToMarketplace",
        url: parsed.href,
        reason: "non_marketplace_route",
        isAuthRoute: false,
        isMarketplaceLayoutRoute: false,
      };
    }

    return {
      action: "external",
      url: parsed.href,
      reason: "external_http_url",
      isAuthRoute: false,
      isMarketplaceLayoutRoute: false,
    };
  }

  function isAuthRoute(url) {
    var decision = classifyURL(url || (win.location && win.location.href));
    return decision.isAuthRoute;
  }

  function isHTTPURL(url) {
    if (!url) {
      return false;
    }
    return /^https?:\/\//i.test(String(url));
  }

  function postNativeMessage(name, payload) {
    try {
      var handlers = win.webkit && win.webkit.messageHandlers;
      var handler = handlers && handlers[name];
      if (handler && typeof handler.postMessage === "function") {
        handler.postMessage(payload);
        return true;
      }
    } catch (_) {
      // Ignore bridge errors when running outside WKWebView.
    }
    return false;
  }

  function emitRouteChanged(url) {
    if (!isHTTPURL(url)) {
      return;
    }
    postNativeMessage("routeChanged", { url: String(url) });
  }

  function emitBlockedRoute(url, reason) {
    postNativeMessage("blockedRoute", {
      url: String(url || ""),
      reason: String(reason || "blocked"),
    });
  }

  function redirectToMarketplace() {
    if (typeof state.navigateTo === "function") {
      state.navigateTo(MARKETPLACE_HOME_URL);
      return;
    }
    try {
      if (win.location && typeof win.location.replace === "function") {
        win.location.replace(MARKETPLACE_HOME_URL);
      } else if (win.location) {
        win.location.href = MARKETPLACE_HOME_URL;
      }
    } catch (_) {
      // Ignore location errors in restricted contexts.
    }
  }

  function syncRootLayoutClass(urlOverride) {
    var root = doc.documentElement;
    if (!root || !root.classList) {
      return false;
    }

    var currentURL = urlOverride || (win.location && win.location.href) || "";
    var decision = classifyURL(currentURL);
    var shouldActivate = Boolean(
      state.layoutEnabled &&
        decision.action === "allow" &&
        decision.isMarketplaceLayoutRoute &&
        !decision.isAuthRoute
    );

    var currentlyActive = root.classList.contains(ROOT_LAYOUT_CLASS);
    if (currentlyActive !== shouldActivate) {
      root.classList.toggle(ROOT_LAYOUT_CLASS, shouldActivate);
    }
    return shouldActivate;
  }

  // Wrap history.pushState and history.replaceState to intercept React SPA transitions.
  var originalPushState =
    win.history && typeof win.history.pushState === "function"
      ? win.history.pushState.bind(win.history)
      : null;
  var originalReplaceState =
    win.history && typeof win.history.replaceState === "function"
      ? win.history.replaceState.bind(win.history)
      : null;

  function wrapHistoryMethod(originalMethod) {
    return function wrappedHistoryMethod(historyState, unusedTitle, targetURL) {
      var hasTargetURL =
        targetURL !== undefined &&
        targetURL !== null &&
        String(targetURL).trim() !== "";

      if (hasTargetURL) {
        var decision = classifyURL(String(targetURL), win.location.href);
        if (decision.action === "redirectToMarketplace") {
          emitBlockedRoute(decision.url, decision.reason);
          redirectToMarketplace();
          return;
        }
        if (decision.action === "block") {
          emitBlockedRoute(decision.url, decision.reason);
          return;
        }
      }

      var result = originalMethod(historyState, unusedTitle, targetURL);
      syncRootLayoutClass(win.location.href);
      if (hasTargetURL) {
        emitRouteChanged(win.location.href);
      }
      return result;
    };
  }

  if (originalPushState) {
    win.history.pushState = wrapHistoryMethod(originalPushState);
  }
  if (originalReplaceState) {
    win.history.replaceState = wrapHistoryMethod(originalReplaceState);
  }

  function handlePopState() {
    var currentURL = win.location && win.location.href;
    var decision = classifyURL(currentURL);
    if (decision.action === "redirectToMarketplace") {
      syncRootLayoutClass(currentURL);
      emitBlockedRoute(decision.url, decision.reason);
      redirectToMarketplace();
      return;
    }
    if (decision.action === "block") {
      syncRootLayoutClass(currentURL);
      emitBlockedRoute(decision.url, decision.reason);
      return;
    }
    syncRootLayoutClass(currentURL);
    emitRouteChanged(currentURL);
  }

  win.addEventListener("popstate", handlePopState, false);

  function findClosestAnchor(target) {
    if (!target) {
      return null;
    }
    var element =
      typeof target.closest === "function"
        ? target
        : target.parentElement || null;
    if (!element || typeof element.closest !== "function") {
      return null;
    }
    return element.closest("a[href]");
  }

  function handleDocumentClick(event) {
    if (!event) {
      return;
    }

    var anchor = findClosestAnchor(event.target);
    if (!anchor) {
      return;
    }

    var rawHref = anchor.getAttribute("href");
    if (!rawHref) {
      return;
    }

    var trimmedHref = rawHref.trim();
    if (!trimmedHref || trimmedHref.startsWith("#")) {
      return;
    }
    if (/^javascript:/i.test(trimmedHref)) {
      return;
    }

    var decision = classifyURL(trimmedHref, win.location.href);
    if (decision.action === "block") {
      event.preventDefault();
      if (typeof event.stopPropagation === "function") {
        event.stopPropagation();
      }
      if (typeof event.stopImmediatePropagation === "function") {
        event.stopImmediatePropagation();
      }
      emitBlockedRoute(decision.url, decision.reason);
      return;
    }

    if (decision.action === "redirectToMarketplace") {
      event.preventDefault();
      if (typeof event.stopPropagation === "function") {
        event.stopPropagation();
      }
      if (typeof event.stopImmediatePropagation === "function") {
        event.stopImmediatePropagation();
      }
      emitBlockedRoute(decision.url, decision.reason);
      redirectToMarketplace();
    }
  }

  doc.addEventListener("click", handleDocumentClick, true);

  function handleDOMContentLoaded() {
    syncRootLayoutClass(win.location.href);
  }

  if (doc.readyState === "loading") {
    doc.addEventListener("DOMContentLoaded", handleDOMContentLoaded, {
      once: true,
    });
  }

  // Keep `mp-layout-active` resilient if Facebook React overwrites <html class="...">.
  var rootClassObserver = null;
  if (typeof win.MutationObserver === "function" && doc.documentElement) {
    rootClassObserver = new win.MutationObserver(function () {
      if (!state.destroyed) {
        syncRootLayoutClass(win.location.href);
      }
    });
    rootClassObserver.observe(doc.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
  }

  function destroy() {
    if (state.destroyed) {
      return;
    }
    state.destroyed = true;
    if (rootClassObserver) {
      rootClassObserver.disconnect();
      rootClassObserver = null;
    }
    if (originalPushState) {
      win.history.pushState = originalPushState;
    }
    if (originalReplaceState) {
      win.history.replaceState = originalReplaceState;
    }
    win.removeEventListener("popstate", handlePopState, false);
    doc.removeEventListener("click", handleDocumentClick, true);
    doc.removeEventListener("DOMContentLoaded", handleDOMContentLoaded, false);
    if (doc.documentElement && doc.documentElement.classList) {
      doc.documentElement.classList.remove(ROOT_LAYOUT_CLASS);
    }
    delete win.__marketplaceRuntime;
  }

  win.__marketplaceRuntime = {
    initialized: true,
    rootLayoutClass: ROOT_LAYOUT_CLASS,
    marketplaceHomeURL: MARKETPLACE_HOME_URL,
    isLayoutEnabled: function () {
      return state.layoutEnabled;
    },
    isLayoutActive: function () {
      return Boolean(
        doc.documentElement &&
          doc.documentElement.classList &&
          doc.documentElement.classList.contains(ROOT_LAYOUT_CLASS)
      );
    },
    setLayoutEnabled: function (enabled) {
      state.layoutEnabled = Boolean(enabled);
      return syncRootLayoutClass(win.location.href);
    },
    syncLayout: function () {
      return syncRootLayoutClass(win.location.href);
    },
    classifyURL: classifyURL,
    isAuthRoute: isAuthRoute,
    destroy: destroy,
  };

  // Initial route evaluation at document start.
  var initialURL = win.location && win.location.href;
  var initialDecision = classifyURL(initialURL);
  syncRootLayoutClass(initialURL);
  if (initialDecision.action === "redirectToMarketplace") {
    emitBlockedRoute(initialDecision.url, initialDecision.reason);
    redirectToMarketplace();
  } else if (initialDecision.action === "allow" && isHTTPURL(initialURL)) {
    emitRouteChanged(initialURL);
  }
})(typeof window !== "undefined" ? window : null, typeof document !== "undefined" ? document : null);

/*
 * Bundled Marketplace iOS Web Runtime Script (Tickets #5 & #6)
 *
 * Injected at document start (main frame only) from the local app bundle with
 * zero remote script loading.
 *
 * Responsibilities:
 *   1. Auth-safe root layout class (`mp-layout-active`) management.
 *   2. Mobile viewport meta tag enforcement (with clean restoration on auth
 *      routes, Diagnostics layout disable, and teardown).
 *   3. Throttled MutationObserver semantic tagging for Marketplace browse
 *      grids (2-column square-thumbnail grid) and listing detail split panes
 *      (vertical mobile stack).
 *   4. Client-side SPA route guardrails (`history.pushState`, `history.replaceState`,
 *      `popstate`, and capturing anchor click interception).
 *   5. Structured native bridge notifications (`routeChanged`, `blockedRoute`).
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
  var MOBILE_VIEWPORT_CONTENT =
    "width=device-width, initial-scale=1.0, maximum-scale=5.0, viewport-fit=cover";
  var MANAGED_VIEWPORT_ATTR = "data-mp-managed-viewport";
  var TAG_THROTTLE_MS = 50;
  var MAX_LINK_SHIM_DEPTH = 3;

  var BROWSE_TAG_ATTRS = [
    "data-mp-browse-grid",
    "data-mp-listing-card",
    "data-mp-listing-media",
    "data-mp-listing-media-box",
    "data-mp-listing-price",
    "data-mp-listing-title",
  ];

  var DETAIL_TAG_ATTRS = [
    "data-mp-detail-layout",
    "data-mp-detail-media",
    "data-mp-detail-info",
  ];

  var FLOW_TAG_ATTRS = ["data-mp-flow-container"];

  var ALL_SEMANTIC_TAG_ATTRS = BROWSE_TAG_ATTRS.concat(
    DETAIL_TAG_ATTRS,
    FLOW_TAG_ATTRS
  );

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

  // ==========================================================================
  // Mobile Viewport Meta Tag Enforcement & Restoration
  // ==========================================================================

  var viewportState = {
    active: false,
    managedMeta: null,
    createdByRuntime: false,
    originalMeta: null,
    originalContent: null,
    hadOriginalContentAttr: false,
  };

  function resetViewportState() {
    viewportState.active = false;
    viewportState.managedMeta = null;
    viewportState.createdByRuntime = false;
    viewportState.originalMeta = null;
    viewportState.originalContent = null;
    viewportState.hadOriginalContentAttr = false;
  }

  function findViewportMetaElements(head) {
    var result = { managed: [], nonManaged: [] };
    if (!head || typeof head.getElementsByTagName !== "function") {
      return result;
    }
    var metas = head.getElementsByTagName("meta");
    for (var i = 0; i < metas.length; i += 1) {
      var meta = metas[i];
      var name = (meta.getAttribute("name") || "").trim().toLowerCase();
      if (name !== "viewport") {
        continue;
      }
      if (meta.getAttribute(MANAGED_VIEWPORT_ATTR) === "true") {
        result.managed.push(meta);
      } else {
        result.nonManaged.push(meta);
      }
    }
    return result;
  }

  function syncViewportMeta(shouldActivate) {
    var head = doc.head;

    if (!shouldActivate) {
      if (!viewportState.active) {
        return;
      }
      if (viewportState.createdByRuntime) {
        if (viewportState.managedMeta && viewportState.managedMeta.parentNode) {
          viewportState.managedMeta.parentNode.removeChild(
            viewportState.managedMeta
          );
        }
      } else if (viewportState.originalMeta) {
        if (viewportState.hadOriginalContentAttr) {
          if (
            viewportState.originalMeta.getAttribute("content") !==
            viewportState.originalContent
          ) {
            viewportState.originalMeta.setAttribute(
              "content",
              viewportState.originalContent
            );
          }
        } else if (viewportState.originalMeta.hasAttribute("content")) {
          viewportState.originalMeta.removeAttribute("content");
        }
      }
      resetViewportState();
      return;
    }

    if (!head) {
      return;
    }

    var metas = findViewportMetaElements(head);

    // If the runtime created a viewport meta at document_start and HTML parsing
    // later added Facebook's own viewport meta, adopt Facebook's tag so only one
    // viewport meta exists and its original value can be restored cleanly.
    if (
      viewportState.active &&
      viewportState.createdByRuntime &&
      metas.nonManaged.length > 0
    ) {
      if (viewportState.managedMeta && viewportState.managedMeta.parentNode) {
        viewportState.managedMeta.parentNode.removeChild(
          viewportState.managedMeta
        );
      }
      var adopted = metas.nonManaged[0];
      viewportState.createdByRuntime = false;
      viewportState.originalMeta = adopted;
      viewportState.hadOriginalContentAttr = adopted.hasAttribute("content");
      viewportState.originalContent = adopted.getAttribute("content");
      viewportState.managedMeta = adopted;
    } else if (
      !viewportState.active ||
      !viewportState.managedMeta ||
      !head.contains(viewportState.managedMeta)
    ) {
      if (metas.nonManaged.length > 0) {
        var existing = metas.nonManaged[0];
        viewportState.createdByRuntime = false;
        viewportState.originalMeta = existing;
        viewportState.hadOriginalContentAttr = existing.hasAttribute("content");
        viewportState.originalContent = existing.getAttribute("content");
        viewportState.managedMeta = existing;
      } else if (metas.managed.length > 0) {
        viewportState.createdByRuntime = true;
        viewportState.originalMeta = null;
        viewportState.hadOriginalContentAttr = false;
        viewportState.originalContent = null;
        viewportState.managedMeta = metas.managed[0];
      } else {
        var created = doc.createElement("meta");
        created.setAttribute("name", "viewport");
        created.setAttribute(MANAGED_VIEWPORT_ATTR, "true");
        created.setAttribute("content", MOBILE_VIEWPORT_CONTENT);
        head.appendChild(created);
        viewportState.createdByRuntime = true;
        viewportState.originalMeta = null;
        viewportState.hadOriginalContentAttr = false;
        viewportState.originalContent = null;
        viewportState.managedMeta = created;
      }
    }

    if (
      viewportState.managedMeta &&
      viewportState.managedMeta.getAttribute("content") !==
        MOBILE_VIEWPORT_CONTENT
    ) {
      viewportState.managedMeta.setAttribute(
        "content",
        MOBILE_VIEWPORT_CONTENT
      );
    }
    viewportState.active = true;
  }

  // ==========================================================================
  // Semantic DOM Tagging (Browse Grid, Listing Detail Split Panes, Flow Guards)
  // ==========================================================================

  function setTag(el, attr, value) {
    if (!el) {
      return;
    }
    var strValue = value === undefined ? "true" : String(value);
    if (el.getAttribute(attr) !== strValue) {
      el.setAttribute(attr, strValue);
    }
  }

  function removeTag(el, attr) {
    if (!el) {
      return;
    }
    if (el.hasAttribute(attr)) {
      el.removeAttribute(attr);
    }
  }

  function syncTagSet(attr, desiredSet) {
    var existing = doc.querySelectorAll("[" + attr + "]");
    for (var i = 0; i < existing.length; i += 1) {
      if (!desiredSet.has(existing[i])) {
        removeTag(existing[i], attr);
      }
    }
    desiredSet.forEach(function (el) {
      setTag(el, attr, "true");
    });
  }

  function clearTagAttributes(attrs) {
    for (var i = 0; i < attrs.length; i += 1) {
      var attr = attrs[i];
      var tagged = doc.querySelectorAll("[" + attr + "]");
      for (var j = 0; j < tagged.length; j += 1) {
        removeTag(tagged[j], attr);
      }
    }
  }

  function clearAllSemanticTags() {
    clearTagAttributes(ALL_SEMANTIC_TAG_ATTRS);
  }

  function extractListingItemID(rawHref) {
    if (!rawHref) {
      return null;
    }
    var match = String(rawHref).match(
      /\/marketplace\/(?:[^/?#]+\/)?item\/([^/?#]+)/i
    );
    return match && match[1] ? match[1].toLowerCase() : null;
  }

  function isListingDetailRoute(rawURL) {
    var target = rawURL || (win.location && win.location.href) || "";
    if (!target) {
      return false;
    }
    var parsed;
    try {
      parsed = new URL(String(target), MARKETPLACE_HOME_URL);
    } catch (_) {
      return false;
    }
    var host = (parsed.hostname || "").toLowerCase();
    if (!isFacebookWebHost(host)) {
      return false;
    }
    var normalizedPath = normalizePath(parsed.pathname);
    return /^\/marketplace\/(?:[^/]+\/)?item\/[^/]+/.test(normalizedPath);
  }

  function isExcludedNavigationOrBanner(el) {
    if (!el || typeof el.closest !== "function") {
      return false;
    }
    return Boolean(
      el.closest(
        '[role="banner"], [role="navigation"], [role="complementary"], nav, aside'
      )
    );
  }

  function isChatOrPopupRegion(el) {
    if (!el || typeof el.closest !== "function") {
      return false;
    }
    if (
      el.closest(
        '[data-pagelet="ChatTab"], [data-pagelet="MWChatDock"], [data-pagelet="ChatDock"], [data-pagelet="MessengerDock"], [data-pagelet="MWChatTab"], [data-pagelet="ChatHeads"], [aria-label="New message"]'
      )
    ) {
      return true;
    }
    var dialog = el.closest('[role="dialog"]');
    if (dialog) {
      var label = (dialog.getAttribute("aria-label") || "").toLowerCase();
      if (label.indexOf("chat") !== -1 || label.indexOf("new message") !== -1) {
        return true;
      }
    }
    return false;
  }

  function isPriceText(rawText) {
    var text = String(rawText || "").trim();
    if (!text || text.length > 32) {
      return false;
    }
    if (/^free$/i.test(text)) {
      return true;
    }
    if (
      /^(?:[A-Z]{1,3}\s*)?[$€£¥₹₩₪₱₫฿₴₦]\s*\d[\d,.]*(?:\s*(?:k|m))?(?:\s*[-–—]\s*(?:[A-Z]{1,3}\s*)?[$€£¥₹₩₪₱₫฿₴₦]?\s*\d[\d,.]*(?:\s*(?:k|m))?)?$/i.test(
        text
      )
    ) {
      return true;
    }
    if (/^\d[\d,.]*\s*[$€£¥₹]$/i.test(text)) {
      return true;
    }
    return false;
  }

  function hasDirectNonWhitespaceText(el) {
    var child = el.firstChild;
    while (child) {
      if (child.nodeType === 3 && child.nodeValue && child.nodeValue.trim()) {
        return true;
      }
      child = child.nextSibling;
    }
    return false;
  }

  var IGNORED_TEXT_TAGS = {
    SCRIPT: true,
    STYLE: true,
    NOSCRIPT: true,
    SVG: true,
    IMG: true,
    VIDEO: true,
    BUTTON: true,
    INPUT: true,
    TEXTAREA: true,
    SELECT: true,
  };

  function collectCardTextElements(card) {
    var results = [];

    function walk(node) {
      if (!node || node.nodeType !== 1) {
        return;
      }
      var tag = node.tagName;
      if (IGNORED_TEXT_TAGS[tag]) {
        return;
      }
      if (node !== card && hasDirectNonWhitespaceText(node)) {
        // Avoid tagging an anchor that wraps an image directly as a text leaf.
        if (tag === "A" && node.querySelector("img")) {
          // Do not tag the image-wrapping anchor itself.
        } else {
          results.push(node);
          return;
        }
      }
      var children = node.children;
      for (var i = 0; i < children.length; i += 1) {
        walk(children[i]);
      }
    }

    walk(card);
    return results;
  }

  function findPrimaryCardImage(card) {
    var images = card.querySelectorAll("img");
    if (!images || images.length === 0) {
      return null;
    }
    var fallback = null;
    for (var i = 0; i < images.length; i += 1) {
      var img = images[i];
      if (!fallback) {
        fallback = img;
      }
      var widthAttr = parseInt(img.getAttribute("width") || "", 10);
      var heightAttr = parseInt(img.getAttribute("height") || "", 10);
      if (
        !isNaN(widthAttr) &&
        !isNaN(heightAttr) &&
        widthAttr <= 24 &&
        heightAttr <= 24
      ) {
        continue;
      }
      return img;
    }
    return fallback;
  }

  function tagBrowseFeed() {
    var grids = new Set();
    var cards = new Set();
    var mediaImages = new Set();
    var mediaBoxes = new Set();
    var prices = new Set();
    var titles = new Set();

    var searchRoot = doc.querySelector('[role="main"]') || doc.body;
    if (!searchRoot) {
      clearTagAttributes(BROWSE_TAG_ATTRS);
      return [];
    }

    var rawAnchors = searchRoot.querySelectorAll('a[href*="/marketplace/item/"]');
    var candidateAnchors = [];
    for (var i = 0; i < rawAnchors.length; i += 1) {
      var anchor = rawAnchors[i];
      if (
        isExcludedNavigationOrBanner(anchor) ||
        isChatOrPopupRegion(anchor) ||
        anchor.closest('[data-mp-detail-layout="true"]')
      ) {
        continue;
      }
      var itemID = extractListingItemID(anchor.getAttribute("href"));
      if (!itemID) {
        continue;
      }
      candidateAnchors.push({ anchor: anchor, itemID: itemID });
    }

    if (candidateAnchors.length >= 2) {
      var elementItemIDs = new Map();

      for (var j = 0; j < candidateAnchors.length; j += 1) {
        var entry = candidateAnchors[j];
        var cursor = entry.anchor;
        while (cursor && cursor !== doc.documentElement) {
          var setForNode = elementItemIDs.get(cursor);
          if (!setForNode) {
            setForNode = new Set();
            elementItemIDs.set(cursor, setForNode);
          }
          setForNode.add(entry.itemID);
          if (cursor === searchRoot) {
            break;
          }
          cursor = cursor.parentElement;
        }
      }

      elementItemIDs.forEach(function (itemSet, container) {
        if (itemSet.size < 2) {
          return;
        }
        if (
          isExcludedNavigationOrBanner(container) ||
          isChatOrPopupRegion(container) ||
          container.closest('[data-mp-detail-layout="true"]')
        ) {
          return;
        }

        var directCards = [];
        var representedItemIDs = new Set();
        var children = container.children;
        for (var c = 0; c < children.length; c += 1) {
          var child = children[c];
          var childItems = elementItemIDs.get(child);
          if (childItems && childItems.size === 1) {
            directCards.push(child);
            childItems.forEach(function (id) {
              representedItemIDs.add(id);
            });
          }
        }

        if (directCards.length >= 2 && representedItemIDs.size >= 2) {
          grids.add(container);
          for (var k = 0; k < directCards.length; k += 1) {
            var card = directCards[k];
            cards.add(card);

            var primaryImg = findPrimaryCardImage(card);
            if (primaryImg) {
              mediaImages.add(primaryImg);
              var mediaWrap = primaryImg.parentElement;
              var depth = 0;
              while (
                mediaWrap &&
                mediaWrap !== card &&
                depth < 3 &&
                (mediaWrap.textContent || "").trim() === ""
              ) {
                mediaBoxes.add(mediaWrap);
                mediaWrap = mediaWrap.parentElement;
                depth += 1;
              }
            }

            var textEls = collectCardTextElements(card);
            var priceIdx = -1;
            for (var t = 0; t < textEls.length; t += 1) {
              if (isPriceText(textEls[t].textContent)) {
                prices.add(textEls[t]);
                priceIdx = t;
                break;
              }
            }
            var titleStart = priceIdx >= 0 ? priceIdx + 1 : 0;
            for (var u = titleStart; u < textEls.length; u += 1) {
              var candidateText = (textEls[u].textContent || "").trim();
              if (candidateText && !isPriceText(candidateText)) {
                titles.add(textEls[u]);
                break;
              }
            }
          }
        }
      });
    }

    syncTagSet("data-mp-browse-grid", grids);
    syncTagSet("data-mp-listing-card", cards);
    syncTagSet("data-mp-listing-media", mediaImages);
    syncTagSet("data-mp-listing-media-box", mediaBoxes);
    syncTagSet("data-mp-listing-price", prices);
    syncTagSet("data-mp-listing-title", titles);

    return Array.from(grids);
  }

  function hasSellerProfileLink(el) {
    return Boolean(
      el.querySelector(
        'a[href*="/commerce/profile"], a[href*="/marketplace/profile"]'
      )
    );
  }

  function hasQuickMessageControl(el) {
    if (
      el.querySelector(
        'textarea, input[type="text"], input:not([type]), [contenteditable="true"], form[aria-label*="message" i], [aria-label*="send seller" i], [aria-label*="message to seller" i]'
      )
    ) {
      return true;
    }
    var buttons = el.querySelectorAll('button, [role="button"]');
    for (var i = 0; i < buttons.length; i += 1) {
      var btn = buttons[i];
      var label = (btn.getAttribute("aria-label") || "").trim().toLowerCase();
      var text = (btn.textContent || "").trim().toLowerCase();
      if (
        label === "send" ||
        label === "send message" ||
        label.indexOf("send seller") !== -1 ||
        text === "send" ||
        text === "send message"
      ) {
        return true;
      }
    }
    return false;
  }

  function hasDetailVisualMedia(el) {
    return Boolean(el.querySelector('img, video, [role="img"]'));
  }

  function isUtilityChild(el) {
    if (!el || el.nodeType !== 1) {
      return true;
    }
    var tag = el.tagName;
    if (
      tag === "NAV" ||
      tag === "ASIDE" ||
      tag === "HEADER" ||
      tag === "FOOTER" ||
      tag === "SCRIPT" ||
      tag === "STYLE" ||
      tag === "BUTTON"
    ) {
      return true;
    }
    var role = (el.getAttribute("role") || "").toLowerCase();
    if (role === "banner" || role === "navigation" || role === "complementary") {
      return true;
    }
    return isChatOrPopupRegion(el);
  }

  function scoreDetailInfoPane(el) {
    if (isUtilityChild(el)) {
      return 0;
    }
    var score = 0;
    if (hasSellerProfileLink(el)) {
      score += 4;
    }
    if (hasQuickMessageControl(el)) {
      score += 4;
    }
    if (el.querySelector('h1, h2, [role="heading"]')) {
      score += 2;
    }
    var text = (el.textContent || "").trim();
    if (/(?:[$€£¥₹]\s*\d|\bfree\b)/i.test(text)) {
      score += 2;
    }
    if (text.length >= 40) {
      score += 1;
    }
    return score;
  }

  function scoreDetailMediaPane(el) {
    if (isUtilityChild(el)) {
      return 0;
    }
    if (!hasDetailVisualMedia(el)) {
      return 0;
    }
    if (hasSellerProfileLink(el) || hasQuickMessageControl(el)) {
      return 0;
    }
    var score = 3;
    if (
      el.querySelector(
        '[aria-label*="photo" i], [aria-label*="image" i], [aria-label*="next" i], [aria-label*="previous" i], figure'
      ) ||
      el.querySelectorAll("img").length > 1
    ) {
      score += 2;
    }
    var textLen = (el.textContent || "").trim().length;
    if (textLen < 120) {
      score += 1;
    }
    return score;
  }

  function countDistinctListingLinks(el) {
    var links = el.querySelectorAll('a[href*="/marketplace/item/"]');
    var ids = new Set();
    for (var i = 0; i < links.length; i += 1) {
      var id = extractListingItemID(links[i].getAttribute("href"));
      if (id) {
        ids.add(id);
      }
    }
    return ids.size;
  }

  function getElementDepth(el) {
    var depth = 0;
    var cursor = el;
    while (cursor && cursor !== doc.documentElement) {
      depth += 1;
      cursor = cursor.parentElement;
    }
    return depth;
  }

  function findDetailSplitCandidateInRoot(root) {
    if (!root) {
      return null;
    }
    var candidates = [root];
    var descendants = root.querySelectorAll("div, section, article, main");
    for (var i = 0; i < descendants.length; i += 1) {
      candidates.push(descendants[i]);
    }

    var best = null;

    for (var c = 0; c < candidates.length; c += 1) {
      var container = candidates[c];
      if (
        isExcludedNavigationOrBanner(container) ||
        isChatOrPopupRegion(container)
      ) {
        continue;
      }

      var rawChildren = container.children;
      if (rawChildren.length < 2 || rawChildren.length > 6) {
        continue;
      }

      var paneChildren = [];
      for (var k = 0; k < rawChildren.length; k += 1) {
        if (!isUtilityChild(rawChildren[k])) {
          paneChildren.push(rawChildren[k]);
        }
      }

      if (paneChildren.length < 2 || paneChildren.length > 4) {
        continue;
      }

      // Skip browse-grid containers whose direct children are distinct listing links.
      var singleListingChildCount = 0;
      for (var p = 0; p < paneChildren.length; p += 1) {
        if (countDistinctListingLinks(paneChildren[p]) === 1) {
          singleListingChildCount += 1;
        }
      }
      if (singleListingChildCount >= 2) {
        continue;
      }

      var bestPairForContainer = null;
      for (var a = 0; a < paneChildren.length; a += 1) {
        var mediaScore = scoreDetailMediaPane(paneChildren[a]);
        if (mediaScore < 3) {
          continue;
        }
        for (var b = 0; b < paneChildren.length; b += 1) {
          if (a === b) {
            continue;
          }
          var infoScore = scoreDetailInfoPane(paneChildren[b]);
          if (infoScore < 4) {
            continue;
          }
          var combined = mediaScore + infoScore;
          if (!bestPairForContainer || combined > bestPairForContainer.score) {
            bestPairForContainer = {
              container: container,
              mediaPane: paneChildren[a],
              infoPane: paneChildren[b],
              score: combined,
              depth: getElementDepth(container),
            };
          }
        }
      }

      if (bestPairForContainer) {
        if (
          !best ||
          bestPairForContainer.depth > best.depth ||
          (bestPairForContainer.depth === best.depth &&
            bestPairForContainer.score > best.score)
        ) {
          best = bestPairForContainer;
        }
      }
    }

    return best;
  }

  function tagListingDetail() {
    var layouts = new Set();
    var mediaPanes = new Set();
    var infoPanes = new Set();

    var detailContainer = null;

    if (isListingDetailRoute(win.location && win.location.href)) {
      var roots = [];
      var dialogs = doc.querySelectorAll('[role="dialog"]');
      for (var i = 0; i < dialogs.length; i += 1) {
        if (!isChatOrPopupRegion(dialogs[i])) {
          roots.push(dialogs[i]);
        }
      }
      var mainEl = doc.querySelector('[role="main"]');
      if (mainEl) {
        roots.push(mainEl);
      }
      if (roots.length === 0 && doc.body) {
        roots.push(doc.body);
      }

      var match = null;
      for (var r = 0; r < roots.length; r += 1) {
        match = findDetailSplitCandidateInRoot(roots[r]);
        if (match) {
          break;
        }
      }

      if (match) {
        detailContainer = match.container;
        layouts.add(match.container);
        mediaPanes.add(match.mediaPane);
        infoPanes.add(match.infoPane);
      }
    }

    syncTagSet("data-mp-detail-layout", layouts);
    syncTagSet("data-mp-detail-media", mediaPanes);
    syncTagSet("data-mp-detail-info", infoPanes);

    return detailContainer;
  }

  function tagFlowContainers(targets) {
    var activeFlow = new Set();
    for (var i = 0; i < targets.length; i += 1) {
      var node = targets[i] ? targets[i].parentElement : null;
      while (node && node !== doc.body && node !== doc.documentElement) {
        if (
          !isExcludedNavigationOrBanner(node) &&
          !isChatOrPopupRegion(node) &&
          node.getAttribute("data-mp-browse-grid") !== "true" &&
          node.getAttribute("data-mp-detail-layout") !== "true" &&
          node.getAttribute("data-mp-detail-media") !== "true" &&
          node.getAttribute("data-mp-detail-info") !== "true"
        ) {
          activeFlow.add(node);
        }
        node = node.parentElement;
      }
    }
    syncTagSet("data-mp-flow-container", activeFlow);
  }

  function runSemanticTagging() {
    if (state.destroyed || !doc.body) {
      return;
    }
    if (!isLayoutActive()) {
      clearAllSemanticTags();
      return;
    }

    // Tag listing detail split panes first so browse tagging never re-tags
    // links inside the active detail view.
    var detailContainer = tagListingDetail();
    var browseGrids = tagBrowseFeed();

    var flowTargets = [];
    var mainEl = doc.querySelector('[role="main"]');
    if (mainEl) {
      flowTargets.push(mainEl);
    }
    if (detailContainer) {
      flowTargets.push(detailContainer);
    }
    for (var i = 0; i < browseGrids.length; i += 1) {
      flowTargets.push(browseGrids[i]);
    }
    tagFlowContainers(flowTargets);
  }

  var bodyObserver = null;
  var tagThrottleTimer = null;

  function isLayoutActive() {
    return Boolean(
      doc.documentElement &&
        doc.documentElement.classList &&
        doc.documentElement.classList.contains(ROOT_LAYOUT_CLASS)
    );
  }

  function cancelScheduledTagging() {
    if (tagThrottleTimer !== null) {
      win.clearTimeout(tagThrottleTimer);
      tagThrottleTimer = null;
    }
  }

  function scheduleSemanticTagging() {
    if (state.destroyed || !isLayoutActive()) {
      return;
    }
    if (tagThrottleTimer !== null) {
      return;
    }
    tagThrottleTimer = win.setTimeout(function () {
      tagThrottleTimer = null;
      if (!state.destroyed && isLayoutActive()) {
        runSemanticTagging();
      }
    }, TAG_THROTTLE_MS);
  }

  function ensureBodyObserver() {
    if (
      bodyObserver ||
      state.destroyed ||
      !doc.body ||
      typeof win.MutationObserver !== "function"
    ) {
      return;
    }
    bodyObserver = new win.MutationObserver(function () {
      if (!state.destroyed && isLayoutActive()) {
        scheduleSemanticTagging();
      }
    });
    // Observe childList changes only so our own data-mp-* attribute writes
    // never trigger recursive observer loops.
    bodyObserver.observe(doc.body, {
      childList: true,
      subtree: true,
    });
  }

  function syncLayoutState(urlOverride) {
    var shouldActivate = syncRootLayoutClass(urlOverride);
    syncViewportMeta(shouldActivate);
    if (shouldActivate) {
      ensureBodyObserver();
      cancelScheduledTagging();
      runSemanticTagging();
    } else {
      cancelScheduledTagging();
      clearAllSemanticTags();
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
      syncLayoutState(win.location.href);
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
      syncLayoutState(currentURL);
      emitBlockedRoute(decision.url, decision.reason);
      redirectToMarketplace();
      return;
    }
    if (decision.action === "block") {
      syncLayoutState(currentURL);
      emitBlockedRoute(decision.url, decision.reason);
      return;
    }
    syncLayoutState(currentURL);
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
    syncLayoutState(win.location.href);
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
    cancelScheduledTagging();
    if (bodyObserver) {
      bodyObserver.disconnect();
      bodyObserver = null;
    }
    if (rootClassObserver) {
      rootClassObserver.disconnect();
      rootClassObserver = null;
    }
    clearAllSemanticTags();
    syncViewportMeta(false);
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
    mobileViewportContent: MOBILE_VIEWPORT_CONTENT,
    isLayoutEnabled: function () {
      return state.layoutEnabled;
    },
    isLayoutActive: isLayoutActive,
    setLayoutEnabled: function (enabled) {
      state.layoutEnabled = Boolean(enabled);
      return syncLayoutState(win.location.href);
    },
    syncLayout: function () {
      return syncLayoutState(win.location.href);
    },
    classifyURL: classifyURL,
    isAuthRoute: isAuthRoute,
    destroy: destroy,
  };

  // Initial route evaluation at document start.
  var initialURL = win.location && win.location.href;
  var initialDecision = classifyURL(initialURL);
  syncLayoutState(initialURL);
  if (initialDecision.action === "redirectToMarketplace") {
    emitBlockedRoute(initialDecision.url, initialDecision.reason);
    redirectToMarketplace();
  } else if (initialDecision.action === "allow" && isHTTPURL(initialURL)) {
    emitRouteChanged(initialURL);
  }
})(typeof window !== "undefined" ? window : null, typeof document !== "undefined" ? document : null);

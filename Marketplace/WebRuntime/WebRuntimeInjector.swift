import Foundation
import WebKit

struct WebRuntimeAssets: Equatable, Sendable {
    let css: String
    let script: String
}

struct WebRuntimeInjector {
    static let styleElementID = "mp-runtime-style"
    static let resourceName = "marketplace"
    static let resourceSubdirectory = "WebRuntime"

    let bundle: Bundle

    init(bundle: Bundle = .main) {
        self.bundle = bundle
    }

    func resourceURL(extension fileExtension: String) -> URL? {
        if let rootURL = bundle.url(
            forResource: Self.resourceName,
            withExtension: fileExtension
        ) {
            return rootURL
        }
        return bundle.url(
            forResource: Self.resourceName,
            withExtension: fileExtension,
            subdirectory: Self.resourceSubdirectory
        )
    }

    func loadAssets() -> WebRuntimeAssets? {
        guard let cssURL = resourceURL(extension: "css"),
              let scriptURL = resourceURL(extension: "js"),
              let css = try? String(contentsOf: cssURL, encoding: .utf8),
              let script = try? String(contentsOf: scriptURL, encoding: .utf8)
        else {
            return nil
        }

        return WebRuntimeAssets(css: css, script: script)
    }

    static func makeStyleInjectionSource(css: String) -> String {
        let encodedCSS = jsonEncodedString(css)
        let encodedStyleID = jsonEncodedString(styleElementID)
        return """
        (function injectMarketplaceStyle() {
          "use strict";
          var styleId = \(encodedStyleID);
          var cssText = \(encodedCSS);

          function ensureStyleElement() {
            var existing = document.getElementById(styleId);
            if (existing) {
              if (existing.textContent !== cssText) {
                existing.textContent = cssText;
              }
              return;
            }

            var style = document.createElement("style");
            style.id = styleId;
            style.textContent = cssText;

            var container = document.head || document.documentElement;
            if (container) {
              container.appendChild(style);
            }
          }

          ensureStyleElement();

          if (!document.head && document.addEventListener) {
            document.addEventListener("DOMContentLoaded", function () {
              var style = document.getElementById(styleId);
              if (!style) {
                ensureStyleElement();
              } else if (document.head && style.parentNode !== document.head) {
                document.head.appendChild(style);
              }
            }, { once: true });
          }
        })();
        """
    }

    static func makeRuntimeInjectionSource(
        script: String,
        initialLayoutEnabled: Bool = true
    ) -> String {
        let layoutEnabledLiteral = initialLayoutEnabled ? "true" : "false"
        return """
        (function configureMarketplaceRuntime() {
          "use strict";
          window.__marketplaceRuntimeConfig = Object.assign(
            {},
            window.__marketplaceRuntimeConfig || {},
            { layoutEnabled: \(layoutEnabledLiteral) }
          );
        })();
        \(script)
        """
    }

    @MainActor
    func makeUserScripts(initialLayoutEnabled: Bool = true) -> [WKUserScript] {
        guard let assets = loadAssets() else {
            return []
        }

        let styleScript = WKUserScript(
            source: Self.makeStyleInjectionSource(css: assets.css),
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        let runtimeScript = WKUserScript(
            source: Self.makeRuntimeInjectionSource(
                script: assets.script,
                initialLayoutEnabled: initialLayoutEnabled
            ),
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )

        return [styleScript, runtimeScript]
    }

    @MainActor
    func inject(
        into userContentController: WKUserContentController,
        initialLayoutEnabled: Bool = true
    ) {
        for userScript in makeUserScripts(initialLayoutEnabled: initialLayoutEnabled) {
            userContentController.addUserScript(userScript)
        }
    }

    @MainActor
    func replaceUserScripts(
        in userContentController: WKUserContentController,
        initialLayoutEnabled: Bool = true
    ) {
        let userScripts = makeUserScripts(initialLayoutEnabled: initialLayoutEnabled)
        guard !userScripts.isEmpty else {
            return
        }
        userContentController.removeAllUserScripts()
        for userScript in userScripts {
            userContentController.addUserScript(userScript)
        }
    }

    private static func jsonEncodedString(_ value: String) -> String {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.withoutEscapingSlashes]
        if let data = try? encoder.encode(value),
           let encoded = String(data: data, encoding: .utf8)
        {
            return encoded
        }

        let escaped = value
            .replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "\"", with: "\\\"")
            .replacingOccurrences(of: "\n", with: "\\n")
            .replacingOccurrences(of: "\r", with: "\\r")
        return "\"\(escaped)\""
    }
}

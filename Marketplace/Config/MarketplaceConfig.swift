import Foundation
import UIKit
import WebKit

enum UserAgentMode: String, CaseIterable, Identifiable, Equatable, Sendable {
    case desktop
    case tablet

    var id: String { rawValue }

    var title: String {
        switch self {
        case .desktop:
            return "Desktop (macOS Safari)"
        case .tablet:
            return "Tablet (iPadOS Safari)"
        }
    }

    var userAgentString: String {
        switch self {
        case .desktop:
            return MarketplaceConfig.desktopMacOSSafariUserAgent
        case .tablet:
            return MarketplaceConfig.tabletIPadOSSafariUserAgent
        }
    }
}

struct MarketplaceConfig: Equatable, Sendable {
    static let marketplaceHomeURL = URL(string: "https://www.facebook.com/marketplace/")!
    static let marketplaceSavedURL = URL(string: "https://www.facebook.com/marketplace/you/saved")!
    static let messengerAppURL = URL(string: "fb-messenger://")!
    static let messengerPublicAppURL = URL(string: "fb-messenger-public://")!
    static let missingMessengerToastMessage =
        "Messenger isn't installed. Install Facebook Messenger to open chats."
    static let copiedURLToastMessage = "URL copied to clipboard."
    static let cookiesClearedToastMessage = "Cookies cleared. Please sign in again."
    static let desktopMacOSSafariUserAgent =
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"
    static let tabletIPadOSSafariUserAgent =
        "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"

    let initialURL: URL
    let userAgent: String

    init(
        initialURL: URL = MarketplaceConfig.marketplaceHomeURL,
        userAgent: String = MarketplaceConfig.desktopMacOSSafariUserAgent
    ) {
        self.initialURL = initialURL
        self.userAgent = userAgent
    }

    @MainActor
    func makeWebViewConfiguration(
        webRuntimeInjector: WebRuntimeInjector = WebRuntimeInjector(),
        initialLayoutEnabled: Bool = true
    ) -> WKWebViewConfiguration {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true
        configuration.defaultWebpagePreferences.preferredContentMode = .desktop
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = true
        webRuntimeInjector.inject(
            into: configuration.userContentController,
            initialLayoutEnabled: initialLayoutEnabled
        )
        return configuration
    }

    @MainActor
    func makeWebView(
        frame: CGRect = .zero,
        userAgent: String? = nil,
        initialLayoutEnabled: Bool = true
    ) -> WKWebView {
        let configuration = makeWebViewConfiguration(initialLayoutEnabled: initialLayoutEnabled)
        let webView = WKWebView(frame: frame, configuration: configuration)
        webView.customUserAgent = userAgent ?? self.userAgent
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = .systemBackground
        webView.scrollView.backgroundColor = .systemBackground
        return webView
    }
}

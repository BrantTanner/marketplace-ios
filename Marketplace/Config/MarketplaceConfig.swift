import Foundation
import UIKit
import WebKit

struct MarketplaceConfig: Equatable, Sendable {
    static let marketplaceHomeURL = URL(string: "https://www.facebook.com/marketplace/")!
    static let marketplaceSavedURL = URL(string: "https://www.facebook.com/marketplace/you/saved")!
    static let messengerAppURL = URL(string: "fb-messenger://")!
    static let messengerPublicAppURL = URL(string: "fb-messenger-public://")!
    static let missingMessengerToastMessage =
        "Messenger isn't installed. Install Facebook Messenger to open chats."
    static let desktopMacOSSafariUserAgent =
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"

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
        webRuntimeInjector: WebRuntimeInjector = WebRuntimeInjector()
    ) -> WKWebViewConfiguration {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true
        configuration.defaultWebpagePreferences.preferredContentMode = .desktop
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = true
        webRuntimeInjector.inject(into: configuration.userContentController)
        return configuration
    }

    @MainActor
    func makeWebView(frame: CGRect = .zero) -> WKWebView {
        let webView = WKWebView(frame: frame, configuration: makeWebViewConfiguration())
        webView.customUserAgent = userAgent
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = .systemBackground
        webView.scrollView.backgroundColor = .systemBackground
        return webView
    }
}

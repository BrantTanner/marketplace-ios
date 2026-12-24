import SwiftUI
import WebKit

struct MarketplaceWebView: UIViewRepresentable {
    let config: MarketplaceConfig

    init(config: MarketplaceConfig = MarketplaceConfig()) {
        self.config = config
    }

    func makeCoordinator() -> Coordinator {
        Coordinator(config: config)
    }

    func makeUIView(context: Context) -> WKWebView {
        let webView = config.makeWebView()
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        context.coordinator.loadInitialRequestIfNeeded(in: webView)
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {
        if uiView.customUserAgent != config.userAgent {
            uiView.customUserAgent = config.userAgent
        }
    }

    @MainActor
    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        private let config: MarketplaceConfig
        private var hasLoadedInitialRequest = false

        init(config: MarketplaceConfig) {
            self.config = config
            super.init()
        }

        func loadInitialRequestIfNeeded(in webView: WKWebView) {
            guard !hasLoadedInitialRequest else { return }
            hasLoadedInitialRequest = true
            webView.load(URLRequest(url: config.initialURL))
        }

        func webView(
            _ webView: WKWebView,
            createWebViewWith configuration: WKWebViewConfiguration,
            for navigationAction: WKNavigationAction,
            windowFeatures: WKWindowFeatures
        ) -> WKWebView? {
            if navigationAction.targetFrame == nil {
                webView.load(navigationAction.request)
            }
            return nil
        }
    }
}

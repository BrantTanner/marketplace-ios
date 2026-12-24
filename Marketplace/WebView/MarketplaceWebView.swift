import SwiftUI
import WebKit

struct MarketplaceWebView: UIViewRepresentable {
    let config: MarketplaceConfig
    private let externalURLOpener: ExternalURLOpening

    init(
        config: MarketplaceConfig = MarketplaceConfig(),
        externalURLOpener: ExternalURLOpening = SystemExternalURLOpener()
    ) {
        self.config = config
        self.externalURLOpener = externalURLOpener
    }

    func makeCoordinator() -> Coordinator {
        Coordinator(config: config, externalURLOpener: externalURLOpener)
    }

    func makeUIView(context: Context) -> WKWebView {
        let webView = config.makeWebView()
        context.coordinator.attach(to: webView)
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {
        if uiView.customUserAgent != config.userAgent {
            uiView.customUserAgent = config.userAgent
        }
    }

    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        coordinator.detach()
        uiView.navigationDelegate = nil
        uiView.uiDelegate = nil
    }

    @MainActor
    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        let navigationController: MarketplaceNavigationController

        init(
            config: MarketplaceConfig,
            externalURLOpener: ExternalURLOpening = SystemExternalURLOpener(),
            policy: MarketplaceNavigationPolicy = MarketplaceNavigationPolicy()
        ) {
            self.navigationController = MarketplaceNavigationController(
                config: config,
                policy: policy,
                externalURLOpener: externalURLOpener
            )
            super.init()
        }

        init(navigationController: MarketplaceNavigationController) {
            self.navigationController = navigationController
            super.init()
        }

        func attach(to webView: WKWebView) {
            webView.navigationDelegate = self
            webView.uiDelegate = self
            navigationController.observeURLChanges(in: webView)
            navigationController.loadInitialRequestIfNeeded(in: webView)
        }

        func detach() {
            navigationController.stopObservingURLChanges()
        }

        func loadInitialRequestIfNeeded(in webView: WKWebView) {
            navigationController.loadInitialRequestIfNeeded(in: webView)
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            let isMainFrame = navigationAction.targetFrame?.isMainFrame ?? true
            let isUserInitiated = navigationAction.navigationType == .linkActivated
            let context = NavigationRequestContext(
                url: navigationAction.request.url,
                isMainFrame: isMainFrame,
                isUserInitiated: isUserInitiated
            )
            let actionPolicy = navigationController.decidePolicy(for: context, in: webView)
            decisionHandler(actionPolicy)
        }

        func webView(
            _ webView: WKWebView,
            createWebViewWith configuration: WKWebViewConfiguration,
            for navigationAction: WKNavigationAction,
            windowFeatures: WKWindowFeatures
        ) -> WKWebView? {
            let context = NavigationRequestContext(
                url: navigationAction.request.url,
                isMainFrame: true,
                isUserInitiated: true
            )
            navigationController.handlePopupRequest(
                context,
                originalRequest: navigationAction.request,
                in: webView
            )
            return nil
        }
    }
}

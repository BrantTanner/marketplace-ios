import Combine
import SwiftUI
import UIKit
import WebKit

struct MarketplaceWebView: UIViewRepresentable {
    let config: MarketplaceConfig
    let store: MarketplaceAppStore?
    private let externalURLOpener: ExternalURLOpening

    init(
        config: MarketplaceConfig = MarketplaceConfig(),
        store: MarketplaceAppStore? = nil,
        externalURLOpener: ExternalURLOpening = SystemExternalURLOpener()
    ) {
        self.config = config
        self.store = store
        self.externalURLOpener = externalURLOpener
    }

    @MainActor
    private var effectiveUserAgent: String {
        store?.userAgentMode.userAgentString ?? config.userAgent
    }

    @MainActor
    private var effectiveLayoutEnabled: Bool {
        store?.isMobileLayoutEnabled ?? true
    }

    func makeCoordinator() -> Coordinator {
        Coordinator(
            config: config,
            store: store,
            externalURLOpener: externalURLOpener
        )
    }

    func makeUIView(context: Context) -> WKWebView {
        let webView = config.makeWebView(
            userAgent: effectiveUserAgent,
            initialLayoutEnabled: effectiveLayoutEnabled
        )
        context.coordinator.attach(to: webView)
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {
        let targetUserAgent = effectiveUserAgent
        if uiView.customUserAgent != targetUserAgent {
            uiView.customUserAgent = targetUserAgent
        }
    }

    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        coordinator.detach()
        uiView.navigationDelegate = nil
        uiView.uiDelegate = nil
    }

    @MainActor
    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        typealias JavaScriptEvaluator = @MainActor (WKWebView, String) -> Void

        let navigationController: MarketplaceNavigationController
        let webRuntimeBridge: WebRuntimeBridge
        let store: MarketplaceAppStore?

        private let webRuntimeInjector: WebRuntimeInjector
        private let refreshControlFactory: @MainActor () -> UIRefreshControl
        private let evaluateJavaScript: JavaScriptEvaluator
        private weak var webView: WKWebView?
        private weak var refreshControl: UIRefreshControl?
        private var commandCancellable: AnyCancellable?
        private var progressObservation: NSKeyValueObservation?
        private var isLoadingObservation: NSKeyValueObservation?

        init(
            config: MarketplaceConfig,
            store: MarketplaceAppStore? = nil,
            externalURLOpener: ExternalURLOpening = SystemExternalURLOpener(),
            policy: MarketplaceNavigationPolicy = MarketplaceNavigationPolicy(),
            webRuntimeInjector: WebRuntimeInjector = WebRuntimeInjector(),
            refreshControlFactory: @escaping @MainActor () -> UIRefreshControl = { UIRefreshControl() },
            evaluateJavaScript: @escaping JavaScriptEvaluator = { webView, script in
                webView.evaluateJavaScript(script, completionHandler: nil)
            }
        ) {
            self.store = store
            self.webRuntimeInjector = webRuntimeInjector
            self.refreshControlFactory = refreshControlFactory
            self.evaluateJavaScript = evaluateJavaScript
            self.navigationController = MarketplaceNavigationController(
                config: config,
                policy: policy,
                externalURLOpener: externalURLOpener,
                onAllowedURLChange: { [weak store] url in
                    store?.updateCurrentURL(url)
                },
                onMessengerUnavailable: { [weak store] in
                    store?.showToast(MarketplaceConfig.missingMessengerToastMessage)
                }
            )
            self.webRuntimeBridge = WebRuntimeBridge()
            super.init()
            self.webRuntimeBridge.onMessage = { [weak self] message in
                self?.handleWebRuntimeMessage(message)
            }
        }

        init(
            navigationController: MarketplaceNavigationController,
            store: MarketplaceAppStore? = nil,
            webRuntimeInjector: WebRuntimeInjector = WebRuntimeInjector(),
            refreshControlFactory: @escaping @MainActor () -> UIRefreshControl = { UIRefreshControl() },
            evaluateJavaScript: @escaping JavaScriptEvaluator = { webView, script in
                webView.evaluateJavaScript(script, completionHandler: nil)
            }
        ) {
            self.store = store
            self.webRuntimeInjector = webRuntimeInjector
            self.refreshControlFactory = refreshControlFactory
            self.evaluateJavaScript = evaluateJavaScript
            self.navigationController = navigationController
            self.webRuntimeBridge = WebRuntimeBridge()
            if let store {
                self.navigationController.onAllowedURLChange = { [weak store] url in
                    store?.updateCurrentURL(url)
                }
                if self.navigationController.onMessengerUnavailable == nil {
                    self.navigationController.onMessengerUnavailable = { [weak store] in
                        store?.showToast(MarketplaceConfig.missingMessengerToastMessage)
                    }
                }
            }
            super.init()
            self.webRuntimeBridge.onMessage = { [weak self] message in
                self?.handleWebRuntimeMessage(message)
            }
        }

        func attach(to webView: WKWebView) {
            detach()

            self.webView = webView
            webView.allowsBackForwardNavigationGestures = true
            webView.navigationDelegate = self
            webView.uiDelegate = self

            if let store {
                webView.customUserAgent = store.userAgentMode.userAgentString
                webRuntimeInjector.replaceUserScripts(
                    in: webView.configuration.userContentController,
                    initialLayoutEnabled: store.isMobileLayoutEnabled
                )
            }

            let refreshControl = refreshControlFactory()
            refreshControl.addTarget(
                self,
                action: #selector(handlePullToRefresh(_:)),
                for: .valueChanged
            )
            webView.scrollView.refreshControl = refreshControl
            self.refreshControl = refreshControl

            commandCancellable = store?.commands.sink { [weak self] command in
                self?.execute(command)
            }

            webRuntimeBridge.attach(to: webView.configuration.userContentController)
            navigationController.observeURLChanges(in: webView)
            observeLoadingState(in: webView)
            navigationController.loadInitialRequestIfNeeded(in: webView)
        }

        func detach() {
            webRuntimeBridge.detach()
            navigationController.stopObservingURLChanges()

            progressObservation?.invalidate()
            progressObservation = nil

            isLoadingObservation?.invalidate()
            isLoadingObservation = nil

            commandCancellable?.cancel()
            commandCancellable = nil

            if let refreshControl {
                refreshControl.removeTarget(
                    self,
                    action: #selector(handlePullToRefresh(_:)),
                    for: .valueChanged
                )
                if refreshControl.isRefreshing {
                    refreshControl.endRefreshing()
                }
                if webView?.scrollView.refreshControl === refreshControl {
                    webView?.scrollView.refreshControl = nil
                }
            }
            refreshControl = nil
            webView = nil
        }

        func loadInitialRequestIfNeeded(in webView: WKWebView) {
            navigationController.loadInitialRequestIfNeeded(in: webView)
        }

        func handleWebRuntimeMessage(_ message: WebRuntimeMessage) {
            guard let webView else { return }

            switch message {
            case .routeChanged(let url):
                navigationController.handleObservedURLChange(url, in: webView)

            case .blockedRoute(let url, _):
                navigationController.handleBlockedRoute(url, in: webView)

            case .filtersStateChanged(let isOpen):
                store?.setFiltersDrawerOpen(isOpen)

            case .openMessenger:
                navigationController.openMessenger()
            }
        }

        func execute(_ command: WebViewCommand) {
            guard let webView else {
                endRefreshingIfNeeded()
                return
            }

            switch command {
            case .load(let url):
                _ = webView.load(URLRequest(url: url))

            case .reload:
                reloadWebView(webView)

            case .toggleFiltersDrawer:
                evaluateJavaScript(
                    webView,
                    "window.__marketplaceRuntime && window.__marketplaceRuntime.toggleFiltersDrawer();"
                )

            case .setFiltersDrawerOpen(let isOpen):
                let argument = isOpen ? "true" : "false"
                evaluateJavaScript(
                    webView,
                    "window.__marketplaceRuntime && window.__marketplaceRuntime.setFiltersDrawerOpen(\(argument));"
                )

            case .setUserAgent(let userAgent):
                webView.customUserAgent = userAgent
                reloadWebView(webView)

            case .setMobileLayoutEnabled(let isEnabled):
                webRuntimeInjector.replaceUserScripts(
                    in: webView.configuration.userContentController,
                    initialLayoutEnabled: isEnabled
                )
                let argument = isEnabled ? "true" : "false"
                evaluateJavaScript(
                    webView,
                    "window.__marketplaceRuntime && window.__marketplaceRuntime.setLayoutEnabled(\(argument));"
                )
            }
        }

        private func reloadWebView(_ webView: WKWebView) {
            if webView.url != nil {
                _ = webView.reload()
            } else {
                let fallbackURL = store?.currentURL ?? navigationController.config.initialURL
                _ = webView.load(URLRequest(url: fallbackURL))
            }
        }

        func decidePolicy(
            for context: NavigationRequestContext,
            in webView: WKWebView
        ) -> WKNavigationActionPolicy {
            let actionPolicy = navigationController.decidePolicy(for: context, in: webView)
            if actionPolicy == .cancel {
                endRefreshingIfNeeded()
            }
            return actionPolicy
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
            let actionPolicy = decidePolicy(for: context, in: webView)
            decisionHandler(actionPolicy)
        }

        func webView(
            _ webView: WKWebView,
            didStartProvisionalNavigation navigation: WKNavigation!
        ) {
            store?.didStartLoading()
        }

        func webView(
            _ webView: WKWebView,
            didCommit navigation: WKNavigation!
        ) {
            store?.updateCurrentURL(webView.url)
        }

        func webView(
            _ webView: WKWebView,
            didFinish navigation: WKNavigation!
        ) {
            store?.didFinishLoading(url: webView.url)
            endRefreshingIfNeeded()
        }

        func webView(
            _ webView: WKWebView,
            didFail navigation: WKNavigation!,
            withError error: Error
        ) {
            handleNavigationFailure(error, in: webView)
        }

        func webView(
            _ webView: WKWebView,
            didFailProvisionalNavigation navigation: WKNavigation!,
            withError error: Error
        ) {
            handleNavigationFailure(error, in: webView)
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

        @objc private func handlePullToRefresh(_ sender: UIRefreshControl) {
            execute(.reload)
        }

        private func observeLoadingState(in webView: WKWebView) {
            progressObservation = webView.observe(\.estimatedProgress, options: [.new]) {
                [weak self, weak webView] _, change in
                let changedProgress = change.newValue
                if Thread.isMainThread {
                    MainActor.assumeIsolated {
                        guard let self, let webView else { return }
                        self.store?.updateLoadingProgress(
                            changedProgress ?? webView.estimatedProgress
                        )
                    }
                } else {
                    Task { @MainActor [weak self, weak webView] in
                        guard let self, let webView else { return }
                        self.store?.updateLoadingProgress(
                            changedProgress ?? webView.estimatedProgress
                        )
                    }
                }
            }

            isLoadingObservation = webView.observe(\.isLoading, options: [.new]) {
                [weak self, weak webView] _, change in
                let changedIsLoading = change.newValue
                if Thread.isMainThread {
                    MainActor.assumeIsolated {
                        guard let self, let webView else { return }
                        let isLoading = changedIsLoading ?? webView.isLoading
                        self.store?.updateLoadingState(isLoading: isLoading)
                        if !isLoading {
                            self.endRefreshingIfNeeded()
                        }
                    }
                } else {
                    Task { @MainActor [weak self, weak webView] in
                        guard let self, let webView else { return }
                        let isLoading = changedIsLoading ?? webView.isLoading
                        self.store?.updateLoadingState(isLoading: isLoading)
                        if !isLoading {
                            self.endRefreshingIfNeeded()
                        }
                    }
                }
            }
        }

        private func handleNavigationFailure(_ error: Error, in webView: WKWebView) {
            let nsError = error as NSError
            if nsError.domain == NSURLErrorDomain,
               nsError.code == NSURLErrorCancelled,
               webView.isLoading {
                return
            }
            store?.didFailLoading()
            endRefreshingIfNeeded()
        }

        private func endRefreshingIfNeeded() {
            guard let refreshControl, refreshControl.isRefreshing else { return }
            refreshControl.endRefreshing()
        }
    }
}

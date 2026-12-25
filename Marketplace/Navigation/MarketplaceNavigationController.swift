import Foundation
import UIKit
import WebKit

@MainActor
protocol WebViewRequestLoading: AnyObject {
    var currentURL: URL? { get }
    func loadRequest(_ request: URLRequest)
}

extension WKWebView: WebViewRequestLoading {
    var currentURL: URL? {
        url
    }

    func loadRequest(_ request: URLRequest) {
        _ = load(request)
    }
}

protocol ExternalURLOpening {
    @MainActor func open(_ url: URL, completion: (@MainActor @Sendable (Bool) -> Void)?)
}

extension ExternalURLOpening {
    @MainActor func open(_ url: URL) {
        open(url, completion: nil)
    }
}

struct SystemExternalURLOpener: ExternalURLOpening {
    init() {}

    @MainActor func open(_ url: URL, completion: (@MainActor @Sendable (Bool) -> Void)?) {
        UIApplication.shared.open(url, options: [:]) { success in
            guard let completion else { return }
            Task { @MainActor in
                completion(success)
            }
        }
    }
}

@MainActor
final class MarketplaceNavigationController {
    let config: MarketplaceConfig
    let policy: MarketplaceNavigationPolicy

    var onAllowedURLChange: (@MainActor (URL) -> Void)?

    private let externalURLOpener: ExternalURLOpening
    private var hasLoadedInitialRequest = false
    private var urlObservation: NSKeyValueObservation?
    private var lastBackstopRedirectedURL: URL?

    init(
        config: MarketplaceConfig = MarketplaceConfig(),
        policy: MarketplaceNavigationPolicy = MarketplaceNavigationPolicy(),
        externalURLOpener: ExternalURLOpening = SystemExternalURLOpener(),
        onAllowedURLChange: (@MainActor (URL) -> Void)? = nil
    ) {
        self.config = config
        self.policy = policy
        self.externalURLOpener = externalURLOpener
        self.onAllowedURLChange = onAllowedURLChange
    }

    func loadInitialRequestIfNeeded(in loader: WebViewRequestLoading) {
        guard !hasLoadedInitialRequest else { return }
        hasLoadedInitialRequest = true
        loader.loadRequest(URLRequest(url: config.initialURL))
    }

    func decidePolicy(
        for context: NavigationRequestContext,
        in loader: WebViewRequestLoading
    ) -> WKNavigationActionPolicy {
        switch policy.classify(context) {
        case .allow:
            if context.isMainFrame {
                lastBackstopRedirectedURL = nil
            }
            return .allow

        case .redirectToMarketplace:
            redirectToMarketplace(in: loader)
            return .cancel

        case .openExternalSafari(let externalURL):
            externalURLOpener.open(externalURL)
            return .cancel

        case .openMessenger:
            return .cancel

        case .block:
            return .cancel
        }
    }

    func handlePopupRequest(
        _ context: NavigationRequestContext,
        originalRequest: URLRequest? = nil,
        in loader: WebViewRequestLoading
    ) {
        // Ignore blank popup windows so scripts calling window.open("about:blank")
        // cannot overwrite the active Marketplace page.
        if context.url?.scheme?.lowercased() == "about" {
            return
        }

        switch policy.classify(context) {
        case .allow:
            lastBackstopRedirectedURL = nil
            if let originalRequest, originalRequest.url != nil {
                loader.loadRequest(originalRequest)
            } else if let url = context.url {
                loader.loadRequest(URLRequest(url: url))
            }

        case .redirectToMarketplace:
            redirectToMarketplace(in: loader)

        case .openExternalSafari(let externalURL):
            externalURLOpener.open(externalURL)

        case .openMessenger:
            break

        case .block:
            break
        }
    }

    func observeURLChanges(in webView: WKWebView) {
        stopObservingURLChanges()

        urlObservation = webView.observe(\.url, options: [.new]) { [weak self, weak webView] _, change in
            let changedValue: URL?? = change.newValue
            if Thread.isMainThread {
                MainActor.assumeIsolated {
                    guard let self, let webView else { return }
                    let observedURL: URL? = changedValue ?? webView.url
                    self.handleObservedURLChange(observedURL, in: webView)
                }
            } else {
                Task { @MainActor [weak self, weak webView] in
                    guard let self, let webView else { return }
                    let observedURL: URL? = changedValue ?? webView.url
                    self.handleObservedURLChange(observedURL, in: webView)
                }
            }
        }
    }

    func stopObservingURLChanges() {
        urlObservation?.invalidate()
        urlObservation = nil
    }

    func handleObservedURLChange(_ url: URL?, in loader: WebViewRequestLoading) {
        guard let url else { return }

        switch policy.classify(url, isMainFrame: true, isUserInitiated: false) {
        case .allow:
            lastBackstopRedirectedURL = nil
            onAllowedURLChange?(url)

        case .redirectToMarketplace:
            guard url != config.initialURL, lastBackstopRedirectedURL != url else {
                return
            }
            lastBackstopRedirectedURL = url
            redirectToMarketplace(in: loader)

        case .openExternalSafari, .openMessenger, .block:
            break
        }
    }

    func handleBlockedRoute(_ url: URL?, in loader: WebViewRequestLoading) {
        guard let url else { return }

        switch policy.classify(url, isMainFrame: true, isUserInitiated: false) {
        case .redirectToMarketplace:
            guard url != config.initialURL, lastBackstopRedirectedURL != url else {
                return
            }
            lastBackstopRedirectedURL = url
            redirectToMarketplace(in: loader)

        case .allow, .openExternalSafari, .openMessenger, .block:
            break
        }
    }

    private func redirectToMarketplace(in loader: WebViewRequestLoading) {
        loader.loadRequest(URLRequest(url: config.initialURL))
    }
}

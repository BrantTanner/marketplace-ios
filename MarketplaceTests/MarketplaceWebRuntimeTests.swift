import Foundation
import WebKit
import XCTest
@testable import Marketplace

@MainActor
final class MarketplaceWebRuntimeTests: XCTestCase {
    // MARK: - Bundled Assets & Zero Remote Loading

    func testBundledWebRuntimeResourcesLoadFromAppBundleWithoutRemoteLoading() throws {
        let cssURL = try XCTUnwrap(
            Bundle.main.url(forResource: "marketplace", withExtension: "css"),
            "Expected marketplace.css to be bundled inside Marketplace.app"
        )
        let jsURL = try XCTUnwrap(
            Bundle.main.url(forResource: "marketplace", withExtension: "js"),
            "Expected marketplace.js to be bundled inside Marketplace.app"
        )

        XCTAssertTrue(cssURL.isFileURL)
        XCTAssertTrue(jsURL.isFileURL)

        let injector = WebRuntimeInjector(bundle: .main)
        let assets = try XCTUnwrap(injector.loadAssets())

        XCTAssertFalse(assets.css.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        XCTAssertFalse(assets.script.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        XCTAssertTrue(assets.css.contains("/marketplace/inbox"))

        // Verify zero remote script/stylesheet loading inside bundled assets.
        let loweredCSS = assets.css.lowercased()
        XCTAssertFalse(loweredCSS.contains("@import"))
        XCTAssertFalse(loweredCSS.contains("url(http://"))
        XCTAssertFalse(loweredCSS.contains("url(https://"))
        XCTAssertFalse(loweredCSS.contains("url(\"http"))
        XCTAssertFalse(loweredCSS.contains("url('http"))

        let loweredScript = assets.script.lowercased()
        XCTAssertFalse(loweredScript.contains("<script"))
        XCTAssertFalse(loweredScript.contains("fetch("))
        XCTAssertFalse(loweredScript.contains("xmlhttprequest"))
        XCTAssertFalse(loweredScript.contains("import("))
    }

    func testWebViewConfigurationInjectsBundledStyleAndScriptAtDocumentStart() throws {
        let config = MarketplaceConfig()
        let webViewConfig = config.makeWebViewConfiguration()
        let userScripts = webViewConfig.userContentController.userScripts

        XCTAssertEqual(userScripts.count, 2, "Expected bundled style and runtime WKUserScripts")

        for script in userScripts {
            XCTAssertEqual(script.injectionTime, .atDocumentStart)
            XCTAssertTrue(script.isForMainFrameOnly)
        }

        let styleScript = userScripts[0]
        let runtimeScript = userScripts[1]

        XCTAssertTrue(styleScript.source.contains(WebRuntimeInjector.styleElementID))
        XCTAssertTrue(styleScript.source.contains("mp-layout-active"))
        XCTAssertTrue(styleScript.source.contains("data-mp-filter-sidebar"))
        XCTAssertTrue(styleScript.source.contains("data-mp-filter-backdrop"))
        XCTAssertTrue(styleScript.source.contains("/marketplace/inbox"))
        XCTAssertTrue(runtimeScript.source.contains("__marketplaceRuntime"))
        XCTAssertTrue(runtimeScript.source.contains("layoutEnabled: true"))
        XCTAssertTrue(runtimeScript.source.contains("routeChanged"))
        XCTAssertTrue(runtimeScript.source.contains("blockedRoute"))
        XCTAssertTrue(runtimeScript.source.contains("filtersStateChanged"))
        XCTAssertTrue(runtimeScript.source.contains("setFiltersDrawerOpen"))
        XCTAssertTrue(runtimeScript.source.contains("openMessenger"))
    }

    func testWebRuntimeInjectorHonorsInitialLayoutEnabledFalseAndReplacesUserScripts() {
        let injector = WebRuntimeInjector(bundle: .main)
        let disabledScripts = injector.makeUserScripts(initialLayoutEnabled: false)

        XCTAssertEqual(disabledScripts.count, 2)
        for script in disabledScripts {
            XCTAssertEqual(script.injectionTime, .atDocumentStart)
            XCTAssertTrue(script.isForMainFrameOnly)
        }

        let runtimeSource = disabledScripts[1].source
        XCTAssertTrue(runtimeSource.contains("__marketplaceRuntimeConfig"))
        XCTAssertTrue(runtimeSource.contains("layoutEnabled: false"))
        XCTAssertTrue(runtimeSource.contains("initMarketplaceWebRuntime"))

        let config = MarketplaceConfig()
        let disabledWebViewConfig = config.makeWebViewConfiguration(
            webRuntimeInjector: injector,
            initialLayoutEnabled: false
        )
        let controller = disabledWebViewConfig.userContentController
        XCTAssertEqual(controller.userScripts.count, 2)
        XCTAssertTrue(controller.userScripts[1].source.contains("layoutEnabled: false"))

        // Replacing scripts flips future page loads back to enabled without duplicating scripts.
        injector.replaceUserScripts(in: controller, initialLayoutEnabled: true)
        XCTAssertEqual(controller.userScripts.count, 2)
        XCTAssertTrue(controller.userScripts[1].source.contains("layoutEnabled: true"))
        XCTAssertFalse(controller.userScripts[1].source.contains("layoutEnabled: false"))
    }

    // MARK: - Weak Script Message Handler Memory Safety

    func testWeakScriptMessageHandlerDoesNotStronglyRetainTarget() {
        let contentController = WKUserContentController()
        weak var weakTarget: DummyScriptMessageHandler?
        var weakWrapper: WeakScriptMessageHandler?

        autoreleasepool {
            let target = DummyScriptMessageHandler()
            weakTarget = target
            let wrapper = WeakScriptMessageHandler(target: target)
            weakWrapper = wrapper

            contentController.add(wrapper, name: WebRuntimeMessageName.routeChanged.rawValue)
            XCTAssertNotNil(weakWrapper?.target)
        }

        XCTAssertNil(
            weakTarget,
            "WKUserContentController + WeakScriptMessageHandler must not retain the message handler target"
        )
        XCTAssertNil(weakWrapper?.target)

        contentController.removeScriptMessageHandler(forName: WebRuntimeMessageName.routeChanged.rawValue)
    }

    // MARK: - Bridge Message Handling & Coordinator Integration

    func testBridgeMessagesUpdateStoreRouteAndReinforceBlockedRouteRedirects() {
        let config = MarketplaceConfig()
        let store = MarketplaceAppStore(config: config)
        let webView = RuntimeSpyWebView(frame: .zero, configuration: config.makeWebViewConfiguration())
        let coordinator = MarketplaceWebView.Coordinator(config: config, store: store)

        coordinator.attach(to: webView)
        XCTAssertEqual(webView.loadedRequests.map(\.url), [MarketplaceConfig.marketplaceHomeURL])

        // 1. routeChanged for Saved updates store.currentURL and switches activeTab to .saved.
        let savedURL = makeURL("https://www.facebook.com/marketplace/you/saved")
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.routeChanged.rawValue,
            body: ["url": savedURL.absoluteString]
        )
        XCTAssertEqual(store.currentURL, savedURL)
        XCTAssertEqual(store.activeTab, .saved)
        XCTAssertEqual(webView.loadedRequests.count, 1)

        // 2. routeChanged for Marketplace listing detail updates store.currentURL and switches activeTab to .browse.
        let listingURL = makeURL("https://www.facebook.com/marketplace/item/987654321/")
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.routeChanged.rawValue,
            body: ["url": listingURL.absoluteString]
        )
        XCTAssertEqual(store.currentURL, listingURL)
        XCTAssertEqual(store.activeTab, .browse)
        XCTAssertEqual(webView.loadedRequests.count, 1)

        // 3. blockedRoute for a blocked Facebook Group redirects back to Marketplace home.
        let blockedGroupURL = "https://www.facebook.com/groups/123456789/"
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.blockedRoute.rawValue,
            body: ["url": blockedGroupURL, "reason": "non_marketplace_route"]
        )
        XCTAssertEqual(
            webView.loadedRequests.map(\.url),
            [MarketplaceConfig.marketplaceHomeURL, MarketplaceConfig.marketplaceHomeURL]
        )

        // 4. Duplicate blockedRoute for the same URL is suppressed to avoid redirect loops.
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.blockedRoute.rawValue,
            body: ["url": blockedGroupURL, "reason": "non_marketplace_route"]
        )
        XCTAssertEqual(webView.loadedRequests.count, 2)

        // 5. Returning to an allowed Marketplace route clears suppression, so a subsequent selling block redirects.
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.routeChanged.rawValue,
            body: ["url": MarketplaceConfig.marketplaceHomeURL.absoluteString]
        )
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.blockedRoute.rawValue,
            body: ["url": "https://www.facebook.com/marketplace/create/item", "reason": "selling_route"]
        )
        XCTAssertEqual(webView.loadedRequests.count, 3)
        XCTAssertEqual(webView.loadedRequests.last?.url, MarketplaceConfig.marketplaceHomeURL)

        // 6. blockedRoute for Facebook app deep link (`fb://`) is silently blocked without redirecting away.
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.blockedRoute.rawValue,
            body: ["url": "fb://profile/12345", "reason": "blocked_facebook_scheme"]
        )
        XCTAssertEqual(webView.loadedRequests.count, 3)

        // 7. Defensive check: routeChanged carrying a blocked URL does not pollute store.currentURL and redirects.
        let previousURL = store.currentURL
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.routeChanged.rawValue,
            body: ["url": "https://www.facebook.com/watch/?v=42"]
        )
        XCTAssertEqual(store.currentURL, previousURL)
        XCTAssertEqual(webView.loadedRequests.count, 4)

        // 8. Unknown message names or non-http(s) routeChanged payloads are ignored safely.
        coordinator.webRuntimeBridge.receive(
            name: "unknownEvent",
            body: ["url": "https://www.facebook.com/marketplace/"]
        )
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.routeChanged.rawValue,
            body: ["url": "about:blank"]
        )
        XCTAssertEqual(webView.loadedRequests.count, 4)

        // 9. Detaching cleans up handlers so later bridge messages do not act on detached WebView.
        coordinator.detach()
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.blockedRoute.rawValue,
            body: ["url": "https://www.facebook.com/reels/"]
        )
        XCTAssertEqual(webView.loadedRequests.count, 4)
    }

    func testFiltersStateChangedBridgeParsingAndCoordinatorSynchronization() {
        XCTAssertEqual(
            WebRuntimeMessage.parse(name: "filtersStateChanged", body: ["isOpen": true]),
            .filtersStateChanged(true)
        )
        XCTAssertEqual(
            WebRuntimeMessage.parse(name: "filtersStateChanged", body: ["isOpen": false]),
            .filtersStateChanged(false)
        )
        XCTAssertEqual(
            WebRuntimeMessage.parse(name: "filtersStateChanged", body: true),
            .filtersStateChanged(true)
        )
        XCTAssertEqual(
            WebRuntimeMessage.parse(name: "filtersStateChanged", body: false),
            .filtersStateChanged(false)
        )
        XCTAssertNil(WebRuntimeMessage.parse(name: "filtersStateChanged", body: ["isOpen": "true"]))
        XCTAssertNil(WebRuntimeMessage.parse(name: "filtersStateChanged", body: [:]))
        XCTAssertNil(WebRuntimeMessage.parse(name: "filtersStateChanged", body: 123))

        let config = MarketplaceConfig()
        let store = MarketplaceAppStore(config: config)
        let webView = RuntimeSpyWebView(frame: .zero, configuration: config.makeWebViewConfiguration())
        let coordinator = MarketplaceWebView.Coordinator(config: config, store: store)

        coordinator.attach(to: webView)
        XCTAssertFalse(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .browse)

        // Opening via web bridge updates drawer state and highlights Filters tab.
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.filtersStateChanged.rawValue,
            body: ["isOpen": true]
        )
        XCTAssertTrue(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .filters)

        // Malformed payload does not corrupt drawer state.
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.filtersStateChanged.rawValue,
            body: ["isOpen": "invalid"]
        )
        XCTAssertTrue(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .filters)

        // Closing via web bridge restores underlying active tab.
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.filtersStateChanged.rawValue,
            body: ["isOpen": false]
        )
        XCTAssertFalse(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .browse)

        // Detaching ignores subsequent filtersStateChanged notifications.
        coordinator.detach()
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.filtersStateChanged.rawValue,
            body: ["isOpen": true]
        )
        XCTAssertFalse(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .browse)
    }

    func testOpenMessengerBridgeParsingAndCoordinatorHandoffWithMissingAppToast() {
        XCTAssertEqual(
            WebRuntimeMessage.parse(
                name: "openMessenger",
                body: ["source": "quick_message", "url": "https://www.facebook.com/marketplace/item/123/"]
            ),
            .openMessenger(source: "quick_message")
        )
        XCTAssertEqual(
            WebRuntimeMessage.parse(name: "openMessenger", body: ["source": "link_click"]),
            .openMessenger(source: "link_click")
        )
        XCTAssertEqual(
            WebRuntimeMessage.parse(name: "openMessenger", body: "spa_route"),
            .openMessenger(source: "spa_route")
        )
        XCTAssertEqual(
            WebRuntimeMessage.parse(name: "openMessenger", body: [:]),
            .openMessenger(source: nil)
        )
        XCTAssertEqual(
            WebRuntimeMessage.parse(name: "openMessenger", body: ["source": "   "]),
            .openMessenger(source: nil)
        )

        let config = MarketplaceConfig()
        let externalOpener = RuntimeExternalURLOpener()
        let store = MarketplaceAppStore(config: config, externalURLOpener: externalOpener)
        let webView = RuntimeSpyWebView(frame: .zero, configuration: config.makeWebViewConfiguration())
        let coordinator = MarketplaceWebView.Coordinator(
            config: config,
            store: store,
            externalURLOpener: externalOpener
        )

        coordinator.attach(to: webView)
        XCTAssertEqual(webView.loadedRequests.map(\.url), [MarketplaceConfig.marketplaceHomeURL])

        // 1. openMessenger bridge message launches fb-messenger:// without redirecting the active listing.
        externalOpener.openHandler = { url in
            url == MarketplaceConfig.messengerAppURL
        }
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.openMessenger.rawValue,
            body: ["source": "quick_message", "url": "https://www.facebook.com/marketplace/item/555/"]
        )
        XCTAssertEqual(externalOpener.openedURLs, [MarketplaceConfig.messengerAppURL])
        XCTAssertEqual(webView.loadedRequests.count, 1)
        XCTAssertNil(store.toastMessage)

        // 2. When fb-messenger:// fails, falls back to fb-messenger-public:// without toast.
        externalOpener.reset()
        externalOpener.openHandler = { url in
            url == MarketplaceConfig.messengerPublicAppURL
        }
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.openMessenger.rawValue,
            body: ["source": "link_click", "url": "https://m.me/alex.seller"]
        )
        XCTAssertEqual(
            externalOpener.openedURLs,
            [MarketplaceConfig.messengerAppURL, MarketplaceConfig.messengerPublicAppURL]
        )
        XCTAssertNil(store.toastMessage)

        // 3. When neither Messenger scheme is installed, displays missing-Messenger toast.
        externalOpener.reset()
        externalOpener.openHandler = { _ in false }
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.openMessenger.rawValue,
            body: ["source": "quick_message", "url": "https://www.facebook.com/marketplace/item/555/"]
        )
        XCTAssertEqual(
            externalOpener.openedURLs,
            [MarketplaceConfig.messengerAppURL, MarketplaceConfig.messengerPublicAppURL]
        )
        XCTAssertEqual(store.toastMessage, MarketplaceConfig.missingMessengerToastMessage)
        store.dismissToast()

        // 4. Defensive check: routeChanged carrying /marketplace/inbox launches Messenger and redirects home.
        externalOpener.reset()
        externalOpener.openHandler = { url in
            url == MarketplaceConfig.messengerAppURL
        }
        let previousURL = store.currentURL
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.routeChanged.rawValue,
            body: ["url": "https://www.facebook.com/marketplace/inbox"]
        )
        XCTAssertEqual(store.currentURL, previousURL)
        XCTAssertEqual(externalOpener.openedURLs, [MarketplaceConfig.messengerAppURL])
        XCTAssertEqual(webView.loadedRequests.count, 2)
        XCTAssertEqual(webView.loadedRequests.last?.url, MarketplaceConfig.marketplaceHomeURL)

        // 5. Detaching ignores subsequent openMessenger messages cleanly.
        externalOpener.reset()
        coordinator.detach()
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.openMessenger.rawValue,
            body: ["source": "quick_message"]
        )
        XCTAssertTrue(externalOpener.openedURLs.isEmpty)
        XCTAssertNil(store.toastMessage)
    }

    // MARK: - Helpers

    private func makeURL(_ string: String) -> URL {
        guard let url = URL(string: string) else {
            XCTFail("Invalid test URL: \(string)")
            return MarketplaceConfig.marketplaceHomeURL
        }
        return url
    }
}

@MainActor
private final class DummyScriptMessageHandler: NSObject, WKScriptMessageHandler {
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {}
}

private final class RuntimeSpyWebView: WKWebView {
    private(set) var loadedRequests: [URLRequest] = []

    override func load(_ request: URLRequest) -> WKNavigation? {
        loadedRequests.append(request)
        return nil
    }
}

private final class RuntimeExternalURLOpener: ExternalURLOpening {
    @MainActor private(set) var openedURLs: [URL] = []
    @MainActor var openHandler: ((URL) -> Bool)?

    @MainActor func open(_ url: URL, completion: (@MainActor @Sendable (Bool) -> Void)?) {
        openedURLs.append(url)
        let result = openHandler?(url) ?? true
        completion?(result)
    }

    @MainActor func reset() {
        openedURLs.removeAll()
    }
}

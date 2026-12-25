import Combine
import Foundation
import UIKit
import WebKit
import XCTest
@testable import Marketplace

@MainActor
final class MarketplaceAppControllerTests: XCTestCase {
    // MARK: - Bottom Bar Metadata & WebView Configuration

    func testMarketplaceTabsAndConfigURLsMatchExpectedNavigationShell() {
        XCTAssertEqual(MarketplaceTab.allCases, [.browse, .filters, .saved, .messenger])
        XCTAssertEqual(MarketplaceTab.allCases.map(\.title), ["Browse", "Filters", "Saved", "Messenger"])
        XCTAssertEqual(
            MarketplaceTab.allCases.map(\.systemImage),
            ["storefront", "slider.horizontal.3", "bookmark", "message"]
        )

        XCTAssertEqual(
            MarketplaceConfig.marketplaceHomeURL.absoluteString,
            "https://www.facebook.com/marketplace/"
        )
        XCTAssertEqual(
            MarketplaceConfig.marketplaceSavedURL.absoluteString,
            "https://www.facebook.com/marketplace/you/saved"
        )
        XCTAssertEqual(
            MarketplaceConfig.messengerAppURL.absoluteString,
            "fb-messenger://"
        )
        XCTAssertEqual(
            MarketplaceConfig.messengerPublicAppURL.absoluteString,
            "fb-messenger-public://"
        )
    }

    func testMakeWebViewEnablesStandardLeftEdgeSwipeBackGesture() {
        let webView = MarketplaceConfig().makeWebView()
        XCTAssertTrue(webView.allowsBackForwardNavigationGestures)
    }

    // MARK: - Bottom Bar Tab Transitions & Emitted Commands

    func testBottomBarTabTransitionsEmitExpectedCommandsAndLaunchMessenger() {
        let externalOpener = AppControllerExternalURLOpener()
        let store = MarketplaceAppStore(externalURLOpener: externalOpener)
        var emittedCommands: [WebViewCommand] = []
        var cancellables: Set<AnyCancellable> = []

        store.commands
            .sink { emittedCommands.append($0) }
            .store(in: &cancellables)

        XCTAssertEqual(store.activeTab, .browse)
        XCTAssertEqual(store.currentURL, MarketplaceConfig.marketplaceHomeURL)

        // Tapping Saved navigates directly to saved Marketplace items.
        store.selectTab(.saved)
        XCTAssertEqual(store.activeTab, .saved)
        XCTAssertEqual(emittedCommands, [.load(MarketplaceConfig.marketplaceSavedURL)])

        // Tapping Browse returns cleanly to the main Marketplace feed.
        store.selectTab(.browse)
        XCTAssertEqual(store.activeTab, .browse)
        XCTAssertEqual(
            emittedCommands,
            [
                .load(MarketplaceConfig.marketplaceSavedURL),
                .load(MarketplaceConfig.marketplaceHomeURL),
            ]
        )

        // Tapping Messenger launches the standalone Messenger app directly without altering WebView routes.
        store.selectTab(.messenger)
        XCTAssertEqual(store.activeTab, .browse)
        XCTAssertEqual(emittedCommands.count, 2)
        XCTAssertEqual(externalOpener.openedURLs, [MarketplaceConfig.messengerAppURL])
        XCTAssertNil(store.toastMessage)

        // Tapping Filters toggles the filter drawer and syncs activeTab.
        emittedCommands.removeAll()
        store.selectTab(.filters)
        XCTAssertTrue(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .filters)
        XCTAssertEqual(emittedCommands, [.setFiltersDrawerOpen(true)])

        store.selectTab(.filters)
        XCTAssertFalse(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .browse)
        XCTAssertEqual(
            emittedCommands,
            [.setFiltersDrawerOpen(true), .setFiltersDrawerOpen(false)]
        )

        // Tapping Browse while the filter drawer is open closes the drawer before loading Marketplace home.
        emittedCommands.removeAll()
        store.selectTab(.filters)
        XCTAssertTrue(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .filters)

        emittedCommands.removeAll()
        store.selectTab(.browse)
        XCTAssertFalse(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .browse)
        XCTAssertEqual(
            emittedCommands,
            [.setFiltersDrawerOpen(false), .load(MarketplaceConfig.marketplaceHomeURL)]
        )

        // Tapping Saved while the filter drawer is open closes the drawer before loading Saved items.
        store.selectTab(.filters)
        XCTAssertEqual(store.activeTab, .filters)

        emittedCommands.removeAll()
        store.selectTab(.saved)
        XCTAssertFalse(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .saved)
        XCTAssertEqual(
            emittedCommands,
            [.setFiltersDrawerOpen(false), .load(MarketplaceConfig.marketplaceSavedURL)]
        )

        // Explicit reload emits .reload command.
        store.reload()
        XCTAssertEqual(emittedCommands.last, .reload)
    }

    // MARK: - Active Tab Synchronization

    func testActiveTabSynchronizesWithRouteUpdatesAndFilterDrawerState() {
        let store = MarketplaceAppStore()

        // Navigating to Saved variants highlights .saved.
        let savedRoutes = [
            "https://www.facebook.com/marketplace/you/saved",
            "https://m.facebook.com/marketplace/you/saved/",
            "https://www.facebook.com/marketplace/you/saved/items?ref=bookmark",
            "https://web.facebook.com/Marketplace/You/Saved",
        ]
        for rawURL in savedRoutes {
            let url = makeURL(rawURL)
            store.updateCurrentURL(url)
            XCTAssertEqual(store.currentURL, url)
            XCTAssertEqual(store.activeTab, .saved, "Expected .saved for \(rawURL)")
        }

        // Non-http(s) URLs like about:blank do not overwrite currentURL or reset activeTab.
        let lastSavedURL = store.currentURL
        store.updateCurrentURL(makeURL("about:blank"))
        XCTAssertEqual(store.currentURL, lastSavedURL)
        XCTAssertEqual(store.activeTab, .saved)

        // Navigating to Browse, listing detail, search, or lookalike paths highlights .browse.
        let browseRoutes = [
            "https://www.facebook.com/marketplace/",
            "https://www.facebook.com/marketplace/item/1234567890/",
            "https://www.facebook.com/marketplace/seattle/search?query=desk",
            "https://www.facebook.com/marketplace/you/saved-lookalike",
            "https://www.facebook.com/commerce/profile/999/",
        ]
        for rawURL in browseRoutes {
            let url = makeURL(rawURL)
            store.updateCurrentURL(url)
            XCTAssertEqual(store.currentURL, url)
            XCTAssertEqual(store.activeTab, .browse, "Expected .browse for \(rawURL)")
        }

        // Filter drawer takes visual precedence while open and restores underlying route tab on close.
        store.updateCurrentURL(makeURL("https://www.facebook.com/marketplace/you/saved"))
        XCTAssertEqual(store.activeTab, .saved)

        store.setFiltersDrawerOpen(true)
        XCTAssertEqual(store.activeTab, .filters)

        // Route change while drawer is open updates currentURL while keeping .filters highlighted.
        let listingURL = makeURL("https://www.facebook.com/marketplace/item/999/")
        store.updateCurrentURL(listingURL)
        XCTAssertEqual(store.currentURL, listingURL)
        XCTAssertEqual(store.activeTab, .filters)

        // Closing the drawer syncs activeTab back to the current route (.browse).
        store.setFiltersDrawerOpen(false)
        XCTAssertEqual(store.activeTab, .browse)

        // Re-opening and closing on Saved restores .saved.
        store.updateCurrentURL(makeURL("https://www.facebook.com/marketplace/you/saved"))
        store.setFiltersDrawerOpen(true)
        XCTAssertEqual(store.activeTab, .filters)
        store.setFiltersDrawerOpen(false)
        XCTAssertEqual(store.activeTab, .saved)
    }

    // MARK: - Loading Progress State Transitions

    func testLoadingProgressAndIsLoadingStateTransitions() {
        let store = MarketplaceAppStore()

        XCTAssertFalse(store.isLoading)
        XCTAssertEqual(store.loadingProgress, 0.0, accuracy: 0.0001)
        XCTAssertFalse(store.shouldShowLoadingProgress)

        // Starting a load shows the top progress bar.
        store.didStartLoading()
        XCTAssertTrue(store.isLoading)
        XCTAssertTrue(store.shouldShowLoadingProgress)

        // Partial progress updates remain visible and clamp out-of-range inputs.
        store.updateLoadingProgress(0.4)
        XCTAssertEqual(store.loadingProgress, 0.4, accuracy: 0.0001)
        XCTAssertTrue(store.shouldShowLoadingProgress)

        store.updateLoadingProgress(-0.5)
        XCTAssertEqual(store.loadingProgress, 0.0, accuracy: 0.0001)
        store.updateLoadingProgress(1.5)
        XCTAssertEqual(store.loadingProgress, 1.0, accuracy: 0.0001)

        // Completing load updates URL/tab and hides the progress bar.
        let savedURL = MarketplaceConfig.marketplaceSavedURL
        store.didFinishLoading(url: savedURL)
        XCTAssertFalse(store.isLoading)
        XCTAssertEqual(store.loadingProgress, 1.0, accuracy: 0.0001)
        XCTAssertFalse(store.shouldShowLoadingProgress)
        XCTAssertEqual(store.currentURL, savedURL)
        XCTAssertEqual(store.activeTab, .saved)

        // Starting another load resets progress from 1.0 back to 0.0 and shows bar again.
        store.didStartLoading()
        XCTAssertTrue(store.isLoading)
        XCTAssertEqual(store.loadingProgress, 0.0, accuracy: 0.0001)
        XCTAssertTrue(store.shouldShowLoadingProgress)

        // Failing mid-load hides the progress bar and resets progress cleanly.
        store.updateLoadingProgress(0.55)
        store.didFailLoading()
        XCTAssertFalse(store.isLoading)
        XCTAssertEqual(store.loadingProgress, 0.0, accuracy: 0.0001)
        XCTAssertFalse(store.shouldShowLoadingProgress)
    }

    // MARK: - Coordinator Integration: Commands, Gestures, KVO, & Pull-to-Refresh

    func testCoordinatorExecutesStoreCommandsAndSynchronizesRouteAndLoadingObservers() {
        let config = MarketplaceConfig()
        let store = MarketplaceAppStore(config: config)
        let webView = SpyWebView(frame: .zero, configuration: config.makeWebViewConfiguration())
        let coordinator = MarketplaceWebView.Coordinator(config: config, store: store)

        coordinator.attach(to: webView)

        XCTAssertTrue(webView.allowsBackForwardNavigationGestures)
        XCTAssertNotNil(webView.scrollView.refreshControl)
        XCTAssertEqual(webView.loadedRequests.map(\.url), [MarketplaceConfig.marketplaceHomeURL])

        // Bottom bar tab taps dispatch WebView commands through the store's command stream.
        store.selectTab(.saved)
        XCTAssertEqual(
            webView.loadedRequests.map(\.url),
            [MarketplaceConfig.marketplaceHomeURL, MarketplaceConfig.marketplaceSavedURL]
        )

        store.selectTab(.browse)
        XCTAssertEqual(
            webView.loadedRequests.map(\.url),
            [
                MarketplaceConfig.marketplaceHomeURL,
                MarketplaceConfig.marketplaceSavedURL,
                MarketplaceConfig.marketplaceHomeURL,
            ]
        )

        // Reload command falls back to loading current/initial URL when WebView has no committed URL yet.
        store.reload()
        XCTAssertEqual(webView.reloadCount, 0)
        XCTAssertEqual(webView.loadedRequests.count, 4)

        // Once WebView has a current URL, reload command invokes WKWebView.reload().
        let listingURL = makeURL("https://www.facebook.com/marketplace/item/555/")
        webView.simulateURLChange(to: listingURL)
        XCTAssertEqual(store.currentURL, listingURL)
        XCTAssertEqual(store.activeTab, .browse)

        store.reload()
        XCTAssertEqual(webView.reloadCount, 1)

        // In-page SPA URL transitions observed via KVO keep activeTab synchronized.
        let savedItemURL = makeURL("https://www.facebook.com/marketplace/you/saved")
        webView.simulateURLChange(to: savedItemURL)
        XCTAssertEqual(store.currentURL, savedItemURL)
        XCTAssertEqual(store.activeTab, .saved)

        // WKNavigationDelegate didCommit & didFinish keep route and loading state synced.
        let homeURL = MarketplaceConfig.marketplaceHomeURL
        webView.setStubbedURLWithoutKVO(homeURL)
        coordinator.webView(webView, didStartProvisionalNavigation: nil)
        XCTAssertTrue(store.isLoading)
        XCTAssertTrue(store.shouldShowLoadingProgress)

        coordinator.webView(webView, didCommit: nil)
        XCTAssertEqual(store.currentURL, homeURL)
        XCTAssertEqual(store.activeTab, .browse)

        // KVO estimatedProgress and isLoading drive store progress state.
        webView.simulateIsLoading(true)
        webView.simulateEstimatedProgress(0.65)
        XCTAssertEqual(store.loadingProgress, 0.65, accuracy: 0.0001)
        XCTAssertTrue(store.shouldShowLoadingProgress)

        webView.simulateEstimatedProgress(1.0)
        webView.simulateIsLoading(false)
        XCTAssertFalse(store.isLoading)
        XCTAssertEqual(store.loadingProgress, 1.0, accuracy: 0.0001)
        XCTAssertFalse(store.shouldShowLoadingProgress)

        // Detaching unsubscribes commands, KVO observers, and refresh control cleanly.
        coordinator.detach()
        XCTAssertNil(webView.scrollView.refreshControl)

        let requestCountBeforeDetachTap = webView.loadedRequests.count
        store.selectTab(.saved)
        XCTAssertEqual(webView.loadedRequests.count, requestCountBeforeDetachTap)

        webView.simulateEstimatedProgress(0.3)
        XCTAssertEqual(store.loadingProgress, 1.0, accuracy: 0.0001)
    }

    func testPullToRefreshReloadsWebViewAndEndsOnFinishFailureAndRedirectCancel() throws {
        let config = MarketplaceConfig()
        let store = MarketplaceAppStore(config: config)
        let webView = SpyWebView(frame: .zero, configuration: config.makeWebViewConfiguration())
        let spyRefreshControl = SpyRefreshControl()
        let coordinator = MarketplaceWebView.Coordinator(
            config: config,
            store: store,
            refreshControlFactory: { spyRefreshControl }
        )

        coordinator.attach(to: webView)
        webView.simulateURLChange(to: MarketplaceConfig.marketplaceHomeURL)

        let refreshControl = try XCTUnwrap(webView.scrollView.refreshControl)
        XCTAssertTrue(refreshControl === spyRefreshControl)

        // 1. Pull-to-refresh triggers reload and finishes cleanly on didFinish.
        refreshControl.beginRefreshing()
        XCTAssertTrue(refreshControl.isRefreshing)
        refreshControl.sendActions(for: .valueChanged)
        XCTAssertEqual(webView.reloadCount, 1)

        coordinator.webView(webView, didStartProvisionalNavigation: nil)
        coordinator.webView(webView, didFinish: nil)
        XCTAssertFalse(refreshControl.isRefreshing)
        XCTAssertEqual(spyRefreshControl.endRefreshingCount, 1)
        XCTAssertFalse(store.isLoading)
        XCTAssertFalse(store.shouldShowLoadingProgress)

        // 2. Pull-to-refresh ends cleanly and resets loading on didFail.
        refreshControl.beginRefreshing()
        XCTAssertTrue(refreshControl.isRefreshing)
        refreshControl.sendActions(for: .valueChanged)
        XCTAssertEqual(webView.reloadCount, 2)

        coordinator.webView(webView, didStartProvisionalNavigation: nil)
        store.updateLoadingProgress(0.45)
        coordinator.webView(webView, didFail: nil, withError: URLError(.notConnectedToInternet))
        XCTAssertFalse(refreshControl.isRefreshing)
        XCTAssertEqual(spyRefreshControl.endRefreshingCount, 2)
        XCTAssertFalse(store.isLoading)
        XCTAssertEqual(store.loadingProgress, 0.0, accuracy: 0.0001)
        XCTAssertFalse(store.shouldShowLoadingProgress)

        // 3. Pull-to-refresh ends cleanly and resets loading on didFailProvisionalNavigation.
        refreshControl.beginRefreshing()
        XCTAssertTrue(refreshControl.isRefreshing)
        refreshControl.sendActions(for: .valueChanged)
        XCTAssertEqual(webView.reloadCount, 3)

        coordinator.webView(webView, didStartProvisionalNavigation: nil)
        coordinator.webView(
            webView,
            didFailProvisionalNavigation: nil,
            withError: URLError(.timedOut)
        )
        XCTAssertFalse(refreshControl.isRefreshing)
        XCTAssertEqual(spyRefreshControl.endRefreshingCount, 3)
        XCTAssertFalse(store.isLoading)
        XCTAssertFalse(store.shouldShowLoadingProgress)

        // 4. Pull-to-refresh ends cleanly when navigation policy cancels/redirects a request.
        refreshControl.beginRefreshing()
        XCTAssertTrue(refreshControl.isRefreshing)
        let actionPolicy = coordinator.decidePolicy(
            for: NavigationRequestContext(
                url: makeURL("https://www.facebook.com/groups/12345/"),
                isMainFrame: true,
                isUserInitiated: false
            ),
            in: webView
        )
        XCTAssertEqual(actionPolicy, .cancel)
        XCTAssertFalse(refreshControl.isRefreshing)
        XCTAssertEqual(spyRefreshControl.endRefreshingCount, 4)

        coordinator.detach()
    }

    // MARK: - Filter Drawer Synchronization (Ticket #7)

    func testFilterDrawerTabCommandsBridgeSyncAndFullReloadReset() {
        let config = MarketplaceConfig()
        let store = MarketplaceAppStore(config: config)
        let webView = SpyWebView(frame: .zero, configuration: config.makeWebViewConfiguration())
        var evaluatedScripts: [String] = []
        let coordinator = MarketplaceWebView.Coordinator(
            config: config,
            store: store,
            evaluateJavaScript: { _, script in
                evaluatedScripts.append(script)
            }
        )

        coordinator.attach(to: webView)
        XCTAssertEqual(store.activeTab, .browse)
        XCTAssertFalse(store.isFiltersDrawerOpen)

        // 1. Tapping Filters opens the drawer, highlights Filters tab, and evaluates JS open command.
        store.selectTab(.filters)
        XCTAssertTrue(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .filters)
        XCTAssertEqual(
            evaluatedScripts,
            ["window.__marketplaceRuntime && window.__marketplaceRuntime.setFiltersDrawerOpen(true);"]
        )

        // 2. Tapping Filters again toggles the drawer closed and restores Browse highlight.
        store.selectTab(.filters)
        XCTAssertFalse(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .browse)
        XCTAssertEqual(
            evaluatedScripts.last,
            "window.__marketplaceRuntime && window.__marketplaceRuntime.setFiltersDrawerOpen(false);"
        )

        // 3. Selecting a category inside the open drawer sends filtersStateChanged(false) + routeChanged.
        evaluatedScripts.removeAll()
        store.selectTab(.filters)
        XCTAssertEqual(store.activeTab, .filters)
        XCTAssertEqual(evaluatedScripts.count, 1)

        let vehiclesCategoryURL = makeURL("https://www.facebook.com/marketplace/category/vehicles")
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.filtersStateChanged.rawValue,
            body: ["isOpen": false]
        )
        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.routeChanged.rawValue,
            body: ["url": vehiclesCategoryURL.absoluteString]
        )
        XCTAssertFalse(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.currentURL, vehiclesCategoryURL)
        XCTAssertEqual(store.activeTab, .browse)
        XCTAssertEqual(evaluatedScripts.count, 1, "Bridge close must not echo redundant JS commands")

        // 4. Opening Filters on Saved route and dismissing via dimmed backdrop restores Saved highlight.
        let savedURL = MarketplaceConfig.marketplaceSavedURL
        webView.simulateURLChange(to: savedURL)
        XCTAssertEqual(store.activeTab, .saved)

        store.selectTab(.filters)
        XCTAssertTrue(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .filters)

        coordinator.webRuntimeBridge.receive(
            name: WebRuntimeMessageName.filtersStateChanged.rawValue,
            body: ["isOpen": false]
        )
        XCTAssertFalse(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .saved)

        // 5. Tapping Browse while drawer is open closes drawer via JS and loads Marketplace home feed.
        evaluatedScripts.removeAll()
        let loadCountBeforeBrowse = webView.loadedRequests.count
        store.selectTab(.filters)
        XCTAssertEqual(store.activeTab, .filters)

        store.selectTab(.browse)
        XCTAssertFalse(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .browse)
        XCTAssertEqual(
            evaluatedScripts,
            [
                "window.__marketplaceRuntime && window.__marketplaceRuntime.setFiltersDrawerOpen(true);",
                "window.__marketplaceRuntime && window.__marketplaceRuntime.setFiltersDrawerOpen(false);",
            ]
        )
        XCTAssertEqual(webView.loadedRequests.count, loadCountBeforeBrowse + 1)
        XCTAssertEqual(webView.loadedRequests.last?.url, MarketplaceConfig.marketplaceHomeURL)

        // 6. Tapping Saved while drawer is open closes drawer via JS and loads Saved route.
        evaluatedScripts.removeAll()
        let loadCountBeforeSaved = webView.loadedRequests.count
        store.selectTab(.filters)
        XCTAssertEqual(store.activeTab, .filters)

        store.selectTab(.saved)
        XCTAssertFalse(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .saved)
        XCTAssertEqual(
            evaluatedScripts.last,
            "window.__marketplaceRuntime && window.__marketplaceRuntime.setFiltersDrawerOpen(false);"
        )
        XCTAssertEqual(webView.loadedRequests.count, loadCountBeforeSaved + 1)
        XCTAssertEqual(webView.loadedRequests.last?.url, MarketplaceConfig.marketplaceSavedURL)

        // 7. Full page load completion resets open drawer state cleanly so stale highlight never sticks.
        webView.setStubbedURLWithoutKVO(MarketplaceConfig.marketplaceSavedURL)
        store.selectTab(.filters)
        XCTAssertTrue(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .filters)

        coordinator.webView(webView, didFinish: nil)
        XCTAssertFalse(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .saved)

        // 8. Explicit toggleFiltersDrawer command evaluates toggleFiltersDrawer() cleanly.
        evaluatedScripts.removeAll()
        coordinator.execute(.toggleFiltersDrawer)
        XCTAssertEqual(
            evaluatedScripts,
            ["window.__marketplaceRuntime && window.__marketplaceRuntime.toggleFiltersDrawer();"]
        )

        coordinator.detach()
    }

    // MARK: - Standalone Messenger Tab Launch & Missing-App Toast (Ticket #8)

    func testMessengerTabFallsBackToPublicSchemeAndShowsToastWhenMessengerIsNotInstalled() {
        let externalOpener = AppControllerExternalURLOpener()
        let store = MarketplaceAppStore(externalURLOpener: externalOpener)

        // 1. Primary fb-messenger:// fails, fallback fb-messenger-public:// succeeds -> no error toast.
        externalOpener.openHandler = { url in
            url == MarketplaceConfig.messengerPublicAppURL
        }
        store.selectTab(.messenger)
        XCTAssertEqual(
            externalOpener.openedURLs,
            [MarketplaceConfig.messengerAppURL, MarketplaceConfig.messengerPublicAppURL]
        )
        XCTAssertNil(store.toastMessage)

        // 2. Both schemes fail -> shows clear missing-Messenger toast message.
        externalOpener.reset()
        externalOpener.openHandler = { _ in false }
        store.selectTab(.messenger)
        XCTAssertEqual(
            externalOpener.openedURLs,
            [MarketplaceConfig.messengerAppURL, MarketplaceConfig.messengerPublicAppURL]
        )
        XCTAssertEqual(store.toastMessage, MarketplaceConfig.missingMessengerToastMessage)

        store.dismissToast()
        XCTAssertNil(store.toastMessage)
    }

    func testToastAutoDismissesReplacesPriorTimerAndSupportsManualDismiss() async {
        let externalOpener = AppControllerExternalURLOpener()
        let store = MarketplaceAppStore(externalURLOpener: externalOpener)

        // 1. Auto-dismisses after duration.
        store.showToast("Messenger not installed", duration: 0.06)
        XCTAssertEqual(store.toastMessage, "Messenger not installed")

        try? await Task.sleep(nanoseconds: 140_000_000)
        XCTAssertNil(store.toastMessage)

        // 2. Showing a new toast cancels the prior dismiss timer so the new toast stays visible.
        store.showToast("First notice", duration: 0.05)
        store.showToast("Second notice", duration: 0.22)
        XCTAssertEqual(store.toastMessage, "Second notice")

        try? await Task.sleep(nanoseconds: 90_000_000)
        XCTAssertEqual(store.toastMessage, "Second notice")

        try? await Task.sleep(nanoseconds: 200_000_000)
        XCTAssertNil(store.toastMessage)

        // 3. Manual dismissal and blank messages clear toast cleanly.
        store.showToast("Persistent notice", duration: 5.0)
        XCTAssertEqual(store.toastMessage, "Persistent notice")
        store.dismissToast()
        XCTAssertNil(store.toastMessage)

        store.showToast("   ", duration: 1.0)
        XCTAssertNil(store.toastMessage)
    }

    // MARK: - Hidden Diagnostics Sheet: User-Agent, Live Reflow, URL Copy, & Session Wipe (Ticket #9)

    func testDiagnosticsUserAgentSwitcherPersistsUpdatesWebViewAndReloadsImmediately() {
        XCTAssertEqual(UserAgentMode.allCases, [.desktop, .tablet])
        XCTAssertEqual(UserAgentMode.desktop.title, "Desktop (macOS Safari)")
        XCTAssertEqual(UserAgentMode.tablet.title, "Tablet (iPadOS Safari)")
        XCTAssertTrue(UserAgentMode.desktop.userAgentString.contains("Macintosh"))
        XCTAssertTrue(UserAgentMode.tablet.userAgentString.contains("iPad"))
        XCTAssertTrue(UserAgentMode.tablet.userAgentString.contains("Safari/"))

        let (defaults, suiteName) = makeIsolatedUserDefaults()
        defer { defaults.removePersistentDomain(forName: suiteName) }

        let config = MarketplaceConfig()
        let store = MarketplaceAppStore(config: config, userDefaults: defaults)
        var emittedCommands: [WebViewCommand] = []
        var cancellables: Set<AnyCancellable> = []
        store.commands
            .sink { emittedCommands.append($0) }
            .store(in: &cancellables)

        let webView = SpyWebView(frame: .zero, configuration: config.makeWebViewConfiguration())
        let coordinator = MarketplaceWebView.Coordinator(config: config, store: store)
        coordinator.attach(to: webView)

        let listingURL = makeURL("https://www.facebook.com/marketplace/item/777/")
        webView.simulateURLChange(to: listingURL)

        XCTAssertEqual(store.userAgentMode, .desktop)
        XCTAssertEqual(webView.customUserAgent, UserAgentMode.desktop.userAgentString)

        // Selecting the already-active Desktop mode does not emit redundant reload commands.
        store.setUserAgentMode(.desktop)
        XCTAssertTrue(emittedCommands.isEmpty)
        XCTAssertEqual(webView.reloadCount, 0)

        // Switching to Tablet persists in UserDefaults, updates customUserAgent, and reloads immediately.
        store.setUserAgentMode(.tablet)
        XCTAssertEqual(store.userAgentMode, .tablet)
        XCTAssertEqual(
            defaults.string(forKey: MarketplaceAppStore.PreferencesKey.userAgentMode),
            UserAgentMode.tablet.rawValue
        )
        XCTAssertEqual(emittedCommands, [.setUserAgent(UserAgentMode.tablet.userAgentString)])
        XCTAssertEqual(webView.customUserAgent, UserAgentMode.tablet.userAgentString)
        XCTAssertEqual(webView.reloadCount, 1)

        // A fresh store & WebView session sharing the same UserDefaults restores Tablet identity immediately.
        let relaunchedStore = MarketplaceAppStore(config: config, userDefaults: defaults)
        XCTAssertEqual(relaunchedStore.userAgentMode, .tablet)

        let relaunchedWebView = SpyWebView(
            frame: .zero,
            configuration: config.makeWebViewConfiguration()
        )
        let relaunchedCoordinator = MarketplaceWebView.Coordinator(
            config: config,
            store: relaunchedStore
        )
        relaunchedCoordinator.attach(to: relaunchedWebView)
        XCTAssertEqual(relaunchedWebView.customUserAgent, UserAgentMode.tablet.userAgentString)

        // Switching back to Desktop persists, updates customUserAgent, and reloads immediately.
        relaunchedWebView.simulateURLChange(to: listingURL)
        relaunchedStore.setUserAgentMode(.desktop)
        XCTAssertEqual(relaunchedStore.userAgentMode, .desktop)
        XCTAssertEqual(
            defaults.string(forKey: MarketplaceAppStore.PreferencesKey.userAgentMode),
            UserAgentMode.desktop.rawValue
        )
        XCTAssertEqual(relaunchedWebView.customUserAgent, UserAgentMode.desktop.userAgentString)
        XCTAssertEqual(relaunchedWebView.reloadCount, 1)

        relaunchedCoordinator.detach()
        coordinator.detach()
    }

    func testDiagnosticsMobileLayoutTogglePersistsLiveUpdatesWebViewAndConfiguresFutureLoads() {
        let (defaults, suiteName) = makeIsolatedUserDefaults()
        defer { defaults.removePersistentDomain(forName: suiteName) }

        let config = MarketplaceConfig()
        let store = MarketplaceAppStore(config: config, userDefaults: defaults)
        var emittedCommands: [WebViewCommand] = []
        var cancellables: Set<AnyCancellable> = []
        store.commands
            .sink { emittedCommands.append($0) }
            .store(in: &cancellables)

        var evaluatedScripts: [String] = []
        let webView = SpyWebView(frame: .zero, configuration: config.makeWebViewConfiguration())
        let coordinator = MarketplaceWebView.Coordinator(
            config: config,
            store: store,
            evaluateJavaScript: { _, script in
                evaluatedScripts.append(script)
            }
        )
        coordinator.attach(to: webView)
        webView.simulateURLChange(to: MarketplaceConfig.marketplaceHomeURL)

        XCTAssertTrue(store.isMobileLayoutEnabled)

        // Open filter drawer first to confirm disabling layout also clears native filter highlight.
        store.selectTab(.filters)
        XCTAssertTrue(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .filters)
        emittedCommands.removeAll()
        evaluatedScripts.removeAll()

        // Disabling custom mobile layout persists, live-toggles JS without reload, and updates injected scripts.
        store.setMobileLayoutEnabled(false)
        XCTAssertFalse(store.isMobileLayoutEnabled)
        XCTAssertFalse(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.activeTab, .browse)
        XCTAssertEqual(
            defaults.object(forKey: MarketplaceAppStore.PreferencesKey.isMobileLayoutEnabled) as? Bool,
            false
        )
        XCTAssertEqual(emittedCommands, [.setMobileLayoutEnabled(false)])
        XCTAssertEqual(
            evaluatedScripts,
            ["window.__marketplaceRuntime && window.__marketplaceRuntime.setLayoutEnabled(false);"]
        )
        XCTAssertEqual(webView.reloadCount, 0, "Live layout toggle must not require a reload")

        let disabledUserScripts = webView.configuration.userContentController.userScripts
        XCTAssertEqual(disabledUserScripts.count, 2)
        XCTAssertTrue(disabledUserScripts[1].source.contains("layoutEnabled: false"))

        // Fresh store sharing the same UserDefaults boots with custom mobile layout disabled.
        let relaunchedStore = MarketplaceAppStore(config: config, userDefaults: defaults)
        XCTAssertFalse(relaunchedStore.isMobileLayoutEnabled)

        let relaunchedWebView = SpyWebView(
            frame: .zero,
            configuration: config.makeWebViewConfiguration()
        )
        let relaunchedCoordinator = MarketplaceWebView.Coordinator(
            config: config,
            store: relaunchedStore
        )
        relaunchedCoordinator.attach(to: relaunchedWebView)
        XCTAssertEqual(relaunchedWebView.configuration.userContentController.userScripts.count, 2)
        XCTAssertTrue(
            relaunchedWebView.configuration.userContentController.userScripts[1].source
                .contains("layoutEnabled: false")
        )
        relaunchedCoordinator.detach()

        // Re-enabling persists, live-toggles JS without reload, and updates injected scripts back to true.
        emittedCommands.removeAll()
        evaluatedScripts.removeAll()
        store.setMobileLayoutEnabled(true)
        XCTAssertTrue(store.isMobileLayoutEnabled)
        XCTAssertEqual(
            defaults.object(forKey: MarketplaceAppStore.PreferencesKey.isMobileLayoutEnabled) as? Bool,
            true
        )
        XCTAssertEqual(emittedCommands, [.setMobileLayoutEnabled(true)])
        XCTAssertEqual(
            evaluatedScripts,
            ["window.__marketplaceRuntime && window.__marketplaceRuntime.setLayoutEnabled(true);"]
        )
        XCTAssertEqual(webView.reloadCount, 0)
        XCTAssertTrue(
            webView.configuration.userContentController.userScripts[1].source
                .contains("layoutEnabled: true")
        )

        coordinator.detach()
    }

    func testDiagnosticsPresentationHapticsURLInspectionCopyAndReload() async {
        let (defaults, suiteName) = makeIsolatedUserDefaults()
        defer { defaults.removePersistentDomain(forName: suiteName) }

        let pasteboard = AppControllerPasteboardWriter()
        let haptics = AppControllerHapticFeedback()
        let config = MarketplaceConfig()
        let store = MarketplaceAppStore(
            config: config,
            userDefaults: defaults,
            pasteboardWriter: pasteboard,
            hapticFeedback: haptics
        )

        let webView = SpyWebView(frame: .zero, configuration: config.makeWebViewConfiguration())
        let coordinator = MarketplaceWebView.Coordinator(config: config, store: store)
        coordinator.attach(to: webView)

        XCTAssertFalse(store.isDiagnosticsPresented)
        XCTAssertEqual(haptics.impactCount, 0)
        XCTAssertEqual(store.displayCurrentURL, MarketplaceConfig.marketplaceHomeURL.absoluteString)

        // Updating route updates the URL displayed in Diagnostics accurately.
        let listingURL = makeURL("https://www.facebook.com/marketplace/item/424242/?ref=browse")
        webView.simulateURLChange(to: listingURL)
        XCTAssertEqual(store.displayCurrentURL, listingURL.absoluteString)

        // Presenting Diagnostics triggers haptic feedback and opens the sheet without navigating away.
        let loadCountBeforeLongPress = webView.loadedRequests.count
        store.presentDiagnostics()
        XCTAssertTrue(store.isDiagnosticsPresented)
        XCTAssertEqual(haptics.impactCount, 1)
        XCTAssertEqual(webView.loadedRequests.count, loadCountBeforeLongPress)
        XCTAssertEqual(store.displayCurrentURL, listingURL.absoluteString)

        // Copying URL writes exact URL to pasteboard and provides confirmation feedback.
        store.copyCurrentURL(feedbackDuration: 0.06)
        XCTAssertEqual(pasteboard.copiedStrings, [listingURL.absoluteString])
        XCTAssertTrue(store.didCopyCurrentURL)
        XCTAssertEqual(store.toastMessage, MarketplaceConfig.copiedURLToastMessage)

        try? await Task.sleep(nanoseconds: 130_000_000)
        XCTAssertFalse(store.didCopyCurrentURL)

        // Manual reload action inside Diagnostics reloads the current page.
        store.reload()
        XCTAssertEqual(webView.reloadCount, 1)

        // Dismissing Diagnostics resets presentation and transient sheet state cleanly.
        store.copyCurrentURL(feedbackDuration: 5.0)
        XCTAssertTrue(store.didCopyCurrentURL)
        store.dismissDiagnostics()
        XCTAssertFalse(store.isDiagnosticsPresented)
        XCTAssertFalse(store.didCopyCurrentURL)
        XCTAssertFalse(store.isClearSessionConfirmationPresented)

        coordinator.detach()
    }

    func testDiagnosticsClearCookiesAndSignOutRequiresConfirmationBeforeWipingAndReloading() async {
        let (defaults, suiteName) = makeIsolatedUserDefaults()
        defer { defaults.removePersistentDomain(forName: suiteName) }

        let websiteDataCleaner = AppControllerWebsiteDataCleaner()
        let config = MarketplaceConfig()
        let store = MarketplaceAppStore(
            config: config,
            userDefaults: defaults,
            websiteDataCleaner: websiteDataCleaner
        )

        let webView = SpyWebView(frame: .zero, configuration: config.makeWebViewConfiguration())
        let coordinator = MarketplaceWebView.Coordinator(config: config, store: store)
        coordinator.attach(to: webView)

        let savedURL = MarketplaceConfig.marketplaceSavedURL
        webView.simulateURLChange(to: savedURL)
        store.setFiltersDrawerOpen(true)
        store.presentDiagnostics()
        let requestCountBeforeSessionAction = webView.loadedRequests.count

        // 1. Requesting session reset presents confirmation without wiping data or reloading.
        store.requestClearCookiesAndSignOut()
        XCTAssertTrue(store.isClearSessionConfirmationPresented)
        XCTAssertTrue(store.isDiagnosticsPresented)
        XCTAssertEqual(websiteDataCleaner.clearCount, 0)
        XCTAssertEqual(webView.loadedRequests.count, requestCountBeforeSessionAction)

        // 2. Cancelling confirmation aborts without wiping data or dismissing Diagnostics.
        store.cancelClearCookiesAndSignOut()
        XCTAssertFalse(store.isClearSessionConfirmationPresented)
        XCTAssertTrue(store.isDiagnosticsPresented)
        XCTAssertEqual(websiteDataCleaner.clearCount, 0)
        XCTAssertEqual(store.currentURL, savedURL)
        XCTAssertEqual(webView.loadedRequests.count, requestCountBeforeSessionAction)

        // 3. Confirming wipes website data, closes drawer, dismisses Diagnostics, reloads Marketplace home, and toasts.
        store.requestClearCookiesAndSignOut()
        XCTAssertTrue(store.isClearSessionConfirmationPresented)

        await store.confirmClearCookiesAndSignOut()

        XCTAssertEqual(websiteDataCleaner.clearCount, 1)
        XCTAssertFalse(store.isClearSessionConfirmationPresented)
        XCTAssertFalse(store.isClearingSession)
        XCTAssertFalse(store.isDiagnosticsPresented)
        XCTAssertFalse(store.isFiltersDrawerOpen)
        XCTAssertEqual(store.currentURL, MarketplaceConfig.marketplaceHomeURL)
        XCTAssertEqual(store.activeTab, .browse)
        XCTAssertEqual(webView.loadedRequests.count, requestCountBeforeSessionAction + 1)
        XCTAssertEqual(webView.loadedRequests.last?.url, MarketplaceConfig.marketplaceHomeURL)
        XCTAssertEqual(store.toastMessage, MarketplaceConfig.cookiesClearedToastMessage)

        coordinator.detach()
    }

    // MARK: - Helpers

    private func makeIsolatedUserDefaults() -> (UserDefaults, String) {
        let suiteName = "com.personal.marketplace.tests.\(UUID().uuidString)"
        guard let defaults = UserDefaults(suiteName: suiteName) else {
            XCTFail("Failed to create isolated UserDefaults suite: \(suiteName)")
            return (.standard, suiteName)
        }
        defaults.removePersistentDomain(forName: suiteName)
        return (defaults, suiteName)
    }

    private func makeURL(_ string: String) -> URL {
        guard let url = URL(string: string) else {
            XCTFail("Invalid test URL: \(string)")
            return MarketplaceConfig.marketplaceHomeURL
        }
        return url
    }
}

private final class SpyWebView: WKWebView {
    private var hasStubbedURL = false
    private var stubbedURL: URL?

    private var hasStubbedProgress = false
    private var stubbedProgress: Double = 0.0

    private var hasStubbedIsLoading = false
    private var stubbedIsLoading: Bool = false

    private(set) var loadedRequests: [URLRequest] = []
    private(set) var reloadCount = 0

    override var url: URL? {
        hasStubbedURL ? stubbedURL : super.url
    }

    override var estimatedProgress: Double {
        hasStubbedProgress ? stubbedProgress : super.estimatedProgress
    }

    override var isLoading: Bool {
        hasStubbedIsLoading ? stubbedIsLoading : super.isLoading
    }

    override func load(_ request: URLRequest) -> WKNavigation? {
        loadedRequests.append(request)
        return nil
    }

    override func reload() -> WKNavigation? {
        reloadCount += 1
        return nil
    }

    func setStubbedURLWithoutKVO(_ newURL: URL?) {
        hasStubbedURL = true
        stubbedURL = newURL
    }

    func simulateURLChange(to newURL: URL?) {
        willChangeValue(forKey: #keyPath(WKWebView.url))
        hasStubbedURL = true
        stubbedURL = newURL
        didChangeValue(forKey: #keyPath(WKWebView.url))
    }

    func simulateEstimatedProgress(_ progress: Double) {
        willChangeValue(forKey: #keyPath(WKWebView.estimatedProgress))
        hasStubbedProgress = true
        stubbedProgress = progress
        didChangeValue(forKey: #keyPath(WKWebView.estimatedProgress))
    }

    func simulateIsLoading(_ loading: Bool) {
        willChangeValue(forKey: #keyPath(WKWebView.isLoading))
        hasStubbedIsLoading = true
        stubbedIsLoading = loading
        didChangeValue(forKey: #keyPath(WKWebView.isLoading))
    }
}

private final class SpyRefreshControl: UIRefreshControl {
    private var refreshingState = false
    private(set) var beginRefreshingCount = 0
    private(set) var endRefreshingCount = 0

    override var isRefreshing: Bool {
        refreshingState
    }

    override func beginRefreshing() {
        beginRefreshingCount += 1
        refreshingState = true
    }

    override func endRefreshing() {
        endRefreshingCount += 1
        refreshingState = false
    }
}

private final class AppControllerExternalURLOpener: ExternalURLOpening {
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

private final class AppControllerPasteboardWriter: PasteboardWriting {
    @MainActor private(set) var copiedStrings: [String] = []

    @MainActor func copy(_ string: String) {
        copiedStrings.append(string)
    }
}

private final class AppControllerWebsiteDataCleaner: WebsiteDataClearing {
    @MainActor private(set) var clearCount: Int = 0

    @MainActor func clearAllWebsiteData() async {
        clearCount += 1
    }
}

private final class AppControllerHapticFeedback: HapticFeedbackGenerating {
    @MainActor private(set) var impactCount: Int = 0

    @MainActor func impactOccurred() {
        impactCount += 1
    }
}

import Foundation
import WebKit
import XCTest
@testable import Marketplace

@MainActor
final class MarketplaceNavigationTests: XCTestCase {
    private let policy = MarketplaceNavigationPolicy()

    // MARK: - Policy Classification: Allowed Routes

    func testPolicyAllowsMarketplaceAndCommerceRoutesAcrossFacebookHosts() {
        let allowedURLs = [
            "https://www.facebook.com/marketplace",
            "https://www.facebook.com/marketplace/",
            "https://www.facebook.com/marketplace?ref=bookmark",
            "https://m.facebook.com/marketplace/item/1234567890/",
            "https://web.facebook.com/marketplace/seattle/search?query=standing%20desk",
            "https://mobile.facebook.com/marketplace/you/saved",
            "https://mbasic.facebook.com/marketplace/category/electronics",
            "https://facebook.com/MARKETPLACE/Item/42/?ref=browse",
            "https://www.facebook.com/marketplace/you/buying",
            "https://www.facebook.com/marketplace/profile/1000123456789/",
            "https://www.facebook.com/commerce",
            "https://www.facebook.com/commerce/",
            "https://www.facebook.com/commerce/profile/1000123456789/",
            "https://m.facebook.com/commerce/listing/987654321/",
        ]

        for rawURL in allowedURLs {
            let url = makeURL(rawURL)
            XCTAssertEqual(
                policy.classify(url, isMainFrame: true, isUserInitiated: true),
                .allow,
                "Expected allowed decision for \(rawURL)"
            )
            XCTAssertEqual(
                policy.classify(url, isMainFrame: true, isUserInitiated: false),
                .allow,
                "Expected allowed decision (non-user-initiated) for \(rawURL)"
            )
        }
    }

    func testPolicyAllowsFacebookAuthTwoFactorCheckpointAndCookieConsentRoutes() {
        let authURLs = [
            "https://www.facebook.com/login",
            "https://www.facebook.com/login/",
            "https://www.facebook.com/login.php?next=https%3A%2F%2Fwww.facebook.com%2Fmarketplace%2F",
            "https://m.facebook.com/login/device-based/regular/login/",
            "https://www.facebook.com/checkpoint/",
            "https://www.facebook.com/checkpoint/1501092823525282/",
            "https://www.facebook.com/two_step_verification/two_factor/",
            "https://www.facebook.com/two_factor/remember_browser/",
            "https://www.facebook.com/authentication/",
            "https://www.facebook.com/recover/initiate/",
            "https://www.facebook.com/cookie/consent_prompt/",
            "https://www.facebook.com/privacy/consent/gdp/?params=1",
            "https://www.facebook.com/consent/",
            "https://www.facebook.com/device-based/login/",
            "https://www.facebook.com/confirmemail.php?e=test",
            "https://www.facebook.com/confirmemail/",
            "https://www.facebook.com/auth/login",
            "https://www.facebook.com/dialog/oauth?client_id=1",
            "https://www.facebook.com/x/oauth/authorize",
        ]

        for rawURL in authURLs {
            let url = makeURL(rawURL)
            XCTAssertEqual(
                policy.classify(url, isMainFrame: true, isUserInitiated: false),
                .allow,
                "Expected auth/consent route to be allowed: \(rawURL)"
            )
        }
    }

    func testPolicyAllowsFacebookCDNInfrastructureAndNonMainFrameSubframes() {
        let infraURLs = [
            "https://fbcdn.net/resource.js",
            "https://scontent.xx.fbcdn.net/v/t39.30808-6/photo.jpg",
            "https://fbsbx.com/asset",
            "https://lookaside.fbsbx.com/file/123",
            "https://facebook.net/sdk.js",
            "https://connect.facebook.net/en_US/sdk.js",
            "https://akamaihd.net/static.css",
            "https://fbstatic-a.akamaihd.net/rsrc.php",
        ]

        for rawURL in infraURLs {
            XCTAssertEqual(
                policy.classify(makeURL(rawURL), isMainFrame: true, isUserInitiated: false),
                .allow,
                "Expected CDN/infra host to be allowed: \(rawURL)"
            )
        }

        let subframeURLs = [
            "https://www.google.com/recaptcha/api2/anchor",
            "https://www.facebook.com/groups/12345",
            "https://external.example.com/embed",
            "about:blank",
        ]

        for rawURL in subframeURLs {
            XCTAssertEqual(
                policy.classify(makeURL(rawURL), isMainFrame: false, isUserInitiated: false),
                .allow,
                "Expected subframe to be allowed: \(rawURL)"
            )
        }
    }

    // MARK: - Policy Classification: Deep-Link Blocking

    func testPolicySilentlyBlocksFacebookAppDeepLinkSchemesInAllFrames() {
        let deepLinks = [
            "fb://feed",
            "FB://profile/12345",
            "fb://marketplace/item/123",
            "fbapi://authorize",
            "fbauth2://authorize?client_id=123",
            "fbshareextension://share",
            "itms-apps://apps.apple.com/app/facebook/id284882215",
        ]

        for rawURL in deepLinks {
            let url = makeURL(rawURL)
            XCTAssertEqual(
                policy.classify(url, isMainFrame: true, isUserInitiated: true),
                .block,
                "Expected main-frame user tap on \(rawURL) to be blocked"
            )
            XCTAssertEqual(
                policy.classify(url, isMainFrame: true, isUserInitiated: false),
                .block,
                "Expected main-frame redirect on \(rawURL) to be blocked"
            )
        }

        // Hidden iframe probes for Facebook native app schemes must also be blocked.
        for scheme in ["fb://feed", "fbapi://open", "fbauth2://login", "fbshareextension://open"] {
            XCTAssertEqual(
                policy.classify(makeURL(scheme), isMainFrame: false, isUserInitiated: false),
                .block,
                "Expected subframe probe \(scheme) to be blocked"
            )
        }
    }

    // MARK: - Policy Classification: Distraction, Groups, & Selling Redirects

    func testPolicyRedirectsDistractionsGroupsProfilesAndSellingRoutesToMarketplace() {
        let redirectedURLs = [
            "https://www.facebook.com",
            "https://www.facebook.com/",
            "https://m.facebook.com/",
            "https://www.facebook.com/home.php",
            "https://www.facebook.com/groups",
            "https://www.facebook.com/groups/123456789/",
            "https://m.facebook.com/groups/localbuysell/permalink/999/",
            "https://www.facebook.com/reel/123456",
            "https://www.facebook.com/reels/",
            "https://www.facebook.com/watch",
            "https://www.facebook.com/watch/?v=12345",
            "https://www.facebook.com/friends",
            "https://www.facebook.com/gaming",
            "https://www.facebook.com/stories/12345",
            "https://www.facebook.com/notifications",
            "https://www.facebook.com/profile.php?id=100012345",
            "https://www.facebook.com/some.person",
            "https://www.facebook.com/marketplace/create",
            "https://www.facebook.com/marketplace/create/",
            "https://www.facebook.com/marketplace/create/item",
            "https://www.facebook.com/marketplace/create/vehicle?ref=tab",
            "https://www.facebook.com//marketplace//create//",
            "https://www.facebook.com/marketplace/you/selling",
            "https://www.facebook.com/marketplace/you/selling/",
            "https://www.facebook.com/marketplace/you/selling/active",
            "https://m.facebook.com/Marketplace/You/Selling?tab=listings",
            // Path-boundary lookalikes must not bypass prefix matching.
            "https://www.facebook.com/marketplacefake",
            "https://www.facebook.com/marketplace-help",
            "https://www.facebook.com/commercefake",
            "https://www.facebook.com/loginfake",
            "https://www.facebook.com/privacy/policy",
        ]

        for rawURL in redirectedURLs {
            let url = makeURL(rawURL)
            XCTAssertEqual(
                policy.classify(url, isMainFrame: true, isUserInitiated: true),
                .redirectToMarketplace,
                "Expected redirectToMarketplace for \(rawURL)"
            )
            XCTAssertEqual(
                policy.classify(url, isMainFrame: true, isUserInitiated: false),
                .redirectToMarketplace,
                "Expected redirectToMarketplace (non-user-initiated) for \(rawURL)"
            )
        }
    }

    // MARK: - Policy Classification: External Links & Facebook Link Shim

    func testPolicyOpensUserInitiatedExternalHTTPLinksInSafariAndBlocksBackgroundRedirects() {
        let httpsURL = makeURL("https://www.manufacturer.com/products/chair?spec=dimensions")
        let httpURL = makeURL("http://maps.example.org/location?q=Seattle")
        let spoofedFacebookHost = makeURL("https://evil-facebook.com/marketplace")
        let spoofedSubdomain = makeURL("https://www.facebook.com.evil.com/marketplace")

        XCTAssertEqual(
            policy.classify(httpsURL, isMainFrame: true, isUserInitiated: true),
            .openExternalSafari(httpsURL)
        )
        XCTAssertEqual(
            policy.classify(httpURL, isMainFrame: true, isUserInitiated: true),
            .openExternalSafari(httpURL)
        )
        XCTAssertEqual(
            policy.classify(spoofedFacebookHost, isMainFrame: true, isUserInitiated: true),
            .openExternalSafari(spoofedFacebookHost)
        )
        XCTAssertEqual(
            policy.classify(spoofedSubdomain, isMainFrame: true, isUserInitiated: true),
            .openExternalSafari(spoofedSubdomain)
        )

        // Background / non-user-initiated external navigations must be blocked instead of popping Safari.
        XCTAssertEqual(
            policy.classify(httpsURL, isMainFrame: true, isUserInitiated: false),
            .block
        )
        XCTAssertEqual(
            policy.classify(spoofedFacebookHost, isMainFrame: true, isUserInitiated: false),
            .block
        )
        XCTAssertEqual(
            policy.classify(spoofedSubdomain, isMainFrame: true, isUserInitiated: false),
            .block
        )
    }

    func testPolicyUnwrapsFacebookOutboundLinkShimAndEnforcesRulesOnDestination() {
        let externalShim = makeURL(
            "https://l.facebook.com/l.php?u=https%3A%2F%2Fwww.manufacturer.com%2Fmanual%3Fid%3D7&h=AT0abc"
        )
        let mobileExternalShim = makeURL(
            "https://lm.facebook.com/l.php?u=https%3A%2F%2Fmaps.google.com%2F%3Fq%3DSeattle&h=AT0xyz"
        )
        let groupsShim = makeURL(
            "https://l.facebook.com/l.php?u=https%3A%2F%2Fwww.facebook.com%2Fgroups%2F12345&h=AT0grp"
        )
        let sellingShim = makeURL(
            "https://lm.facebook.com/l.php?u=https%3A%2F%2Fwww.facebook.com%2Fmarketplace%2Fcreate%2Fitem&h=AT0sell"
        )
        let deepLinkShim = makeURL(
            "https://l.facebook.com/l.php?u=fb%3A%2F%2Fprofile%2F123&h=AT0fb"
        )
        let marketplaceItemShim = makeURL(
            "https://l.facebook.com/l.php?u=https%3A%2F%2Fwww.facebook.com%2Fmarketplace%2Fitem%2F999&h=AT0mkt"
        )
        let missingTargetShim = makeURL("https://l.facebook.com/l.php?h=AT0empty")

        XCTAssertEqual(
            policy.classify(externalShim, isMainFrame: true, isUserInitiated: true),
            .openExternalSafari(makeURL("https://www.manufacturer.com/manual?id=7"))
        )
        XCTAssertEqual(
            policy.classify(mobileExternalShim, isMainFrame: true, isUserInitiated: true),
            .openExternalSafari(makeURL("https://maps.google.com/?q=Seattle"))
        )
        XCTAssertEqual(
            policy.classify(externalShim, isMainFrame: true, isUserInitiated: false),
            .block
        )
        XCTAssertEqual(
            policy.classify(groupsShim, isMainFrame: true, isUserInitiated: true),
            .redirectToMarketplace
        )
        XCTAssertEqual(
            policy.classify(sellingShim, isMainFrame: true, isUserInitiated: true),
            .redirectToMarketplace
        )
        XCTAssertEqual(
            policy.classify(deepLinkShim, isMainFrame: true, isUserInitiated: true),
            .block
        )
        XCTAssertEqual(
            policy.classify(marketplaceItemShim, isMainFrame: true, isUserInitiated: true),
            .allow
        )
        XCTAssertEqual(
            policy.classify(missingTargetShim, isMainFrame: true, isUserInitiated: true),
            .block
        )
    }

    // MARK: - Policy Classification: Standalone Messenger Handoff (Ticket #8)

    func testPolicyRoutesMessengerSchemesDomainsFacebookPathsAndShimsToMessenger() {
        // 1. Messenger app deep-link schemes route to Messenger in both main-frame and subframe contexts.
        let messengerSchemes = [
            "fb-messenger://",
            "fb-messenger://user-thread/123456789",
            "FB-MESSENGER://share",
            "fb-messenger-public://",
            "fb-messenger-public://user-thread/987654321",
            "FB-MESSENGER-PUBLIC://open",
        ]
        for rawURL in messengerSchemes {
            let url = makeURL(rawURL)
            XCTAssertEqual(
                policy.classify(url, isMainFrame: true, isUserInitiated: true),
                .openMessenger,
                "Expected main-frame user tap on \(rawURL) to open Messenger"
            )
            XCTAssertEqual(
                policy.classify(url, isMainFrame: true, isUserInitiated: false),
                .openMessenger,
                "Expected main-frame redirect on \(rawURL) to open Messenger"
            )
            XCTAssertEqual(
                policy.classify(url, isMainFrame: false, isUserInitiated: false),
                .openMessenger,
                "Expected subframe probe on \(rawURL) to open Messenger"
            )
        }

        // 2. Messenger domains (m.me and messenger.com + subdomains) route to Messenger regardless of user initiation.
        let messengerDomains = [
            "https://m.me/alex.seller",
            "http://m.me/alex.seller?ref=marketplace",
            "https://www.m.me/alex.seller",
            "https://messenger.com/",
            "https://www.messenger.com/t/1234567890/",
            "https://m.messenger.com/t/987654321/",
            "http://www.messenger.com/marketplace/t/42",
        ]
        for rawURL in messengerDomains {
            let url = makeURL(rawURL)
            XCTAssertEqual(
                policy.classify(url, isMainFrame: true, isUserInitiated: true),
                .openMessenger,
                "Expected user tap on \(rawURL) to open Messenger"
            )
            XCTAssertEqual(
                policy.classify(url, isMainFrame: true, isUserInitiated: false),
                .openMessenger,
                "Expected non-user-initiated load on \(rawURL) to open Messenger"
            )
        }

        // Spoofed Messenger lookalike hosts must not match Messenger domains.
        let spoofedMessengerHost = makeURL("https://evil-m.me/chat")
        let spoofedMessengerCom = makeURL("https://notmessenger.com/t/123")
        XCTAssertEqual(
            policy.classify(spoofedMessengerHost, isMainFrame: true, isUserInitiated: true),
            .openExternalSafari(spoofedMessengerHost)
        )
        XCTAssertEqual(
            policy.classify(spoofedMessengerCom, isMainFrame: true, isUserInitiated: false),
            .block
        )

        // 3. Facebook web messaging paths route to Messenger with boundary-safe matching.
        let facebookMessengerPaths = [
            "https://www.facebook.com/marketplace/inbox",
            "https://www.facebook.com/marketplace/inbox/",
            "https://m.facebook.com/marketplace/inbox/t/123456/",
            "https://web.facebook.com/MARKETPLACE/INBOX?ref=nav",
            "https://www.facebook.com//marketplace//inbox//",
            "https://www.facebook.com/messages",
            "https://www.facebook.com/messages/",
            "https://www.facebook.com/messages/t/987654321/",
            "https://m.facebook.com/messages/new/",
            "https://www.facebook.com/messaging",
            "https://www.facebook.com/messaging/thread/555/",
        ]
        for rawURL in facebookMessengerPaths {
            let url = makeURL(rawURL)
            XCTAssertEqual(
                policy.classify(url, isMainFrame: true, isUserInitiated: true),
                .openMessenger,
                "Expected Facebook messaging path \(rawURL) to open Messenger"
            )
            XCTAssertEqual(
                policy.classify(url, isMainFrame: true, isUserInitiated: false),
                .openMessenger,
                "Expected non-user-initiated Facebook messaging path \(rawURL) to open Messenger"
            )
        }

        // Lookalike paths must not falsely match Messenger prefixes.
        XCTAssertEqual(
            policy.classify(makeURL("https://www.facebook.com/messages-help"), isMainFrame: true, isUserInitiated: true),
            .redirectToMarketplace
        )
        XCTAssertEqual(
            policy.classify(makeURL("https://www.facebook.com/messagingfake"), isMainFrame: true, isUserInitiated: true),
            .redirectToMarketplace
        )
        XCTAssertNotEqual(
            policy.classify(makeURL("https://www.facebook.com/marketplace/inboxfake"), isMainFrame: true, isUserInitiated: true),
            .openMessenger
        )

        // 4. Outbound Facebook link shims pointing to any Messenger target unwrap to .openMessenger.
        let shimmedMessengerURLs = [
            "https://l.facebook.com/l.php?u=fb-messenger%3A%2F%2Fuser-thread%2F123&h=AT0m1",
            "https://l.facebook.com/l.php?u=fb-messenger-public%3A%2F%2Fuser-thread%2F456&h=AT0m2",
            "https://l.facebook.com/l.php?u=https%3A%2F%2Fm.me%2Fseller.name&h=AT0m3",
            "https://lm.facebook.com/l.php?u=https%3A%2F%2Fwww.messenger.com%2Ft%2F999&h=AT0m4",
            "https://l.facebook.com/l.php?u=https%3A%2F%2Fwww.facebook.com%2Fmarketplace%2Finbox&h=AT0m5",
            "https://l.facebook.com/l.php?u=https%3A%2F%2Fwww.facebook.com%2Fmessages%2Ft%2F777&h=AT0m6",
            "https://l.facebook.com/l.php?u=https%3A%2F%2Fwww.facebook.com%2Fmessaging%2Fthread%2F888&h=AT0m7",
        ]
        for rawURL in shimmedMessengerURLs {
            XCTAssertEqual(
                policy.classify(makeURL(rawURL), isMainFrame: true, isUserInitiated: true),
                .openMessenger,
                "Expected shimmed Messenger link \(rawURL) to open Messenger"
            )
            XCTAssertEqual(
                policy.classify(makeURL(rawURL), isMainFrame: true, isUserInitiated: false),
                .openMessenger,
                "Expected non-user-initiated shimmed Messenger link \(rawURL) to open Messenger"
            )
        }
    }

    // MARK: - Native App Controller Seam: Main-Frame Navigation Decisions

    func testControllerEnforcesMainFrameNavigationDecisions() {
        let loader = MockWebViewLoader()
        let externalOpener = RecordingExternalURLOpener()
        let controller = MarketplaceNavigationController(
            config: MarketplaceConfig(),
            externalURLOpener: externalOpener
        )

        // 1. Allowed Marketplace listing
        let allowPolicy = controller.decidePolicy(
            for: NavigationRequestContext(
                url: makeURL("https://www.facebook.com/marketplace/item/12345/"),
                isMainFrame: true,
                isUserInitiated: true
            ),
            in: loader
        )
        XCTAssertEqual(allowPolicy, .allow)
        XCTAssertTrue(loader.loadedRequests.isEmpty)
        XCTAssertTrue(externalOpener.openedURLs.isEmpty)

        // 2. Blocked Facebook Groups route redirects back to Marketplace home
        let groupsPolicy = controller.decidePolicy(
            for: NavigationRequestContext(
                url: makeURL("https://www.facebook.com/groups/buysell/permalink/555/"),
                isMainFrame: true,
                isUserInitiated: true
            ),
            in: loader
        )
        XCTAssertEqual(groupsPolicy, .cancel)
        XCTAssertEqual(loader.loadedRequests.map(\.url), [MarketplaceConfig.marketplaceHomeURL])
        XCTAssertTrue(externalOpener.openedURLs.isEmpty)

        // 3. Blocked v1 selling route redirects back to Marketplace home
        let sellingPolicy = controller.decidePolicy(
            for: NavigationRequestContext(
                url: makeURL("https://www.facebook.com/marketplace/create/item"),
                isMainFrame: true,
                isUserInitiated: true
            ),
            in: loader
        )
        XCTAssertEqual(sellingPolicy, .cancel)
        XCTAssertEqual(
            loader.loadedRequests.map(\.url),
            [MarketplaceConfig.marketplaceHomeURL, MarketplaceConfig.marketplaceHomeURL]
        )

        // 4. Facebook deep link is silently blocked (no redirect, no external open)
        let deepLinkPolicy = controller.decidePolicy(
            for: NavigationRequestContext(
                url: makeURL("fb://feed"),
                isMainFrame: true,
                isUserInitiated: true
            ),
            in: loader
        )
        XCTAssertEqual(deepLinkPolicy, .cancel)
        XCTAssertEqual(loader.loadedRequests.count, 2)
        XCTAssertTrue(externalOpener.openedURLs.isEmpty)

        // 5. User-initiated external link via Facebook shim opens unwrapped URL in Safari
        let externalTapPolicy = controller.decidePolicy(
            for: NavigationRequestContext(
                url: makeURL("https://l.facebook.com/l.php?u=https%3A%2F%2Fexample.com%2Fspecs&h=abc"),
                isMainFrame: true,
                isUserInitiated: true
            ),
            in: loader
        )
        XCTAssertEqual(externalTapPolicy, .cancel)
        XCTAssertEqual(loader.loadedRequests.count, 2)
        XCTAssertEqual(externalOpener.openedURLs, [makeURL("https://example.com/specs")])

        // 6. Non-user-initiated external redirect is blocked without opening Safari
        let backgroundExternalPolicy = controller.decidePolicy(
            for: NavigationRequestContext(
                url: makeURL("https://ads.example.com/landing"),
                isMainFrame: true,
                isUserInitiated: false
            ),
            in: loader
        )
        XCTAssertEqual(backgroundExternalPolicy, .cancel)
        XCTAssertEqual(loader.loadedRequests.count, 2)
        XCTAssertEqual(externalOpener.openedURLs, [makeURL("https://example.com/specs")])

        // 7. Non-main-frame subframe is allowed
        let subframePolicy = controller.decidePolicy(
            for: NavigationRequestContext(
                url: makeURL("https://www.google.com/recaptcha/api2/anchor"),
                isMainFrame: false,
                isUserInitiated: false
            ),
            in: loader
        )
        XCTAssertEqual(subframePolicy, .allow)
    }

    // MARK: - Native App Controller Seam: Popup / New-Window Handling

    func testControllerEnforcesPolicyOnPopupRequests() {
        let loader = MockWebViewLoader()
        let externalOpener = RecordingExternalURLOpener()
        let controller = MarketplaceNavigationController(
            config: MarketplaceConfig(),
            externalURLOpener: externalOpener
        )

        // 1. Allowed Marketplace popup loads in-place preserving original request
        let listingURL = makeURL("https://www.facebook.com/marketplace/item/777/")
        var listingRequest = URLRequest(url: listingURL)
        listingRequest.setValue("test-value", forHTTPHeaderField: "X-Test")
        controller.handlePopupRequest(
            NavigationRequestContext(url: listingURL, isMainFrame: true, isUserInitiated: true),
            originalRequest: listingRequest,
            in: loader
        )
        XCTAssertEqual(loader.loadedRequests.map(\.url), [listingURL])
        XCTAssertEqual(loader.loadedRequests.first?.value(forHTTPHeaderField: "X-Test"), "test-value")
        XCTAssertTrue(externalOpener.openedURLs.isEmpty)

        // 2. External link popup (direct and via Facebook link shim) opens unwrapped URL in Safari
        let externalURL = makeURL("https://www.manufacturer.com/manual.pdf")
        controller.handlePopupRequest(
            NavigationRequestContext(url: externalURL, isMainFrame: true, isUserInitiated: true),
            originalRequest: URLRequest(url: externalURL),
            in: loader
        )
        let shimmedExternalURL = makeURL(
            "https://l.facebook.com/l.php?u=https%3A%2F%2Fmaps.example.org%2Fpickup%3Fid%3D9&h=AT0pop"
        )
        controller.handlePopupRequest(
            NavigationRequestContext(url: shimmedExternalURL, isMainFrame: true, isUserInitiated: true),
            originalRequest: URLRequest(url: shimmedExternalURL),
            in: loader
        )
        let expectedExternalOpens = [externalURL, makeURL("https://maps.example.org/pickup?id=9")]
        XCTAssertEqual(loader.loadedRequests.count, 1)
        XCTAssertEqual(externalOpener.openedURLs, expectedExternalOpens)

        // 3. Blocked Facebook route popup redirects back to Marketplace home
        let groupURL = makeURL("https://www.facebook.com/groups/999/")
        controller.handlePopupRequest(
            NavigationRequestContext(url: groupURL, isMainFrame: true, isUserInitiated: true),
            originalRequest: URLRequest(url: groupURL),
            in: loader
        )
        XCTAssertEqual(loader.loadedRequests.map(\.url), [listingURL, MarketplaceConfig.marketplaceHomeURL])

        // 4. Deep-link popup is silently ignored
        let deepLinkURL = makeURL("fbauth2://authorize")
        controller.handlePopupRequest(
            NavigationRequestContext(url: deepLinkURL, isMainFrame: true, isUserInitiated: true),
            originalRequest: URLRequest(url: deepLinkURL),
            in: loader
        )
        XCTAssertEqual(loader.loadedRequests.count, 2)
        XCTAssertEqual(externalOpener.openedURLs, expectedExternalOpens)

        // 5. Blank about:blank popup does not overwrite the active WebView page
        let blankURL = makeURL("about:blank")
        controller.handlePopupRequest(
            NavigationRequestContext(url: blankURL, isMainFrame: true, isUserInitiated: true),
            originalRequest: URLRequest(url: blankURL),
            in: loader
        )
        XCTAssertEqual(loader.loadedRequests.count, 2)
        XCTAssertEqual(externalOpener.openedURLs, expectedExternalOpens)
    }

    // MARK: - Native App Controller Seam: KVO URL Backstop

    func testKVOObserverRedirectsBlockedSPATransitionsAndPreventsLoops() {
        let config = MarketplaceConfig()
        let webView = StubURLWebView(frame: .zero, configuration: config.makeWebViewConfiguration())
        let externalOpener = RecordingExternalURLOpener()
        let coordinator = MarketplaceWebView.Coordinator(
            config: config,
            externalURLOpener: externalOpener
        )

        coordinator.attach(to: webView)
        XCTAssertTrue(webView.navigationDelegate === coordinator)
        XCTAssertTrue(webView.uiDelegate === coordinator)
        XCTAssertEqual(webView.loadedRequests.map(\.url), [MarketplaceConfig.marketplaceHomeURL])

        // Allowed SPA transitions do not trigger redirects.
        webView.simulateSPATransition(to: makeURL("https://www.facebook.com/marketplace/item/12345/"))
        webView.simulateSPATransition(to: makeURL("https://www.facebook.com/commerce/profile/999/"))
        webView.simulateSPATransition(to: makeURL("https://www.facebook.com/two_step_verification/two_factor/"))
        XCTAssertEqual(webView.loadedRequests.count, 1)

        // Blocked SPA transition to Groups triggers redirect to Marketplace home.
        let blockedGroupURL = makeURL("https://www.facebook.com/groups/456789/")
        webView.simulateSPATransition(to: blockedGroupURL)
        XCTAssertEqual(
            webView.loadedRequests.map(\.url),
            [MarketplaceConfig.marketplaceHomeURL, MarketplaceConfig.marketplaceHomeURL]
        )

        // Duplicate KVO firing for the same blocked URL is suppressed to prevent redirect loops.
        webView.simulateSPATransition(to: blockedGroupURL)
        XCTAssertEqual(webView.loadedRequests.count, 2)

        // Returning to Marketplace clears loop suppression so a later SPA leak redirects again.
        webView.simulateSPATransition(to: MarketplaceConfig.marketplaceHomeURL)
        XCTAssertEqual(webView.loadedRequests.count, 2)

        webView.simulateSPATransition(to: blockedGroupURL)
        XCTAssertEqual(webView.loadedRequests.count, 3)

        // Blocked SPA transition to v1 selling route also redirects.
        webView.simulateSPATransition(to: makeURL("https://www.facebook.com/marketplace/you/selling"))
        XCTAssertEqual(webView.loadedRequests.count, 4)

        // External non-Facebook URL observed via KVO never spontaneously opens Safari.
        webView.simulateSPATransition(to: makeURL("https://example.com/unexpected"))
        XCTAssertEqual(webView.loadedRequests.count, 4)
        XCTAssertTrue(externalOpener.openedURLs.isEmpty)

        // Detaching stops KVO observation cleanly.
        coordinator.detach()
        webView.simulateSPATransition(to: makeURL("https://www.facebook.com/watch"))
        XCTAssertEqual(webView.loadedRequests.count, 4)
    }

    func testControllerLaunchesMessengerWithFallbackUnavailableCallbackAndKVOSuppression() {
        let loader = MockWebViewLoader()
        let externalOpener = RecordingExternalURLOpener()
        var unavailableCount = 0
        let controller = MarketplaceNavigationController(
            config: MarketplaceConfig(),
            externalURLOpener: externalOpener,
            onMessengerUnavailable: {
                unavailableCount += 1
            }
        )

        // 1. Primary fb-messenger:// succeeds -> does not try fallback or report unavailable.
        externalOpener.openHandler = { url in
            url == MarketplaceConfig.messengerAppURL
        }
        let inboxPolicy = controller.decidePolicy(
            for: NavigationRequestContext(
                url: makeURL("https://www.facebook.com/marketplace/inbox"),
                isMainFrame: true,
                isUserInitiated: true
            ),
            in: loader
        )
        XCTAssertEqual(inboxPolicy, .cancel)
        XCTAssertTrue(loader.loadedRequests.isEmpty)
        XCTAssertEqual(externalOpener.openedURLs, [MarketplaceConfig.messengerAppURL])
        XCTAssertEqual(unavailableCount, 0)

        // 2. Primary fails, fb-messenger-public:// succeeds -> tries both in order, no unavailable callback.
        externalOpener.reset()
        externalOpener.openHandler = { url in
            url == MarketplaceConfig.messengerPublicAppURL
        }
        let mMePolicy = controller.decidePolicy(
            for: NavigationRequestContext(
                url: makeURL("https://m.me/alex.seller"),
                isMainFrame: true,
                isUserInitiated: true
            ),
            in: loader
        )
        XCTAssertEqual(mMePolicy, .cancel)
        XCTAssertEqual(
            externalOpener.openedURLs,
            [MarketplaceConfig.messengerAppURL, MarketplaceConfig.messengerPublicAppURL]
        )
        XCTAssertEqual(unavailableCount, 0)

        // 3. Both Messenger schemes fail -> invokes onMessengerUnavailable cleanly.
        externalOpener.reset()
        externalOpener.openHandler = { _ in false }
        let subframeSchemePolicy = controller.decidePolicy(
            for: NavigationRequestContext(
                url: makeURL("fb-messenger://user-thread/123"),
                isMainFrame: false,
                isUserInitiated: false
            ),
            in: loader
        )
        XCTAssertEqual(subframeSchemePolicy, .cancel)
        XCTAssertEqual(
            externalOpener.openedURLs,
            [MarketplaceConfig.messengerAppURL, MarketplaceConfig.messengerPublicAppURL]
        )
        XCTAssertEqual(unavailableCount, 1)

        // 4. Popup request to messenger.com launches Messenger without loading in WebView.
        externalOpener.reset()
        externalOpener.openHandler = { url in
            url == MarketplaceConfig.messengerAppURL
        }
        controller.handlePopupRequest(
            NavigationRequestContext(
                url: makeURL("https://www.messenger.com/t/999"),
                isMainFrame: true,
                isUserInitiated: true
            ),
            originalRequest: URLRequest(url: makeURL("https://www.messenger.com/t/999")),
            in: loader
        )
        XCTAssertTrue(loader.loadedRequests.isEmpty)
        XCTAssertEqual(externalOpener.openedURLs, [MarketplaceConfig.messengerAppURL])

        // 5. KVO backstop on /messages/t/123 launches Messenger, redirects back to Marketplace, and suppresses duplicates.
        externalOpener.reset()
        let messagesURL = makeURL("https://www.facebook.com/messages/t/123")
        controller.handleObservedURLChange(messagesURL, in: loader)
        XCTAssertEqual(externalOpener.openedURLs, [MarketplaceConfig.messengerAppURL])
        XCTAssertEqual(loader.loadedRequests.map(\.url), [MarketplaceConfig.marketplaceHomeURL])

        // Duplicate KVO firing for the same URL is suppressed.
        controller.handleObservedURLChange(messagesURL, in: loader)
        XCTAssertEqual(externalOpener.openedURLs.count, 1)
        XCTAssertEqual(loader.loadedRequests.count, 1)

        // Returning to an allowed Marketplace route clears suppression.
        controller.handleObservedURLChange(MarketplaceConfig.marketplaceHomeURL, in: loader)
        controller.handleObservedURLChange(messagesURL, in: loader)
        XCTAssertEqual(externalOpener.openedURLs.count, 2)
        XCTAssertEqual(loader.loadedRequests.count, 2)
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
private final class MockWebViewLoader: WebViewRequestLoading {
    var currentURL: URL?
    private(set) var loadedRequests: [URLRequest] = []

    func loadRequest(_ request: URLRequest) {
        loadedRequests.append(request)
        currentURL = request.url
    }
}

private final class RecordingExternalURLOpener: ExternalURLOpening {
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

private final class StubURLWebView: WKWebView {
    private var hasStubbedURL = false
    private var stubbedURL: URL?
    private(set) var loadedRequests: [URLRequest] = []

    override var url: URL? {
        hasStubbedURL ? stubbedURL : super.url
    }

    override func load(_ request: URLRequest) -> WKNavigation? {
        loadedRequests.append(request)
        return nil
    }

    func simulateSPATransition(to newURL: URL?) {
        willChangeValue(forKey: #keyPath(WKWebView.url))
        hasStubbedURL = true
        stubbedURL = newURL
        didChangeValue(forKey: #keyPath(WKWebView.url))
    }
}

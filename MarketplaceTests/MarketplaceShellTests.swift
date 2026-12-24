import UIKit
import WebKit
import XCTest
@testable import Marketplace

@MainActor
final class MarketplaceShellTests: XCTestCase {
    func testDefaultWebViewUsesMarketplaceHomeDesktopSafariUserAgentAndPersistentStore() throws {
        let config = MarketplaceConfig()
        let webView = config.makeWebView()

        XCTAssertEqual(config.initialURL.absoluteString, "https://www.facebook.com/marketplace/")

        let userAgent = try XCTUnwrap(webView.customUserAgent)
        XCTAssertTrue(userAgent.contains("Macintosh"), "Expected Desktop macOS User-Agent, got: \(userAgent)")
        XCTAssertTrue(userAgent.contains("AppleWebKit/"), "Expected WebKit User-Agent, got: \(userAgent)")
        XCTAssertTrue(userAgent.contains("Safari/"), "Expected Safari User-Agent, got: \(userAgent)")
        XCTAssertFalse(userAgent.contains("iPhone"), "Desktop User-Agent must not identify as iPhone")
        XCTAssertFalse(userAgent.contains("Mobile/"), "Desktop User-Agent must not identify as Mobile")

        XCTAssertTrue(
            webView.configuration.websiteDataStore === WKWebsiteDataStore.default(),
            "Expected default persistent WKWebsiteDataStore"
        )
        XCTAssertTrue(webView.configuration.websiteDataStore.isPersistent)
        XCTAssertEqual(webView.configuration.defaultWebpagePreferences.preferredContentMode, .desktop)
        XCTAssertTrue(webView.configuration.defaultWebpagePreferences.allowsContentJavaScript)
        XCTAssertEqual(webView.backgroundColor, .systemBackground)
        XCTAssertEqual(webView.scrollView.backgroundColor, .systemBackground)
    }

    func testCoordinatorLoadsInitialMarketplaceURLOnce() {
        let config = MarketplaceConfig()
        let webView = RecordingWebView(frame: .zero, configuration: config.makeWebViewConfiguration())
        let coordinator = MarketplaceWebView.Coordinator(config: config)

        coordinator.loadInitialRequestIfNeeded(in: webView)
        coordinator.loadInitialRequestIfNeeded(in: webView)

        XCTAssertEqual(webView.loadedRequests.map(\.url), [MarketplaceConfig.marketplaceHomeURL])
    }

    func testInfoPlistDeclaresLocationAndMessengerQueriesAndOmitsCameraAndPhotos() throws {
        let info = try XCTUnwrap(Bundle.main.infoDictionary)

        let locationUsage = try XCTUnwrap(info["NSLocationWhenInUseUsageDescription"] as? String)
        XCTAssertFalse(locationUsage.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)

        let queriedSchemes = try XCTUnwrap(info["LSApplicationQueriesSchemes"] as? [String])
        XCTAssertTrue(queriedSchemes.contains("fb-messenger"))
        XCTAssertTrue(queriedSchemes.contains("fb-messenger-public"))

        XCTAssertNil(info["NSCameraUsageDescription"], "Camera permission must be omitted in v1")
        XCTAssertNil(info["NSPhotoLibraryUsageDescription"], "Photo Library permission must be omitted in v1")
        XCTAssertNil(info["NSPhotoLibraryAddUsageDescription"], "Photo Library add permission must be omitted in v1")

        let orientations = try XCTUnwrap(info["UISupportedInterfaceOrientations"] as? [String])
        XCTAssertEqual(orientations, ["UIInterfaceOrientationPortrait"])

        let launchScreen = try XCTUnwrap(info["UILaunchScreen"] as? [String: Any])
        XCTAssertEqual(launchScreen["UIColorName"] as? String, "LaunchBackground")
    }

    func testLaunchBackgroundColorAdaptsToLightAndDarkMode() throws {
        let launchColor = try XCTUnwrap(UIColor(named: "LaunchBackground"))
        let lightColor = launchColor.resolvedColor(with: UITraitCollection(userInterfaceStyle: .light))
        let darkColor = launchColor.resolvedColor(with: UITraitCollection(userInterfaceStyle: .dark))

        XCTAssertNotEqual(lightColor, darkColor)
    }
}

private final class RecordingWebView: WKWebView {
    private(set) var loadedRequests: [URLRequest] = []

    override func load(_ request: URLRequest) -> WKNavigation? {
        loadedRequests.append(request)
        return nil
    }
}

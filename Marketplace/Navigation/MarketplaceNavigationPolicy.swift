import Foundation

enum NavigationDecision: Equatable, Sendable {
    case allow
    case redirectToMarketplace
    case openMessenger
    case openExternalSafari(URL)
    case block
}

struct NavigationRequestContext: Equatable, Sendable {
    let url: URL?
    let isMainFrame: Bool
    let isUserInitiated: Bool

    init(url: URL?, isMainFrame: Bool = true, isUserInitiated: Bool = false) {
        self.url = url
        self.isMainFrame = isMainFrame
        self.isUserInitiated = isUserInitiated
    }
}

struct MarketplaceNavigationPolicy: Equatable, Sendable {
    private static let blockedFacebookAppSchemes: Set<String> = [
        "fb",
        "fbapi",
        "fbauth2",
        "fbshareextension",
    ]

    private static let messengerAppSchemes: Set<String> = [
        "fb-messenger",
        "fb-messenger-public",
    ]

    private static let messengerRootDomains: [String] = [
        "m.me",
        "messenger.com",
    ]

    private static let facebookWebRootDomains: [String] = [
        "facebook.com",
        "fb.com",
    ]

    private static let facebookInfrastructureDomains: [String] = [
        "fbcdn.net",
        "fbsbx.com",
        "facebook.net",
        "akamaihd.net",
    ]

    private static let messengerFacebookPathPrefixes: [String] = [
        "/marketplace/inbox",
        "/messages",
        "/messaging",
    ]

    private static let blockedMarketplacePathPrefixes: [String] = [
        "/marketplace/create",
        "/marketplace/you/selling",
    ]

    private static let allowedMarketplacePathPrefixes: [String] = [
        "/marketplace",
        "/commerce",
    ]

    private static let allowedAuthAndConsentPathPrefixes: [String] = [
        "/login",
        "/login.php",
        "/checkpoint",
        "/checkpoint.php",
        "/two_step_verification",
        "/two_factor",
        "/authentication",
        "/recover",
        "/cookie",
        "/cookies",
        "/privacy/consent",
        "/consent",
        "/user_cookie_prompt",
        "/device-based",
        "/confirmemail",
        "/confirmemail.php",
        "/auth",
        "/dialog/oauth",
        "/x/oauth",
    ]

    private static let maxLinkShimDepth = 3

    init() {}

    func classify(
        _ url: URL?,
        isMainFrame: Bool = true,
        isUserInitiated: Bool = false
    ) -> NavigationDecision {
        classify(
            NavigationRequestContext(
                url: url,
                isMainFrame: isMainFrame,
                isUserInitiated: isUserInitiated
            )
        )
    }

    func classify(_ context: NavigationRequestContext) -> NavigationDecision {
        classify(context, shimDepth: 0)
    }

    private func classify(
        _ context: NavigationRequestContext,
        shimDepth: Int
    ) -> NavigationDecision {
        guard let url = context.url else {
            return context.isMainFrame ? .block : .allow
        }

        let scheme = url.scheme?.lowercased() ?? ""

        // Block Facebook native app deep-link schemes in every frame so hidden
        // probe iframes and taps never trigger iOS App Store or app-install prompts.
        if Self.blockedFacebookAppSchemes.contains(scheme) {
            return .block
        }

        // Route Messenger deep-link schemes in every frame so probes and redirects
        // consistently hand off to the standalone Messenger app.
        if Self.messengerAppSchemes.contains(scheme) {
            return .openMessenger
        }

        // Allow all non-main-frame subframes (e.g. auth widgets, CAPTCHA, CDN frames).
        if !context.isMainFrame {
            return .allow
        }

        if scheme == "about" {
            let lowered = url.absoluteString.lowercased()
            return (lowered == "about:blank" || lowered == "about:srcdoc") ? .allow : .block
        }

        guard scheme == "http" || scheme == "https" else {
            return .block
        }

        guard let host = url.host?.lowercased(), !host.isEmpty else {
            return .block
        }

        if Self.isMessengerHost(host) {
            return .openMessenger
        }

        if Self.isFacebookInfrastructureHost(host) {
            return .allow
        }

        if Self.isFacebookWebHost(host) {
            let normalizedPath = Self.normalizedPath(for: url)

            // Unwrap Facebook's outbound link shim (e.g. l.facebook.com/l.php?u=...)
            // and classify the target URL under the same request context.
            if normalizedPath == "/l.php" {
                guard shimDepth < Self.maxLinkShimDepth,
                      let unwrappedURL = Self.unwrapFacebookLinkShim(url)
                else {
                    return .block
                }

                let unwrappedContext = NavigationRequestContext(
                    url: unwrappedURL,
                    isMainFrame: context.isMainFrame,
                    isUserInitiated: context.isUserInitiated
                )
                return classify(unwrappedContext, shimDepth: shimDepth + 1)
            }

            if Self.path(normalizedPath, matchesAnyPrefix: Self.messengerFacebookPathPrefixes) {
                return .openMessenger
            }

            if Self.path(normalizedPath, matchesAnyPrefix: Self.blockedMarketplacePathPrefixes) {
                return .redirectToMarketplace
            }

            if Self.path(normalizedPath, matchesAnyPrefix: Self.allowedMarketplacePathPrefixes) {
                return .allow
            }

            if Self.path(normalizedPath, matchesAnyPrefix: Self.allowedAuthAndConsentPathPrefixes) {
                return .allow
            }

            return .redirectToMarketplace
        }

        return context.isUserInitiated ? .openExternalSafari(url) : .block
    }

    private static func isMessengerHost(_ host: String) -> Bool {
        messengerRootDomains.contains { matchesDomain(host, rootDomain: $0) }
    }

    private static func isFacebookWebHost(_ host: String) -> Bool {
        facebookWebRootDomains.contains { matchesDomain(host, rootDomain: $0) }
    }

    private static func isFacebookInfrastructureHost(_ host: String) -> Bool {
        facebookInfrastructureDomains.contains { matchesDomain(host, rootDomain: $0) }
    }

    private static func matchesDomain(_ host: String, rootDomain: String) -> Bool {
        host == rootDomain || host.hasSuffix("." + rootDomain)
    }

    private static func normalizedPath(for url: URL) -> String {
        let rawPath = URLComponents(url: url, resolvingAgainstBaseURL: false)?.path ?? url.path
        let lowercased = rawPath.lowercased()

        var collapsed = ""
        collapsed.reserveCapacity(lowercased.count)
        var previousWasSlash = false
        for character in lowercased {
            if character == "/" {
                if !previousWasSlash {
                    collapsed.append(character)
                    previousWasSlash = true
                }
            } else {
                collapsed.append(character)
                previousWasSlash = false
            }
        }

        while collapsed.count > 1 && collapsed.hasSuffix("/") {
            collapsed.removeLast()
        }

        return collapsed.isEmpty ? "/" : collapsed
    }

    private static func path(_ normalizedPath: String, matchesAnyPrefix prefixes: [String]) -> Bool {
        prefixes.contains { prefix in
            normalizedPath == prefix || normalizedPath.hasPrefix(prefix + "/")
        }
    }

    private static func unwrapFacebookLinkShim(_ url: URL) -> URL? {
        guard let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
              let queryItems = components.queryItems,
              let rawTarget = queryItems.first(where: { $0.name.lowercased() == "u" })?.value
        else {
            return nil
        }

        let trimmed = rawTarget.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty,
              let targetURL = URL(string: trimmed),
              let scheme = targetURL.scheme,
              !scheme.isEmpty
        else {
            return nil
        }

        return targetURL
    }
}

import Combine
import Foundation

enum MarketplaceTab: String, CaseIterable, Identifiable, Equatable, Sendable {
    case browse
    case filters
    case saved
    case messenger

    var id: String { rawValue }

    var title: String {
        switch self {
        case .browse:
            return "Browse"
        case .filters:
            return "Filters"
        case .saved:
            return "Saved"
        case .messenger:
            return "Messenger"
        }
    }

    var systemImage: String {
        switch self {
        case .browse:
            return "storefront"
        case .filters:
            return "slider.horizontal.3"
        case .saved:
            return "bookmark"
        case .messenger:
            return "message"
        }
    }

    var selectedSystemImage: String {
        switch self {
        case .browse:
            return "storefront.fill"
        case .filters:
            return "slider.horizontal.3"
        case .saved:
            return "bookmark.fill"
        case .messenger:
            return "message.fill"
        }
    }
}

enum WebViewCommand: Equatable, Sendable {
    case load(URL)
    case reload
    case toggleFiltersDrawer
    case setFiltersDrawerOpen(Bool)
}

@MainActor
final class MarketplaceAppStore: ObservableObject {
    private static let facebookWebRootDomains: [String] = [
        "facebook.com",
        "fb.com",
    ]

    private static let savedRoutePrefix = "/marketplace/you/saved"
    static let defaultToastDuration: TimeInterval = 3.2

    let config: MarketplaceConfig

    @Published private(set) var activeTab: MarketplaceTab
    @Published private(set) var currentURL: URL?
    @Published private(set) var loadingProgress: Double = 0.0
    @Published private(set) var isLoading: Bool = false
    @Published private(set) var isFiltersDrawerOpen: Bool = false
    @Published var toastMessage: String?
    @Published var isDiagnosticsPresented: Bool = false

    private let commandSubject = PassthroughSubject<WebViewCommand, Never>()
    private let messengerLauncher: MessengerLauncher
    private var toastDismissTask: Task<Void, Never>?
    private var toastGeneration: UInt64 = 0

    var commands: AnyPublisher<WebViewCommand, Never> {
        commandSubject.eraseToAnyPublisher()
    }

    var shouldShowLoadingProgress: Bool {
        isLoading || (loadingProgress > 0.0 && loadingProgress < 1.0)
    }

    init(
        config: MarketplaceConfig = MarketplaceConfig(),
        externalURLOpener: ExternalURLOpening = SystemExternalURLOpener()
    ) {
        self.config = config
        self.currentURL = config.initialURL
        self.activeTab = Self.routeTab(for: config.initialURL)
        self.messengerLauncher = MessengerLauncher(externalURLOpener: externalURLOpener)
        self.messengerLauncher.onUnavailable = { [weak self] in
            self?.showToast(MarketplaceConfig.missingMessengerToastMessage)
        }
    }

    func selectTab(_ tab: MarketplaceTab) {
        switch tab {
        case .browse:
            openBrowse()
        case .filters:
            handleFiltersTabSelection()
        case .saved:
            openSaved()
        case .messenger:
            handleMessengerTabSelection()
        }
    }

    func reload() {
        commandSubject.send(.reload)
    }

    func openMessenger(completion: (@MainActor @Sendable (Bool) -> Void)? = nil) {
        messengerLauncher.openMessenger(completion: completion)
    }

    func showToast(
        _ message: String,
        duration: TimeInterval = MarketplaceAppStore.defaultToastDuration
    ) {
        let trimmed = message.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            dismissToast()
            return
        }

        toastDismissTask?.cancel()
        toastDismissTask = nil
        toastGeneration &+= 1
        let generation = toastGeneration
        toastMessage = trimmed

        guard duration > 0 else { return }

        let clampedSeconds = min(duration, 3600.0)
        let nanoseconds = UInt64((clampedSeconds * 1_000_000_000.0).rounded())
        toastDismissTask = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: nanoseconds)
            guard !Task.isCancelled, let self, self.toastGeneration == generation else {
                return
            }
            self.toastDismissTask = nil
            self.toastMessage = nil
        }
    }

    func dismissToast() {
        toastGeneration &+= 1
        toastDismissTask?.cancel()
        toastDismissTask = nil
        toastMessage = nil
    }

    func updateCurrentURL(_ url: URL?) {
        guard let url,
              let scheme = url.scheme?.lowercased(),
              scheme == "http" || scheme == "https"
        else {
            return
        }

        currentURL = url
        syncActiveTab()
    }

    func setFiltersDrawerOpen(_ isOpen: Bool) {
        isFiltersDrawerOpen = isOpen
        syncActiveTab()
    }

    func didStartLoading() {
        isLoading = true
        if loadingProgress >= 1.0 {
            loadingProgress = 0.0
        }
    }

    func updateLoadingProgress(_ progress: Double) {
        let clamped = min(max(progress, 0.0), 1.0)
        loadingProgress = clamped
    }

    func updateLoadingState(isLoading: Bool) {
        self.isLoading = isLoading
        if isLoading {
            if loadingProgress >= 1.0 {
                loadingProgress = 0.0
            }
        } else if loadingProgress < 1.0 {
            loadingProgress = 0.0
        }
    }

    func didFinishLoading(url: URL? = nil) {
        isFiltersDrawerOpen = false
        if let url {
            updateCurrentURL(url)
        } else {
            syncActiveTab()
        }
        isLoading = false
        loadingProgress = 1.0
    }

    func didFailLoading() {
        isLoading = false
        loadingProgress = 0.0
    }

    private func openBrowse() {
        let wasDrawerOpen = isFiltersDrawerOpen
        isFiltersDrawerOpen = false
        activeTab = .browse
        if wasDrawerOpen {
            commandSubject.send(.setFiltersDrawerOpen(false))
        }
        commandSubject.send(.load(MarketplaceConfig.marketplaceHomeURL))
    }

    private func openSaved() {
        let wasDrawerOpen = isFiltersDrawerOpen
        isFiltersDrawerOpen = false
        activeTab = .saved
        if wasDrawerOpen {
            commandSubject.send(.setFiltersDrawerOpen(false))
        }
        commandSubject.send(.load(MarketplaceConfig.marketplaceSavedURL))
    }

    private func handleFiltersTabSelection() {
        let nextOpenState = !isFiltersDrawerOpen
        isFiltersDrawerOpen = nextOpenState
        syncActiveTab()
        commandSubject.send(.setFiltersDrawerOpen(nextOpenState))
    }

    private func handleMessengerTabSelection() {
        syncActiveTab()
        openMessenger()
    }

    private func syncActiveTab() {
        if isFiltersDrawerOpen {
            activeTab = .filters
        } else {
            activeTab = Self.routeTab(for: currentURL)
        }
    }

    static func routeTab(for url: URL?) -> MarketplaceTab {
        guard let url,
              let host = url.host?.lowercased(),
              isFacebookWebHost(host)
        else {
            return .browse
        }

        let path = normalizedPath(for: url)
        if path == savedRoutePrefix || path.hasPrefix(savedRoutePrefix + "/") {
            return .saved
        }
        return .browse
    }

    private static func isFacebookWebHost(_ host: String) -> Bool {
        facebookWebRootDomains.contains { rootDomain in
            host == rootDomain || host.hasSuffix("." + rootDomain)
        }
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
}

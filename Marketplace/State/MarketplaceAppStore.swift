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
    case setUserAgent(String)
    case setMobileLayoutEnabled(Bool)
}

@MainActor
final class MarketplaceAppStore: ObservableObject {
    enum PreferencesKey {
        static let userAgentMode = "marketplace.preferences.userAgentMode"
        static let isMobileLayoutEnabled = "marketplace.preferences.isMobileLayoutEnabled"
    }

    private static let facebookWebRootDomains: [String] = [
        "facebook.com",
        "fb.com",
    ]

    private static let savedRoutePrefix = "/marketplace/you/saved"
    static let defaultToastDuration: TimeInterval = 3.2
    static let defaultCopyFeedbackDuration: TimeInterval = 2.0

    let config: MarketplaceConfig

    @Published private(set) var activeTab: MarketplaceTab
    @Published private(set) var currentURL: URL?
    @Published private(set) var loadingProgress: Double = 0.0
    @Published private(set) var isLoading: Bool = false
    @Published private(set) var isFiltersDrawerOpen: Bool = false
    @Published private(set) var userAgentMode: UserAgentMode
    @Published private(set) var isMobileLayoutEnabled: Bool
    @Published private(set) var isClearingSession: Bool = false
    @Published private(set) var didCopyCurrentURL: Bool = false
    @Published var toastMessage: String?
    @Published var isDiagnosticsPresented: Bool = false
    @Published var isClearSessionConfirmationPresented: Bool = false

    private let userDefaults: UserDefaults
    private let commandSubject = PassthroughSubject<WebViewCommand, Never>()
    private let messengerLauncher: MessengerLauncher
    private let pasteboardWriter: PasteboardWriting
    private let websiteDataCleaner: WebsiteDataClearing
    private let hapticFeedback: HapticFeedbackGenerating
    private var toastDismissTask: Task<Void, Never>?
    private var toastGeneration: UInt64 = 0
    private var copyFeedbackTask: Task<Void, Never>?
    private var copyFeedbackGeneration: UInt64 = 0

    var commands: AnyPublisher<WebViewCommand, Never> {
        commandSubject.eraseToAnyPublisher()
    }

    var shouldShowLoadingProgress: Bool {
        isLoading || (loadingProgress > 0.0 && loadingProgress < 1.0)
    }

    var displayCurrentURL: String {
        (currentURL ?? config.initialURL).absoluteString
    }

    init(
        config: MarketplaceConfig = MarketplaceConfig(),
        userDefaults: UserDefaults = .standard,
        externalURLOpener: ExternalURLOpening = SystemExternalURLOpener(),
        pasteboardWriter: PasteboardWriting = SystemPasteboardWriter(),
        websiteDataCleaner: WebsiteDataClearing = SystemWebsiteDataCleaner(),
        hapticFeedback: HapticFeedbackGenerating = SystemHapticFeedbackGenerator()
    ) {
        self.config = config
        self.userDefaults = userDefaults
        self.pasteboardWriter = pasteboardWriter
        self.websiteDataCleaner = websiteDataCleaner
        self.hapticFeedback = hapticFeedback
        self.currentURL = config.initialURL
        self.activeTab = Self.routeTab(for: config.initialURL)

        if let persistedRawMode = userDefaults.string(forKey: PreferencesKey.userAgentMode),
           let persistedMode = UserAgentMode(rawValue: persistedRawMode)
        {
            self.userAgentMode = persistedMode
        } else if config.userAgent == UserAgentMode.tablet.userAgentString {
            self.userAgentMode = .tablet
        } else {
            self.userAgentMode = .desktop
        }

        if userDefaults.object(forKey: PreferencesKey.isMobileLayoutEnabled) != nil {
            self.isMobileLayoutEnabled = userDefaults.bool(
                forKey: PreferencesKey.isMobileLayoutEnabled
            )
        } else {
            self.isMobileLayoutEnabled = true
        }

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

    func presentDiagnostics() {
        hapticFeedback.impactOccurred()
        resetCopyFeedback()
        isClearSessionConfirmationPresented = false
        isDiagnosticsPresented = true
    }

    func dismissDiagnostics() {
        handleDiagnosticsDismissed()
        isDiagnosticsPresented = false
    }

    func handleDiagnosticsDismissed() {
        resetCopyFeedback()
        isClearSessionConfirmationPresented = false
    }

    func setUserAgentMode(_ mode: UserAgentMode) {
        guard userAgentMode != mode else { return }
        userAgentMode = mode
        userDefaults.set(mode.rawValue, forKey: PreferencesKey.userAgentMode)
        commandSubject.send(.setUserAgent(mode.userAgentString))
    }

    func setMobileLayoutEnabled(_ isEnabled: Bool) {
        guard isMobileLayoutEnabled != isEnabled else { return }
        isMobileLayoutEnabled = isEnabled
        userDefaults.set(isEnabled, forKey: PreferencesKey.isMobileLayoutEnabled)
        if !isEnabled, isFiltersDrawerOpen {
            isFiltersDrawerOpen = false
            syncActiveTab()
        }
        commandSubject.send(.setMobileLayoutEnabled(isEnabled))
    }

    func copyCurrentURL(
        feedbackDuration: TimeInterval = MarketplaceAppStore.defaultCopyFeedbackDuration
    ) {
        let urlString = displayCurrentURL
        pasteboardWriter.copy(urlString)
        showToast(MarketplaceConfig.copiedURLToastMessage)

        copyFeedbackTask?.cancel()
        copyFeedbackTask = nil
        copyFeedbackGeneration &+= 1
        let generation = copyFeedbackGeneration
        didCopyCurrentURL = true

        guard feedbackDuration > 0 else { return }

        let clampedSeconds = min(feedbackDuration, 3600.0)
        let nanoseconds = UInt64((clampedSeconds * 1_000_000_000.0).rounded())
        copyFeedbackTask = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: nanoseconds)
            guard !Task.isCancelled, let self, self.copyFeedbackGeneration == generation else {
                return
            }
            self.copyFeedbackTask = nil
            self.didCopyCurrentURL = false
        }
    }

    func requestClearCookiesAndSignOut() {
        guard !isClearingSession else { return }
        isClearSessionConfirmationPresented = true
    }

    func cancelClearCookiesAndSignOut() {
        isClearSessionConfirmationPresented = false
    }

    func confirmClearCookiesAndSignOut() async {
        guard !isClearingSession else { return }
        isClearSessionConfirmationPresented = false
        isClearingSession = true

        await websiteDataCleaner.clearAllWebsiteData()

        isClearingSession = false
        isFiltersDrawerOpen = false
        currentURL = MarketplaceConfig.marketplaceHomeURL
        activeTab = .browse
        resetCopyFeedback()
        isDiagnosticsPresented = false
        commandSubject.send(.load(MarketplaceConfig.marketplaceHomeURL))
        showToast(MarketplaceConfig.cookiesClearedToastMessage)
    }

    func openMessenger(completion: (@MainActor @Sendable (Bool) -> Void)? = nil) {
        messengerLauncher.openMessenger(completion: completion)
    }

    private func resetCopyFeedback() {
        copyFeedbackGeneration &+= 1
        copyFeedbackTask?.cancel()
        copyFeedbackTask = nil
        didCopyCurrentURL = false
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

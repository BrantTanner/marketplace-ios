import SwiftUI
import UIKit

struct ContentView: View {
    @StateObject private var store: MarketplaceAppStore
    private let externalURLOpener: ExternalURLOpening

    @MainActor
    init(
        config: MarketplaceConfig = MarketplaceConfig(),
        externalURLOpener: ExternalURLOpening = SystemExternalURLOpener()
    ) {
        _store = StateObject(
            wrappedValue: MarketplaceAppStore(
                config: config,
                externalURLOpener: externalURLOpener
            )
        )
        self.externalURLOpener = externalURLOpener
    }

    @MainActor
    init(
        store: MarketplaceAppStore,
        externalURLOpener: ExternalURLOpening = SystemExternalURLOpener()
    ) {
        _store = StateObject(wrappedValue: store)
        self.externalURLOpener = externalURLOpener
    }

    var body: some View {
        VStack(spacing: 0) {
            ZStack(alignment: .top) {
                MarketplaceWebView(
                    config: store.config,
                    store: store,
                    externalURLOpener: externalURLOpener
                )

                LoadingProgressBar(
                    progress: store.loadingProgress,
                    isVisible: store.shouldShowLoadingProgress
                )
            }
            .overlay(alignment: .bottom) {
                if let toastMessage = store.toastMessage {
                    ToastBanner(message: toastMessage)
                        .padding(.horizontal, 16)
                        .padding(.bottom, 12)
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                }
            }
            .animation(.easeInOut(duration: 0.22), value: store.toastMessage)

            MarketplaceBottomBar(
                activeTab: store.activeTab,
                onSelectTab: { tab in
                    store.selectTab(tab)
                },
                onBrowseLongPress: {
                    store.presentDiagnostics()
                }
            )
        }
        .background(
            Color(uiColor: .systemBackground)
                .ignoresSafeArea()
        )
        .sheet(
            isPresented: $store.isDiagnosticsPresented,
            onDismiss: {
                store.handleDiagnosticsDismissed()
            }
        ) {
            DiagnosticsSheet(store: store)
        }
    }
}

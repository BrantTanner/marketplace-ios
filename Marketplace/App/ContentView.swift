import SwiftUI
import UIKit

struct ContentView: View {
    private let config: MarketplaceConfig

    init(config: MarketplaceConfig = MarketplaceConfig()) {
        self.config = config
    }

    var body: some View {
        ZStack {
            Color(uiColor: .systemBackground)
                .ignoresSafeArea()

            MarketplaceWebView(config: config)
                .ignoresSafeArea(.container, edges: .bottom)
        }
    }
}

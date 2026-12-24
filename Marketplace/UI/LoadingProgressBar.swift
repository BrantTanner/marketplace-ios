import SwiftUI
import UIKit

struct LoadingProgressBar: View {
    let progress: Double
    let isVisible: Bool

    private var displayedProgress: Double {
        guard isVisible else { return 0.0 }
        return min(max(progress, 0.05), 1.0)
    }

    var body: some View {
        GeometryReader { geometry in
            ZStack(alignment: .leading) {
                Rectangle()
                    .fill(Color(uiColor: .separator).opacity(0.25))

                Rectangle()
                    .fill(Color.accentColor)
                    .frame(width: geometry.size.width * displayedProgress)
                    .animation(.easeOut(duration: 0.2), value: displayedProgress)
            }
        }
        .frame(height: 2.5)
        .opacity(isVisible ? 1.0 : 0.0)
        .animation(.easeOut(duration: 0.25), value: isVisible)
        .allowsHitTesting(false)
        .accessibilityHidden(!isVisible)
        .accessibilityLabel("Loading progress")
    }
}

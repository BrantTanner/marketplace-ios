import Foundation
import UIKit
import WebKit

protocol PasteboardWriting {
    @MainActor func copy(_ string: String)
}

struct SystemPasteboardWriter: PasteboardWriting {
    init() {}

    @MainActor func copy(_ string: String) {
        UIPasteboard.general.string = string
    }
}

protocol WebsiteDataClearing {
    @MainActor func clearAllWebsiteData() async
}

struct SystemWebsiteDataCleaner: WebsiteDataClearing {
    init() {}

    @MainActor func clearAllWebsiteData() async {
        let dataStore = WKWebsiteDataStore.default()
        let allTypes = WKWebsiteDataStore.allWebsiteDataTypes()
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            dataStore.removeData(ofTypes: allTypes, modifiedSince: .distantPast) {
                continuation.resume()
            }
        }
    }
}

protocol HapticFeedbackGenerating {
    @MainActor func impactOccurred()
}

struct SystemHapticFeedbackGenerator: HapticFeedbackGenerating {
    init() {}

    @MainActor func impactOccurred() {
        let generator = UIImpactFeedbackGenerator(style: .medium)
        generator.prepare()
        generator.impactOccurred()
    }
}

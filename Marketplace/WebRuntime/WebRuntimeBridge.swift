import Foundation
import WebKit

enum WebRuntimeMessageName: String, CaseIterable, Equatable, Sendable {
    case routeChanged = "routeChanged"
    case blockedRoute = "blockedRoute"
}

enum WebRuntimeMessage: Equatable, Sendable {
    case routeChanged(URL)
    case blockedRoute(url: URL?, rawURL: String?)

    static func parse(name: String, body: Any) -> WebRuntimeMessage? {
        guard let messageName = WebRuntimeMessageName(rawValue: name) else {
            return nil
        }

        let rawURL = extractURLString(from: body)

        switch messageName {
        case .routeChanged:
            guard let rawURL,
                  let url = URL(string: rawURL),
                  let scheme = url.scheme?.lowercased(),
                  scheme == "http" || scheme == "https"
            else {
                return nil
            }
            return .routeChanged(url)

        case .blockedRoute:
            let parsedURL = rawURL.flatMap(URL.init(string:))
            return .blockedRoute(url: parsedURL, rawURL: rawURL)
        }
    }

    private static func extractURLString(from body: Any) -> String? {
        let candidate: String?
        if let dictionary = body as? [String: Any] {
            candidate = dictionary["url"] as? String
        } else if let stringValue = body as? String {
            candidate = stringValue
        } else {
            candidate = nil
        }

        guard let trimmed = candidate?.trimmingCharacters(in: .whitespacesAndNewlines),
              !trimmed.isEmpty
        else {
            return nil
        }
        return trimmed
    }
}

@MainActor
final class WeakScriptMessageHandler: NSObject, WKScriptMessageHandler {
    private(set) weak var target: (any WKScriptMessageHandler)?

    init(target: any WKScriptMessageHandler) {
        self.target = target
        super.init()
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

@MainActor
final class WebRuntimeBridge: NSObject, WKScriptMessageHandler {
    var onMessage: (@MainActor (WebRuntimeMessage) -> Void)?

    private weak var userContentController: WKUserContentController?
    private var registeredNames: [WebRuntimeMessageName] = []

    init(onMessage: (@MainActor (WebRuntimeMessage) -> Void)? = nil) {
        self.onMessage = onMessage
        super.init()
    }

    func attach(to userContentController: WKUserContentController) {
        detach()

        self.userContentController = userContentController
        let weakHandler = WeakScriptMessageHandler(target: self)

        for name in WebRuntimeMessageName.allCases {
            userContentController.removeScriptMessageHandler(forName: name.rawValue)
            userContentController.add(weakHandler, name: name.rawValue)
            registeredNames.append(name)
        }
    }

    func detach() {
        if let userContentController {
            for name in registeredNames {
                userContentController.removeScriptMessageHandler(forName: name.rawValue)
            }
        }
        registeredNames.removeAll()
        userContentController = nil
    }

    func receive(name: String, body: Any) {
        guard let message = WebRuntimeMessage.parse(name: name, body: body) else {
            return
        }
        onMessage?(message)
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        receive(name: message.name, body: message.body)
    }
}

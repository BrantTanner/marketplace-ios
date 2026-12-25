import Foundation
import WebKit

enum WebRuntimeMessageName: String, CaseIterable, Equatable, Sendable {
    case routeChanged = "routeChanged"
    case blockedRoute = "blockedRoute"
    case filtersStateChanged = "filtersStateChanged"
    case openMessenger = "openMessenger"
}

enum WebRuntimeMessage: Equatable, Sendable {
    case routeChanged(URL)
    case blockedRoute(url: URL?, rawURL: String?)
    case filtersStateChanged(Bool)
    case openMessenger(source: String?)

    static func parse(name: String, body: Any) -> WebRuntimeMessage? {
        guard let messageName = WebRuntimeMessageName(rawValue: name) else {
            return nil
        }

        switch messageName {
        case .routeChanged:
            guard let rawURL = extractURLString(from: body),
                  let url = URL(string: rawURL),
                  let scheme = url.scheme?.lowercased(),
                  scheme == "http" || scheme == "https"
            else {
                return nil
            }
            return .routeChanged(url)

        case .blockedRoute:
            let rawURL = extractURLString(from: body)
            let parsedURL = rawURL.flatMap(URL.init(string:))
            return .blockedRoute(url: parsedURL, rawURL: rawURL)

        case .filtersStateChanged:
            guard let isOpen = extractFiltersOpenState(from: body) else {
                return nil
            }
            return .filtersStateChanged(isOpen)

        case .openMessenger:
            return .openMessenger(source: extractSourceString(from: body))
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

    private static func extractSourceString(from body: Any) -> String? {
        let candidate: String?
        if let dictionary = body as? [String: Any] {
            candidate = dictionary["source"] as? String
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

    private static func extractFiltersOpenState(from body: Any) -> Bool? {
        if let boolValue = extractBool(from: body) {
            return boolValue
        }
        if let dictionary = body as? [String: Any] {
            return extractBool(from: dictionary["isOpen"])
        }
        return nil
    }

    private static func extractBool(from value: Any?) -> Bool? {
        guard let value else { return nil }
        if type(of: value) == Bool.self, let boolValue = value as? Bool {
            return boolValue
        }
        if let number = value as? NSNumber,
           CFGetTypeID(number) == CFBooleanGetTypeID()
        {
            return number.boolValue
        }
        return nil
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

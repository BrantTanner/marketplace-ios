import SwiftUI
import UIKit

struct DiagnosticsSheet: View {
    @ObservedObject var store: MarketplaceAppStore

    @MainActor
    private var userAgentBinding: Binding<UserAgentMode> {
        Binding(
            get: { store.userAgentMode },
            set: { store.setUserAgentMode($0) }
        )
    }

    @MainActor
    private var mobileLayoutBinding: Binding<Bool> {
        Binding(
            get: { store.isMobileLayoutEnabled },
            set: { store.setMobileLayoutEnabled($0) }
        )
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("User-Agent", selection: userAgentBinding) {
                        ForEach(UserAgentMode.allCases) { mode in
                            Text(mode.title)
                                .tag(mode)
                        }
                    }
                    .accessibilityIdentifier("diagnostics.userAgentPicker")
                } header: {
                    Text("Browser Identity")
                } footer: {
                    Text("Switching User-Agent saves your preference and reloads the current page immediately.")
                }

                Section {
                    Toggle("Custom Mobile Reflow", isOn: mobileLayoutBinding)
                        .accessibilityIdentifier("diagnostics.mobileLayoutToggle")

                    Button {
                        store.reload()
                    } label: {
                        Label("Reload Current Page", systemImage: "arrow.clockwise")
                    }
                    .accessibilityIdentifier("diagnostics.reloadButton")
                } header: {
                    Text("Mobile Layout")
                } footer: {
                    Text("Temporarily disable custom mobile CSS and JavaScript reflow live on the current page if a Facebook markup change obscures a control.")
                }

                Section {
                    Text(store.displayCurrentURL)
                        .font(.system(.footnote, design: .monospaced))
                        .foregroundStyle(Color(uiColor: .label))
                        .textSelection(.enabled)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.vertical, 2)
                        .accessibilityIdentifier("diagnostics.currentURL")

                    Button {
                        store.copyCurrentURL()
                    } label: {
                        Label(
                            store.didCopyCurrentURL ? "Copied URL" : "Copy URL",
                            systemImage: store.didCopyCurrentURL ? "checkmark.circle.fill" : "doc.on.doc"
                        )
                    }
                    .accessibilityIdentifier("diagnostics.copyURLButton")
                } header: {
                    Text("Current URL")
                }

                Section {
                    Button(role: .destructive) {
                        store.requestClearCookiesAndSignOut()
                    } label: {
                        HStack(spacing: 8) {
                            if store.isClearingSession {
                                ProgressView()
                            } else {
                                Image(systemName: "trash")
                            }
                            Text(store.isClearingSession ? "Clearing Cookies..." : "Clear Cookies & Sign Out")
                        }
                    }
                    .disabled(store.isClearingSession)
                    .accessibilityIdentifier("diagnostics.clearSessionButton")
                } header: {
                    Text("Session")
                } footer: {
                    Text("Clears all persistent Facebook cookies and website data on this device and reloads Marketplace signed out.")
                }
            }
            .navigationTitle("Diagnostics")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("Done") {
                        store.dismissDiagnostics()
                    }
                    .fontWeight(.semibold)
                    .accessibilityIdentifier("diagnostics.doneButton")
                }
            }
            .confirmationDialog(
                "Clear Cookies & Sign Out?",
                isPresented: $store.isClearSessionConfirmationPresented,
                titleVisibility: .visible
            ) {
                Button("Clear Cookies & Sign Out", role: .destructive) {
                    Task {
                        await store.confirmClearCookiesAndSignOut()
                    }
                }
                Button("Cancel", role: .cancel) {
                    store.cancelClearCookiesAndSignOut()
                }
            } message: {
                Text("This will remove all saved Facebook cookies and website data on this iPhone and reload Marketplace from a signed-out state.")
            }
        }
    }
}

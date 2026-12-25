import SwiftUI
import UIKit

struct MarketplaceBottomBar: View {
    let activeTab: MarketplaceTab
    let onSelectTab: (MarketplaceTab) -> Void
    let onBrowseLongPress: (() -> Void)?

    init(
        activeTab: MarketplaceTab,
        onSelectTab: @escaping (MarketplaceTab) -> Void,
        onBrowseLongPress: (() -> Void)? = nil
    ) {
        self.activeTab = activeTab
        self.onSelectTab = onSelectTab
        self.onBrowseLongPress = onBrowseLongPress
    }

    var body: some View {
        VStack(spacing: 0) {
            Divider()

            HStack(spacing: 0) {
                ForEach(MarketplaceTab.allCases) { tab in
                    tabButton(for: tab)
                }
            }
            .padding(.top, 6)
            .padding(.bottom, 4)
        }
        .background(
            Rectangle()
                .fill(.bar)
                .ignoresSafeArea(edges: .bottom)
        )
    }

    @ViewBuilder
    private func tabButton(for tab: MarketplaceTab) -> some View {
        let isSelected = activeTab == tab

        if tab == .browse, let onBrowseLongPress {
            tabLabel(for: tab, isSelected: isSelected)
                .onTapGesture {
                    onSelectTab(tab)
                }
                .onLongPressGesture(minimumDuration: 0.6) {
                    onBrowseLongPress()
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(tab.title)
                .accessibilityAddTraits(isSelected ? [.isButton, .isSelected] : [.isButton])
                .accessibilityAction {
                    onSelectTab(tab)
                }
                .accessibilityIdentifier("marketplace.tab.\(tab.rawValue)")
        } else {
            Button {
                onSelectTab(tab)
            } label: {
                tabLabel(for: tab, isSelected: isSelected)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(tab.title)
            .accessibilityAddTraits(isSelected ? [.isSelected] : [])
            .accessibilityIdentifier("marketplace.tab.\(tab.rawValue)")
        }
    }

    private func tabLabel(for tab: MarketplaceTab, isSelected: Bool) -> some View {
        VStack(spacing: 3) {
            Image(systemName: isSelected ? tab.selectedSystemImage : tab.systemImage)
                .font(.system(size: 20, weight: isSelected ? .semibold : .regular))
                .frame(height: 24)

            Text(tab.title)
                .font(.caption2.weight(isSelected ? .semibold : .medium))
                .lineLimit(1)
        }
        .foregroundStyle(isSelected ? Color.accentColor : Color(uiColor: .secondaryLabel))
        .frame(maxWidth: .infinity, minHeight: 44)
        .contentShape(Rectangle())
    }
}

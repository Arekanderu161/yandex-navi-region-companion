import WidgetKit
import SwiftUI
import ActivityKit

struct RegionLiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RegionActivityAttributes.self) { context in
            // Lock screen / notification banner view
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Image(systemName: "map.fill")
                        .foregroundStyle(.yellow)
                    Text(context.state.currentRegion)
                        .font(.headline)
                    Spacer()
                    if context.state.isTestMode {
                        Text("ТЕСТ")
                            .font(.caption2.bold())
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(.yellow.opacity(0.2), in: Capsule())
                    }
                }
                if let prev = context.state.previousRegion {
                    Text("Въезд из: \(prev)")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            .padding()
            .activityBackgroundTint(Color(red: 0.08, green: 0.12, blue: 0.18))
            .activitySystemActionForegroundColor(.yellow)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label("Область", systemImage: "location.north.fill")
                        .font(.caption2)
                        .foregroundStyle(.yellow)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if context.state.isTestMode {
                        Text("ТЕСТ")
                            .font(.caption2.bold())
                            .foregroundStyle(.yellow)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(context.state.currentRegion)
                            .font(.headline)
                        if let prev = context.state.previousRegion {
                            Text("Предыдущая: \(prev)")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            } compactLeading: {
                Image(systemName: "map.fill")
                    .foregroundStyle(.yellow)
            } compactTrailing: {
                Text(context.state.currentRegion)
                    .font(.caption2.bold())
                    .lineLimit(1)
            } minimal: {
                Image(systemName: "map.fill")
                    .foregroundStyle(.yellow)
            }
        }
    }
}

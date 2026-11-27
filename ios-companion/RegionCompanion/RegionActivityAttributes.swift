import Foundation
import ActivityKit

struct RegionActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var currentRegion: String
        var previousRegion: String?
        var updatedAt: Date
        var isTestMode: Bool
    }

    var tripTitle: String
}

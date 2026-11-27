import Foundation
import CoreLocation

struct RegionInfo: Equatable, Hashable {
    let id: Int
    let name: String
    let nameLatin: String
}

private struct GeoBoundingBox {
    let minLon: Double
    let minLat: Double
    let maxLon: Double
    let maxLat: Double

    func contains(lon: Double, lat: Double) -> Bool {
        lon >= minLon && lon <= maxLon && lat >= minLat && lat <= maxLat
    }
}

private struct IndexedPolygon {
    let rings: [[[Double]]]
    let bbox: GeoBoundingBox
}

private struct IndexedRegion {
    let info: RegionInfo
    let bbox: GeoBoundingBox
    let area: Double
    let polygons: [IndexedPolygon]
}

final class RegionDetector {
    private var regions: [IndexedRegion] = []

    init?(bundle: Bundle = .main, resourceName: String = "russia-regions") {
        guard let url = bundle.url(forResource: resourceName, withExtension: "geojson"),
              let data = try? Data(contentsOf: url),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let features = json["features"] as? [[String: Any]] else {
            return nil
        }

        var indexed: [IndexedRegion] = []
        for (idx, feature) in features.enumerated() {
            guard let geometry = feature["geometry"] as? [String: Any],
                  let type = geometry["type"] as? String else { continue }

            let props = feature["properties"] as? [String: Any] ?? [:]
            let name = props["name"] as? String ?? "Неизвестная область"
            let nameLatin = props["name_latin"] as? String ?? ""
            let id = props["id"] as? Int ?? (idx + 1)

            let rawPolygons: [[[[Double]]]]
            if type == "Polygon", let coords = geometry["coordinates"] as? [[[Double]]] {
                rawPolygons = [coords]
            } else if type == "MultiPolygon", let coords = geometry["coordinates"] as? [[[[Double]]]] {
                rawPolygons = coords
            } else {
                continue
            }

            var minLon = Double.greatestFiniteMagnitude
            var minLat = Double.greatestFiniteMagnitude
            var maxLon = -Double.greatestFiniteMagnitude
            var maxLat = -Double.greatestFiniteMagnitude
            var totalArea = 0.0
            var polyEntries: [IndexedPolygon] = []

            for rings in rawPolygons {
                guard let outer = rings.first, !outer.isEmpty else { continue }
                var pMinLon = Double.greatestFiniteMagnitude
                var pMinLat = Double.greatestFiniteMagnitude
                var pMaxLon = -Double.greatestFiniteMagnitude
                var pMaxLat = -Double.greatestFiniteMagnitude

                for pt in outer where pt.count >= 2 {
                    pMinLon = min(pMinLon, pt[0])
                    pMinLat = min(pMinLat, pt[1])
                    pMaxLon = max(pMaxLon, pt[0])
                    pMaxLat = max(pMaxLat, pt[1])
                }

                minLon = min(minLon, pMinLon)
                minLat = min(minLat, pMinLat)
                maxLon = max(maxLon, pMaxLon)
                maxLat = max(maxLat, pMaxLat)

                var area = Self.ringArea(outer)
                for hole in rings.dropFirst() {
                    area -= Self.ringArea(hole)
                }
                totalArea += max(0, area)

                polyEntries.append(
                    IndexedPolygon(
                        rings: rings,
                        bbox: GeoBoundingBox(minLon: pMinLon, minLat: pMinLat, maxLon: pMaxLon, maxLat: pMaxLat)
                    )
                )
            }

            indexed.append(
                IndexedRegion(
                    info: RegionInfo(id: id, name: name, nameLatin: nameLatin),
                    bbox: GeoBoundingBox(minLon: minLon, minLat: minLat, maxLon: maxLon, maxLat: maxLat),
                    area: totalArea,
                    polygons: polyEntries
                )
            )
        }

        // Smallest regions first (e.g. Moscow before Moscow Oblast)
        self.regions = indexed.sorted { $0.area < $1.area }
    }

    func findRegion(at coordinate: CLLocationCoordinate2D) -> RegionInfo? {
        let lat = coordinate.latitude
        let lon = coordinate.longitude
        guard lat.isFinite, lon.isFinite else { return nil }

        for region in regions {
            guard region.bbox.contains(lon: lon, lat: lat) else { continue }
            for poly in region.polygons {
                guard poly.bbox.contains(lon: lon, lat: lat) else { continue }
                if Self.pointInPolygon(lon: lon, lat: lat, rings: poly.rings) {
                    return region.info
                }
            }
        }
        return nil
    }

    private static func ringArea(_ ring: [[Double]]) -> Double {
        guard ring.count >= 3 else { return 0 }
        var sum = 0.0
        for i in 0..<ring.count {
            let p1 = ring[i]
            let p2 = ring[(i + 1) % ring.count]
            sum += p1[0] * p2[1] - p2[0] * p1[1]
        }
        return abs(sum) * 0.5
    }

    private static func pointInRing(lon: Double, lat: Double, ring: [[Double]]) -> Bool {
        var inside = false
        var j = ring.count - 1
        for i in 0..<ring.count {
            let xi = ring[i][0], yi = ring[i][1]
            let xj = ring[j][0], yj = ring[j][1]
            let denom = (yj - yi) == 0 ? 1e-12 : (yj - yi)
            let intersect = ((yi > lat) != (yj > lat)) && (lon < (xj - xi) * (lat - yi) / denom + xi)
            if intersect { inside.toggle() }
            j = i
        }
        return inside
    }

    private static func pointInPolygon(lon: Double, lat: Double, rings: [[[Double]]]) -> Bool {
        guard let outer = rings.first, pointInRing(lon: lon, lat: lat, ring: outer) else {
            return false
        }
        for hole in rings.dropFirst() {
            if pointInRing(lon: lon, lat: lat, ring: hole) {
                return false
            }
        }
        return true
    }
}

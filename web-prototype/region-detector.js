(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.RegionDetector = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function computeRingArea(ring) {
    if (!ring || ring.length < 3) return 0;
    let sum = 0;
    for (let i = 0; i < ring.length; i++) {
      const p1 = ring[i];
      const p2 = ring[(i + 1) % ring.length];
      sum += p1[0] * p2[1] - p2[0] * p1[1];
    }
    return Math.abs(sum) * 0.5;
  }

  function computePolygonBboxAndArea(rings) {
    let minLon = Infinity;
    let minLat = Infinity;
    let maxLon = -Infinity;
    let maxLat = -Infinity;
    const outer = rings[0] || [];
    for (let i = 0; i < outer.length; i++) {
      const lon = outer[i][0];
      const lat = outer[i][1];
      if (lon < minLon) minLon = lon;
      if (lat < minLat) minLat = lat;
      if (lon > maxLon) maxLon = lon;
      if (lat > maxLat) maxLat = lat;
    }
    let area = computeRingArea(outer);
    for (let r = 1; r < rings.length; r++) {
      area -= computeRingArea(rings[r]);
    }
    return {
      bbox: [minLon, minLat, maxLon, maxLat],
      area: Math.max(0, area)
    };
  }

  function pointInRing(lon, lat, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0];
      const yi = ring[i][1];
      const xj = ring[j][0];
      const yj = ring[j][1];
      const intersect =
        (yi > lat) !== (yj > lat) &&
        lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function pointInPolygonRings(lon, lat, rings) {
    if (!rings || rings.length === 0) return false;
    if (!pointInRing(lon, lat, rings[0])) return false;
    for (let i = 1; i < rings.length; i++) {
      if (pointInRing(lon, lat, rings[i])) return false;
    }
    return true;
  }

  function buildIndex(geojson) {
    if (!geojson || !Array.isArray(geojson.features)) {
      throw new Error('Invalid GeoJSON FeatureCollection');
    }
    const items = [];
    for (let i = 0; i < geojson.features.length; i++) {
      const feature = geojson.features[i];
      const props = feature.properties || {};
      const geom = feature.geometry;
      if (!geom) continue;
      const polygons =
        geom.type === 'Polygon'
          ? [geom.coordinates]
          : geom.type === 'MultiPolygon'
          ? geom.coordinates
          : [];
      if (polygons.length === 0) continue;

      let minLon = Infinity;
      let minLat = Infinity;
      let maxLon = -Infinity;
      let maxLat = -Infinity;
      let totalArea = 0;
      const polyEntries = [];

      for (let p = 0; p < polygons.length; p++) {
        const rings = polygons[p];
        const info = computePolygonBboxAndArea(rings);
        if (info.bbox[0] < minLon) minLon = info.bbox[0];
        if (info.bbox[1] < minLat) minLat = info.bbox[1];
        if (info.bbox[2] > maxLon) maxLon = info.bbox[2];
        if (info.bbox[3] > maxLat) maxLat = info.bbox[3];
        totalArea += info.area;
        polyEntries.push({ rings: rings, bbox: info.bbox });
      }

      items.push({
        id: props.id || i + 1,
        name: props.name || 'Неизвестная область',
        nameLatin: props.name_latin || '',
        bbox: [minLon, minLat, maxLon, maxLat],
        area: totalArea,
        polygons: polyEntries
      });
    }

    // Check smallest-area regions first (e.g., Moscow before Moscow Oblast)
    items.sort(function (a, b) {
      return a.area - b.area;
    });
    return items;
  }

  function findRegionAtPoint(index, lat, lon) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    for (let i = 0; i < index.length; i++) {
      const region = index[i];
      const b = region.bbox;
      if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) {
        continue;
      }
      for (let p = 0; p < region.polygons.length; p++) {
        const poly = region.polygons[p];
        const pb = poly.bbox;
        if (lon < pb[0] || lon > pb[2] || lat < pb[1] || lat > pb[3]) {
          continue;
        }
        if (pointInPolygonRings(lon, lat, poly.rings)) {
          return {
            id: region.id,
            name: region.name,
            nameLatin: region.nameLatin
          };
        }
      }
    }
    return null;
  }

  function createTripTracker(index, options) {
    const confirmSamples = Math.max(1, (options && options.confirmSamples) || 2);
    let currentRegion = null;
    let previousRegion = null;
    let candidateName = null;
    let candidateCount = 0;

    return {
      reset: function () {
        currentRegion = null;
        previousRegion = null;
        candidateName = null;
        candidateCount = 0;
      },
      getState: function () {
        return {
          currentRegion: currentRegion,
          previousRegion: previousRegion
        };
      },
      update: function (lat, lon, immediate) {
        const detected = findRegionAtPoint(index, lat, lon);
        if (!detected) {
          return {
            detected: null,
            currentRegion: currentRegion,
            previousRegion: previousRegion,
            changed: false
          };
        }

        if (!currentRegion || immediate) {
          const changed = !currentRegion || currentRegion.name !== detected.name;
          if (changed && currentRegion) {
            previousRegion = currentRegion;
          }
          currentRegion = detected;
          candidateName = null;
          candidateCount = 0;
          return {
            detected: detected,
            currentRegion: currentRegion,
            previousRegion: previousRegion,
            changed: changed
          };
        }

        if (detected.name === currentRegion.name) {
          candidateName = null;
          candidateCount = 0;
          return {
            detected: detected,
            currentRegion: currentRegion,
            previousRegion: previousRegion,
            changed: false
          };
        }

        if (candidateName === detected.name) {
          candidateCount += 1;
        } else {
          candidateName = detected.name;
          candidateCount = 1;
        }

        if (candidateCount >= confirmSamples) {
          previousRegion = currentRegion;
          currentRegion = detected;
          candidateName = null;
          candidateCount = 0;
          return {
            detected: detected,
            currentRegion: currentRegion,
            previousRegion: previousRegion,
            changed: true
          };
        }

        return {
          detected: detected,
          currentRegion: currentRegion,
          previousRegion: previousRegion,
          changed: false,
          pendingRegion: detected
        };
      }
    };
  }

  return {
    buildIndex: buildIndex,
    findRegionAtPoint: findRegionAtPoint,
    createTripTracker: createTripTracker
  };
}));

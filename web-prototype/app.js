(() => {
  'use strict';

  const geojson = window.RUSSIA_REGIONS_GEOJSON;
  const statusEl = document.getElementById('engine-status');
  const canvas = document.getElementById('map-canvas');
  const ctx = canvas.getContext('2d');

  if (!geojson || !window.RegionDetector) {
    statusEl.textContent = 'Ошибка: GeoJSON или RegionDetector не загружены';
    return;
  }

  const index = window.RegionDetector.buildIndex(geojson);
  const tracker = window.RegionDetector.createTripTracker(index, { confirmSamples: 2 });
  statusEl.textContent = `Готово · ${index.length} субъектов РФ (офлайн)`;

  const ROUTES = {
    m11: {
      name: 'М-11 Нева (Москва → СПб)',
      points: [
        { lat: 55.752, lon: 37.617, road: 'Москва, старт маршрута' },
        { lat: 55.880, lon: 37.450, road: 'МКАД / выезд на М-11' },
        { lat: 55.940, lon: 37.380, road: 'Молжаниновский (Москва), М-11' },
        { lat: 56.180, lon: 37.020, road: 'Солнечногорск, М-11' },
        { lat: 56.330, lon: 36.730, road: 'Клин, М-11' },
        { lat: 56.580, lon: 36.450, road: 'Граница МО / Тверская обл.' },
        { lat: 56.858, lon: 35.917, road: 'Обход Твери, М-11' },
        { lat: 57.320, lon: 34.780, road: 'Торжок — Вышний Волочёк' },
        { lat: 57.820, lon: 33.750, road: 'Бологое / граница Новгородской' },
        { lat: 58.250, lon: 32.500, road: 'Окуловка, М-11' },
        { lat: 58.522, lon: 31.269, road: 'Великий Новгород, М-11' },
        { lat: 59.120, lon: 31.050, road: 'Чудово / граница Ленобласти' },
        { lat: 59.540, lon: 30.880, road: 'Тосно, М-11' },
        { lat: 59.820, lon: 30.450, road: 'Шушары / въезд в СПб' },
        { lat: 59.934, lon: 30.335, road: 'Санкт-Петербург, финиш' }
      ]
    },
    m4: {
      name: 'М-4 Дон (Ростов → Сочи)',
      points: [
        { lat: 47.235, lon: 39.701, road: 'Ростов-на-Дону, старт' },
        { lat: 46.850, lon: 39.650, road: 'Азовский район, М-4' },
        { lat: 46.280, lon: 39.880, road: 'Кущёвская, М-4' },
        { lat: 45.650, lon: 39.420, road: 'Кореновск, М-4' },
        { lat: 45.035, lon: 38.975, road: 'Краснодар, объезд' },
        { lat: 44.820, lon: 39.180, road: 'Адыгейск / граница Адыгеи' },
        { lat: 44.630, lon: 39.130, road: 'Горячий Ключ, М-4' },
        { lat: 44.100, lon: 39.070, road: 'Туапсе, А-147' },
        { lat: 43.585, lon: 39.723, road: 'Сочи, финиш' }
      ]
    },
    m12: {
      name: 'М-12 Восток (Казань → Москва)',
      points: [
        { lat: 55.796, lon: 49.106, road: 'Казань, старт' },
        { lat: 55.520, lon: 47.480, road: 'Чувашия, М-12' },
        { lat: 55.530, lon: 44.300, road: 'Арзамас, Нижегородская обл.' },
        { lat: 55.900, lon: 41.800, road: 'Муром / Владимирская обл.' },
        { lat: 56.080, lon: 40.380, road: 'Владимир, М-12' },
        { lat: 55.820, lon: 38.450, road: 'Ногинск, Московская обл.' },
        { lat: 55.752, lon: 37.617, road: 'Москва, финиш' }
      ]
    }
  };

  function densifyRoute(routePoints, stepsPerSegment) {
    const out = [];
    for (let i = 0; i < routePoints.length - 1; i++) {
      const a = routePoints[i];
      const b = routePoints[i + 1];
      for (let s = 0; s < stepsPerSegment; s++) {
        const t = s / stepsPerSegment;
        out.push({
          lat: a.lat + (b.lat - a.lat) * t,
          lon: a.lon + (b.lon - a.lon) * t,
          road: t < 0.5 ? a.road : b.road
        });
      }
    }
    out.push(routePoints[routePoints.length - 1]);
    return out;
  }

  let activeRouteKey = 'm11';
  let samples = densifyRoute(ROUTES[activeRouteKey].points, 8);
  let sampleIdx = 0;
  let manualPoint = null;
  let isPlaying = false;
  let timerId = null;
  let bannerTimeout = null;
  let logs = [];
  let viewBounds = computeRouteBounds(samples);

  const routeSelect = document.getElementById('route-select');
  const playBtn = document.getElementById('play-btn');
  const stepBtn = document.getElementById('step-btn');
  const resetBtn = document.getElementById('reset-btn');
  const speedSelect = document.getElementById('speed-select');
  const hysteresisToggle = document.getElementById('hysteresis-toggle');
  const scrubber = document.getElementById('route-scrubber');
  const telemetryEl = document.getElementById('telemetry-readout');
  const diRegionEl = document.getElementById('di-region-name');
  const hudRegionEl = document.getElementById('hud-region-name');
  const hudRoadEl = document.getElementById('hud-road');
  const hudDistEl = document.getElementById('hud-dist');
  const statusPanelTextEl = document.getElementById('status-panel-text');
  const bannerEl = document.getElementById('boundary-banner');
  const bannerSubEl = document.getElementById('banner-sub');
  const perfEl = document.getElementById('perf-readout');
  const logListEl = document.getElementById('crossing-log');

  function computeRouteBounds(pts) {
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const p of pts) {
      if (p.lon < minLon) minLon = p.lon;
      if (p.lon > maxLon) maxLon = p.lon;
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
    }
    const padLon = Math.max(1.8, (maxLon - minLon) * 0.25);
    const padLat = Math.max(1.2, (maxLat - minLat) * 0.25);
    return {
      minLon: minLon - padLon,
      maxLon: maxLon + padLon,
      minLat: minLat - padLat,
      maxLat: maxLat + padLat
    };
  }

  function project(lon, lat) {
    const w = canvas.width;
    const h = canvas.height;
    const x = ((lon - viewBounds.minLon) / (viewBounds.maxLon - viewBounds.minLon)) * w;
    const y = h - ((lat - viewBounds.minLat) / (viewBounds.maxLat - viewBounds.minLat)) * h;
    return [x, y];
  }

  function unproject(x, y) {
    const w = canvas.width;
    const h = canvas.height;
    const lon = viewBounds.minLon + (x / w) * (viewBounds.maxLon - viewBounds.minLon);
    const lat = viewBounds.minLat + ((h - y) / h) * (viewBounds.maxLat - viewBounds.minLat);
    return { lat, lon };
  }

  function drawMap(currentRegionName, carPoint) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#09111b';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (const region of index) {
      const b = region.bbox;
      if (
        b[2] < viewBounds.minLon ||
        b[0] > viewBounds.maxLon ||
        b[3] < viewBounds.minLat ||
        b[1] > viewBounds.maxLat
      ) {
        continue;
      }

      const isCurrent = region.name === currentRegionName;
      ctx.fillStyle = isCurrent ? 'rgba(255, 204, 0, 0.22)' : '#142233';
      ctx.strokeStyle = isCurrent ? '#ffcc00' : '#2a415d';
      ctx.lineWidth = isCurrent ? 2 : 1;

      for (const poly of region.polygons) {
        ctx.beginPath();
        for (let r = 0; r < poly.rings.length; r++) {
          const ring = poly.rings[r];
          for (let i = 0; i < ring.length; i++) {
            const [x, y] = project(ring[i][0], ring[i][1]);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
        }
        ctx.fill('evenodd');
        ctx.stroke();
      }
    }

    // Route polyline
    ctx.beginPath();
    for (let i = 0; i < samples.length; i++) {
      const [x, y] = project(samples[i].lon, samples[i].lat);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#3ea1ff';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Car marker
    if (carPoint) {
      const [cx, cy] = project(carPoint.lon, carPoint.lat);
      ctx.beginPath();
      ctx.arc(cx, cy, 11, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 204, 0, 0.28)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#ffcc00';
      ctx.fill();
      ctx.strokeStyle = '#09111b';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function showBoundaryBanner(prevName, nextName) {
    bannerEl.hidden = false;
    bannerSubEl.textContent = prevName ? `${prevName} → ${nextName}` : `Регион: ${nextName}`;
    clearTimeout(bannerTimeout);
    bannerTimeout = setTimeout(() => {
      bannerEl.hidden = true;
    }, 3500);
  }

  function appendLog(text) {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    logs.unshift({ time: `${hh}:${mm}:${ss}`, text });
    logListEl.replaceChildren();
    for (const item of logs.slice(0, 30)) {
      const li = document.createElement('li');
      const t = document.createElement('strong');
      t.textContent = `[${item.time}] `;
      li.append(t, document.createTextNode(item.text));
      logListEl.appendChild(li);
    }
  }

  function evaluatePoint(point, immediate) {
    const t0 = performance.now();
    const useImmediate = immediate || !hysteresisToggle.checked;
    const res = tracker.update(point.lat, point.lon, useImmediate);
    const dt = (performance.now() - t0).toFixed(2);
    perfEl.textContent = `Поиск: ${dt} мс`;

    const regionName = res.currentRegion ? res.currentRegion.name : 'Вне полигона РФ';
    diRegionEl.textContent = regionName;
    hudRegionEl.textContent = regionName;
    hudRoadEl.textContent = point.road || 'Произвольная точка на карте';
    statusPanelTextEl.textContent = `${point.road || 'Свободная точка'} · ${regionName}`;

    const pct = samples.length > 1 ? Math.round((sampleIdx / (samples.length - 1)) * 100) : 0;
    scrubber.value = String(sampleIdx);
    hudDistEl.textContent = manualPoint ? 'Ручная проверка точки' : `Прогресс маршрута: ${pct}%`;
    telemetryEl.textContent = `${point.lat.toFixed(4)}, ${point.lon.toFixed(4)} · ${pct}%`;

    if (res.changed && res.currentRegion) {
      const prev = res.previousRegion ? res.previousRegion.name : null;
      showBoundaryBanner(prev, res.currentRegion.name);
      appendLog(
        prev
          ? `Граница пройдена: ${prev} → ${res.currentRegion.name} (${point.lat.toFixed(3)}, ${point.lon.toFixed(3)})`
          : `Старт поездки: ${res.currentRegion.name}`
      );
    }

    drawMap(regionName, point);
  }

  function stopPlayback() {
    isPlaying = false;
    clearInterval(timerId);
    timerId = null;
    playBtn.textContent = '▶ Старт поездки';
  }

  function startPlayback() {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    manualPoint = null;
    if (sampleIdx >= samples.length - 1) {
      resetTrip();
    }
    isPlaying = true;
    playBtn.textContent = '⏸ Пауза';
    const intervalMs = Math.max(80, Math.round(700 / Number(speedSelect.value || 4)));
    timerId = setInterval(() => {
      if (sampleIdx >= samples.length - 1) {
        stopPlayback();
        return;
      }
      sampleIdx += 1;
      evaluatePoint(samples[sampleIdx], false);
    }, intervalMs);
  }

  function resetTrip() {
    stopPlayback();
    sampleIdx = 0;
    manualPoint = null;
    logs = [];
    bannerEl.hidden = true;
    tracker.reset();
    evaluatePoint(samples[0], true);
  }

  routeSelect.addEventListener('change', () => {
    activeRouteKey = routeSelect.value;
    samples = densifyRoute(ROUTES[activeRouteKey].points, 8);
    scrubber.max = String(samples.length - 1);
    viewBounds = computeRouteBounds(samples);
    resetTrip();
  });

  playBtn.addEventListener('click', startPlayback);

  stepBtn.addEventListener('click', () => {
    stopPlayback();
    manualPoint = null;
    if (sampleIdx < samples.length - 1) {
      sampleIdx += 1;
      evaluatePoint(samples[sampleIdx], false);
    }
  });

  resetBtn.addEventListener('click', resetTrip);

  speedSelect.addEventListener('change', () => {
    if (isPlaying) {
      stopPlayback();
      startPlayback();
    }
  });

  scrubber.addEventListener('input', () => {
    stopPlayback();
    manualPoint = null;
    sampleIdx = Number(scrubber.value);
    evaluatePoint(samples[sampleIdx], true);
  });

  canvas.addEventListener('click', (e) => {
    stopPlayback();
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const coords = unproject(x, y);
    manualPoint = {
      lat: coords.lat,
      lon: coords.lon,
      road: 'Клик по карте (ручной тест)'
    };
    evaluatePoint(manualPoint, true);
  });

  scrubber.max = String(samples.length - 1);
  resetTrip();
})();

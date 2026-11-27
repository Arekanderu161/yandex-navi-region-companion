# Спецификация фичи «Текущая область в поездке» (RE-анализ `ru.yandex.yandexnavi 31.7.1`)

## 1. Цель анализа

Выяснить, как Яндекс.Навигатор устроен внутри в части экрана поездки (HUD) и определения административной области (субъекта РФ), и спроектировать оригинальную реализацию фичи для тестового режима и последующего использования вместе с Яндекс.Навигатором на iPhone.

## 2. Подтверждённые факты из `base.apk` (REA + `jadx-headless-mcp 0.7.1`)

Целевой артефакт: `ru.yandex.yandexnavi`, версия `31.7.1` (`versionCode: 739745010`), `184 131` классов, `16 008` ресурсов.

### А. Экран ведения по маршруту (HUD) и модель позиции
- `com.yandex.navikit.guidance.Guidance`:
  - `getLocation()` возвращает `com.yandex.navikit.location.ClassifiedLocation`.
  - В `ClassifiedLocation` только 3 поля: `location` (`com.yandex.mapkit.location.Location`), `locationClass` (`LocationClass`), `needCameraJump` (`NeedCameraJump`). Поля региона/области нет.
- `com.yandex.navikit.guidance.GuidanceListener`:
  - Основные коллбэки обновления движения: `onLocationUpdated()`, `onRoutePositionUpdated()`.
- `com.yandex.navikit.ui.guidance.StatusPanel` и `StatusPanelPresenter`:
  - `StatusPanel` содержит только `setTextContent(String text, String boldText)`, `setCurrentLanesContent(List<LaneItem>)`, `setScreenSaverModeEnabled(boolean)`.
  - `ru.yandex.yandexnavi.ui.guidance.StatusPanelImpl.setTextContent(String text, String boldText)` скрывает полосы и передаёт `text` и `boldText` в `StatusPanelTextViewImpl.setTextContent`, который стилизует `boldText` через `StyleSpan(1)`.
- `com.yandex.navikit.ui.guidance.background_guidance_panel.BackgroundGuidancePanelData`:
  - Содержит данные манёвров, полос, камер, светофоров, ETA и промежуточных точек, но не содержит поля субъекта/области.

### Б. Встроенные механизмы определения области в MapKit
1. **Офлайн-индекс регионов (`com.yandex.mapkit.offline_cache`):**
   - `OfflineCacheManager.requestRegionsAtPoint(Point, RegionsAtPointListener)` возвращает `List<Integer>` ID регионов в `RegionsAtPointListener.onRegions(List<Integer>)`.
   - `OfflineCacheManager.regions()` возвращает `List<Region>`, где у `com.yandex.mapkit.offline_cache.Region` есть `id`, `name`, `country`, `parentId`, `center`, `size`, `releaseTime`.
   - Используется в экранах скачивания офлайн-карт (`OfflineCacheServiceImpl`, `OnboardingNavigateToOfflineCacheEpic`), но не выводится на `StatusPanel`.
2. **Топонимы геокодера (`com.yandex.mapkit.search`):**
   - `Address.Component.Kind` выделяет уровни административного деления, включая `COUNTRY`, `REGION`, **`PROVINCE`** (область / край / республика), `AREA`, `LOCALITY`, `DISTRICT`, `STREET`.

### В. Неподтверждённые детали (явно отмечено)
- Точная внутренняя логика формирования строк `text`/`boldText` в C++ презентере `StatusPanelPresenter` (находится в нативной библиотеке внутри `split_config.arm64_v8a.apk`, в Ghidra не вскрывалась).
- Рантайм-поведение Android-приложения (анализ проводился только статически).
- Конкретные Swift/ObjC-символы iOS-сборки Яндекс.Навигатора (`.ipa` не анализировался; модификация подписанного приложения на iOS без джейлбрейка невозможна).

---

## 3. Архитектура оригинальной реализации

Повторяем идею `OfflineCacheManager.requestRegionsAtPoint` на открытых данных, не требующих интернета и API-ключей:

1. **Офлайн-база границ:** локальный `russia-regions.geojson` (полигоны и мультиполигоны субъектов РФ).
2. **Быстрый поиск субъекта по `(lat, lon)`:**
   - предрасчёт `bbox` (minLon, minLat, maxLon, maxLat) и приближённой площади для каждого субъекта;
   - отсев по `bbox` → точный алгоритм **Ray Casting (Point-in-Polygon)** с поддержкой `Polygon`, `MultiPolygon` и внутренних колец (дыр);
   - если точка попадает сразу в два перекрывающихся полигона (например, Москва внутри Московской области или Адыгея внутри Краснодарского края при отсутствии вырезанной дыры в геометрии), выбирается субъект **с наименьшей площадью** — это гарантирует точное отличие Москвы от Подмосковья, Санкт-Петербурга от Ленобласти и Адыгеи от Краснодарского края.
3. **Защита от дребезга на границе (гистерезис):**
   - смена области подтверждается после `2` последовательных измерений внутри нового субъекта (настраивается; при ручном клике по карте в тестовом режиме срабатывает мгновенно).
4. **Интеграция с iPhone во время поездки:**
   - Приложение-компаньон на базе `CoreLocation` + **ActivityKit (Live Activity / Dynamic Island)** + локальные уведомления `UNUserNotificationCenter` при пересечении границы. Работает параллельно с открытым Яндекс.Навигатором.

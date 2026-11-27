# iOS Region Companion (Swift + Dynamic Island)

Лёгкое приложение-компаньон для iPhone, которое работает **параллельно с Яндекс.Навигатором** без джейлбрейка и вмешательства в `.ipa`:
- постоянно показывает текущую область (субъект РФ) в **Dynamic Island** и на экране блокировки (через `ActivityKit`);
- отправляет локальное уведомление при пересечении границы («Вы въехали в Тверскую область»);
- работает **полностью офлайн** по локальному файлу [`russia-regions.geojson`](../shared/data/russia-regions.geojson);
- включает встроенный **Тестовый режим** (симуляция трассы М-11 прямо на iPhone без выезда на дорогу).

## Как собрать на iPhone (в Xcode на macOS или через облачный CI)

1. Создайте в Xcode проект **iOS App** (`RegionCompanion`, минимальная версия **iOS 16.2+**, SwiftUI).
2. Добавьте таргет **Widget Extension** (включите галочку **Include Live Activity** → `RegionWidgetExtension`).
3. Добавьте в оба таргета (App + WidgetExtension) файл `RegionActivityAttributes.swift`.
4. Добавьте в основной таргет `RegionCompanion`:
   - `RegionDetector.swift`
   - `TripLocationManager.swift`
   - `ContentView.swift`
   - файл `../shared/data/russia-regions.geojson` (отметьте *Copy items if needed* и добавьте в *Target Membership: RegionCompanion*).
5. Замените код виджета в `RegionWidgetExtension` на `RegionLiveActivityWidget.swift`.
6. В `Info.plist` основного таргета добавьте:
   - `NSSupportsLiveActivities` = `YES`
   - `NSLocationWhenInUseUsageDescription` = `"Для отображения текущей области во время поездки"`
   - `NSLocationAlwaysAndWhenInUseUsageDescription` = `"Для обновления области в Dynamic Island поверх Яндекс.Навигатора"`
7. Вкладка **Signing & Capabilities** основного таргета:
   - включите **Background Modes** → `Location updates`.

## Как пользоваться в поездке

1. Откройте **RegionCompanion** → нажмите **«Начать поездку»** (или **«Тестовый режим (М-11)»** для проверки дома).
2. Сверните приложение и откройте **Яндекс.Навигатор**.
3. Текущая область всегда видна вверху в **Dynamic Island**, а при въезде в новый субъект РФ приходит уведомление.

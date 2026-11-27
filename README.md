# YandexNavi Region Companion — Тестовый прототип и iOS-компаньон

Проект реализует фичу **отображения текущей области (субъекта РФ) во время поездки** — как дополнение к Яндекс.Навигатору, на основе статического реверс-анализа официального Android APK `ru.yandex.yandexnavi` (`31.7.1`).

## Почему сделано именно так

1. Статический анализ `base.apk` через REA (`jadx-headless-mcp 0.7.1`) показал, что в модели текущей позиции поездки (`ClassifiedLocation`, `BackgroundGuidancePanelData`) отсутствует поле текущей области, а плашка HUD (`StatusPanel` / `StatusPanelImpl`) только выводит готовую строку, сформированную в нативном презентере.
2. Внутри самого MapKit определение региона реализовано отдельно через `OfflineCacheManager.requestRegionsAtPoint` (офлайн) и `Address.Component.Kind.PROVINCE` (геокодер).
3. На обычном iPhone без джейлбрейка нельзя модифицировать подписанный `.ipa` Яндекс.Навигатора. Поэтому рабочее решение для iPhone — **приложение-компаньон с Live Activity (Dynamic Island) и баннерами пересечения границ**, работающее параллельно с Навигатором полностью **офлайн** по локальному GeoJSON.

## Структура проекта

- [`docs/yandexnavi-re-spec.md`](docs/yandexnavi-re-spec.md) — полная спецификация на основе подтверждённых фактов из `ru.yandex.yandexnavi 31.7.1`.
- [`shared/data/russia-regions.geojson`](shared/data/russia-regions.geojson) — локальная офлайн-база полигонов границ субъектов РФ.
- [`web-prototype/`](web-prototype/index.html) — **Шаг 1**: интерактивный тестовый веб-прототип с офлайн-картой, симулятором поездки по трассам (М-11, М-4, М-12), превью HUD Яндекс.Навигатора и iPhone Dynamic Island.
- [`ios-companion/`](ios-companion/README.md) — **Шаг 2**: каркас нативного iOS-приложения (Swift + CoreLocation + ActivityKit / Dynamic Island + встроенный тестовый режим).

## Быстрый старт (Тестовый веб-прототип)

1. Откройте [`web-prototype/index.html`](web-prototype/index.html) двойным кликом в любом браузере (сервер и интернет не нужны).
2. Выберите тестовый маршрут (например, **М-11: Москва → Санкт-Петербург**) и нажмите **«Старт»** — либо кликните в любую точку карты для ручной проверки.
3. Наблюдайте, как меняются:
   - плашка текущей области в HUD Яндекс.Навигатора;
   - **Dynamic Island** iPhone и верхний баннер «Въезд в новую область»;
   - журнал пересечённых границ.

## Автотесты логики определения региона

```powershell
node --test web-prototype/tests/region-detector.test.mjs
```

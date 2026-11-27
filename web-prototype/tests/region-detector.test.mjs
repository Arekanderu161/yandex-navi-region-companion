import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import detector from '../region-detector.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const geojsonPath = path.resolve(__dirname, '../../shared/data/russia-regions.geojson');
const geojson = JSON.parse(fs.readFileSync(geojsonPath, 'utf8'));
const index = detector.buildIndex(geojson);

test('определяет ключевые субъекты РФ и анклавы (Москва vs МО, СПб vs ЛО)', () => {
  const cases = [
    ['Москва (Кремль)', 55.752, 37.617, 'Москва'],
    ['Московская область (Одинцово)', 55.68, 37.27, 'Московская область'],
    ['Московская область (Солнечногорск / М-11)', 56.18, 36.98, 'Московская область'],
    ['Московская область (Клин)', 56.33, 36.73, 'Московская область'],
    ['Тверская область (Тверь)', 56.858, 35.917, 'Тверская область'],
    ['Новгородская область (Великий Новгород)', 58.522, 31.269, 'Новгородская область'],
    ['Ленинградская область (Тосно)', 59.54, 30.88, 'Ленинградская область'],
    ['Санкт-Петербург (центр)', 59.934, 30.335, 'Санкт-Петербург'],
    ['Ростовская область (Ростов-на-Дону)', 47.235, 39.701, 'Ростовская область'],
    ['Краснодарский край (Краснодар)', 45.035, 38.975, 'Краснодарский край'],
    ['Адыгея (Майкоп)', 44.609, 40.100, 'Адыгея'],
    ['Татарстан (Казань)', 55.796, 49.106, 'Татарстан']
  ];

  for (const [label, lat, lon, expected] of cases) {
    const found = detector.findRegionAtPoint(index, lat, lon);
    assert.ok(found, `${label}: ожидался регион ${expected}, получено null`);
    assert.equal(found.name, expected, `${label}`);
  }
});

test('возвращает null для невалидных координат и точки в океане', () => {
  assert.equal(detector.findRegionAtPoint(index, NaN, 37.6), null);
  assert.equal(detector.findRegionAtPoint(index, 0, 0), null);
});

test('гистерезис предотвращает ложное переключение от одиночного выброса GPS', () => {
  const tracker = detector.createTripTracker(index, { confirmSamples: 2 });

  // Первая точка — инициализация в Москве
  const r1 = tracker.update(55.752, 37.617);
  assert.equal(r1.currentRegion.name, 'Москва');
  assert.equal(r1.changed, true);

  // Одиночный выброс в Московскую область не меняет текущую область сразу
  const r2 = tracker.update(56.33, 36.73);
  assert.equal(r2.currentRegion.name, 'Москва');
  assert.equal(r2.changed, false);
  assert.equal(r2.pendingRegion.name, 'Московская область');

  // Возврат в Москву сбрасывает кандидата
  const r3 = tracker.update(55.752, 37.617);
  assert.equal(r3.currentRegion.name, 'Москва');
  assert.equal(r3.changed, false);

  // Две последовательные точки в Тверской области подтверждают пересечение границы
  const r4 = tracker.update(56.858, 35.917);
  assert.equal(r4.changed, false);
  const r5 = tracker.update(56.86, 35.91);
  assert.equal(r5.changed, true);
  assert.equal(r5.previousRegion.name, 'Москва');
  assert.equal(r5.currentRegion.name, 'Тверская область');
});

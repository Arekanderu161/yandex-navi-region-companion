import Foundation
import CoreLocation
import UserNotifications
import ActivityKit

@MainActor
final class TripLocationManager: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published var isTracking = false
    @Published var isTestMode = false
    @Published var currentRegionName = "Не определена"
    @Published var previousRegionName: String?
    @Published var history: [String] = []
    @Published var statusNote = "Готов к старту"

    private let locationManager = CLLocationManager()
    private let detector = RegionDetector()
    private var activity: Activity<RegionActivityAttributes>?

    // Hysteresis: require 2 consecutive points in a new region before switching
    private var candidateName: String?
    private var candidateCount = 0
    private var testTimer: Timer?
    private var testIndex = 0

    private let testM11Route: [CLLocationCoordinate2D] = [
        CLLocationCoordinate2D(latitude: 55.752, longitude: 37.617), // Москва
        CLLocationCoordinate2D(latitude: 55.940, longitude: 37.380), // МО (Химки)
        CLLocationCoordinate2D(latitude: 56.330, longitude: 36.730), // МО (Клин)
        CLLocationCoordinate2D(latitude: 56.858, longitude: 35.917), // Тверская область
        CLLocationCoordinate2D(latitude: 57.320, longitude: 34.780), // Тверская область
        CLLocationCoordinate2D(latitude: 58.522, longitude: 31.269), // Новгородская область
        CLLocationCoordinate2D(latitude: 58.600, longitude: 31.200), // Новгородская область
        CLLocationCoordinate2D(latitude: 59.540, longitude: 30.880), // Ленинградская область
        CLLocationCoordinate2D(latitude: 59.600, longitude: 30.800), // Ленинградская область
        CLLocationCoordinate2D(latitude: 59.934, longitude: 30.335)  // Санкт-Петербург
    ]

    override init() {
        super.init()
        locationManager.delegate = self
        locationManager.desiredAccuracy = kCLLocationAccuracyHundredMeters
        locationManager.distanceFilter = 300
        locationManager.allowsBackgroundLocationUpdates = true
        locationManager.pausesLocationUpdatesAutomatically = false
    }

    func startTrip(testMode: Bool) {
        stopTrip()
        isTestMode = testMode
        isTracking = true
        history.removeAll()
        candidateName = nil
        candidateCount = 0

        requestNotificationPermission()
        startLiveActivity(initialRegion: "Определение…", testMode: testMode)

        if testMode {
            statusNote = "Тестовый режим М-11 запущен"
            startTestSimulation()
        } else {
            statusNote = "Ожидание GPS…"
            locationManager.requestAlwaysAuthorization()
            locationManager.startUpdatingLocation()
        }
    }

    func stopTrip() {
        testTimer?.invalidate()
        testTimer = nil
        locationManager.stopUpdatingLocation()
        isTracking = false
        statusNote = "Поездка остановлена"

        Task {
            await activity?.end(nil, dismissalPolicy: .immediate)
            activity = nil
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let loc = locations.last else { return }
        Task { @MainActor in
            self.processCoordinate(loc.coordinate, immediate: false)
        }
    }

    private func startTestSimulation() {
        testIndex = 0
        processCoordinate(testM11Route[0], immediate: true)
        testTimer = Timer.scheduledTimer(withTimeInterval: 2.0, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                self.testIndex += 1
                if self.testIndex >= self.testM11Route.count {
                    self.statusNote = "Тестовый маршрут завершён"
                    self.testTimer?.invalidate()
                    return
                }
                self.processCoordinate(self.testM11Route[self.testIndex], immediate: false)
            }
        }
    }

    private func processCoordinate(_ coordinate: CLLocationCoordinate2D, immediate: Bool) {
        guard let detector, let found = detector.findRegion(at: coordinate) else {
            statusNote = "Точка вне полигонов GeoJSON"
            return
        }

        if currentRegionName == "Не определена" || immediate {
            applyRegionChange(to: found.name)
            return
        }

        if found.name == currentRegionName {
            candidateName = nil
            candidateCount = 0
            return
        }

        if candidateName == found.name {
            candidateCount += 1
        } else {
            candidateName = found.name
            candidateCount = 1
        }

        if candidateCount >= 2 {
            applyRegionChange(to: found.name)
        }
    }

    private func applyRegionChange(to newName: String) {
        let prev = currentRegionName == "Не определена" ? nil : currentRegionName
        previousRegionName = prev
        currentRegionName = newName
        candidateName = nil
        candidateCount = 0

        let formatter = DateFormatter()
        formatter.dateFormat = "HH:mm:ss"
        let stamp = formatter.string(from: Date())
        let entry = prev != nil ? "[\(stamp)] \(prev!) → \(newName)" : "[\(stamp)] Старт: \(newName)"
        history.insert(entry, at: 0)
        statusNote = "Область: \(newName)"

        updateLiveActivity()
        if prev != nil {
            sendBoundaryNotification(from: prev!, to: newName)
        }
    }

    private func startLiveActivity(initialRegion: String, testMode: Bool) {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        let attributes = RegionActivityAttributes(tripTitle: "Поездка с Навигатором")
        let state = RegionActivityAttributes.ContentState(
            currentRegion: initialRegion,
            previousRegion: nil,
            updatedAt: Date(),
            isTestMode: testMode
        )
        let content = ActivityContent(state: state, staleDate: nil)
        activity = try? Activity.request(attributes: attributes, content: content, pushType: nil)
    }

    private func updateLiveActivity() {
        let state = RegionActivityAttributes.ContentState(
            currentRegion: currentRegionName,
            previousRegion: previousRegionName,
            updatedAt: Date(),
            isTestMode: isTestMode
        )
        Task {
            await activity?.update(ActivityContent(state: state, staleDate: nil))
        }
    }

    private func requestNotificationPermission() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    private func sendBoundaryNotification(from prev: String, to next: String) {
        let content = UNMutableNotificationContent()
        content.title = "Въезд в новую область"
        content.body = "\(prev) → \(next)"
        content.sound = .default
        let req = UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)
        UNUserNotificationCenter.current().add(req)
    }
}

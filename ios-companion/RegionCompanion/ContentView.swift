import SwiftUI

struct ContentView: View {
    @StateObject private var manager = TripLocationManager()

    var body: some View {
        NavigationStack {
            VStack(spacing: 16) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Текущая область")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    Text(manager.currentRegionName)
                        .font(.title2.bold())
                    if let prev = manager.previousRegionName {
                        Text("Предыдущая: \(prev)")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    Text(manager.statusNote)
                        .font(.caption)
                        .foregroundStyle(.blue)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding()
                .background(.thinMaterial, in: RoundedRectangle(cornerRadius: 16))

                HStack(spacing: 12) {
                    Button {
                        manager.startTrip(testMode: false)
                    } label: {
                        Label("Поездка (GPS)", systemImage: "location.fill")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(manager.isTracking && !manager.isTestMode)

                    Button {
                        manager.startTrip(testMode: true)
                    } label: {
                        Label("Тест М-11", systemImage: "play.fill")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                }

                if manager.isTracking {
                    Button(role: .destructive) {
                        manager.stopTrip()
                    } label: {
                        Text("Остановить поездку")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                }

                List {
                    Section("Журнал пересечённых областей") {
                        if manager.history.isEmpty {
                            Text("Запустите поездку или тест М-11, затем можно свернуть приложение и открыть Яндекс.Навигатор.")
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                        } else {
                            ForEach(manager.history, id: \.self) { row in
                                Text(row).font(.footnote)
                            }
                        }
                    }
                }
                .listStyle(.insetGrouped)
            }
            .padding()
            .navigationTitle("Область в поездке")
        }
    }
}

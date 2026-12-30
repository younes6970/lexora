import SwiftUI
import Capacitor
import UIKit

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        LexoraBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

// Offline fallback for builds without the optional Capacitor Haptics package.
final class LexoraBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(LexoraHaptics())
    }
}

@objc(LexoraHaptics)
final class LexoraHaptics: CAPPlugin, CAPBridgedPlugin {
    let identifier = "LexoraHaptics"
    let jsName = "LexoraHaptics"
    let pluginMethods = [CAPPluginMethod(name: "tap", returnType: CAPPluginReturnPromise)]

    @objc func tap(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
            call.resolve()
        }
    }
}

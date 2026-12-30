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
        bridge?.registerPluginInstance(LexenoAppearance())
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

// Synchronize native system chrome with the explicit web theme, not OS appearance.
@objc(LexenoAppearance)
final class LexenoAppearance: CAPPlugin, CAPBridgedPlugin {
    let identifier = "LexenoAppearance"
    let jsName = "LexenoAppearance"
    let pluginMethods = [CAPPluginMethod(name: "apply", returnType: CAPPluginReturnPromise)]

    @objc func apply(_ call: CAPPluginCall) {
        guard let theme = call.getString("theme"), theme == "light" || theme == "dark",
              let background = call.getString("background"), background.count == 7,
              background.hasPrefix("#"), let rgb = UInt32(background.dropFirst(), radix: 16) else {
            call.reject("Invalid appearance")
            return
        }
        DispatchQueue.main.async {
            if let controller = self.bridge?.viewController as? CAPBridgeViewController {
                let dark = theme == "dark"
                let color = UIColor(red: CGFloat((rgb >> 16) & 255) / 255,
                                    green: CGFloat((rgb >> 8) & 255) / 255,
                                    blue: CGFloat(rgb & 255) / 255, alpha: 1)
                controller.overrideUserInterfaceStyle = dark ? .dark : .light
                controller.view.backgroundColor = color
                controller.webView?.backgroundColor = color
                controller.setStatusBarStyle(dark ? .lightContent : .darkContent)
            }
            call.resolve()
        }
    }
}

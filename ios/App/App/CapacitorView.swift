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
        bridge?.registerPluginInstance(LexenoBackup())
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


// The Files document picker saves a copy outside the application sandbox.
// The only source is the authenticated encrypted cache file; no arbitrary path.
@objc(LexenoBackup)
final class LexenoBackup: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    let identifier = "LexenoBackup"
    let jsName = "LexenoBackup"
    let pluginMethods = [CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise)]
    private var pending: CAPPluginCall?

    @objc func save(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.pending == nil,
                  let controller = self.bridge?.viewController,
                  controller.presentedViewController == nil,
                  let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else {
                call.reject("File picker unavailable")
                return
            }
            let url = cache.appendingPathComponent("Lexeno-backup.lexeno")
            guard FileManager.default.fileExists(atPath: url.path) else {
                call.reject("Encrypted backup unavailable")
                return
            }
            let picker = UIDocumentPickerViewController(forExporting: [url], asCopy: true)
            picker.delegate = self
            // Full-screen presentation keeps cancellation explicit via the system picker.
            picker.modalPresentationStyle = .fullScreen
            self.pending = call
            controller.present(picker, animated: true)
        }
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        pending?.resolve(["saved": !urls.isEmpty])
        pending = nil
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        pending?.resolve(["saved": false])
        pending = nil
    }
}

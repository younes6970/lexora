package ir.lexora.app;

import android.app.Activity;
import android.view.HapticFeedbackConstants;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Offline fallback when the optional Capacitor Haptics package is unavailable. */
@CapacitorPlugin(name="LexoraHaptics")
public class LexoraHaptics extends Plugin {
    @PluginMethod
    public void tap(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            if (!activity.isFinishing() && !activity.isDestroyed()) {
                activity.getWindow().getDecorView().performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
            }
            call.resolve();
        });
    }
}

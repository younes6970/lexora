package ir.lexora.app;

import android.app.Activity;
import android.graphics.Color;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Match native system bar contrast to the selected, device-local web appearance. */
@CapacitorPlugin(name="LexenoAppearance")
public class LexenoAppearance extends Plugin {
    @PluginMethod
    public void apply(PluginCall call) {
        String theme = call.getString("theme");
        String background = call.getString("background");
        if (!("light".equals(theme) || "dark".equals(theme)) ||
            background == null || !background.matches("^#[0-9a-fA-F]{6}$")) {
            call.reject("Invalid appearance");
            return;
        }
        Activity activity = getActivity();
        if (activity == null) { call.resolve(); return; }
        activity.runOnUiThread(() -> {
            if (!activity.isFinishing() && !activity.isDestroyed()) {
                Window window = activity.getWindow();
                WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
                boolean light = "light".equals(theme);
                controller.setAppearanceLightStatusBars(light);
                controller.setAppearanceLightNavigationBars(light);
                window.getDecorView().setBackgroundColor(Color.parseColor(background));
                if (getBridge().getWebView() != null) {
                    getBridge().getWebView().setBackgroundColor(Color.parseColor(background));
                }
            }
            call.resolve();
        });
    }
}

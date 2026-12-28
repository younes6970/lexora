package ir.lexora.app;

import android.speech.tts.TextToSpeech;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;

@CapacitorPlugin(name="DeviceSpeech")
public class DeviceSpeech extends Plugin {
    private TextToSpeech engine;
    private PluginCall pending;

    @PluginMethod
    public void speak(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (pending != null) {
                pending.resolve();
                pending = call;
            } else if (engine != null) {
                play(call);
            } else {
                pending = call;
                engine = new TextToSpeech(getContext(), status -> {
                    if (getActivity() == null) return;
                    getActivity().runOnUiThread(() -> {
                        if (pending == null) return;
                        PluginCall next = pending;
                        pending = null;
                        if (status != TextToSpeech.SUCCESS || engine.setLanguage(Locale.US) < 0) {
                            engine.shutdown();
                            engine = null;
                            next.reject("English speech unavailable");
                        } else play(next);
                    });
                });
            }
        });
    }

    private void play(PluginCall call) {
        if (engine.speak(call.getString("term",""), TextToSpeech.QUEUE_FLUSH, null, call.getCallbackId()) == TextToSpeech.ERROR)
            call.reject("Speech failed");
        else call.resolve();
    }

    @Override protected void handleOnDestroy() {
        pending = null;
        if (engine != null) engine.shutdown();
        engine = null;
    }
}

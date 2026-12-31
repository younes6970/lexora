package ir.lexora.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(DeviceSpeech.class);
        registerPlugin(LexoraHaptics.class);
        registerPlugin(LexenoAppearance.class);
        registerPlugin(LexenoBackup.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}

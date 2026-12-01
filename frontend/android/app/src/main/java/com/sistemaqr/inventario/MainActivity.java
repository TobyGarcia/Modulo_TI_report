package com.sistemaqr.inventario;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.util.Arrays;

public class MainActivity extends BridgeActivity {

    private PermissionRequest pendingVideoPermissionRequest;
    private ActivityResultLauncher<String> cameraPermissionLauncher;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        cameraPermissionLauncher = registerForActivityResult(
            new ActivityResultContracts.RequestPermission(),
            isGranted -> {
                PermissionRequest request = pendingVideoPermissionRequest;
                pendingVideoPermissionRequest = null;
                if (request == null) {
                    return;
                }
                if (Boolean.TRUE.equals(isGranted)) {
                    request.grant(request.getResources());
                } else {
                    request.deny();
                }
            }
        );

        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    if (request == null) {
                        return;
                    }

                    boolean requestsVideo = Arrays
                        .asList(request.getResources())
                        .contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE);

                    if (!requestsVideo) {
                        super.onPermissionRequest(request);
                        return;
                    }

                    if (
                        ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA)
                        == PackageManager.PERMISSION_GRANTED
                    ) {
                        runOnUiThread(() -> request.grant(request.getResources()));
                        return;
                    }

                    runOnUiThread(() -> {
                        if (pendingVideoPermissionRequest != null) {
                            pendingVideoPermissionRequest.deny();
                        }
                        pendingVideoPermissionRequest = request;
                        cameraPermissionLauncher.launch(Manifest.permission.CAMERA);
                    });
                }
            });
        }
    }

    @Override
    public void onDestroy() {
        if (pendingVideoPermissionRequest != null) {
            pendingVideoPermissionRequest.deny();
            pendingVideoPermissionRequest = null;
        }
        super.onDestroy();
    }
}

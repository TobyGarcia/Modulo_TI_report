package com.sistemaqr.inventario;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.util.Arrays;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    private static final String TICKET_CHANNEL_ID = "sistema_qr_tickets_beep_v1";

    private PermissionRequest pendingVideoPermissionRequest;
    private ActivityResultLauncher<String> cameraPermissionLauncher;
    private ActivityResultLauncher<String> notificationPermissionLauncher;
    private TextToSpeech textToSpeech;
    private volatile boolean ttsReady = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        createTicketNotificationChannel();

        textToSpeech = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS && textToSpeech != null) {
                int langResult = textToSpeech.setLanguage(new Locale("es", "MX"));
                if (langResult == TextToSpeech.LANG_MISSING_DATA || langResult == TextToSpeech.LANG_NOT_SUPPORTED) {
                    langResult = textToSpeech.setLanguage(new Locale("es", "ES"));
                }
                ttsReady = langResult != TextToSpeech.LANG_MISSING_DATA && langResult != TextToSpeech.LANG_NOT_SUPPORTED;
            }
        });

        notificationPermissionLauncher = registerForActivityResult(
            new ActivityResultContracts.RequestPermission(),
            isGranted -> {}
        );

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
            this.bridge.getWebView().addJavascriptInterface(new SistemaQrAndroidBridge(), "SistemaQrAndroid");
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

    private void createTicketNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationChannel channel = new NotificationChannel(
            TICKET_CHANNEL_ID,
            "Nuevos tickets",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Alertas con sonido y vibración cuando llega un nuevo ticket");
        channel.enableVibration(true);
        channel.setVibrationPattern(new long[] { 0, 250, 120, 250 });
        AudioAttributes audioAttributes = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        channel.setSound(Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.ticket_beep), audioAttributes);

        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) {
            manager.createNotificationChannel(channel);
        }
    }

    private class SistemaQrAndroidBridge {

        @JavascriptInterface
        public boolean isEmployeeReminderLaunch() {
            Intent intent = MainActivity.this.getIntent();
            return intent != null && intent.getBooleanExtra("sistema_qr_employee_reminder", false);
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                if (
                    ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED
                ) {
                    runOnUiThread(() -> notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS));
                }
            }
        }

        @JavascriptInterface
        public void notifyNewTicket(String title, String body) {
            if (
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                return;
            }

            Intent intent = new Intent(MainActivity.this, MainActivity.class);
            intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent pendingIntent = PendingIntent.getActivity(
                MainActivity.this,
                0,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            Uri soundUri = Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.ticket_beep);
            String safeTitle = (title != null && !title.trim().isEmpty()) ? title : "Nuevo ticket recibido";
            String safeBody = body != null ? body : "Tienes un nuevo ticket pendiente en Pool.";

            NotificationCompat.Builder builder = new NotificationCompat.Builder(MainActivity.this, TICKET_CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(safeTitle)
                .setContentText(safeBody)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(safeBody))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setSound(soundUri)
                .setVibrate(new long[] { 0, 250, 120, 250 })
                .setDefaults(NotificationCompat.DEFAULT_LIGHTS)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent);

            NotificationManagerCompat.from(MainActivity.this)
                .notify((int) (System.currentTimeMillis() & 0x7fffffff), builder.build());
        }

        @JavascriptInterface
        public void speak(String text) {
            if (text == null || text.trim().isEmpty() || textToSpeech == null || !ttsReady) {
                return;
            }
            final String message = text.trim();
            runOnUiThread(() -> {
                if (textToSpeech != null && ttsReady) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        textToSpeech.speak(message, TextToSpeech.QUEUE_FLUSH, null, "sistema_qr_tts");
                    } else {
                        textToSpeech.speak(message, TextToSpeech.QUEUE_FLUSH, null);
                    }
                }
            });
        }

        @JavascriptInterface
        public void startBackgroundTicketPolling(String endpointUrl, String authToken) {
            if (endpointUrl == null || endpointUrl.trim().isEmpty() || authToken == null || authToken.trim().isEmpty()) {
                return;
            }
            requestNotificationPermission();
            Intent serviceIntent = new Intent(MainActivity.this, TicketPollingService.class);
            serviceIntent.setAction(TicketPollingService.ACTION_START);
            serviceIntent.putExtra(TicketPollingService.EXTRA_ENDPOINT_URL, endpointUrl.trim());
            serviceIntent.putExtra(TicketPollingService.EXTRA_AUTH_TOKEN, authToken.trim());
            serviceIntent.putExtra(TicketPollingService.EXTRA_MODE, TicketPollingService.MODE_TECHNICIAN);
            ContextCompat.startForegroundService(MainActivity.this, serviceIntent);
        }

        @JavascriptInterface
        public void startBackgroundRatingPolling(String endpointUrl, String authToken) {
            if (endpointUrl == null || endpointUrl.trim().isEmpty() || authToken == null || authToken.trim().isEmpty()) return;
            requestNotificationPermission();
            Intent serviceIntent = new Intent(MainActivity.this, TicketPollingService.class);
            serviceIntent.setAction(TicketPollingService.ACTION_START);
            serviceIntent.putExtra(TicketPollingService.EXTRA_ENDPOINT_URL, endpointUrl.trim());
            serviceIntent.putExtra(TicketPollingService.EXTRA_AUTH_TOKEN, authToken.trim());
            serviceIntent.putExtra(TicketPollingService.EXTRA_MODE, TicketPollingService.MODE_EMPLOYEE);
            ContextCompat.startForegroundService(MainActivity.this, serviceIntent);
        }

        @JavascriptInterface
        public void stopBackgroundTicketPolling() {
            TicketPollingService.clearStoredCredentials(MainActivity.this);
            MainActivity.this.stopService(new Intent(MainActivity.this, TicketPollingService.class));
        }
    }

    @Override
    public void onDestroy() {
        if (textToSpeech != null) {
            textToSpeech.stop();
            textToSpeech.shutdown();
            textToSpeech = null;
            ttsReady = false;
        }
        if (pendingVideoPermissionRequest != null) {
            pendingVideoPermissionRequest.deny();
            pendingVideoPermissionRequest = null;
        }
        super.onDestroy();
    }
}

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
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.Locale;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private static final String TICKET_CHANNEL_ID = "sistema_qr_tickets_beep_v1";

    private PermissionRequest pendingVideoPermissionRequest;
    private ActivityResultLauncher<String> cameraPermissionLauncher;
    private ActivityResultLauncher<String> notificationPermissionLauncher;
    private TextToSpeech textToSpeech;
    private volatile boolean ttsReady = false;
    private volatile boolean apkDownloading = false;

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

        @JavascriptInterface
        public void downloadAndInstallUpdate(final String apkUrl) {
            if (apkUrl == null || apkUrl.trim().isEmpty()) {
                emitApkUpdateStatus("error", 0, "URL de actualización inválida.");
                return;
            }
            if (apkDownloading) {
                return;
            }
            apkDownloading = true;
            emitApkUpdateStatus("downloading", 0, "Iniciando descarga...");

            new Thread(() -> {
                HttpURLConnection connection = null;
                try {
                    String currentUrl = apkUrl.trim();
                    for (int redirects = 0; redirects < 5; redirects++) {
                        URL url = new URL(currentUrl);
                        connection = (HttpURLConnection) url.openConnection();
                        connection.setInstanceFollowRedirects(false);
                        connection.setConnectTimeout(15000);
                        connection.setReadTimeout(30000);
                        connection.setRequestProperty("User-Agent", "SistemaQR-Android");
                        int code = connection.getResponseCode();
                        if (code == HttpURLConnection.HTTP_MOVED_PERM || code == HttpURLConnection.HTTP_MOVED_TEMP || code == 307 || code == 308) {
                            String location = connection.getHeaderField("Location");
                            connection.disconnect();
                            if (location == null || location.isEmpty()) {
                                throw new Exception("Redirección sin destino");
                            }
                            currentUrl = new URL(url, location).toString();
                            continue;
                        }
                        break;
                    }

                    if (connection == null || connection.getResponseCode() < 200 || connection.getResponseCode() >= 300) {
                        throw new Exception("No se pudo descargar el APK (HTTP " + (connection != null ? connection.getResponseCode() : 0) + ")");
                    }

                    int totalLength = connection.getContentLength();
                    File apkFile = new File(getCacheDir(), "update.apk");
                    try (InputStream input = connection.getInputStream(); FileOutputStream output = new FileOutputStream(apkFile)) {
                        byte[] buffer = new byte[8192];
                        long downloaded = 0;
                        int lastPercent = -1;
                        int bytesRead;
                        while ((bytesRead = input.read(buffer)) != -1) {
                            output.write(buffer, 0, bytesRead);
                            downloaded += bytesRead;
                            if (totalLength > 0) {
                                int percent = (int) Math.min(100, (downloaded * 100) / totalLength);
                                if (percent != lastPercent) {
                                    lastPercent = percent;
                                    emitApkUpdateStatus("downloading", percent, "Descargando actualización (" + percent + "%)...");
                                }
                            }
                        }
                        output.flush();
                    }

                    runOnUiThread(() -> launchApkInstaller(apkFile));
                } catch (Exception err) {
                    emitApkUpdateStatus("error", 0, "Error al descargar: " + (err.getMessage() != null ? err.getMessage() : "intenta de nuevo"));
                } finally {
                    if (connection != null) {
                        connection.disconnect();
                    }
                    apkDownloading = false;
                }
            }).start();
        }
    }

    private void launchApkInstaller(File apkFile) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
                emitApkUpdateStatus("permission_required", 100, "Autoriza instalar apps de esta fuente y presiona Actualizar de nuevo.");
                Intent settingsIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getPackageName())
                );
                settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(settingsIntent);
                return;
            }

            Uri apkUri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".fileprovider", apkFile);
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            emitApkUpdateStatus("installing", 100, "Abriendo instalador de actualización...");
            startActivity(installIntent);
        } catch (Exception err) {
            emitApkUpdateStatus("error", 0, "No se pudo abrir el instalador: " + err.getMessage());
        }
    }

    private void emitApkUpdateStatus(String state, int progress, String message) {
        runOnUiThread(() -> {
            if (this.bridge == null || this.bridge.getWebView() == null) {
                return;
            }
            try {
                JSONObject payload = new JSONObject();
                payload.put("state", state);
                payload.put("progress", progress);
                payload.put("message", message);
                String js = "window.dispatchEvent(new CustomEvent('sistemaqr:apk-update-status', { detail: " + payload.toString() + " }));";
                this.bridge.getWebView().evaluateJavascript(js, null);
            } catch (Exception ignored) {
                // Ignorar si la vista aún no está lista.
            }
        });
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

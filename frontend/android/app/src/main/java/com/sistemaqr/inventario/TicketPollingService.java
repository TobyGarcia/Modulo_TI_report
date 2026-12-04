package com.sistemaqr.inventario;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.media.ToneGenerator;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.speech.tts.TextToSpeech;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

public class TicketPollingService extends Service {

    public static final String ACTION_START = "com.sistemaqr.inventario.action.START_TICKET_POLLING";
    public static final String ACTION_STOP = "com.sistemaqr.inventario.action.STOP_TICKET_POLLING";
    public static final String EXTRA_ENDPOINT_URL = "endpoint_url";
    public static final String EXTRA_AUTH_TOKEN = "auth_token";
    public static final String EXTRA_MODE = "poll_mode";
    public static final String MODE_EMPLOYEE = "employee";
    public static final String MODE_TECHNICIAN = "technician";

    public static final String PREFS_NAME = "sistema_qr_ticket_polling";
    public static final String KEY_ENDPOINT_URL = "endpoint_url";
    public static final String KEY_AUTH_TOKEN = "auth_token";
    private static final String KEY_MODE = "poll_mode";
    private static final String KEY_LAST_REMINDER = "last_rating_reminder";
    private static final String KEY_SEEN_IDS = "seen_notif_ids";

    private static final String BG_CHANNEL_ID = "sistema_qr_bg_monitor";
    private static final String ALERT_CHANNEL_ID = "sistema_qr_tickets_beep_background_v1";
    private static final int FOREGROUND_NOTIF_ID = 1001;
    private static final long POLL_INTERVAL_SECONDS = 20L;
    private static final long RATING_REMINDER_INTERVAL_MS = 10 * 60 * 1000L;
    private static final String ALERT_SPEECH_TEXT = "Tenemos una notificación nueva";

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private ScheduledExecutorService executor;
    private ScheduledFuture<?> pollingTask;
    private TextToSpeech textToSpeech;
    private volatile boolean ttsReady = false;
    private volatile AudioTrack activeAudioTrack;
    private PowerManager.WakeLock wakeLock;

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannels();
        initTextToSpeech();
        PowerManager powerManager = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (powerManager != null) {
            wakeLock = powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "SistemaQR::TicketPollingWakeLock");
            wakeLock.setReferenceCounted(false);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            clearStoredCredentials(this);
            stopForegroundCompat();
            stopSelf();
            return START_NOT_STICKY;
        }

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String endpointUrl = null;
        String authToken = null;

        if (intent != null) {
            endpointUrl = intent.getStringExtra(EXTRA_ENDPOINT_URL);
            authToken = intent.getStringExtra(EXTRA_AUTH_TOKEN);
            if (isNonEmpty(endpointUrl) && isNonEmpty(authToken)) {
                String mode = MODE_EMPLOYEE.equals(intent.getStringExtra(EXTRA_MODE)) ? MODE_EMPLOYEE : MODE_TECHNICIAN;
                if (!authToken.trim().equals(prefs.getString(KEY_AUTH_TOKEN, "")) || !mode.equals(prefs.getString(KEY_MODE, ""))) {
                    prefs.edit().remove(KEY_SEEN_IDS).remove(KEY_LAST_REMINDER).apply();
                }
                prefs.edit()
                    .putString(KEY_ENDPOINT_URL, endpointUrl.trim())
                    .putString(KEY_AUTH_TOKEN, authToken.trim())
                    .putString(KEY_MODE, mode)
                    .apply();
            }
        }

        if (!isNonEmpty(endpointUrl) || !isNonEmpty(authToken)) {
            endpointUrl = prefs.getString(KEY_ENDPOINT_URL, null);
            authToken = prefs.getString(KEY_AUTH_TOKEN, null);
        }

        if (!isNonEmpty(endpointUrl) || !isNonEmpty(authToken)) {
            stopForegroundCompat();
            stopSelf();
            return START_NOT_STICKY;
        }

        Notification foregroundNotification = buildForegroundNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                FOREGROUND_NOTIF_ID,
                foregroundNotification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            );
        } else {
            startForeground(FOREGROUND_NOTIF_ID, foregroundNotification);
        }

        ensurePollingStarted();
        return START_STICKY;
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        if (pollingTask != null) {
            pollingTask.cancel(true);
            pollingTask = null;
        }
        if (executor != null) {
            executor.shutdownNow();
            executor = null;
        }
        stopActiveAudioTrack();
        if (textToSpeech != null) {
            try {
                textToSpeech.stop();
                textToSpeech.shutdown();
            } catch (Exception ignored) {
            }
            textToSpeech = null;
            ttsReady = false;
        }
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {
            }
        }
        super.onDestroy();
    }

    public static void clearStoredCredentials(Context context) {
        if (context == null) return;
        context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
            .edit()
            .remove(KEY_AUTH_TOKEN)
            .remove(KEY_ENDPOINT_URL)
            .remove(KEY_MODE)
            .remove(KEY_LAST_REMINDER)
            .remove(KEY_SEEN_IDS)
            .apply();
        NotificationManagerCompat.from(context).cancel(1002);
    }

    private void stopForegroundCompat() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }
    }

    private void initTextToSpeech() {
        textToSpeech = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS && textToSpeech != null) {
                int langResult = textToSpeech.setLanguage(new Locale("es", "MX"));
                if (langResult == TextToSpeech.LANG_MISSING_DATA || langResult == TextToSpeech.LANG_NOT_SUPPORTED) {
                    langResult = textToSpeech.setLanguage(new Locale("es", "ES"));
                }
                ttsReady = langResult != TextToSpeech.LANG_MISSING_DATA && langResult != TextToSpeech.LANG_NOT_SUPPORTED;
            }
        });
    }

    private void ensurePollingStarted() {
        if (executor == null || executor.isShutdown()) {
            executor = Executors.newSingleThreadScheduledExecutor();
        }
        if (pollingTask == null || pollingTask.isCancelled() || pollingTask.isDone()) {
            pollingTask = executor.scheduleWithFixedDelay(
                this::pollNotificationsSafely,
                2L,
                POLL_INTERVAL_SECONDS,
                TimeUnit.SECONDS
            );
        }
    }

    private void pollNotificationsSafely() {
        try {
            pollNotifications();
        } catch (Exception ignored) {
            // Ignorar fallos temporales de red o parsing; el siguiente ciclo reintentará.
        }
    }

    private void pollNotifications() throws Exception {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String endpointUrl = prefs.getString(KEY_ENDPOINT_URL, null);
        String authToken = prefs.getString(KEY_AUTH_TOKEN, null);
        if (!isNonEmpty(endpointUrl) || !isNonEmpty(authToken)) {
            return;
        }

        HttpURLConnection conn = null;
        try {
            URL url = new URL(endpointUrl);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(10000);
            conn.setRequestProperty("Authorization", "Bearer " + authToken);
            conn.setRequestProperty("Accept", "application/json");

            int status = conn.getResponseCode();
            if ((status == 401 || status == 403) && authToken.equals(prefs.getString(KEY_AUTH_TOKEN, null))) {
                clearStoredCredentials(this);
                mainHandler.post(() -> { stopForegroundCompat(); stopSelf(); });
                return;
            }
            if (status < 200 || status >= 300) {
                return;
            }

            StringBuilder body = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8)
            )) {
                String line;
                while ((line = reader.readLine()) != null) {
                    body.append(line);
                }
            }

            JSONArray array = new JSONArray(body.toString());
            // Una respuesta que llegó después de cerrar sesión o cambiar de cuenta
            // nunca debe mostrar información de la sesión anterior.
            if (!authToken.equals(prefs.getString(KEY_AUTH_TOKEN, null))) return;
            if (MODE_EMPLOYEE.equals(prefs.getString(KEY_MODE, MODE_TECHNICIAN))) {
                checkPendingRatings(array, prefs, authToken);
                return;
            }
            Set<String> seenIds = new HashSet<>(prefs.getStringSet(KEY_SEEN_IDS, new HashSet<>()));
            List<String> freshFolios = new ArrayList<>();
            int freshCount = 0;

            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.optJSONObject(i);
                if (item == null || item.optBoolean("leida", false)) {
                    continue;
                }
                Object rawId = item.opt("id");
                String id = rawId != null ? String.valueOf(rawId) : "";
                if (id.isEmpty()) {
                    continue;
                }
                if (!seenIds.contains(id)) {
                    seenIds.add(id);
                    freshCount++;
                    String folio = item.optString("folio", "").trim();
                    if (!folio.isEmpty()) {
                        freshFolios.add(folio);
                    }
                }
            }

            if (freshCount > 0) {
                prefs.edit().putStringSet(KEY_SEEN_IDS, new HashSet<>(seenIds)).apply();
                triggerAlert(freshCount, freshFolios);
            }
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private void checkPendingRatings(JSONArray tickets, SharedPreferences prefs, String authToken) {
        String folio = null;
        for (int i = 0; i < tickets.length(); i++) {
            JSONObject item = tickets.optJSONObject(i);
            if (item != null && item.optBoolean("calificacion_pendiente", false)) {
                folio = item.optString("folio", "").trim();
                break;
            }
        }
        if (folio == null) {
            prefs.edit().remove(KEY_LAST_REMINDER).apply();
            NotificationManagerCompat.from(this).cancel(1002);
            return;
        }
        long now = System.currentTimeMillis();
        long last = prefs.getLong(KEY_LAST_REMINDER, 0L);
        if (last != 0L && now - last < RATING_REMINDER_INTERVAL_MS && now >= last) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        if (!authToken.equals(prefs.getString(KEY_AUTH_TOKEN, null)) || !MODE_EMPLOYEE.equals(prefs.getString(KEY_MODE, ""))) return;
        Intent intent = new Intent(this, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        intent.putExtra("sistema_qr_employee_reminder", true);
        PendingIntent pendingIntent = PendingIntent.getActivity(this, 1, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String body = folio.isEmpty() ? "Califica tu ticket para poder crear otro." : "Califica el ticket " + folio + " para poder crear otro.";
        Uri sound = Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.ticket_beep);
        Notification notification = new NotificationCompat.Builder(this, ALERT_CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher).setContentTitle("Calificación pendiente")
            .setContentText(body).setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH).setSound(sound)
            .setAutoCancel(true).setContentIntent(pendingIntent).build();
        NotificationManagerCompat.from(this).notify(1002, notification);
        prefs.edit().putLong(KEY_LAST_REMINDER, now).apply();
    }

    private void triggerAlert(int freshCount, List<String> freshFolios) {
        if (wakeLock != null) {
            try {
                wakeLock.acquire(6000L);
            } catch (Exception ignored) {
            }
        }
        try {
            postHighPriorityNotification(freshCount, freshFolios);
        } finally {
            if (wakeLock != null && wakeLock.isHeld()) {
                try {
                    wakeLock.release();
                } catch (Exception ignored) {
                }
            }
        }
    }

    private void postHighPriorityNotification(int freshCount, List<String> freshFolios) {
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED
        ) {
            return;
        }

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String title;
        if (freshCount == 1 && !freshFolios.isEmpty()) {
            title = "Nuevo ticket " + freshFolios.get(0);
        } else if (freshCount == 1) {
            title = "Nuevo ticket recibido";
        } else {
            title = freshCount + " nuevos tickets";
        }

        String body = !freshFolios.isEmpty()
            ? "Folios: " + String.join(", ", freshFolios) + ". Toca para revisar en Pool."
            : "Tenemos una notificación nueva en Pool.";

        Uri alarmSound = Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.ticket_beep);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, ALERT_CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setSound(alarmSound)
            .setVibrate(new long[] { 0, 400, 150, 400, 150, 400 })
            .setDefaults(NotificationCompat.DEFAULT_LIGHTS)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent);

        NotificationManagerCompat.from(this)
            .notify((int) (System.currentTimeMillis() & 0x7fffffff), builder.build());
    }

    private void playNativeSiren() {
        final int sampleRate = 22050;
        final double durationSec = 1.8;
        final int numSamples = (int) (sampleRate * durationSec);
        short[] samples = new short[numSamples];

        double phase = 0.0;
        for (int i = 0; i < numSamples; i++) {
            double t = (double) i / sampleRate;
            double cyclePos = (t % 0.9) / 0.9; // 2 sweeps in 1.8s
            double freq = cyclePos < 0.5
                ? 620.0 + (1080.0 - 620.0) * (cyclePos * 2.0)
                : 1080.0 - (1080.0 - 620.0) * ((cyclePos - 0.5) * 2.0);

            phase += 2.0 * Math.PI * freq / sampleRate;

            double envelope = 1.0;
            if (t < 0.04) {
                envelope = t / 0.04;
            } else if (t > durationSec - 0.08) {
                envelope = Math.max(0.0, (durationSec - t) / 0.08);
            }

            double wave = Math.sin(phase) * 0.7 + Math.sin(phase * 2.0) * 0.25;
            samples[i] = (short) (wave * envelope * 26000.0);
        }

        AudioTrack track = null;
        try {
            AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
            AudioFormat format = new AudioFormat.Builder()
                .setSampleRate(sampleRate)
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                .build();

            track = new AudioTrack(
                attrs,
                format,
                samples.length * 2,
                AudioTrack.MODE_STATIC,
                AudioManager.AUDIO_SESSION_ID_GENERATE
            );

            if (track.getState() != AudioTrack.STATE_INITIALIZED) {
                track.release();
                playFallbackSiren();
                return;
            }

            activeAudioTrack = track;
            track.write(samples, 0, samples.length);
            track.play();
            Thread.sleep(1850L);
        } catch (Exception e) {
            playFallbackSiren();
        } finally {
            stopActiveAudioTrack();
            if (track != null) {
                try {
                    track.release();
                } catch (Exception ignored) {
                }
            }
        }
    }

    private void stopActiveAudioTrack() {
        AudioTrack track = activeAudioTrack;
        activeAudioTrack = null;
        if (track != null) {
            try {
                if (track.getPlayState() == AudioTrack.PLAYSTATE_PLAYING) {
                    track.stop();
                }
                track.release();
            } catch (Exception ignored) {
            }
        }
    }

    private void playFallbackSiren() {
        try {
            ToneGenerator tg = new ToneGenerator(AudioManager.STREAM_ALARM, 100);
            tg.startTone(ToneGenerator.TONE_CDMA_EMERGENCY_RINGBACK, 1500);
            Thread.sleep(1550L);
            tg.release();
        } catch (Exception e) {
            try {
                Uri alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
                if (alarmUri == null) {
                    alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
                }
                Ringtone ringtone = RingtoneManager.getRingtone(this, alarmUri);
                if (ringtone != null) {
                    ringtone.play();
                    Thread.sleep(1500L);
                    ringtone.stop();
                }
            } catch (Exception ignored) {
            }
        }
    }

    private void speakAlert(String message) {
        if (!isNonEmpty(message) || textToSpeech == null || !ttsReady) {
            return;
        }
        mainHandler.post(() -> {
            if (textToSpeech != null && ttsReady) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    textToSpeech.speak(message, TextToSpeech.QUEUE_FLUSH, null, "sistema_qr_bg_tts");
                } else {
                    textToSpeech.speak(message, TextToSpeech.QUEUE_FLUSH, null);
                }
            }
        });
    }

    private Notification buildForegroundNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        boolean employee = MODE_EMPLOYEE.equals(getSharedPreferences(PREFS_NAME, MODE_PRIVATE).getString(KEY_MODE, MODE_TECHNICIAN));
        return new NotificationCompat.Builder(this, BG_CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(employee ? "Mesa de Ayuda · Empleado" : "Mesa de Ayuda · Técnico")
            .setContentText(employee ? "Revisando calificaciones pendientes" : "Monitoreando tickets nuevos en segundo plano")
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(true)
            .setSilent(true)
            .setContentIntent(pendingIntent)
            .build();
    }

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) {
            return;
        }

        NotificationChannel bgChannel = new NotificationChannel(
            BG_CHANNEL_ID,
            "Monitoreo de tickets en segundo plano",
            NotificationManager.IMPORTANCE_LOW
        );
        bgChannel.setDescription("Mantiene activo el monitoreo de nuevos tickets cuando la app está en segundo plano");
        bgChannel.setSound(null, null);
        bgChannel.enableVibration(false);
        manager.createNotificationChannel(bgChannel);

        NotificationChannel alertChannel = new NotificationChannel(
            ALERT_CHANNEL_ID,
            "Alertas de nuevos tickets",
            NotificationManager.IMPORTANCE_HIGH
        );
        alertChannel.setDescription("Avisos breves de nuevos tickets");
        alertChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        alertChannel.enableVibration(true);
        alertChannel.setVibrationPattern(new long[] { 0, 400, 150, 400, 150, 400 });
        Uri alarmSound = Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.ticket_beep);
        AudioAttributes audioAttributes = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        alertChannel.setSound(alarmSound, audioAttributes);
        manager.createNotificationChannel(alertChannel);
    }

    private static boolean isNonEmpty(String value) {
        return value != null && !value.trim().isEmpty();
    }
}

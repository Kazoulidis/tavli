package app.tavliscore.live

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import app.tavliscore.MainActivity
import app.tavliscore.R
import app.tavliscore.TavliApp
import app.tavliscore.data.Mode
import app.tavliscore.data.Settings
import app.tavliscore.domain.t
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import java.util.concurrent.TimeUnit

/** The service's own notification category, which the user may switch off. */
const val WAIT_CHANNEL = "watch"
private const val NOTE_ID = 2
private const val BACKUP_WORK = "tavli-live"

fun createWaitChannel(context: Context) {
    val channel = NotificationChannel(WAIT_CHANNEL, t("Waiting for matches"), NotificationManager.IMPORTANCE_MIN)
    channel.setShowBadge(false)
    context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
}

/** Has the user switched the service's notification off in the phone's settings? */
fun waitHidden(context: Context): Boolean =
    context.getSystemService(NotificationManager::class.java).getNotificationChannel(WAIT_CHANNEL)?.importance == NotificationManager.IMPORTANCE_NONE

/**
 * Hears about other people's matches while the app is closed. The server belongs to the user, so there is no
 * push service to rely on; instead this keeps one request open that the server answers when something changes.
 * Runs only while notifications are on and the app is connected to a server. Android shows a small
 * notification for it, kept as quiet as possible.
 */
class LiveWatchService : Service() {
    // On the main thread, like onStartCommand, so starting and stopping never overlap.
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var watching = false
    private var lastStart = 0

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val app = application as TavliApp
        lastStart = startId
        try {
            ServiceCompat.startForeground(this, NOTE_ID, notification(app), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } catch (e: Exception) {
            // Android restarted the service at a moment it does not allow one; the 15-minute check carries on.
            stopSelf()
            return START_NOT_STICKY
        }
        if (!watching) {
            watching = true
            scope.launch {
                // Until there is nothing more to follow, or the settings no longer ask for it.
                val over = CompletableDeferred<Unit>()
                val jobs = listOf(
                    launch { follow(app); over.complete(Unit) },
                    launch { app.repository.settings.first { !wanted(this@LiveWatchService, it) }; over.complete(Unit) },
                )
                over.await()
                jobs.forEach { it.cancel() }
                watching = false
                // With the id, so a start that has just been asked for is not thrown away (Android treats that as a crash).
                stopSelf(lastStart)
            }
        }
        return START_STICKY
    }

    private suspend fun follow(app: TavliApp) {
        while (true) {
            val wait = try {
                app.repository.followServer() ?: break
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                60_000L // an answer that makes no sense, such as a Wi-Fi sign-in page
            }
            delay(maxOf(wait, 1_000))
        }
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    private fun notification(app: TavliApp): Notification {
        applyLanguage(this, app.repository.settings.value)
        createWaitChannel(this)
        return NotificationCompat.Builder(this, WAIT_CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(t("Waiting for matches"))
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setOngoing(true)
            .setSilent(true)
            .setShowWhen(false)
            .setContentIntent(PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE))
            .build()
    }

    companion object {
        /** Offline mode needs no service: the matches are on this phone. */
        fun wanted(context: Context, s: Settings) = s.alerts.on && s.mode == Mode.server && s.server != null && canNotify(context)

        /** Starts the service if it should be running; it stops itself. Android may refuse while the app is in the background. */
        fun update(context: Context) {
            val app = context.applicationContext as TavliApp
            if (!wanted(app, app.repository.settings.value)) return
            WorkManager.getInstance(app).enqueueUniquePeriodicWork(
                BACKUP_WORK, ExistingPeriodicWorkPolicy.KEEP,
                PeriodicWorkRequestBuilder<LiveCheckWorker>(15, TimeUnit.MINUTES)
                    .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                    .build(),
            )
            runCatching { ContextCompat.startForegroundService(app, Intent(app, LiveWatchService::class.java)) }
        }

        fun cancelBackup(context: Context) { WorkManager.getInstance(context).cancelUniqueWork(BACKUP_WORK) }
    }
}

/** The safety net for phones that stop the service: looks every 15 minutes, and tries to start it again. */
class LiveCheckWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as TavliApp
        if (!LiveWatchService.wanted(app, app.repository.settings.value)) {
            LiveWatchService.cancelBackup(app)
            return Result.success()
        }
        runCatching { app.repository.sync() }
        app.notifier.update(app.repository.data.value, app.repository.settings.value)
        LiveWatchService.update(app)
        return Result.success()
    }
}

/** After the phone restarts or the app is updated. */
class RestartReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) LiveWatchService.update(context)
    }
}

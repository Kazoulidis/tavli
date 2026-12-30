package app.tavliscore.live

import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.IBinder
import android.os.PowerManager
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import app.tavliscore.TavliApp
import app.tavliscore.data.Mode
import app.tavliscore.data.Settings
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

private const val BACKUP_WORK = "tavli-live"

/** Has the user let the app use the battery freely? Only then does Android allow the service without a notification of its own. */
fun mayRunInBackground(context: Context): Boolean =
    context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName)

/**
 * Hears about other people's matches while the app is closed. The server belongs to the user, so there is no
 * push service to rely on; instead this keeps one request open that the server answers when something changes.
 * Runs only while live match notifications are on, or the signed-in person wants to be asked about their
 * matches (domain/Approvals.kt), and the app is connected to a server.
 *
 * Not a foreground service, as those must show a notification all the time. An ordinary one may run in the
 * background once the user allows the app unrestricted battery use ([mayRunInBackground]).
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
            // Android freezes an app whose service has not been started for half an hour, so start it again.
            if (wanted(this, app.repository.settings.value)) start(this)
        }
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        /** Offline mode needs no service: the matches are on this phone. */
        fun wanted(context: Context, s: Settings) = (s.alerts.on || s.asksMe) && s.mode == Mode.server && s.server != null && canNotify(context)

        private fun start(context: Context) { runCatching { context.startService(Intent(context, LiveWatchService::class.java)) } }

        /** Starts the service if it should be running; it stops itself. */
        fun update(context: Context) {
            val app = context.applicationContext as TavliApp
            if (!wanted(app, app.repository.settings.value)) return
            WorkManager.getInstance(app).enqueueUniquePeriodicWork(
                BACKUP_WORK, ExistingPeriodicWorkPolicy.KEEP,
                PeriodicWorkRequestBuilder<LiveCheckWorker>(15, TimeUnit.MINUTES)
                    .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                    .build(),
            )
            if (mayRunInBackground(app)) start(app)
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
        app.questions.update(app.repository.data.value, app.repository.settings.value)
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

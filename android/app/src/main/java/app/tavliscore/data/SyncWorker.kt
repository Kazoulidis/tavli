package app.tavliscore.data

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import app.tavliscore.TavliApp

/** Uploads queued actions once the phone is back online, even if the app was closed. */
class SyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val repo = (applicationContext as TavliApp).repository
        return if (repo.sync()) Result.success() else Result.retry()
    }
}

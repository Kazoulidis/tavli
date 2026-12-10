package app.tavliscore

import android.app.Application
import app.tavliscore.data.Repository
import app.tavliscore.live.LiveNotifier
import app.tavliscore.live.LiveWatchService
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

class TavliApp : Application() {
    val repository: Repository by lazy { Repository(this) }
    val notifier: LiveNotifier by lazy { LiveNotifier(this) }
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    override fun onCreate() {
        super.onCreate()
        // Live match notifications follow the data, whoever changed it: this phone's screens or a sync.
        scope.launch {
            combine(repository.data, repository.settings) { d, s -> d to s }.conflate().collect { (d, s) -> notifier.update(d, s) }
        }
        // Switched on, signed in, or another mode: the service may have to start (it stops by itself).
        // Another language: its notification is written again.
        scope.launch {
            repository.settings.map { listOf(it.alerts.on, it.mode, it.server?.token, it.language) }.distinctUntilChanged()
                .collect { LiveWatchService.update(this@TavliApp) }
        }
    }
}

package app.tavliscore

import android.app.Application
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.ProcessLifecycleOwner
import app.tavliscore.data.Repository
import app.tavliscore.live.LiveNotifier
import app.tavliscore.live.QuestionNotifier
import app.tavliscore.live.LiveWatchService
import app.tavliscore.widget.HomeScreen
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
    val questions: QuestionNotifier by lazy { QuestionNotifier(this) }
    val homeScreen: HomeScreen by lazy { HomeScreen(this) }
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    override fun onCreate() {
        super.onCreate()
        // Live match notifications, the widget and the shortcuts follow the data, whoever changed it: this phone's screens or a sync.
        scope.launch {
            combine(repository.data, repository.settings) { d, s -> d to s }.conflate().collect { (d, s) ->
                notifier.update(d, s)
                questions.update(d, s)
                homeScreen.update(d, s)
            }
        }
        // On screen the app asks by itself, so its question notifications go.
        ProcessLifecycleOwner.get().lifecycle.addObserver(LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) scope.launch { questions.update(repository.data.value, repository.settings.value) }
        })
        // Switched on, signed in, or another mode: the service may have to start (it stops by itself).
        scope.launch {
            repository.settings.map { listOf(it.alerts.on, it.asksMe, it.mode, it.server?.token) }.distinctUntilChanged()
                .collect { LiveWatchService.update(this@TavliApp) }
        }
    }
}

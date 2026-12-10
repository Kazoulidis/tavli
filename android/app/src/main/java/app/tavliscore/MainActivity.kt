package app.tavliscore

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import app.tavliscore.ui.TavliRoot

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val repo = (application as TavliApp).repository
        // Opened from the website's QR code: tavliscore://connect?server=…&user=…
        // or from a live match notification: tavliscore://match/…
        if (savedInstanceState == null) openLink(intent)
        setContent { TavliRoot(repo) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        openLink(intent)
    }

    private fun openLink(intent: Intent?) {
        // Reopened from the list of recent apps: Android repeats the last link, which has been followed already.
        if (intent != null && intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        val repo = (application as TavliApp).repository
        if (!repo.offerMatchLink(intent?.dataString)) repo.offerConnectLink(intent?.dataString)
    }

    override fun onStart() {
        super.onStart()
        // Notifications may have been allowed meanwhile, or the service stopped; it can start now that the app is open.
        (application as TavliApp).repository.refreshAlerts()
    }

    override fun onStop() {
        super.onStop()
        // Leaving the app: write any change still queued, as Android may stop the process later.
        val repo = (application as TavliApp).repository
        Thread { repo.flush() }.start()
    }
}

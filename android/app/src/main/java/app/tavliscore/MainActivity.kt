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
        // Opened from the website's QR code: tavliscore://connect?server=…&user=…, or its page for an
        // invite: tavliscore://join?server=…&invite=…
        // or from a live match notification, the widget or a shortcut: tavliscore://match/… and tavliscore://new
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
        val link = intent?.dataString
        if (!repo.offerMatchLink(link) && !repo.offerNewMatchLink(link)) repo.offerConnectLink(link)
    }

    override fun onResume() {
        super.onResume()
        // Notifications or battery use may have been allowed meanwhile, also in a dialog over the app.
        val repo = (application as TavliApp).repository
        repo.refreshAlerts()
        repo.checkForUpdates()
    }

    override fun onStop() {
        super.onStop()
        // Leaving the app: write any change still queued, as Android may stop the process later.
        val repo = (application as TavliApp).repository
        Thread { repo.flush() }.start()
    }
}

package app.tavliscore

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
        setContent { TavliRoot(repo) }
    }

    override fun onStop() {
        super.onStop()
        // Leaving the app: write any change still queued, as Android may stop the process later.
        val repo = (application as TavliApp).repository
        Thread { repo.flush() }.start()
    }
}

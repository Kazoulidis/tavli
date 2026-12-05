package app.tavliscore

import android.app.Application
import app.tavliscore.data.Repository

class TavliApp : Application() {
    val repository: Repository by lazy { Repository(this) }
}

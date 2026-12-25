package app.tavliscore

import app.tavliscore.data.AppUpdates
import app.tavliscore.data.Settings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AppUpdatesTest {
    private fun release(tag: String, vararg files: String) =
        """{"tag_name":"$tag","draft":false,"assets":[${files.joinToString { """{"name":"$it","size":1}""" }}]}"""

    @Test fun comparesByNumber() {
        assertTrue(AppUpdates.isNewer("1.10.0", "1.9.9"))
        assertTrue(AppUpdates.isNewer("2.0.0", "1.99.99"))
        assertTrue(AppUpdates.isNewer("1.6.2", "1.6.1"))
        assertFalse(AppUpdates.isNewer("1.6.1", "1.6.1"))
        assertFalse(AppUpdates.isNewer("1.6.1", "1.6.2"))
        assertFalse(AppUpdates.isNewer("1.9.9", "1.10.0"))
    }

    @Test fun readsTheVersionOfARelease() {
        assertEquals("1.7.0", AppUpdates.parse(release("v1.7.0", "notes.txt", "tavli-android.apk")))
    }

    @Test fun saysNothingWithoutAnApkOrAClearAnswer() {
        assertEquals(null, AppUpdates.parse(release("v1.7.0")))
        assertEquals(null, AppUpdates.parse(release("v1.7.0", "other.apk")))
        assertEquals(null, AppUpdates.parse(release("v1.7.0-beta", "tavli-android.apk")))
        assertEquals(null, AppUpdates.parse(release("v1/../../x", "tavli-android.apk")))
        assertEquals(null, AppUpdates.parse("""{"message":"API rate limit exceeded"}"""))
        assertEquals(null, AppUpdates.parse("<html>Sign in to the Wi-Fi</html>"))
    }

    @Test fun onlyAnnouncesNewerVersionsWhileSwitchedOn() {
        assertEquals("999.0.0", Settings(latestVersion = "999.0.0").newVersion)
        assertEquals(null, Settings(latestVersion = "999.0.0", updates = false).newVersion)
        assertEquals(null, Settings(latestVersion = BuildConfig.VERSION_NAME).newVersion)
        assertEquals(null, Settings(latestVersion = "0.9.0").newVersion)
        assertEquals(null, Settings().newVersion)
    }
}

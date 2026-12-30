package app.tavliscore

import app.tavliscore.data.AppJson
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

    @Test fun tellsWhenTheServerIsBehind() {
        assertEquals("1.9.1", AppUpdates.serverBehind("1.9.0", "1.9.1", null))
        assertEquals("1.10.0", AppUpdates.serverBehind("1.9.1", "1.9.1", "1.10.0"))
        assertEquals("an old answer from GitHub does not matter", "1.9.1", AppUpdates.serverBehind("1.9.0", "1.9.1", "1.8.1"))
        assertEquals(null, AppUpdates.serverBehind("1.9.1", "1.9.1", null))
        assertEquals("the app is the older one", null, AppUpdates.serverBehind("1.10.0", "1.9.1", null))
        assertEquals(null, AppUpdates.serverBehind(null, "1.9.1", "1.10.0"))
        assertEquals(null, AppUpdates.serverBehind("Sign in to the Wi-Fi", "1.9.1", null))
    }

    @Test fun onlyAnnouncesNewerVersionsWhileSwitchedOn() {
        assertEquals("999.0.0", Settings(latestVersion = "999.0.0").newVersion)
        assertEquals(null, Settings(latestVersion = "999.0.0", updates = false).newVersion)
        assertEquals(null, Settings(latestVersion = BuildConfig.VERSION_NAME).newVersion)
        assertEquals(null, Settings(latestVersion = "0.9.0").newVersion)
        assertEquals(null, Settings().newVersion)
    }

    @Test fun startsLightAndInEnglishButKeepsWhatAPhoneAlreadyHad() {
        assertEquals(false to "en", Settings().let { it.dark to it.language })
        // "Like the phone" is saved as null, also by earlier versions, and must stay that.
        val before = AppJson.decodeFromString(Settings.serializer(), """{"mode":"offline","dark":null,"language":null}""")
        assertEquals(null to null, before.dark to before.language)
        val saved = AppJson.decodeFromString(Settings.serializer(), AppJson.encodeToString(Settings.serializer(), before))
        assertEquals(null to null, saved.dark to saved.language)
    }
}

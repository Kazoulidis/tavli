package app.tavliscore.data

import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.OkHttpClient
import okhttp3.Request

/** Looks for a newer app on GitHub: the app is installed from there, so no store updates it. */
object AppUpdates {
    const val CHECK_EVERY_MS = 24 * 60 * 60_000L
    /** After a failed check, such as with no signal. */
    const val RETRY_MS = 10 * 60_000L

    private const val APK = "tavli-android.apk"
    private const val RELEASES = "https://github.com/Kazoulidis/tavli/releases"
    private const val LATEST = "https://api.github.com/repos/Kazoulidis/tavli/releases/latest"
    private val VERSION = Regex("""\d{1,6}\.\d{1,6}\.\d{1,6}""")

    fun apkUrl(version: String) = "$RELEASES/download/v$version/$APK"
    fun pageUrl(version: String) = "$RELEASES/tag/v$version"

    /** The version of the newest release, or null if there is no telling, or its APK is not attached yet. */
    fun latest(): String? = client.newCall(Request.Builder().url(LATEST).header("Accept", "application/vnd.github+json").build()).execute().use { res ->
        if (res.isSuccessful) parse(res.body.string()) else null
    }

    fun parse(json: String): String? = runCatching {
        val release = AppJson.parseToJsonElement(json).jsonObject
        val names = release.getValue("assets").jsonArray.map { it.jsonObject.getValue("name").jsonPrimitive.content }
        release.getValue("tag_name").jsonPrimitive.content.removePrefix("v").takeIf { VERSION.matches(it) && APK in names }
    }.getOrNull()

    /** By number, as "1.10.0" is newer than "1.9.0". */
    fun isNewer(version: String, than: String): Boolean {
        val (a, b) = listOf(version, than).map { v -> v.split('.').map { it.toIntOrNull() ?: 0 } }
        for (i in 0 until maxOf(a.size, b.size)) {
            val d = (a.getOrNull(i) ?: 0) - (b.getOrNull(i) ?: 0)
            if (d != 0) return d > 0
        }
        return false
    }

    /** The newest version there is, when the server runs an older one; else null. [found]: what GitHub said, if anything. */
    fun serverBehind(server: String?, app: String, found: String?): String? {
        if (server == null || !VERSION.matches(server)) return null
        val newest = if (found != null && isNewer(found, app)) found else app
        return newest.takeIf { isNewer(it, server) }
    }

    private val client by lazy { OkHttpClient() }
}

package app.tavliscore

import app.tavliscore.data.Backup
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.File

/**
 * Writes the screenshot tests' made-up club as a backup file, for the website's README screenshots:
 *   TAVLI_SAMPLE_OUT=<file> gradlew :app:testDebugUnitTest --tests app.tavliscore.SampleBackupExport
 * Merge the file into a throwaway server (Admin Panel → Merge a backup). Skipped without the variable.
 */
class SampleBackupExport {
    @Test fun export() {
        val out = System.getenv("TAVLI_SAMPLE_OUT")
        assumeTrue("set TAVLI_SAMPLE_OUT to write the sample backup", !out.isNullOrBlank())
        File(out!!).writeText(Backup.export(SampleData.build(), emptyMap(), "sample"))
    }
}

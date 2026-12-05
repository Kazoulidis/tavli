package app.tavliscore

import app.tavliscore.domain.GREEK
import app.tavliscore.domain.I18n
import app.tavliscore.domain.TimeRange
import app.tavliscore.domain.caps
import app.tavliscore.domain.plural
import app.tavliscore.domain.t
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Every English text the app shows has a Greek version, and the Greek keeps the template's values. */
class GreekTest {
    @After fun english() { I18n.greek = false }

    private val sources = File("src/main/java/app/tavliscore").walkTopDown()
        .filter { it.extension == "kt" && it.name != "Greek.kt" && it.name != "I18n.kt" }
        .map { it.readText() }.toList()

    private fun unescape(s: String) = s.replace("\\\"", "\"").replace("\\\\", "\\")

    /** t("…") texts, plural() units and the rule / backup / server messages (those without a value). */
    private fun keys(): Set<String> {
        val found = linkedSetOf<String>()
        val str = "\"((?:[^\"\\\\]|\\\\.)*)\""
        for (src in sources) {
            Regex("\\bt\\($str").findAll(src).forEach { found += unescape(it.groupValues[1]) }
            Regex("\\bplural\\([^,]+,\\s*$str(?:,\\s*$str)?").findAll(src).forEach {
                val one = it.groupValues[1]
                found += one; found += it.groupValues[2].ifEmpty { one + "s" }
            }
            Regex("\\b(?:fail|BackupException|ApiException|IOException)\\($str").findAll(src)
                .map { unescape(it.groupValues[1]) }.filter { '$' !in it }.forEach { found += it }
        }
        return found
    }

    @Test fun everyTextHasGreek() {
        val keys = keys()
        assertTrue("scan found too few texts (${keys.size}); has the code layout changed?", keys.size > 300)
        val missing = keys.filter { it !in GREEK }
        assertTrue("No Greek for:\n" + missing.joinToString("\n"), missing.isEmpty())
    }

    @Test fun greekKeepsEveryPlaceholder() {
        val placeholder = Regex("\\{\\d}")
        val broken = GREEK.filter { (en, el) -> placeholder.findAll(en).map { it.value }.toSet() != placeholder.findAll(el).map { it.value }.toSet() }
        assertTrue("Placeholders differ:\n" + broken.keys.joinToString("\n"), broken.isEmpty())
    }

    @Test fun translatesTemplatesUnitsAndRuleMessages() {
        assertEquals("Round 3", t("Round {0}", 3))
        assertEquals("3 matches", plural(3, "match", "matches"))
        I18n.greek = true
        assertEquals("Παρτίδα 3", t("Round {0}", 3))
        assertEquals("1 αγώνας", plural(1, "match", "matches"))
        assertEquals("3 παρτίδες", plural(3, "round"))
        assertEquals("Φέτος", TimeRange.year.label)
        assertEquals("Παρτίδα 2: διάλεξε νικητή.", t("Round 2: pick the winner."))
        assertEquals("Υπάρχει ήδη κάποιος με το όνομα «Νίκος».", t("There is already someone called \"Νίκος\"."))
        assertEquals("Something new from the server", t("Something new from the server"))
    }

    @Test fun greekCapitalsDropAccents() {
        assertEquals("ΑΓΩΝΕΣ ΠΟΥ ΚΕΡΔΙΣΕ", "Αγώνες που κέρδισε".caps())
        assertEquals("ΠΡΩΤΑΪΚΟ", "πρωταϊκό".caps())
        assertEquals("MATCHES WON", "Matches won".caps())
    }
}

package app.tavliscore.domain

import java.util.Locale

/**
 * English is written in the code; Greek comes from [GREEK]. Templates use {0}, {1}…
 * for values, so the Greek can put them where Greek grammar wants them.
 * TavliRoot sets [greek] from the language setting before anything is drawn.
 */
object I18n {
    @Volatile var greek = false
    private val EL = Locale.forLanguageTag("el-GR")
    val locale: Locale get() = if (greek) EL else Locale.UK
}

/** The text in the app's language. Messages from the rules (Ops) and the server are matched too. */
fun t(text: String): String {
    if (!I18n.greek) return text
    GREEK[text]?.let { return it }
    for ((pattern, greek) in GREEK_PATTERNS) {
        val m = pattern.matchEntire(text) ?: continue
        return fill(greek, m.groupValues.drop(1).toTypedArray())
    }
    return text
}

/** A template with {0}, {1}… filled in after translating. */
fun t(template: String, vararg args: Any?): String = fill(if (I18n.greek) GREEK[template] ?: template else template, args)

private fun fill(template: String, args: Array<out Any?>): String {
    var s = template
    args.forEachIndexed { i, a -> s = s.replace("{$i}", a.toString()) }
    return s
}

/** Upper case for labels. Greek capitals drop their accents (ΑΓΩΝΕΣ, not ΑΓΏΝΕΣ); diaeresis stays. */
fun String.caps(): String {
    val upper = uppercase(I18n.locale)
    if (upper.none { it in 'Ͱ'..'Ͽ' }) return upper
    return java.text.Normalizer.normalize(
        java.text.Normalizer.normalize(upper, java.text.Normalizer.Form.NFD).replace("́", ""),
        java.text.Normalizer.Form.NFC,
    )
}

package app.tavliscore.domain

import java.text.Normalizer
import java.util.Locale

/** The rules on people's names, the same as the server's src/lib/names.ts; tests/fixtures/name-cases.json checks both. */
object Names {
    /** Longest name shown (players from before 1.8 have one free display name). */
    const val MAX = 40
    /** Longest first name, and longest last name. */
    const val PART_MAX = 40

    private val SPACES = Regex("\\s+")
    private val ACCENTS = Regex("\\p{M}+")

    /** Trimmed, with single spaces. */
    fun tidy(raw: String?) = raw.orEmpty().trim().replace(SPACES, " ")

    /** Names compare without case or accents, so "ΜΑΡΙΑ" is Μαρία; ς and σ are one letter. */
    fun fold(name: String) =
        Normalizer.normalize(name, Normalizer.Form.NFD).replace(ACCENTS, "").lowercase(Locale.ROOT).replace('ς', 'σ')

    fun same(a: String, b: String) = fold(a) == fold(b)

    private val TONOS = mapOf("Ά" to "Α", "Έ" to "Ε", "Ή" to "Η", "Ί" to "Ι", "Ό" to "Ο", "Ύ" to "Υ", "Ώ" to "Ω")

    /** "Antonis" and "Kazoulidis" → "Antonis K.": the only form other people see. */
    fun short(first: String, last: String): String {
        val whole = Normalizer.normalize(last, Normalizer.Form.NFC)
        if (whole.isEmpty()) return first
        val letter = String(Character.toChars(whole.codePointAt(0))).uppercase(Locale.ROOT)
        return "$first ${TONOS[letter] ?: letter}."
    }

    private val PAIRS = listOf(
        "ου" to "ou", "αι" to "ai", "ει" to "ei", "οι" to "oi", "υι" to "yi",
        "([αεη])υ(?=[θκξπστφχψ]|$)" to "$1f", "([αεη])υ" to "$1v",
        "γγ" to "ng", "γξ" to "nx", "γχ" to "nch", "^μπ" to "b",
    ).map { (from, to) -> Regex(from) to to }
    private val LETTERS = mapOf(
        'α' to "a", 'β' to "v", 'γ' to "g", 'δ' to "d", 'ε' to "e", 'ζ' to "z", 'η' to "i", 'θ' to "th", 'ι' to "i", 'κ' to "k", 'λ' to "l", 'μ' to "m", 'ν' to "n", 'ξ' to "x",
        'ο' to "o", 'π' to "p", 'ρ' to "r", 'σ' to "s", 'τ' to "t", 'υ' to "y", 'φ' to "f", 'χ' to "ch", 'ψ' to "ps", 'ω' to "o",
        'ß' to "ss", 'æ' to "ae", 'œ' to "oe", 'ø' to "o", 'ł' to "l", 'đ' to "d", 'ð' to "d", 'þ' to "th", 'ı' to "i",
    )

    /** A first name in plain letters: "Αντώνης" → "antonis". */
    fun username(first: String): String {
        var s = fold(first)
        for ((from, to) in PAIRS) s = s.replace(from, to)
        return s.map { LETTERS[it] ?: it.toString() }.joinToString("").replace(Regex("[^a-z0-9]"), "").take(32).ifEmpty { "player" }
    }

    /** A username as it is shown: "antonis" → "Antonis". It is stored in lowercase, and case never matters when typed. */
    fun shownUsername(username: String) = username.replaceFirstChar { it.uppercase(Locale.ROOT) }

    /** "Antonis#00001", or "#00012" for someone without a username yet. */
    fun tag(username: String?, number: Int) = "${shownUsername(username.orEmpty())}#${number.toString().padStart(5, '0')}"

    /** One name typed as a whole: the last word is the last name. One word has no last name. */
    fun split(whole: String): Pair<String, String> {
        val words = tidy(whole).split(" ")
        return if (words.size < 2) words[0] to "" else words.dropLast(1).joinToString(" ") to words.last()
    }

    /** A checked name; [last] is null for someone without one, and [first] too for a player from before 1.8. */
    data class Typed(val first: String?, val last: String?, val shown: String) {
        val whole get() = if (first != null && last != null) "$first $last" else shown
    }

    private val LETTER = Regex("\\p{L}")

    /** [needLast] is an admin's choice on a server; offline both names are needed. */
    fun clean(first: String?, last: String?, needLast: Boolean = true): Typed {
        val f = tidy(first); val l = tidy(last)
        if (needLast && (f.isEmpty() || l.isEmpty())) throw DomainException("Enter both a first and a last name.")
        if (f.isEmpty()) throw DomainException("Enter a first name.")
        if (f.length > PART_MAX || l.length > PART_MAX) throw DomainException("Names are at most 40 characters each.")
        if (!LETTER.containsMatchIn(f) || (l.isNotEmpty() && !LETTER.matchesAt(l, 0))) throw DomainException("Names need letters, and a last name starts with one.")
        return Typed(f, l.ifEmpty { null }, short(f, l))
    }

    /** As the server's typedName: both names, or one whole name from an action made before 1.8. */
    fun typed(first: String?, last: String?, name: String): Typed {
        if (!first.isNullOrEmpty() || !last.isNullOrEmpty()) return clean(first, last, needLast = false)
        val whole = tidy(name).take(MAX).trim()
        if (whole.isEmpty()) throw DomainException("Type a name for the new player.")
        val (f, l) = split(whole)
        return if (Regex("^\\p{L}\\p{M}*\\p{L}").containsMatchIn(l) && LETTER.containsMatchIn(f)) clean(f, l) else Typed(null, null, whole)
    }
}

package app.tavliscore.ui

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.core.content.FileProvider
import androidx.core.graphics.createBitmap
import androidx.core.graphics.withClip
import app.tavliscore.data.Repository
import app.tavliscore.domain.*
import app.tavliscore.model.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.time.Instant
import java.time.ZoneId

/** The picture of a finished match that people send each other; the website draws the same one (src/lib/result-card.ts). */
object ResultCard {
    private const val SIZE = 1080
    private const val BG = 0xFFF5F0E6.toInt()
    private const val CARD = 0xFFFFFDF8.toInt()
    private const val INK = 0xFF2A2118.toInt()
    private const val MUTED = 0xFF74685A.toInt()
    private const val FELT = 0xFF1F6B4F.toInt()
    private const val WOOD = 0xFF8A5A2B.toInt()
    private const val CREAM = 0xFFF3E3CF.toInt()
    private const val WHITE = -1

    /** Replaced in tests: Android's own version compares paths with "/", which never match on Windows. */
    internal var uriFor: (Context, File) -> Uri = { context, file -> FileProvider.getUriForFile(context, context.packageName + ".files", file) }

    /** At most 12 rounds in a row, in rows of equal length: how many rows, and how many in each. */
    fun rows(n: Int): Pair<Int, Int> {
        val rows = (n + 11) / 12
        return rows to if (rows == 0) 0 else (n + rows - 1) / rows
    }

    /** [photo] finds someone's photo, or null to draw their initials. */
    fun draw(d: TavliData, m: Match, photo: (Player) -> Bitmap?): Bitmap {
        val bitmap = createBitmap(SIZE, SIZE)
        val c = Canvas(bitmap)
        val p = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)

        fun text(s: String, x: Float, y: Float, size: Float, color: Int, weight: Int = 400, width: Float = 460f, align: Paint.Align = Paint.Align.CENTER) {
            p.style = Paint.Style.FILL
            p.color = color
            p.textAlign = align
            p.typeface = if (Build.VERSION.SDK_INT >= 28) Typeface.create(Typeface.SANS_SERIF, weight, false) else if (weight >= 600) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
            // Long names shrink to fit rather than run into each other.
            p.textSize = size
            while (p.measureText(s) > width && p.textSize > 14) p.textSize -= 2
            c.drawText(s, x, y, p)
        }
        fun box(x: Float, y: Float, w: Float, h: Float, r: Float, color: Int) {
            p.style = Paint.Style.FILL
            p.color = color
            c.drawRoundRect(x, y, x + w, y + h, r, r, p)
        }
        fun circle(x: Float, y: Float, r: Float, color: Int, stroke: Float = 0f) {
            p.style = if (stroke > 0) Paint.Style.STROKE else Paint.Style.FILL
            p.strokeWidth = stroke
            p.color = color
            c.drawCircle(x, y, r, p)
        }

        val (left, right) = d.sides(m)
        val sides = listOf(left, right)
        val rounds = d.roundsOf(m.uid)
        val elo = Elo.of(d).matches[m.uid]
        fun colorOf(i: Int) = if (i == 0) FELT else WOOD

        c.drawColor(BG)
        box(0f, 0f, SIZE.toFloat(), 130f, 0f, FELT)
        // Board points over two checkers, as in the logo.
        p.style = Paint.Style.STROKE; p.strokeWidth = 5f; p.strokeJoin = Paint.Join.ROUND; p.strokeCap = Paint.Cap.ROUND; p.color = CREAM
        c.drawPath(Path().apply { for (x in listOf(48f, 76f, 104f)) { moveTo(x, 34f); lineTo(x + 11, 66f); lineTo(x + 22, 34f) } }, p)
        for ((x, color) in listOf(67f to WHITE, 107f to INK)) { circle(x, 89f, 11f, color); circle(x, 89f, 11f, WHITE, 3f) }
        text("Tavli Score", 150f, 80f, 44f, WHITE, 700, 400f, Paint.Align.LEFT)
        text(formatDay(Instant.ofEpochMilli(m.endedAt ?: m.startedAt).atZone(ZoneId.systemDefault()).toLocalDate()), SIZE - 48f, 78f, 32f, CREAM, align = Paint.Align.RIGHT)

        box(40f, 170f, SIZE - 80f, 560f, 36f, CARD)
        for ((i, s) in sides.withIndex()) {
            val x = if (i == 0) 290f else 790f
            val y = 300f
            val r = 82f
            val won = m.winnerUid == s.player.uid
            circle(x, y, r + 10, colorOf(i))
            val picture = photo(s.player)
            if (picture != null) {
                c.withClip(Path().apply { addCircle(x, y, r, Path.Direction.CW) }) {
                    val side = minOf(picture.width, picture.height)
                    val from = Rect((picture.width - side) / 2, (picture.height - side) / 2, (picture.width + side) / 2, (picture.height + side) / 2)
                    drawBitmap(picture, from, RectF(x - r, y - r, x + r, y + r), p)
                }
            } else text(s.player.name.split(Regex("\\s+")).mapNotNull { it.firstOrNull() }.joinToString("").take(2).uppercase(), x, y + 24, 68f, WHITE, 700, 140f)
            text(s.player.name, x, 448f, 46f, INK, if (won) 800 else 500, 430f)
            text("${s.score}", x, 620f, 190f, if (won) INK else MUTED, 800)
            elo?.get(s.player.uid)?.let { text("Elo ${Elo.text(it.after)} (${Elo.delta(it)})", x, 680f, 32f, MUTED, 400, 430f) }
            if (won) {
                val label = t("Winner")
                p.textSize = 28f
                p.typeface = Typeface.DEFAULT_BOLD
                val w = p.measureText(label) + 44
                box(x - w / 2 - 5, 345f, w + 10, 52f, 26f, CARD)
                box(x - w / 2, 350f, w, 42f, 21f, colorOf(i))
                text(label, x, 381f, 28f, WHITE, 700)
            }
        }
        text("–", SIZE / 2f, 600f, 110f, MUTED)

        // Every round in order, in its winner's colour.
        val (rows, perRow) = rows(rounds.size)
        val gap = 10f
        val rowH = minOf(70f, (190 - gap * (rows - 1)) / maxOf(1, rows))
        val cell = minOf(110f, (SIZE - 80 - gap * (perRow - 1)) / maxOf(1, perRow))
        val top = 765 + (190 - rows * rowH - (rows - 1) * gap) / 2
        for ((i, r) in rounds.withIndex()) {
            val row = i / perRow
            val inRow = minOf(perRow, rounds.size - row * perRow)
            val x = (SIZE - inRow * cell - (inRow - 1) * gap) / 2 + (i % perRow) * (cell + gap)
            val y = top + row * (rowH + gap)
            box(x, y, cell, rowH, minOf(16f, rowH / 3), colorOf(if (r.winnerUid == left.player.uid) 0 else 1))
            val size = minOf(34f, rowH * 0.6f)
            if (rowH >= 16) text("+${r.points}", x + cell / 2, y + rowH / 2 + size * 0.36f, size, WHITE, 700, cell)
        }

        val facts = listOfNotNull(plural(m.roundsPlayed, "round"), formatDuration(m.durationSeconds), m.targetScore?.let { t("to {0}", it) })
        text(facts.joinToString(" · "), SIZE / 2f, 1000f, 34f, INK, 600, SIZE - 80f)
        val games = GameType.entries.map { g -> g to rounds.count { it.gameType == g } }.filter { it.second > 0 }
        text(games.joinToString(" · ") { (g, n) -> "${GAME_LABEL.getValue(g)} $n" }, SIZE / 2f, 1046f, 30f, MUTED, 400, SIZE - 80f)
        return bitmap
    }

    /** Draws the picture and opens the phone's share menu with it. Returns false when that did not work. */
    suspend fun share(context: Context, repo: Repository, m: Match): Boolean = runCatching {
        val uri = withContext(Dispatchers.Default) {
            val picture = draw(repo.data.value, m) { p -> repo.avatarFile(p.uid).takeIf { p.avatarVersion != null && it.exists() }?.let { BitmapFactory.decodeFile(it.path) } }
            // Only the last one is kept: the app that receives it reads it at once.
            val dir = File(context.cacheDir, "shared").apply { deleteRecursively(); mkdirs() }
            val day = Instant.ofEpochMilli(m.endedAt ?: m.startedAt).atZone(ZoneId.systemDefault()).toLocalDate()
            val file = File(dir, "tavli-$day.png")
            file.outputStream().use { picture.compress(Bitmap.CompressFormat.PNG, 100, it) }
            uriFor(context, file)
        }
        val send = Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        send.clipData = ClipData.newRawUri(null, uri) // the share menu's own preview may read it too
        context.startActivity(Intent.createChooser(send, null))
    }.onFailure { Log.w("TavliShare", it) }.isSuccess
}

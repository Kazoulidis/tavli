package app.tavliscore.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

/** The website's own outline icons (src/components/nav-links.tsx), so both look alike. */
object TavliIcons {
    private fun outline(name: String, d: String) = ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f)
        .addPath(
            pathData = addPathNodes(d),
            fill = null,
            stroke = SolidColor(Color.Black),
            strokeLineWidth = 2f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        )
        .build()

    /** Crossed swords, for Head-to-Head. */
    val Versus = outline("versus", "M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M9.5 6.5 6 3H3v3l3.5 3.5M5 14l4 4M7 17l-3 3")

    /** Sound on and off (the live board), as on the website. */
    val Sound = outline("sound", "M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14")
    val Mute = outline("mute", "M11 5 6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6")

    /** Pause and resume the match clocks. */
    val Pause = outline("pause", "M8 5v14M16 5v14")
    val Play = outline("play", "M7 4.5v15l12-7.5z")

    /** For the Admin Panel. */
    val Shield = outline("shield", "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10")
}

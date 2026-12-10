package app.tavliscore.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ProvideTextStyle
import androidx.compose.material3.Typography
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

/** The website's colour tokens (globals.css), so the app and the site look alike. */
@Immutable
data class TavliColors(
    val bg: Color, val surface: Color, val surface2: Color, val ink: Color, val muted: Color, val line: Color,
    val felt: Color, val feltStrong: Color, val feltSoft: Color, val onFelt: Color,
    val wood: Color, val woodSoft: Color, val danger: Color, val dangerSoft: Color,
    val portes: Color, val plakoto: Color, val fevga: Color,
    /** Two-player charts: blue and orange, checked to stay apart for colour-blind readers too. */
    val seriesA: Color, val seriesB: Color,
)

val LightTavli = TavliColors(
    bg = Color(0xFFF5F0E6), surface = Color(0xFFFFFDF8), surface2 = Color(0xFFEFE7D8), ink = Color(0xFF2A2118),
    muted = Color(0xFF74685A), line = Color(0xFFE2D7C3), felt = Color(0xFF1F6B4F), feltStrong = Color(0xFF155238),
    feltSoft = Color(0xFFDCEFE5), onFelt = Color.White, wood = Color(0xFF8A5A2B), woodSoft = Color(0xFFF3E3CF),
    danger = Color(0xFFB4372B), dangerSoft = Color(0xFFF8E1DD), portes = Color(0xFFB7791F), plakoto = Color(0xFF2B6CB0),
    fevga = Color(0xFFB83280), seriesA = Color(0xFF2A78D6), seriesB = Color(0xFFEB6834),
)

val DarkTavli = TavliColors(
    bg = Color(0xFF15120E), surface = Color(0xFF1E1A15), surface2 = Color(0xFF29231C), ink = Color(0xFFF1E9DC),
    muted = Color(0xFFA99C8A), line = Color(0xFF3A3128), felt = Color(0xFF3FA57C), feltStrong = Color(0xFF5CC496),
    feltSoft = Color(0xFF183528), onFelt = Color(0xFF0D1F17), wood = Color(0xFFD39B5F), woodSoft = Color(0xFF3A2A1A),
    danger = Color(0xFFEF7C6E), dangerSoft = Color(0xFF3D1F1B), portes = Color(0xFFE6B350), plakoto = Color(0xFF6EA8E6),
    fevga = Color(0xFFE57AB8), seriesA = Color(0xFF3987E5), seriesB = Color(0xFFD95926),
)

val LocalTavli = staticCompositionLocalOf { LightTavli }

@Composable
fun TavliTheme(dark: Boolean, content: @Composable () -> Unit) {
    val c = if (dark) DarkTavli else LightTavli
    // Dialogs, menus and switches draw from the surfaceContainer colours; left unset they are
    // Material's lavender defaults, so they are all mapped to the app's own surfaces.
    val scheme = (if (dark) darkColorScheme() else lightColorScheme()).copy(
        primary = c.felt, onPrimary = c.onFelt, background = c.bg, onBackground = c.ink,
        surface = c.surface, onSurface = c.ink, surfaceVariant = c.surface2, onSurfaceVariant = c.muted,
        surfaceContainerLowest = c.surface, surfaceContainerLow = c.surface, surfaceContainer = c.surface,
        surfaceContainerHigh = c.surface, surfaceContainerHighest = c.surface2, surfaceBright = c.surface, surfaceDim = c.bg,
        surfaceTint = c.surface, error = c.danger, outline = c.line, outlineVariant = c.line,
        secondaryContainer = c.feltSoft, onSecondaryContainer = c.felt,
    )
    androidx.compose.runtime.CompositionLocalProvider(LocalTavli provides c) {
        MaterialTheme(colorScheme = scheme, typography = TavliType) {
            // Lines as tall as their own text needs; Material's fixed 24sp left gaps in small text. Set here and
            // not in TavliType, because text field labels animate between styles and cannot mix em with sp.
            ProvideTextStyle(TavliType.bodyLarge.copy(lineHeight = 1.4.em), content)
        }
    }
}

val T: TavliColors @Composable get() = LocalTavli.current

/** Material's text styles without their wide letter spacing, which reads airier than the website and cost the tab labels room. */
private val TavliType = Typography().run {
    copy(
        bodyLarge = bodyLarge.copy(letterSpacing = 0.sp), bodyMedium = bodyMedium.copy(letterSpacing = 0.sp),
        bodySmall = bodySmall.copy(letterSpacing = 0.sp), labelLarge = labelLarge.copy(letterSpacing = 0.sp),
        labelMedium = labelMedium.copy(letterSpacing = 0.sp), labelSmall = labelSmall.copy(letterSpacing = 0.sp),
        titleMedium = titleMedium.copy(letterSpacing = 0.sp), titleSmall = titleSmall.copy(letterSpacing = 0.sp),
    )
}

package com.dukaanai.app.core.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

val EmeraldPrimary = Color(0xFF0F6A51)
val EmeraldDark = Color(0xFF2CB38C)
val SaffronAccent = Color(0xFFC85A17)
val SaffronDark = Color(0xFFE58C4E)

val IvoryBackground = Color(0xFFFAF8F4)
val SurfaceWhite = Color(0xFFFFFFFF)
val SurfaceWarm = Color(0xFFF1EDE5)
val InkPrimary = Color(0xFF171C19)
val InkSecondary = Color(0xFF5D6660)
val HairlineLight = Color(0xFFE4DFD5)

val DarkBackground = Color(0xFF111513)
val DarkSurface = Color(0xFF1A201D)
val DarkSurfaceAlt = Color(0xFF232B27)
val DarkInk = Color(0xFFEFF3F0)
val DarkInkMuted = Color(0xFF99A69E)
val HairlineDark = Color(0xFF2C3630)

val DangerRed = Color(0xFFB42318)
val DangerRedDark = Color(0xFFF26D61)
val WarningAmber = Color(0xFFB45309)

private val LightColors = lightColorScheme(
    primary = EmeraldPrimary,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFE3F2ED),
    onPrimaryContainer = Color(0xFF094232),
    secondary = SaffronAccent,
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFFCEEE4),
    onSecondaryContainer = Color(0xFF6B2D08),
    background = IvoryBackground,
    onBackground = InkPrimary,
    surface = SurfaceWhite,
    onSurface = InkPrimary,
    surfaceVariant = SurfaceWarm,
    onSurfaceVariant = InkSecondary,
    outline = HairlineLight,
    outlineVariant = HairlineLight,
    error = DangerRed,
    onError = Color.White,
)

private val DarkColors = darkColorScheme(
    primary = EmeraldDark,
    onPrimary = Color(0xFF06291E),
    primaryContainer = Color(0xFF16382D),
    onPrimaryContainer = Color(0xFFADE5D2),
    secondary = SaffronDark,
    onSecondary = Color(0xFF3E1904),
    secondaryContainer = Color(0xFF422312),
    onSecondaryContainer = Color(0xFFFBD8BC),
    background = DarkBackground,
    onBackground = DarkInk,
    surface = DarkSurface,
    onSurface = DarkInk,
    surfaceVariant = DarkSurfaceAlt,
    onSurfaceVariant = DarkInkMuted,
    outline = HairlineDark,
    outlineVariant = HairlineDark,
    error = DangerRedDark,
    onError = Color(0xFF3A0B07),
)

private val DukaanTypography = Typography(
    headlineLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 28.sp,
        lineHeight = 34.sp,
        letterSpacing = (-0.5).sp,
    ),
    headlineMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 22.sp,
        lineHeight = 28.sp,
        letterSpacing = (-0.3).sp,
    ),
    titleLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 18.sp,
        lineHeight = 24.sp,
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 20.sp,
    ),
    bodyLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 15.sp,
        lineHeight = 22.sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 13.5.sp,
        lineHeight = 19.sp,
    ),
    labelLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 14.sp,
        lineHeight = 18.sp,
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
    ),
)

private val DukaanShapes = Shapes(
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(14.dp),
    large = RoundedCornerShape(18.dp),
    extraLarge = RoundedCornerShape(24.dp),
)

enum class ThemeMode { SYSTEM, LIGHT, DARK }

@Composable
fun DukaanAITheme(
    themeMode: ThemeMode = ThemeMode.SYSTEM,
    content: @Composable () -> Unit,
) {
    val useDark = when (themeMode) {
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }
    MaterialTheme(
        colorScheme = if (useDark) DarkColors else LightColors,
        typography = DukaanTypography,
        shapes = DukaanShapes,
        content = content,
    )
}

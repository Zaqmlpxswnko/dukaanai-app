package com.dukaanai.app.core.util

import android.content.Context
import android.content.Intent
import android.graphics.*
import android.net.Uri
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import androidx.core.content.FileProvider
import com.dukaanai.app.data.model.PosterPaletteDto
import java.io.File
import java.io.FileOutputStream

/**
 * Native on-device promotional poster PNG renderer.
 * Uses Android's built-in Noto fonts (English, Hindi Devanagari, Urdu Nastaliq/Naskh),
 * embeds real Photo Picker images instantaneously offline, and saves/shares crisp PNGs.
 */
object PosterRenderer {

    private fun parseColor(hex: String, fallback: Int): Int =
        runCatching { Color.parseColor(hex) }.getOrDefault(fallback)

    private fun contrastInk(bgColor: Int): Int {
        val lum = 0.2126 * Color.red(bgColor) / 255.0 +
            0.7152 * Color.green(bgColor) / 255.0 +
            0.0722 * Color.blue(bgColor) / 255.0
        return if (lum > 0.52) Color.parseColor("#171B19") else Color.WHITE
    }

    private fun decodeBitmap(context: Context, uri: Uri?): Bitmap? {
        if (uri == null) return null
        return runCatching {
            context.contentResolver.openInputStream(uri)?.use { stream ->
                BitmapFactory.decodeStream(stream)
            }
        }.getOrNull()
    }

    fun renderPosterBitmap(
        context: Context,
        businessName: String,
        productName: String,
        priceText: String,
        offerText: String,
        headline: String,
        subheadline: String,
        language: String,
        format: String,
        palette: PosterPaletteDto,
        photoUri: Uri?,
    ): Bitmap {
        val (w, h) = when (format) {
            "story" -> 1080 to 1920
            "landscape" -> 1200 to 628
            else -> 1080 to 1080
        }
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)

        val bg = parseColor(palette.bg, Color.parseColor("#FAF8F4"))
        val surface = parseColor(palette.surface, Color.WHITE)
        val primary = parseColor(palette.primary, Color.parseColor("#0F6A51"))
        val accent = parseColor(palette.accent, Color.parseColor("#C85A17"))
        val ink = parseColor(palette.ink, Color.parseColor("#171B19"))
        val ctaInk = contrastInk(primary)
        val accentInk = contrastInk(accent)

        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        canvas.drawColor(bg)

        // Top brand bar
        paint.color = primary
        canvas.drawRect(0f, 0f, w.toFloat(), 14f, paint)

        val isLand = format == "landscape"
        val isStory = format == "story"
        val box = when {
            isLand -> RectF(64f, 84f, 524f, 544f)
            isStory -> RectF(96f, 380f, 984f, 1160f)
            else -> RectF(110f, 240f, 970f, 710f)
        }

        // Photo frame with rounded clipping
        val photo = decodeBitmap(context, photoUri)
        canvas.save()
        val clipPath = Path().apply { addRoundRect(box, 28f, 28f, Path.Direction.CW) }
        canvas.clipPath(clipPath)
        if (photo != null) {
            val scale = maxOf(box.width() / photo.width, box.height() / photo.height)
            val dw = photo.width * scale
            val dh = photo.height * scale
            val dst = RectF(box.centerX() - dw / 2f, box.centerY() - dh / 2f, box.centerX() + dw / 2f, box.centerY() + dh / 2f)
            canvas.drawBitmap(photo, null, dst, paint)
        } else {
            paint.color = surface
            canvas.drawRect(box, paint)
            paint.color = Color.argb(32, Color.red(primary), Color.green(primary), Color.blue(primary))
            canvas.drawCircle(box.centerX(), box.centerY(), minOf(box.width(), box.height()) * 0.25f, paint)
            val tp = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                color = primary
                textSize = 136f
                typeface = Typeface.DEFAULT_BOLD
                textAlign = Paint.Align.CENTER
            }
            val letter = (productName.trim().firstOrNull() ?: 'D').uppercase()
            canvas.drawText(letter, box.centerX(), box.centerY() + 46f, tp)
        }
        canvas.restore()

        // Frame border
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 3f
        paint.color = Color.argb(55, Color.red(primary), Color.green(primary), Color.blue(primary))
        canvas.drawRoundRect(box, 28f, 28f, paint)
        paint.style = Paint.Style.FILL

        // Offer pill
        if (offerText.isNotBlank()) {
            val pillRect = RectF(box.left + 24f, box.top + 24f, box.left + 310f, box.top + 82f)
            paint.color = accent
            canvas.drawRoundRect(pillRect, 29f, 29f, paint)
            val offerTp = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                color = accentInk
                textSize = 26f
                typeface = Typeface.DEFAULT_BOLD
                textAlign = Paint.Align.CENTER
            }
            canvas.drawText(offerText.take(22), pillRect.centerX(), pillRect.centerY() + 9f, offerTp)
        }

        val ctaLabel = when (language) {
            "hi" -> "अभी ऑर्डर करें"
            "ur" -> "ابھی آرڈر کریں"
            else -> "Order Now"
        }
        val cleanHeadline = headline.ifBlank { productName }
        val cleanSub = subheadline.ifBlank {
            when (language) {
                "hi" -> "हमारी दुकान पर उपलब्ध"
                "ur" -> "ہماری دکان پر دستیاب"
                else -> "Available now at our store"
            }
        }

        fun drawCenteredText(text: String, y: Float, size: Float, colorVal: Int, maxW: Int, bold: Boolean = false, centerX: Float = w / 2f) {
            val tp = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                color = colorVal
                textSize = size
                typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
            }
            val layout = StaticLayout.Builder.obtain(text, 0, text.length, tp, maxW)
                .setAlignment(Layout.Alignment.ALIGN_CENTER)
                .setMaxLines(2)
                .build()
            canvas.save()
            canvas.translate(centerX - maxW / 2f, y)
            layout.draw(canvas)
            canvas.restore()
        }

        if (isLand) {
            val cx = 860f
            drawCenteredText(businessName.ifBlank { "DukaanAI Store" }, 104f, 26f, primary, 520, bold = true, centerX = cx)
            drawCenteredText(cleanHeadline, 168f, 42f, ink, 520, bold = true, centerX = cx)
            drawCenteredText(productName, 290f, 25f, ink, 520, bold = false, centerX = cx)
            drawCenteredText(priceText, 344f, 60f, primary, 520, bold = true, centerX = cx)
            val btn = RectF(cx - 210f, 444f, cx + 210f, 510f)
            paint.color = primary
            canvas.drawRoundRect(btn, 16f, 16f, paint)
            drawCenteredText(ctaLabel, 460f, 25f, ctaInk, 380, bold = true, centerX = cx)
        } else {
            drawCenteredText(businessName.ifBlank { "DukaanAI Store" }, if (isStory) 104f else 66f, if (isStory) 34f else 28f, primary, w - 140, bold = true)
            drawCenteredText(cleanHeadline, if (isStory) 186f else 128f, if (isStory) 52f else 44f, ink, w - 120, bold = true)
            drawCenteredText(priceText, if (isStory) 1240f else 748f, if (isStory) 92f else 76f, primary, w - 120, bold = true)
            drawCenteredText(productName, if (isStory) 1368f else 846f, if (isStory) 34f else 26f, ink, w - 120, bold = true)
            drawCenteredText(cleanSub, if (isStory) 1426f else 890f, if (isStory) 26f else 22f, Color.argb(175, Color.red(ink), Color.green(ink), Color.blue(ink)), w - 140)
            val btnTop = if (isStory) 1548f else 946f
            val btnH = if (isStory) 88f else 68f
            val btn = RectF(190f, btnTop, w - 190f, btnTop + btnH)
            paint.color = primary
            canvas.drawRoundRect(btn, 18f, 18f, paint)
            drawCenteredText(ctaLabel, btnTop + (btnH - 34f) / 2f, if (isStory) 30f else 25f, ctaInk, w - 420, bold = true)
        }

        // Subtle DukaanAI watermark badge
        val wmPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(150, Color.red(ink), Color.green(ink), Color.blue(ink))
            textSize = 18f
            typeface = Typeface.DEFAULT_BOLD
            textAlign = Paint.Align.RIGHT
        }
        canvas.drawText("Made with DukaanAI", w - 28f, h - 24f, wmPaint)

        return bmp
    }

    fun saveAndSharePoster(context: Context, bitmap: Bitmap, filename: String): Result<File> = runCatching {
        val dir = File(context.cacheDir, "shared").apply { mkdirs() }
        val file = File(dir, filename)
        FileOutputStream(file).use { out -> bitmap.compress(Bitmap.CompressFormat.PNG, 96, out) }
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "image/png"
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, "Share Poster"))
        file
    }
}

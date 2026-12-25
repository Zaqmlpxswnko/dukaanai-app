package com.dukaanai.app.core.util

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.text.NumberFormat
import java.util.Locale

object Formatters {
    private val indianLocale = Locale("en", "IN")

    fun inrFromPaise(paise: Long): String {
        val rupees = paise / 100.0
        val fmt = NumberFormat.getCurrencyInstance(indianLocale)
        fmt.maximumFractionDigits = if (paise % 100L == 0L) 0 else 2
        return fmt.format(rupees)
    }

    fun rupeesToPaise(input: String): Long? {
        val cleaned = input.replace("₹", "").replace(",", "").trim()
        val parsed = cleaned.toDoubleOrNull() ?: return null
        if (parsed < 0) return null
        return Math.round(parsed * 100.0)
    }

    fun copyToClipboard(context: Context, label: String, text: String) {
        val cb = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cb.setPrimaryClip(ClipData.newPlainText(label, text))
        Toast.makeText(context, "Copied to clipboard", Toast.LENGTH_SHORT).show()
    }

    fun shareText(context: Context, text: String, preferWhatsApp: Boolean = false) {
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, text)
            if (preferWhatsApp) {
                setPackage("com.whatsapp")
            }
        }
        try {
            context.startActivity(if (preferWhatsApp) intent else Intent.createChooser(intent, "Share via"))
        } catch (_: Exception) {
            // Fallback to system chooser if WhatsApp is not installed
            val fallback = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_TEXT, text)
            }
            context.startActivity(Intent.createChooser(fallback, "Share via"))
        }
    }

    fun openUrl(context: Context, url: String) {
        runCatching {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
            context.startActivity(intent)
        }.onFailure {
            Toast.makeText(context, "No app available to open link", Toast.LENGTH_SHORT).show()
        }
    }

    suspend fun downloadAndShareFile(
        context: Context,
        client: OkHttpClient,
        url: String,
        filename: String,
        mimeType: String,
        authHeader: String? = null,
    ): Result<File> = withContext(Dispatchers.IO) {
        runCatching {
            val reqBuilder = Request.Builder().url(url)
            if (authHeader != null) reqBuilder.header("Authorization", authHeader)
            client.newCall(reqBuilder.build()).execute().use { resp ->
                if (!resp.isSuccessful) error("Download failed (HTTP ${resp.code})")
                val bytes = resp.body?.bytes() ?: error("Empty file response")
                val sharedDir = File(context.cacheDir, "shared").apply { mkdirs() }
                val outFile = File(sharedDir, filename)
                outFile.writeBytes(bytes)
                val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", outFile)
                withContext(Dispatchers.Main) {
                    val shareIntent = Intent(Intent.ACTION_SEND).apply {
                        type = mimeType
                        putExtra(Intent.EXTRA_STREAM, uri)
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                    context.startActivity(Intent.createChooser(shareIntent, "Share $filename"))
                }
                outFile
            }
        }
    }

    suspend fun saveTextReportAndShare(context: Context, filename: String, content: String, mimeType: String = "text/csv") {
        withContext(Dispatchers.IO) {
            val sharedDir = File(context.cacheDir, "shared").apply { mkdirs() }
            val outFile = File(sharedDir, filename)
            outFile.writeText(content)
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", outFile)
            withContext(Dispatchers.Main) {
                val shareIntent = Intent(Intent.ACTION_SEND).apply {
                    type = mimeType
                    putExtra(Intent.EXTRA_STREAM, uri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                context.startActivity(Intent.createChooser(shareIntent, "Export $filename"))
            }
        }
    }
}

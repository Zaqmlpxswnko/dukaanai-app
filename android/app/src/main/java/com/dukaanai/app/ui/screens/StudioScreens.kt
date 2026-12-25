package com.dukaanai.app.ui.screens

import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.dukaanai.app.core.AppContainer
import com.dukaanai.app.core.i18n.LanguageRegistry
import com.dukaanai.app.core.i18n.LocalStrings
import com.dukaanai.app.core.network.NetworkClient
import com.dukaanai.app.core.util.Formatters
import com.dukaanai.app.data.model.*
import com.dukaanai.app.ui.components.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.toRequestBody

@Composable
fun StudioScreen(
    container: AppContainer,
    initialTab: Int = 0,
    prefillProduct: String = "",
    selectedLanguage: String,
    onUpgradeClick: () -> Unit,
) {
    var tabIndex by remember { mutableIntStateOf(initialTab) }
    Column(modifier = Modifier.fillMaxSize()) {
        TabRow(selectedTabIndex = tabIndex) {
            Tab(selected = tabIndex == 0, onClick = { tabIndex = 0 }, text = { Text("Poster Studio") })
            Tab(selected = tabIndex == 1, onClick = { tabIndex = 1 }, text = { Text("Marketing Copy") })
        }
        if (tabIndex == 0) {
            PosterGeneratorTab(container, prefillProduct, selectedLanguage, onUpgradeClick)
        } else {
            MarketingAssistantTab(container, prefillProduct, selectedLanguage)
        }
    }
}

private suspend fun uploadPickedImage(container: AppContainer, context: android.content.Context, uri: Uri): String {
    return withContext(Dispatchers.IO) {
        val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            ?: error("Could not read selected image")
        val mime = context.contentResolver.getType(uri) ?: "image/jpeg"
        val part = MultipartBody.Part.createFormData(
            "file",
            "upload.jpg",
            bytes.toRequestBody(mime.toMediaType()),
        )
        container.api.uploadImage(part).url
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PosterGeneratorTab(
    container: AppContainer,
    prefillProduct: String,
    defaultLang: String,
    onUpgradeClick: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val strings = LocalStrings.current

    var templates by remember { mutableStateOf<List<PosterTemplateDto>>(emptyList()) }
    var posters by remember { mutableStateOf<List<PosterDto>>(emptyList()) }
    var watermarkRequired by remember { mutableStateOf(true) }
    var selectedTemplate by remember { mutableStateOf<PosterTemplateDto?>(null) }

    var productName by remember { mutableStateOf(prefillProduct) }
    var priceText by remember { mutableStateOf("") }
    var offerText by remember { mutableStateOf("") }
    var language by remember { mutableStateOf(defaultLang) }
    var format by remember { mutableStateOf("square") }
    var uploadedImageUrl by remember { mutableStateOf<String?>(null) }
    var uploading by remember { mutableStateOf(false) }

    var generating by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var activePoster by remember { mutableStateOf<PosterDto?>(null) }
    var showEditDialog by remember { mutableStateOf(false) }

    val photoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            uploading = true
            error = null
            scope.launch {
                runCatching { uploadPickedImage(container, context, uri) }
                    .onSuccess { uploadedImageUrl = it; Toast.makeText(context, "Image uploaded", Toast.LENGTH_SHORT).show() }
                    .onFailure { error = NetworkClient.friendlyErrorMessage(it) }
                uploading = false
            }
        }
    }

    fun load() {
        scope.launch {
            runCatching {
                val tpl = container.api.getPosterTemplates()
                val hist = container.api.getPosters()
                Triple(tpl, hist, Unit)
            }.onSuccess { (tpl, hist, _) ->
                templates = tpl.templates
                watermarkRequired = tpl.watermarkRequired
                if (selectedTemplate == null) selectedTemplate = tpl.templates.firstOrNull { !it.locked }
                posters = hist.posters
                if (activePoster == null) activePoster = hist.posters.firstOrNull()
            }.onFailure {
                error = NetworkClient.friendlyErrorMessage(it)
            }
        }
    }

    LaunchedEffect(Unit) { load() }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp, 12.dp, 16.dp, 96.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item {
            SectionCard(title = "Create Promotional Poster") {
                OutlinedTextField(
                    value = productName,
                    onValueChange = { productName = it },
                    label = { Text("Product Name *") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedTextField(
                        value = priceText,
                        onValueChange = { priceText = it },
                        label = { Text("Exact Price * (e.g. ₹499)") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                    OutlinedTextField(
                        value = offerText,
                        onValueChange = { offerText = it },
                        label = { Text("Offer (optional)") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                }

                // Zero-permission Android Photo Picker
                OutlinedButton(
                    onClick = { photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                    enabled = !uploading,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Icon(Icons.Outlined.AddPhotoAlternate, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text(
                        when {
                            uploading -> "Uploading & optimizing photo..."
                            uploadedImageUrl != null -> "Product photo ready (tap to replace)"
                            else -> "Upload Product Photo (optional)"
                        },
                    )
                }

                Text("Language & Format", style = MaterialTheme.typography.labelLarge)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    LanguageRegistry.supported.forEach { lang ->
                        FilterChip(selected = language == lang.code, onClick = { language = lang.code }, label = { Text(lang.nativeLabel) })
                    }
                    listOf("square" to "1:1 Post", "story" to "9:16 Story", "landscape" to "Banner").forEach { (f, lbl) ->
                        FilterChip(selected = format == f, onClick = { format = f }, label = { Text(lbl) })
                    }
                }

                Text("Choose Template", style = MaterialTheme.typography.labelLarge)
                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(templates) { tpl ->
                        val isSel = selectedTemplate?.id == tpl.id
                        val primaryHex = runCatching { Color(android.graphics.Color.parseColor(tpl.defaultPalette.primary)) }.getOrDefault(MaterialTheme.colorScheme.primary)
                        Surface(
                            shape = MaterialTheme.shapes.small,
                            border = BorderStroke(if (isSel) 2.dp else 1.dp, if (isSel) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline),
                            modifier = Modifier
                                .width(134.dp)
                                .clickable {
                                    if (tpl.locked) {
                                        onUpgradeClick()
                                    } else {
                                        selectedTemplate = tpl
                                    }
                                },
                        ) {
                            Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(32.dp)
                                        .clip(RoundedCornerShape(6.dp))
                                        .background(primaryHex),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    if (tpl.locked) {
                                        Icon(Icons.Outlined.Lock, contentDescription = "Premium", tint = Color.White, modifier = Modifier.size(16.dp))
                                    } else if (tpl.festivalTag != null) {
                                        Text(tpl.festivalTag.uppercase(), style = MaterialTheme.typography.labelMedium, color = Color.White)
                                    }
                                }
                                Text(tpl.name, style = MaterialTheme.typography.labelMedium, maxLines = 1)
                                Text(
                                    if (tpl.locked) "PRO / STARTER" else tpl.category.replace("_", " "),
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                )
                            }
                        }
                    }
                }

                if (watermarkRequired) {
                    Text(
                        "Free plan posters include a subtle 'Made with DukaanAI' badge. Upgrade to remove.",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }

                if (!error.isNullOrBlank()) {
                    Text(error!!, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
                }
                if (!message.isNullOrBlank()) {
                    Text(message!!, color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.bodyMedium)
                }

                Button(
                    onClick = {
                        val tpl = selectedTemplate
                        if (tpl == null || productName.isBlank() || priceText.isBlank()) {
                            error = "Please enter product name, price, and select a template."
                            return@Button
                        }
                        generating = true
                        error = null
                        message = null
                        scope.launch {
                            runCatching {
                                container.api.generatePoster(
                                    mapOf(
                                        "templateId" to tpl.id,
                                        "productName" to productName.trim(),
                                        "priceText" to priceText.trim(),
                                        "offerText" to offerText.trim(),
                                        "language" to language,
                                        "format" to format,
                                        "sourceProductImageUrl" to uploadedImageUrl,
                                    ),
                                )
                            }.onSuccess { resp ->
                                activePoster = resp.poster
                                posters = listOf(resp.poster) + posters
                                message = if (resp.meta.isFallback) {
                                    "Poster rendered using verified local layout & copy."
                                } else {
                                    "Poster created with ${resp.meta.provider}!"
                                }
                            }.onFailure { err ->
                                error = NetworkClient.friendlyErrorMessage(err)
                            }
                            generating = false
                        }
                    },
                    enabled = !generating && !uploading,
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                ) {
                    if (generating) {
                        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.onPrimary)
                        Spacer(Modifier.width(8.dp))
                    }
                    Text("Generate Poster")
                }
            }
        }

        if (activePoster != null) {
            val poster = activePoster!!
            item {
                SectionCard(title = "Poster Preview") {
                    AsyncImage(
                        model = poster.imageUrl,
                        contentDescription = poster.productName,
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 240.dp, max = 380.dp)
                            .clip(MaterialTheme.shapes.small)
                            .background(MaterialTheme.colorScheme.surfaceVariant),
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(onClick = { showEditDialog = true }, modifier = Modifier.weight(1f)) {
                            Icon(Icons.Outlined.Edit, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Edit Text")
                        }
                        Button(
                            onClick = {
                                scope.launch {
                                    val res = Formatters.downloadAndShareFile(
                                        context,
                                        container.okHttpClient,
                                        poster.imageUrl,
                                        "dukaanai-poster-${poster.id.take(8)}.png",
                                        "image/png",
                                    )
                                    res.onFailure { Toast.makeText(context, it.message, Toast.LENGTH_SHORT).show() }
                                }
                            },
                            modifier = Modifier.weight(1f),
                        ) {
                            Icon(Icons.Outlined.Share, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(strings.share)
                        }
                    }
                }
            }
        }

        if (posters.isNotEmpty()) {
            item {
                Text("Recent Posters", style = MaterialTheme.typography.titleMedium)
            }
            item {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(posters) { p ->
                        AsyncImage(
                            model = p.imageUrl,
                            contentDescription = p.productName,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .size(110.dp)
                                .clip(MaterialTheme.shapes.small)
                                .clickable { activePoster = p },
                        )
                    }
                }
            }
        }
    }

    if (showEditDialog && activePoster != null) {
        val current = activePoster!!
        var editHeadline by remember { mutableStateOf(current.headline) }
        var editPrice by remember { mutableStateOf(current.priceText) }
        var editOffer by remember { mutableStateOf(current.offerText) }
        var editCta by remember { mutableStateOf(current.ctaText) }
        AlertDialog(
            onDismissRequest = { showEditDialog = false },
            title = { Text("Edit Poster Text") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(editHeadline, { editHeadline = it }, label = { Text("Headline") })
                    OutlinedTextField(editPrice, { editPrice = it }, label = { Text("Price") })
                    OutlinedTextField(editOffer, { editOffer = it }, label = { Text("Offer Badge") })
                    OutlinedTextField(editCta, { editCta = it }, label = { Text("Call to Action") })
                }
            },
            confirmButton = {
                Button(onClick = {
                    scope.launch {
                        runCatching {
                            container.api.updatePoster(
                                current.id,
                                mapOf(
                                    "headline" to editHeadline,
                                    "priceText" to editPrice,
                                    "offerText" to editOffer,
                                    "ctaText" to editCta,
                                ),
                            )
                        }.onSuccess {
                            showEditDialog = false
                            load()
                        }.onFailure {
                            Toast.makeText(context, NetworkClient.friendlyErrorMessage(it), Toast.LENGTH_SHORT).show()
                        }
                    }
                }) { Text("Re-render") }
            },
            dismissButton = {
                TextButton(onClick = { showEditDialog = false }) { Text(strings.cancel) }
            },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun MarketingAssistantTab(
    container: AppContainer,
    prefillProduct: String,
    defaultLang: String,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val strings = LocalStrings.current

    val types = listOf(
        "whatsapp" to "WhatsApp Promo",
        "instagram" to "Instagram Caption",
        "product_description" to "Product Desc",
        "festival_ad" to "Festival Ad",
        "business_description" to "Business Bio",
        "campaign_ideas" to "Campaign Ideas",
    )

    var selectedType by remember { mutableStateOf("whatsapp") }
    var language by remember { mutableStateOf(defaultLang) }
    var tone by remember { mutableStateOf("friendly") }
    var productName by remember { mutableStateOf(prefillProduct) }
    var priceText by remember { mutableStateOf("") }
    var offerText by remember { mutableStateOf("") }
    var festivalName by remember { mutableStateOf("") }
    var details by remember { mutableStateOf("") }

    var busy by remember { mutableStateOf(false) }
    var generated by remember { mutableStateOf<MarketingGenerateResponse?>(null) }
    var history by remember { mutableStateOf<List<MarketingItemDto>>(emptyList()) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        runCatching { container.api.getMarketingHistory() }
            .onSuccess { history = it.items }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp, 12.dp, 16.dp, 96.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item {
            SectionCard(title = "AI Marketing Assistant") {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    types.forEach { (k, label) ->
                        FilterChip(selected = selectedType == k, onClick = { selectedType = k }, label = { Text(label) })
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    LanguageRegistry.supported.forEach { l ->
                        FilterChip(selected = language == l.code, onClick = { language = l.code }, label = { Text(l.nativeLabel) })
                    }
                }
                OutlinedTextField(productName, { productName = it }, label = { Text("Product / Focus Item") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(priceText, { priceText = it }, label = { Text("Price (if any)") }, singleLine = true, modifier = Modifier.weight(1f))
                    OutlinedTextField(offerText, { offerText = it }, label = { Text("Real Offer (optional)") }, singleLine = true, modifier = Modifier.weight(1f))
                }
                if (selectedType == "festival_ad") {
                    OutlinedTextField(festivalName, { festivalName = it }, label = { Text("Festival Name (e.g. Diwali, Eid)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                }
                OutlinedTextField(details, { details = it }, label = { Text("Extra factual details (size, timing, delivery)") }, minLines = 2, modifier = Modifier.fillMaxWidth())

                if (!error.isNullOrBlank()) {
                    Text(error!!, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
                }
                Button(
                    onClick = {
                        busy = true
                        error = null
                        scope.launch {
                            runCatching {
                                container.api.generateMarketing(
                                    mapOf(
                                        "type" to selectedType,
                                        "language" to language,
                                        "tone" to tone,
                                        "productName" to productName.trim().ifBlank { null },
                                        "priceText" to priceText.trim().ifBlank { null },
                                        "offerText" to offerText.trim().ifBlank { null },
                                        "festivalName" to festivalName.trim().ifBlank { null },
                                        "details" to details.trim().ifBlank { null },
                                    ),
                                )
                            }.onSuccess { res ->
                                generated = res
                                history = listOf(res.item) + history
                            }.onFailure { err ->
                                error = NetworkClient.friendlyErrorMessage(err)
                            }
                            busy = false
                        }
                    },
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                ) {
                    if (busy) {
                        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.onPrimary)
                        Spacer(Modifier.width(8.dp))
                    }
                    Text("Generate Copy")
                }
            }
        }

        if (generated != null) {
            val g = generated!!
            item {
                SectionCard(
                    title = "Generated Output",
                    action = {
                        StatusBadge(
                            if (g.meta.isFallback) "Local Template" else g.meta.provider,
                            MaterialTheme.colorScheme.primaryContainer,
                            MaterialTheme.colorScheme.onPrimaryContainer,
                        )
                    },
                ) {
                    if (g.meta.isFallback && !g.meta.fallbackReason.isNullOrBlank()) {
                        DisclaimerBanner(g.meta.fallbackReason)
                    }
                    Text(g.item.outputText, style = MaterialTheme.typography.bodyLarge)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = { Formatters.copyToClipboard(context, "DukaanAI Copy", g.item.outputText) },
                            modifier = Modifier.weight(1f),
                        ) {
                            Icon(Icons.Outlined.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(strings.copy)
                        }
                        Button(
                            onClick = { Formatters.shareText(context, g.item.outputText, preferWhatsApp = selectedType == "whatsapp") },
                            modifier = Modifier.weight(1f),
                        ) {
                            Icon(Icons.Outlined.Share, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(if (selectedType == "whatsapp") "WhatsApp" else strings.share)
                        }
                    }
                }
            }
        }

        if (history.isNotEmpty()) {
            item { Text("Recent Generations", style = MaterialTheme.typography.titleMedium) }
            items(history.take(8)) { item ->
                SectionCard {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(item.type.replace("_", " ").replaceFirstChar { it.uppercase() }, style = MaterialTheme.typography.labelLarge)
                        Text(item.language.uppercase(), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Text(item.outputText, style = MaterialTheme.typography.bodyMedium, maxLines = 4)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TextButton(onClick = { Formatters.copyToClipboard(context, "Copy", item.outputText) }) { Text(strings.copy) }
                        TextButton(onClick = { Formatters.shareText(context, item.outputText) }) { Text(strings.share) }
                    }
                }
            }
        }
    }
}

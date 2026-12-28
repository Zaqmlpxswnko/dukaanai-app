package com.dukaanai.app.ui.screens

import android.graphics.Bitmap
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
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
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.dukaanai.app.core.AppContainer
import com.dukaanai.app.core.i18n.LanguageRegistry
import com.dukaanai.app.core.i18n.LocalStrings
import com.dukaanai.app.core.network.NetworkClient
import com.dukaanai.app.core.util.Formatters
import com.dukaanai.app.core.util.PosterRenderer
import com.dukaanai.app.data.model.*
import com.dukaanai.app.ui.components.*
import kotlinx.coroutines.launch

@Composable
fun StudioScreen(
    container: AppContainer,
    initialTab: Int = 0,
    prefillProduct: String = "",
    selectedLanguage: String,
) {
    var tabIndex by remember { mutableIntStateOf(initialTab) }
    Column(modifier = Modifier.fillMaxSize()) {
        TabRow(selectedTabIndex = tabIndex) {
            Tab(selected = tabIndex == 0, onClick = { tabIndex = 0 }, text = { Text("Poster Studio") })
            Tab(selected = tabIndex == 1, onClick = { tabIndex = 1 }, text = { Text("Marketing Copy") })
        }
        if (tabIndex == 0) {
            PosterGeneratorTab(container, prefillProduct, selectedLanguage)
        } else {
            MarketingAssistantTab(container, prefillProduct, selectedLanguage)
        }
    }
}

private val DefaultTemplates = listOf(
    PosterTemplateDto("kirana_fresh", "Fresh Mart", "kirana", null, PosterPaletteDto("#F4FBF6", "#FFFFFF", "#0F6A51", "#C85A17", "#13201A")),
    PosterTemplateDto("fest_diwali", "Diwali Lights", "festival", "diwali", PosterPaletteDto("#21120E", "#311B14", "#F59E0B", "#B45309", "#FFFBEB")),
    PosterTemplateDto("fest_eid", "Eid Classic", "festival", "eid", PosterPaletteDto("#0C231D", "#13332B", "#D4AF37", "#C85A17", "#F0FDF4")),
    PosterTemplateDto("clothing_atelier", "Boutique", "clothing", null, PosterPaletteDto("#FAF5F0", "#FFFFFF", "#7C2D12", "#B45309", "#1E1714")),
    PosterTemplateDto("bakery_warm", "Warm Oven", "bakery", null, PosterPaletteDto("#FFF6ED", "#FFFFFF", "#9A3412", "#D97706", "#241610")),
    PosterTemplateDto("electronics_pro", "Tech Dark", "electronics", null, PosterPaletteDto("#0F172A", "#182235", "#38BDF8", "#F59E0B", "#F1F5F9")),
    PosterTemplateDto("beauty_glow", "Radiant", "beauty", null, PosterPaletteDto("#FDF2F4", "#FFFFFF", "#9F1239", "#B45309", "#261217")),
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PosterGeneratorTab(
    container: AppContainer,
    prefillProduct: String,
    defaultLang: String,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val strings = LocalStrings.current

    var businessName by remember { mutableStateOf("My Shop") }
    var templates by remember { mutableStateOf(DefaultTemplates) }
    var selectedTemplate by remember { mutableStateOf(DefaultTemplates.first()) }
    var productName by remember { mutableStateOf(prefillProduct.ifBlank { "Fresh Basmati Rice 5kg" }) }
    var priceText by remember { mutableStateOf("₹540") }
    var offerText by remember { mutableStateOf("") }
    var headline by remember { mutableStateOf("") }
    var subheadline by remember { mutableStateOf("") }
    var language by remember { mutableStateOf(defaultLang) }
    var format by remember { mutableStateOf("square") }
    var photoUri by remember { mutableStateOf<Uri?>(null) }
    var previewBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var savedPosters by remember { mutableStateOf<List<PosterDto>>(emptyList()) }
    var saving by remember { mutableStateOf(false) }

    val photoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) photoUri = uri
    }

    LaunchedEffect(Unit) {
        runCatching { container.api.getBusiness() }.onSuccess { businessName = it.business.name }
        runCatching { container.api.getPosterTemplates() }.onSuccess { if (it.templates.isNotEmpty()) templates = it.templates }
        runCatching { container.api.getPosters() }.onSuccess { savedPosters = it.posters }
    }

    // Real-time native EN/HI/UR PNG preview rendered directly on device (works offline!)
    LaunchedEffect(businessName, productName, priceText, offerText, headline, subheadline, language, format, selectedTemplate, photoUri) {
        previewBitmap = PosterRenderer.renderPosterBitmap(
            context = context,
            businessName = businessName,
            productName = productName.ifBlank { "Product" },
            priceText = priceText.ifBlank { "₹0" },
            offerText = offerText,
            headline = headline,
            subheadline = subheadline,
            language = language,
            format = format,
            palette = selectedTemplate.palette,
            photoUri = photoUri,
        )
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp, 12.dp, 16.dp, 96.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        if (previewBitmap != null) {
            item {
                SectionCard(title = "Live Poster Preview") {
                    Image(
                        bitmap = previewBitmap!!.asImageBitmap(),
                        contentDescription = productName,
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 240.dp, max = 360.dp)
                            .clip(MaterialTheme.shapes.small)
                            .background(MaterialTheme.colorScheme.surfaceVariant),
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(
                            onClick = {
                                saving = true
                                scope.launch {
                                    runCatching {
                                        container.api.savePoster(
                                            mapOf(
                                                "productName" to productName.trim().ifBlank { "Product" },
                                                "priceText" to priceText.trim().ifBlank { "₹0" },
                                                "offerText" to offerText.trim(),
                                                "headline" to headline.trim(),
                                                "templateId" to selectedTemplate.id,
                                                "language" to language,
                                                "format" to format,
                                            ),
                                        )
                                        container.api.getPosters()
                                    }.onSuccess {
                                        savedPosters = it.posters
                                        Toast.makeText(context, "Poster saved to your account", Toast.LENGTH_SHORT).show()
                                    }.onFailure {
                                        Toast.makeText(context, NetworkClient.friendlyErrorMessage(it), Toast.LENGTH_SHORT).show()
                                    }
                                    saving = false
                                }
                            },
                            enabled = !saving,
                            modifier = Modifier.weight(1f),
                        ) {
                            Text(if (saving) "Saving..." else strings.save)
                        }
                        Button(
                            onClick = {
                                PosterRenderer.saveAndSharePoster(context, previewBitmap!!, "dukaanai-poster-${System.currentTimeMillis()}.png")
                                    .onFailure { Toast.makeText(context, it.message, Toast.LENGTH_SHORT).show() }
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

        item {
            SectionCard(title = "Customize Poster") {
                OutlinedTextField(productName, { productName = it }, label = { Text("Product Name *") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedTextField(priceText, { priceText = it }, label = { Text("Exact Price *") }, singleLine = true, modifier = Modifier.weight(1f))
                    OutlinedTextField(offerText, { offerText = it }, label = { Text("Offer (optional)") }, singleLine = true, modifier = Modifier.weight(1f))
                }
                OutlinedTextField(headline, { headline = it }, label = { Text("Headline (optional)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(subheadline, { subheadline = it }, label = { Text("Subheadline (optional)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedButton(
                    onClick = { photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Icon(Icons.Outlined.AddPhotoAlternate, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text(if (photoUri != null) "Photo added (tap to replace)" else "Add Product Photo")
                }

                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    LanguageRegistry.supported.forEach { lang ->
                        FilterChip(selected = language == lang.code, onClick = { language = lang.code }, label = { Text(lang.nativeLabel) })
                    }
                    listOf("square" to "1:1 Post", "story" to "9:16 Story", "landscape" to "Banner").forEach { (f, lbl) ->
                        FilterChip(selected = format == f, onClick = { format = f }, label = { Text(lbl) })
                    }
                }

                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(templates) { tpl ->
                        val isSel = selectedTemplate.id == tpl.id
                        val primaryHex = runCatching { Color(android.graphics.Color.parseColor(tpl.palette.primary)) }.getOrDefault(MaterialTheme.colorScheme.primary)
                        Surface(
                            shape = MaterialTheme.shapes.small,
                            border = BorderStroke(if (isSel) 2.dp else 1.dp, if (isSel) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline),
                            modifier = Modifier.width(126.dp).clickable { selectedTemplate = tpl },
                        ) {
                            Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Box(modifier = Modifier.fillMaxWidth().height(28.dp).clip(RoundedCornerShape(6.dp)).background(primaryHex))
                                Text(tpl.name, style = MaterialTheme.typography.labelMedium, maxLines = 1)
                            }
                        }
                    }
                }
            }
        }

        if (savedPosters.isNotEmpty()) {
            item { Text("Saved Posters (${savedPosters.size})", style = MaterialTheme.typography.titleMedium) }
            items(savedPosters.take(6), key = { it.id }) { p ->
                SectionCard {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(p.productName, style = MaterialTheme.typography.titleMedium)
                            Text("${p.priceText} • ${p.language.uppercase()} • ${p.format}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        TextButton(onClick = {
                            productName = p.productName
                            priceText = p.priceText
                            offerText = p.offerText
                            headline = p.headline
                            language = p.language
                            format = p.format
                            templates.firstOrNull { it.id == p.templateId }?.let { selectedTemplate = it }
                        }) { Text("Load") }
                    }
                }
            }
        }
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

    var businessName by remember { mutableStateOf("") }
    var contact by remember { mutableStateOf("") }
    var selectedType by remember { mutableStateOf("whatsapp") }
    var language by remember { mutableStateOf(defaultLang) }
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
        runCatching { container.api.getBusiness() }.onSuccess {
            businessName = it.business.name
            contact = it.business.whatsapp.ifBlank { it.business.phone }
        }
        runCatching { container.api.getMarketingHistory() }.onSuccess { history = it.items }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp, 12.dp, 16.dp, 96.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item {
            SectionCard(title = "Marketing Assistant") {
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
                OutlinedTextField(details, { details = it }, label = { Text("Extra factual details") }, minLines = 2, modifier = Modifier.fillMaxWidth())
                if (!error.isNullOrBlank()) Text(error!!, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)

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
                                        "businessName" to businessName,
                                        "productName" to productName.trim(),
                                        "priceText" to priceText.trim(),
                                        "offerText" to offerText.trim(),
                                        "festivalName" to festivalName.trim(),
                                        "details" to details.trim(),
                                        "contact" to contact,
                                    ),
                                )
                            }.onSuccess { res ->
                                generated = res
                                history = listOf(res.item) + history
                            }.onFailure { err -> error = NetworkClient.friendlyErrorMessage(err) }
                            busy = false
                        }
                    },
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                ) {
                    Text(if (busy) "Generating..." else "Generate Copy")
                }
            }
        }

        if (generated != null) {
            val g = generated!!
            item {
                SectionCard(
                    title = "Generated Output",
                    action = { StatusBadge("Grounded Copy", MaterialTheme.colorScheme.primaryContainer, MaterialTheme.colorScheme.onPrimaryContainer) },
                ) {
                    if (!g.meta.fallbackReason.isNullOrBlank()) DisclaimerBanner(g.meta.fallbackReason)
                    Text(g.item.outputText, style = MaterialTheme.typography.bodyLarge)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = { Formatters.copyToClipboard(context, "DukaanAI Copy", g.item.outputText) }, modifier = Modifier.weight(1f)) {
                            Icon(Icons.Outlined.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(strings.copy)
                        }
                        Button(onClick = { Formatters.shareText(context, g.item.outputText, preferWhatsApp = selectedType == "whatsapp") }, modifier = Modifier.weight(1f)) {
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
            items(history.take(8), key = { it.id }) { item ->
                SectionCard {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(item.type.replace("_", " ").replaceFirstChar { it.uppercase() }, style = MaterialTheme.typography.labelLarge)
                        Text(item.language.uppercase(), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Text(item.outputText, style = MaterialTheme.typography.bodyMedium, maxLines = 4)
                }
            }
        }
    }
}

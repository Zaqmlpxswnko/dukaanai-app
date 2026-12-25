package com.dukaanai.app.ui.screens

import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.dukaanai.app.core.AppContainer
import com.dukaanai.app.core.i18n.LocalStrings
import com.dukaanai.app.core.network.NetworkClient
import com.dukaanai.app.core.util.Formatters
import com.dukaanai.app.data.model.CatalogueDto
import com.dukaanai.app.data.model.ProductDto
import com.dukaanai.app.ui.components.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.toRequestBody

@Composable
fun CatalogueScreen(
    container: AppContainer,
    selectedLanguage: String,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val strings = LocalStrings.current

    var catalogues by remember { mutableStateOf<List<CatalogueDto>>(emptyList()) }
    var selectedCat by remember { mutableStateOf<CatalogueDto?>(null) }
    var products by remember { mutableStateOf<List<ProductDto>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var showNewCatDialog by remember { mutableStateOf(false) }
    var showNewProdDialog by remember { mutableStateOf(false) }
    var exportingPdf by remember { mutableStateOf(false) }

    fun loadCatalogues() {
        loading = true
        error = null
        scope.launch {
            runCatching { container.api.getCatalogues() }
                .onSuccess { catalogues = it.catalogues }
                .onFailure { error = NetworkClient.friendlyErrorMessage(it) }
            loading = false
        }
    }

    fun loadDetail(cat: CatalogueDto) {
        selectedCat = cat
        scope.launch {
            runCatching { container.api.getCatalogueDetail(cat.id) }
                .onSuccess {
                    selectedCat = it.catalogue
                    products = it.products
                }
                .onFailure { Toast.makeText(context, NetworkClient.friendlyErrorMessage(it), Toast.LENGTH_SHORT).show() }
        }
    }

    LaunchedEffect(Unit) { loadCatalogues() }

    if (selectedCat != null) {
        val cat = selectedCat!!
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp, 12.dp, 16.dp, 96.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    IconButton(onClick = { selectedCat = null; loadCatalogues() }) {
                        Icon(Icons.Outlined.ArrowBack, contentDescription = "Back")
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(cat.title, style = MaterialTheme.typography.titleLarge)
                        Text("${products.size} products • ${if (cat.isPublished) "Public" else "Draft"}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Switch(
                        checked = cat.isPublished,
                        onCheckedChange = { next ->
                            scope.launch {
                                runCatching { container.api.updateCatalogue(cat.id, mapOf("isPublished" to next)) }
                                    .onSuccess { loadDetail(cat.copy(isPublished = next)) }
                            }
                        },
                    )
                }
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedButton(
                        onClick = { Formatters.shareText(context, "Browse ${cat.title}: ${cat.publicUrl}", preferWhatsApp = false) },
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(Icons.Outlined.Share, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Share Link", maxLines = 1)
                    }
                    Button(
                        onClick = {
                            exportingPdf = true
                            scope.launch {
                                runCatching { container.api.exportCataloguePdf(cat.id) }
                                    .onSuccess { resp ->
                                        Formatters.downloadAndShareFile(
                                            context,
                                            container.okHttpClient,
                                            resp.pdfUrl,
                                            "catalogue-${cat.slug}.pdf",
                                            "application/pdf",
                                        )
                                    }
                                    .onFailure { Toast.makeText(context, NetworkClient.friendlyErrorMessage(it), Toast.LENGTH_SHORT).show() }
                                exportingPdf = false
                            }
                        },
                        enabled = !exportingPdf,
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(Icons.Outlined.PictureAsPdf, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(if (exportingPdf) "Building..." else "Export PDF", maxLines = 1)
                    }
                }
            }
            item {
                FilledTonalButton(onClick = { showNewProdDialog = true }, modifier = Modifier.fillMaxWidth()) {
                    Icon(Icons.Outlined.Add, contentDescription = null)
                    Spacer(Modifier.width(6.dp))
                    Text(strings.addProduct)
                }
            }
            if (products.isEmpty()) {
                item {
                    SectionCard {
                        Text("No products yet. Add your first product with name, price, and photo.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            items(products, key = { it.id }) { prod ->
                SectionCard {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        if (prod.imageUrls.isNotEmpty()) {
                            AsyncImage(
                                model = prod.imageUrls.first(),
                                contentDescription = prod.name,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.size(64.dp).clip(RoundedCornerShape(10.dp)),
                            )
                        } else {
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = MaterialTheme.colorScheme.primaryContainer,
                                modifier = Modifier.size(64.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Text(prod.name.take(1).uppercase(), style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.primary)
                                }
                            }
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(prod.name, style = MaterialTheme.typography.titleMedium)
                            Text("${prod.category} • per ${prod.unit}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(Formatters.inrFromPaise(prod.pricePaise), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                        }
                        IconButton(onClick = {
                            scope.launch {
                                runCatching { container.api.deleteProduct(prod.id) }
                                    .onSuccess { loadDetail(cat) }
                            }
                        }) {
                            Icon(Icons.Outlined.DeleteOutline, contentDescription = "Delete product")
                        }
                    }
                }
            }
        }
    } else {
        when {
            loading && catalogues.isEmpty() -> LoadingStateView("Loading catalogues...")
            error != null && catalogues.isEmpty() -> ErrorStateView(error!!, ::loadCatalogues)
            else -> LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp, 12.dp, 16.dp, 96.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("Product Catalogues", style = MaterialTheme.typography.headlineMedium)
                        Button(onClick = { showNewCatDialog = true }) {
                            Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("New")
                        }
                    }
                }
                if (catalogues.isEmpty()) {
                    item {
                        SectionCard {
                            Text("Create a mobile-friendly catalogue with shareable link and PDF export.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
                items(catalogues, key = { it.id }) { cat ->
                    SectionCard(modifier = Modifier.clickable { loadDetail(cat) }) {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(cat.title, style = MaterialTheme.typography.titleMedium)
                                Text("${cat.productCount} products • ${cat.viewCount} views", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            StatusBadge(
                                if (cat.isPublished) "Published" else "Draft",
                                if (cat.isPublished) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant,
                                if (cat.isPublished) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            TextButton(onClick = { Formatters.copyToClipboard(context, "Catalogue link", cat.publicUrl) }) { Text("Copy Link") }
                            TextButton(onClick = { Formatters.openUrl(context, cat.publicUrl) }) { Text("Preview") }
                        }
                    }
                }
            }
        }
    }

    if (showNewCatDialog) {
        var title by remember { mutableStateOf("") }
        var desc by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showNewCatDialog = false },
            title = { Text("New Catalogue") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(title, { title = it }, label = { Text("Catalogue Title *") })
                    OutlinedTextField(desc, { desc = it }, label = { Text("Description (optional)") })
                }
            },
            confirmButton = {
                Button(onClick = {
                    if (title.trim().length < 2) return@Button
                    scope.launch {
                        runCatching {
                            container.api.createCatalogue(
                                mapOf("title" to title.trim(), "description" to desc.trim(), "language" to selectedLanguage, "isPublished" to true),
                            )
                        }.onSuccess {
                            showNewCatDialog = false
                            loadCatalogues()
                        }.onFailure { Toast.makeText(context, NetworkClient.friendlyErrorMessage(it), Toast.LENGTH_SHORT).show() }
                    }
                }) { Text("Create") }
            },
            dismissButton = { TextButton(onClick = { showNewCatDialog = false }) { Text(strings.cancel) } },
        )
    }

    if (showNewProdDialog && selectedCat != null) {
        var name by remember { mutableStateOf("") }
        var price by remember { mutableStateOf("") }
        var category by remember { mutableStateOf("General") }
        var unit by remember { mutableStateOf("piece") }
        var description by remember { mutableStateOf("") }
        var imageUrls by remember { mutableStateOf<List<String>>(emptyList()) }
        var uploading by remember { mutableStateOf(false) }

        val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(4)) { uris ->
            if (uris.isNotEmpty()) {
                uploading = true
                scope.launch {
                    val uploaded = mutableListOf<String>()
                    for (uri in uris) {
                        runCatching {
                            withContext(Dispatchers.IO) {
                                val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: return@withContext null
                                val mime = context.contentResolver.getType(uri) ?: "image/jpeg"
                                val part = MultipartBody.Part.createFormData("file", "prod.jpg", bytes.toRequestBody(mime.toMediaType()))
                                container.api.uploadImage(part).url
                            }
                        }.getOrNull()?.let { uploaded.add(it) }
                    }
                    imageUrls = uploaded
                    uploading = false
                }
            }
        }

        AlertDialog(
            onDismissRequest = { showNewProdDialog = false },
            title = { Text(strings.addProduct) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(name, { name = it }, label = { Text("Product Name *") })
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(price, { price = it }, label = { Text("Price ₹ *") }, modifier = Modifier.weight(1f))
                        OutlinedTextField(unit, { unit = it }, label = { Text("Unit") }, modifier = Modifier.weight(1f))
                    }
                    OutlinedTextField(category, { category = it }, label = { Text("Category") })
                    OutlinedTextField(description, { description = it }, label = { Text("Description") })
                    OutlinedButton(onClick = { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }) {
                        Text(if (uploading) "Uploading..." else "Add Photos (${imageUrls.size})")
                    }
                }
            },
            confirmButton = {
                Button(
                    enabled = !uploading,
                    onClick = {
                        val paise = Formatters.rupeesToPaise(price) ?: return@Button
                        if (name.isBlank()) return@Button
                        scope.launch {
                            runCatching {
                                container.api.createProduct(
                                    mapOf(
                                        "catalogueId" to selectedCat!!.id,
                                        "name" to name.trim(),
                                        "category" to category.trim().ifBlank { "General" },
                                        "pricePaise" to paise,
                                        "unit" to unit.trim().ifBlank { "piece" },
                                        "description" to description.trim(),
                                        "imageUrls" to imageUrls,
                                    ),
                                )
                            }.onSuccess {
                                showNewProdDialog = false
                                loadDetail(selectedCat!!)
                            }.onFailure { Toast.makeText(context, NetworkClient.friendlyErrorMessage(it), Toast.LENGTH_SHORT).show() }
                        }
                    },
                ) { Text(strings.save) }
            },
            dismissButton = { TextButton(onClick = { showNewProdDialog = false }) { Text(strings.cancel) } },
        )
    }
}

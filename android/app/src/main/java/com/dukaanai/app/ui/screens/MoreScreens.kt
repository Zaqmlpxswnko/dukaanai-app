package com.dukaanai.app.ui.screens

import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.dukaanai.app.core.AppContainer
import com.dukaanai.app.core.i18n.LanguageRegistry
import com.dukaanai.app.core.i18n.LocalStrings
import com.dukaanai.app.core.network.NetworkClient
import com.dukaanai.app.core.theme.ThemeMode
import com.dukaanai.app.core.util.Formatters
import com.dukaanai.app.data.model.AnalyticsResponse
import com.dukaanai.app.data.model.BusinessDto
import com.dukaanai.app.data.model.PlansResponse
import com.dukaanai.app.ui.components.*
import kotlinx.coroutines.launch

@Composable
fun AnalyticsScreen(container: AppContainer) {
    var days by remember { mutableIntStateOf(30) }
    var data by remember { mutableStateOf<AnalyticsResponse?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(days) {
        error = null
        runCatching { container.api.getAnalytics(days) }
            .onSuccess { data = it }
            .onFailure { error = NetworkClient.friendlyErrorMessage(it) }
    }

    when {
        data == null && error == null -> LoadingStateView("Loading analytics...")
        error != null -> ErrorStateView(error!!) { days = 30 }
        data != null -> {
            val a = data!!
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp, 12.dp, 16.dp, 96.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                item { Text("Business Analytics", style = MaterialTheme.typography.headlineMedium) }
                item { DisclaimerBanner(a.disclaimer) }
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(7, 30, 90).forEach { d ->
                            FilterChip(selected = days == d, onClick = { days = d }, label = { Text("${d}d") })
                        }
                    }
                }
                item {
                    SectionCard(title = "Recorded Sales (${a.days} days)") { SalesBarChart(points = a.daily) }
                }
                item {
                    MetricCard("Published Catalogues", a.cataloguesCount.toString(), modifier = Modifier.fillMaxWidth())
                }
                item {
                    SectionCard(title = "Payment Breakdown") {
                        if (a.paymentBreakdown.isEmpty()) Text("No order data yet.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        a.paymentBreakdown.forEach { pb ->
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("${pb.paymentStatus.uppercase()} (${pb.count})", style = MaterialTheme.typography.bodyMedium)
                                Text(Formatters.inrFromPaise(pb.amountPaise), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun SubscriptionScreen(container: AppContainer) {
    var plansResp by remember { mutableStateOf<PlansResponse?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        runCatching { container.api.getPlans() }
            .onSuccess { plansResp = it }
            .onFailure { error = NetworkClient.friendlyErrorMessage(it) }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp, 12.dp, 16.dp, 96.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { Text("Plans & Billing", style = MaterialTheme.typography.headlineMedium) }
        plansResp?.disclosure?.let { item { DisclaimerBanner(it) } }
        if (!error.isNullOrBlank()) item { Text(error!!, color = MaterialTheme.colorScheme.error) }
        items(plansResp?.plans.orEmpty()) { plan ->
            Surface(
                shape = MaterialTheme.shapes.medium,
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text(plan.displayName, style = MaterialTheme.typography.titleLarge)
                        Text(plan.priceLabel, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
                    }
                    Text(plan.description, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    plan.highlights.forEach { h -> Text("• $h", style = MaterialTheme.typography.bodyMedium) }
                    StatusBadge("ACTIVE PLAN", MaterialTheme.colorScheme.primaryContainer, MaterialTheme.colorScheme.onPrimaryContainer)
                }
            }
        }
    }
}

@Composable
fun SettingsAndPrivacyScreen(
    container: AppContainer,
    selectedLanguage: String,
    themeMode: ThemeMode,
    onLanguageChanged: (String) -> Unit,
    onThemeChanged: (ThemeMode) -> Unit,
    onOpenSubscriptions: () -> Unit,
    onOpenAnalytics: () -> Unit,
    onLoggedOut: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val strings = LocalStrings.current

    var business by remember { mutableStateOf<BusinessDto?>(null) }
    var showDeleteDialog by remember { mutableStateOf(false) }
    var showTicketDialog by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        runCatching { container.api.getBusiness() }.onSuccess { business = it.business }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp, 12.dp, 16.dp, 96.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { Text("Settings & Privacy", style = MaterialTheme.typography.headlineMedium) }

        if (business != null) {
            val b = business!!
            item {
                SectionCard(title = b.name) {
                    Text("${b.category.replace("_", " ")} • ${b.city}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(container.firebaseAuth.currentUser?.email ?: "", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }

        item {
            SectionCard(title = "Language & Appearance") {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    LanguageRegistry.supported.forEach { l ->
                        FilterChip(selected = selectedLanguage == l.code, onClick = { onLanguageChanged(l.code) }, label = { Text(l.nativeLabel) })
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(ThemeMode.SYSTEM to "System", ThemeMode.LIGHT to "Light", ThemeMode.DARK to "Dark").forEach { (m, lbl) ->
                        FilterChip(selected = themeMode == m, onClick = { onThemeChanged(m) }, label = { Text(lbl) })
                    }
                }
            }
        }

        item {
            SectionCard(title = "Business Tools") {
                ListItem(
                    headlineContent = { Text("Analytics & Reports") },
                    leadingContent = { Icon(Icons.Outlined.BarChart, null) },
                    trailingContent = { TextButton(onClick = onOpenAnalytics) { Text("Open") } },
                )
                ListItem(
                    headlineContent = { Text("Plans & Billing") },
                    leadingContent = { Icon(Icons.Outlined.WorkspacePremium, null) },
                    trailingContent = { TextButton(onClick = onOpenSubscriptions) { Text("View") } },
                )
            }
        }

        item {
            SectionCard(title = "Privacy, Support & Data") {
                OutlinedButton(onClick = { Formatters.openUrl(context, "${container.apiBaseUrl}privacy") }, modifier = Modifier.fillMaxWidth()) {
                    Text("View Privacy Policy")
                }
                OutlinedButton(onClick = { showTicketDialog = true }, modifier = Modifier.fillMaxWidth()) {
                    Text("Contact Support")
                }
                OutlinedButton(onClick = {
                    scope.launch {
                        runCatching {
                            val resp = container.api.exportUserData()
                            val json = resp.body()?.string() ?: error("Empty export")
                            Formatters.saveTextReportAndShare(context, "dukaanai-data-export.json", json, "application/json")
                        }.onFailure { Toast.makeText(context, NetworkClient.friendlyErrorMessage(it), Toast.LENGTH_SHORT).show() }
                    }
                }, modifier = Modifier.fillMaxWidth()) {
                    Text("Export My Data (JSON)")
                }
                TextButton(onClick = { showDeleteDialog = true }, modifier = Modifier.fillMaxWidth()) {
                    Text("Delete All My Data", color = MaterialTheme.colorScheme.error)
                }
                HorizontalDivider()
                Button(
                    onClick = {
                        container.firebaseAuth.signOut()
                        container.sessionStore.clearSession()
                        onLoggedOut()
                    },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Icon(Icons.AutoMirrored.Outlined.Logout, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(strings.logout)
                }
            }
        }
    }

    if (showTicketDialog) {
        var subject by remember { mutableStateOf("") }
        var body by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showTicketDialog = false },
            title = { Text("Contact Support") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(subject, { subject = it }, label = { Text("Subject") })
                    OutlinedTextField(body, { body = it }, label = { Text("How can we help?") }, minLines = 3)
                }
            },
            confirmButton = {
                Button(onClick = {
                    scope.launch {
                        runCatching { container.api.submitTicket(mapOf("subject" to subject.trim(), "message" to body.trim())) }
                            .onSuccess {
                                showTicketDialog = false
                                Toast.makeText(context, "Support request submitted", Toast.LENGTH_SHORT).show()
                            }
                            .onFailure { Toast.makeText(context, NetworkClient.friendlyErrorMessage(it), Toast.LENGTH_SHORT).show() }
                    }
                }) { Text("Submit") }
            },
            dismissButton = { TextButton(onClick = { showTicketDialog = false }) { Text(strings.cancel) } },
        )
    }

    if (showDeleteDialog) {
        var confirm by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showDeleteDialog = false },
            title = { Text("Delete All Data?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("This permanently deletes your business profile, catalogues, products, posters, customers, and orders.")
                    OutlinedTextField(confirm, { confirm = it }, label = { Text("Type DELETE to confirm") })
                }
            },
            confirmButton = {
                Button(
                    enabled = confirm == "DELETE",
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                    onClick = {
                        scope.launch {
                            runCatching { container.api.deleteAccountData(mapOf("confirmText" to "DELETE")) }
                                .onSuccess {
                                    container.firebaseAuth.signOut()
                                    container.sessionStore.clearSession()
                                    showDeleteDialog = false
                                    onLoggedOut()
                                }
                                .onFailure { Toast.makeText(context, NetworkClient.friendlyErrorMessage(it), Toast.LENGTH_LONG).show() }
                        }
                    },
                ) { Text("Delete Forever") }
            },
            dismissButton = { TextButton(onClick = { showDeleteDialog = false }) { Text(strings.cancel) } },
        )
    }
}

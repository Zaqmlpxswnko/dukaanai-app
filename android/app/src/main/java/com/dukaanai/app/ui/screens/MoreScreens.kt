package com.dukaanai.app.ui.screens

import android.app.Activity
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.dukaanai.app.billing.PlayBillingManager
import com.dukaanai.app.core.AppContainer
import com.dukaanai.app.core.i18n.LanguageRegistry
import com.dukaanai.app.core.i18n.LocalStrings
import com.dukaanai.app.core.network.NetworkClient
import com.dukaanai.app.core.theme.ThemeMode
import com.dukaanai.app.core.util.Formatters
import com.dukaanai.app.data.model.*
import com.dukaanai.app.ui.components.*
import kotlinx.coroutines.launch

@Composable
fun AnalyticsScreen(container: AppContainer, onUpgradeClick: () -> Unit) {
    val scope = rememberCoroutineScope()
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
                    if (!a.advancedUnlocked && days > 7) {
                        TextButton(onClick = onUpgradeClick) {
                            Text("Showing 7 days on Free plan. Upgrade for 30/90-day analytics.")
                        }
                    }
                }
                item {
                    SectionCard(title = "Recorded Sales (${a.effectiveDays} days)") {
                        SalesBarChart(points = a.daily)
                    }
                }
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        MetricCard("Catalogue Views", a.catalogueStats.totalViews.toString(), "${a.catalogueStats.totalShares} shares", modifier = Modifier.weight(1f))
                        MetricCard("Referrals", a.referralCount.toString(), "Rewarded shops", modifier = Modifier.weight(1f))
                    }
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
    val context = LocalContext.current
    val activity = context as? Activity
    val scope = rememberCoroutineScope()
    val strings = LocalStrings.current

    var plansResp by remember { mutableStateOf<PlansResponse?>(null) }
    var currentEnt by remember { mutableStateOf<EntitlementDto?>(null) }
    var pendingPlanConfirm by remember { mutableStateOf<PlanDto?>(null) }
    var message by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    val billingManager = remember {
        PlayBillingManager(context) { productId, purchaseToken ->
            val matching = plansResp?.plans?.firstOrNull { it.playProductId == productId } ?: return@PlayBillingManager
            scope.launch {
                runCatching {
                    container.api.verifyGooglePlayPurchase(
                        mapOf("planCode" to matching.code, "productId" to productId, "purchaseToken" to purchaseToken),
                    )
                }.onSuccess {
                    currentEnt = it.entitlement
                    message = "${it.entitlement.planDisplayName} plan verified and activated!"
                }.onFailure {
                    error = NetworkClient.friendlyErrorMessage(it)
                }
            }
        }
    }
    val billingState by billingManager.state.collectAsState()

    DisposableEffect(Unit) {
        onDispose { billingManager.close() }
    }

    LaunchedEffect(Unit) {
        runCatching {
            val p = container.api.getPlans()
            val c = container.api.getCurrentSubscription()
            p to c.entitlement
        }.onSuccess { (p, e) ->
            plansResp = p
            currentEnt = e
            val ids = p.plans.mapNotNull { it.playProductId }
            billingManager.connectAndQuery(ids)
        }.onFailure {
            error = NetworkClient.friendlyErrorMessage(it)
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp, 12.dp, 16.dp, 96.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Text("Plans & Billing", style = MaterialTheme.typography.headlineMedium)
            if (currentEnt != null) {
                Text("Current plan: ${currentEnt!!.planDisplayName}", style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.primary)
            }
        }
        plansResp?.disclosure?.let { item { DisclaimerBanner(it) } }
        billingState.statusMessage?.let { item { DisclaimerBanner(it) } }
        if (!message.isNullOrBlank()) item { Text(message!!, color = MaterialTheme.colorScheme.primary) }
        if (!error.isNullOrBlank()) item { Text(error!!, color = MaterialTheme.colorScheme.error) }

        items(plansResp?.plans.orEmpty()) { plan ->
            val isCurrent = currentEnt?.planCode == plan.code
            val playPrice = plan.playProductId?.let { billingState.productPrices[it] }
            val displayPrice = playPrice ?: plan.priceInrPaise?.let { if (it == 0L) "Free" else "${Formatters.inrFromPaise(it)} / ${plan.billingPeriod}" } ?: "Configurable"

            Surface(
                shape = MaterialTheme.shapes.medium,
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(if (isCurrent) 2.dp else 1.dp, if (isCurrent) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text(plan.displayName, style = MaterialTheme.typography.titleLarge)
                        Text(displayPrice, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
                    }
                    Text(plan.description, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    plan.highlights.forEach { h ->
                        Text("• $h", style = MaterialTheme.typography.bodyMedium)
                    }
                    if (isCurrent) {
                        StatusBadge("ACTIVE PLAN", MaterialTheme.colorScheme.primaryContainer, MaterialTheme.colorScheme.onPrimaryContainer)
                    } else if (plan.playProductId != null) {
                        Button(onClick = { pendingPlanConfirm = plan }, modifier = Modifier.fillMaxWidth()) {
                            Text("Choose ${plan.displayName}")
                        }
                    }
                }
            }
        }
    }

    if (pendingPlanConfirm != null) {
        val plan = pendingPlanConfirm!!
        AlertDialog(
            onDismissRequest = { pendingPlanConfirm = null },
            title = { Text("Confirm ${plan.displayName} Plan") },
            text = {
                Text(
                    "You will be directed to Google Play to review the exact price and confirm. You can cancel anytime in Google Play subscriptions. Access is unlocked only after backend verification.",
                )
            },
            confirmButton = {
                Button(onClick = {
                    pendingPlanConfirm = null
                    val pid = plan.playProductId
                    if (activity != null && pid != null && billingState.isConnected) {
                        val launched = billingManager.launchSubscriptionFlow(activity, pid)
                        if (!launched) {
                            Toast.makeText(context, "Product not yet configured in Google Play Console.", Toast.LENGTH_LONG).show()
                        }
                    } else {
                        Toast.makeText(context, "Install via Google Play Store to complete purchases.", Toast.LENGTH_LONG).show()
                    }
                }) { Text(strings.confirmAction) }
            },
            dismissButton = { TextButton(onClick = { pendingPlanConfirm = null }) { Text(strings.cancel) } },
        )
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
    var referrals by remember { mutableStateOf<ReferralsResponse?>(null) }
    var team by remember { mutableStateOf<TeamResponse?>(null) }
    var showDeleteDialog by remember { mutableStateOf(false) }
    var showInviteDialog by remember { mutableStateOf(false) }
    var showTicketDialog by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        runCatching { container.api.getBusiness() }.onSuccess { business = it.business }
        runCatching { container.api.getReferrals() }.onSuccess { referrals = it }
        runCatching { container.api.getTeam() }.onSuccess { team = it }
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
                    Text("${b.category.replace("_", " ")} • ${b.city ?: ""}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    val profileUrl = "${container.currentBaseUrl}b/${b.slug}"
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = { Formatters.shareText(context, "Visit ${b.name}: $profileUrl") }, modifier = Modifier.weight(1f)) {
                            Text("Share Store Page")
                        }
                        OutlinedButton(onClick = { Formatters.openUrl(context, profileUrl) }, modifier = Modifier.weight(1f)) {
                            Text("Open Page")
                        }
                    }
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
            SectionCard(title = "Growth & Account") {
                ListItem(
                    headlineContent = { Text("Analytics & Reports") },
                    leadingContent = { Icon(Icons.Outlined.BarChart, null) },
                    modifier = Modifier.fillMaxWidth(),
                    trailingContent = { TextButton(onClick = onOpenAnalytics) { Text("Open") } },
                )
                ListItem(
                    headlineContent = { Text("Subscription & Limits") },
                    leadingContent = { Icon(Icons.Outlined.WorkspacePremium, null) },
                    trailingContent = { TextButton(onClick = onOpenSubscriptions) { Text("Manage") } },
                )
                if (referrals != null) {
                    val r = referrals!!
                    HorizontalDivider()
                    Text("Referral Code: ${r.referralCode}", style = MaterialTheme.typography.titleMedium)
                    Text(
                        "Bonus credits: ${r.bonusBalance.posterCredits} posters • ${r.bonusBalance.aiTextCredits} AI copy",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Button(onClick = { Formatters.shareText(context, r.shareMessage) }, modifier = Modifier.fillMaxWidth()) {
                        Text("Invite Shop Owners")
                    }
                }
            }
        }

        if (team != null) {
            val t = team!!
            item {
                SectionCard(
                    title = "Team & Staff (${t.members.size}/${t.maxStaff})",
                    action = { TextButton(onClick = { showInviteDialog = true }) { Text("Invite") } },
                ) {
                    t.members.forEach { m ->
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(m.fullName ?: m.email ?: m.invitedEmail ?: "Member", style = MaterialTheme.typography.bodyMedium)
                            Text("${m.role} (${m.status})", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }

        item {
            SectionCard(title = "Privacy, Support & Data") {
                OutlinedButton(onClick = { Formatters.openUrl(context, "${container.currentBaseUrl}privacy") }, modifier = Modifier.fillMaxWidth()) {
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
                    Text("Delete Account Permanently", color = MaterialTheme.colorScheme.error)
                }
                HorizontalDivider()
                Button(
                    onClick = {
                        val rt = container.sessionStore.refreshToken
                        scope.launch {
                            if (rt != null) runCatching { container.api.logout(mapOf("refreshToken" to rt)) }
                            container.sessionStore.clearSession()
                            onLoggedOut()
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Icon(Icons.Outlined.Logout, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(strings.logout)
                }
            }
        }
    }

    if (showInviteDialog) {
        var email by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showInviteDialog = false },
            title = { Text("Invite Staff Member") },
            text = { OutlinedTextField(email, { email = it }, label = { Text("Staff Email") }) },
            confirmButton = {
                Button(onClick = {
                    scope.launch {
                        runCatching { container.api.inviteStaff(mapOf("email" to email.trim())) }
                            .onSuccess {
                                showInviteDialog = false
                                runCatching { container.api.getTeam() }.onSuccess { team = it }
                            }
                            .onFailure { Toast.makeText(context, NetworkClient.friendlyErrorMessage(it), Toast.LENGTH_LONG).show() }
                    }
                }) { Text("Send Invite") }
            },
            dismissButton = { TextButton(onClick = { showInviteDialog = false }) { Text(strings.cancel) } },
        )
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
        var password by remember { mutableStateOf("") }
        var confirm by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showDeleteDialog = false },
            title = { Text("Delete Account?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("This permanently deletes your account, business profile, products, posters, and orders.")
                    OutlinedTextField(password, { password = it }, label = { Text("Password") })
                    OutlinedTextField(confirm, { confirm = it }, label = { Text("Type DELETE to confirm") })
                }
            },
            confirmButton = {
                Button(
                    enabled = confirm == "DELETE" && password.isNotBlank(),
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                    onClick = {
                        scope.launch {
                            runCatching { container.api.deleteAccount(mapOf("password" to password, "confirmText" to "DELETE")) }
                                .onSuccess {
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

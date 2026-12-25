package com.dukaanai.app.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.dukaanai.app.core.AppContainer
import com.dukaanai.app.core.i18n.LocalStrings
import com.dukaanai.app.core.network.NetworkClient
import com.dukaanai.app.core.util.Formatters
import com.dukaanai.app.data.model.DashboardResponse
import com.dukaanai.app.ui.components.*
import kotlinx.coroutines.launch

@Composable
fun DashboardScreen(
    container: AppContainer,
    refreshKey: Int,
    onNavigate: (String) -> Unit,
) {
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    var state by remember { mutableStateOf<DashboardResponse?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    fun load() {
        loading = true
        error = null
        scope.launch {
            runCatching { container.api.getDashboard() }
                .onSuccess { state = it }
                .onFailure { error = NetworkClient.friendlyErrorMessage(it) }
            loading = false
        }
    }

    LaunchedEffect(refreshKey) { load() }

    when {
        loading && state == null -> LoadingStateView("Loading your shop dashboard...")
        error != null && state == null -> ErrorStateView(error!!, onRetry = ::load)
        state != null -> {
            val data = state!!
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp, 12.dp, 16.dp, 96.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(data.business.name, style = MaterialTheme.typography.headlineMedium)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    data.entitlement.planDisplayName + " Plan",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.primary,
                                )
                                if (data.containsDemoData) {
                                    StatusBadge(
                                        "DEMO DATA",
                                        MaterialTheme.colorScheme.secondaryContainer,
                                        MaterialTheme.colorScheme.onSecondaryContainer,
                                    )
                                }
                            }
                        }
                        IconButton(onClick = ::load) {
                            Icon(Icons.Outlined.Refresh, contentDescription = "Refresh")
                        }
                    }
                }

                item {
                    DisclaimerBanner(data.disclaimer)
                }

                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        MetricCard(
                            title = strings.recordedSales,
                            value = Formatters.inrFromPaise(data.metrics.recordedSalesPaise),
                            subtitle = "${data.metrics.totalOrders} orders",
                            icon = Icons.Outlined.AccountBalanceWallet,
                            modifier = Modifier.weight(1f),
                        )
                        MetricCard(
                            title = strings.pendingOrders,
                            value = data.metrics.pendingOrders.toString(),
                            subtitle = "${Formatters.inrFromPaise(data.metrics.pendingPaymentPaise)} due",
                            icon = Icons.Outlined.PendingActions,
                            accentColor = MaterialTheme.colorScheme.secondary,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        MetricCard(
                            title = "Customers",
                            value = data.metrics.totalCustomers.toString(),
                            icon = Icons.Outlined.People,
                            modifier = Modifier.weight(1f),
                        )
                        MetricCard(
                            title = "Products",
                            value = data.metrics.totalProducts.toString(),
                            icon = Icons.Outlined.Inventory2,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                item {
                    SectionCard(
                        title = "Recorded Sales Trend (14 Days)",
                        action = {
                            TextButton(onClick = { onNavigate("analytics") }) { Text("Details") }
                        },
                    ) {
                        SalesBarChart(points = data.salesTrend)
                    }
                }

                item {
                    SectionCard(title = strings.quickActions) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            FilledTonalButton(
                                onClick = { onNavigate("studio_poster") },
                                modifier = Modifier.weight(1f),
                                contentPadding = PaddingValues(vertical = 10.dp, horizontal = 6.dp),
                            ) {
                                Icon(Icons.Outlined.Image, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text(strings.createPoster, maxLines = 1, style = MaterialTheme.typography.labelMedium)
                            }
                            FilledTonalButton(
                                onClick = { onNavigate("studio_marketing") },
                                modifier = Modifier.weight(1f),
                                contentPadding = PaddingValues(vertical = 10.dp, horizontal = 6.dp),
                            ) {
                                Icon(Icons.Outlined.EditNote, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text(strings.writePromo, maxLines = 1, style = MaterialTheme.typography.labelMedium)
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            OutlinedButton(onClick = { onNavigate("orders") }, modifier = Modifier.weight(1f)) {
                                Icon(Icons.Outlined.AddShoppingCart, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text(strings.addOrder, maxLines = 1, style = MaterialTheme.typography.labelMedium)
                            }
                            OutlinedButton(onClick = { onNavigate("catalogue") }, modifier = Modifier.weight(1f)) {
                                Icon(Icons.Outlined.AddBox, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text(strings.addProduct, maxLines = 1, style = MaterialTheme.typography.labelMedium)
                            }
                        }
                    }
                }

                item {
                    SectionCard(
                        title = "Monthly Quota",
                        action = {
                            TextButton(onClick = { onNavigate("subscriptions") }) { Text(strings.upgradePlan) }
                        },
                    ) {
                        val posterRatio = (data.entitlement.usage.postersThisMonth.toFloat() / data.entitlement.limits.monthlyPosterLimit.coerceAtLeast(1)).coerceIn(0f, 1f)
                        val aiRatio = (data.entitlement.usage.aiTextsThisMonth.toFloat() / data.entitlement.limits.monthlyAiTextLimit.coerceAtLeast(1)).coerceIn(0f, 1f)
                        Text(
                            "Posters: ${data.entitlement.usage.postersThisMonth} / ${data.entitlement.limits.monthlyPosterLimit}" +
                                if (data.entitlement.bonusPosterCredits > 0) " (+${data.entitlement.bonusPosterCredits} bonus)" else "",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        LinearProgressIndicator(progress = { posterRatio }, modifier = Modifier.fillMaxWidth())
                        Text(
                            "AI Copy: ${data.entitlement.usage.aiTextsThisMonth} / ${data.entitlement.limits.monthlyAiTextLimit}" +
                                if (data.entitlement.bonusAiTextCredits > 0) " (+${data.entitlement.bonusAiTextCredits} bonus)" else "",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        LinearProgressIndicator(progress = { aiRatio }, modifier = Modifier.fillMaxWidth())
                    }
                }

                if (data.popularProducts.isNotEmpty()) {
                    item {
                        SectionCard(title = strings.popularProducts) {
                            data.popularProducts.forEach { prod ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text("${prod.productName} (×${prod.totalQty})", style = MaterialTheme.typography.bodyMedium)
                                    Text(
                                        Formatters.inrFromPaise(prod.revenuePaise),
                                        style = MaterialTheme.typography.labelLarge,
                                        color = MaterialTheme.colorScheme.primary,
                                    )
                                }
                            }
                        }
                    }
                }

                if (data.recentCustomers.isNotEmpty()) {
                    item {
                        SectionCard(
                            title = strings.recentCustomers,
                            action = { TextButton(onClick = { onNavigate("customers") }) { Text("View all") } },
                        ) {
                            data.recentCustomers.forEach { c ->
                                Row(
                                    modifier = Modifier.fillMaxWidth().clickable { onNavigate("customers") },
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(c.name, style = MaterialTheme.typography.bodyMedium)
                                    Text(c.phone ?: "—", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                    }
                }

                if (data.recentMarketingActivity.isNotEmpty()) {
                    item {
                        SectionCard(title = strings.recentActivity) {
                            data.recentMarketingActivity.forEach { act ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    if (!act.imageUrl.isNullOrBlank()) {
                                        AsyncImage(
                                            model = act.imageUrl,
                                            contentDescription = act.label,
                                            contentScale = ContentScale.Crop,
                                            modifier = Modifier.size(40.dp).clip(RoundedCornerShape(8.dp)),
                                        )
                                    } else {
                                        Icon(Icons.Outlined.AutoAwesome, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                                    }
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(act.label.replaceFirstChar { it.uppercase() }, style = MaterialTheme.typography.bodyMedium)
                                        Text(act.language.uppercase(), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

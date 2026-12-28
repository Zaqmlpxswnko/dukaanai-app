package com.dukaanai.app.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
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
                            Text(data.business?.name ?: "My Shop", style = MaterialTheme.typography.headlineMedium)
                            Text(
                                data.business?.category?.replace("_", " ")?.replaceFirstChar { it.uppercase() } ?: "DukaanAI",
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.primary,
                            )
                        }
                        IconButton(onClick = ::load) {
                            Icon(Icons.Outlined.Refresh, contentDescription = "Refresh")
                        }
                    }
                }

                item { DisclaimerBanner(data.disclaimer.ifBlank { strings.salesDisclaimer }) }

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
                        MetricCard("Customers", data.metrics.totalCustomers.toString(), icon = Icons.Outlined.People, modifier = Modifier.weight(1f))
                        MetricCard("Products", data.metrics.totalProducts.toString(), icon = Icons.Outlined.Inventory2, modifier = Modifier.weight(1f))
                    }
                }

                item {
                    SectionCard(
                        title = "Recorded Sales Trend (14 Days)",
                        action = { TextButton(onClick = { onNavigate("analytics") }) { Text("Details") } },
                    ) {
                        SalesBarChart(points = data.salesTrend)
                    }
                }

                item {
                    SectionCard(title = strings.quickActions) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            FilledTonalButton(onClick = { onNavigate("studio_poster") }, modifier = Modifier.weight(1f)) {
                                Icon(Icons.Outlined.Image, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text(strings.createPoster, maxLines = 1, style = MaterialTheme.typography.labelMedium)
                            }
                            FilledTonalButton(onClick = { onNavigate("studio_marketing") }, modifier = Modifier.weight(1f)) {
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

                if (data.popularProducts.isNotEmpty()) {
                    item {
                        SectionCard(title = strings.popularProducts) {
                            data.popularProducts.forEach { prod ->
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text("${prod.productName} (×${prod.totalQty})", style = MaterialTheme.typography.bodyMedium)
                                    Text(Formatters.inrFromPaise(prod.revenuePaise), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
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
                                    Text(c.phone.ifBlank { "—" }, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                    }
                }

                if (data.recentMarketingActivity.isNotEmpty()) {
                    item {
                        SectionCard(title = strings.recentActivity) {
                            data.recentMarketingActivity.forEach { act ->
                                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    Icon(Icons.Outlined.AutoAwesome, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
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

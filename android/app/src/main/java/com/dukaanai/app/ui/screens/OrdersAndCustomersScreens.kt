package com.dukaanai.app.ui.screens

import android.widget.Toast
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
import com.dukaanai.app.core.AppContainer
import com.dukaanai.app.core.i18n.LocalStrings
import com.dukaanai.app.core.network.NetworkClient
import com.dukaanai.app.core.util.Formatters
import com.dukaanai.app.data.model.CustomerDto
import com.dukaanai.app.data.model.EnquiryDto
import com.dukaanai.app.data.model.OrderDto
import com.dukaanai.app.data.model.OrdersSummaryDto
import com.dukaanai.app.ui.components.*
import kotlinx.coroutines.launch

@Composable
fun OrdersAndCrmScreen(
    container: AppContainer,
    initialTab: Int = 0,
    initialStatusFilter: String? = null,
) {
    var tab by remember { mutableIntStateOf(initialTab) }
    Column(modifier = Modifier.fillMaxSize()) {
        TabRow(selectedTabIndex = tab) {
            Tab(selected = tab == 0, onClick = { tab = 0 }, text = { Text("Orders") })
            Tab(selected = tab == 1, onClick = { tab = 1 }, text = { Text("Customers") })
            Tab(selected = tab == 2, onClick = { tab = 2 }, text = { Text("Enquiries") })
        }
        when (tab) {
            0 -> OrdersTab(container, initialStatusFilter)
            1 -> CustomersTab(container)
            else -> EnquiriesTab(container)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun OrdersTab(container: AppContainer, initialStatusFilter: String?) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val strings = LocalStrings.current

    var statusFilter by remember { mutableStateOf(initialStatusFilter) }
    var orders by remember { mutableStateOf<List<OrderDto>>(emptyList()) }
    var summary by remember { mutableStateOf(OrdersSummaryDto()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var showCreate by remember { mutableStateOf(false) }

    fun load() {
        loading = true
        error = null
        scope.launch {
            runCatching { container.api.getOrders(status = statusFilter) }
                .onSuccess {
                    orders = it.orders
                    summary = it.summary
                }
                .onFailure { error = NetworkClient.friendlyErrorMessage(it) }
            loading = false
        }
    }

    LaunchedEffect(statusFilter) { load() }

    when {
        loading && orders.isEmpty() -> LoadingStateView("Loading orders...")
        error != null && orders.isEmpty() -> ErrorStateView(error!!, ::load)
        else -> LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp, 12.dp, 16.dp, 96.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    MetricCard("Recorded Sales", Formatters.inrFromPaise(summary.recordedSalesPaise), "${summary.totalOrders} orders", modifier = Modifier.weight(1f))
                    MetricCard("Pending Dues", Formatters.inrFromPaise(summary.pendingPaymentPaise), "${summary.pendingOrders} open", accentColor = MaterialTheme.colorScheme.secondary, modifier = Modifier.weight(1f))
                }
            }
            if (summary.disclaimer.isNotBlank()) {
                item { DisclaimerBanner(summary.disclaimer) }
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    Button(onClick = { showCreate = true }, modifier = Modifier.weight(1f)) {
                        Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(strings.addOrder)
                    }
                    OutlinedButton(onClick = {
                        scope.launch {
                            runCatching {
                                val resp = container.api.exportOrdersCsv()
                                val csv = resp.body()?.string() ?: error("Empty export")
                                Formatters.saveTextReportAndShare(context, "dukaanai-orders-report.csv", csv)
                            }.onFailure { Toast.makeText(context, NetworkClient.friendlyErrorMessage(it), Toast.LENGTH_SHORT).show() }
                        }
                    }, modifier = Modifier.weight(1f)) {
                        Icon(Icons.Outlined.FileDownload, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Export CSV")
                    }
                }
            }
            item {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(null to "All", "pending" to "Pending", "confirmed" to "Confirmed", "completed" to "Completed").forEach { (st, lbl) ->
                        FilterChip(selected = statusFilter == st, onClick = { statusFilter = st }, label = { Text(lbl) })
                    }
                }
            }
            if (orders.isEmpty()) {
                item { SectionCard { Text("No orders found.", color = MaterialTheme.colorScheme.onSurfaceVariant) } }
            }
            items(orders, key = { it.id }) { ord ->
                SectionCard {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Column {
                            Text(ord.customerName, style = MaterialTheme.typography.titleMedium)
                            Text(ord.orderNumber, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        StatusBadge(
                            ord.status.uppercase(),
                            if (ord.status == "completed") MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.secondaryContainer,
                            if (ord.status == "completed") MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSecondaryContainer,
                        )
                    }
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Total: ${Formatters.inrFromPaise(ord.totalPaise)}", style = MaterialTheme.typography.labelLarge)
                        Text(
                            "Payment: ${ord.paymentStatus.uppercase()} (Paid ${Formatters.inrFromPaise(ord.paidPaise)})",
                            style = MaterialTheme.typography.bodyMedium,
                            color = if (ord.paymentStatus == "paid") MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.secondary,
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (ord.status != "completed") {
                            TextButton(onClick = {
                                scope.launch {
                                    runCatching { container.api.updateOrder(ord.id, mapOf("status" to "completed")) }.onSuccess { load() }
                                }
                            }) { Text("Mark Completed") }
                        }
                        if (ord.paymentStatus != "paid") {
                            TextButton(onClick = {
                                scope.launch {
                                    runCatching { container.api.updateOrder(ord.id, mapOf("paymentStatus" to "paid")) }.onSuccess { load() }
                                }
                            }) { Text("Mark Paid") }
                        }
                    }
                }
            }
        }
    }

    if (showCreate) {
        var customerName by remember { mutableStateOf("") }
        var itemName by remember { mutableStateOf("") }
        var qty by remember { mutableStateOf("1") }
        var unitPrice by remember { mutableStateOf("") }
        var paid by remember { mutableStateOf("0") }
        AlertDialog(
            onDismissRequest = { showCreate = false },
            title = { Text("Create Order") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(customerName, { customerName = it }, label = { Text("Customer Name *") })
                    OutlinedTextField(itemName, { itemName = it }, label = { Text("Item Name *") })
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(qty, { qty = it }, label = { Text("Qty *") }, modifier = Modifier.weight(1f))
                        OutlinedTextField(unitPrice, { unitPrice = it }, label = { Text("Price ₹ *") }, modifier = Modifier.weight(1f))
                    }
                    OutlinedTextField(paid, { paid = it }, label = { Text("Paid Amount ₹") })
                }
            },
            confirmButton = {
                Button(onClick = {
                    val q = qty.toIntOrNull() ?: return@Button
                    val pricePaise = Formatters.rupeesToPaise(unitPrice) ?: return@Button
                    val paidPaise = Formatters.rupeesToPaise(paid) ?: 0L
                    if (customerName.isBlank() || itemName.isBlank()) return@Button
                    scope.launch {
                        runCatching {
                            container.api.createOrder(
                                mapOf(
                                    "customerName" to customerName.trim(),
                                    "items" to listOf(mapOf("productName" to itemName.trim(), "quantity" to q, "unitPricePaise" to pricePaise)),
                                    "paidPaise" to paidPaise,
                                ),
                            )
                        }.onSuccess {
                            showCreate = false
                            load()
                        }.onFailure { Toast.makeText(context, NetworkClient.friendlyErrorMessage(it), Toast.LENGTH_SHORT).show() }
                    }
                }) { Text(strings.save) }
            },
            dismissButton = { TextButton(onClick = { showCreate = false }) { Text(strings.cancel) } },
        )
    }
}

@Composable
private fun CustomersTab(container: AppContainer) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val strings = LocalStrings.current

    var search by remember { mutableStateOf("") }
    var customers by remember { mutableStateOf<List<CustomerDto>>(emptyList()) }
    var showAdd by remember { mutableStateOf(false) }

    fun load() {
        scope.launch {
            runCatching { container.api.getCustomers(search.trim().ifBlank { null }) }
                .onSuccess { customers = it.customers }
        }
    }

    LaunchedEffect(Unit) { load() }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp, 12.dp, 16.dp, 96.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it; load() },
                    label = { Text("Search customers") },
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                )
                Button(onClick = { showAdd = true }) { Text("Add") }
            }
        }
        items(customers, key = { it.id }) { c ->
            SectionCard {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(c.name, style = MaterialTheme.typography.titleMedium)
                        Text(c.phone ?: "No phone saved", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        if (c.notes.isNotBlank()) Text(c.notes, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text("${c.orderCount} orders", style = MaterialTheme.typography.labelMedium)
                        Text(Formatters.inrFromPaise(c.totalSpentPaise), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                        if (c.pendingPaise > 0) {
                            Text("Due ${Formatters.inrFromPaise(c.pendingPaise)}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.secondary)
                        }
                    }
                }
            }
        }
        if (customers.isEmpty()) {
            item { SectionCard { Text("No customers added yet. Store only the minimum info you need.", color = MaterialTheme.colorScheme.onSurfaceVariant) } }
        }
    }

    if (showAdd) {
        var name by remember { mutableStateOf("") }
        var phone by remember { mutableStateOf("") }
        var notes by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showAdd = false },
            title = { Text("Add Customer") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(name, { name = it }, label = { Text("Name *") })
                    OutlinedTextField(phone, { phone = it }, label = { Text("Phone / WhatsApp (optional)") })
                    OutlinedTextField(notes, { notes = it }, label = { Text("Note (optional)") })
                }
            },
            confirmButton = {
                Button(onClick = {
                    if (name.isBlank()) return@Button
                    scope.launch {
                        runCatching {
                            container.api.createCustomer(mapOf("name" to name.trim(), "phone" to phone.trim().ifBlank { null }, "notes" to notes.trim()))
                        }.onSuccess { showAdd = false; load() }
                            .onFailure { Toast.makeText(context, NetworkClient.friendlyErrorMessage(it), Toast.LENGTH_SHORT).show() }
                    }
                }) { Text(strings.save) }
            },
            dismissButton = { TextButton(onClick = { showAdd = false }) { Text(strings.cancel) } },
        )
    }
}

@Composable
private fun EnquiriesTab(container: AppContainer) {
    val scope = rememberCoroutineScope()
    val strings = LocalStrings.current
    var enquiries by remember { mutableStateOf<List<EnquiryDto>>(emptyList()) }
    var showAdd by remember { mutableStateOf(false) }

    fun load() {
        scope.launch {
            runCatching { container.api.getEnquiries() }.onSuccess { enquiries = it.enquiries }
        }
    }

    LaunchedEffect(Unit) { load() }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp, 12.dp, 16.dp, 96.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Button(onClick = { showAdd = true }, modifier = Modifier.fillMaxWidth()) { Text("Record Customer Enquiry") }
        }
        items(enquiries, key = { it.id }) { e ->
            SectionCard {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(e.contactName, style = MaterialTheme.typography.titleMedium)
                    StatusBadge(e.channel.uppercase(), MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Text(e.message, style = MaterialTheme.typography.bodyMedium)
            }
        }
        if (enquiries.isEmpty()) {
            item { SectionCard { Text("No enquiries logged yet.", color = MaterialTheme.colorScheme.onSurfaceVariant) } }
        }
    }

    if (showAdd) {
        var name by remember { mutableStateOf("") }
        var msg by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showAdd = false },
            title = { Text("New Enquiry") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(name, { name = it }, label = { Text("Customer Name *") })
                    OutlinedTextField(msg, { msg = it }, label = { Text("What did they ask? *") }, minLines = 2)
                }
            },
            confirmButton = {
                Button(onClick = {
                    if (name.isBlank() || msg.isBlank()) return@Button
                    scope.launch {
                        runCatching {
                            container.api.createEnquiry(mapOf("contactName" to name.trim(), "channel" to "whatsapp", "message" to msg.trim()))
                        }.onSuccess { showAdd = false; load() }
                    }
                }) { Text(strings.save) }
            },
            dismissButton = { TextButton(onClick = { showAdd = false }) { Text(strings.cancel) } },
        )
    }
}

package com.dukaanai.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.dukaanai.app.core.AppContainer
import com.dukaanai.app.core.i18n.LanguageRegistry
import com.dukaanai.app.core.network.NetworkClient
import kotlinx.coroutines.launch

val BusinessCategories = listOf(
    "kirana" to "Kirana",
    "clothing" to "Clothing",
    "electronics" to "Electronics",
    "bakery" to "Bakery",
    "restaurant" to "Restaurant",
    "beauty" to "Beauty",
    "home_business" to "Home Business",
    "instagram_seller" to "Instagram Seller",
    "independent" to "Independent",
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun BusinessSetupScreen(
    container: AppContainer,
    selectedLanguage: String,
    onLanguageSelected: (String) -> Unit,
    onCompleted: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf("") }
    var category by remember { mutableStateOf("kirana") }
    var whatsapp by remember { mutableStateOf("") }
    var city by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var referralCode by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .systemBarsPadding()
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text("Set up your shop", style = MaterialTheme.typography.headlineLarge)
        Text(
            "This appears on your promotional posters, public catalogues, and WhatsApp shares.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        OutlinedTextField(
            value = name,
            onValueChange = { name = it },
            label = { Text("Business / Shop Name *") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )

        Text("Business Category", style = MaterialTheme.typography.titleMedium)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            BusinessCategories.forEach { (code, label) ->
                FilterChip(
                    selected = category == code,
                    onClick = { category = code },
                    label = { Text(label) },
                )
            }
        }

        Text("Preferred Language", style = MaterialTheme.typography.titleMedium)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            LanguageRegistry.supported.forEach { lang ->
                FilterChip(
                    selected = selectedLanguage == lang.code,
                    onClick = { onLanguageSelected(lang.code) },
                    label = { Text(lang.nativeLabel) },
                )
            }
        }

        OutlinedTextField(
            value = whatsapp,
            onValueChange = { whatsapp = it },
            label = { Text("WhatsApp / Contact Number") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = city,
            onValueChange = { city = it },
            label = { Text("City") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = description,
            onValueChange = { description = it },
            label = { Text("Short Business Description") },
            minLines = 2,
            modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = referralCode,
            onValueChange = { referralCode = it.uppercase() },
            label = { Text("Referral Code (optional)") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )

        if (!error.isNullOrBlank()) {
            Text(error!!, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
        }

        Button(
            onClick = {
                if (name.trim().length < 2) {
                    error = "Please enter your business name."
                    return@Button
                }
                busy = true
                error = null
                scope.launch {
                    runCatching {
                        container.api.createBusiness(
                            mapOf(
                                "name" to name.trim(),
                                "category" to category,
                                "whatsapp" to whatsapp.trim().ifBlank { null },
                                "phone" to whatsapp.trim().ifBlank { null },
                                "city" to city.trim().ifBlank { null },
                                "description" to description.trim(),
                                "defaultLanguage" to selectedLanguage,
                                "referralCode" to referralCode.trim().ifBlank { null },
                            ),
                        )
                    }.onSuccess {
                        container.sessionStore.hasBusiness = true
                        onCompleted()
                    }.onFailure { err ->
                        error = NetworkClient.friendlyErrorMessage(err)
                    }
                    busy = false
                }
            },
            enabled = !busy,
            modifier = Modifier.fillMaxWidth().height(50.dp),
        ) {
            Text(if (busy) "Saving..." else "Launch My Shop")
        }
    }
}

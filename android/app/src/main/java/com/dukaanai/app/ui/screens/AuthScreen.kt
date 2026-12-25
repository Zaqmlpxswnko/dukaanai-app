package com.dukaanai.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.dukaanai.app.core.AppContainer
import com.dukaanai.app.core.i18n.LocalStrings
import com.dukaanai.app.core.network.NetworkClient
import com.dukaanai.app.core.util.Formatters
import kotlinx.coroutines.launch

@Composable
fun AuthScreen(
    container: AppContainer,
    selectedLanguage: String,
    onAuthenticated: (hasBusiness: Boolean) -> Unit,
) {
    val strings = LocalStrings.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    var isRegister by remember { mutableStateOf(false) }
    var fullName by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var acceptedPrivacy by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    var showServerDialog by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .systemBarsPadding()
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Spacer(Modifier.height(12.dp))
        Text("DukaanAI", style = MaterialTheme.typography.headlineLarge, color = MaterialTheme.colorScheme.primary)
        Text(strings.tagline, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)

        TabRow(selectedTabIndex = if (isRegister) 1 else 0) {
            Tab(selected = !isRegister, onClick = { isRegister = false; error = null }, text = { Text(strings.signIn) })
            Tab(selected = isRegister, onClick = { isRegister = true; error = null }, text = { Text(strings.createAccount) })
        }

        if (isRegister) {
            OutlinedTextField(
                value = fullName,
                onValueChange = { fullName = it },
                label = { Text("Your Name") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = phone,
                onValueChange = { phone = it },
                label = { Text("Phone (optional)") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
        }

        OutlinedTextField(
            value = email,
            onValueChange = { email = it },
            label = { Text("Email Address") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )

        OutlinedTextField(
            value = password,
            onValueChange = { password = it },
            label = { Text("Password") },
            visualTransformation = PasswordVisualTransformation(),
            singleLine = true,
            supportingText = if (isRegister) ({ Text("Minimum 8 characters") }) else null,
            modifier = Modifier.fillMaxWidth(),
        )

        if (isRegister) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked = acceptedPrivacy, onCheckedChange = { acceptedPrivacy = it })
                TextButton(onClick = { Formatters.openUrl(context, "${container.currentBaseUrl}privacy") }) {
                    Text("I accept the DukaanAI Privacy Policy")
                }
            }
        }

        if (!error.isNullOrBlank()) {
            Surface(color = MaterialTheme.colorScheme.errorContainer, shape = MaterialTheme.shapes.small) {
                Text(
                    error!!,
                    color = MaterialTheme.colorScheme.onErrorContainer,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.padding(12.dp).fillMaxWidth(),
                )
            }
        }

        Button(
            onClick = {
                error = null
                if (email.isBlank() || password.isBlank()) {
                    error = "Please enter your email and password."
                    return@Button
                }
                if (isRegister && (fullName.trim().length < 2 || !acceptedPrivacy)) {
                    error = "Please enter your name and accept the Privacy Policy."
                    return@Button
                }
                busy = true
                scope.launch {
                    runCatching {
                        if (isRegister) {
                            container.api.register(
                                mapOf(
                                    "email" to email.trim(),
                                    "password" to password,
                                    "fullName" to fullName.trim(),
                                    "phone" to phone.trim().ifBlank { null },
                                    "preferredLanguage" to selectedLanguage,
                                    "acceptedPrivacyPolicy" to true,
                                    "deviceLabel" to "Android",
                                ),
                            )
                        } else {
                            container.api.login(
                                mapOf(
                                    "email" to email.trim(),
                                    "password" to password,
                                    "deviceLabel" to "Android",
                                ),
                            )
                        }
                    }.onSuccess { resp ->
                        container.sessionStore.saveTokens(resp.tokens.accessToken, resp.tokens.refreshToken)
                        container.sessionStore.hasBusiness = resp.user.hasBusiness
                        onAuthenticated(resp.user.hasBusiness)
                    }.onFailure { err ->
                        error = NetworkClient.friendlyErrorMessage(err)
                    }
                    busy = false
                }
            },
            enabled = !busy,
            modifier = Modifier.fillMaxWidth().height(50.dp),
        ) {
            if (busy) {
                CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.onPrimary)
                Spacer(Modifier.width(8.dp))
            }
            Text(if (isRegister) strings.createAccount else strings.signIn)
        }

        TextButton(onClick = { showServerDialog = true }, modifier = Modifier.align(Alignment.CenterHorizontally)) {
            Text("Server URL: ${container.currentBaseUrl}", style = MaterialTheme.typography.labelMedium)
        }
    }

    if (showServerDialog) {
        var urlInput by remember { mutableStateOf(container.currentBaseUrl) }
        AlertDialog(
            onDismissRequest = { showServerDialog = false },
            title = { Text("Backend Server URL") },
            text = {
                OutlinedTextField(
                    value = urlInput,
                    onValueChange = { urlInput = it },
                    label = { Text("API Base URL") },
                    singleLine = true,
                )
            },
            confirmButton = {
                Button(onClick = {
                    container.updateApiBaseUrl(urlInput)
                    showServerDialog = false
                }) { Text(strings.save) }
            },
            dismissButton = {
                TextButton(onClick = { showServerDialog = false }) { Text(strings.cancel) }
            },
        )
    }
}

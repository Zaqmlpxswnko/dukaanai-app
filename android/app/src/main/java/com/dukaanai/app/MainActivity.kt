package com.dukaanai.app

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.dukaanai.app.core.i18n.LanguageRegistry
import com.dukaanai.app.core.i18n.LocalStrings
import com.dukaanai.app.core.i18n.StringProvider
import com.dukaanai.app.core.network.NetworkClient
import com.dukaanai.app.core.theme.DukaanAITheme
import com.dukaanai.app.core.theme.ThemeMode
import com.dukaanai.app.data.model.VoiceCommandResponse
import com.dukaanai.app.ui.components.VoiceAssistantSheet
import com.dukaanai.app.ui.screens.*
import com.dukaanai.app.voice.VoiceAssistantController
import kotlinx.coroutines.launch

private enum class RootStage { SPLASH, ONBOARDING, AUTH, BUSINESS_SETUP, MAIN }
private enum class MainTab { HOME, STUDIO, CATALOGUE, ORDERS, MORE }
private enum class SubScreen { NONE, ANALYTICS, SUBSCRIPTIONS }

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val container = (application as DukaanAIApp).container

        setContent {
            var language by remember { mutableStateOf(container.sessionStore.language) }
            var themeMode by remember { mutableStateOf(container.sessionStore.themeMode) }
            var stage by remember { mutableStateOf(RootStage.SPLASH) }

            LaunchedEffect(Unit) {
                container.sessionExpiredEvents.collect {
                    stage = RootStage.AUTH
                }
            }

            val strings = remember(language) { StringProvider.forLanguage(language) }
            val layoutDir = remember(language) { LanguageRegistry.layoutDirection(language) }

            CompositionLocalProvider(
                LocalStrings provides strings,
                LocalLayoutDirection provides layoutDir,
            ) {
                DukaanAITheme(themeMode = themeMode) {
                    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                        when (stage) {
                            RootStage.SPLASH -> SplashScreen(
                                onFinished = {
                                    stage = when {
                                        !container.sessionStore.onboardingCompleted -> RootStage.ONBOARDING
                                        container.sessionStore.accessToken.isNullOrBlank() -> RootStage.AUTH
                                        !container.sessionStore.hasBusiness -> RootStage.BUSINESS_SETUP
                                        else -> RootStage.MAIN
                                    }
                                },
                            )
                            RootStage.ONBOARDING -> OnboardingScreen(
                                selectedLanguage = language,
                                onLanguageSelected = {
                                    language = it
                                    container.sessionStore.language = it
                                },
                                onComplete = {
                                    container.sessionStore.onboardingCompleted = true
                                    stage = RootStage.AUTH
                                },
                            )
                            RootStage.AUTH -> AuthScreen(
                                container = container,
                                selectedLanguage = language,
                                onAuthenticated = { hasBiz ->
                                    stage = if (hasBiz) RootStage.MAIN else RootStage.BUSINESS_SETUP
                                },
                            )
                            RootStage.BUSINESS_SETUP -> BusinessSetupScreen(
                                container = container,
                                selectedLanguage = language,
                                onLanguageSelected = {
                                    language = it
                                    container.sessionStore.language = it
                                },
                                onCompleted = { stage = RootStage.MAIN },
                            )
                            RootStage.MAIN -> MainAppShell(
                                container = container,
                                selectedLanguage = language,
                                themeMode = themeMode,
                                onLanguageChanged = {
                                    language = it
                                    container.sessionStore.language = it
                                },
                                onThemeChanged = {
                                    themeMode = it
                                    container.sessionStore.themeMode = it
                                },
                                onLoggedOut = { stage = RootStage.AUTH },
                            )
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MainAppShell(
    container: com.dukaanai.app.core.AppContainer,
    selectedLanguage: String,
    themeMode: ThemeMode,
    onLanguageChanged: (String) -> Unit,
    onThemeChanged: (ThemeMode) -> Unit,
    onLoggedOut: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val strings = LocalStrings.current

    var currentTab by remember { mutableStateOf(MainTab.HOME) }
    var subScreen by remember { mutableStateOf(SubScreen.NONE) }
    var studioInitialTab by remember { mutableIntStateOf(0) }
    var studioPrefillProduct by remember { mutableStateOf("") }
    var ordersInitialTab by remember { mutableIntStateOf(0) }
    var ordersStatusFilter by remember { mutableStateOf<String?>(null) }
    var refreshKey by remember { mutableIntStateOf(0) }

    // Voice Business Assistant modal state
    val voiceController = remember { VoiceAssistantController(context) }
    val voiceState by voiceController.state.collectAsState()
    var showVoiceSheet by remember { mutableStateOf(false) }
    var voiceTranscript by remember { mutableStateOf("") }
    var voiceResult by remember { mutableStateOf<VoiceCommandResponse?>(null) }
    var voiceBusy by remember { mutableStateOf(false) }
    var voiceApiError by remember { mutableStateOf<String?>(null) }

    DisposableEffect(Unit) {
        onDispose { voiceController.release() }
    }

    val micPermLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            voiceController.startListening(selectedLanguage) { finalText ->
                voiceTranscript = finalText
            }
        }
    }

    LaunchedEffect(voiceState.partialTranscript) {
        if (voiceState.partialTranscript.isNotBlank()) {
            voiceTranscript = voiceState.partialTranscript
        }
    }

    fun navigateFromRoute(route: String) {
        subScreen = SubScreen.NONE
        when (route) {
            "studio_poster" -> { studioInitialTab = 0; currentTab = MainTab.STUDIO }
            "studio_marketing" -> { studioInitialTab = 1; currentTab = MainTab.STUDIO }
            "catalogue" -> currentTab = MainTab.CATALOGUE
            "orders" -> { ordersInitialTab = 0; ordersStatusFilter = null; currentTab = MainTab.ORDERS }
            "orders_pending" -> { ordersInitialTab = 0; ordersStatusFilter = "pending"; currentTab = MainTab.ORDERS }
            "customers" -> { ordersInitialTab = 1; currentTab = MainTab.ORDERS }
            "analytics" -> { currentTab = MainTab.MORE; subScreen = SubScreen.ANALYTICS }
            "subscriptions" -> { currentTab = MainTab.MORE; subScreen = SubScreen.SUBSCRIPTIONS }
            else -> currentTab = MainTab.HOME
        }
    }

    Scaffold(
        topBar = {
            if (subScreen != SubScreen.NONE) {
                TopAppBar(
                    title = { Text(if (subScreen == SubScreen.ANALYTICS) "Analytics" else "Plans & Billing") },
                    navigationIcon = {
                        IconButton(onClick = { subScreen = SubScreen.NONE }) {
                            Icon(Icons.Outlined.ArrowBack, contentDescription = "Back")
                        }
                    },
                )
            }
        },
        floatingActionButton = {
            if (subScreen == SubScreen.NONE && (currentTab == MainTab.HOME || currentTab == MainTab.STUDIO)) {
                FloatingActionButton(
                    onClick = {
                        voiceResult = null
                        voiceApiError = null
                        showVoiceSheet = true
                    },
                    containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary,
                ) {
                    Icon(Icons.Outlined.Mic, contentDescription = strings.voiceAssistant)
                }
            }
        },
        bottomBar = {
            NavigationBar {
                NavigationBarItem(
                    selected = currentTab == MainTab.HOME && subScreen == SubScreen.NONE,
                    onClick = { subScreen = SubScreen.NONE; currentTab = MainTab.HOME; refreshKey++ },
                    icon = { Icon(Icons.Outlined.Dashboard, contentDescription = strings.navHome) },
                    label = { Text(strings.navHome, maxLines = 1) },
                )
                NavigationBarItem(
                    selected = currentTab == MainTab.STUDIO,
                    onClick = { subScreen = SubScreen.NONE; currentTab = MainTab.STUDIO },
                    icon = { Icon(Icons.Outlined.AutoAwesome, contentDescription = strings.navStudio) },
                    label = { Text(strings.navStudio, maxLines = 1) },
                )
                NavigationBarItem(
                    selected = currentTab == MainTab.CATALOGUE,
                    onClick = { subScreen = SubScreen.NONE; currentTab = MainTab.CATALOGUE },
                    icon = { Icon(Icons.Outlined.Inventory2, contentDescription = strings.navCatalogue) },
                    label = { Text(strings.navCatalogue, maxLines = 1) },
                )
                NavigationBarItem(
                    selected = currentTab == MainTab.ORDERS,
                    onClick = { subScreen = SubScreen.NONE; ordersStatusFilter = null; currentTab = MainTab.ORDERS },
                    icon = { Icon(Icons.Outlined.ReceiptLong, contentDescription = strings.navOrders) },
                    label = { Text(strings.navOrders, maxLines = 1) },
                )
                NavigationBarItem(
                    selected = currentTab == MainTab.MORE,
                    onClick = { subScreen = SubScreen.NONE; currentTab = MainTab.MORE },
                    icon = { Icon(Icons.Outlined.Settings, contentDescription = strings.navMore) },
                    label = { Text(strings.navMore, maxLines = 1) },
                )
            }
        },
    ) { padding ->
        Box(modifier = Modifier.fillMaxSize().padding(padding)) {
            when {
                subScreen == SubScreen.ANALYTICS -> AnalyticsScreen(
                    container = container,
                    onUpgradeClick = { subScreen = SubScreen.SUBSCRIPTIONS },
                )
                subScreen == SubScreen.SUBSCRIPTIONS -> SubscriptionScreen(container = container)
                currentTab == MainTab.HOME -> DashboardScreen(
                    container = container,
                    refreshKey = refreshKey,
                    onNavigate = ::navigateFromRoute,
                )
                currentTab == MainTab.STUDIO -> StudioScreen(
                    container = container,
                    initialTab = studioInitialTab,
                    prefillProduct = studioPrefillProduct,
                    selectedLanguage = selectedLanguage,
                    onUpgradeClick = { currentTab = MainTab.MORE; subScreen = SubScreen.SUBSCRIPTIONS },
                )
                currentTab == MainTab.CATALOGUE -> CatalogueScreen(
                    container = container,
                    selectedLanguage = selectedLanguage,
                )
                currentTab == MainTab.ORDERS -> OrdersAndCrmScreen(
                    container = container,
                    initialTab = ordersInitialTab,
                    initialStatusFilter = ordersStatusFilter,
                )
                currentTab == MainTab.MORE -> SettingsAndPrivacyScreen(
                    container = container,
                    selectedLanguage = selectedLanguage,
                    themeMode = themeMode,
                    onLanguageChanged = { newLang ->
                        onLanguageChanged(newLang)
                        scope.launch {
                            runCatching { container.api.updatePreferences(mapOf("preferredLanguage" to newLang)) }
                        }
                    },
                    onThemeChanged = onThemeChanged,
                    onOpenSubscriptions = { subScreen = SubScreen.SUBSCRIPTIONS },
                    onOpenAnalytics = { subScreen = SubScreen.ANALYTICS },
                    onLoggedOut = onLoggedOut,
                )
            }
        }
    }

    if (showVoiceSheet) {
        VoiceAssistantSheet(
            isListening = voiceState.isListening,
            transcript = voiceTranscript,
            result = voiceResult,
            busy = voiceBusy,
            error = voiceApiError ?: voiceState.error,
            onDismiss = {
                voiceController.stopListening()
                showVoiceSheet = false
            },
            onMicTap = {
                val hasPerm = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
                if (hasPerm) {
                    voiceController.startListening(selectedLanguage) { finalText ->
                        voiceTranscript = finalText
                    }
                } else {
                    micPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
                }
            },
            onTranscriptChange = { voiceTranscript = it },
            onSubmit = {
                voiceBusy = true
                voiceApiError = null
                scope.launch {
                    runCatching {
                        container.api.voiceCommand(mapOf("transcript" to voiceTranscript.trim(), "language" to selectedLanguage))
                    }.onSuccess { resp ->
                        voiceResult = resp
                        voiceController.speak(resp.spokenReply, selectedLanguage)
                    }.onFailure { err ->
                        voiceApiError = NetworkClient.friendlyErrorMessage(err)
                    }
                    voiceBusy = false
                }
            },
            onConfirmAction = { resp ->
                showVoiceSheet = false
                when (resp.suggestedActionRoute) {
                    "poster_generator" -> {
                        studioPrefillProduct = resp.extracted.productName.orEmpty()
                        navigateFromRoute("studio_poster")
                    }
                    "marketing_assistant" -> {
                        studioPrefillProduct = resp.extracted.topic.orEmpty()
                        navigateFromRoute("studio_marketing")
                    }
                    "catalogue_manager" -> navigateFromRoute("catalogue")
                    "orders_pending" -> navigateFromRoute("orders_pending")
                    else -> navigateFromRoute("dashboard")
                }
            },
        )
    }
}

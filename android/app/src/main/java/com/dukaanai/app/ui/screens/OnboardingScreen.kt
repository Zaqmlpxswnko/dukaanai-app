package com.dukaanai.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material.icons.outlined.ReceiptLong
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.dukaanai.app.core.i18n.LanguageRegistry
import com.dukaanai.app.core.i18n.LocalStrings
import kotlinx.coroutines.launch

private data class OnboardSlide(val icon: ImageVector, val title: String, val body: String)

@Composable
fun OnboardingScreen(
    selectedLanguage: String,
    onLanguageSelected: (String) -> Unit,
    onComplete: () -> Unit,
) {
    val strings = LocalStrings.current
    val slides = listOf(
        OnboardSlide(
            Icons.Outlined.AutoAwesome,
            "Promotional Posters in Seconds",
            "Create honest, crisp offers with your own product photos in English, Hindi, or Urdu.",
        ),
        OnboardSlide(
            Icons.Outlined.Inventory2,
            "Shareable Product Catalogues",
            "Build mobile-friendly store links and export clean PDF catalogues for WhatsApp.",
        ),
        OnboardSlide(
            Icons.Outlined.ReceiptLong,
            "Simple Customers & Orders",
            "Track enquiries, orders, and pending dues without complex accounting software.",
        ),
    )

    val pagerState = rememberPagerState(pageCount = { slides.size })
    val scope = rememberCoroutineScope()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .padding(24.dp)
            .systemBarsPadding(),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        // Language picker right from the first launch
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
        ) {
            LanguageRegistry.supported.forEach { lang ->
                FilterChip(
                    selected = selectedLanguage == lang.code,
                    onClick = { onLanguageSelected(lang.code) },
                    label = { Text(lang.nativeLabel) },
                )
            }
        }

        HorizontalPager(state = pagerState, modifier = Modifier.weight(1f)) { page ->
            val slide = slides[page]
            Column(
                modifier = Modifier.fillMaxSize().padding(horizontal = 12.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Surface(
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.primaryContainer,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    modifier = Modifier.size(96.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = slide.icon,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(44.dp),
                        )
                    }
                }
                Spacer(Modifier.height(28.dp))
                Text(
                    text = slide.title,
                    style = MaterialTheme.typography.headlineMedium,
                    textAlign = TextAlign.Center,
                )
                Spacer(Modifier.height(12.dp))
                Text(
                    text = slide.body,
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                )
            }
        }

        Column(verticalArrangement = Arrangement.spacedBy(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                repeat(slides.size) { idx ->
                    val active = pagerState.currentPage == idx
                    Box(
                        modifier = Modifier
                            .height(8.dp)
                            .width(if (active) 24.dp else 8.dp)
                            .clip(CircleShape)
                            .background(if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline),
                    )
                }
            }
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                if (pagerState.currentPage < slides.lastIndex) {
                    TextButton(onClick = onComplete, modifier = Modifier.weight(1f)) {
                        Text("Skip")
                    }
                    Button(
                        onClick = { scope.launch { pagerState.animateScrollToPage(pagerState.currentPage + 1) } },
                        modifier = Modifier.weight(1f),
                    ) {
                        Text("Next")
                    }
                } else {
                    Button(onClick = onComplete, modifier = Modifier.fillMaxWidth().height(50.dp)) {
                        Text(strings.getStarted)
                    }
                }
            }
        }
    }
}

package com.dukaanai.app.core.i18n

import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.unit.LayoutDirection

data class AppLanguage(
    val code: String,
    val nativeLabel: String,
    val isRtl: Boolean = false,
)

/**
 * Extensible registry — add future Indian regional languages (mr, ta, te, bn, gu, pa) here.
 */
object LanguageRegistry {
    val supported = listOf(
        AppLanguage("en", "English", isRtl = false),
        AppLanguage("hi", "हिन्दी", isRtl = false),
        AppLanguage("ur", "اردو", isRtl = true),
    )

    fun byCode(code: String): AppLanguage = supported.firstOrNull { it.code == code } ?: supported.first()
    fun layoutDirection(code: String): LayoutDirection = if (byCode(code).isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr
}

data class Strings(
    val langCode: String,
    val tagline: String,
    val navHome: String,
    val navStudio: String,
    val navCatalogue: String,
    val navOrders: String,
    val navMore: String,
    val totalOrders: String,
    val recordedSales: String,
    val pendingOrders: String,
    val pendingPayments: String,
    val salesDisclaimer: String,
    val quickActions: String,
    val createPoster: String,
    val writePromo: String,
    val addOrder: String,
    val addProduct: String,
    val recentCustomers: String,
    val popularProducts: String,
    val recentActivity: String,
    val voiceAssistant: String,
    val signIn: String,
    val createAccount: String,
    val getStarted: String,
    val confirmAction: String,
    val cancel: String,
    val save: String,
    val share: String,
    val copy: String,
    val retry: String,
    val logout: String,
    val upgradePlan: String,
)

object StringProvider {
    private val en = Strings(
        langCode = "en",
        tagline = "Run your business smarter. Create. Sell. Grow.",
        navHome = "Home",
        navStudio = "Studio",
        navCatalogue = "Catalogue",
        navOrders = "Orders",
        navMore = "More",
        totalOrders = "Total Orders",
        recordedSales = "Recorded Sales",
        pendingOrders = "Pending Orders",
        pendingPayments = "Pending Dues",
        salesDisclaimer = "Recorded sales reflect entries made by you and are not independently verified.",
        quickActions = "Quick Actions",
        createPoster = "Create Poster",
        writePromo = "Write Promo",
        addOrder = "New Order",
        addProduct = "Add Product",
        recentCustomers = "Recent Customers",
        popularProducts = "Popular Products",
        recentActivity = "Recent Marketing",
        voiceAssistant = "Voice Assistant",
        signIn = "Sign In",
        createAccount = "Create Account",
        getStarted = "Get Started",
        confirmAction = "Confirm",
        cancel = "Cancel",
        save = "Save",
        share = "Share",
        copy = "Copy",
        retry = "Retry",
        logout = "Sign Out",
        upgradePlan = "Upgrade Plan",
    )

    private val hi = Strings(
        langCode = "hi",
        tagline = "अपना व्यवसाय स्मार्ट तरीके से चलाएं। बनाएं। बेचें। बढ़ें।",
        navHome = "होम",
        navStudio = "स्टूडियो",
        navCatalogue = "कैटलॉग",
        navOrders = "ऑर्डर",
        navMore = "अधिक",
        totalOrders = "कुल ऑर्डर",
        recordedSales = "दर्ज बिक्री",
        pendingOrders = "पेंडिंग ऑर्डर",
        pendingPayments = "बकाया भुगतान",
        salesDisclaimer = "दर्ज बिक्री केवल आपके द्वारा डाली गई जानकारी पर आधारित है और स्वतंत्र रूप से सत्यापित नहीं है।",
        quickActions = "त्वरित कार्य",
        createPoster = "पोस्टर बनाएं",
        writePromo = "मैसेज लिखें",
        addOrder = "नया ऑर्डर",
        addProduct = "उत्पाद जोड़ें",
        recentCustomers = "हाल के ग्राहक",
        popularProducts = "लोकप्रिय उत्पाद",
        recentActivity = "हालिया मार्केटिंग",
        voiceAssistant = "वॉइस असिस्टेंट",
        signIn = "साइन इन करें",
        createAccount = "खाता बनाएं",
        getStarted = "शुरू करें",
        confirmAction = "पुष्टि करें",
        cancel = "रद्द करें",
        save = "सहेजें",
        share = "शेयर करें",
        copy = "कॉपी करें",
        retry = "फिर कोशिश करें",
        logout = "लॉग आउट",
        upgradePlan = "प्लान अपग्रेड करें",
    )

    private val ur = Strings(
        langCode = "ur",
        tagline = "اپنا کاروبار ہوشیاری سے چلائیں۔ بنائیں۔ بیچیں۔ بڑھیں۔",
        navHome = "ہوم",
        navStudio = "اسٹوڈیو",
        navCatalogue = "کیٹلاگ",
        navOrders = "آرڈرز",
        navMore = "مزید",
        totalOrders = "کل آرڈرز",
        recordedSales = "درج سیلز",
        pendingOrders = "زیر التواء آرڈرز",
        pendingPayments = "بقایا ادائیگیاں",
        salesDisclaimer = "درج شدہ سیلز آپ کی داخل کردہ معلومات پر مبنی ہیں اور آزادانہ تصدیق شدہ نہیں ہیں۔",
        quickActions = "فوری کام",
        createPoster = "پوسٹر بنائیں",
        writePromo = "پیغام لکھیں",
        addOrder = "نیا آرڈر",
        addProduct = "پروڈکٹ شامل کریں",
        recentCustomers = "حالیہ گاہک",
        popularProducts = "مقبول پروڈکٹس",
        recentActivity = "حالیہ مارکیٹنگ",
        voiceAssistant = "وائس اسسٹنٹ",
        signIn = "سائن ان کریں",
        createAccount = "اکاؤنٹ بنائیں",
        getStarted = "شروع کریں",
        confirmAction = "تصدیق کریں",
        cancel = "منسوخ کریں",
        save = "محفوظ کریں",
        share = "شیئر کریں",
        copy = "کاپی کریں",
        retry = "دوبارہ کوشش کریں",
        logout = "لاگ آؤٹ",
        upgradePlan = "پلان اپ گریڈ کریں",
    )

    fun forLanguage(code: String): Strings = when (code) {
        "hi" -> hi
        "ur" -> ur
        else -> en
    }
}

val LocalStrings = staticCompositionLocalOf { StringProvider.forLanguage("en") }

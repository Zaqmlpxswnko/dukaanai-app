import { generateWithAIGateway } from '../aiGateway.js';
import type { SupportedLanguage } from '../providers/types.js';

export type VoiceIntent =
  | 'create_poster'
  | 'add_products'
  | 'write_message'
  | 'show_pending_orders'
  | 'show_dashboard'
  | 'unknown';

export interface VoiceCommandResult {
  intent: VoiceIntent;
  spokenReply: string;
  requiresConfirmation: boolean;
  isDestructiveOrMutating: boolean;
  extracted: {
    productName?: string;
    quantity?: number;
    topic?: string;
    priceText?: string;
  };
  suggestedActionRoute: string;
  provider: string;
  isFallback: boolean;
  fallbackReason?: string;
}

function parseRuleBased(transcript: string, language: SupportedLanguage): Omit<VoiceCommandResult, 'provider' | 'isFallback' | 'fallbackReason'> {
  const t = transcript.toLowerCase();
  const numMatch = t.match(/\b(\d{1,3})\b/);
  const qty = numMatch ? Number(numMatch[1]) : undefined;
  const priceMatch = transcript.match(/(?:₹|rs\.?|inr)\s*(\d[\d,]*(?:\.\d{1,2})?)/i);

  if (/(poster|पोस्टर|پوسٹر|banner|flyer)/i.test(transcript)) {
    const product = transcript
      .replace(/(create|make|generate|a|an|poster|for|my|new|पोस्टर|बनाओ|बनाएं|کے لیے|پوسٹر|بنائیں)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
    return {
      intent: 'create_poster',
      requiresConfirmation: true,
      isDestructiveOrMutating: true,
      extracted: { productName: product || undefined, priceText: priceMatch ? `₹${priceMatch[1]}` : undefined },
      suggestedActionRoute: 'poster_generator',
      spokenReply:
        language === 'hi'
          ? `मैं "${product || 'आपके उत्पाद'}" के लिए पोस्टर तैयार करने वाला हूँ। कृपया आगे बढ़ने से पहले पुष्टि करें।`
          : language === 'ur'
            ? `میں "${product || 'آپ کے پروڈکٹ'}" کے لیے پوسٹر بنانے جا رہا ہوں۔ براہ کرم تصدیق کریں۔`
            : `I can prepare a poster for "${product || 'your product'}". Please confirm before I open and save it.`,
    };
  }

  if (/(add|जोड़ें|जोड़ो|شامل).*(product|item|catalogue|catalog|कैटलॉग|کیٹلاگ)/i.test(transcript) || /(product|products).*catalogue/i.test(transcript)) {
    return {
      intent: 'add_products',
      requiresConfirmation: true,
      isDestructiveOrMutating: true,
      extracted: { quantity: qty ?? 1 },
      suggestedActionRoute: 'catalogue_manager',
      spokenReply:
        language === 'hi'
          ? `आप कैटलॉग में ${qty ?? 1} उत्पाद जोड़ना चाहते हैं। कोई रिकॉर्ड बदलने से पहले कृपया पुष्टि करें।`
          : language === 'ur'
            ? `آپ کیٹلاگ میں ${qty ?? 1} اشیاء شامل کرنا چاہتے ہیں۔ براہ کرم پہلے تصدیق کریں۔`
            : `You asked to add ${qty ?? 1} product(s) to your catalogue. Please confirm before making changes to your catalogue.`,
    };
  }

  if (/(message|whatsapp|caption|promo|मैसेज|संदेश|پیغام|کپشن)/i.test(transcript)) {
    return {
      intent: 'write_message',
      requiresConfirmation: false,
      isDestructiveOrMutating: false,
      extracted: { topic: transcript.trim().slice(0, 120) },
      suggestedActionRoute: 'marketing_assistant',
      spokenReply:
        language === 'hi'
          ? 'मैं आपके लिए प्रचार संदेश लिखने के लिए मार्केटिंग असिस्टेंट खोल सकता हूँ।'
          : language === 'ur'
            ? 'میں آپ کے لیے پروموشنل پیغام لکھنے کے لیے مارکیٹنگ اسسٹنٹ کھول سکتا ہوں۔'
            : 'I can open the Marketing Assistant to draft your promotional message.',
    };
  }

  if (/(pending|order|payment|ऑर्डर|पेंडिंग|آرڈر|پینڈنگ)/i.test(transcript)) {
    return {
      intent: 'show_pending_orders',
      requiresConfirmation: false,
      isDestructiveOrMutating: false,
      extracted: {},
      suggestedActionRoute: 'orders_pending',
      spokenReply:
        language === 'hi'
          ? 'मैं आपके पेंडिंग ऑर्डर दिखा रहा हूँ।'
          : language === 'ur'
            ? 'میں آپ کے زیر التواء آرڈرز دکھا رہا ہوں۔'
            : 'Showing your pending orders now.',
    };
  }

  if (/(dashboard|sales|summary|बिक्री|डैशबोर्ड|سیلز|ڈیش بورڈ)/i.test(transcript)) {
    return {
      intent: 'show_dashboard',
      requiresConfirmation: false,
      isDestructiveOrMutating: false,
      extracted: {},
      suggestedActionRoute: 'dashboard',
      spokenReply:
        language === 'hi'
          ? 'आपका बिज़नेस डैशबोर्ड खोल रहा हूँ।'
          : language === 'ur'
            ? 'آپ کا بزنس ڈیش بورڈ کھول رہا ہوں۔'
            : 'Opening your business dashboard.',
    };
  }

  return {
    intent: 'unknown',
    requiresConfirmation: false,
    isDestructiveOrMutating: false,
    extracted: {},
    suggestedActionRoute: 'dashboard',
    spokenReply:
      language === 'hi'
        ? 'माफ़ कीजिए, मैं समझ नहीं पाया। आप कह सकते हैं: "नए जूतों के लिए पोस्टर बनाओ" या "मेरे पेंडिंग ऑर्डर दिखाओ"।'
        : language === 'ur'
          ? 'معاف کیجیے، میں سمجھ نہیں سکا۔ آپ کہہ سکتے ہیں: "نئے جوتوں کا پوسٹر بنائیں" یا "میرے زیر التواء آرڈرز دکھائیں"۔'
          : 'Sorry, I did not catch that command. Try saying "Create a poster for my new shoes" or "Show my pending orders".',
  };
}

export async function interpretVoiceCommand(params: {
  businessId: string;
  userId?: string;
  transcript: string;
  language: SupportedLanguage;
}): Promise<VoiceCommandResult> {
  const local = parseRuleBased(params.transcript, params.language);

  const gw = await generateWithAIGateway({
    businessId: params.businessId,
    userId: params.userId,
    module: 'voice_assistant',
    request: {
      language: params.language,
      jsonMode: true,
      systemPrompt:
        'Classify a small shopkeeper voice command into JSON with keys: intent (create_poster|add_products|write_message|show_pending_orders|show_dashboard|unknown), spokenReply (short polite reply in the requested language), productName (optional string), quantity (optional number), priceText (optional string), topic (optional string). NEVER claim a record has already been changed.',
      userPrompt: `Language: ${params.language}\nTranscript: ${params.transcript}`,
      temperature: 0.1,
      maxTokens: 220,
    },
    fallbackGenerator: () => JSON.stringify(local),
  });

  if (gw.isFallback) {
    return {
      ...local,
      provider: gw.provider,
      isFallback: true,
      fallbackReason: gw.fallbackReason,
    };
  }

  try {
    const parsed = JSON.parse(gw.text) as {
      intent?: VoiceIntent;
      spokenReply?: string;
      productName?: string;
      quantity?: number;
      priceText?: string;
      topic?: string;
    };
    const allowed: VoiceIntent[] = [
      'create_poster',
      'add_products',
      'write_message',
      'show_pending_orders',
      'show_dashboard',
      'unknown',
    ];
    const intent = parsed.intent && allowed.includes(parsed.intent) ? parsed.intent : local.intent;
    const isMutating = intent === 'create_poster' || intent === 'add_products';
    const routeMap: Record<VoiceIntent, string> = {
      create_poster: 'poster_generator',
      add_products: 'catalogue_manager',
      write_message: 'marketing_assistant',
      show_pending_orders: 'orders_pending',
      show_dashboard: 'dashboard',
      unknown: 'dashboard',
    };
    return {
      intent,
      spokenReply: parsed.spokenReply || local.spokenReply,
      // Always ask confirmation before modifying important business records!
      requiresConfirmation: isMutating,
      isDestructiveOrMutating: isMutating,
      extracted: {
        productName: parsed.productName ?? local.extracted.productName,
        quantity: typeof parsed.quantity === 'number' ? parsed.quantity : local.extracted.quantity,
        priceText: parsed.priceText ?? local.extracted.priceText,
        topic: parsed.topic ?? local.extracted.topic,
      },
      suggestedActionRoute: routeMap[intent],
      provider: gw.provider,
      isFallback: false,
    };
  } catch {
    return {
      ...local,
      provider: 'local-template',
      isFallback: true,
      fallbackReason: 'External AI returned invalid JSON; used verified local command parser.',
    };
  }
}

import { generateWithAIGateway, STRICT_GROUNDING_INSTRUCTION, type GatewayResponse } from '../aiGateway.js';
import type { SupportedLanguage } from '../providers/types.js';

export type MarketingType =
  | 'whatsapp'
  | 'instagram'
  | 'product_description'
  | 'festival_ad'
  | 'business_description'
  | 'campaign_ideas';

export interface MarketingInput {
  businessId: string;
  userId?: string;
  type: MarketingType;
  language: SupportedLanguage;
  businessName: string;
  businessCategory: string;
  productName?: string;
  priceText?: string;
  offerText?: string;
  festivalName?: string;
  details?: string;
  tone?: 'friendly' | 'professional' | 'festive' | 'concise';
  contactInfo?: string;
}

function buildFallbackText(input: MarketingInput): string {
  const shop = input.businessName;
  const prod = input.productName?.trim() || 'our latest products';
  const priceLine = input.priceText?.trim() ? `Price: ${input.priceText.trim()}` : '';
  const offerLine = input.offerText?.trim() ? `Offer: ${input.offerText.trim()}` : '';
  const contact = input.contactInfo?.trim() ? `\nContact / WhatsApp: ${input.contactInfo.trim()}` : '';
  const fest = input.festivalName?.trim() || 'this festive season';

  if (input.language === 'hi') {
    const pLine = input.priceText?.trim() ? `\nकीमत: ${input.priceText.trim()}` : '';
    const oLine = input.offerText?.trim() ? `\nऑफ़र: ${input.offerText.trim()}` : '';
    const cLine = input.contactInfo?.trim() ? `\nसंपर्क / WhatsApp: ${input.contactInfo.trim()}` : '';
    switch (input.type) {
      case 'whatsapp':
        return `नमस्ते! ${shop} में आपका स्वागत है।\n\n${prod} अब उपलब्ध है।${pLine}${oLine}${input.details ? `\n${input.details}` : ''}${cLine}\n\nअधिक जानकारी या ऑर्डर के लिए हमें मैसेज करें।`;
      case 'instagram':
        return `${prod} — अब ${shop} पर उपलब्ध!\n${pLine}${oLine}\n${input.details || 'अपनी पसंद का सामान चुनने के लिए हमें DM करें।'}\n\n#${shop.replace(/\s+/g, '')} #LocalBusinessIndia #ShopLocal`;
      case 'product_description':
        return `${prod}${input.priceText ? ` (${input.priceText})` : ''}। ${input.details || `${shop} पर उपलब्ध।`} ${input.offerText ? `ऑफ़र: ${input.offerText}।` : ''}ऑर्डर करने के लिए संपर्क करें।`;
      case 'festival_ad':
        return `${fest} की हार्दिक शुभकामनाएँ!\n${shop} की ओर से ${prod} उपलब्ध है।${pLine}${oLine}${cLine}`;
      case 'business_description':
        return `${shop} एक विश्वसनीय ${input.businessCategory} स्टोर है। ${input.details || 'हम गुणवत्तापूर्ण उत्पाद और सरल ग्राहक सेवा प्रदान करते हैं।'}${cLine}`;
      case 'campaign_ideas':
        return `${shop} के लिए 3 व्यावहारिक प्रमोशन सुझाव:\n1. WhatsApp ब्रॉडकास्ट: ${prod} की साफ़ फ़ोटो और सही कीमत के साथ ग्राहकों को संदेश भेजें।\n2. डिजिटल कैटलॉग लिंक साझा करें ताकि ग्राहक घर बैठे उत्पाद देख सकें।\n3. नियमित ग्राहकों से सीधी फ़ीडबैक लेकर लोकप्रिय आइटम दोबारा स्टॉक करें।`;
    }
  }

  if (input.language === 'ur') {
    const pLine = input.priceText?.trim() ? `\nقیمت: ${input.priceText.trim()}` : '';
    const oLine = input.offerText?.trim() ? `\nآفر: ${input.offerText.trim()}` : '';
    const cLine = input.contactInfo?.trim() ? `\nرابطہ / WhatsApp: ${input.contactInfo.trim()}` : '';
    switch (input.type) {
      case 'whatsapp':
        return `السلام علیکم! ${shop} میں خوش آمدید۔\n\n${prod} اب دستیاب ہے۔${pLine}${oLine}${input.details ? `\n${input.details}` : ''}${cLine}\n\nآرڈر کے لیے ہمیں میسج کریں۔`;
      case 'instagram':
        return `${prod} — اب ${shop} پر دستیاب!${pLine}${oLine}\n${input.details || 'مزید تفصیل کے لیے DM کریں۔'}\n\n#${shop.replace(/\s+/g, '')} #ShopLocal`;
      case 'product_description':
        return `${prod}${input.priceText ? ` (${input.priceText})` : ''}۔ ${input.details || `${shop} پر دستیاب۔`}${input.offerText ? ` آفر: ${input.offerText}۔` : ''}`;
      case 'festival_ad':
        return `${fest} مبارک!\n${shop} کی جانب سے ${prod} دستیاب ہے۔${pLine}${oLine}${cLine}`;
      case 'business_description':
        return `${shop} آپ کی قریبی ${input.businessCategory} دکان ہے۔ ${input.details || 'معیاری اشیاء اور آسان سروس کے لیے ہم سے رابطہ کریں۔'}${cLine}`;
      case 'campaign_ideas':
        return `${shop} کے لیے 3 عملی آئیڈیاز:\n1. WhatsApp پر ${prod} کی واضح تصویر اور درست قیمت شیئر کریں۔\n2. آن لائن کیٹلاگ لنک صارفین کو بھیجیں۔\n3. پرانے گاہکوں کو نئے اسٹاک کی اطلاع دیں۔`;
    }
  }

  switch (input.type) {
    case 'whatsapp':
      return `Hello from ${shop}!\n\n${prod} is now available.${priceLine ? `\n${priceLine}` : ''}${offerLine ? `\n${offerLine}` : ''}${input.details ? `\n${input.details}` : ''}${contact}\n\nReply to this message to place your order or ask a question.`;
    case 'instagram':
      return `${prod} — available at ${shop}.\n${[priceLine, offerLine].filter(Boolean).join(' | ')}\n${input.details || 'DM us to check availability or order.'}\n\n#${shop.replace(/\s+/g, '')} #IndianSmallBusiness #ShopLocal`;
    case 'product_description':
      return `${prod}${input.priceText ? ` — ${input.priceText}` : ''}. ${input.details || `Available at ${shop}.`}${input.offerText ? ` ${input.offerText}.` : ''} Contact us for availability and ordering.`;
    case 'festival_ad':
      return `Warm wishes for ${fest} from ${shop}!\n${prod} is available in store.${priceLine ? `\n${priceLine}` : ''}${offerLine ? `\n${offerLine}` : ''}${contact}`;
    case 'business_description':
      return `${shop} is a local ${input.businessCategory} business. ${input.details || 'Visit or message us for our latest catalogue and product availability.'}${contact}`;
    case 'campaign_ideas':
      return `3 practical campaign ideas for ${shop}:\n1. Share ${prod} on WhatsApp Status with the exact price and clear product photo.\n2. Send your public catalogue link to repeat customers so they can browse easily.\n3. Post a short festival or weekend availability update with your contact info.`;
  }
}

export async function generateMarketingContent(input: MarketingInput): Promise<GatewayResponse> {
  const userFacts = [
    `Content type: ${input.type}`,
    `Business name: ${input.businessName}`,
    `Category: ${input.businessCategory}`,
    `Tone: ${input.tone ?? 'friendly'}`,
    input.productName ? `Product: ${input.productName}` : null,
    input.priceText ? `Exact price: ${input.priceText}` : null,
    input.offerText ? `User-stated offer/discount: ${input.offerText}` : 'Offer/discount: NONE (do NOT invent any discount)',
    input.festivalName ? `Festival/occasion: ${input.festivalName}` : null,
    input.details ? `Additional verified details: ${input.details}` : null,
    input.contactInfo ? `Contact: ${input.contactInfo}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const cacheKeyInput = JSON.stringify({
    type: input.type,
    businessName: input.businessName,
    category: input.businessCategory,
    productName: input.productName ?? '',
    priceText: input.priceText ?? '',
    offerText: input.offerText ?? '',
    festivalName: input.festivalName ?? '',
    details: input.details ?? '',
    tone: input.tone ?? 'friendly',
    contactInfo: input.contactInfo ?? '',
  });

  return generateWithAIGateway({
    businessId: input.businessId,
    userId: input.userId,
    module: `marketing_${input.type}`,
    cacheKeyInput,
    request: {
      language: input.language,
      systemPrompt: `${STRICT_GROUNDING_INSTRUCTION[input.language]} Return only the final ready-to-share text without markdown headings or commentary.`,
      userPrompt: `Generate ready-to-use copy strictly using these facts:\n${userFacts}`,
      temperature: 0.65,
      maxTokens: 450,
    },
    fallbackGenerator: () => buildFallbackText(input),
  });
}

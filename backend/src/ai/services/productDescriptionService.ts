import { generateMarketingContent } from './marketingService.js';
import type { SupportedLanguage } from '../providers/types.js';
import type { GatewayResponse } from '../aiGateway.js';

export async function generateProductDescription(params: {
  businessId: string;
  userId?: string;
  language: SupportedLanguage;
  businessName: string;
  businessCategory: string;
  productName: string;
  priceText?: string;
  details?: string;
}): Promise<GatewayResponse> {
  return generateMarketingContent({
    ...params,
    type: 'product_description',
    tone: 'professional',
  });
}

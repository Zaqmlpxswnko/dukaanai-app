import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Errors } from '../../utils/errors.js';
import { getEnv } from '../../config/env.js';
import { isFeatureEnabled, requireBusiness, trackEvent } from '../../middleware/auth.js';
import { interpretVoiceCommand } from '../../ai/services/voiceAssistantService.js';

export async function voiceRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/api/v1/ai/voice-command',
    {
      preHandler: [requireBusiness],
      config: { rateLimit: { max: getEnv().AI_RATE_LIMIT_MAX_PER_MIN, timeWindow: '1 minute' } },
    },
    async (request) => {
      if (!(await isFeatureEnabled('voice_assistant_enabled'))) {
        throw Errors.serviceUnavailable('Voice assistant is temporarily paused.');
      }
      const body = z
        .object({
          transcript: z.string().trim().min(2).max(400),
          language: z.enum(['en', 'hi', 'ur']).default('en'),
        })
        .parse(request.body);

      const result = await interpretVoiceCommand({
        businessId: request.auth!.businessId!,
        userId: request.auth!.userId,
        transcript: body.transcript,
        language: body.language,
      });

      await trackEvent({
        businessId: request.auth!.businessId,
        userId: request.auth!.userId,
        eventName: 'voice_command',
        properties: { intent: result.intent, language: body.language },
      });

      return result;
    },
  );
}

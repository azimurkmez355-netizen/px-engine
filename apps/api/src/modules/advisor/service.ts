import Anthropic from '@anthropic-ai/sdk';
import type { Fact } from '@prisma/client';
import { env } from '../../config/env.js';
import { LEVEL_LABEL } from '../verification/service.js';

/**
 * AI Ürün Danışmanı — yalnızca doğrulanmış ürün bilgilerine dayanır.
 * Bilgiler Claude'a "custom content" belgesi olarak verilir ve citations açıktır;
 * böylece her cümlenin dayandığı bilgi satırı (ve onun kaynağı) geri izlenebilir.
 */
const MODEL = 'claude-opus-5-5';

const SYSTEM = `Sen bir e-ticaret ürün sayfasındaki ürün danışmanısın.
Kurallar:
- Yalnızca sana verilen "Ürün bilgi tabanı" belgesindeki bilgileri kullan. Genel bilgi, tahmin veya başka ürünlerden çıkarım yapma.
- Sorunun cevabı belgede yoksa bunu açıkça söyle: "Bu konuda doğrulanmış bilgi bulunmuyor." Eksik bilgiyi tamamlamaya çalışma.
- Ürünle ilgisi olmayan sorulara kısaca yalnızca bu ürün hakkında yardımcı olabileceğini söyle.
- Kutu içeriği, uyumluluk ve ölçü gibi bilgileri yalnızca belgede açıkça varsa ver.
- Türkçe, kısa ve net yanıt ver.`;

export interface AdvisorAnswer {
  answer: string;
  sources: Array<{ factId: string; label: string; value: string; sourceName: string; sourceUrl: string | null; level: string }>;
  insufficient: boolean;
  model: string;
}

export function advisorConfigured() {
  return !!env.ANTHROPIC_API_KEY;
}

export async function askAdvisor(product: { brand: string; model: string }, facts: Fact[], question: string): Promise<AdvisorAnswer> {
  if (!advisorConfigured()) throw new Error('AI servisi yapılandırılmadı');
  const usable = facts.filter(
    (f) => (f.verificationLevel === 'MANUFACTURER_OFFICIAL' || f.verificationLevel === 'TRUSTED_PROVIDER') && f.conflictStatus !== 'CONFLICT',
  );
  if (!usable.length) {
    return { answer: 'Bu ürün için henüz doğrulanmış bilgi bulunmuyor.', sources: [], insufficient: true, model: MODEL };
  }

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 2000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low' },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'document',
            title: `Ürün bilgi tabanı — ${product.brand} ${product.model}`,
            source: {
              type: 'content',
              content: usable.map((f) => ({
                type: 'text' as const,
                text: `${f.label}: ${f.value}${f.unit ? ` ${f.unit}` : ''} (Kaynak: ${f.sourceName}; ${LEVEL_LABEL[f.verificationLevel]})`,
              })),
            },
            citations: { enabled: true },
          },
          { type: 'text', text: question },
        ],
      },
    ],
  });

  if (response.stop_reason === 'refusal') {
    return { answer: 'Bu soruya yanıt verilemiyor.', sources: [], insufficient: true, model: response.model };
  }

  let answer = '';
  const cited = new Set<number>();
  for (const block of response.content) {
    if (block.type !== 'text') continue;
    answer += block.text;
    for (const c of block.citations ?? []) {
      if (c.type === 'content_block_location') {
        for (let i = c.start_block_index; i < c.end_block_index; i++) cited.add(i);
      }
    }
  }
  const sources = [...cited]
    .map((i) => usable[i])
    .filter((f): f is Fact => !!f)
    .map((f) => ({ factId: f.id, label: f.label, value: f.value, sourceName: f.sourceName, sourceUrl: f.sourceUrl, level: f.verificationLevel }));
  return { answer: answer.trim(), sources, insufficient: sources.length === 0, model: response.model };
}

import { GroqClient } from '../../infrastructure/llm/GroqClient';
import './registry';
import { ContentCategory, getCategory, listCategories } from './types';

/**
 * CategoryDetector — menentukan ContentCategory dari topik.
 * Urutan resolusi:
 *   1. Override eksplisit (jika dispesifikkan & valid)
 *   2. Deteksi LLM (Groq, jika API key tersedia)
 *   3. Heuristik keyword (fallback tanpa network)
 *   4. 'general' (fallback terakhir)
 */
export class CategoryDetector {
  private readonly knownIds: string[];

  constructor() {
    this.knownIds = listCategories().map((c) => c.id);
  }

  /** Kembalikan id kategori (string) berdasarkan topik. */
  async detect(topic: string, lang = 'id', override?: string): Promise<string> {
    if (override && this.knownIds.includes(override)) {
      return override;
    }

    // 1) LLM detection
    const llmId = await this.detectViaLLM(topic, lang);
    if (llmId && this.knownIds.includes(llmId)) {
      return llmId;
    }

    // 2) Heuristic
    const heurId = this.detectViaHeuristic(topic);
    if (heurId) return heurId;

    return 'general';
  }

  /** Kembalikan objek ContentCategory lengkap. */
  async resolve(topic: string, lang = 'id', override?: string): Promise<ContentCategory> {
    const id = await this.detect(topic, lang, override);
    return getCategory(id);
  }

  private async detectViaLLM(topic: string, lang: string): Promise<string | null> {
    try {
      const groq = new GroqClient();
      if (!groq.isAvailable) return null;

      const options = listCategories()
        .map((c) => `- ${c.id}: ${c.label} — ${c.description}`)
        .join('\n');

      const system = `Kamu adalah klasifikasi topik video. Pilih SATU kategori paling tepat dari daftar berikut untuk topik yang diberikan. Balas HANYA dengan id kategori (snake_case), tanpa teks lain.\n\n${options}`;

      const user = `Topik: "${topic}"\nBahasa: ${lang}\n\nId kategori:`;

      const res = await groq.complete({
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: 0.1,
        maxTokens: 32,
      });

      const text = res.content.trim().toLowerCase();
      const match = text.match(/[a-z_]+/);
      const id = match ? match[0] : '';
      return this.knownIds.includes(id) ? id : null;
    } catch {
      return null;
    }
  }

  private detectViaHeuristic(topic: string): string | null {
    const t = topic.toLowerCase();
    const scores: Record<string, number> = {};

    const add = (id: string, patterns: RegExp[], weight = 1) => {
      for (const p of patterns) {
        if (p.test(t)) scores[id] = (scores[id] || 0) + weight;
      }
    };

    add('book_review', [
      /\breview\s+buku\b/i, /\bulasan\s+buku\b/i, /\bresensi\s+buku\b/i,
      /\bbuku\b.*\breview\b/i, /\breview\s+of\b/i, /\bbook\s+review\b/i,
      /\bringkasan\s+buku\b/i, /\bsummary\s+of\b.*\bbook\b/i,
    ], 3);

    add('listicle_facts', [
      /\b\d+\s*(fakta|facts|hal|things|reasons|mitos|myths|rahasia|secrets|tips|daftar|list|angk[ae])\b/i,
      /\btop\s*\d+/i, /\b\d+\s*(fact|myth|reason)\b/i,
      /\b[5-9]\s*fakta\b/i, /\bn\s+things\s+you\b/i,
    ], 3);

    add('how_to_tutorial', [
      /\bcara\b/i, /\bhow\s+to\b/i, /\btutorial\b/i, /\blangkah\b/i,
      /\bpanduan\b/i, /\bstep\s*by\s*step\b/i, /\bbegini\s+cara\b/i,
      /\bpanduan\s+lengkap\b/i,
    ], 2);

    add('news_commentary', [
      /\bberita\b/i, /\bnews\b/i, /\bterbaru\b/i, /\bterkini\b/i,
      /\bkontroversi\b/i, /\bvirus\b/i, /\bkebijakan\b/i, /\bpemilu\b/i,
      /\bbreaking\b/i, /\bskandal\b/i, /\bkrisis\b/i,
      /\b(2023|2024|2025|2026)\b/i,
    ], 2);

    add('entertainment', [
      /\blucu\b/i, /\bfun\s+fact\b/i, /\bfakta\s+unik\b/i, /\bdrama\b/i,
      /\bselebriti\b/i, /\bcelebrity\b/i, /\bvi?ral\b/i, /\bmeme\b/i,
      /\bngakak\b/i, /\bhilarious\b/i,
    ], 2);

    add('analytical_insight', [
      /\bkenapa\b/i, /\bmengapa\b/i, /\bwhy\b/i, /\balasan\b/i,
      /\brahasia\s+di\s+balik\b/i, /\bthe\s+truth\s+about\b/i,
      /\bparadoks\b/i, /\bironi\b/i, /\bfenomena\b/i, /\bmisteri\b/i,
    ], 2);

    add('psychology', [
      /\bpsikologi\b/i, /\bmental\b/i, /\botak\b/i, /\bkebiasaan\s+otak\b/i,
      /\bstrap\b/i, /\btrauma\b/i, /\bi?healing\b/i, /\boverthinking\b/i,
      /\bstres\b/i, /\bcemas\b/i, /\bdepresi\b/i, /\bburnout\b/i,
      /\bias\s+kognitif\b/i, /\bmotivasi\b/i, /\bperilaku\b/i, /\bneuro\b/i,
      /\bkebiasaan\s+(buruk|jelek)\b/i, /\bself\s*[-\s]?esteem\b/i,
    ], 3);

    add('storytelling', [
      /\bstorytelling\b/i, /\bcerita\b/i, /\bnarasi\b/i, /\bplot\b/i,
      /\bkarakter\b/i, /\barchetype\b/i, /\bkisah\b/i, /\bdongeng\b/i,
      /\bcopywriting\b/i, /\biklan\b/i, /\bhook\s+(cerita|emosi)\b/i,
      /\bthree\s*[- ]?act\b/i, /\bhero.?s?\s+journey\b/i, /\bstruktur\s+cerita\b/i,
    ], 3);

    add('history', [
      /\bsejarah\b/i, /\bhistory\b/i, /\bkronologi\b/i, /\bzaman\b/i,
      /\bkerajaan\b/i, /\bperang\b/i, /\bmasa\s+lalu\b/i, /\b[jJ]aman\b/i,
      /\babad\s+(ke\s*)?\d+/i, /\btahun\s+\d{3,4}\b/i, /\bsitus\s+sejarah\b/i,
    ], 2);

    add('science_explainer', [
      /\bsains\b/i, /\bscience\b/i, /\bapa\s+itu\b/i, /\bbagaimana\s+[a-z]+\s+bekerja\b/i,
      /\bhow\s+does?\s+\w+\s+work\b/i, /\bfisika\b/i, /\bbiologi\b/i, /\bkimia\b/i,
      /\bmekanisme\b/i, /\beksperimen\b/i, /\bpenjelasan\s+ilmiah\b/i,
    ], 2);

    add('self_improvement', [
      /\bpengembangan\s+diri\b/i, /\bself[\s-]?improvement\b/i, /\bproduktivitas\b/i,
      /\bkebiasaan\s+(baik|sehat|baru)\b/i, /\bdisiplin\b/i, /\bsistem\s+(bukan|niat)\b/i,
      /\batomic\s+habits\b/i, /\btiny\s+habits\b/i, /\bmotivasi\s+diri\b/i,
      /\bakhiri\s+prokrastinasi\b/i, /\bperbaiki\s+diri\b/i,
    ], 2);

    add('documentary_explainer', [
      /\bsejarah\b/i, /\bhistory\b/i, /\bbagaimana\b.*\bbekerja\b/i,
      /\bhow\b.*\bworks\b/i, /\bcerita\b/i, /\buntold\b/i,
      /\bdokumenter\b/i, /\bdocumentary\b/i,
    ], 1);

    let best: string | null = null;
    let bestScore = 0;
    for (const [id, score] of Object.entries(scores)) {
      if (score > bestScore) {
        bestScore = score;
        best = id;
      }
    }
    return best;
  }
}

export async function resolveCategory(
  topic: string,
  lang = 'id',
  override?: string,
): Promise<ContentCategory> {
  const detector = new CategoryDetector();
  return detector.resolve(topic, lang, override);
}

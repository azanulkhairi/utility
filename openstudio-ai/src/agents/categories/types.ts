/**
 * ContentCategory — konsep first-class yang mendefinisikan "logika" berbeda
 * untuk tiap jenis topik video. Menggantikan pemakaian longgar `contentType`
 * dengan profil perilaku per-agent yang kaya.
 *
 * Setiap kategori membawa panduan spesifik untuk:
 *  - ResearchAgent   (fokus riset, instruksi, durasi default)
 *  - ScriptAgent     (struktur narasi, gaya hook, panduan penulisan)
 *  - NarrativeEngine (struktur default)
 *  - CreativeDirectorEngine (gaya visual, musik, mood warna)
 *  - SEOEngine/PublishingEngine (pola judul, label YouTube)
 */

export type ContentTypeTag = 'educational' | 'documentary' | 'entertainment';

/**
 * Strategi riset yang benar-benar mengubah METODE pengumpulan data,
 * bukan sekadar kata-kata prompt. Setiap strategi memetakan ke sumber
 * eksternal / pendekatan ekstraksi yang berbeda di ResearchAgent.
 *  - llm_only         : LLM + Wikipedia (default)
 *  - book_sources     : metadata & kutipan dari Open Library / Google Books
 *  - fact_sources     : ekstraksi fakta terstruktur dari Wikipedia/DBpedia
 *  - academic_sources : paper & studi dari Semantic Scholar / PubMed
 *  - narrative_sources: library narasi (archetype/beat/hook) sebagai rujukan
 */
export type ResearchStrategy =
  | 'llm_only'
  | 'book_sources'
  | 'fact_sources'
  | 'academic_sources'
  | 'narrative_sources';

export type NarrativeStructureType =
  | 'three_act'
  | 'hero_journey'
  | 'problem_solution'
  | 'educational_flow'
  | 'freytag'
  | 'listicle'
  | 'book_review';

export interface ResearchProfile {
  /** Instruksi riset spesifik kategori (menggantikan peta contentType lama). */
  instruction: string;
  /** Aspek yang harus diutamakan saat mengumpulkan fakta. */
  focus: string;
  /** Durasi default (detik) bila tidak dispesifikkan. */
  defaultDuration: number;
  /** Strategi pengumpulan data — menentukan sumber & metode riset (lihat ResearchStrategy). */
  strategy: ResearchStrategy;
  /** Sumber eksternal yang dipakai sebagai grounding (openlibrary, wikipedia, pubmed, semantic_scholar, storytrope, ...). */
  sources?: string[];
}

export interface ScriptProfile {
  /** Struktur narasi default untuk kategori ini. */
  defaultStructure: NarrativeStructureType;
  /** Formula hook yang disarankan (dalam bahasa Indonesia). */
  hookStyles: string[];
  /** Panduan penulisan spesifik yang disuntikkan ke prompt ScriptAgent. */
  guidance: string;
  /** Apakah tiap beat bernomor/terstruktur (listicle). */
  numberedBeats: boolean;
}

export interface CreativeProfile {
  /** Gaya visual default (mis. cinematic_documentary, minimalist_2d, ...). */
  visualStyle: string;
  /** Genre musik latar. */
  musicGenre: string;
  /** Mood warna dominan (deskriptif). */
  colorMood: string;
  /** Tingkat energi penyutradaraan default. */
  energy: 'low' | 'medium' | 'high' | 'very_high';
}

export interface SeoProfile {
  /** Pola judul YouTube yang diuji A/B (maks < 60 karakter, ada power word). */
  titlePatterns: string[];
  /** Label kategori YouTube untuk publishing. */
  youtubeCategory: string;
}

export interface ContentCategory {
  /** Identifier unik & stabil (snake_case). */
  id: string;
  /** Label manusia (Indonesia). */
  label: string;
  /** Penjelasan singkat kapan memakai kategori ini. */
  description: string;
  /** Tag contentType warisan agar cabang `contentType` lama tetap berfungsi. */
  contentType: ContentTypeTag;
  research: ResearchProfile;
  script: ScriptProfile;
  creative: CreativeProfile;
  seo: SeoProfile;
}

export const CONTENT_CATEGORIES: ContentCategory[] = [];

export function registerCategory(category: ContentCategory): void {
  const existing = CONTENT_CATEGORIES.findIndex((c) => c.id === category.id);
  if (existing >= 0) {
    CONTENT_CATEGORIES[existing] = category;
  } else {
    CONTENT_CATEGORIES.push(category);
  }
}

export function getCategory(id: string | undefined | null): ContentCategory {
  if (id) {
    const found = CONTENT_CATEGORIES.find((c) => c.id === id);
    if (found) return found;
  }
  return getCategory('general');
}

export function listCategories(): ContentCategory[] {
  return CONTENT_CATEGORIES.slice();
}

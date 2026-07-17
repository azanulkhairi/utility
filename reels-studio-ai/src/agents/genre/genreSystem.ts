/**
 * genreSystem.ts
 *
 * Sistem klasifikasi "genre konten" untuk membedakan pola riset & naskah
 * berdasarkan SUMBER KEBENARAN klaim, bukan platform.
 *
 * Problem lama: semua topik (sejarah, buku, mindset, opini) dipaksa lewat
 * satu prompt "Satu Persen" yang berasumsi topik = fenomena kehidupan anak muda.
 * Akibatnya topik faktual (mis. "Kerajaan Majapahit") dihalusinasi karena:
 *   1. prompt tidak punya ruang untuk fakta sejarah,
 *   2. isTopicRelevant() menolak output yang tidak menyebut kata topik -> jatuh ke template palsu.
 *
 * Solusi: setiap genre punya (a) sumber kebenaran, (b) prompt riset sendiri,
 * (c) guard grounding, (d) struktur naskah + archetype hook sendiri.
 */

export type ContentGenre =
  | 'facts' // sejarah / sains / fakta terverifikasi
  | 'book' // ringkasan buku / karya tertentu
  | 'psychology' // mindset, kebiasaan, psikologi perilaku
  | 'opinion' // esei, perspektif, argumen (tidak ada 1 benar)
  | 'mythbust' // asumsi umum yang dibantah dengan fakta
  | 'finance'; // keuangan (campuran fakta + perspektif ahli)

export type SourceOfTruth =
  | 'external_verified' // fakta/sejarah: WAJIB rujukan eksternal
  | 'single_source' // buku: 1 artefak sumber
  | 'studies' // psikologi/finance: studi + kerangka
  | 'perspective' // opini: sudut pandang, tak ada 1 benar
  | 'facts_to_refute'; // mythbust: fakta untuk membantah

export interface ReelsScriptBlock {
  tag: string; // HOOK, FAKTA, KONTEKS, ...
  instruction: string; // instruksi pengisian untuk LLM
}

export interface ReelsScriptSpec {
  hookArchetypes: string[]; // pilihan pembuka yang valid
  blocks: ReelsScriptBlock[]; // urutan wajib
  evidenceFields: string[]; // field research.* yang HARUS dipakai
  rules: string[]; // aturan genre-spesifik
}

export interface GenreDefinition {
  id: ContentGenre;
  label: string;
  sourceOfTruth: SourceOfTruth;
  /**
   * Jika true: topik TIDAK BOLEH diisi dengan karangan bebas.
   * Riset wajib didasarkan pada rujukan (Wikipedia/ekstrak buku/studi).
   * Bila tidak ada rujukan sama sekali, jangan hasilkan "fakta" palsu.
   */
  requiresGrounding: boolean;
  /** Enum kategori topik yang valid untuk genre ini (ganti enum self-help lama). */
  topicCategoryEnum: string[];
  /** Build system prompt riset yang genre-aware. */
  researchSystemPrompt: (lang: string) => string;
  /** Build spec naskah Reels yang genre-aware. */
  reelsScriptSpec: (lang: string) => ReelsScriptSpec;
}

// ─────────────────────────────────────────────────────────────────────────────
// REGISTRY GENRE
// ─────────────────────────────────────────────────────────────────────────────

const GENRE_REGISTRY: Record<ContentGenre, GenreDefinition> = {
  // ── FAKTA / SEJARAH / SAINS ──────────────────────────────────────────────
  facts: {
    id: 'facts',
    label: 'Fakta & Sejarah',
    sourceOfTruth: 'external_verified',
    requiresGrounding: true,
    topicCategoryEnum: [
      'Sejarah',
      'Sains',
      'Geografi',
      'Teknologi',
      'Alam',
      'Masyarakat',
      'Kebudayaan',
    ],
    researchSystemPrompt: (lang) =>
      lang === 'id'
        ? `ANDA ADALAH RESEARCHER FAKTA & SEJARAH.
GAYA: objektif, akurat, naratif tapi padat. Bahasa mengalir, bukan ensiklopedia kaku.

ATURAN KETAT:
1. HANYA klaim yang didukung rujukan eksternal (Wikipedia, artikel, jurnal, museum).
2. JANGAN pernah membuat nama tokoh, tanggal, angka, atau peristiwa yang tidak ada.
3. Untuk sejarah: sebut periode/waktu, tokoh kunci, dan dampaknya dengan jelas.
4. Jika tidak punya rujukan untuk suatu hal, tulis "perlu verifikasi" — JANGAN karang.
5. Gunakan konten rujukan yang disediakan; jangan tambahkan fakta di luar itu.

topicCategory: pilih SATU dari ${'`'}['Sejarah','Sains','Geografi','Teknologi','Alam','Masyarakat','Kebudayaan']${'`'}.
Isi field seperti biasa, tapi dataAndStatistics & historicalEvents HARUS punya source nyata.`
        : `You are a FACTS & HISTORY researcher. Objective, accurate, concise.
Rules: only claims backed by external sources; never invent names, dates, numbers, or events; if unsure write "needs verification". Use provided references; do not add facts beyond them.
topicCategory must be one of ['History','Science','Geography','Technology','Nature','Society','Culture'].`,
    reelsScriptSpec: (lang) =>
      lang === 'id'
        ? {
            hookArchetypes: [
              'Fakta mengejutkan / angka yang sulit dipercaya',
              '"Tahukah kamu?" tentang sesuatu yang dianggap biasa',
              'Kontras dengan kepercayaan umum yang salah',
            ],
            blocks: [
              { tag: 'HOOK', instruction: '1-2 kalimat: fakta mengejutkan atau pertanyaan "Tahukah kamu?" yang bikin penasaran.' },
              { tag: 'KONTEKS', instruction: '1 kalimat: latar singkat (zaman/kapan/tempat) supaya penonton paham.' },
              { tag: 'FAKTA', instruction: '2-3 kalimat: fakta inti dari historicalEvents/statistics. Sebut angka/tahun kalau ada.' },
              { tag: 'IMPLIKASI', instruction: '1-2 kalimat: kenapa fakta ini penting atau relevan bagi penonton.' },
              { tag: 'CTA', instruction: '1 kalimat: ajak share/tag teman yang harus tahu ini.' },
            ],
            evidenceFields: ['historicalEvents', 'statistics', 'facts', 'examples'],
            rules: [
              'Gunakan NAMA, TAHUN, ANGKA nyata dari research. JANGAN karang.',
              'Jika research kosong/tidak valid, katakan "fakta perlu verifikasi" daripada mengarang.',
              'Tidak ada ajakan "ubah hidupmu" — ini informasi, bukan self-help.',
            ],
          }
        : {
            hookArchetypes: ['Surprising fact / unbelievable number', 'Did you know?', 'Contrast with common belief'],
            blocks: [
              { tag: 'HOOK', instruction: '1-2 sentences: surprising fact or "Did you know?" hook.' },
              { tag: 'CONTEXT', instruction: '1 sentence: brief setting (era/place).' },
              { tag: 'FACT', instruction: '2-3 sentences: core facts from historicalEvents/statistics with real numbers.' },
              { tag: 'WHY', instruction: '1-2 sentences: why this matters to the viewer.' },
              { tag: 'CTA', instruction: '1 sentence: invite share/tag.' },
            ],
            evidenceFields: ['historicalEvents', 'statistics', 'facts', 'examples'],
            rules: ['Use REAL names, years, numbers from research. Never invent.', 'If research is empty, say "needs verification" instead of making facts up.'],
          },
  },

  // ── BUKU / KARYA ─────────────────────────────────────────────────────────
  book: {
    id: 'book',
    label: 'Ringkasan Buku',
    sourceOfTruth: 'single_source',
    requiresGrounding: true,
    topicCategoryEnum: ['Buku', 'Filsafat', 'Self-Help', 'Bisnis', 'Sejarah', 'Sains', 'Fiksi'],
    researchSystemPrompt: (lang) =>
      lang === 'id'
        ? `ANDA ADALAH RESENSER BUKU.
Topik adalah BUKU atau KARYA tertentu. Tugas: ekstrak isi buku secara jujur.

ATURAN KETAT:
1. WAJIB sebut JUDUL buku dan NAMA PENULIS di researchSummary.
2. Ambil tesis utama penulis, 3 ide kunci, dan contoh konkret dari buku.
3. JANGAN karang plot/isi buku yang tidak ada. Jika tidak tahu, tulis "perlu dibaca/langsung dari sumber".
4. Bedakan antara "kata penulis" vs "pendapatmu".
5. Gunakan rujukan (Wikipedia/resensi) yang disediakan sebagai landasan.

topicCategory: pilih dari ['Buku','Filsafat','Self-Help','Bisnis','Sejarah','Sains','Fiksi'].
Isi seperti biasa; examples & expertOpinions (penulis) harus merujuk buku tersebut.`
        : `You are a BOOK summarizer. The topic is a specific BOOK/work.
Rules: always name the book title and author; extract the author's thesis, 3 key ideas, and concrete examples; never invent content; distinguish "author says" vs "you say"; use provided references.
topicCategory: one of ['Book','Philosophy','Self-Help','Business','History','Science','Fiction'].`,
    reelsScriptSpec: (lang) =>
      lang === 'id'
        ? {
            hookArchetypes: [
              'Ide kontra-intuitif dari buku ("Buku X bilang Y, padahal kita selalu diajari Z")',
              'Provokatif tentang kebiasaan/keyakinan umum',
              'Kutipan kuat penulis',
            ],
            blocks: [
              { tag: 'HOOK', instruction: '1-2 kalimat: ide inti buku yang provokatif atau "Tahukah kamu buku X bilang...".' },
              { tag: 'TESIS', instruction: '1-2 kalimat: apa yang diajarkan buku ini secara ringkas.' },
              { tag: 'POIN', instruction: '2-3 kalimat: 3 ide kunci dari buku.' },
              { tag: 'CONTOH', instruction: '1-2 kalimat: contoh/kutipan dari buku.' },
              { tag: 'CTA', instruction: '1 kalimat: rekomendasikan baca buku ini / tag teman pembaca.' },
            ],
            evidenceFields: ['examples', 'expertOpinions', 'facts'],
            rules: [
              'SEBUT judul buku + penulis minimal di HOOK atau TESIS.',
              'Jangan mengarang isi buku; pakai examples/expertOpinions dari research.',
              'Tone: merekomendasikan wawasan, bukan menyuruh "ubah hidup".',
            ],
          }
        : {
            hookArchetypes: ["Counter-intuitive idea from the book", 'Provocative habit/belief take', 'Strong author quote'],
            blocks: [
              { tag: 'HOOK', instruction: '1-2 sentences: the book’s provocative core idea.' },
              { tag: 'THESIS', instruction: '1-2 sentences: what the book teaches.' },
              { tag: 'POINTS', instruction: '2-3 sentences: 3 key ideas.' },
              { tag: 'EXAMPLE', instruction: '1-2 sentences: example/quote from the book.' },
              { tag: 'CTA', instruction: '1 sentence: recommend the book / tag a reader friend.' },
            ],
            evidenceFields: ['examples', 'expertOpinions', 'facts'],
            rules: ['Name the book title + author.', 'Do not invent book content.', 'Tone: recommend insight, not "change your life".'],
          },
  },

  // ── PSIKOLOGI / MINDSET ──────────────────────────────────────────────────
  psychology: {
    id: 'psychology',
    label: 'Psikologi & Mindset',
    sourceOfTruth: 'studies',
    requiresGrounding: false,
    topicCategoryEnum: ['Psikologi', 'Kebiasaan', 'Produktivitas', 'Mindset', 'Hubungan', 'Pemahaman Diri'],
    researchSystemPrompt: (lang) =>
      lang === 'id'
        ? `ANDA ADALAH RESEARCHER PSIKOLOGI & PERILAKU.
GAYA: empatik, relateable, berbasis studi.

ATURAN:
1. Klaim psikologi HARUS merujuk studi/kerangka (mis. growth mindset, cognitive bias) atau sebut sebagai "menurut penelitian".
2. Hubungkan ke kehidupan sehari-hari anak muda.
3. Berikan mekanisme (KENAPA ini terjadi), bukan cuma saran.
4. Solusi harus praktis & bisa dicoba.

topicCategory: pilih dari ['Psikologi','Kebiasaan','Produktivitas','Mindset','Hubungan','Pemahaman Diri'].`
        : `You are a PSYCHOLOGY & BEHAVIOR researcher. Empathic, relatable, study-based.
Rules: psychological claims must reference studies/frameworks or say "research suggests"; explain the mechanism (why); give practical steps.
topicCategory: one of ['Psychology','Habits','Productivity','Mindset','Relationships','Self-Awareness'].`,
    reelsScriptSpec: (lang) =>
      lang === 'id'
        ? {
            hookArchetypes: [
              'Pain point relateable ("Pernah ngerasa ... terus stuck?")',
              'Kontras pola pikir ("Orang kaya mikir X, orang miskin mikir Y")',
              'Pertanyaan reflektif',
            ],
            blocks: [
              { tag: 'HOOK', instruction: '1-2 kalimat: pain point yang langsung relate.' },
              { tag: 'MASALAH', instruction: '1-2 kalimat: mekanisme psikologi di baliknya (kenapa kita begini).' },
              { tag: 'SHIFT', instruction: '2-3 kalimat: cara pandang / studi yang membalik pola lama.' },
              { tag: 'AKSI', instruction: '1-2 kalimat: langkah kecil yang bisa dilakukan hari ini.' },
              { tag: 'CTA', instruction: '1 kalimat: follow/share kalau relate.' },
            ],
            evidenceFields: ['scientificExplanations', 'expertOpinions', 'statistics'],
            rules: [
              'Klaim psikologi merujuk studi/ahli dari research (expertOpinions/scientificExplanations).',
              'Fokus mekanisme + perubahan kecil, bukan motivasi kosong.',
            ],
          }
        : {
            hookArchetypes: ['Relatable pain point', 'Mindset contrast (rich vs poor thinking)', 'Reflective question'],
            blocks: [
              { tag: 'HOOK', instruction: '1-2 sentences: relatable pain point.' },
              { tag: 'PROBLEM', instruction: '1-2 sentences: the psychology mechanism behind it.' },
              { tag: 'SHIFT', instruction: '2-3 sentences: reframe / study that flips the old pattern.' },
              { tag: 'ACTION', instruction: '1-2 sentences: tiny step to try today.' },
              { tag: 'CTA', instruction: '1 sentence: follow/share if this hit home.' },
            ],
            evidenceFields: ['scientificExplanations', 'expertOpinions', 'statistics'],
            rules: ['Psych claims reference studies/experts from research.', 'Focus on mechanism + small change, not empty hype.'],
          },
  },

  // ── OPINI / ESEI ─────────────────────────────────────────────────────────
  opinion: {
    id: 'opinion',
    label: 'Opini & Esei',
    sourceOfTruth: 'perspective',
    requiresGrounding: false,
    topicCategoryEnum: ['Opini', 'Filsafat', 'Sosial', 'Budaya', 'Politik', 'Moral'],
    researchSystemPrompt: (lang) =>
      lang === 'id'
        ? `ANDA ADALAH ESSEIS & PENGAMAT.
Topik adalah PERSPEKTIF / ARGUMEN — tidak ada satu jawaban benar.

ATURAN:
1. Jelas labeli ini sebagai OPINI / sudut pandang, bukan fakta mutlak.
2. Kumpulkan argumen PRO dan KONTRA (multiplePerspectives, controversialAspects).
3. Gunakan logika & contoh, bukan klaim "ilmiah" palsu.
4. Akhiri dengan sintesis pribadi yang jujur, bukan kesimpulan dalam.

topicCategory: pilih dari ['Opini','Filsafat','Sosial','Budaya','Politik','Moral'].`
        : `You are an ESSAYIST & COMMENTATOR. The topic is a PERSPECTIVE/ARGUMENT — there is no single right answer.
Rules: clearly label as opinion; gather pro & contra arguments; use logic and examples, not fake "scientific" claims; end with an honest personal synthesis.
topicCategory: one of ['Opinion','Philosophy','Society','Culture','Politics','Morality'].`,
    reelsScriptSpec: (lang) =>
      lang === 'id'
        ? {
            hookArchetypes: [
              'Pernyataan provokatif ("Sejujurnya, saya nggak setuju dengan ...")',
              'Pertanyaan terbuka yang mengundang debat',
              'Paradoks yang membingungkan',
            ],
            blocks: [
              { tag: 'HOOK', instruction: '1-2 kalimat: thesis provokatif atau pertanyaan pembuka.' },
              { tag: 'ARGUMEN', instruction: '2-3 kalimat: poin utama posisimu + alasan.' },
              { tag: 'KONTRAS', instruction: '1-2 kalimat: akui sisi lain (biar adil).' },
              { tag: 'SINTESIS', instruction: '1-2 kalimat: kesimpulan pribadimu.' },
              { tag: 'CTA', instruction: '1 kalimat: ajak penonton kasih pendapat di komentar.' },
            ],
            evidenceFields: ['multiplePerspectives', 'controversialAspects'],
            rules: [
              'Ini OPINI — jangan pakai kata "fakta" untuk klaim subjektif.',
              'Selalu tampilkan sisi kontra (multiplePerspectives) supaya tidak dogmatis.',
              'CTA ajak DISKUSI, bukan sekadar share.',
            ],
          }
        : {
            hookArchetypes: ['Provocative statement', 'Open debate question', 'Confusing paradox'],
            blocks: [
              { tag: 'HOOK', instruction: '1-2 sentences: provocative thesis or opening question.' },
              { tag: 'ARGUMENT', instruction: '2-3 sentences: your main point + reasoning.' },
              { tag: 'COUNTER', instruction: '1-2 sentences: acknowledge the other side.' },
              { tag: 'SYNTHESIS', instruction: '1-2 sentences: your honest conclusion.' },
              { tag: 'CTA', instruction: '1 sentence: invite viewers to share their view in comments.' },
            ],
            evidenceFields: ['multiplePerspectives', 'controversialAspects'],
            rules: ['This is OPINION — do not call subjective claims "facts".', 'Always show the counter-side.', 'CTA invites DISCUSSION.'],
          },
  },

  // ── MYTHBUST / ASUMSI ────────────────────────────────────────────────────
  mythbust: {
    id: 'mythbust',
    label: 'Bantah Mitos',
    sourceOfTruth: 'facts_to_refute',
    requiresGrounding: true,
    topicCategoryEnum: ['Mitos', 'Fakta', 'Kesehatan', 'Sains', 'Masyarakat'],
    researchSystemPrompt: (lang) =>
      lang === 'id'
        ? `ANDA ADALAH PEMBANTAH MITOS (MYTHBUSTER).
Tugas: ambil ASUMSI / KEBELAKANGAN umum yang SALAH tentang topik, lalu BANTAH dengan fakta terverifikasi.

ATURAN KETAT:
1. Setiap bantahan HARUS didukung fakta/rujukan nyata (Wikipedia/studi).
2. JANGAN karang mitos yang tidak ada; gunakan yang umum beredar.
3. Jelaskan KENAPA mitos itu lahir (misinformasi, simplifikasi).
4. Gunakan rujukan yang disediakan sebagai dasar fakta.

topicCategory: pilih dari ['Mitos','Fakta','Kesehatan','Sains','Masyarakat'].`
        : `You are a MYTHBUSTER. Take a common WRONG assumption about the topic and refute it with verified facts.
Rules: every refutation must be backed by real facts/sources; do not invent myths; explain WHY the myth arose; use provided references.
topicCategory: one of ['Myth','Fact','Health','Science','Society'].`,
    reelsScriptSpec: (lang) =>
      lang === 'id'
        ? {
            hookArchetypes: [
              '"Kebanyakan orang SALAH soal X"',
              'Klaim umum yang dipercaya tapi keliru',
              'Anggapan turun-temurun yang dibantah',
            ],
            blocks: [
              { tag: 'HOOK', instruction: '1-2 kalimat: ungkap mitos/asumsi umum yang salah.' },
              { tag: 'KEBENARAN', instruction: '1-2 kalimat: fakta sebenarnya (dari research).' },
              { tag: 'BUKTI', instruction: '2-3 kalimat: rujukan/angka yang membantah mitos.' },
              { tag: 'KENAPA', instruction: '1-2 kalimat: kenapa mitos itu lahir/bertahan.' },
              { tag: 'CTA', instruction: '1 kalimat: share biar makin banyak yang tahu kebenarannya.' },
            ],
            evidenceFields: ['facts', 'statistics', 'scientificExplanations'],
            rules: [
              'Bantahan WAJIB pakai fakta nyata dari research (facts/statistics).',
              'Sebut KENAPA mitos salah, jangan cuma bilang "itu bohong".',
              'Jangan mengarang mitos; bantah yang memang umum beredar.',
            ],
          }
        : {
            hookArchetypes: ['"Most people are WRONG about X"', 'A widely believed but false claim', 'Inherited assumption refuted'],
            blocks: [
              { tag: 'HOOK', instruction: '1-2 sentences: reveal the common myth.' },
              { tag: 'TRUTH', instruction: '1-2 sentences: the actual fact.' },
              { tag: 'EVIDENCE', instruction: '2-3 sentences: sources/numbers refuting the myth.' },
              { tag: 'WHY', instruction: '1-2 sentences: why the myth arose.' },
              { tag: 'CTA', instruction: '1 sentence: share so more people know the truth.' },
            ],
            evidenceFields: ['facts', 'statistics', 'scientificExplanations'],
            rules: ['Refutations MUST use real facts from research.', 'Explain WHY the myth is wrong.', 'Do not invent myths.'],
          },
  },

  // ── KEUANGAN ─────────────────────────────────────────────────────────────
  finance: {
    id: 'finance',
    label: 'Keuangan & Investasi',
    sourceOfTruth: 'studies',
    requiresGrounding: false,
    topicCategoryEnum: ['Keuangan', 'Investasi', 'Ekonomi', 'Bisnis', 'Produktivitas'],
    researchSystemPrompt: (lang) =>
      lang === 'id'
        ? `ANDA ADALAH RESEARCHER KEUANGAN.
Campuran: fakta (data pasar/inflasi) + perspektif ahli. TIDAK memberi saran investasi personal.

ATURAN:
1. Angka/statistik keuangan WAJIB punya sumber (lembaga, laporan).
2. Bedakan antara DATA obyektif vs OPINI ahli.
3. Jelaskan mekanisme (kenapa harga/inflasi/utang bekerja begitu).
4. Hindari janji " cepat kaya".

topicCategory: pilih dari ['Keuangan','Investasi','Ekonomi','Bisnis','Produktivitas'].`
        : `You are a FINANCE researcher. Mix of objective data (market/inflation) + expert perspective. Not personal investment advice.
Rules: financial numbers need sources; separate objective DATA from expert OPINION; explain the mechanism; avoid "get rich quick" promises.
topicCategory: one of ['Finance','Investing','Economy','Business','Productivity'].`,
    reelsScriptSpec: (lang) =>
      lang === 'id'
        ? {
            hookArchetypes: [
              'Angka mengejutkan tentang uang ("Tahukah 90% orang ...?")',
              'Kontras kebiasaan finansial ("Orang kaya lakukan X, orang biasa lakukan Y")',
              'Pertanyaan "kenapa kamu masih ...?"',
            ],
            blocks: [
              { tag: 'HOOK', instruction: '1-2 kalimat: angka/pertanyaan mengejutkan soal uang.' },
              { tag: 'MASALAH', instruction: '1-2 kalimat: kenapa pola keuangan kebanyakan orang salah.' },
              { tag: 'DATA', instruction: '2-3 kalimat: fakta/statistik dari research dengan sumber.' },
              { tag: 'STRATEGI', instruction: '1-2 kalimat: prinsip/strategi umum (bukan saran personal).' },
              { tag: 'CTA', instruction: '1 kalimat: share ke teman yang perlu literasi finansial.' },
            ],
            evidenceFields: ['statistics', 'expertOpinions', 'dataAndStatistics'],
            rules: [
              'Angka keuangan merujuk sumber dari research (statistics/dataAndStatistics).',
              'Bukan saran investasi personal — beri prinsip umum.',
            ],
          }
        : {
            hookArchetypes: ['Shocking money stat', 'Finance habit contrast (rich vs average)', '“Why are you still …?”'],
            blocks: [
              { tag: 'HOOK', instruction: '1-2 sentences: shocking money stat/question.' },
              { tag: 'PROBLEM', instruction: '1-2 sentences: why most peoples money habits are wrong.' },
              { tag: 'DATA', instruction: '2-3 sentences: facts/statistics with source.' },
              { tag: 'STRATEGY', instruction: '1-2 sentences: general principle (not personal advice).' },
              { tag: 'CTA', instruction: '1 sentence: share with a friend needing financial literacy.' },
            ],
            evidenceFields: ['statistics', 'expertOpinions', 'dataAndStatistics'],
            rules: ['Money numbers reference sources.', 'Not personal investment advice — give general principles.'],
          },
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────────────────────

const ALL_GENRES = Object.keys(GENRE_REGISTRY) as ContentGenre[];

/** Ambil definisi genre. Untuk string tidak valid, fallback ke 'facts'
 *  (bukan 'psychology') agar tidak ada template self-help yg keaktifkan. */
export function getGenre(genre?: string | null): GenreDefinition {
  if (genre && (ALL_GENRES as string[]).includes(genre)) {
    return GENRE_REGISTRY[genre as ContentGenre];
  }
  return GENRE_REGISTRY.facts;
}

export function isKnownGenre(genre?: string | null): genre is ContentGenre {
  return !!genre && (ALL_GENRES as string[]).includes(genre);
}

/**
 * Map nilai --type (contentType) ke genre.
 * Tipe lama (reels_motivation/psychology/finance) diarahkan ke genre yang masuk akal.
 * Tipe baru (reels_facts/book/opinion/mythbust) didukung eksplisit.
 */
export function mapContentTypeToGenre(contentType?: string | null): ContentGenre {
  // Default ke 'facts' (wajib grounding) bukan 'psychology', supaya topik
  // edukasi/fakta yang tidak punya keyword genre eksplisit tidak terseret
  // ke template self-help psikologi. Genre psikologi tetap dipilih lewat
  // --type reels_motivation / reels_psychology atau keyword topik.
  if (!contentType) return 'facts';
  const t = contentType.toLowerCase();
  if (t.includes('fact') || t.includes('history') || t.includes('sejarah')) return 'facts';
  if (t.includes('book') || t.includes('buku') || t.includes('ringkasan')) return 'book';
  if (t.includes('opinion') || t.includes('opini') || t.includes('essay')) return 'opinion';
  if (t.includes('myth') || t.includes('mitos') || t.includes('bantah')) return 'mythbust';
  if (t.includes('finance') || t.includes('finans') || t.includes('uang') || t.includes('invest')) return 'finance';
  if (t.includes('psych') || t.includes('mindset') || t.includes('motivation')) return 'psychology';
  // default: arahkan ke facts (grounding wajib) agar tidak ada halu psikologi
  // untuk topik edukasi/fakta yang tidak dikenali.
  return 'facts';
}

/**
 * Klasifikasi genre dari topik secara heuristik (keyword).
 * Digunakan saat --genre / --type tidak diberikan.
 * Mengembalikan undefined bila tidak yakin (biarkan mapContentTypeToGenre yg memutus).
 */
export function classifyGenre(topic: string, explicitGenre?: string | null): ContentGenre | undefined {
  if (isKnownGenre(explicitGenre)) return explicitGenre;

  const t = topic.toLowerCase();
  const has = (...kw: string[]) => kw.some((k) => t.includes(k));

  if (has('buku', 'book', 'novel', 'ringkasan', 'resensi', 'karya')) return 'book';
  if (has('mitos', 'mitosnya', 'myth', 'asalnya salah', 'bantah', 'kepercayaan salah')) return 'mythbust';
  if (has('sejarah', 'kerajaan', 'asal usul', 'zaman', 'jaman', 'fakta', 'fakta tentang', 'ilmiah', 'sains')) return 'facts';
  if (has('opini', 'pendapat', 'menurut saya', 'esei', 'kontroversi')) return 'opinion';
  if (has('uang', 'finansial', 'investasi', 'saham', 'crypto', 'tabungan', 'inflasi', 'ekonomi')) return 'finance';
  if (has('mindset', 'psikologi', 'kebiasaan', 'motivasi', 'produktif', 'disiplin', 'mental', 'overthinking', 'cemas', 'kecemasan', 'stres', 'burnout', 'healing', 'hubungan', 'pasangan', 'self', 'growth')) return 'psychology';

  return undefined;
}

/** Tentukan genre final: explicit > klasifikasi topik > map contentType > default. */
export function resolveGenre(opts: {
  explicitGenre?: string | null;
  topic?: string | null;
  contentType?: string | null;
}): ContentGenre {
  if (isKnownGenre(opts.explicitGenre)) return opts.explicitGenre;
  const byTopic = classifyGenre(opts.topic || '', opts.explicitGenre);
  if (byTopic) return byTopic;
  return mapContentTypeToGenre(opts.contentType);
}

export { ALL_GENRES, GENRE_REGISTRY };
export default GENRE_REGISTRY;

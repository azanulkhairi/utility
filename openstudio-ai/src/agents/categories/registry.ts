import {
  registerCategory,
} from './types';

/* ──────────────────────────────────────────────────────────────────────────
 * REGISTRY KATEGORI KONTEN
 * Setiap kategori mengubah "logika" pipeline secara nyata: riset, naskah,
 * struktur narasi, gaya visual, hingga pola judul SEO.
 * Tambah kategori baru cukup dengan memanggil registerCategory(...).
 * ──────────────────────────────────────────────────────────────────────── */

// 1) ANALITICAL INSIGHT — "Kenapa orang cerdas bisa miskin?"
registerCategory({
  id: 'analytical_insight',
  label: 'Analisis & Wawasan',
  description:
    'Topik berbasis tesis: mengupas fenomena, paradoks, atau pertanyaan "kenapa/mengapa" dengan argumen berbukti, kontra-intuitif, dan logika bertingkat.',
  contentType: 'documentary',
  research: {
    instruction:
      'Fokus pada pengupasan akar masalah (5 Whys), paradoks/ironi, dan argumen berbasis data. Kumpulkan studi, statistik, dan perspektif ahli yang menantang asumsi umum. Tonjolkan mekanisme penyebab, bukan sekadar gejala.',
    focus: 'root_cause, paradox, evidence, counter_intuitive_data',
    defaultDuration: 420,
    strategy: 'llm_only',
    sources: ['wikipedia'],
  },
  script: {
    defaultStructure: 'problem_solution',
    hookStyles: [
      'Kontradiksi: "Kita diajari bahwa [A] membawa [B], tapi kenyataannya justru sebaliknya."',
      'Pertanyaan provokatif: "Apa jadinya kalau [asumsi umum] adalah kebohongan terbesar di bidang ini?"',
      'Statistik mengejutkan: "[X]% orang dengan [trait] justru berakhir [outcome] — dan ini alasannya."',
    ],
    guidance:
      'Susun sebagai argumen bertesis: mulai dari paradoks/pertanyaan, lalu bongkar penyebab lapis demi lapis (akar masalah), sajikan bukti, lalu berikan reframe pemikiran. Hindari daftar datar; bangun logika sebab-akibat. Tiap klaim WAJIB disertai angka atau nama tokoh/studi konkret.',
    numberedBeats: false,
  },
  creative: {
    visualStyle: 'cinematic_documentary',
    musicGenre: 'ambient_cinematic',
    colorMood: 'cool_analytical_with_warm_reveal',
    energy: 'medium',
  },
  seo: {
    titlePatterns: [
      'Kenapa {topic} Bisa Terjadi?',
      'Rahasia di Balik {topic} yang Jarang Dibicarakan',
      'Inilah Alasan Sebenarnya {topic}',
      '{topic}: Paradoks yang Mengubah Cara Pandangmu',
    ],
    youtubeCategory: 'Education',
  },
});

// 2) BOOK REVIEW — "Review buku Atomic Habits"
registerCategory({
  id: 'book_review',
  label: 'Review Buku',
  description:
    'Pembahasan buku: ringkasan inti, ide/framework penulis, kutipan kunci, takeaway praktis, dan rekomendasi untuk pembaca.',
  contentType: 'educational',
  research: {
    instruction:
      'Fokus pada metadata buku (penulis, tahun, genre), ide utama & framework penulis, kutipan berdampak, studi kasus dalam buku, serta kritik/novelty. Kumpulkan konsep kunci yang bisa diaplikasikan langsung oleh penonton.',
    focus: 'book_metadata, core_frameworks, key_quotes, practical_takeaways',
    defaultDuration: 480,
    strategy: 'book_sources',
    sources: ['openlibrary', 'wikipedia'],
  },
  script: {
    defaultStructure: 'book_review',
    hookStyles: [
      'Personal: "Buku ini mengubah cara saya melihat [topik] dalam semalam."',
      'Promise: "Kalau cuma baca satu buku tahun ini soal [topik], jadikan ini dia."',
      'Relatable: "Kamu sudah coba [habit] tapi gagal terus? Buku ini jelaskan kenapa."',
    ],
    guidance:
      'Struktur: perkenalkan buku & penulis secara singkat → bongkar 3-5 ide/framework inti satu per satu dengan contoh nyata → kutipan berdampak → syntesis takeaway praktis → rekomendasi (siapa yang wajib baca). Jaga agar tetap ringkas; jangan merangkum bab demi bab.',
    numberedBeats: false,
  },
  creative: {
    visualStyle: 'minimalist_2d',
    musicGenre: 'uplifting_acoustic',
    colorMood: 'warm_focused',
    energy: 'medium',
  },
  seo: {
    titlePatterns: [
      'Review Buku {topic}: 5 Ide yang Mengubah Cara Pandangmu',
      'Ringkasan {topic} — Pelajaran Terpenting dari Buku Ini',
      'Kenapa {topic} Wajib Kamu Baca (Menurut Saya)',
      'Buku {topic} dalam 10 Menit: Intisari & Takeaway',
    ],
    youtubeCategory: 'Education',
  },
});

// 3) LISTICLE FACTS — "5 fakta tentang kerajaan Viking"
registerCategory({
  id: 'listicle_facts',
  label: 'Fakta & Daftar',
  description:
    'Konten bernomor: "5 fakta", "3 mitos", "7 hal". Pacing cepat, tiap item = 1 beat visual mandiri, cocok untuk retensi scroll.',
  contentType: 'entertainment',
  research: {
    instruction:
      'Fokus pada daftar fakta/angkanya yang singkat, tajam, dan mengejutkan. Setiap item WAJIB punya sumber atau konteks singkat. Prioritaskan hal yang kontraintuitif, mitos terbantahkan, atau kuriosa.',
    focus: 'counted_facts, myths_vs_truth, curiosities',
    defaultDuration: 240,
    strategy: 'fact_sources',
    sources: ['wikipedia'],
  },
  script: {
    defaultStructure: 'listicle',
    hookStyles: [
      'Count-up: "[N] hal tentang {topic} yang tidak kamu ketahui."',
      'Myth-bust: "Semua yang kamu tahu soal {topic} itu salah. Ini faktanya."',
      'Curiosity: "{topic} punya sisi gelap yang jarang diungkap."',
    ],
    guidance:
      'Gunakan beat bernomor (1, 2, 3, ...). Tiap item: 1 kalimat pengantar mengejutkan + 1-2 kalimat konteks/fakta + alasan kenapa menarik. Pacing cepat, transisi antar nomor mulus. Akhiri dengan item paling shocking. Hindari penjelasan bertele-tele.',
    numberedBeats: true,
  },
  creative: {
    visualStyle: 'kinetic_typography',
    musicGenre: 'upbeat_electronic',
    colorMood: 'vibrant_playful',
    energy: 'high',
  },
  seo: {
    titlePatterns: [
      '{N} Fakta {topic} yang Jarang Diketahui',
      '{N} Hal tentang {topic} yang Akan Mengejutkanmu',
      'Mitos {topic} yang Sebenarnya Salah',
      '{topic}: {N} Hal yang Tidak Diajarkan di Sekolah',
    ],
    youtubeCategory: 'Education',
  },
});

// 4) HOW-TO TUTORIAL — panduan langkah demi langkah
registerCategory({
  id: 'how_to_tutorial',
  label: 'Panduan & Tutorial',
  description:
    'Konten prosedural: cara melakukan X, langkah demi langkah, dengan hasil yang bisa diukur oleh penonton.',
  contentType: 'educational',
  research: {
    instruction:
      'Fokus pada langkah-langkah konkret, prasyarat, alat/bahan, kesalahan umum, dan tips optimasi. Kumpulkan metode terbukti dan contoh hasil nyata.',
    focus: 'steps, prerequisites, common_mistakes, optimization_tips',
    defaultDuration: 360,
    strategy: 'llm_only',
    sources: ['wikipedia'],
  },
  script: {
    defaultStructure: 'educational_flow',
    hookStyles: [
      'Outcome: "Dalam [waktu], kamu bisa [hasil] tanpa [hambatan umum]."',
      'Problem: "Lelah coba [metode] tapi gagal? Ini caranya yang bener."',
      'Curiosity: "Rahasia [hasil] ada di [langkah tak terduga] ini."',
    ],
    guidance:
      'Susun sebagai langkah berurutan (1→N). Tiap langkah: apa yang dilakukan, kenapa, dan tips. Sebutkan prasyarat di awal, lalu kesalahan umum & cara menghindarinya. Akhiri dengan hasil yang diharapkan & ajakan mencoba.',
    numberedBeats: true,
  },
  creative: {
    visualStyle: 'screen_record_plus_animation',
    musicGenre: 'focused_lofi',
    colorMood: 'clean_technical',
    energy: 'medium',
  },
  seo: {
    titlePatterns: [
      'Cara {topic} dengan Benar (Panduan Lengkap)',
      '{topic} untuk Pemula: Langkah demi Langkah',
      'Begini Cara {topic} Tanpa Ribet',
      'Tutorial {topic}: [N] Langkah yang Wajib Kamu Tahu',
    ],
    youtubeCategory: 'Howto & Style',
  },
});

// 5) NEWS COMMENTARY — berita & komentar aktual
registerCategory({
  id: 'news_commentary',
  label: 'Berita & Komentar',
  description:
    'Pembahasan isu aktual/kejadian terkini dengan analisis, konteks, dan sudut pandang.',
  contentType: 'documentary',
  research: {
    instruction:
      'Fokus pada fakta terkini, kronologi, aktor utama, dampak sosial/ekonomi, dan multi-perspektif. Verifikasi sumber; tonjolkan konteks yang hilang dari headline.',
    focus: 'timeline, key_actors, impact, multiple_perspectives',
    defaultDuration: 360,
    strategy: 'llm_only',
    sources: ['wikipedia'],
  },
  script: {
    defaultStructure: 'problem_solution',
    hookStyles: [
      'Breaking: "[Peristiwa] baru saja terjadi, dan ini dampaknya ke kamu."',
      'Stakes: "Keputusan ini akan mengubah [hal] dalam [waktu]."',
      'Question: "Kenapa [peristiwa] bisa sampai sejauh ini?"',
    ],
    guidance:
      'Mulai dari apa yang terjadi (hook berbasis peristiwa), lalu beri konteks/kronologi, analisis penyebab & dampak, sajikan perspektif berbeda, dan tutup dengan mengapa ini relevan bagi penonton. Netral & berbukti; hindari clickbait kosong.',
    numberedBeats: false,
  },
  creative: {
    visualStyle: 'mixed_media_news',
    musicGenre: 'tense_cinematic',
    colorMood: 'neutral_informative',
    energy: 'high',
  },
  seo: {
    titlePatterns: [
      'Apa Sebenarnya yang Terjadi pada {topic}?',
      '{topic}: Fakta, Bukan Hype',
      'Belakangan Ini {topic} Jadi Ramai — Ini Penjelasannya',
      'Mengapa {topic} Penting (dan Apa Dampaknya)',
    ],
    youtubeCategory: 'News & Politics',
  },
});

// 6) DOCUMENTARY EXPLAINER — deep dive edukatif
registerCategory({
  id: 'documentary_explainer',
  label: 'Dokumenter Edukatif',
  description:
    'Penjelasan mendalam tentang konsep/ sejarah/ sains dengan narasi sinematik dan kedalaman tinggi.',
  contentType: 'documentary',
  research: {
    instruction:
      'Fokus pada konteks sejarah, mekanisme ilmiah, tokoh kunci, dan dampak luas. Kumpulkan narasi mendalam, sudut pandang ahli, dan detail yang memperkaya pemahaman.',
    focus: 'historical_context, mechanism, key_figures, broad_impact',
    defaultDuration: 600,
    strategy: 'llm_only',
    sources: ['wikipedia'],
  },
  script: {
    defaultStructure: 'three_act',
    hookStyles: [
      'Scene-setter: "Tahukah kamu, [fakta epik] terjadi karena [alasan tak terduga]?"',
      'Mystery: "Selama berabad-abad, [fenomena] membingungkan para ahli."',
      'Scale: "[Angka] tahun lalu, sesuatu berubah selamanya."',
    ],
    guidance:
      'Bangun narasi tiga babak: pengantar misteri/konteks → pengembangan (mekanisme, tokoh, peristiwa) → resolusi/climax & makna besar. Gunakan storytelling sinematik, detail konkret, dan ayunan emosi dari penasaran ke kekaguman.',
    numberedBeats: false,
  },
  creative: {
    visualStyle: 'cinematic_documentary',
    musicGenre: 'epic_orchestral',
    colorMood: 'cinematic_deep',
    energy: 'medium',
  },
  seo: {
    titlePatterns: [
      'The Untold Story of {topic}',
      'Bagaimana {topic} Sebenarnya Bekerja',
      '{topic}: Cerita yang Jarang Diceritakan',
      'Mengungkap Misteri {topic}',
    ],
    youtubeCategory: 'Education',
  },
});

// 7) ENTERTAINMENT — konten ringan & menghibur
registerCategory({
  id: 'entertainment',
  label: 'Hiburan & Kuriosa',
  description:
    'Konten ringan, lucu, atau menghibur: drama, selebriti, momen viral, atau trivia menyenangkan.',
  contentType: 'entertainment',
  research: {
    instruction:
      'Fokus pada hal menghibur: kutipan lucu, momen viral, analogi kreatif, dan fakta yang membuat penonton terhibur. Tone ringan, tidak perlu terlalu akademis.',
    focus: 'fun_facts, viral_moments, relatable_stories',
    defaultDuration: 180,
    strategy: 'llm_only',
    sources: [],
  },
  script: {
    defaultStructure: 'educational_flow',
    hookStyles: [
      'Hook lucu: "Kamu nggak akan percaya apa yang terjadi selanjutnya."',
      'Relatable: "Ada yang pernah ngerasain [hal lucu]? Nah, ini dia."',
      'Curiosity: "[Hal] ini lebih gila dari yang kamu kira."',
    ],
    guidance:
      'Tone santai & energetik. Gunakan humor, analogi sehari-hari, dan transisi cepat. Prioritaskan hiburan & relatability di atas kedalaman akademis. Tiap segmen pendek & punchy.',
    numberedBeats: false,
  },
  creative: {
    visualStyle: 'cartoon_animation',
    musicGenre: 'fun_pop',
    colorMood: 'bright_playful',
    energy: 'very_high',
  },
  seo: {
    titlePatterns: [
      '{topic} yang Bikin Kamu Tepuk Jidat',
      'Lucu dan Nyata: Kisah {topic}',
      'Hal Gila tentang {topic} yang Baru Kamu Tahu',
      '{topic}: Versi Menghibur',
    ],
    youtubeCategory: 'Entertainment',
  },
});

// 8) PSYCHOLOGY — psikologi, mental, perilaku
registerCategory({
  id: 'psychology',
  label: 'Psikologi & Perilaku',
  description:
    'Pembahasan psikologi: mekanisme pikiran/perilaku, bias kognitif, regulasi emosi, dan studi eksperimen dengan rujukan ilmiah.',
  contentType: 'documentary',
  research: {
    instruction:
      'Fokus pada mekanisme psikologis (bias kognitif, motivasi, kebiasaan, regulasi emosi, trauma/healing). Kumpulkan studi eksperimen nyata, nama ahli (Kahneman, Dweck, dll), dan mekanisme neurotika/perilaku yang terukur. Tonjolkan "kenapa otak kita bereaksi seperti ini" dengan rujukan jurnal.',
    focus: 'cognitive_bias, behavior_mechanism, studies, emotion_regulation',
    defaultDuration: 420,
    strategy: 'academic_sources',
    sources: ['semantic_scholar', 'pubmed', 'wikipedia'],
  },
  script: {
    defaultStructure: 'problem_solution',
    hookStyles: [
      'Relatable: "Pernah nggak sih kamu [perilaku] berulang kali padahal kamu tahu itu nggak baik?"',
      'Shock: "[X]% keputusan kita tiap hari dibuat oleh otak bawah sadar — bukan logika."',
      'Curiosity: "Kenapa otak kita takut hal yang sebenarnya nggak berbahaya?"',
    ],
    guidance:
      'Buka dengan perilaku yang relatable, lalu bongkar MEKANISME di baliknya (otak/psikologi) pakai studi nyata, beri contoh konkret, lalu tool/perspektif praktis untuk meregulasi diri. Hindari diagnosis medis; tetap edukatif & empatik.',
    numberedBeats: false,
  },
  creative: {
    visualStyle: 'cinematic_documentary',
    musicGenre: 'ambient_cinematic',
    colorMood: 'warm_introspective',
    energy: 'medium',
  },
  seo: {
    titlePatterns: [
      'Kenapa Otak Kamu {topic} (Menurut Psikologi)',
      '{topic}: Apa yang Sebenarnya Terjadi di Kepalamu',
      'Ilusi Pikiran: {topic} yang Menipu Kita',
      'Psikologi di Balik {topic} — Dan Cara Mengatasinya',
    ],
    youtubeCategory: 'Education',
  },
});

// 9) STORYTELLING — narasi, plot, karakter, copywriting
registerCategory({
  id: 'storytelling',
  label: 'Storytelling & Narasi',
  description:
    'Pembahasan teknik bercerita: struktur narasi, archetype, hook emosional, plot, dan cara menyusun cerita yang menarik.',
  contentType: 'educational',
  research: {
    instruction:
      'Fokus pada teknik bercerita: struktur (3-akt, hero journey), archetype (penderita, pembimbing), hook emosional, konflik & resolusi, dan contoh narasi kuat dari film/buku/iklan. Kumpulkan prinsip narasi yang bisa diaplikasikan, bukan sekadar rangkuman.',
    focus: 'narrative_structure, archetype, emotional_hook, craft_technique',
    defaultDuration: 360,
    strategy: 'narrative_sources',
    sources: ['storytrope', 'wikipedia'],
  },
  script: {
    defaultStructure: 'hero_journey',
    hookStyles: [
      'Promise: "Cerita hebat punya pola yang sama — dan kamu bisa pakai itu."',
      'Example: "Film [X] bisa bikin kamu nangis padahal cuma karangan. Ini rahasianya."',
      'Curiosity: "Kenapa manusia dari zaman purba sudah butuh cerita?"',
    ],
    guidance:
      'Susun sebagai perjalanan (panggilan → percobaan → transformasi). Setiap poin teknik dilengkapi CONTOH narasi nyata (film/iklan/buku) dan cara praktis penonton menirunya. Tekankan emosi & struktur, bukan teori sastra kering.',
    numberedBeats: false,
  },
  creative: {
    visualStyle: 'kinetic_typography',
    musicGenre: 'cinematic_emotional',
    colorMood: 'warm_cinematic',
    energy: 'high',
  },
  seo: {
    titlePatterns: [
      'Rahasia {topic} yang Bikin Cerita Tak Terlupakan',
      '{topic}: Teknik Penceritaan yang Dipakai Pro',
      'Kenapa {topic} Begitu Kuat (Dan Cara Kamu Pakai)',
      'Cara Menceritakan {topic} yang Bikin Orang Diam',
    ],
    youtubeCategory: 'Education',
  },
});

// 10) HISTORY — sejarah & kronologi
registerCategory({
  id: 'history',
  label: 'Sejarah & Kronologi',
  description:
    'Pembahasan sejarah: kronologi peristiwa, sebab-akibat, tokoh kunci, dan dampak jangka panjang.',
  contentType: 'documentary',
  research: {
    instruction:
      'Fokus pada kronologi yang akurat, sebab-akibat historis, tokoh kunci, dan dampak jangka panjang. Kumpulkan tanggal, nama, dan pelajaran yang relevan dengan masa kini.',
    focus: 'timeline, cause_effect, key_figures, legacy',
    defaultDuration: 540,
    strategy: 'fact_sources',
    sources: ['wikipedia'],
  },
  script: {
    defaultStructure: 'three_act',
    hookStyles: [
      'Scene-setter: "Tahun [X], sesuatu terjadi yang mengubah dunia selamanya."',
      'Mystery: "Selama berabad-abad, [peristiwa] tetap misteri."',
      'Scale: "[Angka] nyawa berubah hanya dalam [waktu]."',
    ],
    guidance:
      'Bangun narasi tiga babak: pengantar konteks/misteri → peristiwa & tokoh (naik) → dampak & makna kini. Gunakan tanggal & nama konkret, ayunkan emosi dari penasaran ke kekaguman.',
    numberedBeats: false,
  },
  creative: {
    visualStyle: 'cinematic_documentary',
    musicGenre: 'epic_orchestral',
    colorMood: 'cinematic_deep',
    energy: 'medium',
  },
  seo: {
    titlePatterns: [
      'Kisah Nyata {topic} yang Jarang Diceritakan',
      'Bagaimana {topic} Mengubah Dunia',
      '{topic}: Bab Sejarah yang Terlupakan',
      'Mengungkap Misteri {topic}',
    ],
    youtubeCategory: 'Education',
  },
});

// 11) SCIENCE EXPLAINER — penjelasan sains/mekanisme
registerCategory({
  id: 'science_explainer',
  label: 'Eksplainer Sains',
  description:
    'Penjelasan ilmiah: mekanisme, eksperimen, data terukur, dan aplikasi dunia nyata.',
  contentType: 'documentary',
  research: {
    instruction:
      'Fokus pada mekanisme ilmiah yang tepat, eksperimen kunci, data terukur, dan mengapa fenomena terjadi. Kumpulkan temuan dari literatur ilmiah & jurnal, serta aplikasi praktisnya.',
    focus: 'mechanism, experiment, measured_data, application',
    defaultDuration: 480,
    strategy: 'academic_sources',
    sources: ['semantic_scholar', 'wikipedia'],
  },
  script: {
    defaultStructure: 'educational_flow',
    hookStyles: [
      'Wonder: "Tahukah kamu [fenomena] sebenarnya bekerja seperti ini?"',
      'Paradox: "[Fakta ilmiah kontra-intuitif] — dan ini bukan sihir."',
      'Curiosity: "Apa yang terjadi jika [konstanta] berubah sedikit saja?"',
    ],
    guidance:
      'Mulai dari fenomena mengagumkan, jelaskan MEKANISME secara ilmiah & akurat (pakai angka/eksperimen), lalu hubungkan ke kehidupan sehari-hari. Hindari jargon tanpa penjelasan; prioritaskan kejernihan & kekaguman.',
    numberedBeats: false,
  },
  creative: {
    visualStyle: 'cinematic_documentary',
    musicGenre: 'ambient_cinematic',
    colorMood: 'cool_analytical',
    energy: 'medium',
  },
  seo: {
    titlePatterns: [
      'Bagaimana {topic} Sebenarnya Bekerja',
      'Sains di Balik {topic} yang Mengagumkan',
      '{topic}: Penjelasan Ilmiah Sederhana',
      'Mengapa {topic} Terjadi?',
    ],
    youtubeCategory: 'Education',
  },
});

// 12) SELF-IMPROVEMENT — pengembangan diri & kebiasaan
registerCategory({
  id: 'self_improvement',
  label: 'Pengembangan Diri',
  description:
    'Konten self-improvement: sistem & kebiasaan, kerangka praktis, bukti perilaku, dan langkah aplikatif harian.',
  contentType: 'educational',
  research: {
    instruction:
      'Fokus pada sistem/kebiasaan, kerangka praktis (atomic habits, tiny habits), bukti perilaku, dan langkah aplikatif harian. Kumpulkan prinsip yang terbukti & contoh penerapan nyata.',
    focus: 'systems, habits, behavior_evidence, actionable_steps',
    defaultDuration: 360,
    strategy: 'llm_only',
    sources: ['wikipedia'],
  },
  script: {
    defaultStructure: 'problem_solution',
    hookStyles: [
      'Pain: "Kamu sudah coba [kebiasaan] berkali-kali tapi selalu gagal — bukan salahmu."',
      'Promise: "Ubah sistemnya, bukan niatnya, maka [hasil] mengikuti."',
      'Curiosity: "Orang produktif bukan lebih disiplin, mereka punya sistem beda."',
    ],
    guidance:
      'Buka dengan kegagalan relatable, jelaskan SISTEM (bukan niat) dengan kerangka konkret, beri 2-3 langkah mikro yang bisa dilakukan hari ini. Akhiri dengan dorongan & reframe identitas.',
    numberedBeats: false,
  },
  creative: {
    visualStyle: 'minimalist_2d',
    musicGenre: 'uplifting_acoustic',
    colorMood: 'warm_focused',
    energy: 'medium',
  },
  seo: {
    titlePatterns: [
      'Cara {topic} yang Akhirnya Bertahan',
      '{topic}: Sistem, Bukan Niat',
      'Ubah Hidup dengan {topic} (Pelan tapi Pasti)',
      'Kenapa {topic} Gagal & Cara Benerinya',
    ],
    youtubeCategory: 'Howto & Style',
  },
});

// 13) GENERAL — fallback
registerCategory({
  id: 'general',
  label: 'Umum / Edukatif',
  description: 'Kategori default untuk topik edukatif umum bila tidak terdeteksi kategori lain.',
  contentType: 'educational',
  research: {
    instruction:
      'Fokus pada penjelasan konsep yang jelas, data, dan solusi praktis yang bisa langsung diterapkan.',
    focus: 'concept_clarity, data, practical_solution',
    defaultDuration: 300,
    strategy: 'llm_only',
    sources: ['wikipedia'],
  },
  script: {
    defaultStructure: 'educational_flow',
    hookStyles: [
      'Pain point: "Pernah nggak sih kamu [aktivitas gagal] padahal sudah [usaha maksimal]?"',
      'Kontradiksi: "Kita diajari [A] baik, tapi nyatanya [A] bisa menghancurkan [B]."',
      'Pertanyaan: "Apa jadinya kalau [asumsi] ternyata kebohongan terbesar?"',
    ],
    guidance:
      'Gunakan struktur masalah → solusi → penerapan. Jaga kepadatan, hindari jargon tanpa penjelasan, dan beri contoh konkret.',
    numberedBeats: false,
  },
  creative: {
    visualStyle: 'cinematic_documentary',
    musicGenre: 'ambient_cinematic',
    colorMood: 'balanced',
    energy: 'medium',
  },
  seo: {
    titlePatterns: [
      'Semua yang Perlu Kamu Tahu tentang {topic}',
      '{topic}: Penjelasan Singkat & Padat',
      'Memahami {topic} dalam Beberapa Menit',
      'Kenapa {topic} Penting?',
    ],
    youtubeCategory: 'Education',
  },
});

export { getCategory, listCategories } from './types';

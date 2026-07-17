import sys, asyncio; sys.path.insert(0,'python')
import tts_generate as t
import edge_tts

secs=[{'content':'Habits bukan soal kemauan. Ini soal sistem yang bekerja saat kamu lelah.','emotion':'hope','pace':'medium','purpose':'hook'},{'content':'Bayangkan tabungan yang tumbuh diam-diam setiap hari. Itulah kekuatan kebiasaan kecil.','emotion':'curiosity','pace':'slow','purpose':'insight'}]
ssml=t.build_ssml(secs,'id')
plain=t._strip_ssml(ssml)
print('TEXT YANG DIBACAKAN:')
print(plain)

async def go():
    await edge_tts.Communicate(plain,'id-ID-ArdiNeural').save('test_audio.mp3')
asyncio.run(go())
print('SUDAH DIBUAT: test_audio.mp3')

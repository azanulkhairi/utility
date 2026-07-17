import edge_tts, asyncio, os, sys

async def main():
    try:
        c = edge_tts.Communicate('<speak version="1.0" xml:lang="id"><voice name="id-ID-ArdiNeural">Halo, ini tes suara ArdiNeural.</voice></speak>', 'id-ID-ArdiNeural')
        await c.save('test_voice.mp3')
        print('EDGE_TTS_OK ArdiNeural bytes=', os.path.getsize('test_voice.mp3'))
    except Exception as e:
        print('EDGE_TTS_FAILED', type(e).__name__, str(e)[:300])

asyncio.run(main())

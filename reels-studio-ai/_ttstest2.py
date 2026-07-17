import edge_tts, asyncio
async def main():
    ssml='<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="id"><voice name="id-ID-ArdiNeural">Halo <emphasis level="strong">dunia</emphasis> <break time="500ms/> sampai jumpa</voice></speak>'
    await edge_tts.Communicate(ssml, None).save('test_ssml.mp3')
    print('DONE')
asyncio.run(main())

/**
 * What a player can add to the game with one button, and where it comes from. Nothing of it is part of the game or passed on with it: the player's own browser
 * fetches the originals from the pages of the people who made them. Lengths and checksums are fixed, so exactly the files this game was written for are accepted.
 */
const HF = 'https://huggingface.co/';
export const PACKS = {
  'stems-guitar': { kind: 'melguitar', version: '1', page: HF + 'becruily/mel-band-roformer-guitar', licence: 'none stated by the author. Published for free use in separation tools; personal use only, do not pass on',
    files: [{ url: HF + 'becruily/mel-band-roformer-guitar/resolve/main/becruily_guitar.ckpt', bytes: 45142183, sha256: '83472bbf125774af5282d2e0b86df89eaf2dd45e8a4ec8d68e820ebf3e42a83c' }] },
  'stems-band': { kind: 'demucs', version: '1', page: HF + 'adefossez/HTDemucs-6s', licence: 'code MIT (c) Meta Platforms, Inc. and affiliates. For the weights the author says that the licence is not clear and likely means CC BY-NC: personal, non-commercial use only',
    files: [{ url: HF + 'adefossez/HTDemucs-6s/resolve/main/5c90dfd2.safetensors', bytes: 54885744, sha256: 'd2a1745f0744721f6b8ca5bf469b67c651ea5ed1b52998cab033b2158609d411' }] },
  words: { kind: 'words', version: '1', page: HF + 'openai/whisper-large-v3-turbo', licence: 'MIT (c) OpenAI; MIT (c) The ggml authors',
    files: [{ url: HF + 'ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin', bytes: 574041195, sha256: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2' }, { url: HF + 'openai/whisper-large-v3-turbo/resolve/main/generation_config.json', bytes: 3772, sha256: 'cce11bfe3aaa6ae9e072ea2637caaec8795e68d9b67e655a5af16ee509681a4c' }] },
};
/** The buttons. packs: in the order they are fetched. The last one a bundle cannot do without comes last, so that nothing starts with half of it. optional: goes on without it when its page is gone. */
export const BUNDLES = {
  notes: { packs: ['stems-guitar', 'stems-band'], optional: ['stems-guitar'], needs: [] },
  words: { packs: ['words'], optional: [], needs: ['notes'] },
};
export const bytesOf = (pack) => PACKS[pack].files.reduce((n, f) => n + f.bytes, 0);

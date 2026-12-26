export const SR = 48000;
/** Song PCM travels in blocks of this many frames. Power of two so the audio thread can index with shifts. */
export const BLOCK_BITS = 16, BLOCK = 1 << BLOCK_BITS;
/** Int16 scale of the derived signals. Headroom to 1.6 because lossy decodes overshoot full scale. */
export const SIDE_SCALE = 20000;
/** Context the separator needs on both sides of a block so neighbouring blocks agree to the last bit. Multiple of its hop. */
export const SEP_MARGIN = 28 * 512;

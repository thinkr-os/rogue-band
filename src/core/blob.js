/** file:// cannot load worker/worklet files, so sources are inlined. Workers start from Blob URLs; worklets need a data: URL, because Chrome refuses blob:null/… worklet modules on file://. */
export const blobUrl = (source, type = 'text/javascript') => URL.createObjectURL(new Blob([source], { type }));
export const addWorklet = (ctx, source) => ctx.audioWorklet.addModule('data:text/javascript;charset=utf-8,' + encodeURIComponent(source));

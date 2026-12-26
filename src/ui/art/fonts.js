import grenze from '../fonts/GrenzeGotisch.woff2';
import shoulders from '../fonts/BigShoulders.woff2';
import stencil from '../fonts/BigShouldersStencil.woff2';
import sedgwick from '../fonts/SedgwickAveDisplay.woff2';
/** OFL fonts, subset to Latin + Latin Extended-A. Other scripts in song titles fall back to system faces. */
const FACES = [['Grenze Gotisch', grenze, '500 900'], ['Big Shoulders', shoulders, '400 900'], ['Big Shoulders Stencil', stencil, '900'], ['Sedgwick Ave Display', sedgwick, '400']];
export const loadFonts = () => Promise.all(FACES.map(([family, src, weight]) => { const f = new FontFace(family, `url(${src})`, { weight, display: 'block' }); document.fonts.add(f); return f.load(); }));

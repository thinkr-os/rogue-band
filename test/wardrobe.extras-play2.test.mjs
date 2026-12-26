// node --test test/wardrobe.extras-play2.test.mjs   The whole band plays in the extras for everybody: nothing tears, guitarists, singer and drummer alike. In two files so that they run side by side.
import { plays } from './wardrobe.play.lab.mjs'; for (const lead of ['static', 'stitch']) plays(lead);

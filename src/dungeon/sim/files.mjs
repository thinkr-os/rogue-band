import fs from 'node:fs';
import { isMainThread } from 'node:worker_threads';
import { libraryOf, shelf } from './charts.js';
import { TUNE } from '../raid/tuning.js';
import { PRESSURE } from '../run/heat.js';
/**
 * What the simulations need from this machine: the analysed songs, and other numbers to try. For tools only: nothing in the game imports this file.
 *
 * A simulation spreads over threads (pool.mjs), never over processes. A script that starts itself again by mistake once left 1,800 of them behind, so
 * the first process to load this file leaves its mark in the environment, and a process that inherits somebody else's mark stops right here.
 */
const MARK = 'ROGUE_BAND_SIM';
if (isMainThread) { const by = process.env[MARK]; if (by && by !== String(process.pid)) throw new Error(`A simulation may not start another process that simulates (process ${by} did). Use playAll() from pool.mjs, which uses threads.`); process.env[MARK] = String(process.pid); }

const DIR = new URL('../../../test/out/charts/', import.meta.url), NOT = new Set(['skit', 'long_mix', 'speech']);   // eleven seconds, an hour, and a man talking
/** Charts of real songs, if somebody has analysed some on this machine. They are not part of the project. */
export function realCharts() { try { return fs.readdirSync(DIR).filter(f => f.endsWith('.json') && !f.startsWith('live_') && !NOT.has(f.slice(0, -5))).map(f => JSON.parse(fs.readFileSync(new URL(f, DIR), 'utf8'))); } catch { return []; } }
/** The shelf every report is played on. */
export const simLibrary = () => libraryOf(shelf(realCharts()));
const deepSet = (to, from) => { for (const k in from) if (from[k] && typeof from[k] === 'object' && !Array.isArray(from[k]) && to[k]) deepSet(to[k], from[k]); else to[k] = from[k]; };
/** Tries other numbers without editing a file: { TUNE: { hp: [..] }, PRESSURE: { … } } */
export function patch(p) { if (p?.TUNE) deepSet(TUNE, p.TUNE); if (p?.PRESSURE) deepSet(PRESSURE, p.PRESSURE); }

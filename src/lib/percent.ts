export type Shape = 'grid' | 'tape' | 'line';
export const SHAPES: Shape[] = ['grid', 'tape', 'line'];

interface Base {
	id: number;
	shape: Shape;
	x: number;
	y: number;
	color: string;
	z?: number;
	money: boolean;
}

/** A percentage, optionally of a whole: "35%", "30% of 30", "6 out of 10" */
export interface PctPiece extends Base {
	kind: 'pct';
	pct: number;
	whole: number | null;
}

/** A start value run through one or more percent machines: "40 +20% -20%" */
export interface ChangePiece extends Base {
	kind: 'change';
	start: number;
	/** signed percents, +20 = increase by 20% */
	steps: number[];
}

export type Piece = PctPiece | ChangePiece;

export const MAX_PCT = 1000;
export const MAX_STEPS = 4;
export const MAX_UP = 1000;
const MAX_NUM = 10_000_000;

export const COLORS = ['#ff6b6b', '#ffb703', '#4cc9f0', '#80ed99', '#b388eb', '#ff8fab', '#f4a261'];

// ---------- layout ----------
export const CELL = 22;
export const GRID = CELL * 10;
export const GAP = 14;
export const TAPE_H = 56;
export const LEFT = 84; // title column for number lines
export const HDR = 30; // step header in change pieces
// number lines: the two axes, with room above/below for the bold answer callouts
export const LINE_Y1 = 58;
export const LINE_Y2 = 108;
export const LINE_H = LINE_Y2 + 62;
export const STEP_GAP = 18;
export const VAL_W = 96; // value label to the right of change tapes

export const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function gridsFor(pct: number) {
	return Math.max(1, Math.ceil(pct / 100 - 1e-9));
}
// Big percents need many 10×10 grids: wrap them into rows.
export const GRIDS_PER_ROW = 5; // a plain percent
export const EXTRA_PER_ROW = 4; // the added grids of an increase (after the base grid and the +)
export const EXTRA_X = GRID + 34 + GAP; // where an increase's added grids start
/** Top-left of grid g when grids wrap every `per` grids */
export function gridAt(g: number, per: number) {
	return { x: (g % per) * (GRID + GAP), y: Math.floor(g / per) * (GRID + GAP) };
}
/** Width and height of n grids wrapped every `per` grids */
export function gridsBox(n: number, per: number) {
	const cols = Math.min(n, per),
		rows = Math.ceil(n / per);
	return { w: cols * (GRID + GAP) - GAP, h: rows * (GRID + GAP) - GAP };
}
/** Tick spacing for a % axis drawn at u px per 1%: 10% if it fits, else a wider step */
export function tickStep(u: number) {
	return [10, 20, 25, 50, 100, 200].find((s) => s * u >= 17) ?? 200;
}
/** Min gap between tick labels: long axes have wide labels like "600%" */
export const labelGap = (ext: number) => (ext > 300 ? 48 : 34);
/** Width of a % axis, rounded up to a multiple of 10 and at least 100 */
export function extFor(pct: number) {
	return Math.max(100, Math.ceil(pct / 10 - 1e-9) * 10);
}
export function unitFor(ext: number, maxW = 600, cap = 4) {
	return Math.min(cap, maxW / ext);
}
const isMult = (a: number, s: number) => Math.abs(a / s - Math.round(a / s)) < 1e-9;

/** Size of the equal chunks in a tape diagram: 20% steps for a 20% change, 25% for 25%, etc. */
export function segFor(p: number) {
	const a = Math.abs(p);
	const total = 100 + Math.max(0, p);
	// big increases: whole-100% chunks so each one is wide enough to read
	const most = total > 400 ? 12 : 30;
	if (a > 0) for (const s of [100, 50, 25, 20, 10, 5]) if ((s < 100 || total > 400) && isMult(a, s) && total / s <= most) return s;
	// no step divides the change evenly: use the smallest one that keeps the tape readable
	return [10, 20, 25, 50, 100].find((s) => total / s <= most) ?? 100;
}

export function values(p: ChangePiece) {
	const v = [p.start];
	for (const s of p.steps) v.push(v[v.length - 1] * (1 + s / 100));
	return v;
}

/** Tape-mode width of the 100% bar so increased bars still fit */
export function w100(p: number) {
	return Math.min(400, (560 * 100) / (100 + Math.max(0, p)));
}

export function lineUnit(p: number) {
	return unitFor(Math.max(100, extFor(100 + p)), 520, 4.4);
}

export function stepSize(shape: Shape, p: number) {
	if (shape === 'tape') return { w: w100(p) * (1 + Math.max(0, p) / 100) + VAL_W, h: HDR + TAPE_H * 2 + 12 + 24 };
	if (shape === 'line') {
		const ext = Math.max(100, extFor(100 + p));
		return { w: LEFT + ext * lineUnit(p) + 60, h: HDR + LINE_H };
	}
	if (p <= 0) return { w: GRID, h: HDR + GRID + 4 };
	const box = gridsBox(gridsFor(p), EXTRA_PER_ROW);
	return { w: EXTRA_X + box.w, h: HDR + box.h + 4 };
}

export function pieceSize(p: Piece) {
	if (p.kind === 'change') {
		let w = 0,
			h = 0;
		p.steps.forEach((s, i) => {
			const z = stepSize(p.shape, s);
			w = Math.max(w, z.w);
			h += z.h + (i ? STEP_GAP : 0);
		});
		return { w, h };
	}
	if (p.shape === 'grid') {
		return gridsBox(gridsFor(p.pct), GRIDS_PER_ROW);
	}
	const ext = extFor(p.pct);
	if (p.shape === 'tape') return { w: ext * unitFor(ext) + 30, h: 24 + TAPE_H + 26 };
	return { w: LEFT + ext * unitFor(ext, 520, 4.4) + 30, h: LINE_H };
}

export function labelH(p: Piece) {
	if (p.kind === 'pct') return p.whole != null ? 76 : 52;
	return 16 + p.steps.length * 50 + (p.steps.length > 1 ? 34 : 0);
}

// ---------- number formatting ----------
export function fmt(n: number, money = false) {
	const r = round(n, 2);
	if (money) return (r < 0 ? '−$' : '$') + (Number.isInteger(r) ? Math.abs(r) : Math.abs(r).toFixed(2));
	return (r < 0 ? '−' : '') + Math.abs(r).toLocaleString('en-US', { maximumFractionDigits: 2 });
}
/** "=" when the 2-decimal rounding is exact, "≈" otherwise */
export function eq(n: number) {
	return Math.abs(round(n, 2) - n) < 1e-9 ? '=' : '≈';
}
export const pctStr = (p: number) => fmt(p) + '%';
/** percent as a decimal, e.g. 35 -> "0.35", 6.25 -> "0.0625" */
export function dec(p: number) {
	return String(round(p / 100, 4));
}

function gcd(a: number, b: number): number {
	return b ? gcd(b, a % b) : a;
}
/** 35 -> {35/100, 7/20}; 6.25 -> {625/10000, 1/16}; null when not a tidy fraction */
export function pctFraction(p: number) {
	for (const scale of [1, 100]) {
		const n = p * scale;
		if (Math.abs(n - Math.round(n)) < 1e-9) {
			const num = Math.round(n),
				den = 100 * scale;
			const g = gcd(num, den) || 1;
			return { num, den, simple: g > 1 ? { num: num / g, den: den / g } : null };
		}
	}
	return null;
}

// ---------- parsing ----------
export type Parsed =
	| { kind: 'pct'; pct: number; whole: number | null; money: boolean }
	| { kind: 'change'; start: number; steps: number[]; money: boolean }
	| { error: string };

const NUM = '(\\d+(?:\\.\\d+)?|\\.\\d+)';
const re = (src: string) => new RegExp('^' + src.replaceAll('N', NUM).replaceAll(' ', '\\s*') + '$');

const R = {
	pct: re('N %'),
	bare: re('N'),
	of: re('N % of N'),
	ofUnknown: re('N % of \\? = N'),
	part: re('N (?:out of|of|/) N'),
	to: re('N (?:to|->|→|=>) N'),
	off: re('N % off (?:of )?N'),
	moreLess: re('N % (more|less|bigger|smaller|greater|fewer) than N'),
	chain: re('N ((?:[+-] N % )+)'),
	unknownChain: re('\\? ((?:[+-] N % )+)= N')
};

function parseSteps(s: string) {
	return [...s.matchAll(new RegExp(`([+-])\\s*${NUM}\\s*%`, 'g'))].map((m) => (m[1] === '-' ? -1 : 1) * +m[2]);
}

function checkSteps(steps: number[]): string | null {
	if (steps.length > MAX_STEPS) return `Up to ${MAX_STEPS} machines in a row`;
	if (steps.some((s) => s < -100)) return "Can't take away more than 100%";
	if (steps.some((s) => s > MAX_UP)) return `Increases up to ${MAX_UP}%, please`;
	return null;
}

/**
 * Accepts:
 *   35%            a percent
 *   30% of 30      percent of a number
 *   6 out of 10    what percent (also "6 of 10", "6/10")
 *   80% of ? = 24  find the whole
 *   15 + 20%       percent increase (machines can chain: 40 +20% -20%)
 *   25% off 60     discount;  "20% more than 15", "35% less than 80"
 *   40 to 48       percent change between two numbers
 *   ? - 20% = 24   work backwards to the original
 * A leading $ keeps money formatting.
 */
export function parsePercent(raw: string): Parsed {
	let s = raw
		.toLowerCase()
		.replace(/[−–—]/g, '-')
		.replace(/,/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	if (!s) return { error: 'Type something like 35% or 30% of 60' };
	const money = s.includes('$');
	s = s.replace(/\$/g, '');
	let m: RegExpMatchArray | null;
	let out: Parsed | null = null;

	if ((m = s.match(R.pct)) || (m = s.match(R.bare))) out = { kind: 'pct', pct: +m[1], whole: null, money };
	else if ((m = s.match(R.of))) out = { kind: 'pct', pct: +m[1], whole: +m[2], money };
	else if ((m = s.match(R.ofUnknown))) {
		if (+m[1] === 0) return { error: "0% of anything is 0 — can't work backwards" };
		out = { kind: 'pct', pct: +m[1], whole: +m[2] / (+m[1] / 100), money };
	} else if ((m = s.match(R.part))) {
		if (+m[2] === 0) return { error: "Can't take a percent out of 0" };
		out = { kind: 'pct', pct: (+m[1] / +m[2]) * 100, whole: +m[2], money };
	} else if ((m = s.match(R.to))) {
		if (+m[1] === 0) return { error: "Can't measure percent change from 0" };
		out = { kind: 'change', start: +m[1], steps: [((+m[2] - +m[1]) / +m[1]) * 100], money };
	} else if ((m = s.match(R.off))) out = { kind: 'change', start: +m[2], steps: [-(+m[1])], money };
	else if ((m = s.match(R.moreLess))) {
		const sign = /more|bigger|greater/.test(m[2]) ? 1 : -1;
		out = { kind: 'change', start: +m[3], steps: [sign * +m[1]], money };
	} else if ((m = s.match(R.chain))) out = { kind: 'change', start: +m[1], steps: parseSteps(m[2]), money };
	else if ((m = s.match(R.unknownChain))) {
		const steps = parseSteps(m[1]);
		const bad = checkSteps(steps);
		if (bad) return { error: bad };
		const k = steps.reduce((a, p) => a * (1 + p / 100), 1);
		if (k === 0) return { error: "After −100% everything is 0 — can't work backwards" };
		out = { kind: 'change', start: +m[m.length - 1] / k, steps, money };
	}

	if (!out) return { error: 'Try 35%, 30% of 60, 6 out of 10, 15 + 20%, or 40 to 48' };

	if (out.kind === 'pct') {
		if (out.pct > MAX_PCT) return { error: `Percents up to ${MAX_PCT}%, please` };
		if (out.whole != null && out.whole > MAX_NUM) return { error: 'That number is too big' };
	} else {
		const bad = checkSteps(out.steps);
		if (bad) return { error: bad };
		if (out.start > MAX_NUM) return { error: 'That number is too big' };
	}
	return out;
}

// ---------- drawing helpers ----------
export type Seg = { from: number; to: number; cls: string };

/** Fraction of cell i (0..99 within one grid) covered by [from, to) */
export function cover(i: number, from: number, to: number) {
	const a = Math.max(from, i),
		b = Math.min(to, i + 1);
	return b > a ? { off: a - i, w: b - a } : null;
}

/** Tick marks every `step` % from 0..ext; labels thinned so they don't collide with each other or `marks` */
export function ticks(ext: number, step: number, u: number, marks: number[] = [], hide = 30) {
	const every = Math.max(1, Math.ceil(labelGap(ext) / (step * u)));
	const out: { p: number; x: number; show: boolean }[] = [];
	for (let k = 0; k * step <= ext + 1e-9; k++) {
		const p = k * step;
		out.push({ p, x: p * u, show: k % every === 0 && !marks.some((m) => Math.abs(m - p) * u < hide) });
	}
	return out;
}

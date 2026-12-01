<script lang="ts">
	import {
		CELL,
		GAP,
		GRID,
		EXTRA_PER_ROW,
		EXTRA_X,
		GRIDS_PER_ROW,
		gridAt,
		tickStep,
		HDR,
		LEFT,
		LINE_Y1,
		LINE_Y2,
		STEP_GAP,
		TAPE_H,
		cover,
		dec,
		eq,
		extFor,
		fmt,
		gridsFor,
		lineUnit,
		pctFraction,
		pctStr,
		pieceSize,
		round,
		segFor,
		stepSize,
		ticks,
		unitFor,
		values,
		w100,
		type Piece,
		type Seg
	} from './percent';

	let {
		piece,
		selected,
		showLabel,
		dragging,
		onpointerdown
	}: {
		piece: Piece;
		selected: boolean;
		showLabel: boolean;
		dragging: boolean;
		onpointerdown: (e: PointerEvent) => void;
	} = $props();

	const PAD = 4;
	const UP = '#2a9d8f';
	const DOWN = '#e63946';
	const size = $derived(pieceSize(piece));
	const money = $derived(piece.money);
	const f = (n: number) => fmt(n, money);

	function fill(cls: string) {
		if (cls === 'up') return `url(#up-${piece.id})`;
		if (cls === 'down') return `url(#down-${piece.id})`;
		return piece.color;
	}

	/** y offsets of each step block in a change piece */
	const blocks = $derived.by(() => {
		if (piece.kind !== 'change') return [];
		const vals = values(piece);
		let y = 0;
		return piece.steps.map((s, i) => {
			const b = { s, v: vals[i], after: vals[i + 1], y, i };
			y += stepSize(piece.shape, s).h + STEP_GAP;
			return b;
		});
	});

	/** Chunks of a tape: whole bar cut into seg-sized pieces, with the change marked up/down */
	function chunks(s: number, seg: number): Seg[] {
		const end = Math.max(100, 100 + s),
			cut = 100 + s;
		const out: Seg[] = [];
		for (let a = 0; a < end - 1e-9; a += seg) {
			const b = Math.min(a + seg, end);
			if (s < 0 && a < cut - 1e-9 && b > cut + 1e-9) {
				out.push({ from: a, to: cut, cls: 'on' }, { from: cut, to: b, cls: 'down' });
			} else if (s < 0) out.push({ from: a, to: b, cls: a >= cut - 1e-9 ? 'down' : 'on' });
			else out.push({ from: a, to: b, cls: a >= 100 - 1e-9 ? 'up' : 'on' });
		}
		return out;
	}

	const signed = (s: number) => (s < 0 ? '−' : '+') + pctStr(Math.abs(s));
</script>

<!-- one 10×10 grid; segs are ranges of cells (0–100) painted in order -->
<!-- the bold answer on a number line: its own row above (or below) the tick numbers, with a leader line back to the dot -->
{#snippet callout(x: number, y: number, lx: number, above: boolean, text: string, anchor = 'middle', fill?: string)}
	<line class="leader" x1={x} y1={above ? y - 9 : y + 9} x2={lx} y2={above ? y - 40 : y + 41} />
	<text class="hl" x={lx} y={above ? y - 44 : y + 57} style:text-anchor={anchor} {fill}>{text}</text>
{/snippet}

{#snippet grid(gx: number, gy: number, segs: Seg[], base: number | null)}
	<g transform="translate({gx} {gy})">
		{#each { length: 100 } as _, i}
			{@const cx = (i % 10) * CELL}
			{@const cy = Math.floor(i / 10) * CELL}
			<rect class="cell" data-cell={base == null ? undefined : base + i} x={cx} y={cy} width={CELL} height={CELL} />
			{#each segs as sg}
				{@const c = cover(i, sg.from, sg.to)}
				{#if c}
					<rect
						class="paint"
						data-cell={base == null ? undefined : base + i}
						x={cx + c.off * CELL}
						y={cy}
						width={c.w * CELL}
						height={CELL}
						fill={fill(sg.cls)}
					/>
				{/if}
			{/each}
		{/each}
		{#each { length: 9 } as _, k}
			<line class="gridline" x1="0" y1={(k + 1) * CELL} x2={GRID} y2={(k + 1) * CELL} />
			<line class="gridline" x1={(k + 1) * CELL} y1="0" x2={(k + 1) * CELL} y2={GRID} />
		{/each}
		<rect class="outline" width={GRID} height={GRID} rx="3" />
	</g>
{/snippet}

<div
	class="piece"
	class:selected
	class:dragging
	style:left="{piece.x}px"
	style:top="{piece.y}px"
	style:--c={piece.color}
	style:z-index={piece.z ?? 0}
	{onpointerdown}
	role="button"
	tabindex="-1"
>
	<svg
		width={size.w + PAD * 2}
		height={size.h + PAD * 2}
		viewBox="{-PAD} {-PAD} {size.w + PAD * 2} {size.h + PAD * 2}"
	>
		<defs>
			<pattern id="up-{piece.id}" patternUnits="userSpaceOnUse" width="10" height="10" patternTransform="rotate(45)">
				<rect width="10" height="10" fill="#c7f9e5" />
				<line x1="0" y1="0" x2="0" y2="10" stroke={UP} stroke-width="5" />
			</pattern>
			<pattern id="down-{piece.id}" patternUnits="userSpaceOnUse" width="10" height="10" patternTransform="rotate(-45)">
				<rect width="10" height="10" fill="#fff" />
				<line x1="0" y1="0" x2="0" y2="10" stroke="#ffb3bb" stroke-width="4" />
			</pattern>
		</defs>

		{#if piece.kind === 'pct'}
			{@const pct = piece.pct}
			{#if piece.shape === 'grid'}
				{#each { length: gridsFor(pct) } as _, g}
					{@const at = gridAt(g, GRIDS_PER_ROW)}
					{@render grid(at.x, at.y, [{ from: 0, to: pct - g * 100, cls: 'on' }], g * 100)}
				{/each}
			{:else if piece.shape === 'tape'}
				{@const ext = extFor(pct)}
				{@const u = unitFor(ext)}
				{@const W = ext * u}
				{@const ty = 24}
				<rect class="bar" x="0" y={ty} width={W} height={TAPE_H} />
				<rect class="paint" x="0" y={ty} width={pct * u} height={TAPE_H} fill={piece.color} />
				{#each ticks(ext, tickStep(u), u, [pct]) as t}
					{#if t.p > 0 && t.p < ext}
						<line class="divider" class:thick={t.p === 100} x1={t.x} y1={ty} x2={t.x} y2={ty + TAPE_H} />
					{/if}
					{#if t.show}
						{#if piece.whole != null}
							<text class="tick" x={t.x} y={ty - 8}>{f((piece.whole * t.p) / 100)}</text>
						{/if}
						<text class="tick" x={t.x} y={ty + TAPE_H + 20}>{t.p}%</text>
					{/if}
				{/each}
				<rect class="outline" x="0" y={ty} width={W} height={TAPE_H} rx="3" />
				<line class="mark" x1={pct * u} y1={ty - 4} x2={pct * u} y2={ty + TAPE_H + 4} />
				{#if piece.whole != null}
					<text class="hl" x={pct * u} y={ty - 8}>{f((piece.whole * pct) / 100)}</text>
				{/if}
				<text class="hl" x={pct * u} y={ty + TAPE_H + 20}>{pctStr(pct)}</text>
				<rect class="hit" data-track={ext} x="0" y={ty} width={W} height={TAPE_H} />
			{:else}
				{@const ext = extFor(pct)}
				{@const u = unitFor(ext, 520, 4.4)}
				{@const y1 = LINE_Y1}
				{@const y2 = LINE_Y2}
				<text class="title" x="0" y={y1 + 5}>{piece.whole != null ? 'value' : 'decimal'}</text>
				<text class="title" x="0" y={y2 + 5}>percent</text>
				<g transform="translate({LEFT} 0)">
					<line class="axis" x1="0" y1={y1} x2={ext * u + 12} y2={y1} />
					<line class="axis" x1="0" y1={y2} x2={ext * u + 12} y2={y2} />
					<line class="fillline" x1="0" y1={y2} x2={pct * u} y2={y2} stroke={piece.color} />
					<line class="fillline" x1="0" y1={y1} x2={pct * u} y2={y1} stroke={piece.color} />
					{#each ticks(ext, tickStep(u), u, [pct]) as t}
						<line class="tickmark" x1={t.x} y1={y1 - 7} x2={t.x} y2={y1 + 7} />
						<line class="tickmark" x1={t.x} y1={y2 - 7} x2={t.x} y2={y2 + 7} />
						{#if t.show}
							<text class="tick" x={t.x} y={y1 - 14}>{piece.whole != null ? f((piece.whole * t.p) / 100) : dec(t.p)}</text>
							<text class="tick" x={t.x} y={y2 + 26}>{t.p}%</text>
						{/if}
					{/each}
					<line class="connect" x1={pct * u} y1={y1} x2={pct * u} y2={y2} />
					<circle class="dot" cx={pct * u} cy={y1} r="8" fill={piece.color} />
					<circle class="dot" cx={pct * u} cy={y2} r="8" fill={piece.color} />
					{@render callout(pct * u, y1, pct * u, true, piece.whole != null ? f((piece.whole * pct) / 100) : dec(pct))}
					{@render callout(pct * u, y2, pct * u, false, pctStr(pct))}
					<rect class="hit" data-track={ext} x="-10" y={y1 - 20} width={ext * u + 20} height={y2 - y1 + 40} />
				</g>
			{/if}
		{:else}
			{#each blocks as b (b.i)}
				<g transform="translate(0 {b.y})">
					<text class="hdr" x="0" y="20">
						{#if piece.steps.length > 1}<tspan class="stepno">Machine {b.i + 1}:</tspan>{/if}
						{f(b.v)}
						<tspan fill={b.s < 0 ? DOWN : UP}> {signed(b.s)} </tspan>→ {f(b.after)}
					</text>

					{#if piece.shape === 'tape'}
						{@const u = w100(b.s) / 100}
						{@const seg = segFor(b.s)}
						{@const y1 = HDR}
						{@const y2 = HDR + TAPE_H + 12}
						{@const cs = chunks(b.s, seg)}
						{@const end = Math.max(100, 100 + b.s)}
						{@const lo = Math.min(100, 100 + b.s)}
						{@const hi = Math.max(100, 100 + b.s)}
						<!-- before: 100% cut into equal chunks -->
						{#each chunks(0, seg) as c}
							{@render chunk(c, y1, u, b.v)}
						{/each}
						<rect class="outline" x="0" y={y1} width={100 * u} height={TAPE_H} rx="3" />
						<text class="val" x={100 * u + 12} y={y1 + 26}>{f(b.v)}</text>
						<text class="valpct" x={100 * u + 12} y={y1 + 46}>100%</text>
						<!-- after -->
						{#each cs as c}
							{@render chunk(c, y2, u, b.v)}
						{/each}
						<rect class="outline" class:dashed={b.s < 0} x="0" y={y2} width={end * u} height={TAPE_H} rx="3" />
						{#if b.s < 0}
							<rect class="outline" x="0" y={y2} width={(100 + b.s) * u} height={TAPE_H} rx="3" />
						{/if}
						<text class="val" x={end * u + 12} y={y2 + 26}>{f(b.after)}</text>
						<text class="valpct" x={end * u + 12} y={y2 + 46}>{pctStr(100 + b.s)}</text>
						{#if hi > lo}
							<path
								class="brace"
								stroke={b.s < 0 ? DOWN : UP}
								d="M{lo * u + 2} {y2 + TAPE_H + 4} v6 H{hi * u - 2} v-6 M{((lo + hi) / 2) * u} {y2 + TAPE_H + 10} v4"
							/>
							<text class="chg" x={((lo + hi) / 2) * u} y={y2 + TAPE_H + 30} fill={b.s < 0 ? DOWN : UP}>
								{b.s < 0 ? '−' : '+'}{f(Math.abs(b.after - b.v))}
							</text>
						{/if}
					{:else if piece.shape === 'line'}
						{@const ext = Math.max(100, extFor(100 + b.s))}
						{@const u = lineUnit(b.s)}
						{@const ya = HDR + LINE_Y1}
						{@const yb = HDR + LINE_Y2}
						{@const nw = 100 + b.s}
						{@const col = b.s < 0 ? DOWN : UP}
						<!-- marks too close for centered labels: push the left one left, the right one right -->
						{@const close = Math.abs(b.s) * u < 76}
						<text class="title" x="0" y={ya + 5}>value</text>
						<text class="title" x="0" y={yb + 5}>percent</text>
						<g transform="translate({LEFT} 0)">
							<line class="axis" x1="0" y1={ya} x2={ext * u + 12} y2={ya} />
							<line class="axis" x1="0" y1={yb} x2={ext * u + 12} y2={yb} />
							<line class="fillline" x1={Math.min(100, nw) * u} y1={yb} x2={Math.max(100, nw) * u} y2={yb} stroke={col} />
							<line class="fillline" x1={Math.min(100, nw) * u} y1={ya} x2={Math.max(100, nw) * u} y2={ya} stroke={col} />
							{#each ticks(ext, segFor(b.s), u, [100, nw], close ? 84 : 30) as t}
								<line class="tickmark" x1={t.x} y1={ya - 7} x2={t.x} y2={ya + 7} />
								<line class="tickmark" x1={t.x} y1={yb - 7} x2={t.x} y2={yb + 7} />
								{#if t.show}
									<text class="tick" x={t.x} y={ya - 14}>{f((b.v * t.p) / 100)}</text>
									<text class="tick" x={t.x} y={yb + 26}>{t.p}%</text>
								{/if}
							{/each}
							{#each [100, nw] as p, k}
								<line class="connect" x1={p * u} y1={ya} x2={p * u} y2={yb} />
								<circle class="dot" cx={p * u} cy={ya} r="8" fill={k ? col : piece.color} />
								<circle class="dot" cx={p * u} cy={yb} r="8" fill={k ? col : piece.color} />
								{@const side = !close || b.s === 0 ? 0 : p < Math.max(100, nw) ? -1 : 1}
								{@const anchor = side < 0 ? 'end' : side > 0 ? 'start' : 'middle'}
								{@render callout(p * u, ya, p * u + side * 14, true, f((b.v * p) / 100), anchor, k ? col : undefined)}
								{@render callout(p * u, yb, p * u + side * 14, false, pctStr(p), anchor, k ? col : undefined)}
							{/each}
						</g>
					{:else}
						{@render grid(
							0,
							HDR,
							b.s < 0
								? [
										{ from: 0, to: 100 + b.s, cls: 'on' },
										{ from: 100 + b.s, to: 100, cls: 'down' }
									]
								: [{ from: 0, to: 100, cls: 'on' }],
							null
						)}
						{#if b.s > 0}
							<text class="plus" x={GRID + (GAP + 34) / 2} y={HDR + GRID / 2 + 12}>+</text>
							{#each { length: gridsFor(b.s) } as _, g}
								{@const at = gridAt(g, EXTRA_PER_ROW)}
								{@render grid(EXTRA_X + at.x, HDR + at.y, [{ from: 0, to: b.s - g * 100, cls: 'up' }], null)}
							{/each}
						{/if}
					{/if}
				</g>
			{/each}
		{/if}
	</svg>

	{#if showLabel}
		<div class="label">
			{#if piece.kind === 'pct'}
				{@const pct = piece.pct}
				{#if piece.whole != null}
					{@const part = (pct / 100) * piece.whole}
					<div class="big">
						{pctStr(pct)} of {f(piece.whole)} {eq(part)} <b>{f(part)}</b>
					</div>
					<div class="small">
						{dec(pct)} × {f(piece.whole)} {eq(part)} {f(part)}
						<span class="sep">·</span>
						10% of {f(piece.whole)} is {f(piece.whole / 10)}
					</div>
					<div class="small">
						<span class="frac"><span>{f(part)}</span><span>{f(piece.whole)}</span></span>
						{eq(part / piece.whole)} {String(round(part / piece.whole, 4))} = {pctStr(pct)}
					</div>
				{:else}
					{@const fr = pctFraction(pct)}
					<div class="big row">
						<b>{pctStr(pct)}</b>
						{#if fr}
							<span class="eqs">=</span>
							<span class="frac"><span>{fr.num}</span><span>{fr.den}</span></span>
							{#if fr.simple}
								<span class="eqs">=</span>
								{#if fr.simple.den === 1}
									{fr.simple.num}
								{:else}
									<span class="frac"><span>{fr.simple.num}</span><span>{fr.simple.den}</span></span>
								{/if}
							{/if}
						{/if}
						<span class="eqs">=</span>
						{dec(pct)}
					</div>
				{/if}
			{:else}
				{#each blocks as b (b.i)}
					{@const diff = Math.abs(b.after - b.v)}
					<div class="big">
						{f(b.v)} {b.s < 0 ? '−' : '+'} {pctStr(Math.abs(b.s))} of {f(b.v)} = {f(b.v)} {b.s < 0 ? '−' : '+'}
						{f(diff)} {eq(b.after)} <b>{f(b.after)}</b>
					</div>
					<div class="small">
						or {String(round(1 + b.s / 100, 4))} × {f(b.v)} {eq(b.after)} {f(b.after)}
						<span class="sep">·</span>
						{f(b.after)} is {pctStr(100 + b.s)} of {f(b.v)}
					</div>
				{/each}
				{#if blocks.length > 1}
					{@const vals = values(piece)}
					{@const end = vals[vals.length - 1]}
					{@const total = (end / piece.start) * 100 - 100}
					<div class="big overall">
						Overall: {f(piece.start)} → {f(end)} is
						<b style:color={Math.abs(total) < 1e-9 ? undefined : total < 0 ? DOWN : UP}
							>{Math.abs(total) < 1e-9 ? 'no change' : signed(round(total, 2))}</b
						>
					</div>
				{/if}
			{/if}
		</div>
	{/if}
</div>

{#snippet chunk(c: Seg, y: number, u: number, v: number)}
	{@const w = (c.to - c.from) * u}
	<rect class="paint seg" class:dashed={c.cls === 'down'} x={c.from * u} {y} width={w} height={TAPE_H} fill={fill(c.cls)} />
	{@const val = f((v * (c.to - c.from)) / 100)}
	{@const pc = pctStr(round(c.to - c.from, 2))}
	<!-- shrink text to fit the chunk (bold digits ≈ 0.62em wide), hide it when unreadable -->
	{@const vs = Math.min(15, (w - 8) / (val.length * 0.62))}
	{@const ps = Math.min(11, (w - 8) / (pc.length * 0.6))}
	{#if vs >= 9}
		<text class="segval" style:font-size="{vs}px" x={((c.from + c.to) / 2) * u} y={y + 27}>{val}</text>
	{/if}
	{#if ps >= 9}
		<text class="segpct" style:font-size="{ps}px" x={((c.from + c.to) / 2) * u} y={y + 45}>{pc}</text>
	{/if}
{/snippet}

<style>
	.piece {
		position: absolute;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
		display: flex;
		flex-direction: column;
		align-items: center;
		cursor: grab;
		transition:
			transform 0.12s ease,
			filter 0.12s ease;
	}
	.piece.dragging {
		transform: scale(1.04);
		filter: drop-shadow(0 10px 14px rgb(0 0 0 / 0.18));
		cursor: grabbing;
	}
	.piece::before {
		content: '';
		position: absolute;
		inset: -12px;
		border-radius: 20px;
		background: color-mix(in srgb, var(--c) 22%, transparent);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--c) 45%, transparent);
		opacity: 0;
		transition: opacity 0.15s;
		pointer-events: none;
		z-index: -1;
	}
	.piece.selected::before {
		opacity: 1;
	}
	svg {
		display: block;
		overflow: visible;
	}
	text {
		font-family: inherit;
		fill: #2b2d42;
		text-anchor: middle;
		pointer-events: none;
	}
	.cell,
	.bar {
		fill: #fff;
	}
	.paint {
		stroke: none;
		transition: width 0.15s;
	}
	.seg {
		stroke: #2b2d42;
		stroke-width: 2.5;
	}
	.dashed {
		stroke-dasharray: 6 5;
	}
	.gridline {
		stroke: #2b2d42;
		stroke-width: 1.2;
		pointer-events: none;
	}
	.divider {
		stroke: #2b2d42;
		stroke-width: 2;
		pointer-events: none;
	}
	.divider.thick {
		stroke-width: 4;
	}
	.outline {
		fill: none;
		stroke: #2b2d42;
		stroke-width: 4;
		pointer-events: none;
	}
	.outline.dashed {
		stroke-width: 2.5;
		stroke: #e63946;
	}
	.hit {
		fill: transparent;
	}
	.mark {
		stroke: #2b2d42;
		stroke-width: 3;
		stroke-dasharray: 4 4;
		pointer-events: none;
	}
	.tick {
		font-size: 14px;
		font-weight: 600;
		opacity: 0.6;
	}
	.hl {
		font-size: 17px;
		font-weight: 800;
	}
	.title {
		text-anchor: start;
		font-size: 14px;
		font-weight: 700;
		opacity: 0.55;
	}
	.axis {
		stroke: #2b2d42;
		stroke-width: 3;
		stroke-linecap: round;
	}
	.fillline {
		stroke-width: 8;
		stroke-linecap: round;
		opacity: 0.85;
	}
	.tickmark {
		stroke: #2b2d42;
		stroke-width: 2;
	}
	.leader {
		stroke: #2b2d42;
		stroke-width: 1.5;
		opacity: 0.55;
	}
	.connect {
		stroke: #2b2d42;
		stroke-width: 2;
		stroke-dasharray: 4 4;
	}
	.dot {
		stroke: #2b2d42;
		stroke-width: 2.5;
	}
	.hdr {
		text-anchor: start;
		font-size: 19px;
		font-weight: 800;
	}
	.stepno {
		opacity: 0.5;
	}
	.val {
		text-anchor: start;
		font-size: 20px;
		font-weight: 800;
	}
	.valpct {
		text-anchor: start;
		font-size: 14px;
		font-weight: 700;
		opacity: 0.55;
	}
	.segval {
		font-size: 15px;
		font-weight: 800;
	}
	.segpct {
		font-size: 11px;
		font-weight: 700;
		opacity: 0.6;
	}
	.brace {
		fill: none;
		stroke-width: 2.5;
		stroke-linejoin: round;
	}
	.chg {
		font-size: 16px;
		font-weight: 800;
	}
	.plus {
		font-size: 40px;
		font-weight: 800;
	}
	.label {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
		margin-top: 10px;
		color: #2b2d42;
		pointer-events: none;
		white-space: nowrap;
	}
	.big {
		font-size: 21px;
		font-weight: 700;
	}
	.big b {
		font-weight: 900;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.small {
		font-size: 16px;
		font-weight: 600;
		opacity: 0.65;
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.overall {
		margin-top: 6px;
		padding-top: 4px;
		border-top: 2px dashed #2b2d4244;
	}
	.sep,
	.eqs {
		opacity: 0.45;
	}
	.frac {
		display: inline-flex;
		flex-direction: column;
		align-items: center;
		line-height: 1.05;
		font-weight: 800;
	}
	.frac span:first-child {
		border-bottom: 2.5px solid currentColor;
		padding: 0 4px;
	}
</style>

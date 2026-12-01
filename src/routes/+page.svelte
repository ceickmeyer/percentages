<script lang="ts">
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import PercentPiece from '../lib/PercentPiece.svelte';
	import {
		COLORS,
		MAX_PCT,
		MAX_STEPS,
		SHAPES,
		clamp as clampNum,
		labelH,
		parsePercent,
		pieceSize,
		round,
		type Piece,
		type Shape
	} from '../lib/percent';

	const STORE = 'percentages-board-v1';
	const SNAP = 24;
	const TAP_SLOP = 8;

	let pieces = $state<Piece[]>([]);
	let input = $state('');
	let shape = $state<Shape>('grid');
	let showLabels = $state(false);
	let showHelp = $state(false);
	const SHAPE_NAMES: Record<Shape, string> = { grid: 'Grid', tape: 'Tape', line: 'Number line' };
	const QUICK = ['25%', '40%', '30% of 30', '48% of 25', '6 of 10', '$15 + 20%', '25% off $60', '40 +20% -20%'];
	const EXAMPLES: [string, string][] = [
		['35%', 'a percent as a fraction and a decimal'],
		['30% of 60', 'percent of a number'],
		['6 out of 10', 'what percent is 6 of 10?'],
		['80% of ? = 24', 'find the whole'],
		['15 + 20%', 'increase by a percent'],
		['$60 - 25%', 'decrease (money keeps the $)'],
		['25% off $60', 'a discount'],
		['$15 + 7%', 'sales tax (or a 20% tip: $15 + 20%)'],
		['20% more than 15', 'also: 35% less than 80'],
		['40 to 48', 'percent change (or percent error: 16 to 15)'],
		['40 +20% -20%', 'percent machines in a row'],
		['? - 20% = 24', 'work backwards to the original price']
	];
	function signed(n: number) {
		return (n < 0 ? '−' : '+') + Math.abs(round(n, 2)) + '%';
	}
	let error = $state('');
	let selectedId = $state<number | null>(null);
	let overTrash = $state(false);
	let zoom = $state(1);
	// screen-pixel offset of the board, set by two-finger panning
	let panX = $state(0);
	let panY = $state(0);
	const ZOOMS = [0.5, 0.6, 0.75, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2];
	type Tool = 'move' | 'pen' | 'eraser';
	type Stroke = { id: number; pts: number[] }; // flat [x0, y0, x1, y1, ...] in board units
	let tool = $state<Tool>('move');
	let strokes = $state<Stroke[]>([]);
	// pointerId -> stroke being drawn, or null when that pointer is erasing
	const inking = new Map<number, Stroke | null>();
	// Once an Apple Pencil touches the board, the pencil inks and fingers only move pieces.
	let pencilSeen = $state(false);
	const INK = '#e63946';
	const INK_W = 6;
	const ERASE_R = 18;
	let loaded = false;
	let nextId = 1;
	let colorIdx = 0;
	let spawnStep = 0;

	let board: HTMLDivElement;
	let trash: HTMLDivElement;
	let inputEl: HTMLInputElement;

	type Drag = {
		id: number;
		dx: number;
		dy: number;
		sx: number;
		sy: number;
		moved: boolean;
		hit: { cell: number } | { track: number; frac: number } | null;
	};
	const drags = new Map<number, Drag>();
	let draggingIds = $state<number[]>([]);

	const selected = $derived(pieces.find((p) => p.id === selectedId) ?? null);

	onMount(() => {
		try {
			const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null');
			if (saved?.pieces) {
				pieces = saved.pieces;
				shape = saved.shape ?? 'grid';
				zoom = saved.zoom ?? 1;
				panX = saved.panX ?? 0;
				panY = saved.panY ?? 0;
				strokes = saved.strokes ?? [];
				nextId = Math.max(0, ...pieces.map((p) => p.id)) + 1;
				colorIdx = pieces.length;
			}
		} catch {}
		loaded = true;
	});

	$effect(() => {
		const data = JSON.stringify({ pieces, shape, showLabels, zoom, panX, panY, strokes });
		if (!loaded) return;
		try {
			localStorage.setItem(STORE, data);
		} catch {}
	});

	function add(e?: Event) {
		e?.preventDefault();
		const r = parsePercent(input);
		if ('error' in r) {
			error = r.error;
			return;
		}
		error = '';
		const proto: Piece = { ...r, id: 0, shape, x: 0, y: 0, color: '' } as Piece;
		const size = pieceSize(proto);
		const v = view();
		const off = (spawnStep++ % 8) * 28;
		const p: Piece = {
			...proto,
			id: nextId++,
			color: COLORS[colorIdx++ % COLORS.length],
			x: Math.max(v.left + 8, v.cx - size.w / 2 - 100 + off),
			y: Math.max(v.top + 70 / zoom, v.cy - size.h / 2 - 120 + off),
			z: Math.max(0, ...pieces.map((q) => q.z ?? 0)) + 1
		};
		pieces.push(p);
		selectedId = p.id;
		inputEl.blur(); // hide the iPad keyboard so the board is visible
	}

	function quick(f: string) {
		input = f;
		add();
	}

	// z-index instead of reordering the array: moving DOM nodes mid-touch can drop pointer capture
	function bringToFront(id: number) {
		const p = pieces.find((q) => q.id === id);
		const top = Math.max(0, ...pieces.map((q) => q.z ?? 0));
		if (p && (p.z ?? 0) !== top) p.z = top + 1;
	}

	/** Board is panned, then scaled around its center; convert between screen and board ("world") units. */
	function view() {
		const r = board.getBoundingClientRect();
		const cx = r.width / 2,
			cy = r.height / 2;
		return {
			r,
			cx,
			cy,
			left: cx - (cx + panX) / zoom,
			top: cy - (cy + panY) / zoom,
			right: cx + (cx - panX) / zoom,
			bottom: cy + (cy - panY) / zoom
		};
	}
	function toWorld(e: { clientX: number; clientY: number }) {
		const { r, cx, cy } = view();
		return { x: cx + (e.clientX - r.left - cx - panX) / zoom, y: cy + (e.clientY - r.top - cy - panY) / zoom };
	}

	/** Zoom buttons: step through ZOOMS, keeping the middle of the screen where it is. */
	function setZoom(dir: number) {
		const z =
			dir > 0
				? (ZOOMS.find((z) => z > zoom + 1e-6) ?? zoom)
				: ([...ZOOMS].reverse().find((z) => z < zoom - 1e-6) ?? zoom);
		panX *= z / zoom;
		panY *= z / zoom;
		zoom = z;
	}
	function resetView() {
		zoom = 1;
		panX = panY = 0;
	}

	// ---------- two-finger pinch to zoom / drag to pan ----------
	// Touch pointers currently down on the board, and the pinch in progress (if any).
	const touches = new Map<number, { x: number; y: number }>();
	let pinch = $state<{ a: number; b: number; d0: number; z0: number; w: { x: number; y: number } } | null>(null);

	/** Called (capture phase) for every touch that lands on the board. Returns true if it was taken for a pinch. */
	function pinchDown(e: PointerEvent) {
		if (e.pointerType !== 'touch') return false;
		touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (pinch) return true; // a third finger: ignore it
		if (touches.size !== 2) return false;
		const other = [...touches.keys()].find((id) => id !== e.pointerId)!;
		// Two fingers on two different pieces: that's two kids dragging, not a pinch.
		const otherDrag = drags.get(other);
		const onPiece = (e.target as Element).closest?.('.piece');
		if (otherDrag && onPiece) return false;
		// Cancel whatever the first finger had started.
		if (otherDrag) {
			drags.delete(other);
			draggingIds = draggingIds.filter((id) => id !== otherDrag.id);
			overTrash = false;
		}
		if (inking.has(other)) {
			const st = inking.get(other);
			inking.delete(other);
			if (st) strokes = strokes.filter((s) => s.id !== st.id);
		}
		const A = touches.get(other)!,
			B = touches.get(e.pointerId)!;
		pinch = {
			a: other,
			b: e.pointerId,
			d0: Math.max(1, Math.hypot(A.x - B.x, A.y - B.y)),
			z0: zoom,
			w: toWorld({ clientX: (A.x + B.x) / 2, clientY: (A.y + B.y) / 2 })
		};
		try {
			board.setPointerCapture(e.pointerId);
		} catch {}
		return true;
	}
	/** Returns true if this pointer belongs to the pinch (so nothing else should handle it). */
	function pinchMove(e: PointerEvent) {
		if (!touches.has(e.pointerId)) return false;
		touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (!pinch) return false;
		if (e.pointerId !== pinch.a && e.pointerId !== pinch.b) return true;
		const A = touches.get(pinch.a)!,
			B = touches.get(pinch.b)!;
		const r = board.getBoundingClientRect();
		const z = clampNum((pinch.z0 * Math.hypot(A.x - B.x, A.y - B.y)) / pinch.d0, ZOOMS[0], ZOOMS[ZOOMS.length - 1]);
		const cx = r.width / 2,
			cy = r.height / 2;
		// keep the point that started under the fingers under the fingers
		zoom = z;
		panX = (A.x + B.x) / 2 - r.left - cx - z * (pinch.w.x - cx);
		panY = (A.y + B.y) / 2 - r.top - cy - z * (pinch.w.y - cy);
		return true;
	}
	function pinchUp(e: PointerEvent) {
		if (!touches.delete(e.pointerId)) return false;
		if (!pinch) return false;
		if (e.pointerId === pinch.a || e.pointerId === pinch.b) pinch = null;
		return true;
	}
	function winMove(e: PointerEvent) {
		if (pinchMove(e)) return;
		if (inking.has(e.pointerId)) onInkMove(e);
		else onMove(e);
	}
	function winUp(e: PointerEvent) {
		if (pinchUp(e)) return;
		if (inking.has(e.pointerId)) onInkUp(e);
		else onUp(e);
	}

	function onPieceDown(e: PointerEvent, piece: Piece) {
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		e.preventDefault();
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		const t = e.target as Element;
		const cell = t.getAttribute?.('data-cell');
		const track = t.closest?.('[data-track]');
		let hit: Drag['hit'] = null;
		if (cell != null) hit = { cell: +cell };
		else if (track) {
			const r = track.getBoundingClientRect();
			hit = { track: +track.getAttribute('data-track')!, frac: (e.clientX - r.left) / r.width };
		}
		const w = toWorld(e);
		drags.set(e.pointerId, {
			id: piece.id,
			dx: w.x - piece.x,
			dy: w.y - piece.y,
			sx: e.clientX,
			sy: e.clientY,
			moved: false,
			hit
		});
		selectedId = piece.id;
		bringToFront(piece.id);
	}

	function onMove(e: PointerEvent) {
		const d = drags.get(e.pointerId);
		if (!d) return;
		if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < TAP_SLOP) return;
		if (!d.moved) {
			d.moved = true;
			draggingIds = [...draggingIds, d.id];
		}
		const p = pieces.find((q) => q.id === d.id);
		if (!p) return;
		const w = toWorld(e);
		p.x = w.x - d.dx;
		p.y = w.y - d.dy;
		overTrash = hitTrash(e);
	}

	function onUp(e: PointerEvent) {
		const d = drags.get(e.pointerId);
		if (!d) return;
		drags.delete(e.pointerId);
		draggingIds = draggingIds.filter((id) => id !== d.id);
		const p = pieces.find((q) => q.id === d.id);
		if (!p) return;

		if (!d.moved) {
			if (d.hit && e.type === 'pointerup' && p.kind === 'pct') tapPct(p, d.hit);
			return;
		}
		if (hitTrash(e)) {
			remove(p.id);
		} else {
			snap(p);
			clamp(p);
		}
		overTrash = false;
	}

	/** Grid: tap a square to fill up to it (tap the last one to un-fill it). Tape/line: jump to nearest 5%. */
	function tapPct(p: Extract<Piece, { kind: 'pct' }>, hit: NonNullable<Drag['hit']>) {
		if ('cell' in hit) {
			const i = hit.cell;
			p.pct = p.pct > i + 0.5 && p.pct <= i + 1 + 1e-9 ? i : i + 1;
		} else {
			p.pct = clampNum(Math.round((hit.frac * hit.track) / 5) * 5, 0, MAX_PCT);
		}
	}

	function hitTrash(e: PointerEvent) {
		const r = trash?.getBoundingClientRect();
		if (!r) return false;
		const pad = 20;
		return (
			e.clientX > r.left - pad &&
			e.clientX < r.right + pad &&
			e.clientY > r.top - pad &&
			e.clientY < r.bottom + pad
		);
	}

	/** Line pieces up with each other: align edges, stack under, or butt end-to-end. */
	function snap(p: Piece) {
		const me = pieceSize(p);
		const meBelow = showLabels ? labelH(p) : 6;
		let bestX: number | null = null,
			bestY: number | null = null;
		let dX = SNAP,
			dY = SNAP;
		for (const o of pieces) {
			if (o.id === p.id) continue;
			const os = pieceSize(o);
			const below = showLabels ? labelH(o) : 6;
			// only consider pieces that are nearby
			if (
				p.x > o.x + os.w + 80 ||
				p.x + me.w < o.x - 80 ||
				p.y > o.y + os.h + below + 80 ||
				p.y + me.h + meBelow < o.y - 80
			)
				continue;
			for (const cx of [o.x, o.x + os.w, o.x - me.w, o.x + os.w - me.w]) {
				const dist = Math.abs(p.x - cx);
				if (dist < dX) [dX, bestX] = [dist, cx];
			}
			for (const cy of [o.y, o.y + os.h + below, o.y - me.h - meBelow, o.y + os.h - me.h]) {
				const dist = Math.abs(p.y - cy);
				if (dist < dY) [dY, bestY] = [dist, cy];
			}
		}
		if (bestX != null) p.x = bestX;
		if (bestY != null) p.y = bestY;
	}

	function clamp(p: Piece) {
		const v = view();
		const s = pieceSize(p);
		const m = 60 / zoom;
		p.x = Math.min(Math.max(p.x, v.left - s.w + m), v.right - m);
		p.y = Math.min(Math.max(p.y, v.top), v.bottom - m);
	}

	function remove(id: number) {
		pieces = pieces.filter((p) => p.id !== id);
		if (selectedId === id) selectedId = null;
	}

	function duplicate(p: Piece) {
		const c: Piece = {
			...p,
			...(p.kind === 'change' ? { steps: [...p.steps] } : {}),
			id: nextId++,
			x: p.x + 30,
			y: p.y + 30,
			z: Math.max(0, ...pieces.map((q) => q.z ?? 0)) + 1
		};
		pieces.push(c);
		selectedId = c.id;
	}

	function cycleShape(p: Piece) {
		p.shape = SHAPES[(SHAPES.indexOf(p.shape) + 1) % SHAPES.length];
	}

	function bump(p: Piece, d: number) {
		if (p.kind !== 'pct') return;
		p.pct = clampNum(round(p.pct + d, 2), 0, MAX_PCT);
	}

	function fillAll(p: Piece) {
		if (p.kind !== 'pct') return;
		p.pct = p.pct >= 100 ? 0 : 100;
	}

	/** Percent machine: run the result back through the opposite change (+20% then −20%) */
	function canOpposite(p: Piece) {
		if (p.kind !== 'change' || p.steps.length >= MAX_STEPS) return false;
		const last = p.steps[p.steps.length - 1];
		return last !== 0 && -last >= -100 && last > -100;
	}
	function opposite(p: Piece) {
		if (p.kind !== 'change' || !canOpposite(p)) return;
		p.steps.push(-p.steps[p.steps.length - 1]);
	}
	function undoStep(p: Piece) {
		if (p.kind === 'change' && p.steps.length > 1) p.steps.pop();
	}

	function clearBoard() {
		if ((pieces.length || strokes.length) && confirm('Clear everything?')) {
			pieces = [];
			strokes = [];
			selectedId = null;
			spawnStep = 0;
		}
	}

	function onBoardDown(e: PointerEvent) {
		if (e.target === board) selectedId = null;
	}

	function setTool(t: Tool) {
		tool = t;
		if (t !== 'move') selectedId = null;
	}

	// Capture-phase handler on the board: decides whether this pointer inks or falls
	// through to the normal piece drag. Pencil always inks (eraser if that tool is on);
	// fingers/mouse ink only when a drawing tool is picked and no pencil has been used.
	function onInkDown(e: PointerEvent) {
		if ((e.target as Element).closest?.('.palette, .tools, button')) return;
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		if (pinchDown(e)) {
			e.preventDefault();
			e.stopPropagation();
			return;
		}
		if (e.pointerType === 'pen') pencilSeen = true;
		const inks = e.pointerType === 'pen' || (tool !== 'move' && !(e.pointerType === 'touch' && pencilSeen));
		if (!inks) return;
		e.preventDefault();
		e.stopPropagation();
		board.setPointerCapture(e.pointerId);
		const w = toWorld(e);
		if (tool === 'eraser') {
			erase(w.x, w.y);
			inking.set(e.pointerId, null);
			return;
		}
		strokes.push({ id: nextId++, pts: [w.x, w.y, w.x + 0.1, w.y] });
		inking.set(e.pointerId, strokes[strokes.length - 1]); // keep the reactive proxy
	}
	function onInkMove(e: PointerEvent) {
		if (!inking.has(e.pointerId)) return;
		const st = inking.get(e.pointerId);
		const w = toWorld(e);
		if (!st) return erase(w.x, w.y);
		const n = st.pts.length;
		if (Math.hypot(w.x - st.pts[n - 2], w.y - st.pts[n - 1]) < 2 / zoom) return;
		st.pts.push(w.x, w.y);
	}
	function onInkUp(e: PointerEvent) {
		inking.delete(e.pointerId);
	}
	function erase(x: number, y: number) {
		const r = ERASE_R / zoom;
		const hit = (st: Stroke) => {
			for (let i = 0; i < st.pts.length; i += 2)
				if (Math.hypot(st.pts[i] - x, st.pts[i + 1] - y) < r) return true;
			return false;
		};
		if (strokes.some(hit)) strokes = strokes.filter((st) => !hit(st));
	}
	function inkPath(pts: number[]) {
		let d = `M${pts[0]} ${pts[1]}`;
		// smooth with quadratic curves through midpoints
		for (let i = 2; i < pts.length - 2; i += 2) {
			const mx = (pts[i] + pts[i + 2]) / 2,
				my = (pts[i + 1] + pts[i + 3]) / 2;
			d += ` Q${pts[i]} ${pts[i + 1]} ${mx} ${my}`;
		}
		return d + ` L${pts[pts.length - 2]} ${pts[pts.length - 1]}`;
	}
</script>

{#snippet shapeIcon(sh: Shape, size = 26)}
	<svg viewBox="0 0 26 26" width={size} height={size} class="shapeicon">
		{#if sh === 'grid'}
			<rect x="2" y="2" width="22" height="22" rx="2" />
			<rect x="2" y="2" width="22" height="9" class="ic-on" />
			<rect x="2" y="11" width="7" height="4" class="ic-on" />
			<path d="M2 9.3H24M2 16.6H24M9.3 2V24M16.6 2V24" class="ic-line" />
			<rect x="2" y="2" width="22" height="22" rx="2" class="ic-out" />
		{:else if sh === 'tape'}
			<rect x="1" y="7" width="24" height="12" rx="2" />
			<rect x="1" y="7" width="14.4" height="12" class="ic-on" />
			<path d="M5.8 7V19M10.6 7V19M15.4 7V19M20.2 7V19" class="ic-line" />
			<rect x="1" y="7" width="24" height="12" rx="2" class="ic-out" />
		{:else}
			<path d="M2 8H24M2 19H24M4 5V11M13 5V11M22 5V11M4 16V22M13 16V22M22 16V22" class="ic-out" />
			<circle cx="16" cy="8" r="3" class="ic-on" />
			<circle cx="16" cy="19" r="3" class="ic-on" />
		{/if}
	</svg>
{/snippet}

<svelte:window
	onpointermove={winMove}
	onpointerup={winUp}
	onpointercancel={winUp}
/>

<div class="app">
	<header>
		<form class="entry" onsubmit={add}>
			<input
				bind:this={inputEl}
				bind:value={input}
				oninput={() => (error = '')}
				placeholder="30% of 60"
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
				enterkeyhint="go"
				aria-label="Percent problem"
			/>
			<div class="seg" role="radiogroup" aria-label="Shape">
				{#each SHAPES as sh}
					<button
						type="button"
						role="radio"
						aria-checked={shape === sh}
						class:active={shape === sh}
						onclick={() => (shape = sh)}
						aria-label={SHAPE_NAMES[sh]}
						title={SHAPE_NAMES[sh]}
					>
						{@render shapeIcon(sh)}
					</button>
				{/each}
			</div>
			<button class="add" type="submit">Make it!</button>
		</form>

		<div class="quick">
			<div class="chips">
				{#each QUICK as f}
					<button type="button" onclick={() => quick(f)}>{f}</button>
				{/each}
			</div>
			<button type="button" class="help" class:active={showHelp} onclick={() => (showHelp = !showHelp)} aria-label="What can I type?">?</button>
		</div>

		<div class="right">
			<div class="zoom" role="group" aria-label="Zoom">
				<button type="button" onclick={() => setZoom(-1)} disabled={zoom <= ZOOMS[0]} aria-label="Zoom out">−</button>
				<button type="button" class="pct" onclick={resetView} aria-label="Reset zoom">{Math.round(zoom * 100)}%</button>
				<button type="button" onclick={() => setZoom(1)} disabled={zoom >= ZOOMS[ZOOMS.length - 1]} aria-label="Zoom in">+</button>
			</div>
			<button
				type="button"
				class="toggle"
				class:active={showLabels}
				onclick={() => (showLabels = !showLabels)}
			>
				Labels
			</button>
			<button type="button" class="ghost" onclick={clearBoard}>Clear</button>
		</div>
		{#if error}<div class="error">{error}</div>{/if}
		{#if showHelp}
			<div class="helpbox" transition:fly={{ y: -10, duration: 140 }}>
				<div class="helphead">Things you can type <span>(tap one to try it)</span></div>
				<div class="examples">
					{#each EXAMPLES as [ex, what]}
						<button type="button" onclick={() => { quick(ex); showHelp = false; }}>
							<b>{ex}</b><span>{what}</span>
						</button>
					{/each}
				</div>
			</div>
		{/if}
	</header>

	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="board" bind:this={board} onpointerdown={onBoardDown} onpointerdowncapture={onInkDown}>
		{#if pieces.length === 0}
			<div class="empty">
				<div>
					Type <b>35%</b>, <b>30% of 60</b>, or <b>15 + 20%</b> and tap <b>Make it!</b><br />
					Drag pieces around · tap squares to shade them · drag to the 🗑️ to remove<br />
					Tap <b>?</b> for more things you can type
				</div>
			</div>
		{/if}

		<div class="world" class:pinching={pinch} style:transform="translate({panX}px, {panY}px) scale({zoom})">
		{#each pieces as piece (piece.id)}
			<PercentPiece
				{piece}
				selected={piece.id === selectedId}
				dragging={draggingIds.includes(piece.id)}
				showLabel={showLabels}
				onpointerdown={(e) => onPieceDown(e, piece)}
			/>
		{/each}
			<svg class="ink" aria-hidden="true">
				{#each strokes as st (st.id)}
					<path d={inkPath(st.pts)} stroke={INK} stroke-width={INK_W} />
				{/each}
			</svg>
		</div>

		{#if tool !== 'move' && !pencilSeen}
			<!-- covers the pieces so mouse/finger ink instead of dragging; input handled by onInkDown -->
			<div class="inklayer" class:eraser={tool === 'eraser'}></div>
		{/if}

		<div class="palette" role="radiogroup" aria-label="Tool">
			<button role="radio" aria-checked={tool === 'move'} class:active={tool === 'move'} onclick={() => setTool('move')} aria-label="Move">✋</button>
			<button role="radio" aria-checked={tool === 'pen'} class:active={tool === 'pen'} onclick={() => setTool('pen')} aria-label="Pen">
				<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 20l1-5L16 4l4 4L9 19z" fill="#fff" stroke="#2b2d42" stroke-width="2" stroke-linejoin="round"/><path d="M4 20l1-5 4 4z" fill={INK} stroke="#2b2d42" stroke-width="2" stroke-linejoin="round"/></svg>
			</button>
			<button role="radio" aria-checked={tool === 'eraser'} class:active={tool === 'eraser'} onclick={() => setTool('eraser')} aria-label="Eraser">
				<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 15l9-9 7 7-6 6H8z" fill="#ffb3c1" stroke="#2b2d42" stroke-width="2" stroke-linejoin="round"/><path d="M3 15l5 4h5" fill="none" stroke="#2b2d42" stroke-width="2"/><line x1="7.5" y1="10.5" x2="14.5" y2="17.5" stroke="#2b2d42" stroke-width="2"/></svg>
			</button>
			{#if strokes.length}
				<button class="wipe" onclick={() => (strokes = [])} aria-label="Erase all drawing">Wipe</button>
			{/if}
		</div>

		{#if selected}
			<div class="tools" transition:fly={{ y: 40, duration: 160 }}>
				{#if selected.kind === 'pct'}
					<button onclick={() => bump(selected, -10)} disabled={selected.pct <= 0}>−10</button>
					<button onclick={() => bump(selected, -1)} disabled={selected.pct <= 0}>−1</button>
					<button onclick={() => bump(selected, 1)} disabled={selected.pct >= MAX_PCT}>+1</button>
					<button onclick={() => bump(selected, 10)} disabled={selected.pct >= MAX_PCT}>+10</button>
					<button onclick={() => fillAll(selected)}>🎨 {selected.pct >= 100 ? 'Empty' : 'Fill'}</button>
				{:else}
					<button onclick={() => opposite(selected)} disabled={!canOpposite(selected)}>
						🔁 Then {signed(-selected.steps[selected.steps.length - 1])}
					</button>
					<button onclick={() => undoStep(selected)} disabled={selected.steps.length < 2}>✂️ Remove last</button>
				{/if}
				<button onclick={() => cycleShape(selected)}>{@render shapeIcon(SHAPES[(SHAPES.indexOf(selected.shape) + 1) % 3], 22)} {SHAPE_NAMES[SHAPES[(SHAPES.indexOf(selected.shape) + 1) % 3]]}</button>
				<button onclick={() => duplicate(selected)}>⧉ Copy</button>
				<button onclick={() => remove(selected.id)} aria-label="Delete">🗑️</button>
			</div>
		{/if}

		<div class="trash" class:hot={overTrash} class:show={draggingIds.length > 0} bind:this={trash}>
			🗑️
		</div>
	</div>
</div>

<style>
	:global(html, body) {
		margin: 0;
		height: 100%;
		overflow: hidden;
		overscroll-behavior: none;
		background: #fff8ec;
		font-family:
			ui-rounded, 'SF Pro Rounded', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
		color: #2b2d42;
		-webkit-tap-highlight-color: transparent;
	}
	:global(button) {
		font: inherit;
		color: inherit;
		touch-action: manipulation;
		cursor: pointer;
	}
	.app {
		height: 100dvh;
		display: flex;
		flex-direction: column;
	}
	header {
		display: flex;
		flex-wrap: nowrap;
		align-items: center;
		gap: 10px 12px;
		padding: calc(12px + env(safe-area-inset-top)) 16px 12px;
		background: #fff;
		border-bottom: 3px solid #2b2d42;
		position: relative;
		z-index: 10;
	}
	.entry {
		display: flex;
		gap: 10px;
		align-items: center;
		flex: 0 1 auto;
		min-width: 0;
	}
	input {
		width: 210px;
		min-width: 90px;
		flex: 0 1 auto;
		font-size: 26px;
		font-weight: 800;
		text-align: center;
		padding: 8px 12px;
		border: 3px solid #2b2d42;
		border-radius: 14px;
		background: #fff8ec;
		color: inherit;
		outline: none;
	}
	input:focus {
		box-shadow: 0 0 0 4px #ffb70355;
	}
	.seg {
		display: flex;
		flex: 0 0 auto;
		border: 3px solid #2b2d42;
		border-radius: 14px;
		overflow: hidden;
	}
	.seg button {
		border: 0;
		background: #fff;
		padding: 10px 12px;
		display: grid;
		place-items: center;
		min-height: 52px;
	}
	.seg button + button {
		border-left: 3px solid #2b2d42;
	}
	.seg button.active {
		background: #4cc9f0;
	}
	.shapeicon {
		fill: #fff;
		stroke: none;
		vertical-align: middle;
	}
	.shapeicon :global(.ic-on) {
		fill: #ff6b6b;
		stroke: #2b2d42;
		stroke-width: 1.5;
	}
	.shapeicon :global(.ic-line) {
		fill: none;
		stroke: #2b2d42;
		stroke-width: 1.2;
	}
	.shapeicon :global(.ic-out) {
		fill: none;
		stroke: #2b2d42;
		stroke-width: 2;
	}
	.quick .help {
		min-width: 44px;
		background: #2b2d42;
		color: #fff;
		font-weight: 900;
	}
	.quick .help.active {
		background: #ffb703;
		color: #2b2d42;
	}
	.helpbox {
		position: absolute;
		right: 16px;
		top: calc(100% + 10px);
		background: #fff;
		border: 3px solid #2b2d42;
		border-radius: 16px;
		padding: 12px;
		box-shadow: 0 10px 24px rgb(0 0 0 / 0.18);
		max-width: min(640px, calc(100vw - 32px));
		z-index: 100001;
	}
	.helphead {
		font-weight: 800;
		font-size: 18px;
		margin: 0 4px 8px;
	}
	.helphead span {
		font-weight: 600;
		opacity: 0.5;
		font-size: 14px;
	}
	.examples {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
		gap: 6px;
	}
	.examples button {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		text-align: left;
		gap: 2px;
		padding: 8px 12px;
		border: 2px solid #2b2d42;
		border-radius: 12px;
		background: #fff8ec;
	}
	.examples b {
		font-size: 18px;
	}
	.examples span {
		font-size: 13px;
		opacity: 0.6;
		font-weight: 600;
	}
	.add {
		flex: 0 0 auto;
		white-space: nowrap;
		font-size: 22px;
		font-weight: 800;
		padding: 0 14px;
		min-height: 58px;
		border: 3px solid #2b2d42;
		border-radius: 14px;
		background: #ffb703;
		box-shadow: 0 4px 0 #2b2d42;
	}
	.add:active {
		transform: translateY(3px);
		box-shadow: 0 1px 0 #2b2d42;
	}
	/* The quick-pick row must never push the header onto a second line.
	   It takes whatever space is left; chips that don't fit wrap onto a
	   hidden line (so no chip is ever half cut off) and stay reachable via ?. */
	.quick {
		display: flex;
		gap: 4px;
		flex: 1 1 0;
		min-width: 44px;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		height: 44px;
		overflow: hidden;
		min-width: 0;
		flex: 0 1 auto;
	}
	/* zero-width first item: even the first chip wraps out of sight (instead of being cut off) when it doesn't fit */
	.chips::before {
		content: '';
		width: 0;
		height: 44px;
		margin-right: -4px;
	}
	.quick .help {
		flex: 0 0 auto;
	}
	.quick button {
		white-space: nowrap;
		font-size: 18px;
		font-weight: 700;
		min-width: 46px;
		padding: 0 4px;
		min-height: 44px;
		border: 2px solid #2b2d42;
		border-radius: 12px;
		background: #fff8ec;
	}
	.world {
		position: absolute;
		inset: 0;
		transform-origin: center center;
		pointer-events: none;
		transition: transform 0.18s ease;
	}
	.world.pinching {
		transition: none;
	}
	.ink {
		position: absolute;
		left: 0;
		top: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
		pointer-events: none;
		z-index: 99998;
		fill: none;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.inklayer {
		position: absolute;
		inset: 0;
		z-index: 99990;
		touch-action: none;
		cursor: crosshair;
	}
	.inklayer.eraser {
		cursor: cell;
	}
	.palette {
		position: absolute;
		left: 12px;
		top: 50%;
		transform: translateY(-50%);
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 5px;
		background: #2b2d42;
		border-radius: 16px;
		z-index: 100000;
		box-shadow: 0 6px 16px rgb(0 0 0 / 0.2);
	}
	.palette button {
		width: 52px;
		height: 52px;
		border: 0;
		border-radius: 12px;
		background: #fff;
		font-size: 24px;
		display: grid;
		place-items: center;
	}
	.palette button.active {
		background: #ffb703;
	}
	.palette .wipe {
		font-size: 13px;
		font-weight: 800;
		height: 40px;
		background: #ffd6d9;
	}
	.world > :global(.piece) {
		pointer-events: auto;
	}
	.zoom {
		display: flex;
		border: 2px solid #2b2d42;
		border-radius: 12px;
		overflow: hidden;
		background: #fff;
	}
	.zoom button {
		border: 0;
		background: none;
		min-width: 44px;
		min-height: 40px;
		font-size: 24px;
		font-weight: 800;
		line-height: 1;
	}
	.zoom button:disabled {
		opacity: 0.3;
	}
	.zoom .pct {
		font-size: 15px;
		min-width: 52px;
		border-left: 2px solid #2b2d42;
		border-right: 2px solid #2b2d42;
	}
	.right {
		margin-left: auto;
		display: flex;
		gap: 8px;
		flex: 0 0 auto;
	}
	.toggle,
	.ghost {
		font-size: 16px;
		font-weight: 700;
		min-height: 44px;
		padding: 0 14px;
		border: 2px solid #2b2d42;
		border-radius: 12px;
		background: #fff;
	}
	.toggle.active {
		background: #80ed99;
	}
	.error {
		position: absolute;
		left: 16px;
		top: 100%;
		margin-top: 8px;
		background: #ff6b6b;
		color: #fff;
		font-weight: 700;
		padding: 8px 14px;
		border-radius: 10px;
		border: 2px solid #2b2d42;
	}
	.board {
		position: relative;
		flex: 1;
		overflow: hidden;
		touch-action: none;
		background-image: radial-gradient(#2b2d4222 1.5px, transparent 1.5px);
		background-size: 28px 28px;
	}
	.empty {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		text-align: center;
		font-size: 22px;
		line-height: 1.8;
		opacity: 0.55;
		pointer-events: none;
		padding: 20px;
	}
	.tools {
		position: absolute;
		left: 0;
		right: 0;
		bottom: calc(20px + env(safe-area-inset-bottom));
		margin: 0 auto;
		width: fit-content;
		display: flex;
		gap: 4px;
		padding: 5px;
		background: #2b2d42;
		border-radius: 14px;
		z-index: 100000;
		box-shadow: 0 6px 16px rgb(0 0 0 / 0.2);
	}
	.tools button {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		border: 0;
		background: #fff;
		border-radius: 10px;
		font-size: 16px;
		font-weight: 700;
		min-height: 44px;
		padding: 0 12px;
		white-space: nowrap;
	}
	.tools button:disabled {
		opacity: 0.35;
	}
	.trash {
		position: absolute;
		right: 20px;
		bottom: calc(20px + env(safe-area-inset-bottom));
		width: 84px;
		height: 84px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		font-size: 38px;
		background: #fff;
		border: 3px dashed #2b2d42;
		opacity: 0;
		transform: scale(0.7);
		transition: all 0.15s;
		pointer-events: none;
		z-index: 99999;
	}
	.trash.show {
		opacity: 0.85;
		transform: scale(1);
	}
	.trash.hot {
		background: #ff6b6b;
		transform: scale(1.25);
		opacity: 1;
	}
</style>

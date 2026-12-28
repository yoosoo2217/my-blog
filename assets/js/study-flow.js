// Study flow: the blocks start shuffled across the screen, then "defragment" into reading order. The sorted layout is plain HTML; scattering is only a transform on top.
(function () {
	var map = document.getElementById('flow-map');
	if (!map) { return; }
	var field = map.querySelector('.flow-field');
	var cells = Array.prototype.slice.call(field.querySelectorAll('.flow-cell'));
	var buttons = map.querySelectorAll('[data-flow]');
	var say = map.querySelector('.flow-say');
	var pct = map.querySelector('.flow-pct');
	var bar = map.querySelector('.flow-bar i');
	var info = map.querySelector('.flow-info');
	var hint = info.textContent;
	var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	var names = Array.prototype.slice.call(field.querySelectorAll('.flow-row-name'));
	var mixed = cells.slice();
	var STEP = 16, MOVE = 900, run = 0, sorted = true;

	function shuffle() {
		for (var i = mixed.length - 1; i > 0; i--) {
			var j = Math.floor(Math.random() * (i + 1)), t = mixed[i];
			mixed[i] = mixed[j];
			mixed[j] = t;
		}
	}

	function scatter() {
		var w = field.clientWidth, h = field.clientHeight, n = cells.length;
		var cols = Math.ceil(Math.sqrt(n * w / h)), rows = Math.ceil(n / cols);
		var dx = w / cols, dy = h / rows, size = cells[0].offsetWidth;
		var scale = Math.min(dx, dy) * 0.84 / size;
		mixed.forEach(function (cell, i) {
			var x = (i % cols) * dx + (dx - size * scale) / 2 - cell.offsetLeft;
			var y = Math.floor(i / cols) * dy + (dy - size * scale) / 2 - cell.offsetTop;
			cell.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')';
		});
	}

	function show(toSorted, instant) {
		var id = ++run, began = performance.now(), total = cells.length * STEP + MOVE;
		sorted = toSorted;
		map.classList.toggle('is-instant', !!instant);
		map.classList.toggle('is-scattered', !toSorted);
		if (!toSorted) { shuffle(); }
		(toSorted ? cells : mixed).forEach(function (cell, i) { cell.style.transitionDelay = instant ? '0ms' : i * STEP + 'ms'; });
		// Each stage name lights up when its first block sets off.
		names.forEach(function (name) {
			var first = cells.indexOf(name.parentNode.querySelector('.flow-cell'));
			name.style.transitionDelay = toSorted && !instant ? first * STEP + MOVE / 2 + 'ms' : '0ms';
		});
		if (toSorted) { cells.forEach(function (cell) { cell.style.transform = ''; }); } else { scatter(); }
		buttons.forEach(function (b) { b.setAttribute('aria-pressed', String((b.dataset.flow === 'sorted') === toSorted)); });
		function done() {
			say.textContent = toSorted ? '이해하는 순서로 정리 완료' : '흩어진 조각 ' + cells.length + '개';
			paint(toSorted ? 100 : 0);
		}
		if (instant) { done(); return; }
		say.textContent = toSorted ? '조각 모음 중…' : '다시 흩뜨리는 중…';
		(function tick() {
			if (id !== run) { return; }
			var p = Math.min(1, (performance.now() - began) / total);
			paint(Math.round((toSorted ? p : 1 - p) * 100));
			if (p < 1) { requestAnimationFrame(tick); } else { done(); }
		})();
	}

	function paint(value) {
		pct.textContent = value + '%';
		bar.style.width = value + '%';
	}

	buttons.forEach(function (b) {
		b.addEventListener('click', function () { show(b.dataset.flow === 'sorted', reduce); });
	});

	field.addEventListener('mouseover', function (e) {
		var cell = e.target.closest('.flow-cell');
		if (!cell) { return; }
		var row = cell.closest('.flow-row');
		info.textContent = row.dataset.name + ' › ' + cell.dataset.title;
		map.classList.add('is-focus');
		field.querySelectorAll('.flow-row').forEach(function (r) { r.classList.toggle('is-on', r === row); });
	});
	field.addEventListener('mouseleave', function () {
		info.textContent = hint;
		map.classList.remove('is-focus');
	});

	// A stage name opens its list below.
	field.addEventListener('click', function (e) {
		var name = e.target.closest('.flow-row-name');
		if (name) { document.querySelector(name.getAttribute('href')).open = true; }
	});

	// Links from a post (/study-flow/#stage-9) open that stage; the list is parsed after this script.
	document.addEventListener('DOMContentLoaded', function () {
		var stage = /^#stage-\d+$/.test(location.hash) && document.querySelector(location.hash);
		if (stage) { stage.open = true; }
	});

	window.addEventListener('resize', function () {
		if (sorted) { return; }
		map.classList.add('is-instant');
		scatter();
	});

	// Play once per session, after the boot screen; later visits open already sorted.
	var seen = false;
	try { seen = sessionStorage.getItem('yusu-flow') === '1'; } catch (e) { /* private mode */ }
	if (reduce || seen) { show(true, true); return; }
	show(false, true);
	(function start() {
		if (document.getElementById('win95-boot')) { setTimeout(start, 300); return; }
		setTimeout(function () {
			if (run !== 1) { return; }
			try { sessionStorage.setItem('yusu-flow', '1'); } catch (e) { /* private mode */ }
			show(true, false);
		}, 1100);
	})();
})();

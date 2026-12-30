// Study flow (home): a clicked folder hands over its document. The cat climbs up behind it, presses a paw on it,
// and when the paw lifts the paper and its post titles drop out. The document then stays open.
// The cat, the same folder or Esc sends it back; another folder sends it back first.
(function () {
	var desk = document.getElementById('flow-desk');
	if (!desk) { return; }
	var folders = Array.prototype.slice.call(desk.querySelectorAll('.flow-folder'));
	var wins = Array.prototype.slice.call(desk.querySelectorAll('.flow-win[id]'));
	var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches || !desk.animate;
	var PER_PAGE = 7;
	var current = -1;
	var moving = false;

	function indexOf(hash) {
		return wins.findIndex(function (w) { return '#' + w.id === hash; });
	}

	// Puts the document right over its folder. It covers what is below instead of moving it.
	function place() {
		if (current < 0) { return; }
		var win = wins[current];
		var d = desk.getBoundingClientRect(), f = folders[current].querySelector('.flow-icon').getBoundingClientRect();
		var left = f.left + f.width / 2 - d.left - win.offsetWidth / 2;
		var top = f.top - d.top - 10;
		win.style.left = Math.max(0, Math.min(left, d.width - win.offsetWidth)) + 'px';
		win.style.top = top + 'px';
	}

	// Shows page n of a document's posts. Same pager as the archive pages (_layouts/tag.html).
	function turn(win, n) {
		var rows = win.querySelectorAll('.flow-posts li'), pager = win.querySelector('.tag-pager');
		var pages = Math.ceil(rows.length / PER_PAGE);
		if (pages < 2) { return; }
		Array.prototype.forEach.call(rows, function (row, k) { row.hidden = Math.floor(k / PER_PAGE) !== n - 1; });
		var html = '<button type="button" data-p="' + (n - 1) + '"' + (n === 1 ? ' disabled' : '') + ' aria-label="이전 페이지">◀</button>';
		for (var p = 1; p <= pages; p++) {
			html += '<button type="button" data-p="' + p + '"' + (p === n ? ' aria-current="page"' : '') + '>' + p + '</button>';
		}
		pager.innerHTML = html + '<button type="button" data-p="' + (n + 1) + '"' + (n === pages ? ' disabled' : '') + ' aria-label="다음 페이지">▶</button>';
	}

	function show(i) {
		current = i;
		wins[i].classList.add('is-open');
		turn(wins[i], 1);
		// A shorter last page must not move the pager.
		var list = wins[i].querySelector('.flow-posts');
		list.style.minHeight = '';
		list.style.minHeight = list.offsetHeight + 'px';
		folders[i].setAttribute('aria-current', 'true');
		place();
		var fits = wins[i].offsetHeight <= window.innerHeight * 0.7;
		wins[i].scrollIntoView({ block: fits ? 'nearest' : 'start', behavior: 'instant' });
	}

	function open(i) {
		var y0 = window.scrollY;
		show(i);
		var win = wins[i];
		history.replaceState(null, '', '#' + win.id);
		win.querySelector('.flow-win-title').focus({ preventScroll: true });
		if (reduce) { return; }

		moving = true;
		win.classList.add('is-opening');
		var y1 = window.scrollY;
		var a = folders[i].querySelector('.flow-icon').getBoundingClientRect(), b = win.getBoundingClientRect();
		var slot = win.querySelector('.flow-win-slot'), cat = win.querySelector('.flow-win-cat');
		var out = 'cubic-bezier(0.22, 1, 0.36, 1)', fall = 'cubic-bezier(0.5, 0, 0.9, 0.6)';
		var plays = [];
		function play(node, frames, delay, ms, easing) {
			var p = node.animate(frames, { delay: delay, duration: ms, easing: easing || 'linear', fill: 'both' });
			plays.push(p);
			return p;
		}
		// 1. the document, still folded up, slides out of the folder
		play(win, [
			{ opacity: 0, transform: 'translate(' + (a.left - b.left) + 'px,' + (a.top - b.top) + 'px) scale(' + a.width / b.width + ')' },
			{ opacity: 1, offset: 0.3 },
			{ opacity: 1, transform: 'none' }
		], 0, 280, out);
		// 2. the cat climbs up behind it and leans in
		var climb = play(cat, [{ height: 0 }, { height: cat.offsetHeight + 'px' }], 120, 480, 'cubic-bezier(0.3, 0, 0.2, 1)');
		play(cat, [{ transform: 'none' }, { transform: 'rotate(-4deg)', offset: 0.45 }, { transform: 'none' }], 480, 800, 'ease-in-out');
		// 3. one paw presses on the document, lifts at 760ms and goes back to the edge
		play(win.querySelector('.flow-win-paw'), [
			{ opacity: 0, transform: 'translate(2px, 0) scale(0.66)' },
			{ opacity: 1, offset: 0.06, easing: 'cubic-bezier(0.4, 0, 0.3, 1)' },
			{ opacity: 1, transform: 'translate(0, 16px) scale(1) rotate(-4deg)', offset: 0.24 },
			{ opacity: 1, transform: 'translate(0, 16px) scale(1) rotate(-4deg)', offset: 0.3, easing: 'cubic-bezier(0.2, 0, 0.2, 1)' },
			{ opacity: 1, transform: 'translate(-6px, -18px) scale(1) rotate(10deg)', offset: 0.5 },
			{ opacity: 1, transform: 'translate(-6px, -18px) scale(1) rotate(10deg)', offset: 0.66, easing: 'cubic-bezier(0.4, 0, 0.3, 1)' },
			{ opacity: 1, transform: 'translate(-6px, 0) scale(0.7)', offset: 0.94 },
			{ opacity: 0, transform: 'translate(-6px, 0) scale(0.7)' }
		], 520, 800);
		// 4. nothing holds the paper any more: it falls out, then its lines, the lowest first
		var full = slot.offsetHeight, top = slot.getBoundingClientRect().top;
		var lines = Array.prototype.filter.call(win.querySelectorAll('.flow-win-q, .flow-posts li, .tag-pager, .flow-win-foot'), function (n) { return n.offsetHeight; });
		var drops = lines.reverse().map(function (n) { return n.getBoundingClientRect().bottom - top + 12; });
		play(slot, [
			{ height: 0, easing: fall },
			{ height: full + 'px', offset: 0.6, easing: 'cubic-bezier(0.1, 0.4, 0.5, 1)' },
			{ height: full - 6 + 'px', offset: 0.78, easing: fall },
			{ height: full + 'px' }
		], 770, 340);
		var last;
		lines.forEach(function (n, k) {
			var tilt = k % 2 ? 2 : -2;
			last = play(n, [
				{ visibility: 'hidden', transform: 'translateY(' + -drops[k] + 'px) rotate(' + tilt + 'deg)', easing: fall },
				{ visibility: 'visible', transform: 'rotate(' + tilt / 2 + 'deg)', offset: 0.6, easing: 'cubic-bezier(0.1, 0.4, 0.5, 1)' },
				{ visibility: 'visible', transform: 'translateY(-5px)', offset: 0.78, easing: fall },
				{ visibility: 'visible', transform: 'none' }
			], 900 + k * 45, 360);
		});
		last.onfinish = function () {
			plays.forEach(function (p) { p.cancel(); });
			win.classList.remove('is-opening');
			moving = false;
		};

		// The page scrolls along with the climbing cat instead of jumping.
		(function follow() {
			var p = climb.effect.getComputedTiming().progress;
			if (p === null) { return; }
			window.scrollTo({ top: y0 + (y1 - y0) * p, behavior: 'instant' });
			if (p < 1) { requestAnimationFrame(follow); }
		})();
	}

	// The cat ducks and the document shrinks back into its folder.
	function close(done) {
		var win = wins[current], folder = folders[current];
		var focused = win.contains(document.activeElement);
		moving = true;
		function end() {
			win.classList.remove('is-open', 'is-closing');
			folder.removeAttribute('aria-current');
			current = -1;
			moving = false;
			history.replaceState(null, '', location.pathname + location.search);
			if (focused) { folder.focus({ preventScroll: true }); }
			if (done) { done(); }
		}
		if (reduce) { end(); return; }
		win.classList.add('is-closing');
		var a = folder.querySelector('.flow-icon').getBoundingClientRect(), b = win.getBoundingClientRect();
		win.animate([
			{ transform: 'none', opacity: 1 },
			{ opacity: 1, offset: 0.75 },
			{ transform: 'translate(' + (a.left - b.left) + 'px,' + (a.top - b.top) + 'px) scale(' + a.width / b.width + ',' + a.height / b.height + ')', opacity: 0 }
		], { delay: 120, duration: 300, easing: 'cubic-bezier(0.5, 0, 0.7, 0.4)', fill: 'both' }).onfinish = function () { this.cancel(); end(); };
	}

	function select(i) {
		if (moving) { return; }
		if (i === current) { close(); return; }
		if (current < 0) { open(i); } else { close(function () { open(i); }); }
	}

	wins.forEach(function (win) {
		win.classList.add('flow-held');
		if (win.querySelectorAll('.flow-posts li').length > PER_PAGE) {
			var pager = document.createElement('nav');
			pager.className = 'tag-pager';
			pager.setAttribute('aria-label', '글 목록 페이지');
			pager.addEventListener('click', function (e) {
				var b = e.target.closest('button');
				if (!b) { return; }
				turn(win, +b.getAttribute('data-p'));
				pager.querySelector('[aria-current]').focus({ preventScroll: true });
			});
			win.querySelector('.flow-win-body').appendChild(pager);
		}
		var cat = document.createElement('button');
		cat.type = 'button';
		cat.className = 'flow-win-cat';
		cat.title = '폴더에 다시 넣기';
		cat.setAttribute('aria-label', '문서를 폴더에 다시 넣기');
		cat.addEventListener('click', function () { if (!moving) { close(); } });
		win.appendChild(cat);
		var paw = document.createElement('span');
		paw.className = 'flow-win-paw';
		win.appendChild(paw);
	});
	desk.addEventListener('click', function (e) {
		var link = e.target.closest('a[href^="#stage-"]');
		var i = link ? indexOf(link.getAttribute('href')) : -1;
		if (i < 0) { return; }
		e.preventDefault();
		select(i);
	});
	document.addEventListener('keydown', function (e) {
		if (e.key === 'Escape' && current >= 0 && !moving) { close(); }
	});
	window.addEventListener('resize', place);

	desk.classList.add('is-ready');
	var start = indexOf(location.hash);
	if (start >= 0) { show(start); }
})();

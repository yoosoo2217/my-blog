// Study flow desktop: a folder opens its stage's window. Without this script every window is simply listed.
(function () {
	var desk = document.getElementById('flow-desk');
	if (!desk) { return; }
	var folders = Array.prototype.slice.call(desk.querySelectorAll('.flow-folder'));
	var wins = Array.prototype.slice.call(desk.querySelectorAll('.flow-win[id]'));
	var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	function indexOf(hash) {
		return wins.findIndex(function (w) { return '#' + w.id === hash; });
	}

	function show(i) {
		wins.forEach(function (w, n) { w.classList.toggle('is-open', n === i); });
		folders.forEach(function (f, n) {
			if (n === i) { f.setAttribute('aria-current', 'true'); } else { f.removeAttribute('aria-current'); }
		});
	}

	// The Windows 95 zoom: an outline grows from the folder to the window.
	// from: the open document (flow-folders.js), which then grows into the window instead.
	function open(i, from) {
		var y0 = window.scrollY;
		show(i);
		var win = wins[i];
		win.scrollIntoView({ block: win.offsetHeight > window.innerHeight * 0.8 ? 'start' : 'nearest', behavior: 'instant' });
		win.querySelector('.flow-win-title').focus({ preventScroll: true });
		if (reduce || !win.animate) { return; }
		var a = from || folders[i].querySelector('.flow-icon').getBoundingClientRect();
		var b = win.getBoundingClientRect();
		var box = document.createElement('div');
		box.className = from ? 'flow-zoom flow-zoom-doc' : 'flow-zoom';
		desk.appendChild(box);
		var y1 = window.scrollY, d = desk.getBoundingClientRect();
		function rect(r, scrolled) { return { left: r.left - d.left + 'px', top: r.top - d.top + (scrolled || 0) + 'px', width: r.width + 'px', height: r.height + 'px' }; }
		var ms = from ? 520 : 260;
		var grow = box.animate([rect(a, from && y0 - y1), rect(b)], { duration: ms, easing: from ? 'cubic-bezier(0.4, 0, 0.2, 1)' : 'steps(9, end)' });
		grow.onfinish = function () { box.remove(); };
		win.animate([{ opacity: 0 }, { opacity: 0, offset: 0.99 }, { opacity: 1 }], { duration: ms });
		if (!from) { return; }

		// The document's text fades into the window's, so the sheet is never blank.
		var text = document.createElement('div');
		text.className = 'flow-zoom-text';
		text.setAttribute('aria-hidden', 'true');
		var copy = win.cloneNode(true);
		copy.removeAttribute('id');
		copy.inert = true;
		copy.style.width = b.width + 'px';
		text.appendChild(copy);
		box.appendChild(text);
		box.appendChild(from.doc);
		text.animate([{ opacity: 0 }, { opacity: 1 }], { delay: 100, duration: 260, fill: 'both' });
		from.doc.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' });

		// The page scrolls along with the sheet instead of jumping.
		(function follow() {
			var p = grow.effect.getComputedTiming().progress;
			window.scrollTo({ top: p === null ? y1 : y0 + (y1 - y0) * p, behavior: 'instant' });
			if (p !== null) { requestAnimationFrame(follow); }
		})();
	}

	desk.addEventListener('click', function (e) {
		var link = e.target.closest('a[href^="#stage-"]');
		var i = link ? indexOf(link.getAttribute('href')) : -1;
		if (i < 0) { return; }
		e.preventDefault();
		function go(from) {
			history.replaceState(null, '', link.getAttribute('href'));
			open(i, from);
		}
		if (link.classList.contains('flow-folder')) { window.openFlowFolder(link, go); } else { go(); }
	});

	desk.classList.add('is-ready');
	var start = indexOf(location.hash);
	show(Math.max(start, 0));
	if (start >= 0) { wins[start].scrollIntoView({ behavior: 'instant' }); }
})();

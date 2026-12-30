// Study flow desktop: a clicked folder's cat brings its document (flow-folders.js), which grows and stays open.
// The cat, the same folder or Esc sends it back; another folder sends it back first.
// Without this script every document is simply listed.
(function () {
	var desk = document.getElementById('flow-desk');
	if (!desk) { return; }
	var folders = Array.prototype.slice.call(desk.querySelectorAll('.flow-folder'));
	var wins = Array.prototype.slice.call(desk.querySelectorAll('.flow-win[id]'));
	var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches || !desk.animate;
	var current = -1;
	var moving = false;

	function indexOf(hash) {
		return wins.findIndex(function (w) { return '#' + w.id === hash; });
	}

	// Puts the document over its folder, inside the desk, with room for the cat above it.
	function place() {
		if (current < 0) { return; }
		var win = wins[current];
		var d = desk.getBoundingClientRect(), f = folders[current].querySelector('.flow-icon').getBoundingClientRect();
		var left = f.left + f.width / 2 - d.left - win.offsetWidth / 2;
		var top = Math.max(116, f.top - d.top - 10);
		win.style.left = Math.max(0, Math.min(left, d.width - win.offsetWidth)) + 'px';
		win.style.top = top + 'px';
		desk.style.minHeight = top + win.offsetHeight + 32 + 'px';
	}

	function show(i) {
		current = i;
		desk.classList.remove('is-closing');
		wins[i].classList.add('is-open');
		folders[i].setAttribute('aria-current', 'true');
		place();
		var fits = wins[i].offsetHeight <= window.innerHeight * 0.7;
		wins[i].scrollIntoView({ block: fits ? 'nearest' : 'start', behavior: 'instant' });
	}

	// from: the small document the cat holds; it grows into the full one. Missing with reduced motion.
	function open(i, from) {
		var y0 = window.scrollY;
		show(i);
		var win = wins[i];
		history.replaceState(null, '', '#' + win.id);
		win.querySelector('.flow-win-title').focus({ preventScroll: true });
		if (!from) { moving = false; return; }

		var b = win.getBoundingClientRect(), d = desk.getBoundingClientRect(), y1 = window.scrollY;
		var ms = 480, timing = { duration: ms, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' };
		var box = document.createElement('div');
		box.className = 'flow-zoom flow-zoom-doc';
		desk.appendChild(box);
		function rect(r, scrolled) { return { left: r.left - d.left + 'px', top: r.top - d.top + scrolled + 'px', width: r.width + 'px', height: r.height + 'px' }; }
		var grow = box.animate([rect(from, y0 - y1), rect(b, 0)], timing);
		var hide = win.animate([{ opacity: 0 }, { opacity: 0 }], { duration: ms, fill: 'forwards' });
		grow.onfinish = function () { hide.cancel(); box.remove(); moving = false; };

		// Both texts grow at the same rate while one fades into the other.
		var text = document.createElement('div');
		text.className = 'flow-zoom-text';
		text.setAttribute('aria-hidden', 'true');
		var copy = win.cloneNode(true);
		copy.removeAttribute('id');
		copy.inert = true;
		copy.style.left = copy.style.top = 0;
		copy.style.width = b.width + 'px';
		text.appendChild(copy);
		box.appendChild(text);
		box.appendChild(from.doc);
		copy.animate([{ transform: 'scale(' + from.width / b.width + ')' }, { transform: 'none' }], timing);
		from.doc.animate([{ transform: 'none' }, { transform: 'scale(' + b.width / from.width + ')' }], timing);
		text.animate([{ opacity: 0 }, { opacity: 1 }], { delay: 90, duration: 160, fill: 'both' });
		from.doc.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 130, fill: 'both' });

		// The page scrolls along with the document instead of jumping.
		(function follow() {
			var p = grow.effect.getComputedTiming().progress;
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
			if (done) { done(); return; } // the next document needs the space
			desk.classList.add('is-closing');
			desk.style.minHeight = '0px';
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
		function next() {
			moving = true;
			window.openFlowFolder(folders[i], function (from) { open(i, from); });
		}
		if (current < 0) { next(); } else { close(next); }
	}

	wins.forEach(function (win) {
		win.classList.add('flow-held');
		var cat = document.createElement('button');
		cat.type = 'button';
		cat.className = 'flow-win-cat';
		cat.title = '폴더에 다시 넣기';
		cat.setAttribute('aria-label', '문서를 폴더에 다시 넣기');
		cat.addEventListener('click', function () { if (!moving) { close(); } });
		win.appendChild(cat);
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

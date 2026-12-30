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
	// from: where the outline starts, when it is not the folder itself.
	function open(i, from) {
		show(i);
		var win = wins[i];
		win.scrollIntoView({ block: win.offsetHeight > window.innerHeight * 0.8 ? 'start' : 'nearest', behavior: 'instant' });
		win.querySelector('.flow-win-title').focus({ preventScroll: true });
		if (reduce || !win.animate) { return; }
		var a = from || folders[i].querySelector('.flow-icon').getBoundingClientRect();
		var b = win.getBoundingClientRect();
		var box = document.createElement('div');
		box.className = from ? 'flow-zoom flow-zoom-doc' : 'flow-zoom';
		document.body.appendChild(box);
		function rect(r) { return { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }; }
		var start = rect(a), end = rect(b);
		if (from) { end.opacity = 0; } // the sheet fades into the window
		box.animate([start, end], { duration: 260, easing: from ? 'cubic-bezier(0.4, 0, 0.2, 1)' : 'steps(9, end)' }).onfinish = function () { box.remove(); };
		win.animate([{ opacity: 0 }, { opacity: 0, offset: from ? 0.3 : 0.99 }, { opacity: 1 }], { duration: 260 });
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

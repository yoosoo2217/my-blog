// Study folders: on click the cat pushes the front of the folder open, then the folder opens.
// Hover, focus and "one cat at a time" are plain CSS (_portfolio-skin.scss).
(function () {
	var HEIGHT = 42, DEPTH = 160, ANGLE = 62, STEPS = 14, MS = 380; // HEIGHT: .flow-icon b, in px
	var busy = false;

	// The cat's paws follow the top edge of the front, so both are computed from the same angle.
	var front = [], cat = [];
	for (var k = 0; k <= STEPS; k++) {
		var t = k / STEPS;
		var a = ANGLE * (t * t * (3 - 2 * t));
		var r = a * Math.PI / 180;
		var edge = HEIGHT * Math.cos(r) * DEPTH / (DEPTH - HEIGHT * Math.sin(r));
		front.push({ transform: 'perspective(' + DEPTH + 'px) rotateX(' + -a + 'deg)' });
		cat.push({ transform: 'translateY(' + (HEIGHT - edge) + 'px)' });
	}

	// Plays the push, then calls done().
	window.openFlowFolder = function (folder, done) {
		var box = folder.querySelector('.flow-icon i');
		var lid = folder.querySelector('.flow-icon b');
		if (!box.getAnimations || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { done(); return; }
		if (busy) { return; }
		busy = true;
		folder.classList.add('is-opening');
		// On touch and keyboard the cat may still be climbing out: wait for it.
		var climbing = box.getAnimations({ subtree: true }).map(function (x) { return x.finished; });
		Promise.all(climbing).catch(function () {}).then(function () {
			box.style.overflow = 'visible';
			var moves = [
				lid.animate(front, { duration: MS, fill: 'forwards' }),
				box.animate(cat, { duration: MS, fill: 'forwards', pseudoElement: '::before' })
			];
			function reset() {
				moves.forEach(function (m) { m.cancel(); });
				box.style.overflow = '';
				folder.classList.remove('is-opening');
				busy = false;
			}
			moves[0].onfinish = function () {
				moves[0].onfinish = null;
				window.addEventListener('pageshow', function (e) { if (e.persisted) { reset(); } }, { once: true });
				if (done() === false) { return; } // leaving the page: keep the folder open
				moves.forEach(function (m) { m.reverse(); });
				moves[0].onfinish = reset;
			};
		});
	};

	// Home page: the folders are links to the Study Flow page, which handles its own.
	document.addEventListener('click', function (e) {
		var folder = e.target.closest('.flow-folders .flow-folder');
		if (!folder || folder.closest('#flow-desk')) { return; }
		if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) { return; }
		e.preventDefault();
		window.openFlowFolder(folder, function () {
			window.location.href = folder.href;
			return false;
		});
	});
})();
